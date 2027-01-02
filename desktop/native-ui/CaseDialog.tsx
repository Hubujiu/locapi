import { postExecute } from "./project-api";
import { CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, signal, View, windowSize } from "nsh";
import {
  caseFolderPath,
  saveCaseFolder,
} from "../../src/shared/case-folder-model.js";
import { moveSelectedCases } from "../../src/shared/case-selection.js";
import { sameProjectData } from "../../src/shared/project-data-copy.js";
import { Button, Choice, Field, Label, TooltipBubble, caption, colors, row } from "./controls";
import { activeGraphQLRequest } from "../../src/shared/graphql-named-queries.js";
import { createHTTPEditorDraft } from "./http-editor-draft";
import {
  HTTPRequestParameters,
  HTTPResponsePane,
  RequestEndpoint,
  requestEndpointMinWidth,
  RequestSplitButton,
} from "./HTTPRequestParts";
import { ShareWindow } from "./ShareWindow";
import { SidePanel } from "./SidePanel";
import type { CaseActions } from "./case-actions";
import type { Workspace, RecordData } from "./workspace";

export type CaseForm = {
  kind: "case" | "folder" | "move";
  item?: RecordData;
  folderId?: string;
  cases?: RecordData[];
};
export function CaseDialog(p: {
  w: Workspace;
  actions: CaseActions;
  form: CaseForm;
  live: () => boolean;
  close: () => void;
}) {
  const w = p.w,
    a = p.actions,
    form = p.form,
    previous = form.item,
    source = w.selected(),
    id = previous?.id || crypto.randomUUID(),
    owner = w.project()!.id,
    snapshot = form.kind === "case" ? previous?.request || w.current() : null,
    name = signal(
      previous?.name || (form.kind === "case" ? "新建接口用例" : ""),
    ),
    family = signal(
      String(
        (form.kind === "folder"
          ? previous?.parentId
          : (previous?.folderId ?? form.folderId)) || "",
      ),
    ),
    requestDraft = signal<RecordData | undefined>(snapshot || undefined),
    raw = signal(""),
    rawOpen = signal(false),
    result = signal<RecordData>(),
    sending = signal(""),
    writing = signal(false),
    error = signal(""),
    reconcile = signal(false),
    folders = () => (w.project()?.caseFolders || []) as RecordData[];
  const choices = () => [
    { value: "", label: "根目录" },
    ...folders()
      .filter((v) => v.sourceRequestId === source && v.id !== previous?.id)
      .map((v) => ({
        value: String(v.id),
        label: caseFolderPath(folders(), v.id),
      })),
  ];
  const editor =
    form.kind === "case"
      ? createHTTPEditorDraft(w, requestDraft, {
          available: () => p.live() && !writing() && !reconcile() && !sending(),
          parameter: signal("headers"),
        })
      : undefined;
  const draft: Workspace | undefined = editor
    ? {
        ...editor.draft,
        mode: signal("调试"),
        responseTab: signal("实时响应"),
        responseFormats: signal<Record<string, string>>({}),
        scriptViews: new Map(),
        responseEncodings: new Map(),
        activeResult: () => result()!,
        sendingCurrent: () => !!sending(),
      }
    : undefined;
  let first: any;
  let dismissEditor: () => void;
  function validatedSnapshot() {
    const issue = editor?.issue();
    if (issue) throw Error(issue);
    let request = requestDraft();
    if (rawOpen()) {
      try {
        request = JSON.parse(raw());
      } catch {
        throw Error("独立请求快照须为有效 JSON");
      }
    }
    if (!request || typeof request !== "object" || Array.isArray(request))
      throw Error("独立请求快照须为 JSON 对象");
    return request;
  }
  function toggleRaw() {
    try {
      if (!rawOpen()) raw.set(JSON.stringify(validatedSnapshot(), null, 2));
      else {
        requestDraft.set(validatedSnapshot());
        editor?.reset();
      }
      rawOpen.set(!rawOpen());
      error.set("");
    } catch (failure) {
      error.set((failure as Error).message);
    }
  }
  async function send() {
    if (sending()) return w.cancelRun();
    if (!p.live() || writing() || reconcile() || w.running() || w.lifecycle())
      return;
    error.set("");
    try {
      const target = validatedSnapshot();
      if (!target.url?.trim()) throw Error("请先输入 URL");
      const id = crypto.randomUUID();
      const path = w.projectPath();
      sending.set(id);
      w.running.set(id);
      draft?.responseTab.set("实时响应");
      result.set(undefined);
      try {
        const response = await postExecute(w.api, path, {
          request: activeGraphQLRequest({ ...target, name: name().trim() }),
          functions: previous?.functions,
          environmentId: w.environment(),
          runId: id,
        });
        if (p.live()) result.set(response);
        await w.refreshCaseRun(owner, response);
      } finally {
        if (w.running() === id) w.running.set("");
        sending.set("");
      }
    } catch (failure) {
      if (p.live()) error.set((failure as Error).message);
    }
  }
  cleanup(() => {
    if (sending() && w.running() === sending())
      void w.cancelRun().catch(() => {});
  });
  async function save() {
    if (writing() || sending() || reconcile() || !p.live()) return;
    writing.set(true);
    error.set("");
    let posted = false;
    let closing = false;
    try {
      if (form.kind === "case") {
        const n = name().trim(),
          folder = family(),
          request = validatedSnapshot(),
          thisDraft = requestDraft(),
          sourceText = rawOpen() ? raw() : null;
        if (!n || n.length > 200) throw Error("用例名称须为 1 至 200 个字符");
        const currentForm = () =>
          p.live() &&
          w.project()?.id === owner &&
          name().trim() === n &&
          family() === folder &&
          requestDraft() === thisDraft &&
          (rawOpen() ? raw() : null) === sourceText;
        await a.prepare(true);
        if (!currentForm()) throw Error("用例草稿已变化，请重新确认");
        await w.saveCase(
          {
            id,
            name: n,
            folderId: folder,
            request,
            sourceRequestId: source,
            functions: previous?.functions,
            createdAt: previous?.createdAt,
          },
          previous || null,
          currentForm,
          () => {
            posted = true;
          },
        );
      } else if (form.kind === "folder") {
        const groupName = name().trim();
        if (!groupName || groupName.length > 200)
          throw Error(caption("分组名称须为 1 至 200 个字符"));
        await a.changeList("caseFolders", (project) => {
          if (
            !sameProjectData(
              project.caseFolders?.find((v: RecordData) => v.id === id) || null,
              previous || null,
            )
          )
            throw Error("分组已变化，请重新打开");
          saveCaseFolder(
            project,
            previous?.id,
            { name: groupName, sourceRequestId: source, parentId: family() },
            id,
          );
        });
      } else {
        await a.changeList("cases", (project) => {
          const chosen = form.cases!;
          if (
            chosen.some(
              (v) =>
                !sameProjectData(
                  project.cases.find((entry: RecordData) => entry.id === v.id),
                  v,
                ),
            )
          )
            throw Error("选中用例已变化，请重新选择");
          moveSelectedCases(
            project,
            source,
            chosen.map((v) => v.id),
            family(),
          );
        });
      }
      if (p.live()) {
        closing = true;
        dismissEditor();
      }
    } catch (e) {
      if (p.live()) {
        reconcile.set(posted);
        error.set(
          (e as Error).message +
            (posted ? "。请读取本地项目核对保存结果。" : ""),
        );
      }
    } finally {
      if (!closing) writing.set(false);
    }
  }
  async function read() {
    if (writing()) return;
    writing.set(true);
    try {
      const latest = await w.api(w.projectPath());
      if (!p.live() || latest.id !== owner) return;
      const saved = latest.cases.find((v: RecordData) => v.id === id);
      if (!w.dirty()) await w.refresh();
      if (!p.live()) return;
      if (!sameProjectData(saved || null, previous || null)) {
        error.set("本地项目中已有该用例的新版本，请关闭后重新打开核对。");
      } else {
        reconcile.set(false);
        error.set("已读取本地项目，可继续编辑。");
      }
    } catch (e) {
      if (p.live()) error.set((e as Error).message);
    } finally {
      writing.set(false);
    }
  }
  const title =
    form.kind === "move"
      ? "批量移动用例"
      : form.kind === "folder"
        ? previous
          ? "编辑分组"
          : "添加分组"
        : "接口用例";
  const blocked = () => writing() || reconcile() || !!sending();
  const groupOnlyName = () =>
    form.kind === "folder" && !previous && choices().length === 1;
  const nameField = (isCase: boolean) => (
    <Field
      id="case-name"
      label={isCase ? "用例名称" : "分组名称"}
      placeholder={caption(isCase ? "请输入用例名称" : "请输入分组名称")}
      value={name()}
      change={(value) => {
        name.set(value);
        error.set("");
      }}
      disabled={blocked()}
      bind={(v) => (first = v)}
      style={
        isCase
          ? {
              height: 32,
              flex: 1,
              minWidth: 0,
              borderWidth: 0,
              backgroundColor: "transparent",
            }
          : { height: 34 }
      }
    />
  );
  const folderField = () => (
    <Choice
      id="case-folder"
      customNames label={form.kind === "folder" ? "父分组" : "目标分组"}
      value={family()}
      change={family.set}
      options={choices()}
      disabled={blocked()}
      style={{
        height: 34,
        minWidth: 120,
        maxWidth: 170,
        flexShrink: 1,
        borderWidth: 1,
        borderColor: colors().edge,
      }}
    />
  );
  const notice = () =>
    error() ? (
      <View
        style={{
          paddingVertical: 6,
          paddingHorizontal: 16,
          borderTopWidth: 1,
          borderColor: colors().line,
        }}
      >
        <Label wrap color={colors().red}>
          {error()}
        </Label>
      </View>
    ) : undefined;
  const submit = () => void (reconcile() ? read() : save());
  if (!draft) {
    return (
      <ShareWindow
        bindDismiss={(dismiss) => { dismissEditor = dismiss; }}
        title={title}
        width={400}
        height={groupOnlyName() ? (error() ? 191 : 158) : 224}
        form
        notice={notice()}
        locked={writing()}
        close={p.close}
        focus={form.kind === "move" ? undefined : () => first?.focus()}
        action="确定"
        submit={submit}
      >
        <View style={{ gap: 8 }}>
          <If when={form.kind === "folder"}>{() => nameField(false)}</If>
          <If
            when={
              form.kind === "move" ||
              (form.kind === "folder" && !groupOnlyName())
            }
          >
            {folderField}
          </If>
        </View>
      </ShareWindow>
    );
  }
  const endpointRowWidth = signal(0);
  const stackEndpoint = () =>
    endpointRowWidth() > 0 && endpointRowWidth() < requestEndpointMinWidth() + 160;
  return (
    <SidePanel
      id="case-editor-drawer"
      title={title}
      width={Math.min(
        Math.max(540, Math.round(windowSize().width * 0.62)),
        windowSize().width - 24,
      )}
      modal
      closePlacement="leading"
      closeOnOutsidePress
      locked={writing()}
      close={p.close}
      bindDismiss={(dismiss) => {
        dismissEditor = dismiss;
      }}
      focus={() => first?.focus()}
      submit={submit}
    >
      <View
        testID="case-request-editor"
        style={{ flex: 1, minHeight: 0, gap: 6, padding: 16, paddingBottom: 0 }}
      >
        <View style={{ ...row, gap: 5 }}>
          <View
            tooltip={
              snapshot?.name ? (
                <TooltipBubble text={snapshot.name} />
              ) : undefined
            }
            style={{ maxWidth: 128 }}
          >
            <Label size={12} color={colors().muted}>
              {snapshot?.name || caption("接口用例")}
            </Label>
          </View>
          {nameField(true)}
          <If when={choices().length > 1}>{folderField}</If>
          <Button
            id="case-snapshot-toggle"
            icon="edit"
            title={caption("编辑快照 JSON")}
            pressed={rawOpen()}
            onPress={toggleRaw}
            disabled={blocked()}
          />
        </View>
        <View
          onLayout={(e) => endpointRowWidth.set(e.bounds.size.width)}
          style={{
            ...row,
            gap: 7,
            flexDirection: stackEndpoint() ? "column" : "row",
            alignItems: stackEndpoint() ? "flex-end" : "center",
          }}
        >
          <RequestEndpoint
            w={draft!}
            disabled={blocked() || rawOpen()}
            stacked={stackEndpoint()}
          />
          <View style={{ ...row, gap: 7 }}>
            <RequestSplitButton
              id="send"
              label={caption(sending() ? "取消" : "发送")}
              title="发送选项"
              primary
              width={80}
              disabled={writing() || reconcile()}
              onPress={() => w.act(send)}
              actions={[
                {
                  label: caption("编辑快照 JSON"),
                  disabled: blocked(),
                  run: toggleRaw,
                },
              ]}
            />
            <Button
              id="case-save"
              label={caption(reconcile() ? "读取本地项目" : "保存")}
              outline
              disabled={writing() || !!sending()}
              style={{ height: 40, minWidth: 61 }}
              onPress={() => void (reconcile() ? read() : save())}
            />
          </View>
        </View>
        <View style={{ flex: 0.85, minHeight: 116 }}>
          <If
            when={rawOpen()}
            else={
              <HTTPRequestParameters w={draft!} split={false} casePreview />
            }
          >
            {() => (
              <CodeField
                id="case-snapshot"
                label="独立请求快照"
                language="json"
                value={raw()}
                change={raw.set}
                disabled={blocked()}
                style={{
                  flex: 1,
                  minHeight: 100,
                  padding: 10,
                }}
              />
            )}
          </If>
        </View>
        <View
          style={{
            flex: 1.4,
            minHeight: 0,
            borderTopWidth: 1,
            borderColor: colors().line,
            marginHorizontal: -16,
          }}
        >
          <HTTPResponsePane w={draft!} split={false} casePreview />
        </View>
      </View>
      {notice()}
    </SidePanel>
  );
}
