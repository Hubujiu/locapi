const pad = (value) => String(value).padStart(2, "0");
const localDay = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function groupRecentHistory(
  history,
  now = new Date(),
  relative = false,
) {
  const today = localDay(now);
  const yesterday = localDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1),
  );
  const grouped = new Map();
  const ordered = history
    .map((record, index) => ({
      record,
      index,
      time:
        typeof record.createdAt === "string"
          ? Date.parse(record.createdAt)
          : NaN,
    }))
    .sort((a, b) => {
      const first = Number.isFinite(a.time) ? a.time : -Infinity;
      const second = Number.isFinite(b.time) ? b.time : -Infinity;
      return first === second ? a.index - b.index : second - first;
    });
  for (const { record, time } of ordered) {
    const date = Number.isFinite(time) ? new Date(time) : null;
    const key = date ? localDay(date) : "unknown";
    const bucket = relative && key < yesterday ? "更早之前" : key;
    if (!grouped.has(bucket))
      grouped.set(bucket, {
        label:
          key === today
            ? "今天"
            : relative && key === yesterday
              ? "昨天"
              : date
                ? bucket
                : "未知日期",
        rows: [],
      });
    grouped.get(bucket).rows.push({
      record,
      time: date
        ? {
            iso: date.toISOString(),
            label: `${key} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
          }
        : null,
    });
  }
  return [...grouped.values()];
}

export function matchesRecentHistoryName(name, query) {
  return String(name ?? "")
    .toLocaleLowerCase()
    .includes(
      String(query ?? "")
        .trim()
        .toLocaleLowerCase(),
    );
}
