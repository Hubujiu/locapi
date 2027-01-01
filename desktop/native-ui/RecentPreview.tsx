import { ParameterDraftTable } from "./requests/RequestForm";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Clipboard,
  Scroll,
  View,
  colorScheme,
  computed,
  signal,
  type Bounds,
  type JSX,
} from "nsh";
import { stripComments } from "jsonc-parser";
import { Button, Glyph, Label, caption, colors, locale, row } from "./controls";
import { CodePreview } from "./CodeEditor";
import { DocumentPreview } from "./DocumentPreview";
import { SidePanel } from "./SidePanel";
import { ConsoleEntries, CookieTable, EmptyData, EmptyEvidence, HeaderEvidence } from "./ResponseEvidence";
import { PreviewDetailSkeleton } from "./Skeleton";
import { UnderlineTabs } from "./UnderlineTabs";
import { Badge, protocolBadgeColor } from "./primitives";
import { rawBodySchema } from "./raw-body-json";
import { prettyResponseJSON } from "../../src/shared/response-json.js";
import {
  httpRequestHeaderRows,
  httpResponseHeaderRows,
} from "../../src/shared/http-response-headers.js";
import { workspaceMockURL } from "../../src/shared/mock-target.js";
import {
  interfaceStatuses,
  resolveInterfaceStatus,
} from "../../src/shared/interface-status-model.js";
import {
  defaultResponseExpectations,
  schemaKind,
} from "../../src/shared/design-response-model.js";
import {
  documentationResponses,
  hasSchema,
} from "../../src/shared/request-documentation-model.js";
import { schemaRows } from "../../src/shared/schema-edit-model.js";
import { attributeOptions } from "../../src/shared/attribute-model.js";
import { httpRequestMethodLabels } from "../../src/shared/auth-field-model.js";
import { resolveEffectiveAuth } from "../../src/shared/debug-auth-choice.js";
import type { RecordData, Workspace } from "./workspace";

export type Preview = {
  ticket: number;
  kind: "saved" | "sent" | "protocol";
  data?: RecordData;
  error?: string;
};
export type RecentExportState = {
  busy?: boolean;
  message?: string;
  error?: boolean;
};
function text(value: unknown) {
  if (typeof value !== "string")
    return value == null ? "" : JSON.stringify(value, null, 2);
  return value;
}
function pairs(value: any): [string, any][] {
  if (Array.isArray(value))
    return value
      .filter((item) => item && item.enabled !== false && item.key)
      .map((item) => [item.key, item.value]);
  return Object.entries(value || {});
}
// prettyResponseJSON limits depth and puts every non-empty container on
// separate lines. Derive the gutter controls without parsing numeric values
// again or changing any part of the displayed body.
function historyFolds(formatted: string | null) {
  const starts: number[] = [];
  const ranges: { startLine: number; endLine: number }[] = [];
  formatted?.split("\n").forEach((line, i) => {
    if (line.endsWith("{") || line.endsWith("[")) starts.push(i);
    else if (/^\s*[}\]]/.test(line)) {
      const startLine = starts.pop();
      if (startLine !== undefined && i > startLine + 1)
        ranges.push({ startLine, endLine: i - 1 });
    }
  });
  return ranges.sort((a, b) => a.startLine - b.startLine);
}

function Code(p: { value: unknown; id?: string; label?: string; history?: boolean }) {
  const raw = computed(() => text(p.value));
  const formatted = computed(() => prettyResponseJSON(raw()));
  const folds = computed(() => p.history ? historyFolds(formatted()) : undefined);
  return (
    <CodePreview
      id={p.id}
      label={p.label ?? "代码预览"}
      value={formatted() ?? (raw() || caption("暂无数据"))}
      language={formatted() === null ? "text" : "json"}
      foldRanges={folds()}
      initialFolds={folds()?.slice(1)}
    />
  );
}
function PairTable(p: {
  w: Workspace;
  prefix: string;
  items: [string, any][];
  emptyMessage?: string;
}) {
  if (!p.items.length && p.emptyMessage)
    return <EmptyEvidence message={p.emptyMessage} />;
  if (p.prefix.endsWith("-header"))
    return <HeaderEvidence w={p.w} prefix={p.prefix}
      rows={p.items.map(([key, value]) => [key, Array.isArray(value) ? value.join("\n") : text(value)])} />;
  return (
    <ParameterDraftTable
      w={p.w}
      prefix={p.prefix}
      initial={p.items.map(([key, value]) => ({
        key,
        value: Array.isArray(value) ? value.join("\n") : text(value),
      }))}
    />
  );
}

function PreviewTabs(p: {
  label: string;
  labels: string[];
  counts: (number | undefined)[];
  index: number;
  choose: (index: number) => void;
}) {
  return (
    <UnderlineTabs
      prefix={"preview-tab-" + p.label + "-"}
      label={caption(p.label)}
      items={p.labels.map((label, i) => ({ key: String(i), label, count: p.counts[i] || undefined }))}
      value={String(p.index)}
      onChange={(value) => p.choose(Number(value))}
      overflow
      fontSize={13}
      gap={6}
      tabPadding={9}
      height={35}
    />
  );
}
function Payload(p: { w: Workspace; request: RecordData }) {
  return (
    <If
      when={["urlencoded", "form-data"].includes(p.request.bodyType)}
      else={
        p.request.body == null || p.request.body === "" ? (
          <EmptyEvidence message="未定义请求体" />
        ) : (
          <Code history id="sent-request-body-json" value={p.request.body} />
        )
      }
    >
      {() => (
        <PairTable
          w={p.w}
          prefix="sent-form"
          emptyMessage="未定义请求体"
          items={pairs(p.request.form)}
        />
      )}
    </If>
  );
}
function timestamp(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(pad)
    .join("-");
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map(pad)
    .join(":");
  return day + " " + time;
}
function previewSurface() {
  return {
    borderWidth: 1,
    borderColor: colors().line,
    borderRadius: cornerRadius,
    backgroundColor: colors().bg,
    overflow: "hidden" as const,
  };
}

type PreviewParamRow = {
  key: string;
  value: string;
  required: boolean;
  type: string;
  description: string;
};

function formatSchemaType(node: any): string {
  if (!node || typeof node !== "object") return schemaKind(node);
  if (node.type === "array") {
    if (
      node.items &&
      typeof node.items === "object" &&
      !Array.isArray(node.items)
    ) {
      const inner = formatSchemaType(node.items);
      return inner && inner !== "未指定" ? "array[" + inner + "]" : "array";
    }
    return "array";
  }
  return schemaKind(node);
}

function parameterRows(value: unknown): PreviewParamRow[] {
  const rows: RecordData[] = Array.isArray(value)
    ? value.filter((item) => item?.key && item.enabled !== false)
    : Object.entries(value || {}).map(([key, item]) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? { key, ...item }
          : { key, value: item },
      );
  return rows.map((item) => ({
    key: String(item.key || ""),
    value:
      item.type === "file" ? String(item.filename || "") : text(item.value),
    required: item.required === true,
    type:
      item.type === "file"
        ? "file"
        : formatSchemaType(item.schema ?? { type: item.type || "string" }),
    description: typeof item.description === "string" ? item.description : "",
  }));
}

