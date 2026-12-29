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
export const nativeShellVersion = "0.11.1";
const checksums = {
  "linux-arm64":
    "e5e0d2682134d42f060d3e081e18db92f96632b795269995d5ddeb85867a2e23",
  "linux-x86_64":
    "2458511b198e31e2c561a5ca4ac34bc84d0f4bcf3359eff6980d3c23385087b5",
  "macos-arm64":
    "d9256eac09a4ace10a65efadf1b0251a7bd8da655676c7fa828d42bcad7ecbbd",
  "macos-x86_64":
    "e55aea7dc651340f83a15d0a3e35955ccd40bd8e31e25bb5a3bed71bae8aa607",
  "windows-arm64":
    "b78a87133f4de4ce191f59957b5bffda5e6de70e1ff722b3b099801c599d24d2",
  "windows-x86_64":
    "1fd76c6694523373cdcc0e7fdc9c9c18d3e8d4e8bd88e7c925d0a51134435be6",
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
