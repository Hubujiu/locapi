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
export const nativeShellVersion = "0.9.0";
const checksums = {
  "linux-arm64":
    "5b9b3d87e7d710413bea63b3a50f16906da379d2f5180a9031a9e422ae5445a0",
  "linux-x86_64":
    "d6fd87bed647299bafbe81da9b1f5d65a035e4c8af420a237c285cbd632cd200",
  "macos-arm64":
    "eed54ce5bdcafee33fcc99d63203b5bfcae478cb805c72df35c8b65aa27a9913",
  "macos-x86_64":
    "e27d99b9fc0570549ad4589099aa2162baebabd48396e5487ceb6a462c3ee061",
  "windows-arm64":
    "025877188f48efd30db658d8b7ade63eac1cab0fedcf0f59e8f6d5d62a228eb7",
  "windows-x86_64":
    "2fded0e8d9634a81e4d9cabba297a7e1a17786664f318eb19851c873e856a8c4",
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
