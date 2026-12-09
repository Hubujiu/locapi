import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Clipboard,
  Scroll,
  Text,
  View,
  colorScheme,
  computed,
  signal,
  type Bounds,
  type JSX,
} from "nsh";
import { stripComments } from "jsonc-parser";
import { Button, Field, Label, caption, colors, row } from "./controls";
import { DesignHeading } from "./DesignMetadata";
import { DesignTabs } from "./DesignTabs";
import { SidePanel } from "./SidePanel";
import { CookieTable, EmptyData } from "./ResponseEvidence";
import { PreviewDetailSkeleton } from "./Skeleton";
import { UnderlineTabs } from "./UnderlineTabs";
import { Badge, MethodBadge } from "./primitives";
import { rawBodySchema } from "./raw-body-json";
import { prettyResponseJSON } from "../../src/shared/response-json.js";
import { jsonTokens } from "../../src/shared/code-format.js";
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
function Code(p: { value: unknown }) {
  const spans = computed(() => {
    const raw = text(p.value),
      formatted = prettyResponseJSON(raw);
    const plain = [
      { value: formatted ?? (raw || caption("暂无数据")), type: "" },
    ];
    if (formatted === null || formatted.length > 32000) return plain;
    const parts: { value: string; type: string }[] = [];
    let end = 0;
    for (const t of jsonTokens(formatted)) {
      if (parts.length > 2048) return plain;
      if (t.start > end)
        parts.push({ value: formatted.slice(end, t.start), type: "" });
      parts.push({ value: formatted.slice(t.start, t.end), type: t.type });
      end = t.end;
    }
    if (end < formatted.length)
      parts.push({ value: formatted.slice(end), type: "" });
    return parts;
  });
  const hues: Record<string, string[]> = {
    key: ["#9f2d52", "#f472b6"],
    string: ["#0f766e", "#6ee7b7"],
    number: ["#6d28d9", "#c4b5fd"],
    literal: ["#1d4ed8", "#7dd3fc"],
  };
  return (
    <Label
      wrap
      style={{
        fontFamily: "monospace",
        userSelect: "text",
        paddingVertical: 10,
        paddingHorizontal: 12,
        lineHeight: 19,
        backgroundColor: colors().panel,
      }}
    >
      <Each of={spans()}>
        {(part) => (
          <Text
            style={{
              color:
                hues[part().type]?.[colorScheme() === "dark" ? 1 : 0] ||
                colors().text,
            }}
          >
            {part().value}
          </Text>
        )}
      </Each>
    </Label>
  );
}
function PairTable(p: { items: [string, any][] }) {
  return (
    <View
      role="table"
      style={{
        borderWidth: p.items.length ? 1 : 0,
        borderColor: colors().line,
        borderRadius: cornerRadius,
        overflow: "hidden",
      }}
    >
      <If when={!p.items.length}>
        {() => <Label color={colors().muted}>{caption("暂无数据")}</Label>}
      </If>
      <Each of={p.items}>
        {(entry) => (
          <View
            style={{
              ...row,
              alignItems: "stretch",
              borderBottomWidth: 1,
              borderColor: colors().line,
              gap: 0,
            }}
          >
            <Label
              wrap
              style={{
                width: "48%",
                padding: 9,
                backgroundColor: colors().panel,
                userSelect: "text",
              }}
            >
              {entry()[0]}
            </Label>
            <Label
              wrap
              style={{ flex: 1, padding: 9, minWidth: 0, userSelect: "text" }}
            >
              {Array.isArray(entry()[1])
                ? entry()[1].join("\n")
                : typeof entry()[1] === "string"
                  ? entry()[1]
                  : text(entry()[1])}
            </Label>
          </View>
        )}
      </Each>
    </View>
  );
}
function PreviewTabs(p: {
  label: string;
  labels: string[];
  index: number;
  choose: (index: number) => void;
}) {
  return (
    <DesignTabs
      id={"preview-tab-" + p.label}
      label={caption(p.label)}
      tabs={p.labels.map((title, i) => [String(i), title])}
      value={String(p.index)}
      change={(value) => p.choose(Number(value))}
      height={35}
    />
  );
}
function Payload(p: { request: RecordData }) {
  return (
    <If
      when={["urlencoded", "form-data"].includes(p.request.bodyType)}
      else={<Code value={p.request.body} />}
    >
      {() => <PairTable items={pairs(p.request.form)} />}
    </If>
  );
}
function timestamp(value: string) {
  const date = new Date(value);
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].join(
    "/",
  );
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return day + " " + time;
}
const parameterColumns = ["参数名", "参数值", "是否必填", "参数类型", "描述"];

