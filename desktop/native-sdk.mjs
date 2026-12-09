import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { Agent, get } from "node:https";
import { access, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
export const nativeShellVersion = "0.8.1";
const checksums = {
  "linux-arm64":
    "abce29ca4316c14785978327860d378a9e44701bb3c91d1468073841166ba63e",
  "linux-x86_64":
    "3c75ac3c33a3e1b589a920e7c13899b412e403387e4882f9ebca5d73a144b076",
  "macos-arm64":
    "9ecbf28fb7ecca8793c07adda622df5aaed51bf16bdd148c98738750f2f12c55",
  "macos-x86_64":
    "a33ea6be3e9bfbdc15506d17cd7502d9b95a8c6df77be1808e84311c09f59b6d",
  "windows-arm64":
    "0ba46ef7462fd21d5492fd21f31f64c37d0a15e9b0cb5eeab748feac981f36ea",
  "windows-x86_64":
    "8f9f818b5fa36c576adc910689842fe241c919b59fe4fff51d45caacda79d274",
};

async function releaseStream(url, agent) {
  for (let redirect = 0; redirect < 8; redirect++) {
    const response = await new Promise((resolve, reject) => {
      const request = get(url, { agent, timeout: 60000 }, resolve);
      request.once("error", reject);
      request.once("timeout", () =>
        request.destroy(Error("下载 NSH 工具链超时")),
      );
    });
    if (response.statusCode === 200) return response;
    response.resume();
    if (
      ![301, 302, 303, 307, 308].includes(response.statusCode) ||
      !response.headers.location
    )
      throw Error(
        "下载 NSH " +
          nativeShellVersion +
          " 失败 (HTTP " +
          response.statusCode +
          ")",
      );
    url = new URL(response.headers.location, url);
    if (url.protocol !== "https:") throw Error("NSH 下载重定向必须使用 HTTPS");
  }
  throw Error("NSH 下载重定向次数过多");
}

export async function nativeCLI() {
  if (process.env.NSH_CLI) return process.env.NSH_CLI;
  try {
    const { stdout } = await run("nsh", ["--version"]);
    if (stdout.trim().split(/\s+/)[1] === nativeShellVersion) return "nsh";
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const platform = { win32: "windows", linux: "linux", darwin: "macos" }[
    process.platform
  ];
  const arch = { arm64: "arm64", x64: "x86_64" }[process.arch];
  const target = platform + "-" + arch;
  if (!checksums[target])
    throw Error("请通过 NSH_CLI 指定当前平台的 Native Shell 工具链。");
  const root = fileURLToPath(
    new URL("./native-ui/.nsh/toolchains/", import.meta.url),
  );
  const destination = path.join(root, nativeShellVersion + "-" + target);
  const command = path.join("bin", platform === "windows" ? "nsh.exe" : "nsh");
  const binary = path.join(destination, command);
  try {
    await access(binary);
    return binary;
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
  }
  await mkdir(root, { recursive: true });
  const temp = await mkdtemp(path.join(root, ".download-"));
  const agent = new Agent({ proxyEnv: process.env });
  try {
    const asset =
      "nsh-" + target + (platform === "windows" ? ".zip" : ".tar.gz");
    const response = await releaseStream(
      "https://github.com/longbridge/nsh/releases/download/v" +
        nativeShellVersion +
        "/" +
        asset,
      agent,
    );
    const digest = createHash("sha256");
    const verify = new Transform({
      transform(chunk, _encoding, cb) {
        digest.update(chunk);
        cb(null, chunk);
      },
    });
    const archive = path.join(temp, asset);
    await pipeline(
      response,
      verify,
      createWriteStream(archive, { flags: "wx" }),
    );
    if (digest.digest("hex") !== checksums[target])
      throw Error("NSH 工具链校验失败");
    await run("tar", ["-xf", archive, "-C", temp]);
    const source = path.join(temp, "nsh");
    await access(path.join(source, command));
    try {
      await rename(source, destination);
    } catch (error) {
      if (
        error.code !== "EEXIST" &&
        error.code !== "ENOTEMPTY" &&
        error.code !== "EPERM"
      )
        throw error;
      await access(binary);
    }
    return binary;
  } finally {
    agent.destroy();
    await rm(temp, { recursive: true, force: true });
  }
}
