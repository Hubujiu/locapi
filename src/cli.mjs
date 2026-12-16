#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { request } from "node:http";
import path from "node:path";
import { parseArgs } from "node:util";
import { commands, cliConfigFile } from "./cli-commands.mjs";
import { desktopData } from "./desktop-data.mjs";
import pkg from "../package.json" with { type: "json" };

const usage = `Locapi — local API workbench

Usage
  locapi status                      Check access
  locapi commands [--json]           List granted commands
  locapi <group> [<action>] --help   Show actions or argument schema
  locapi <group> <action> [flags] [--data FILE|-] [--json]

Examples
  locapi project list
  locapi api list --project PROJECT_ID --keyword login
  locapi api view --project PROJECT_ID --api-id API_ID
  locapi plan run --project PROJECT_ID --plan-id PLAN_ID
  locapi openapi sync --project PROJECT_ID --data args.json

Groups
  ${[...new Set(Object.keys(commands).map((name) => name.split(" ")[0]))].join("  ")}

Open Locapi and authorize projects in Settings → CLI access.
Use --data - to read a JSON argument object from stdin. Results are JSON.
Only the desktop owner can grant access. Use --version for the CLI version.`;

const unavailable =
  "Open Locapi and enable CLI access in Settings → CLI access. 请打开 Locapi 并在设置中开启 CLI 访问。";
const fail = (error, code = 2) => {
  throw Object.assign(new Error(error), { exitCode: code });
};

async function connection() {
  const root =
    process.env.LOCAL_API_DATA || path.join(desktopData(), "projects");
  let config;
  try {
    config = JSON.parse(await readFile(path.join(root, cliConfigFile), "utf8"));
  } catch {
    fail(unavailable, 1);
  }
  const { port, token } = config ?? {};
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token)
  )
    fail(unavailable, 1);
  // No configurable URL, proxy or redirects. Never forward a local credential.
  return (payload) =>
    new Promise((resolve, reject) => {
      const uncertain = () =>
        reject(
          new Error(
            payload
              ? "Connection lost. Check execution history before retrying."
              : unavailable,
          ),
        );
      const req = request(
        {
          hostname: "127.0.0.1",
          port,
          path: "/cli",
          agent: false,
          method: payload ? "POST" : "GET",
          headers: {
            authorization: "Bearer " + token,
            "content-type": "application/json",
          },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => (text += chunk));
          res.on("error", uncertain);
          res.on("end", () => {
            let data;
            try {
              data = JSON.parse(text);
            } catch {
              return uncertain();
            }
            if (res.statusCode !== 200)
              return reject(
                Object.assign(new Error("Command failed"), { detail: data }),
              );
            resolve(data);
          });
        },
      );
      req.on("error", uncertain);
      req.setTimeout(payload ? 0 : 15000, () => req.destroy());
      req.end(payload ? JSON.stringify(payload) : undefined);
    });
}

const flag = (key) =>
  key === "projectId"
    ? "project"
    : key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
const output = (value, compact) =>
  console.log(JSON.stringify(value, null, compact ? 0 : 2));
function parseJSON(text, name) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    fail(name + " must contain valid JSON");
  }
}
async function argumentsFor(schema, argv) {
  const options = { data: { type: "string" }, json: { type: "boolean" } };
  for (const [key, property] of Object.entries(schema.properties))
    options[flag(key)] = {
      type: property.type === "boolean" ? "boolean" : "string",
      ...(key === "projectId" ? { short: "p" } : {}),
    };
  let tokens;
  try {
    ({ tokens } = parseArgs({ args: argv, options, tokens: true }));
  } catch {
    fail("Invalid option or missing value. Check the command with --help.");
  }
  const values = new Map();
  for (const { name, value } of tokens) {
    if (values.has(name)) fail("Duplicate --" + name);
    values.set(name, value ?? true);
  }
  let args = {};
  if (values.has("data")) {
    const filename = values.get("data");
    let text = "";
    if (filename === "-") {
      process.stdin.setEncoding("utf8");
      for await (const chunk of process.stdin) {
        text += chunk;
        if (text.length > 12 * 1024 * 1024) fail("Input exceeds 12 MiB");
      }
    } else {
      try {
        text = await readFile(filename, "utf8");
      } catch {
        fail("Cannot read --data file");
      }
    }
    args = parseJSON(text, "--data");
    if (!args || typeof args !== "object" || Array.isArray(args))
      fail("--data requires a JSON object");
  }
  for (const [key, property] of Object.entries(schema.properties)) {
    const name = flag(key);
    if (!values.has(name)) continue;
    if (Object.hasOwn(args, key)) fail("Duplicate argument " + key);
    const raw = values.get(name);
    args[key] = ["string", "boolean"].includes(property.type)
      ? raw
      : parseJSON(raw, "--" + name);
  }
  for (const key of schema.required ?? [])
    if (!Object.hasOwn(args, key)) fail("Missing --" + flag(key));
  return args;
}

async function main(argv) {
  const json = argv.includes("--json");
  const help = argv.includes("--help") || argv.includes("-h");
  const [group, action, ...flags] = argv;
  if (!group || ["--help", "-h", "help"].includes(group))
    return console.log(usage);
  if (group === "--version" || group === "-v") return console.log(pkg.version);
  if (["commands", "status"].includes(group)) {
    if (help) return console.log("locapi " + group + " [--json]");
    if (argv.slice(1).some((arg) => arg !== "--json"))
      fail("Use locapi " + group + " [--json]");
    const send = await connection();
    const { commands: catalog, ...status } = await send();
    if (group === "status") return output(status, json);
    return json
      ? output(catalog, true)
      : console.log(catalog.map((t) => t.command).join("\n"));
  }
  const names = Object.keys(commands).filter((name) =>
    name.startsWith(group + " "),
  );
  if (!names.length) fail("Unknown group. Run locapi --help.");
  if (!action || ["-h", "--help"].includes(action))
    return console.log(names.map((n) => "locapi " + n).join("\n"));
  const command = group + " " + action;
  if (!names.includes(command))
    fail("Unknown command. Run locapi " + group + " --help.");
  const send = await connection();
  const info = (await send()).commands.find((t) => t.command === command);
  if (!info)
    fail(
      "Command not authorized. Check Settings → CLI access. 当前命令未授权。",
      1,
    );
  if (help) {
    if (json) return output(info, true);
    const { properties, required } = info.inputSchema;
    console.log("locapi " + command + "\n" + info.description + "\n");
    for (const [key, spec] of Object.entries(properties)) {
      console.log(
        "  --" +
          flag(key) +
          (spec.type === "boolean" ? "" : " <" + (spec.type || "JSON") + ">") +
          (required?.includes(key) ? " (required)" : "") +
          (spec.enum ? " " + spec.enum.join("|") : "") +
          (spec.description ? "  " + spec.description : ""),
      );
    }
    return console.log(
      "\n--data FILE|-  JSON arguments (camelCase keys)\n--help --json  Full input schema",
    );
  }
  const args = await argumentsFor(info.inputSchema, flags);
  const result = await send({ command, args });
  output(result, json);
  if (
    ["api run", "plan run", "flow run"].includes(command) &&
    (["failed", "cancelled"].includes(result?.status) ||
      result?.recordSaved === false)
  )
    process.exitCode = 1;
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(JSON.stringify(error.detail ?? { error: error.message }));
  process.exitCode = error.exitCode ?? 1;
}