function ParameterTable(p: { rows: string[][]; id?: string }) {
  const cellWidths = [1.15, 1.15, 0.8, 0.9, 1.25];
  return (
    <View testID={p.id} role="table" style={previewSurface()}>
      <Each of={[parameterColumns.map((label) => caption(label)), ...p.rows]}>
        {(cells, index) => (
          <View
            role="row"
            style={{
              ...row,
              alignItems: "stretch",
              minHeight: 34,
              backgroundColor: index() === 0 ? colors().panel : colors().bg,
              borderTopWidth: index() === 0 ? 0 : 1,
              borderColor: colors().line,
            }}
          >
            <Each of={cells()}>
              {(cell, column) => (
                <Label
                  wrap
                  size={12}
                  bold={index() === 0}
                  color={column() === 4 ? colors().secondary : colors().text}
                  style={{
                    flex: cellWidths[column()],
                    minWidth: 0,
                    paddingHorizontal: 8,
                    paddingVertical: 8,
                    userSelect: "text",
                  }}
                >
                  {cell() || "—"}
                </Label>
              )}
            </Each>
          </View>
        )}
      </Each>
    </View>
  );
}

function previewSurface() {
  return {
    borderWidth: 1,
    borderColor: colors().line,
    borderRadius: cornerRadius,
    overflow: "hidden" as const,
  };
}

function parameterRows(value: unknown) {
  const rows: RecordData[] = Array.isArray(value)
    ? value.filter((item) => item?.key && item.enabled !== false)
    : Object.entries(value || {}).map(([key, value]) => ({ key, value }));
  return rows.map((item) => [
    item.key,
    item.type === "file" ? item.filename || "" : text(item.value),
    item.required == null ? "" : caption(item.required ? "是" : "否"),
    item.type === "file"
      ? "file"
      : item.schema !== undefined
        ? caption(schemaKind(item.schema))
        : item.type || "string",
    item.description || "",
  ]);
}