function PreviewSectionHeading(p: { icon: string; label: string }) {
  return (
    <View style={{ ...row, gap: 8, minHeight: 24 }}>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 5,
          backgroundColor: colors().panel,
          borderWidth: 1,
          borderColor: colors().line,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Glyph name={p.icon} size={13} color={colors().secondary} />
      </View>
      <Label size={14} bold color={colors().text}>
        {p.label}
      </Label>
    </View>
  );
}

function PreviewBlockTitle(p: { label: string; children?: JSX.Element }) {
  return (
    <View style={{ ...row, gap: 8, flexWrap: "wrap", minHeight: 22 }}>
      <View
        style={{
          width: 3,
          height: 14,
          borderRadius: 1.5,
          backgroundColor: colors().blue,
          flexShrink: 0,
        }}
      />
      <Label bold size={13} color={colors().text}>
        {p.label}
      </Label>
      {p.children}
    </View>
  );
}

function methodPillBackground(method: string) {
  const key = (method || "GET").trim().toUpperCase();
  const dark = colorScheme() === "dark";
  if (key === "GET")
    return dark ? "rgba(52,211,153,0.16)" : "rgba(4,120,87,0.10)";
  if (key === "POST")
    return dark ? "rgba(251,191,36,0.16)" : "rgba(180,83,9,0.10)";
  if (key === "PUT")
    return dark ? "rgba(130,181,255,0.16)" : "rgba(29,78,216,0.10)";
  if (key === "PATCH")
    return dark ? "rgba(196,165,250,0.16)" : "rgba(109,40,217,0.10)";
  if (key === "DELETE" || key === "DEL")
    return dark ? "rgba(252,165,165,0.16)" : "rgba(185,28,28,0.10)";
  return dark ? "rgba(148,163,184,0.16)" : "rgba(71,85,105,0.10)";
}

function PreviewMethodPill(p: { method: string }) {
  const method = () => (p.method || "GET").trim().toUpperCase();
  return (
    <View
      style={{
        ...row,
        justifyContent: "center",
        minHeight: 22,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 4,
        backgroundColor: methodPillBackground(method()),
        flexShrink: 0,
      }}
    >
      <Label
        size={12}
        tabular
        color={protocolBadgeColor(method())}
        style={{ fontWeight: "600" }}
      >
        {method()}
      </Label>
    </View>
  );
}

