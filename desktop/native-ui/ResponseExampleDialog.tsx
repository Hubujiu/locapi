import { CodeField } from "./CodeEditor";
import { View, signal, windowSize } from "nsh";
import { editResponseExample } from "../../src/shared/response-example.js";
import { exampleMedia } from "../../src/shared/design-response-model.js";
import { isBinaryResponseType, isJsonResponseType } from "../../src/shared/response-media.js";
import { Field, Label, caption, colors, row } from "./controls";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

export function ResponseExampleDialog(p: {
  w: Workspace;
  index: number;
  definition?: RecordData;
  media?: string;
  initial?: RecordData;
  close: () => void;
  saved?: (example: RecordData) => void;
}) {
  const w = p.w,
    r = w.current()!,
    project = w.project()!.id,
    mode = w.mode(),
    original = r.examples?.[p.index],
    scope = p.definition;
  const ex =
    p.initial ||
    original || {
      name: scope ? "响应示例" : "成功响应",
      status: Number(scope?.status || 200),
      body: scope
        ? isJsonResponseType(p.media) ? "{}" : ""
        : '{\n  "success": true\n}',
      headers: scope ? { "content-type": p.media } : {},
      ...(scope && isBinaryResponseType(p.media) ? { bodyEncoding: "base64" } : {}),
    };
  const binary = ex.bodyEncoding === "base64";
  const name = signal(String(ex.name || "")),
    status = signal(String(ex.status)),
    delay = signal(String(ex.delayMs ?? 0)),
    body = signal(String(ex.body ?? "")),
    headers = signal(JSON.stringify(ex.headers || {}, null, 2)),
    error = signal("");
  let first: any;
  function save(dismiss: () => void) {
    try {
      const request = w.current();
      if (original) w.exampleDrafts.assertReplaceable(original);
      if (
        w.project()?.id !== project ||
        request?.id !== r.id ||
        w.mode() !== mode ||
        (p.index >= 0 && request?.examples?.[p.index] !== original) ||
        (scope && !request?.responses?.includes(scope))
      )
        throw Error("响应示例草稿已变化，请重新打开");
      const headerData = JSON.parse(headers().trim() || "{}");
      const next = editResponseExample(ex, {
        name: name(),
        status: Number(status()),
        delayMs: Number(delay()),
        body: body(),
        headers: headerData,
      });
      if (
        scope &&
        (String(next.status) !== String(scope.status) ||
          exampleMedia(next.headers) !== p.media)
      )
        throw Error("示例状态与 Content-Type 须与所选响应一致");
      const examples = [...(request!.examples || [])];
      if (p.index < 0) examples.push(next);
      else examples[p.index] = next;
      w.edit({ examples });
      p.saved?.(next);
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  return (
    <ShareWindow
      title={caption(scope ? (p.index < 0 ? "新建响应示例" : "编辑响应示例") : "响应示例")}
      form
      width={720}
      height={scope ? 488 + (error() ? 32 : 0) : 570}
      action="确定"
      close={p.close}
      submit={save}
      focus={() => first?.focus()}
    >
      <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 125, gap: 4 }}>
          <Label>名称</Label>
          <Field
            label="示例名称"
            bind={(v) => (first = v)}
            value={name()}
            change={name.set}
          />
        </View>
        <View style={{ width: 96, gap: 4 }}>
          <Label>状态码</Label>
          <Field
            label="示例状态码"
            disabled={!!scope}
            value={status()}
            change={status.set}
          />
        </View>
        <View style={{ width: 96, gap: 4 }}>
          <Label>延迟（ms）</Label>
          <Field label="示例延迟" value={delay()} change={delay.set} />
        </View>
      </View>
      <If when={!scope || Number(scope.status) < 200 || [204, 205, 304].includes(Number(scope.status))}>
        {() => (
          <Label wrap color={colors().muted}>
            100–199 用作文档示例。204、205 和 304 的响应省略正文。延迟范围为 0–5000
            ms。
          </Label>
        )}
      </If>
      <View style={{ ...row, justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <Label>{caption(binary ? "Base64 示例正文" : "响应内容（允许为空）")}</Label>
        <If when={!!scope && !!p.media}>
          {() => <Label size={12} color={colors().muted} wrap>{p.media}</Label>}
        </If>
      </View>
      <CodeField
        label={binary ? "Base64 示例正文" : "响应内容"}
        language={binary ? "text" : undefined}
        value={body()}
        change={body.set}
        style={{
          height: windowSize().height < 560 ? 95 : scope ? 123 : 145,
        }}
      />
      <Label>响应头（JSON 对象）</Label>
      <CodeField
        label="示例响应头 JSON"
        language="json"
        value={headers()}
        change={headers.set}
        style={{ height: 90, }}
      />
      <If when={!!error()}>
        {() => (
          <Label color={colors().red} wrap>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}