function PreviewBlockTitle(p: { label: string; children?: JSX.Element }) {
  return (
    <View
      style={{
        ...row,
        gap: 8,
        flexWrap: "wrap",
        borderLeftWidth: 3,
        borderColor: colors().blue,
        paddingLeft: 9,
        minHeight: 22,
      }}
    >
      <Label bold>{p.label}</Label>
      {p.children}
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
  const parsed = computed(() => {
    if (typeof p.example !== "string") return p.example;
    if (!p.example.trim() || p.example.length > 65536) return undefined;
    try {
      return JSON.parse(stripComments(p.example));
    } catch {
      return undefined;
    }
  });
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
  const showValue = (value: unknown) =>
    value === null ? "null" : value === "" ? '""' : text(value);
  const fields = () => rows().filter((field) => field.depth > 0);
  const pane = (heading: string, content: JSX.Element, example = false) => (
    <View
      testID={
        example ? "recent-preview-example-pane" : "recent-preview-schema-pane"
      }
      style={{
        flex: p.narrow ? undefined : 1,
        minWidth: 0,
        borderLeftWidth: example && !p.narrow ? 1 : 0,
        borderTopWidth: example && p.narrow ? 1 : 0,
        borderColor: colors().line,
      }}
    >
      <Label
        bold
        size={12}
        style={{
          backgroundColor: colors().panel,
          paddingHorizontal: 12,
          paddingVertical: 8,
        }}
      >
        {caption(heading)}
      </Label>
      {content}
    </View>
  );
  return (
    <View style={{ gap: 10 }}>
      <View
        testID="recent-preview-body-schema"
        style={{
          ...previewSurface(),
          flexDirection: p.narrow ? "column" : "row",
          minHeight: p.narrow ? undefined : 184,
        }}
      >
        {pane(
          "数据结构",
          <If when={rows().length} else={<Code value={p.schema} />}>
            {() => (
              <View style={{ gap: 9, padding: 12 }}>
                <Each of={fields().length ? fields() : rows()}>
                  {(field) => (
                    <View
                      style={{
                        gap: 4,
                        paddingLeft: Math.min(
                          64,
                          Math.max(0, field().depth - 1) * 12,
                        ),
                      }}
                    >
                      <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                        <Label
                          mono
                          wrap
                          bold
                          size={12}
                          style={{ flexShrink: 1, minWidth: 0 }}
                        >
                          {caption(field().name)}
                        </Label>
                        <Badge label={schemaKind(field().schema)} />
                        <If when={field().required}>
                          {() => <Badge label="必填" tone="warning" />}
                        </If>
                      </View>
                      <If when={fieldValue(field()) !== undefined}>
                        {() => (
                          <Label
                            wrap
                            size={12}
                            color={colors().secondary}
                            style={{ userSelect: "text" }}
                          >
                            {caption("示例值") +
                              "  " +
                              showValue(fieldValue(field()))}
                          </Label>
                        )}
                      </If>
                    </View>
                  )}
                </Each>
              </View>
            )}
          </If>,
        )}
        {pane(
          "示例",
          <If
            when={p.example != null && p.example !== ""}
            else={<EmptyData message="暂无示例" />}
          >
            {() => <Code value={p.example} />}
          </If>,
          true,
        )}
      </View>
      <If when={fields().length}>
        {() => (
          <ParameterTable
            id="recent-preview-body-fields"
            rows={fields().map((field) => [
              field.name,
              showValue(fieldValue(field)),
              field.path.at(-2) === "properties"
                ? caption(field.required ? "是" : "否")
                : "",
              caption(schemaKind(field.schema)),
              field.schema?.description || "",
            ])}
          />
        )}
      </If>
    </View>
  );
}

function SavedPayload(p: { request: RecordData; narrow: boolean }) {
  const type = () => p.request.bodyType;
  const form = () => ["urlencoded", "form-data"].includes(type());
  const body = () => p.request.body;
  const schema = computed(() => {
    if (type() !== "json") return undefined;
    if (hasSchema(p.request.schema)) return p.request.schema;
    if (!text(body()).trim()) return undefined;
    try {
      return rawBodySchema(text(body()), undefined);
    } catch {
      return undefined;
    }
  });
  const example = () =>
    text(body()).trim() ? body() : JSON.stringify(schema()?.example);
  return (
    <View style={{ gap: 8 }}>
      <PreviewBlockTitle
        label={caption("请求体")}
        children={<Badge label={type() === "json" ? "raw-json" : type()} />}
      />
      <If
        when={schema() !== undefined}
        else={
          <If
            when={form()}
            else={
              <If when={body() != null && body() !== ""} else={<EmptyData />}>
                {() => (
                  <View style={previewSurface()}>
                    <Code value={body()} />
                  </View>
                )}
              </If>
            }
          >
            {() => (
              <If
                when={parameterRows(p.request.form).length}
                else={<EmptyData />}
              >
                {() => <ParameterTable rows={parameterRows(p.request.form)} />}
              </If>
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

function SavedResponseExamples(p: { request: RecordData }) {
  const tabs = computed<(RecordData & { key: string; label: string })[]>(() => {
    const definitions: RecordData[] =
      p.request.responses?.length || p.request.graphqlEditorVersion === 1
        ? documentationResponses(p.request)
        : defaultResponseExpectations();
    const saved: RecordData[] = p.request.examples || [];
    const entries = definitions.flatMap((definition) => {
      const sameStatus = saved.filter(
        (example) => String(example.status) === String(definition.status),
      );
      const inline = Object.entries(
        definition.content || {},
      ).flatMap<RecordData>(([media, entry]: [string, any]) => {
        if (!entry || typeof entry !== "object") return [];
        const headers = { "Content-Type": media };
        return [
          ...(Object.hasOwn(entry, "example")
            ? [{ body: entry.example, headers }]
            : []),
          ...Object.entries(entry.examples || {}).flatMap(
            ([key, value]: [string, any]) =>
              value && Object.hasOwn(value, "value")
                ? [{ name: value.summary || key, body: value.value, headers }]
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
          }))
        : [{ status: definition.status, name: definition.description }];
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
        (entry.status == null ? "" : " (" + entry.status + ")"),
    }));
  });
  const selected = signal("0");
  const current = () => tabs()[Number(selected())];
  const headers = () => pairs(current()?.headers);
  const body = () => current()?.body;
  return (
    <View style={{ gap: 8 }}>
      <DesignHeading icon="curl-code" label={caption("响应示例")} />
      <If when={tabs().length}>
        {() => (
          <UnderlineTabs
            items={tabs()}
            label="响应示例"
            value={selected()}
            onChange={selected.set}
            prefix="recent-preview-example-"
            overflow
            height={36}
          />
        )}
      </If>
      <If when={headers().length}>{() => <PairTable items={headers()} />}</If>
      <If
        when={body() !== undefined && body() !== ""}
        else={
          <View testID="recent-preview-response-empty">
            <EmptyData />
          </View>
        }
      >
        {() => (
          <View style={previewSurface()}>
            <Code value={body() === null ? "null" : body()} />
          </View>
        )}
      </If>
    </View>
  );
}

function SavedMockAddress(p: { w: Workspace; request: RecordData }) {
  const address = () =>
    workspaceMockURL(p.w.localOrigin(), p.w.project()!, p.request);
  const typeColumn = { width: 112, paddingHorizontal: 12, flexShrink: 0 };
  return (
    <View style={{ gap: 8 }}>
      <DesignHeading icon="helper-mock" label={caption("Mock 地址")} />
      <View
        role="table"
        testID="recent-preview-mock-table"
        style={previewSurface()}
      >
        <View
          role="row"
          style={{ ...row, minHeight: 34, backgroundColor: colors().panel }}
        >
          <Label bold size={12} style={typeColumn}>
            {caption("Mock 类型")}
          </Label>
          <Label bold size={12} style={{ paddingLeft: 8 }}>
            {caption("Mock 地址")}
          </Label>
        </View>
        <View
          role="row"
          style={{
            ...row,
            minHeight: 36,
            borderTopWidth: 1,
            borderColor: colors().line,
            paddingRight: 8,
            paddingVertical: 6,
          }}
        >
          <Label size={12} style={typeColumn}>
            {caption("本地 Mock")}
          </Label>
          <View
            style={{ ...row, flex: 1, minWidth: 0, paddingLeft: 8, gap: 6 }}
          >
            <Field
              id="recent-preview-mock-url"
              label={caption("Mock 地址")}
              readonly
              revealStart
              value={address()}
              change={() => {}}
              style={{ flex: 1, minWidth: 0, backgroundColor: colors().subtle }}
            />
            <Button
              id="recent-preview-mock-copy"
              title={caption("复制 Mock 地址")}
              icon="copy-request"
              outline
              style={{ flexShrink: 0, height: 32 }}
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

function Saved(p: { w: Workspace; version: RecordData; narrow: boolean }) {
  const d = () => p.version.definition;
  const status = () =>
    resolveInterfaceStatus(
      interfaceStatuses(p.w.project()?.settings),
      d().statusId,
    );
  const authentication = () =>
    d().auth?.type && d().auth.type !== "none"
      ? d().auth.type
      : d().inheritAuth
        ? "继承上级配置"
        : "无需认证";
  return (
    <View style={{ gap: 22 }}>
      <View style={{ gap: 10 }}>
        <View style={{ ...row, gap: 10, flexWrap: "wrap" }}>
          <Label wrap size={24} bold style={{ flexShrink: 1, minWidth: 0 }}>
            {d().name}
          </Label>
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
        <View style={{ ...row, gap: 8 }}>
          <MethodBadge method={d().method} />
          <Label wrap mono style={{ userSelect: "text", flex: 1, minWidth: 0 }}>
            {d().url}
          </Label>
        </View>
        <Label wrap size={12} tabular color={colors().muted}>
          {caption("更新时间") +
            "  " +
            timestamp(p.version.createdAt) +
            " · " +
            (p.version.version === 1
              ? caption("起始版本（首次记录）")
              : caption("已记录版本") + " " + p.version.version)}
        </Label>
        <If when={d().description}>
          {() => <Label wrap>{d().description}</Label>}
        </If>
      </View>
      <View style={{ gap: 12 }}>
        <DesignHeading icon="env-settings" label={caption("请求参数")} />
        <PreviewBlockTitle label={caption("认证方式")}>
          <Badge label={authentication()} tone="info" />
        </PreviewBlockTitle>
        <Each
          of={[
            ["Header", "headers"],
            ["Query", "query"],
            ["Path", "path"],
            ["Cookies", "cookies"],
          ]}
        >
          {(item) => {
            const rows = computed(() => parameterRows(d()[item()[1]]));
            return (
              <If when={rows().length}>
                {() => (
                  <View style={{ gap: 8 }}>
                    <PreviewBlockTitle label={item()[0]} />
                    <ParameterTable rows={rows()} />
                  </View>
                )}
              </If>
            );
          }}
        </Each>
        <If when={d().bodyType && d().bodyType !== "none"}>
          {() => <SavedPayload request={d()} narrow={p.narrow} />}
        </If>
      </View>
      <SavedResponseExamples request={d()} />
      <SavedMockAddress w={p.w} request={d()} />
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
  record: RecordData;
  idPrefix?: string;
  onDownload?: () => void;
}) {
  const request = () => p.record.response?.request || p.record.request || {};
  const response = () => p.record.response || {};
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
  ) => (
    <PreviewTabs
      label={label}
      labels={labels}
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
            {section("请求详情", ["Header", "Body"], requestTab)}
            <If
              when={requestTab() === "Header"}
              else={<Payload request={request()} />}
            >
              {() => (
                <PairTable
                  items={
                    httpRequestHeaderRows(request()) ?? pairs(request().headers)
                  }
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
            )}
            <If
              when={responseTab() === "Header" || responseTab() === "Cookies"}
              else={
                <Code
                  value={
                    responseTab() === "Body"
                      ? (response().body ??
                        response().bodyExcerpt ??
                        response().rawBodyBase64)
                      : logs()
                  }
                />
              }
            >
              {() => (
                <If
                  when={responseTab() === "Cookies"}
                  else={<PairTable items={headers()} />}
                >
                  {() => {
                    const rows = cookies();
                    const lines = rows.flatMap(([, value]) =>
                      Array.isArray(value) ? value : [value],
                    );
                    return lines.every((line) => typeof line === "string") ? (
                      <CookieTable lines={lines} />
                    ) : (
                      <PairTable items={rows} />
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
                  {() => <SentRequestEvidence record={p.preview.data!} />}
                </If>
              }
            >
              {() => (
                <Saved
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
