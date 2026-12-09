export const defaultInterfaceStatuses = [
  { id: "developing", name: "开发中", color: "#3858df", isDefault: true },
  { id: "ready", name: "已完成", color: "#199779" },
  { id: "needs-changes", name: "需修改", color: "#ba7522" },
  { id: "deprecated", name: "已废弃", color: "#c24c62" },
];
export const interfaceStatuses = (settings) =>
  settings?.statuses ?? defaultInterfaceStatuses;
export const interfaceDefaultStatus = (statuses) =>
  statuses.find(({ isDefault }) => isDefault) || statuses[0];
export const isInterfaceStatusColor = (color) =>
  typeof color === "string" && /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(color);

export function resolveInterfaceStatus(statuses, id) {
  return (
    statuses.find((status) => status.id === id) ||
    interfaceDefaultStatus(statuses)
  );
}

export function interfaceStatusQualifier(statuses, selected) {
  const names = statuses.filter(({ name }) => name === selected.name);
  if (names.length <= 1) return "";
  const matching = names.filter(
    ({ color }) => color.toLowerCase() === selected.color.toLowerCase(),
  );
  return matching.length > 1
    ? selected.color +
        " · " +
        (matching.findIndex(({ id }) => id === selected.id) + 1) +
        "/" +
        matching.length
    : selected.color;
}
