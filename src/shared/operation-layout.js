// The arrays hold the data. Layout entries interleave them without copying SQL
// or script bodies. Rows within each group always follow the array order.
export function operationLayout(request, phase) {
  const groups =
    phase === "before" ? ["before"] : ["assertions", "extract", "after"];
  const saved = request.operationLayout?.[phase] || [];
  const remaining = new Map(groups.map((g) => [g, request[g]?.length || 0]));
  remaining.set("script", 1);
  const layout = [];
  for (const entry of saved) {
    const count = remaining.get(entry.group);
    if (!count) continue;
    remaining.set(entry.group, count - 1);
    layout.push(entry);
  }
  const prefix = [];
  for (const group of groups) {
    // Global operations are prepended at binding time, outside the local order.
    for (let i = 0; i < remaining.get(group); i++)
      prefix.push({ group, id: group + ":" + i });
  }
  if (remaining.get("script") && request[phase + "Script"])
    layout.push({ group: "script", id: "script" });
  const indices = new Map();
  return [...prefix, ...layout].map((entry) => {
    const index = indices.get(entry.group) || 0;
    indices.set(entry.group, index + 1);
    return { ...entry, index };
  });
}

export function checkedOperationLayout(value) {
  if (value === undefined) return {};
  const layout = {};
  for (const phase of ["before", "after"]) {
    const rows = value?.[phase];
    if (rows === undefined) continue;
    const allowed =
      phase === "before"
        ? ["before", "script"]
        : ["after", "script", "assertions", "extract"];
    const ids = new Set();
    if (!Array.isArray(rows) || rows.length > 4096)
      throw Error("操作项顺序无效");
    layout[phase] = rows.map(({ group, id, title, disabled }) => {
      if (
        !allowed.includes(group) ||
        typeof id !== "string" ||
        !id ||
        id.length > 100 ||
        ids.has(id)
      )
        throw Error("操作项标识无效");
      ids.add(id);
      return {
        group,
        id,
        ...(typeof title === "string" && title.trim()
          ? { title: title.trim().slice(0, 100) }
          : {}),
        ...(disabled === true ? { disabled: true } : {}),
      };
    });
  }
  return { operationLayout: layout };
}
