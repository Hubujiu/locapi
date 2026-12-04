import path from "node:path";

/** Project paths are passed as cwd/environment data, never interpolated into shell source. */
export function terminalLaunch(directory, platform = process.platform) {
  if (platform === "win32") {
    const systemRoot = process.env.SystemRoot || "C:\\Windows";
    return {
      command: path.win32.join(systemRoot, "System32", "cmd.exe"),
      args: [
        "/d",
        "/c",
        'start "" "%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoExit -Command "Set-Location -LiteralPath $env:LOCAL_API_DIRECTORY"',
      ],
      options: {
        cwd: directory,
        env: {
          ...process.env,
          SystemRoot: systemRoot,
          LOCAL_API_DIRECTORY: directory,
        },
        stdio: "ignore",
        windowsHide: true,
        windowsVerbatimArguments: true,
      },
    };
  }
  if (platform === "darwin")
    return {
      command: "open",
      args: ["-a", "Terminal", directory],
      options: { cwd: directory, detached: true, stdio: "ignore" },
    };
  return {
    command: "x-terminal-emulator",
    args: [],
    options: { cwd: directory, detached: true, stdio: "ignore" },
  };
}
