export const HTTP_TIMING_PHASES = Object.freeze([
  { key: "dns", label: "DNS 解析" },
  { key: "connect", label: "TCP 连接" },
  { key: "tls", label: "TLS 握手" },
  { key: "ttfb", label: "首字节 (TTFB)" },
  { key: "download", label: "接收响应" },
]);

export function formatTimingPhaseStatus(phase) {
  if (!phase || typeof phase !== "object") return "不可用";
  if (phase.status === "measured" && Number.isFinite(phase.durationMs))
    return `${phase.durationMs} ms`;
  if (phase.status === "reused") return "未发生（复用连接）";
  if (phase.status === "not_applicable") {
    if (phase.reason === "ip_literal") return "未发生（IP 直连）";
    if (phase.reason === "no_tls") return "未发生（无 TLS）";
    return "未发生";
  }
  return "不可用";
}

export function httpTimingRows(timing) {
  if (!timing || typeof timing !== "object" || !timing.phases) return [];
  return HTTP_TIMING_PHASES.map(({ key, label }) => {
    const phase = timing.phases[key] || {
      status: "unavailable",
      durationMs: null,
    };
    return {
      key,
      label,
      status: phase.status,
      durationMs: phase.durationMs,
      reason: phase.reason,
      valueText: formatTimingPhaseStatus(phase),
    };
  });
}
