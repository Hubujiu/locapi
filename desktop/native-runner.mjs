import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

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
