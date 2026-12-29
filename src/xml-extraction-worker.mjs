import { parentPort, workerData } from "node:worker_threads";
import { DOMParser } from "@xmldom/xmldom";
import xpath from "xpath";
function elementValue(element, depth = 0) {
  if (depth > 64) throw Error("XML 层级过深");
  const fields = Object.create(null);
  for (let i = 0; i < element.attributes.length; i++) {
    const a = element.attributes.item(i);
    fields["@" + a.name] = a.value;
  }
  const text = [];
  for (let child = element.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 3 || child.nodeType === 4)
      text.push(child.nodeValue);
    if (child.nodeType !== 1) continue;
    const name = child.nodeName;
    const value = elementValue(child, depth + 1);
    if (!Object.hasOwn(fields, name)) fields[name] = value;
    else if (Array.isArray(fields[name])) fields[name].push(value);
    else fields[name] = [fields[name], value];
  }
  const content = text.join("");
  if (!Object.keys(fields).length) return content;
  if (content.trim()) fields["#text"] = content;
  return fields;
}
try {
  const document = new DOMParser({
    onError: (level, message) => {
      throw Error("XML 格式错误: " + message);
    },
  }).parseFromString(workerData.body, "application/xml");
  const result = workerData.jsonPreview
    ? JSON.stringify({
        [document.documentElement.nodeName]: elementValue(
          document.documentElement,
        ),
      })
    : xpath.useNamespaces(workerData.namespaces)(
        workerData.expression,
        document,
      );
  let value = result;
  if (Array.isArray(result)) {
    if (!result.length) throw Error("XPath 没有匹配节点");
    const node = result[0];
    value = node.nodeValue ?? node.textContent;
  }
  if (
    !["string", "number", "boolean"].includes(typeof value) ||
    (typeof value === "number" && !Number.isFinite(value))
  )
    throw Error("XPath 结果不是有限标量");
  if (Buffer.byteLength(JSON.stringify(value)) > 256 * 1024)
    throw Error("XPath 提取结果最多 256 KiB");
  parentPort.postMessage({ value });
} catch (error) {
  parentPort.postMessage({ error: error.message });
}
