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
import { formatGraphQL } from "./graphql-format";
import { formatRawJSON } from "./raw-body-json";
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
export function BinaryBody(p: { w: Workspace; eventStream?: boolean }) {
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
      maxSize: p.eventStream ? 48 * 1024 : maxBinary,
    });
    const owns = () => revision === selection && w.current() === r;
    if (!picked || !owns()) return;
    if (picked.status === "tooLarge")
      throw Error(p.eventStream ? "事件流文件不能超过 48 KiB" : "文件不能超过 6 MiB");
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
    <View style={{ flex: 1, alignSelf: "stretch", paddingVertical: 10, gap: 8 }}>
      <View style={{
        ...row, minHeight: 66, padding: 8, justifyContent: "center",
        borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius,
      }}>
        <Button
          id="binary-upload"
          label={caption(body() ? "替换文件" : "上传文件")}
          icon="upload-body"
          disabled={templateBody(w.current() || {})}
          onPress={() => w.act(pick)}
        />
      </View>
      <View
        accessibilityLiveRegion="polite"
        style={{
          ...row,
          gap: 8,
          paddingHorizontal: 4,
          flexWrap: "wrap",
        }}
      >
        <Label wrap size={12} style={{ flex: 1, minWidth: 0 }}>
          {file()?.name || caption(body() ? "已载入二进制正文" : "未选择文件")}
        </Label>
        <If when={!!file()}>
          {() => <Label size={12} color={colors().secondary}>{file()!.size} B</Label>}
        </If>
        <Button
          id="binary-view-base64"
          label={caption(show() ? "收起 Base64" : "查看 Base64")}
          pressed={show()}
          onPress={() => show.set(!show())}
        />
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
export function GraphQLBody(p: { w: Workspace; design?: boolean }) {
  const w = p.w;
  const draft = () => w.graphqlDrafts()[w.selected()];
  const fields = (): RecordData => readGraphQLEditor(w.current() || {}) || {};
  const width = signal(0);
  const compact = () => width() > 0 ? width() < 560 : windowSize().width < 790;
  const wide = () => width() > 0 ? width() >= 820 : windowSize().width >= 1040;
  const sideBySide = () => p.design && !compact();
  const variables = signal(draft()?.field === "variablesSource");
  const operation = signal(draft()?.field === "operationName");
  const schema = signal(false);
  type FieldKey = "query" | "variablesSource" | "operationName";
  const value = (key: FieldKey) => draft()?.field === key ? draft()!.text : fields()[key] ?? "";
  const locked = (key: FieldKey) => !!draft() && draft()?.field !== key;
  function edit(field: FieldKey, text: string) {
    const r = w.current();
    if (!r || locked(field)) return;
    try {
      const body = prepareGraphQLEdit(r, {
        [field]: field !== "query" && text === "" ? undefined : text,
      });
      w.edit({ body });
      w.pendingGraphql(r.id);
    } catch (e) {
      w.pendingGraphql(r.id, { field, text, error: (e as Error).message });
    }
  }
  function format(key: FieldKey) {
    return <Button title={caption("格式化") + " " + (key === "query" ? "Query" : "Variables")}
      id={"graphql-format-" + key} icon="format-json" size={13}
      label={!compact() ? caption("格式化") : undefined}
      disabled={locked(key)}
      onPress={() => w.act(() => edit(key, key === "query" ? formatGraphQL(value(key)) : formatRawJSON(value(key), false)))} />;
  }
  const card = () => ({
    borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius, padding: 5,
    minWidth: 0, minHeight: 0, gap: 4,
  });
  const variableButton = () => (
    <Button id="graphql-variables" label="Variables"
      expanded={variables()} disabled={draft()?.field === "variablesSource"}
      icon={variables() ? "chevron-down" : "chevron-right"}
      style={{ alignSelf: "flex-start" }}
      onPress={() => variables.set(!variables())} />
  );
  return (
    <View onLayout={(e) => width.set(e.bounds.size.width)} style={{
      ...(p.design ? {} : { flex: 1 }), gap: 6, minWidth: 0, minHeight: 0,
      flexDirection: p.design || compact() ? "column" : "row", paddingVertical: 6,
    }}>
      <NamedQueries w={w} design={p.design} compact={compact()} />
      <If when={p.design} else={<If when={wide()}>{() => <SchemaDirectory w={w} />}</If>}>
        {() => <>
          <Label bold>{caption("请求")}</Label>
          <View style={{ height: 222 }}><SchemaDirectory w={w} /></View>
        </>}
      </If>
      <View style={{ ...(p.design ? { height: compact() && variables() ? 392 : 220 } : { flex: 1 }),
        minWidth: 0, minHeight: 0, gap: 4, flexDirection: sideBySide() ? "row" : "column" }}>
        <View style={{ ...card(), flex: 1 }}>
          <View style={{ ...row, gap: 3 }}>
            <Label bold style={{ flex: 1 }}>Query</Label>
            <If when={!p.design && !wide()}>
              {() => <Button label="Schema" selected={schema()} onPress={() => schema.set(!schema())} />}
            </If>
            <Button id="graphql-operation" title="Operation Name"
              label={compact() ? undefined : "Operation Name"} icon={compact() ? "field-settings" : undefined}
              selected={operation()} disabled={draft()?.field === "operationName"}
              onPress={() => operation.set(!operation())} />
            {format("query")}
            <If when={sideBySide() && !variables()}>{variableButton}</If>
          </View>
          <If when={operation()}>
            {() => <Field label="GraphQL operationName" placeholder="Operation Name"
              value={value("operationName")} disabled={locked("operationName")}
              change={(text) => edit("operationName", text)} style={{ height: 30 }} />}
          </If>
          <If when={!p.design && !wide() && schema()} else={
            <CodeField label="GraphQL query" language="graphql" value={value("query")}
              disabled={locked("query")} change={(text) => edit("query", text)} style={{ flex: 1 }} />
          }>{() => <SchemaDirectory w={w} />}</If>
        </View>
        <If when={variables() || !sideBySide()}>
          {() => <View style={{ ...card(), ...(variables() ? { flex: 1 } : { paddingVertical: 0 }) }}>
            <View style={{ ...row, justifyContent: "space-between" }}>
              {variableButton()}
              <If when={variables()}>{() => format("variablesSource")}</If>
            </View>
            <If when={variables()}>{() => <CodeField label="GraphQL variablesSource" language="json"
              value={value("variablesSource")} disabled={locked("variablesSource")}
              change={(text) => edit("variablesSource", text)} style={{ flex: 1 }} />}</If>
          </View>}
        </If>
        <If when={draft() && !p.design}>
          {() => <View style={{ ...row, gap: 6 }}>
            <Label color={colors().red} wrap style={{ flex: 1 }}>{draft()?.error}</Label>
            <Button label="撤回" onPress={() => w.pendingGraphql(w.selected())} />
          </View>}
        </If>
      </View>
      <If when={draft() && p.design}>
        {() => <View style={{ ...row, gap: 6 }}>
          <Label color={colors().red} wrap style={{ flex: 1 }}>{draft()?.error}</Label>
          <Button label="撤回" onPress={() => w.pendingGraphql(w.selected())} />
        </View>}
      </If>
    </View>
  );
}
