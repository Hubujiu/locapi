import { readdir, readFile } from "node:fs/promises";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { parsers } from "prettier/plugins/typescript";

const requestForm = "./requests/RequestForm";
const expectationForm = "./ExpectationSettingsForm";
const schemaTable = "./ResponseSchemaTable";
const editorColumns = "./EditorColumns";
const httpRequestParts = "./HTTPRequestParts";
const contracts = {
  "ProjectParameters.tsx": [["ScopedRequestForm", requestForm]],
  "DirectoryParameters.tsx": [["ScopedRequestForm", requestForm]],
  "PlanHTTPFields.tsx": [["ScopedRequestForm", "../requests/RequestForm"]],
  "RawBodyDescriptions.tsx": [["ParameterDraftTable", requestForm]],
  "PublicParameterTable.tsx": [],
  "FormBulkEditor.tsx": [],
  "RequestExamples.tsx": [["RawBodyDescriptions", "../RawBodyDescriptions"]],
  "DesignParameters.tsx": [
    ["RequestForm", requestForm, ["headers", "query", "path"]],
    ["RequestSchema", "./requests/RequestSchema"],
    ["RawRequestBody", "./RawRequestBody"],
  ],
  "RequestSchema.tsx": [
    ["ResponseBodyHeader", "../ResponseSchemaTools"],
    ["ResponseSchemaToolDialog", "../ResponseSchemaTools"],
    ["ResponseSchemaTable", "../ResponseSchemaTable"],
  ],
  "ResponseSchemaTools.tsx": [
    ["EditorColumns", editorColumns],
    ["ResponseSchemaTable", schemaTable],
    ["FormCodeDialog", "./FormCodeDialog"],
  ],
  "FormCodeDialog.tsx": [["EditorColumns", editorColumns]],
  "RawRequestBody.tsx": [
    ["RawHelper", "./RawHelper"],
    ["RawBodyDescriptions", "./RawBodyDescriptions"],
  ],
  "HTTPRequestParts.tsx": [
    ["RequestForm", requestForm, ["headers", "query", "path"]],
  ],
  "CaseDialog.tsx": [
    ["HTTPRequestParameters", httpRequestParts],
    ["HTTPResponsePane", httpRequestParts],
  ],
  "CaseWorkspace.tsx": [],
  "DesignResponses.tsx": [
    ["ResponseHeaderForm", requestForm],
    ["ExpectationSettingsForm", expectationForm],
    ["ResponseSchemaTable", schemaTable],
    ["ResponseSchemaToolDialog", "./ResponseSchemaTools"],
  ],
  "MockExpectation.tsx": [
    ["MockHeaderForm", requestForm],
    ["ExpectationSettingsForm", expectationForm],
    ["ResponseSchemaTable", schemaTable],
  ],
  "MockResponseEditor.tsx": [
    ["MockHeaderForm", requestForm],
    ["ExpectationSettingsForm", expectationForm],
    ["ResponseSchemaTable", schemaTable],
    ["ResponseSchemaToolDialog", "./ResponseSchemaTools"],
  ],
  "DataModels.tsx": [["ResponseSchemaToolDialog", "./ResponseSchemaTools"]],
  "MockWorkspace.tsx": [],
};
const forbidden = new Set([
  "EmptyParameterPreview",
  "EmptyParameterRow",
  "FormBulkPreview",
  "ScopedParameterGrid",
  "DesignPairs",
  "DebugPairs",
  "DesignPathParameters",
  "DebugForm",
  "MockHeaders",
]);
const primitiveTable = new Set([
  "Table",
  "table",
  "tr",
  "td",
  "th",
  "FormCell",
]);
const tableRoles = new Set(["table", "grid", "row", "cell", "columnheader"]);
const parameterHeaderLabels = new Set([
  "参数名",
  "参数值",
  "参数描述",
  "响应头值",
]);
const scope = new URL("../desktop/native-ui/", import.meta.url);

