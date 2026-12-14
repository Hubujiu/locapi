export function checkedProductVersion(value) {
  return typeof value === "string" &&
    /^(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})$/.test(value)
    ? value
    : "";
}

export function productBuild(runtime, installed) {
  const desktop = checkedProductVersion(installed);
  return {
    version: desktop || checkedProductVersion(runtime),
    label: desktop ? "桌面应用版本" : "本地服务版本",
  };
}
