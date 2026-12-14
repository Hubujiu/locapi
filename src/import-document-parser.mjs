function assertUniqueJSONMembers(text) {
  const fail = () => {
    throw Error("Postman环境JSON存在重复成员或超出结构限制");
  };
  if (Buffer.byteLength(text, "utf8") > 4 * 1024 * 1024) fail();
  const tokens = text.matchAll(
    /"(?:\\.|[^"\\])*"|[{}\[\]:,]|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g,
  );
  let token = tokens.next(),
    nodes = 0;
  const take = () => {
    const raw = token.value?.[0];
    token = tokens.next();
    return raw;
  };
  const scan = (depth) => {
    if (++nodes > 50000 || depth > 50) fail();
    const raw = take();
    if (raw === "{") {
      const names = new Set();
      if (token.value?.[0] === "}") {
        take();
        return;
      }
      while (true) {
        const name = JSON.parse(take());
        if (names.has(name)) fail();
        names.add(name);
        take();
        scan(depth + 1);
        if (take() === "}") return;
      }
    }
    if (raw === "[") {
      if (token.value?.[0] === "]") {
        take();
        return;
      }
      while (true) {
        scan(depth + 1);
        if (take() === "]") return;
      }
    }
  };
  scan(0);
}
import {
  isPostmanEnvironmentDocument,
  environmentTextRequired,
} from "./postman-environment-import.mjs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let yamlMod;
const loadYAML = () => (yamlMod ??= require("yaml"));

// Match the existing HTTP body / stdio frame ceiling. Those envelopes can impose
// a smaller effective document limit; this does not enlarge transport limits.
export const IMPORT_DOCUMENT_MAX_BYTES = 12 * 1024 * 1024;
export function parseImportDocumentText(text) {
  if (typeof text !== "string") throw Error("导入文本必须是字符串");
  if (Buffer.byteLength(text, "utf8") > IMPORT_DOCUMENT_MAX_BYTES)
    throw Error("导入文本超过12MiB");
  let result,
    parsedJSON = false;
  try {
    result = JSON.parse(text);
    parsedJSON = true;
  } catch {
    result = loadYAML().parse(text, { maxAliasCount: 100, uniqueKeys: true });
  }
  // Reference resolution intentionally treats examples/extensions as literal.
  // Bound the entire parsed graph here, including those literal subtrees.
  const active = new Set();
  const stack = [{ iterator: [result].values(), depth: 0 }];
  let nodes = 0;
  while (stack.length) {
    const frame = stack.at(-1);
    const next = frame.iterator.next();
    if (next.done) {
      if (frame.parent) active.delete(frame.parent);
      stack.pop();
      continue;
    }
    if (++nodes > 50000) throw Error("导入文本数据超过节点上限");
    if (frame.depth > 50) throw Error("导入文本数据层级过深");
    const value = next.value;
    if (value === null || typeof value !== "object") continue;
    if (active.has(value)) throw Error("导入文本不支持循环别名");
    active.add(value);
    stack.push({
      parent: value,
      iterator: Object.values(value).values(),
      depth: frame.depth + 1,
    });
  }
  // Keep legacy JSON duplicate-member behavior for other document formats.
  if (isPostmanEnvironmentDocument(result)) {
    if (!parsedJSON) throw environmentTextRequired();
    assertUniqueJSONMembers(text);
  }
  return result;
}