function visit(node, read) {
  if (Array.isArray(node)) {
    for (const child of node) visit(child, read);
  } else if (
    node &&
    typeof node === "object" &&
    typeof node.type === "string"
  ) {
    read(node);
    for (const [key, child] of Object.entries(node)) {
      if (key !== "parent" && key !== "tokens" && key !== "comments")
        visit(child, read);
    }
  }
}

function literal(node) {
  return node?.type === "JSXExpressionContainer"
    ? literal(node.expression)
    : node?.value;
}

export function lintUIForms(path, input) {
  const file = basename(path);
  const required = contracts[file];
  const errors = [];
  const jsx = [];
  const imports = new Map();
  const warn = (node, message) =>
    errors.push(`${path}:${node.loc.start.line}: ${message}`);
  const ast = parsers.typescript.parse(input, {});
  visit(ast, (node) => {
    if (
      [
        "FunctionDeclaration",
        "VariableDeclarator",
        "ClassDeclaration",
      ].includes(node.type) &&
      forbidden.has(node.id?.name)
    )
      warn(node, `旧参数表 ${node.id.name} 已退役，请使用共享表单。`);
    if (node.type === "ImportDeclaration") {
      const source = node.source.value;
      if (forbidden.has(basename(source).replace(/\.[cm]?[jt]sx?$/, "")))
        warn(node, `旧参数表 ${source} 已退役，请使用共享表单。`);
      for (const item of node.specifiers) {
        const name = item.imported?.name;
        if (forbidden.has(name)) warn(item, `旧参数表 ${name} 已退役。`);
        if (name) imports.set(item.local.name, { source, name });
      }
    }
    if (node.type !== "JSXOpeningElement") return;
    const name = node.name.name || node.name.property?.name;
    if (forbidden.has(name)) warn(node, `旧参数表 ${name} 已退役。`);
    if (!required) return;
    const attrs = Object.fromEntries(
      node.attributes
        .filter((item) => item.type === "JSXAttribute")
        .map((item) => [item.name.name, literal(item.value)]),
    );
    jsx.push({ name, attrs });
    if (
      primitiveTable.has(name) ||
      tableRoles.has(attrs.role) ||
      (["Field", "Input"].includes(name) &&
        parameterHeaderLabels.has(attrs.label))
    ) {
      warn(
        node,
        "参数及响应表格应使用 RequestForm、ResponseHeaderForm 或 ResponseSchemaTable。",
      );
    }
  });
  for (const [name, source, groups = [undefined]] of required || []) {
    for (const group of groups) {
      const found = jsx.some((item) => {
        const actual = imports.get(item.name);
        return (
          actual?.source === source &&
          actual.name === name &&
          (group === undefined || item.attrs.group === group)
        );
      });
      if (!found)
        errors.push(
          `${path}: 使用 ${source} 中的 ${name}${group ? `（${group}）` : ""}。`,
        );
    }
  }
  return errors;
}

export async function uiFormFiles(root = scope, prefix = "") {
  const files = [];
  const entries = await readdir(new URL(prefix, root), { withFileTypes: true });
  for (const entry of entries) {
    const file = prefix + entry.name;
    if (entry.isFile() && file.endsWith(".tsx")) files.push(file);
    if (
      entry.isDirectory() &&
      !entry.name.startsWith(".") &&
      !["node_modules", "target", "tests"].includes(entry.name)
    ) {
      files.push(...(await uiFormFiles(root, file + "/")));
    }
  }
  return files.sort();
}

async function main() {
  const files = await uiFormFiles();
  const errors = (
    await Promise.all(
      files.map(async (file) => {
        const input = await readFile(new URL(file, scope), "utf8");
        return lintUIForms(`desktop/native-ui/${file}`, input);
      }),
    )
  ).flat();
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`共享表单检查通过（${files.length} 个界面文件）`);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await main();
