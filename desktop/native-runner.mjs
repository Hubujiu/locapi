import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nativeShellVersion } from "./native-sdk.mjs";

export function prepareRunner(
  platform = { darwin: "macos", linux: "linux", win32: "windows" }[
    process.platform
  ],
) {
  const crate = "nsh-" + platform + "-app";
  const name = crate + (platform === "windows" ? ".exe" : "");
  const features = ["js", "crypto", "editor", "highlight", "svg"];
  if (platform !== "macos") features.push("net", "webp");
  const buildProfile = "lto-thin-opt-s-strip";
  const featureKey = createHash("sha256")
    .update([...features].sort().join(",") + ":" + buildProfile)
    .digest("hex")
    .slice(0, 8);
  const cache = fileURLToPath(new URL("./native-ui/.nsh/", import.meta.url));
  const prefix = path.join(
    cache,
    "runners",
    nativeShellVersion + "-" + platform + "-" + process.arch + "-" + featureKey,
  );
  execFileSync(
    "cargo",
    [
      "install",
      "--locked",
      "--version",
      "=" + nativeShellVersion,
      "--no-default-features",
      "--features",
      features.join(","),
      "--root",
      prefix,
      crate,
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        CARGO_TARGET_DIR:
          process.env.CARGO_TARGET_DIR || path.join(cache, "runner-build"),
        CARGO_PROFILE_RELEASE_LTO: "thin",
        CARGO_PROFILE_RELEASE_OPT_LEVEL: "s",
        CARGO_PROFILE_RELEASE_STRIP: "symbols",
        CARGO_PROFILE_RELEASE_CODEGEN_UNITS: "1",
      },
    },
  );
  return { prefix, name };
}

export async function buildRunner(platform, output) {
  const { prefix, name } = prepareRunner(platform);
  const root = await mkdtemp(path.join(output, ".runtime-"));
  try {
    const dest = path.join(root, platform);
    await mkdir(dest);
    await copyFile(path.join(prefix, "bin", name), path.join(dest, name));
    return root;
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}

export function verifyRunner(executable, platform) {
  // Import tables avoid false positives from type names in NSH's own JS API.
  // NSH on Windows binds WebView2 through an optional Cargo feature. Its
  // dynamically requested loader is also visible as a wide string if enabled.
  let imports;
  if (platform === "linux")
    imports = execFileSync("readelf", ["-d", executable], { encoding: "utf8" });
  else if (platform === "macos")
    imports = execFileSync("otool", ["-L", executable], { encoding: "utf8" });
  else {
    const bytes = readFileSync(executable);
    for (const name of [
      "WebView2Loader.dll",
      "CreateCoreWebView2EnvironmentWithOptions",
      "libcef.dll",
      "chrome_elf.dll",
      "electron.exe",
    ])
      if (
        bytes.includes(Buffer.from(name)) ||
        bytes.includes(Buffer.from(name, "utf16le"))
      )
        throw Error("原生运行器引用浏览器加载器 " + name);
    return;
  }
  if (
    /libwebkit|WebKit\.framework|JavaScriptCore\.framework|libjavascriptcoregtk|libcef|libchromium|Electron Framework/i.test(
      imports,
    )
  )
    throw Error("NSH 窗口仍链接浏览器引擎。请检查原生运行器的功能配置。");
}
