export const isCLIActivityReceipt = (config) =>
  typeof config?.enabled === "boolean" && Array.isArray(config.activities);

export function cliTopStatus(config, unavailable = false) {
  if (unavailable) return { kind: "unavailable", text: "CLI · 状态不可用" };
  if (!isCLIActivityReceipt(config))
    return { kind: "loading", text: "CLI · 读取中" };
  const running = config.activities.filter(
    (activity) => activity?.status === "running",
  ).length;
  return running
    ? { kind: "running", text: `CLI · ${running} 个任务运行中` }
    : config.enabled
      ? { kind: "enabled", text: "CLI · 已开启" }
      : { kind: "off", text: "CLI · 未开启" };
}
