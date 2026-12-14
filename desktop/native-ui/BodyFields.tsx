import { CodeField } from "./CodeEditor";
import { Picker, View, cleanup, signal, windowSize } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { unsupportedURLencodedForm } from "../../src/shared/form-field-types.js";
import { confirmDialog } from "./ConfirmDialog";
import {
  prepareGraphQLEdit,
  readGraphQLEditor,
} from "../../src/shared/graphql-editor.js";
import { caption, Button, Field, Label, colors, row } from "./controls";
import { NamedQueries, SchemaDirectory } from "./GraphQLWorkspace";
import { SegmentedTabs } from "./SegmentedTabs";
import type { RecordData, Workspace } from "./workspace";

export { httpBodyFamilies as bodyFamilies } from "../../src/shared/http-body-family.js";
const maxBinary = 6 * 1024 * 1024;
function templateBody(r: RecordData) {
  return (
    r.postmanRawBody !== undefined ||
    r.graphqlVariableTemplate !== undefined ||
    Object.keys(r.bodyDynamic || {}).length > 0
  );
}
export async function changeBodyFamily(w: Workspace, family: string) {
  const r = w.current();
  if (!r || r.bodyType === family) return;
  if (family === "urlencoded" && unsupportedURLencodedForm(r.form || []))
    throw Error(
      "URLencoded 不支持文件或 multipart 分项内容类型，请先处理对应表单字段。",
    );
  if (r.bodyType !== "binary" && family !== "binary") {
    w.edit({ bodyType: family });
    return;
  }
  if (templateBody(r)) throw Error("当前正文使用动态模板，无法替换二进制内容");
  if (r.body) {
    const choice = await confirmDialog.show({
      tone: "warning",
      title: "更改正文类型",
      description: "切换二进制格式会清除当前正文。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "change", label: "更改", role: "destructive" },
      ],
    });
    if (choice.action !== "change" || w.current() !== r) return;
  }
  w.edit({ bodyType: family, body: "" });
}
export function BinaryBody(p: { w: Workspace }) {
  const w = p.w,
    show = signal(false);
  const selectedFile = signal<{
    project: string;
    request: string;
    body: string;
    name: string;
    size: number;
  } | null>(null);
  const body = () => w.current()?.body || "";
  const file = () => {
    const selected = selectedFile();
    return selected?.project === w.project()?.id &&
      selected?.request === w.selected() &&
      selected?.body === body()
      ? selected
      : null;
  };
  let revision = 0;
  cleanup(() => ++revision);
  async function pick() {
    const r = w.current();
    if (!r || templateBody(r)) return;
    const selection = ++revision;
    const [picked] = await Picker.pickFiles({
      multiple: false,
      maxSize: maxBinary,
    });
    const owns = () => revision === selection && w.current() === r;
    if (!picked || !owns()) return;
    if (picked.status === "tooLarge") throw Error("文件不能超过 6 MiB");
    if (!picked.file || !picked.size) throw Error("请选择非空文件");
    if (r.body) {
      const choice = await confirmDialog.show({
      tone: "warning",
        title: "替换文件",
        description: "替换当前二进制正文？",
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "replace", label: "替换" },
        ],
      });
      if (choice.action !== "replace" || !owns()) return;
    }
    const bytes = new Uint8Array(await picked.file.arrayBuffer());
    if (!owns()) return;
    let data = "";
    for (let i = 0; i < bytes.length; i += 8192)
      data += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const encoded = btoa(data);
    w.edit({ body: encoded });
    selectedFile.set({
      project: w.project()!.id,
      request: r.id,
      body: encoded,
      name: picked.file.name,
      size: bytes.length,
    });
  }
  return (
    <View style={{ flex: 1, alignSelf: "stretch", padding: 10, gap: 8 }}>
      <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
        <Button
          label={caption(body() ? "替换文件" : "上传文件")}
          icon="upload-body"
          outline
          disabled={templateBody(w.current() || {})}
          onPress={() => w.act(pick)}
        />
        <Button
          label={caption(show() ? "收起 Base64" : "查看 Base64")}
          pressed={show()}
          onPress={() => show.set(!show())}
        />
      </View>
      <View
        accessibilityLiveRegion="polite"
        style={{
          ...row,
          gap: 8,
          padding: 8,
          borderRadius: cornerRadius,
          borderWidth: 1,
          borderColor: colors().line,
          backgroundColor: colors().panel,
        }}
      >
        <Label wrap size={12} style={{ flex: 1, minWidth: 0 }}>
          {file()?.name || caption(body() ? "已载入二进制正文" : "未选择文件")}
        </Label>
        <If when={!!file()}>
          {() => <Label size={12} color={colors().secondary}>{file()!.size} B</Label>}
        </If>
      </View>
      <If when={show()}>
        {() => (
          <CodeField
            label="Base64 正文"
            language="text"
            value={body()}
            change={(v) => {
              if (!templateBody(w.current() || {})) {
                selectedFile.set(null);
                w.edit({ body: v });
              }
            }}
            style={{ flex: 1, }}
          />
        )}
      </If>
    </View>
  );
}
export function GraphQLBody(p: { w: Workspace }) {
  const w = p.w,
    selected = signal(w.graphqlDrafts()[w.selected()]?.field || "query");
  const draft = () => w.graphqlDrafts()[w.selected()];
  const fields = (): RecordData => readGraphQLEditor(w.current() || {}) || {};
  const active = () =>
    selected() === "operationName"
      ? "operationName"
      : selected() === "variablesSource"
        ? "variablesSource"
        : "query";
  const containerWidth = signal(0);
  const compact = () =>
    containerWidth() > 0 ? containerWidth() < 560 : windowSize().width < 790;
  const wide = () =>
    containerWidth() > 0 ? containerWidth() >= 820 : windowSize().width >= 1040;
  function edit(text: string) {
    const r = w.current();
    if (!r) return;
    try {
      const field = active();
      const body = prepareGraphQLEdit(r, {
        [field]: field !== "query" && text === "" ? undefined : text,
      });
      w.edit({ body });
      w.pendingGraphql(r.id);
    } catch (e) {
      w.pendingGraphql(r.id, {
        field: active(),
        text,
        error: (e as Error).message,
      });
    }
  }
  return (
    <View
      onLayout={(e) => containerWidth.set(e.bounds.size.width)}
      style={{
        flex: 1,
        gap: 4,
        minWidth: 0,
        minHeight: 0,
        flexDirection: compact() ? "column" : "row",
        paddingVertical: 6,
      }}
    >
      <NamedQueries w={w} compact={compact()} />
      <View
        style={{
          flex: 1,
          minWidth: 0,
          gap: 8,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          padding: 8,
        }}
      >
        <SegmentedTabs
          compact
          scrollable
          label="GraphQL 面板"
          items={[
            { key: "query", label: "Query" },
            { key: "variablesSource", label: "Variables" },
            { key: "operationName", label: "Operation Name" },
            ...(!wide() ? [{ key: "schema", label: "Schema" }] : []),
          ]}
          selected={selected()}
          onSelect={(key) => {
            if (!draft()) selected.set(key);
          }}
        />
        <If
          when={!wide() && selected() === "schema"}
          else={
            <If
              when={active() === "operationName"}
              else={
                <CodeField
                  label={"GraphQL " + active()}
                  language={active() === "variablesSource" ? "json" : "graphql"}
                  value={draft()?.text ?? fields()[active()] ?? ""}
                  change={edit}
                  style={{ flex: 1 }}
                />
              }
            >
              {() => (
                <Field
                  label="GraphQL operationName"
                  value={draft()?.text ?? fields().operationName ?? ""}
                  change={edit}
                  style={{ flex: 1 }}
                />
              )}
            </If>
          }
        >
          {() => <SchemaDirectory w={w} />}
        </If>
        <If when={draft()}>
          {() => (
            <View style={{ ...row, gap: 6 }}>
              <Label color={colors().red} wrap style={{ flex: 1 }}>
                {draft()?.error}
              </Label>
              <Button
                label="撤回"
                onPress={() => w.pendingGraphql(w.selected())}
              />
            </View>
          )}
        </If>
      </View>
      <If when={wide()}>{() => <SchemaDirectory w={w} />}</If>
    </View>
  );
}
