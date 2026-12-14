import { normalizeImportedScriptTasks } from "./shared/imported-script-source.js";

const object = (value) =>
  value && typeof value === "object" && !Array.isArray(value);
const empty = (value) =>
  value == null ||
  value === "" ||
  (Array.isArray(value)
    ? !value.length
    : object(value)
      ? !Object.keys(value).length
      : false);
const list = (value, label, max = 5000) => {
  if (!Array.isArray(value) || value.length > max)
    throw Error("Apipost " + label + " 数组无效");
  return value;
};
const safe = (value) => {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 200 ||
    ["__proto__", "prototype", "constructor"].includes(value)
  )
    throw Error("Apipost标识/变量名无效");
  return value;
};

export function parseApipostScriptTasks(value, phase, internalOrigins = false) {
  if (empty(value)) return null;
  const tasks = list(value, phase, 16);
  const metadata = [];
  for (const task of tasks) {
    if (
      !object(task) ||
      Object.keys(task).some(
        (k) =>
          ![
            "type",
            "id",
            "name",
            "enabled",
            "data",
            ...(internalOrigins ? ["origin"] : []),
          ].includes(k),
      ) ||
      task.type !== "customScript" ||
      ![1, 0, -1].includes(task.enabled) ||
      typeof task.data !== "string" ||
      Buffer.byteLength(task.data, "utf8") > 65536
    )
      throw Error(
        "Apipost " +
          phase +
          " 仅支持自定义脚本及明确启停状态；其他任务语义不会丢弃",
      );
    safe(task.id);
    safe(task.name);
    metadata.push({ id: task.id, name: task.name, enabled: task.enabled });
  }
  const source = normalizeImportedScriptTasks({
    version: 1,
    before: tasks,
    after: [],
  }).before;
  const active = tasks.filter((task) => task.enabled === 1);
  const provenance = JSON.stringify(metadata);
  if (provenance.length > 1800)
    throw Error("Apipost脚本任务标识/名称总长度超过导入说明上限");
  // Preserve the existing one-block conversion exactly. Multiple blocks follow
  // observed original order in a shared lexical scope, with newline boundaries.
  const code =
    active.length === 1
      ? active[0].data
      : active
          .filter((task) => task.data && task.data !== "undefined")
          .map((task) => "\n" + task.data.trim() + "\n")
          .join("");
  if (Buffer.byteLength(code, "utf8") > 65536)
    throw Error("Apipost单阶段合并脚本超过64 KiB");
  return {
    code,
    source,
    note:
      phase +
      " 已启用脚本按原顺序转换；停用源码仅保留、不执行。原任务标识/名称/状态：" +
      provenance,
  };
}