function PreviewParamTable(p: {
  rows: PreviewParamRow[];
  prefix?: string;
  tableId?: string;
  showWhenEmpty?: boolean;
}) {
  const columns = [
    { key: "name", label: caption("参数名"), flex: 1.45, minWidth: 92 },
    { key: "value", label: caption("参数值"), flex: 1.45, minWidth: 92 },
    { key: "required", label: caption("是否必填"), flex: 0.85, minWidth: 68 },
    { key: "type", label: caption("参数类型"), flex: 0.95, minWidth: 74 },
    { key: "description", label: caption("描述"), flex: 1.65, minWidth: 96 },
  ];
  return (
    <If when={p.rows.length > 0 || p.showWhenEmpty}>
      {() => (
        <View role="table" testID={p.tableId} style={previewSurface()}>
          <View
            role="row"
            style={{
              ...row,
              minHeight: 38,
              borderBottomWidth: 1,
              borderColor: colors().line,
              backgroundColor: colors().bg,
              paddingHorizontal: 6,
            }}
          >
            <Each of={columns} key={(col) => col.key}>
              {(col) => (
                <View
                  role="columnheader"
                  style={{
                    flex: col().flex,
                    minWidth: col().minWidth,
                    paddingHorizontal: 8,
                    paddingVertical: 8,
                    justifyContent: "center",
                  }}
                >
                  <Label
                    size={12}
                    color={colors().muted}
                    style={{ fontWeight: "500" }}
                  >
                    {col().label}
                  </Label>
                </View>
              )}
            </Each>
          </View>
          <If when={p.rows.length > 0} else={<EmptyData />}>
            {() => (
              <View>
                <Each of={p.rows}>
                  {(item, index) => (
                    <View
                      role="row"
                      style={{
                        ...row,
                        alignItems: "flex-start",
                        minHeight: 40,
                        borderTopWidth: index() > 0 ? 1 : 0,
                        borderColor: colors().line,
                        paddingHorizontal: 6,
                        paddingVertical: 9,
                      }}
                    >
                      <View
                        role="cell"
                        testID={
                          p.prefix ? p.prefix + "-key-" + index() : undefined
                        }
                        style={{
                          flex: columns[0].flex,
                          minWidth: columns[0].minWidth,
                          paddingHorizontal: 8,
                        }}
                      >
                        <Label
                          wrap
                          size={13}
                          color={colors().text}
                          style={{ userSelect: "text" }}
                        >
                          {item().key || "-"}
                        </Label>
                      </View>
                      <View
                        role="cell"
                        testID={
                          p.prefix ? p.prefix + "-value-" + index() : undefined
                        }
                        style={{
                          flex: columns[1].flex,
                          minWidth: columns[1].minWidth,
                          paddingHorizontal: 8,
                        }}
                      >
                        <Label
                          wrap
                          size={13}
                          color={item().value ? colors().text : colors().muted}
                          style={{ userSelect: "text" }}
                        >
                          {item().value || "-"}
                        </Label>
                      </View>
                      <View
                        role="cell"
                        testID={
                          p.prefix
                            ? p.prefix + "-required-" + index()
                            : undefined
                        }
                        style={{
                          flex: columns[2].flex,
                          minWidth: columns[2].minWidth,
                          paddingHorizontal: 8,
                        }}
                      >
                        <Label size={13} color={colors().text}>
                          {item().required ? caption("是") : caption("否")}
                        </Label>
                      </View>
                      <View
                        role="cell"
                        testID={
                          p.prefix ? p.prefix + "-type-" + index() : undefined
                        }
                        style={{
                          flex: columns[3].flex,
                          minWidth: columns[3].minWidth,
                          paddingHorizontal: 8,
                        }}
                      >
                        <Label
                          wrap
                          size={13}
                          color={colors().text}
                          style={{ userSelect: "text" }}
                        >
                          {item().type || "string"}
                        </Label>
                      </View>
                      <View
                        role="cell"
                        testID={
                          p.prefix
                            ? p.prefix + "-description-" + index()
                            : undefined
                        }
                        style={{
                          flex: columns[4].flex,
                          minWidth: columns[4].minWidth,
                          paddingHorizontal: 8,
                        }}
                      >
                        <Label
                          wrap
                          size={13}
                          color={
                            item().description.trim()
                              ? colors().text
                              : colors().muted
                          }
                          style={{ userSelect: "text" }}
                        >
                          {item().description.trim() || "-"}
                        </Label>
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            )}
          </If>
        </View>
      )}
    </If>
  );
}

type SchemaTreeNode = {
  id: string;
  name: string;
  typeLabel: string;
  required: boolean;
  description: string;
  example: unknown;
  children: SchemaTreeNode[];
};

function hasMeaningfulSchema(schema: any): boolean {
  if (!hasSchema(schema)) return false;
  if (typeof schema === "boolean") return true;
  if (typeof schema !== "object" || Array.isArray(schema)) return false;
  const props =
    schema.properties && typeof schema.properties === "object"
      ? Object.keys(schema.properties)
      : [];
  if (props.length > 0) return true;
  if (schema.$ref || schema.$dynamicRef || schema.$recursiveRef) return true;
  if (schema.items && typeof schema.items === "object") return true;
  if (
    Array.isArray(schema.allOf) ||
    Array.isArray(schema.anyOf) ||
    Array.isArray(schema.oneOf)
  )
    return true;
  if (schema.type && schema.type !== "object") return true;
  if (typeof schema.description === "string" && schema.description.trim())
    return true;
  if (Object.hasOwn(schema, "example")) return true;
  if (schema.additionalProperties) return true;
  return false;
}

function orderedPropertyKeys(node: any): string[] {
  if (!node?.properties || typeof node.properties !== "object") return [];
  const keys = Object.keys(node.properties);
  if (!Array.isArray(node["x-schema-orders"])) return keys;
  const set = new Set(keys);
  return [...new Set([...node["x-schema-orders"], ...keys])].filter((k) =>
    set.has(k),
  );
}

function buildSchemaTree(schema: any, exampleRoot: unknown): SchemaTreeNode[] {
  if (!schema || typeof schema !== "object") return [];
  const visited = { count: 0 };

  function makeNode(
    node: any,
    name: string,
    required: boolean,
    exampleValue: unknown,
    idPrefix: string,
    depth: number,
  ): SchemaTreeNode {
    const resolvedExample =
      exampleValue !== undefined
        ? exampleValue
        : node && typeof node === "object" && Object.hasOwn(node, "example")
          ? node.example
          : undefined;
    const result: SchemaTreeNode = {
      id: idPrefix,
      name,
      typeLabel: formatSchemaType(node),
      required,
      description:
        typeof node?.description === "string" ? node.description.trim() : "",
      example:
        resolvedExample !== undefined &&
        (typeof resolvedExample !== "object" || resolvedExample === null)
          ? resolvedExample
          : undefined,
      children: [],
    };
    if (
      !node ||
      typeof node !== "object" ||
      node.$ref ||
      depth > 12 ||
      visited.count > 400
    ) {
      return result;
    }
    visited.count++;
    const reqSet = new Set<string>(
      Array.isArray(node.required) ? node.required : [],
    );
    const propKeys = orderedPropertyKeys(node);
    if (propKeys.length > 0) {
      const objEx =
        exampleValue &&
        typeof exampleValue === "object" &&
        !Array.isArray(exampleValue)
          ? (exampleValue as RecordData)
          : undefined;
      for (const key of propKeys) {
        const childEx =
          objEx && Object.hasOwn(objEx, key) ? objEx[key] : undefined;
        result.children.push(
          makeNode(
            node.properties[key],
            key,
            reqSet.has(key),
            childEx,
            idPrefix + "." + key,
            depth + 1,
          ),
        );
      }
    } else if (
      node.type === "array" &&
      node.items &&
      typeof node.items === "object" &&
      !Array.isArray(node.items)
    ) {
      const itemEx = Array.isArray(exampleValue) ? exampleValue[0] : undefined;
      const itemProps = orderedPropertyKeys(node.items);
      if (itemProps.length > 0) {
        const itemReq = new Set<string>(
          Array.isArray(node.items.required) ? node.items.required : [],
        );
        const objEx =
          itemEx && typeof itemEx === "object" && !Array.isArray(itemEx)
            ? (itemEx as RecordData)
            : undefined;
        for (const key of itemProps) {
          const childEx =
            objEx && Object.hasOwn(objEx, key) ? objEx[key] : undefined;
          result.children.push(
            makeNode(
              node.items.properties[key],
              key,
              itemReq.has(key),
              childEx,
              idPrefix + "[]." + key,
              depth + 1,
            ),
          );
        }
      } else if (
        node.items.items ||
        Array.isArray(node.items.allOf) ||
        Array.isArray(node.items.anyOf) ||
        Array.isArray(node.items.oneOf)
      ) {
        result.children.push(
          makeNode(
            node.items,
            caption("数组项"),
            false,
            itemEx,
            idPrefix + "[]",
            depth + 1,
          ),
        );
      }
    }
    for (const kind of ["allOf", "anyOf", "oneOf"]) {
      if (!Array.isArray(node[kind])) continue;
      node[kind].forEach((branch: any, idx: number) => {
        result.children.push(
          makeNode(
            branch,
            kind + " " + (idx + 1),
            false,
            exampleValue,
            idPrefix + "." + kind + idx,
            depth + 1,
          ),
        );
      });
    }
    return result;
  }

  const topProps = orderedPropertyKeys(schema);
  if (topProps.length > 0 && !schema.$ref) {
    const reqSet = new Set<string>(
      Array.isArray(schema.required) ? schema.required : [],
    );
    const objEx =
      exampleRoot &&
      typeof exampleRoot === "object" &&
      !Array.isArray(exampleRoot)
        ? (exampleRoot as RecordData)
        : undefined;
    return topProps.map((key) =>
      makeNode(
        schema.properties[key],
        key,
        reqSet.has(key),
        objEx && Object.hasOwn(objEx, key) ? objEx[key] : undefined,
        key,
        0,
      ),
    );
  }
  return [makeNode(schema, caption("根节点"), false, exampleRoot, "$root", 0)];
}

function showInlineValue(value: unknown) {
  return value === null ? "null" : value === "" ? '""' : text(value);
}

function SchemaTreeBranch(p: {
  node: SchemaTreeNode;
  depth?: number;
  gutter?: boolean;
}) {
  const open = signal(true);
  const hasChildren = () => p.node.children.length > 0;
  const childGutter = () =>
    p.node.children.some((child) => child.children.length > 0);
  const colon = () => (locale() === "en" ? ": " : "： ");
  const contentOffset = () => (p.gutter ? 24 : 0);
  return (
    <View style={{ gap: 4 }}>
      <View style={{ ...row, gap: 6, flexWrap: "wrap", minHeight: 24 }}>
        <If when={Boolean(p.gutter)}>
          {() => (
            <View
              style={{
                width: 18,
                height: 18,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <If when={hasChildren()}>
                {() => (
                  <Button
                    title={open() ? caption("折叠") : caption("展开")}
                    icon={open() ? "chevron-down" : "chevron-right"}
                    size={11}
                    color={colors().muted}
                    style={{
                      width: 18,
                      height: 18,
                      paddingHorizontal: 0,
                      borderRadius: 4,
                    }}
                    onPress={() => open.set(!open())}
                  />
                )}
              </If>
            </View>
          )}
        </If>
        <View
          style={{
            backgroundColor: colors().panel,
            borderRadius: 4,
            paddingHorizontal: 6,
            paddingVertical: 2,
          }}
        >
          <Label
            mono
            wrap
            size={12}
            color={colors().text}
            style={{ userSelect: "text" }}
          >
            {p.node.name}
          </Label>
        </View>
        <Label size={12} color={colors().secondary}>
          {p.node.typeLabel}
        </Label>
        <If when={p.node.required}>
          {() => (
            <Label
              size={12}
              color={colors().amberInk}
              style={{ fontWeight: "500" }}
            >
              {caption("必填")}
            </Label>
          )}
        </If>
      </View>
      <If when={p.node.example !== undefined || Boolean(p.node.description)}>
        {() => (
          <View style={{ gap: 2, paddingLeft: contentOffset() + 2 }}>
            <If when={p.node.example !== undefined}>
              {() => (
                <Label
                  wrap
                  size={12}
                  color={colors().muted}
                  style={{ userSelect: "text" }}
                >
                  {caption("示例值") +
                    colon() +
                    showInlineValue(p.node.example)}
                </Label>
              )}
            </If>
            <If when={Boolean(p.node.description)}>
              {() => (
                <Label
                  wrap
                  size={12}
                  color={colors().muted}
                  style={{ userSelect: "text" }}
                >
                  {caption("描述") + colon() + p.node.description}
                </Label>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={hasChildren() && open()}>
        {() => (
          <View
            style={{
              marginLeft: 8,
              paddingLeft: 16,
              marginTop: 4,
              borderLeftWidth: 1,
              borderColor: colors().line,
              gap: 10,
            }}
          >
            <Each of={p.node.children} key={(child) => child.id}>
              {(child) => (
                <SchemaTreeBranch
                  node={child()}
                  depth={(p.depth ?? 0) + 1}
                  gutter={childGutter()}
                />
              )}
            </Each>
          </View>
        )}
      </If>
    </View>
  );
}

function parseExampleJSON(example: unknown) {
  if (typeof example !== "string") return example;
  if (!example.trim() || example.length > 65536) return undefined;
  try {
    return JSON.parse(stripComments(example));
  } catch {
    return undefined;
  }
}

function SplitSchemaExampleCard(p: {
  schema?: any;
  example?: unknown;
  narrow: boolean;
  alwaysSplit?: boolean;
  cardId?: string;
  schemaPaneId?: string;
  examplePaneId?: string;
  exampleTitleId?: string;
  exampleCodeId?: string;
}) {
  const showSchema = () => p.schema !== undefined;
  const hasExample = () => p.example !== undefined && p.example !== "";
  const showExample = () =>
    hasExample() || (Boolean(p.alwaysSplit) && showSchema());
  const split = () => showSchema() && showExample();
  const parsed = computed(() => parseExampleJSON(p.example));
  const tree = computed(() =>
    showSchema() ? buildSchemaTree(p.schema, parsed()) : [],
  );
  const rootGutter = () => tree().some((node) => node.children.length > 0);

  const paneHeader = (title: string, id?: string) => (
    <View
      testID={id}
      style={{
        backgroundColor: colors().panel,
        borderBottomWidth: 1,
        borderColor: colors().line,
        paddingHorizontal: 14,
        paddingVertical: 9,
      }}
    >
      <Label bold size={12} color={colors().text}>
        {caption(title)}
      </Label>
    </View>
  );

  return (
    <View
      testID={p.cardId}
      style={{
        ...previewSurface(),
        flexDirection: split() && !p.narrow ? "row" : "column",
        minHeight: split() && !p.narrow ? 184 : undefined,
      }}
    >
      <If when={showSchema()}>
        {() => (
          <View
            testID={p.schemaPaneId}
            style={{
              flex: split() && !p.narrow ? 1 : undefined,
              minWidth: 0,
            }}
          >
            {paneHeader("数据结构")}
            <If when={tree().length > 0} else={<Code value={p.schema} />}>
              {() => (
                <View style={{ gap: 12, padding: 14 }}>
                  <Each of={tree()} key={(node) => node.id}>
                    {(node) => (
                      <SchemaTreeBranch node={node()} gutter={rootGutter()} />
                    )}
                  </Each>
                </View>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={showExample()}>
        {() => (
          <View
            testID={p.examplePaneId}
            style={{
              flex: split() && !p.narrow ? 1 : undefined,
              minWidth: 0,
              borderLeftWidth: split() && !p.narrow ? 1 : 0,
              borderTopWidth: split() && p.narrow ? 1 : 0,
              borderColor: colors().line,
            }}
          >
            {paneHeader("示例", p.exampleTitleId)}
            <If when={hasExample()} else={<EmptyData message="暂无示例" />}>
              {() => (
                <Code id={p.exampleCodeId} label="示例" value={p.example} />
              )}
            </If>
          </View>
        )}
      </If>
    </View>
  );
}

function SchemaPreview(p: { schema: any; example: unknown; narrow: boolean }) {
  const rows = computed(() => {
    try {
      return schemaRows(p.schema);
    } catch {
      return [];
    }
  });
  const parsed = computed(() => parseExampleJSON(p.example));
  const fieldValue = (field: ReturnType<typeof schemaRows>[number]) => {
    let value: any = parsed();
    for (let i = 0; i < field.path.length; i++) {
      const step = field.path[i];
      const key = step === "properties" ? field.path[++i] : 0;
      if (step !== "properties" && step !== "items")
        return field.schema?.example;
      value =
        value != null && Object.hasOwn(Object(value), key)
          ? value[key]
          : undefined;
    }
    return value === undefined ? field.schema?.example : value;
  };
  const fields = computed<PreviewParamRow[]>(() =>
    rows()
      .filter((field) => field.depth > 0)
      .map((field) => {
        const val = fieldValue(field);
        return {
          key: field.name,
          value: val === undefined ? "" : showInlineValue(val),
          required: Boolean(field.required),
          type: formatSchemaType(field.schema),
          description:
            typeof field.schema?.description === "string"
              ? field.schema.description
              : "",
        };
      }),
  );
  return (
    <View style={{ gap: 10 }}>
      <SplitSchemaExampleCard
        schema={p.schema}
        example={p.example}
        narrow={p.narrow}
        alwaysSplit
        cardId="recent-preview-body-schema"
        schemaPaneId="recent-preview-schema-pane"
        examplePaneId="recent-preview-example-pane"
        exampleTitleId="recent-preview-example-title"
        exampleCodeId="recent-preview-example-code"
      />
      <PreviewParamTable
        prefix="recent-body"
        tableId="recent-preview-body-fields"
        rows={fields()}
      />
    </View>
  );
}

function bodySectionTitle(bodyType: string) {
  const kind = String(bodyType || "").trim();
  const isEn = locale() === "en";
  if (kind === "json")
    return isEn ? "Request body (raw-json)" : "请求参数（raw-json）";
  if (kind === "raw")
    return isEn ? "Request body (raw-text)" : "请求参数（raw-text）";
  if (kind === "form-data")
    return isEn ? "Body parameters (form-data)" : "Body请求参数（form-data）";
  if (kind === "urlencoded")
    return isEn ? "Body parameters (urlencoded)" : "Body请求参数（urlencoded）";
  if (kind === "binary")
    return isEn ? "Body parameters (binary)" : "Body请求参数（binary）";
  if (kind === "msgpack")
    return isEn ? "Body parameters (msgpack)" : "Body请求参数（msgpack）";
  return isEn ? `Request body (${kind})` : `请求参数（${kind}）`;
}

function SavedPayload(p: { request: RecordData; narrow: boolean }) {
  const type = () => p.request.bodyType;
  const form = () => ["urlencoded", "form-data"].includes(type());
  const body = () => p.request.body;
  const schema = computed(() => {
    if (type() !== "json" && type() !== "raw") return undefined;
    if (hasMeaningfulSchema(p.request.schema)) return p.request.schema;
    if (type() !== "json" || !text(body()).trim()) return undefined;
    try {
      return rawBodySchema(text(body()), undefined);
    } catch {
      return undefined;
    }
  });
  const example = () =>
    text(body()).trim()
      ? body()
      : schema()?.example !== undefined
        ? JSON.stringify(schema()?.example)
        : undefined;
  return (
    <View style={{ gap: 10 }}>
      <PreviewBlockTitle label={bodySectionTitle(type())} />
      <If
        when={schema() !== undefined}
        else={
          <If
            when={form()}
            else={
              <If
                when={body() != null && body() !== ""}
                else={
                  <View style={previewSurface()}>
                    <EmptyData />
                  </View>
                }
              >
                {() => (
                  <View style={previewSurface()}>
                    <Code value={body()} />
                  </View>
                )}
              </If>
            }
          >
            {() => (
              <PreviewParamTable
                prefix="recent-form"
                rows={parameterRows(p.request.form)}
                showWhenEmpty
              />
            )}
          </If>
        }
      >
        {() => (
          <SchemaPreview
            schema={schema()}
            example={example()}
            narrow={p.narrow}
          />
        )}
      </If>
    </View>
  );
}

function primaryResponseMedia(content: any): [string, any] | undefined {
  if (!content || typeof content !== "object" || Array.isArray(content))
    return undefined;
  const entries = Object.entries(content).filter(
    ([, entry]) => entry && typeof entry === "object",
  );
  if (!entries.length) return undefined;
  return (
    entries.find(([media]) => media.toLowerCase().includes("json")) ??
    entries[0]
  );
}

function responseHeaderRows(
  definitionHeaders: any,
  exampleHeaders: any,
): PreviewParamRow[] {
  const defined = Object.entries(definitionHeaders || {}).map(
    ([key, header]: [string, any]) => ({
      key,
      value:
        header?.example === undefined
          ? ""
          : typeof header.example === "string"
            ? header.example
            : text(header.example),
      required: header?.required === true,
      type: formatSchemaType(header?.schema ?? { type: "string" }),
      description:
        typeof header?.description === "string" ? header.description : "",
    }),
  );
  const seen = new Set(defined.map((item) => item.key.toLowerCase()));
  const extra = pairs(exampleHeaders)
    .filter(([key]) => !seen.has(key.toLowerCase()))
    .map(([key, value]) => ({
      key,
      value: Array.isArray(value) ? value.join(", ") : text(value),
      required: false,
      type: "string",
      description: "",
    }));
  const merged = [...defined, ...extra];
  if (
    merged.length === 1 &&
    !defined.length &&
    merged[0].key.toLowerCase() === "content-type"
  ) {
    return [];
  }
  return merged;
}

function SavedResponseExamples(p: { request: RecordData; narrow: boolean }) {
  const tabs = computed<(RecordData & { key: string; label: string })[]>(() => {
    const definitions: RecordData[] =
      p.request.responses?.length || p.request.graphqlEditorVersion === 1
        ? documentationResponses(p.request)
        : defaultResponseExpectations();
    const saved: RecordData[] = p.request.examples || [];
    const entries = definitions.flatMap((definition) => {
      const primary = primaryResponseMedia(definition.content);
      const schema =
        primary && hasMeaningfulSchema(primary[1]?.schema)
          ? primary[1].schema
          : undefined;
      const sameStatus = saved.filter(
        (example) => String(example.status) === String(definition.status),
      );
      const inline = Object.entries(
        definition.content || {},
      ).flatMap<RecordData>(([, entry]: [string, any]) => {
        if (!entry || typeof entry !== "object") return [];
        const mediaSchema = hasMeaningfulSchema(entry.schema)
          ? entry.schema
          : schema;
        return [
          ...(Object.hasOwn(entry, "example")
            ? [{ body: entry.example, schema: mediaSchema }]
            : []),
          ...Object.entries(entry.examples || {}).flatMap(
            ([key, value]: [string, any]) =>
              value && Object.hasOwn(value, "value")
                ? [
                    {
                      name: value.summary || key,
                      body: value.value,
                      schema: mediaSchema,
                    },
                  ]
                : [],
          ),
        ];
      });
      const examples = [...sameStatus, ...inline];
      return examples.length
        ? examples.map((example) => ({
            ...example,
            status: definition.status,
            name: example.name || definition.description,
            schema: example.schema ?? schema,
            definedHeaders: definition.headers,
          }))
        : [
            {
              status: definition.status,
              name: definition.description,
              schema,
              definedHeaders: definition.headers,
            },
          ];
    });
    return [
      ...entries,
      ...saved.filter(
        (example) =>
          !definitions.some(
            (definition) =>
              String(definition.status) === String(example.status),
          ),
      ),
    ].map((entry: RecordData, index) => ({
      ...entry,
      key: String(index),
      label:
        caption(entry.name || "响应示例") +
        (entry.status == null ? "" : "(" + entry.status + ")"),
    }));
  });
  const selected = signal("0");
  const current = () => tabs()[Number(selected())] ?? tabs()[0];
  const headers = () =>
    responseHeaderRows(current()?.definedHeaders, current()?.headers);
  const schema = () => current()?.schema;
  const body = () => current()?.body;
  const hasBody = () => body() !== undefined && body() !== "";
  const hasContent = () => schema() !== undefined || hasBody();
  return (
    <View style={{ gap: 10 }}>
      <PreviewSectionHeading
        icon="recent-examples"
        label={caption("响应示例")}
      />
      <If when={tabs().length}>
        {() => (
          <UnderlineTabs
            items={tabs().map(({ key, label }) => ({ key, label }))}
            label="响应示例"
            value={selected()}
            onChange={selected.set}
            prefix="recent-preview-example-"
            overflow
            height={36}
          />
        )}
      </If>
      <PreviewParamTable prefix="recent-example-header" rows={headers()} />
      <If
        when={hasContent()}
        else={
          <View testID="recent-preview-response-empty">
            <EmptyData />
          </View>
        }
      >
        {() => (
          <SplitSchemaExampleCard
            schema={schema()}
            example={
              hasBody() ? (body() === null ? "null" : body()) : undefined
            }
            narrow={p.narrow}
            cardId="recent-preview-response-card"
            schemaPaneId="recent-preview-response-schema-pane"
            examplePaneId="recent-preview-response-example-pane"
          />
        )}
      </If>
    </View>
  );
}

function SavedMockAddress(p: { w: Workspace; request: RecordData }) {
  const address = () =>
    workspaceMockURL(p.w.localOrigin(), p.w.project()!, p.request);
  const typeColumn = { width: 120, paddingHorizontal: 14, flexShrink: 0 };
  return (
    <View style={{ gap: 10 }}>
      <PreviewSectionHeading icon="helper-mock" label={caption("Mock 地址")} />
      <View
        role="table"
        testID="recent-preview-mock-table"
        style={previewSurface()}
      >
        <View
          role="row"
          style={{
            ...row,
            minHeight: 38,
            borderBottomWidth: 1,
            borderColor: colors().line,
            backgroundColor: colors().bg,
          }}
        >
          <Label
            size={12}
            color={colors().muted}
            style={{ ...typeColumn, fontWeight: "500" }}
          >
            {caption("Mock 类型")}
          </Label>
          <Label
            size={12}
            color={colors().muted}
            style={{ paddingLeft: 8, fontWeight: "500" }}
          >
            {caption("Mock 地址")}
          </Label>
        </View>
        <View
          role="row"
          style={{
            ...row,
            minHeight: 42,
            paddingRight: 10,
            paddingVertical: 8,
          }}
        >
          <Label size={13} color={colors().text} style={typeColumn}>
            {caption("本地 Mock")}
          </Label>
          <View
            style={{ ...row, flex: 1, minWidth: 0, paddingLeft: 8, gap: 8 }}
          >
            <Label
              id="recent-preview-mock-url"
              wrap
              mono
              size={12}
              color={colors().text}
              style={{ flex: 1, minWidth: 0, userSelect: "text" }}
            >
              {address()}
            </Label>
            <Button
              id="recent-preview-mock-copy"
              title={caption("复制 Mock 地址")}
              icon="copy-request"
              size={14}
              outline
              style={{
                flexShrink: 0,
                height: 28,
                width: 28,
                paddingHorizontal: 0,
              }}
              onPress={() =>
                p.w.act(async () => {
                  await Clipboard.write({ text: address() });
                  p.w.say("已复制 Mock 地址");
                })
              }
            />
          </View>
        </View>
      </View>
    </View>
  );
}

type AuthGuidance = {
  prefixText: string;
  paramName?: string;
  suffixText?: string;
  example?: string;
};

function authGuidance(auth: RecordData): AuthGuidance | null {
  const type = String(auth?.type || "none");
  if (type === "none") return null;
  if (type === "apiKey") {
    const where = auth.in === "query" ? "query" : "header";
    const key = String(auth.key || "key").trim() || "key";
    const sample = String(auth.value || "2jhskfdgjldfgjldf-9639-kiuwoiruk");
    return {
      prefixText: `在${where}添加参数`,
      paramName: key,
      example: where === "query" ? `?${key}=${sample}` : `${key}: ${sample}`,
    };
  }
  if (type === "basic") {
    return {
      prefixText: "在Header添加参数",
      paramName: "Authorization",
      suffixText:
        "，其值为在Basic之后拼接空格，以及经过Base64编码的username:password",
      example: "Authorization: Basic dXNlcjpwYXNzd29yZA==",
    };
  }
  if (type === "bearer") {
    return {
      prefixText: "在Header添加参数",
      paramName: "Authorization",
      suffixText: "，其值为在Bearer之后拼接空格和访问令牌",
      example: "Authorization: Bearer your_access_token",
    };
  }
  if (type === "jwt") {
    if (auth.addTokenTo === "queryParam") {
      const key = String(auth.queryParamKey || "token").trim() || "token";
      return {
        prefixText: "在Query添加参数",
        paramName: key,
        suffixText: "，其值为签名后的JWT Token",
        example: `?${key}=your_token`,
      };
    }
    const prefix = String(auth.headerPrefix || "Bearer").trim() || "Bearer";
    return {
      prefixText: "在Header添加参数",
      paramName: "Authorization",
      suffixText: `，其值为在${prefix}之后拼接空格和Token`,
      example: `Authorization: ${prefix} your_token`,
    };
  }
  if (type === "digest") {
    return {
      prefixText: "在Header添加参数",
      paramName: "Authorization",
      suffixText: "，其值为在Digest之后拼接空格，以及加密的摘要",
      example:
        'Authorization: Digest username="user", realm="Example", nonce="abc123", uri="/uri", algorithm=MD5, response="d41d8cd98f00b204e9800998ecf8427e", opaque="xyz789"',
    };
  }
  if (type === "oauth2") {
    return {
      prefixText:
        auth.addTokenTo === "query" ? "在Query添加参数" : "在Header添加参数",
    };
  }
  if (type === "oauth1") {
    const where =
      auth.addTo === "header" ? "Header" : "Request Body / Request URL";
    return {
      prefixText: `在${where}添加OAuth 1.0签名参数`,
    };
  }
  if (type === "aws") {
    return {
      prefixText: auth.addAuthDataToQuery
        ? "在Query添加AWS Signature签名参数"
        : "在Header添加参数",
      paramName: auth.addAuthDataToQuery ? undefined : "Authorization",
    };
  }
  return {
    prefixText: "在Header添加参数",
    paramName: "Authorization",
  };
}

function PreviewAuthSection(p: { w: Workspace; definition: RecordData }) {
  const effective = computed(() =>
    resolveEffectiveAuth(p.w.project(), p.definition),
  );
  const authType = () => String(effective().type || "none");
  const authLabel = () =>
    (httpRequestMethodLabels as RecordData)[authType()] || authType();
  const guide = computed(() => authGuidance(effective()));
  return (
    <View style={{ gap: 10 }}>
      <PreviewBlockTitle
        label={caption("认证方式") + (locale() === "en" ? ":" : "：")}
      >
        <Badge label={authLabel()} tone="info" />
      </PreviewBlockTitle>
      <If when={guide() !== null}>
        {() => {
          const info = guide()!;
          return (
            <View
              testID="recent-preview-auth-detail"
              style={{
                ...previewSurface(),
                paddingHorizontal: 14,
                paddingVertical: 12,
                gap: 8,
              }}
            >
              <View style={{ ...row, flexWrap: "wrap", gap: 6 }}>
                <Label size={13} color={colors().text}>
                  {info.prefixText}
                </Label>
                <If when={Boolean(info.paramName)}>
                  {() => <Badge label={info.paramName!} tone="info" mono />}
                </If>
                <If when={Boolean(info.suffixText)}>
                  {() => (
                    <Label wrap size={13} color={colors().text}>
                      {info.suffixText}
                    </Label>
                  )}
                </If>
              </View>
              <If when={Boolean(info.example)}>
                {() => (
                  <View style={{ ...row, alignItems: "flex-start", gap: 8 }}>
                    <Label
                      size={13}
                      color={colors().text}
                      style={{ paddingTop: 4, flexShrink: 0 }}
                    >
                      {caption("示例") + (locale() === "en" ? ":" : "：")}
                    </Label>
                    <View
                      style={{
                        flex: 1,
                        minWidth: 0,
                        backgroundColor: colors().subtle,
                        borderWidth: 1,
                        borderColor: colors().line,
                        borderRadius: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                      }}
                    >
                      <Label
                        wrap
                        mono
                        size={12}
                        color={colors().secondary}
                        style={{ userSelect: "text" }}
                      >
                        {info.example}
                      </Label>
                    </View>
                  </View>
                )}
              </If>
            </View>
          );
        }}
      </If>
    </View>
  );
}

type AttributeDisplayItem =
  | { key: string; label: string; kind: "tags"; values: string[] }
  | { key: string; label: string; kind: "text"; value: string };

function PreviewCustomAttributes(p: { w: Workspace; definition: RecordData }) {
  const items = computed<AttributeDisplayItem[]>(() => {
    const raw = p.definition.attributes;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
    const fields: RecordData[] = (
      p.w.project()?.settings?.attributes || []
    ).filter((f: RecordData) => f.enabled !== false);
    const seen = new Set<string>();
    const out: AttributeDisplayItem[] = [];

    const pushItem = (
      key: string,
      label: string,
      value: unknown,
      field?: RecordData,
    ) => {
      if (value === undefined || value === null || value === "") return;
      const optionMap = new Map<string, string>(
        field
          ? attributeOptions(field).map(
              (o: { value: string; label: string }) => [o.value, o.label],
            )
          : [],
      );
      if (Array.isArray(value)) {
        const mapped = value
          .filter(
            (item) =>
              item !== undefined && item !== null && String(item).trim() !== "",
          )
          .map((item) => optionMap.get(String(item)) ?? String(item));
        if (mapped.length)
          out.push({ key, label, kind: "tags", values: mapped });
        return;
      }
      if (typeof value === "boolean") {
        out.push({
          key,
          label,
          kind: "text",
          value: value ? caption("是") : caption("否"),
        });
        return;
      }
      const str = optionMap.get(String(value)) ?? String(value);
      if (str.trim()) out.push({ key, label, kind: "text", value: str });
    };

    for (const field of fields) {
      seen.add(field.key);
      if (Object.hasOwn(raw, field.key)) {
        pushItem(field.key, field.label || field.key, raw[field.key], field);
      }
    }
    for (const [key, value] of Object.entries(raw)) {
      if (seen.has(key)) continue;
      pushItem(key, key, value);
    }
    return out;
  });

  const colon = () => (locale() === "en" ? ": " : "： ");
  return (
    <If when={items().length > 0}>
      {() => (
        <View testID="recent-preview-attributes" style={{ gap: 6 }}>
          <Each of={items()} key={(item) => item.key}>
            {(item) => (
              <If
                when={item().kind === "tags"}
                else={
                  <Label
                    wrap
                    size={12}
                    color={colors().muted}
                    style={{ userSelect: "text" }}
                  >
                    {item().label +
                      colon() +
                      (
                        item() as Extract<
                          AttributeDisplayItem,
                          { kind: "text" }
                        >
                      ).value}
                  </Label>
                }
              >
                {() => (
                  <View style={{ ...row, flexWrap: "wrap", gap: 6 }}>
                    <Label size={12} color={colors().muted}>
                      {item().label + (locale() === "en" ? ":" : "：")}
                    </Label>
                    <Each
                      of={
                        (
                          item() as Extract<
                            AttributeDisplayItem,
                            { kind: "tags" }
                          >
                        ).values
                      }
                    >
                      {(tag) => (
                        <View
                          style={{
                            backgroundColor: colors().amberSoft,
                            borderRadius: 4,
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                          }}
                        >
                          <Label
                            size={12}
                            color={colors().amberInk}
                            style={{ fontWeight: "500" }}
                          >
                            {tag()}
                          </Label>
                        </View>
                      )}
                    </Each>
                  </View>
                )}
              </If>
            )}
          </Each>
        </View>
      )}
    </If>
  );
}

export function RequestDefinitionPreview(p: {
  w: Workspace;
  version: RecordData;
  narrow: boolean;
  design?: boolean;
  graphql?: () => JSX.Element;
}) {
  const d = () => p.version.definition;
  const status = () =>
    resolveInterfaceStatus(
      interfaceStatuses(p.w.project()?.settings),
      d().statusId,
    );
  const tags = (): string[] =>
    Array.isArray(d().tags)
      ? d().tags.filter((t: unknown) => typeof t === "string" && t.trim())
      : [];
  const creator = () =>
    typeof d().createdBy === "string" && d().createdBy.trim()
      ? d().createdBy.trim()
      : "local";
  const updater = () =>
    typeof d().updatedBy === "string" && d().updatedBy.trim()
      ? d().updatedBy.trim()
      : "local";
  const createdAt = () =>
    timestamp(d().createdAt || p.version.firstCreatedAt || p.version.createdAt);
  const updatedAt = () => timestamp(d().updatedAt || p.version.createdAt);
  const metaField = (label: string, value: string) =>
    caption(label) + (locale() === "en" ? ": " : "：") + (value || "—");
  const description = () =>
    typeof d().description === "string" ? d().description.trim() : "";
  return (
    <View style={{ gap: 22 }}>
      <View style={{ gap: 10 }}>
        <View style={{ ...row, gap: 10, flexWrap: "wrap" }}>
          <Label wrap size={22} bold style={{ flexShrink: 1, minWidth: 0 }}>
            {d().name}
          </Label>
          <If when={p.design}>{() => <Badge label={caption("接口预览")} />}</If>
          <If when={status()}>
            {(value) => (
              <Badge
                label={value().name}
                tone="accent"
                dot
                dotColor={value().color}
              />
            )}
          </If>
        </View>
        <If when={tags().length > 0}>
          {() => (
            <View
              testID="recent-preview-tags"
              style={{ ...row, flexWrap: "wrap", gap: 6 }}
            >
              <Each of={tags()} key={(tag) => tag}>
                {(tag) => <Badge label={tag()} tone="info" />}
              </Each>
            </View>
          )}
        </If>
        <View style={{ ...row, gap: 10, flexWrap: "wrap" }}>
          <PreviewMethodPill method={d().method} />
          <If when={Boolean(d().url)}>
            {() => (
              <Label
                wrap
                mono
                size={13}
                color={colors().secondary}
                style={{ userSelect: "text", flex: 1, minWidth: 0 }}
              >
                {d().url}
              </Label>
            )}
          </If>
        </View>
        <View
          testID="recent-preview-meta"
          style={{
            ...row,
            flexWrap: "wrap",
            columnGap: 16,
            rowGap: 4,
          }}
        >
          <Label
            size={12}
            color={colors().muted}
            style={{ userSelect: "text" }}
          >
            {metaField("创建人", creator())}
          </Label>
          <Label
            size={12}
            color={colors().muted}
            style={{ userSelect: "text" }}
          >
            {metaField("更新人", updater())}
          </Label>
          <Label
            size={12}
            tabular
            color={colors().muted}
            style={{ userSelect: "text" }}
          >
            {metaField("创建时间", createdAt())}
          </Label>
          <Label
            size={12}
            tabular
            color={colors().muted}
            style={{ userSelect: "text" }}
          >
            {metaField("更新时间", updatedAt())}
          </Label>
        </View>
        <PreviewCustomAttributes w={p.w} definition={d()} />
      </View>
      <If when={Boolean(description())}>
        {() => (
          <View testID="recent-preview-description" style={{ gap: 10 }}>
            <PreviewSectionHeading
              icon="request-desc"
              label={caption("详细说明")}
            />
            <DocumentPreview source={description()} compact error={p.w.say} />
          </View>
        )}
      </If>
      <View style={{ gap: 14 }}>
        <PreviewSectionHeading
          icon="design-params"
          label={caption("请求参数")}
        />
        <PreviewAuthSection w={p.w} definition={d()} />
        <Each
          of={[
            ["Header请求参数", "headers"],
            ["Query请求参数", "query"],
            ["路径参数", "path"],
            ["Cookie请求参数", "cookies"],
          ]}
        >
          {(item) => {
            const rows = computed(() => parameterRows(d()[item()[1]]));
            return (
              <If when={rows().length > 0}>
                {() => (
                  <View style={{ gap: 10 }}>
                    <PreviewBlockTitle label={caption(item()[0])} />
                    <PreviewParamTable
                      prefix={"recent-" + item()[1]}
                      rows={rows()}
                    />
                  </View>
                )}
              </If>
            );
          }}
        </Each>
        <If when={p.graphql && d().graphqlEditorVersion === 1}
          else={<If when={d().bodyType && d().bodyType !== "none"}>
          {() => <SavedPayload request={d()} narrow={p.narrow} />}
          </If>}>
          {() => p.graphql!()}
        </If>
      </View>
      <If when={!p.graphql || d().graphqlEditorVersion !== 1 || d().examples?.length || d().responses?.length}>
        {() => <SavedResponseExamples request={d()} narrow={p.narrow} />}
      </If>
      <If when={Boolean(p.w.project()) && (!p.graphql || d().graphqlEditorVersion !== 1 || !!d().mockConfig)}>
        {() => <SavedMockAddress w={p.w} request={d()} />}
      </If>
    </View>
  );
}

function SentSection(p: {
  id: string;
  label: string;
  children: () => JSX.Element;
}) {
  const open = signal(true);
  return (
    <View style={{ gap: 6 }}>
      <Button
        id={p.id}
        label={caption(p.label)}
        icon={open() ? "chevron-down" : "chevron-right"}
        expanded={open()}
        color={colors().text}
        style={{
          justifyContent: "flex-start",
          minHeight: 34,
          backgroundColor: colors().panel,
        }}
        onPress={() => open.set(!open())}
      />
      <If when={open()}>{p.children}</If>
    </View>
  );
}

export function SentRequestEvidence(p: {
  w: Workspace;
  record: RecordData;
  idPrefix?: string;
  onDownload?: () => void;
}) {
  const request = () => p.record.response?.request || p.record.request || {};
  const response = () => p.record.response || {};
  const requestHeaders = computed(() => httpRequestHeaderRows(request()) ?? pairs(request().headers));
  const headers = () =>
    (httpResponseHeaderRows(response()) as [string, string][] | null) ??
    pairs(response().headers);
  const cookies = () =>
    headers().filter(([name]) => name.toLowerCase() === "set-cookie");
  const requestTab = signal("Header"),
    responseTab = signal("Body");
  const recordedLogs = () => p.record.logs ?? response().logs;
  const logs = () =>
    Array.isArray(recordedLogs()) && !recordedLogs().length
      ? undefined
      : recordedLogs();
  const section = (
    label: string,
    labels: string[],
    selected: typeof responseTab,
    counts: (number | undefined)[],
  ) => (
    <PreviewTabs
      label={label}
      labels={labels}
      counts={counts}
      index={labels.indexOf(selected())}
      choose={(i) => selected.set(labels[i])}
    />
  );
  return (
    <View style={{ gap: 9 }}>
      <Label bold wrap size={16} style={{ userSelect: "text" }}>
        {request().method}　{request().url || p.record.name}
      </Label>
      <View style={{ ...row, gap: 6 }}>
        <Label wrap color={colors().secondary}>
          {[
            response().status,
            Number.isFinite(response().duration ?? p.record.durationMs)
              ? (response().duration ?? p.record.durationMs) + " ms"
              : "",
            Number.isFinite(response().size) ? response().size + " B" : "",
            response().protocol ? "HTTP/" + response().protocol : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </Label>
        <If when={p.onDownload}>
          <Button
            title={caption("下载响应文件")}
            icon="export-project"
            onPress={() => p.onDownload?.()}
          />
        </If>
      </View>
      <If when={response().error || p.record.failure}>
        {() => (
          <Label wrap color={colors().red}>
            {text(response().error || p.record.failure)}
          </Label>
        )}
      </If>
      <SentSection
        id={`${p.idPrefix ?? "recent"}-request-details`}
        label="请求详情"
      >
        {() => (
          <>
            {section("请求详情", ["Header", "Body"], requestTab, [requestHeaders().length])}
            <If
              when={requestTab() === "Header"}
              else={<Payload w={p.w} request={request()} />}
            >
              {() => (
                <PairTable
                  w={p.w}
                  prefix="sent-request-header"
                  emptyMessage="未定义请求头"
                  items={requestHeaders()}
                />
              )}
            </If>
          </>
        )}
      </SentSection>
      <SentSection
        id={`${p.idPrefix ?? "recent"}-response-details`}
        label="响应详情"
      >
        {() => (
          <>
            {section(
              "响应详情",
              ["Body", "Header", "Cookies", "控制台"],
              responseTab,
              [undefined, headers().length, cookies().length,
                Array.isArray(recordedLogs()) ? recordedLogs().length : undefined],
            )}
            <If
              when={responseTab() === "Header" || responseTab() === "Cookies"}
              else={
                <If when={responseTab() === "Body"} else={<ConsoleEntries logs={logs()} history />}>
                  {() => (
                    <Code history id="sent-response-body-json"
                      value={response().body ?? response().bodyExcerpt ?? response().rawBodyBase64} />
                  )}
                </If>
              }
            >
              {() => (
                <If
                  when={responseTab() === "Cookies"}
                  else={
                    <PairTable
                      w={p.w}
                      prefix="sent-response-header"
                      emptyMessage="暂无数据"
                      items={headers()}
                    />
                  }
                >
                  {() => {
                    const rows = cookies();
                    const lines = rows.flatMap(([, value]) =>
                      Array.isArray(value) ? value : [value],
                    );
                    return lines.every((line) => typeof line === "string") ? (
                      <CookieTable lines={lines} history />
                    ) : (
                      <PairTable w={p.w} prefix="sent-cookie" items={rows} />
                    );
                  }}
                </If>
              )}
            </If>
          </>
        )}
      </SentSection>
    </View>
  );
}
export function RecentPreview(p: {
  w: Workspace;
  frame: Bounds;
  preview: Preview;
  close: (reason: "dismiss" | "outside") => void;
  exportState?: RecentExportState;
  exportRecord: () => void;
}) {
  const title = () =>
    ({ saved: "已保存接口", sent: "发送记录", protocol: "完整协议记录" })[
      p.preview.kind
    ];
  return (
    <SidePanel
      id="recent-preview-frame"
      title="预览"
      accessibilityLabel={title()}
      frame={p.frame}
      width={p.preview.kind === "saved" ? 800 : 600}
      closePlacement="leading"
      closeId="recent-preview-close"
      closeLabel="关闭预览"
      closeOnOutsidePress={!p.exportState?.busy}
      close={p.close}
      action={
        <If when={p.preview.kind !== "saved" && p.preview.data}>
          {() => (
            <Button
              id="recent-preview-export"
              label={caption("导出记录")}
              disabled={p.exportState?.busy}
              onPress={p.exportRecord}
            />
          )}
        </If>
      }
    >
      <If when={p.exportState?.message}>
        {(message) => (
          <View
            role={p.exportState?.error ? "alert" : undefined}
            accessibilityLiveRegion="polite"
            style={{
              paddingHorizontal: 16,
              paddingVertical: 8,
              backgroundColor: p.exportState?.error
                ? colors().redSoft
                : colors().panel,
            }}
          >
            <Label
              wrap
              color={p.exportState?.error ? colors().red : colors().secondary}
            >
              {caption(message())}
            </Label>
          </View>
        )}
      </If>
      <Scroll
        style={{
          flex: 1,
          minHeight: 0,
          padding: p.frame.size.width <= 600 ? 16 : 24,
        }}
      >
        <If
          when={p.preview.data}
          else={
            <If
              when={p.preview.error}
              else={<PreviewDetailSkeleton label="正在读取预览…" />}
            >
              {() => (
                <Label wrap color={colors().red}>
                  {p.preview.error}
                </Label>
              )}
            </If>
          }
        >
          {() => (
            <If
              when={p.preview.kind === "saved"}
              else={
                <If
                  when={p.preview.kind === "sent"}
                  else={<Code value={p.preview.data} />}
                >
                  {() => (
                    <SentRequestEvidence w={p.w} record={p.preview.data!} />
                  )}
                </If>
              }
            >
              {() => (
                <RequestDefinitionPreview
                  w={p.w}
                  version={p.preview.data!}
                  narrow={p.frame.size.width < 580}
                />
              )}
            </If>
          )}
        </If>
      </Scroll>
    </SidePanel>
  );
}
