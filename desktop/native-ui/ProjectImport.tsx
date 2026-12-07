import { Picker, View, cleanup, signal, windowSize } from "nsh";
import { Button, Field, Label, caption, colors, points, row } from "./controls";
import { ManualImportForm } from "./ManualImportForm";
import { ImportSources, ImportChooser } from "./ImportSources";
import { localImportFileModes } from "../../src/shared/local-import-modes.js";
import { ImportReview } from "./ImportReview";
import {
  assertOpenAPIReview,
  assertOpenAPIApplyReceipt,
  previewFormatTitles,
  readDefinitionFileReviewInput,
} from "../../src/shared/import-review-model.js";
import {
  apipostFileSelectionScope,
  openAPISelectionScope,
  scopedOpenAPIInput,
  assertOpenAPISubsetPlan,
} from "../../src/shared/import-selection-model.js";
import type { Workspace, RecordData } from "./workspace";

type Source = { name: string; file?: File; document?: RecordData };
const previewFileFormat: Record<string, string> = {
  "apipost-file": "apipost",
  "apifox-file": "apifox",
  "yapi-file": "yapi",
  "har-file": "har",
  "insomnia-file": "insomnia",
  "apidoc-file": "apidoc",
};

export function ProjectImport(p: {
  w: Workspace;
  prepare: () => Promise<boolean>;
  manual?: {
    active: () => boolean;
    close: (restore?: boolean) => void;
    reveal: (id: string) => void;
  };
}) {
  const w = p.w,
    owner = w.project()!.id,
    route = w.projectPath();
  const mode = signal("interfaces"),
    paste = signal(""),
    openAPIUrl = signal(""),
    directorySource = signal<Source | null>(null),
    format = signal("openapi"),
    picked = signal<Source | null>(null),
    reviewLabel = signal(""),
    review = signal<RecordData | null>(null),
    scope = signal<any>(null),
    keys = signal<string[]>([]),
    serverCandidates = signal<RecordData[]>([]),
    serverMode = signal<"inline" | "services" | "environments">("inline"),
    selectedServers = signal<number[]>([]),
    defaultServer = signal<number>(0),
    reviewState = signal<"stale" | "current" | "applicable">("stale"),
    busy = signal(""),
    problem = signal("");
  let live = true,
    seq = 0,
    base: any,
    pending: any,
    diskVersion = "",
    appliedServerKey = "",
    previewButton: any,
    settingsPicker: any,
    settingsSubmit: any;
  cleanup(() => {
    seq++;
    live = false;
    pending = null;
  });
  const own = (ticket: number) =>
    live &&
    seq === ticket &&
    w.project()?.id === owner &&
    (p.manual ? p.manual.active() : w.pane() === "settings");
  const fingerprint = () =>
    JSON.stringify([
      ...w.importVersion(),
      w.project()?.configRevision ?? w.project()?.revision,
      w.project()?._diskFingerprint,
    ]);
  const projectReady = () =>
    !w.dirty() &&
    !w.saving() &&
    !w.running() &&
    !w.lifecycle() &&
    !Object.keys(w.graphqlDrafts()).length;
  const inputLocked = () => !!busy() && busy() !== "preview";
  const directory = () => mode() === "apipost-directory";
  const sourceMode = () =>
    localImportFileModes.find((item) => item.value === mode())!;
  const source = () => (directory() ? directorySource() : picked());
  function clearReview() {
    seq++;
    review.set(null);
    reviewLabel.set("");
    scope.set(null);
    serverCandidates.set([]);
    serverMode.set("inline");
    selectedServers.set([]);
    defaultServer.set(0);
    appliedServerKey = "";
    pending = null;
    base = null;
    reviewState.set("stale");
    busy.set("");
  }
  function changeMode(name: string) {
    if (inputLocked() || mode() === name) return;
    clearReview();
    mode.set(name);
    problem.set("");
  }
  function editPaste(text: string) {
    if (inputLocked() || paste() === text) return;
    clearReview();
    problem.set("");
    paste.set(text);
  }
  function editOpenAPIUrl(text: string) {
    if (inputLocked() || openAPIUrl() === text) return;
    clearReview();
    problem.set("");
    openAPIUrl.set(text);
  }
  function buildOpenAPIServerOption() {
    if (format() !== "openapi" || !serverCandidates().length) return undefined;
    const modeValue = serverMode();
    const chosen = selectedServers().slice();
    const def = defaultServer();
    if (modeValue === "inline" && chosen.length === 1 && chosen[0] === 0 && def === 0)
      return undefined;
    if (!chosen.length) return undefined;
    return {
      mode: modeValue,
      selectedIndices: chosen,
      defaultIndex: chosen.includes(def) ? def : chosen[0],
    };
  }
  function currentServerKey() {
    return JSON.stringify(buildOpenAPIServerOption() ?? null);
  }
  async function pick() {
    if (inputLocked()) return;
    clearReview();
    const ticket = seq;
    busy.set("pick");
    problem.set("");
    try {
      let next: Source | null = null;
      if (directory()) {
        if (!w.desktop?.chooseImportDirectory)
          throw Error("当前宿主未提供本地目录选择器");
        next = await w.desktop.chooseImportDirectory();
      } else {
        const limit =
          (mode() === "restore"
            ? 64
            : [
                  "apipost-file",
                  "apifox-file",
                  "yapi-file",
                  "har-file",
                  "insomnia-file",
                  "apidoc-file",
                  "curl-file",
                  "markdown-file",
                ].includes(mode())
              ? 1
              : 12) *
          1024 *
          1024;
        const [chosen] = await Picker.pickFiles({
          multiple: false,
          maxSize: limit,
          filters: [
            p.manual
              ? {
                  name:
                    mode() === "restore" ? "Workbench 备份" : "本地定义文件",
                  extensions:
                    mode() === "restore"
                      ? ["json"]
                      : ["json", "yaml", "yml", "har", "txt"],
                }
              : {
                  name: sourceMode().title,
                  extensions: (sourceMode().accept || ".json")
                    .split(",")
                    .map((v) => v.slice(1)),
                },
          ],
        });
        if (chosen && !chosen.file) throw Error("所选文件超过可导入大小");
        if (chosen?.file) next = { name: chosen.name, file: chosen.file };
      }
      if (own(ticket) && next)
        (directory() ? directorySource : picked).set(next);
    } catch (e) {
      if (own(ticket)) problem.set((e as Error).message);
    } finally {
      if (own(ticket)) busy.set("");
    }
  }
  function assertCurrent(ticket: number) {
    if (!own(ticket) || fingerprint() !== diskVersion || !projectReady())
      throw Error("项目、文件或草稿已变化，请重新预览");
  }
  async function runPreview(
    ticket: number,
    kind: string,
    subset: boolean,
    label: string,
  ) {
    const broadKinds = kind !== "openapi";
    assertCurrent(ticket);
    const serverOpt = buildOpenAPIServerOption();
    const serverKey = JSON.stringify(serverOpt ?? null);
    const optionsChanged = subset && serverKey !== appliedServerKey;
    const chosen = keys().slice();
    const baseWithOptions = serverOpt
      ? Object.freeze({ ...base, options: Object.freeze({ openAPIServers: serverOpt }) })
      : base;
    const useSubset = subset && !optionsChanged && !!scope();
    const input = useSubset
      ? scopedOpenAPIInput(baseWithOptions, chosen)
      : baseWithOptions;
    const plan = await w.api(route + "/import-preview", "POST", input);
    assertCurrent(ticket);
    const excluded = useSubset
      ? assertOpenAPISubsetPlan(scope(), chosen, plan)
      : undefined;
    const allowed = assertOpenAPIReview(
      plan,
      w.project()?.configRevision ?? w.project()?.revision,
      excluded,
      broadKinds,
    );
    if (!subset) {
      const candidates = Array.isArray(plan.serverCandidates)
        ? plan.serverCandidates
        : [];
      serverCandidates.set(candidates);
      serverMode.set("inline");
      selectedServers.set(candidates.length ? [candidates[0].index] : []);
      defaultServer.set(candidates.length ? candidates[0].index : 0);
      appliedServerKey = JSON.stringify(null);
      reviewLabel.set(label);
    } else if (optionsChanged) {
      appliedServerKey = serverKey;
    }
    if (!useSubset) {
      const inventory = broadKinds
        ? apipostFileSelectionScope(plan, caption)
        : allowed
          ? openAPISelectionScope(input.document, plan)
          : null;
      scope.set(inventory);
      keys.set(
        inventory ? (Array.from(inventory.labels.keys()) as string[]) : [],
      );
    }
    review.set(plan);
    const complete =
      useSubset ||
      !scope() ||
      scope().selectedClosure(keys()).size === scope().inventory.size;
    if (complete) {
      if (allowed) pending = { input, plan };
      reviewState.set(allowed ? "applicable" : "current");
    }
  }
  async function preview(subset = false, kind = subset ? format() : mode()) {
    if (!subset) {
      const src = picked();
      if (!src?.file || busy()) return;
    } else if (!base || busy()) return;
    const ticket = ++seq;
    format.set(kind);
    pending = null;
    reviewState.set("stale");
    busy.set("preview");
    problem.set("");
    try {
      w.importGuard.assertCanStart(owner, "interfaces");
      let label = reviewLabel();
      if (!subset) {
        const src = picked()!;
        if (!(await p.prepare()) || !own(ticket)) return;
        const version = fingerprint();
        const definition = await readDefinitionFileReviewInput(src.file!, kind);
        if (!own(ticket)) return;
        diskVersion = version;
        assertCurrent(ticket);
        base = definition;
        label = src.name;
      }
      await runPreview(ticket, kind, subset, label);
    } catch (e) {
      if (own(ticket)) {
        problem.set((e as Error).message);
      }
    } finally {
      if (own(ticket)) busy.set("");
    }
  }
  async function previewUrl() {
    if (busy()) return;
    const urlText = openAPIUrl().trim();
    if (!urlText) {
      problem.set("请输入 OpenAPI URL");
      return;
    }
    const ticket = ++seq;
    format.set("openapi");
    pending = null;
    reviewState.set("stale");
    busy.set("preview");
    problem.set("");
    try {
      w.importGuard.assertCanStart(owner, "interfaces");
      if (!(await p.prepare()) || !own(ticket)) return;
      const version = fingerprint();
      const fetched = await w.api(route + "/import-url", "POST", {
        url: urlText,
      });
      if (!own(ticket)) return;
      if (typeof fetched?.document !== "string" || !fetched.document.trim())
        throw Error("URL 返回的 OpenAPI 内容无效");
      diskVersion = version;
      assertCurrent(ticket);
      base = Object.freeze({
        format: "openapi",
        document: fetched.document,
        selection: Object.freeze({ mode: "all" }),
      });
      await runPreview(
        ticket,
        "openapi",
        false,
        fetched.name || fetched.url || urlText,
      );
    } catch (e) {
      if (own(ticket)) {
        problem.set((e as Error).message);
      }
    } finally {
      if (own(ticket)) busy.set("");
    }
  }
  function toggle(next: string[]) {
    keys.set(next);
    pending = null;
    reviewState.set("stale");
    problem.set("");
  }
  function changeServerConfig(next: {
    mode?: "inline" | "services" | "environments";
    selected?: number[];
    defaultIndex?: number;
  }) {
    const candidates = serverCandidates();
    const bindable = candidates
      .filter((item) => item.bindable)
      .map((item) => item.index as number);
    let nextMode = next.mode ?? serverMode();
    let nextSelected = next.selected ?? selectedServers();
    let nextDefault = next.defaultIndex ?? defaultServer();
    if (next.mode && next.mode !== serverMode()) {
      if (nextMode === "inline") {
        const pickOne = nextSelected[0] ?? candidates[0]?.index ?? 0;
        nextSelected = [pickOne];
        nextDefault = pickOne;
      } else {
        const valid =
          serverMode() === "inline"
            ? bindable.slice()
            : nextSelected.filter((idx) => bindable.includes(idx));
        nextSelected = valid.length ? valid : bindable.slice();
        nextDefault = nextSelected.includes(nextDefault)
          ? nextDefault
          : (nextSelected[0] ?? 0);
      }
    } else if (nextMode === "inline" && nextSelected.length > 1) {
      const pickOne = nextSelected.at(-1)!;
      nextSelected = [pickOne];
      nextDefault = pickOne;
    } else if (nextSelected.length && !nextSelected.includes(nextDefault)) {
      nextDefault = nextSelected[0];
    }
    serverMode.set(nextMode);
    selectedServers.set(nextSelected);
    defaultServer.set(nextDefault);
    pending = null;
    reviewState.set("stale");
    problem.set("");
  }
  function close() {
    clearReview();
    problem.set("");
    if (p.manual) p.manual.close();
    else
      setTimeout(
        () =>
          (picked()
            ? format() !== "openapi"
              ? settingsSubmit
              : previewButton
            : settingsPicker
          )?.focus(),
        0,
      );
  }
  async function applyReview() {
    const ticket = seq,
      accept = pending;
    assertCurrent(ticket);
    if (!accept || accept.plan.expiresAt <= Date.now())
      throw Error("预览已失效，请重新预览");
    pending = null;
    reviewState.set("stale");
    const operation = w.importGuard.begin(owner, "interfaces");
    busy.set("apply");
    try {
      const receipt = await w.api(route + "/import-apply", "POST", {
        input: accept.input,
        token: accept.plan.token,
      });
      assertOpenAPIApplyReceipt(receipt, accept.plan);
      assertCurrent(ticket);
      const latest = await w.api(route);
      assertCurrent(ticket);
      if (
        latest.id !== owner ||
        latest.configRevision !== receipt.configRevision ||
        latest.revision !== receipt.revision ||
        !Array.isArray(latest.requests) ||
        typeof latest._diskFingerprint !== "string"
      )
        throw Error("导入后的项目版本不匹配");
      w.acceptSavedProject(latest);
      picked.set(null);
      if (p.manual && w.pane() === "apis" && !w.current()) {
        const first = latest.requests.find(
          (item: RecordData) => !item.deletedAt,
        );
        if (first) {
          p.manual.close(false);
          p.manual.reveal(first.id);
        }
      }
      w.say("已导入项目");
    } catch (e) {
      if ((e as { importRejected?: boolean }).importRejected) throw e;
      operation.requireReconciliation();
      throw Error((e as Error).message + "。请重新读取项目核对导入结果。");
    } finally {
      operation.finish();
      if (own(ticket)) busy.set("");
    }
  }
  async function importFile() {
    if (busy()) return;
    const inputSource = source();
    if (!inputSource && (!p.manual || directory() || !paste().trim())) {
      problem.set(
        directory()
          ? "请先选择项目目录"
          : p.manual
            ? "请选择本地文件或粘贴内容"
            : "请先选择导入文件",
      );
      return;
    }
    const mappedPreview = previewFileFormat[mode()];
    if (mappedPreview) return preview(false, mappedPreview);
    const ticket = ++seq,
      restore = mode() === "restore";
    let operation: ReturnType<typeof w.importGuard.begin> | undefined;
    let posted = false;
    busy.set("import");
    problem.set("");
    try {
      const local = ["curl-file", "markdown-file"].includes(mode());
      if (local && (!inputSource?.file || inputSource.file.size > 1024 * 1024))
        throw Error("请选择不超过 1 MiB 的本地文本文件");
      if (!local) {
        operation = w.importGuard.begin(
          owner,
          restore ? "restore" : "interfaces",
        );
        if (!(await operation.saveDraft(p.prepare)) || !own(ticket)) return;
      }
      diskVersion = fingerprint();
      const content = inputSource?.file
        ? await inputSource.file.text()
        : (inputSource?.document ?? paste());
      if (!own(ticket)) return;
      if (mode() === "curl-file") {
        if (
          typeof content !== "string" ||
          !/^curl(?:\s|$)/i.test(content.trim())
        )
          throw Error("请选择包含 cURL 命令的文本文件");
        await w.importText(content, "", () => own(ticket));
        return;
      }
      if (mode() === "markdown-file") {
        if (typeof content !== "string") throw Error("Markdown 内容无效");
        w.newDocument(
          "",
          inputSource!.name.replace(/\.(md|markdown)$/i, ""),
          content,
        );
        return;
      }
      assertCurrent(ticket);
      const document =
        restore && typeof content === "string" ? JSON.parse(content) : content;
      if (mode() === "postman-file" && typeof document === "string") {
        try {
          JSON.parse(document);
        } catch {
          throw Error(caption("Postman 文件的 JSON 格式无效，请检查后重新选择。"));
        }
      }
      posted = true;
      const saved = await w.api(
        restore ? "/restore" : route + "/import",
        "POST",
        { document },
      );
      assertCurrent(ticket);
      if (
        !saved?.id ||
        !Array.isArray(saved.requests) ||
        (restore ? saved.id === owner : saved.id !== owner)
      )
        throw Error("导入返回的项目身份不匹配");
      if (restore) {
        const list = await w.api("/projects");
        assertCurrent(ticket);
        if (
          !Array.isArray(list) ||
          !list.some((v: RecordData) => v.id === saved.id)
        )
          throw Error("恢复回执不完整");
        operation!.finish();
        w.projects.set(list);
        await w.choose(saved.id);
        p.manual?.close(false);
        w.say("恢复完成");
      } else {
        w.acceptSavedProject(saved);
        picked.set(null);
        const last = saved.requests
          .filter((r: RecordData) => !r.deletedAt)
          .at(-1);
        if (p.manual) {
          p.manual.close(false);
          if (last) p.manual.reveal(last.id);
        } else if (last) {
          w.select(last.id, !last.importNotes?.length);
          if (last.importNotes?.length) w.mode.set("设计");
        }
        w.say(
          last?.importNotes?.length ? "导入完成，请确认导入提示" : "导入完成",
        );
      }
    } catch (e) {
      let message = (e as Error).message;
      if (posted && !(e as { importRejected?: boolean }).importRejected) {
        operation?.requireReconciliation();
        message += restore
          ? "。恢复可能已创建副本，请重启后核对项目列表。"
          : "。导入可能已写入原项目，请重新加载核对后再导入。";
      }
      if (own(ticket)) problem.set(message);
      else if (posted) w.say(message);
    } finally {
      operation?.finish();
      if (own(ticket)) busy.set("");
    }
  }
  const settingsSubmitLabel = () => {
    const mapped = previewFileFormat[mode()];
    return mapped
      ? (previewFormatTitles as RecordData)[mapped] || "预览导入"
      : "导入";
  };
  return (
    <>
      <If
        when={!!p.manual}
        else={
          <View testID="settings-file-import">
            <ImportSources
              items={localImportFileModes}
              mode={mode()}
              choose={changeMode}
              busy={inputLocked()}
              settings
            />
            <If when={!directory()}>
              {() => (
                <Label
                  style={{
                    marginTop: 4,
                    marginBottom: 12,
                    lineHeight: points(19),
                  }}
                >
                  {caption("上传文件")}
                </Label>
              )}
            </If>
            <ImportChooser
              label={
                directory()
                  ? "选择本地项目目录"
                  : sourceMode().fileLabel || "选择本地文件"
              }
              filename={source()?.name || ""}
              height={windowSize().width <= 790 ? 145 : 220}
              directory={directory()}
              busy={inputLocked()}
              pick={pick}
              bind={(v) => (settingsPicker = v)}
              settings
            />
            <If when={mode() === "interfaces" && picked()}>
              {() => (
                <Button
                  id="manual-preview-openapi"
                  outline
                  label={caption("预览 Swagger / OpenAPI")}
                  style={{ alignSelf: "flex-start", marginTop: 8, height: 32 }}
                  disabled={!!busy()}
                  bind={(v) => (previewButton = v)}
                  onPress={() => void preview(false, "openapi")}
                />
              )}
            </If>
            <If when={mode() === "interfaces"}>
              {() => (
                <View style={{ gap: 6, marginTop: 12 }}>
                  <Label style={{ lineHeight: points(19) }}>
                    {caption("或从 OpenAPI URL 导入")}
                  </Label>
                  <View style={{ ...row, gap: 8 }}>
                    <Field
                      id="manual-import-url"
                      label={caption("OpenAPI URL")}
                      placeholder="http://127.0.0.1:8080/openapi.json"
                      value={openAPIUrl()}
                      change={editOpenAPIUrl}
                      disabled={inputLocked()}
                      style={{ flex: 1, minWidth: 0, height: 32 }}
                    />
                    <Button
                      id="manual-preview-openapi-url"
                      outline
                      label={caption("从 URL 预览")}
                      style={{ height: 32, paddingHorizontal: 12 }}
                      disabled={!!busy() || !openAPIUrl().trim()}
                      onPress={() => void previewUrl()}
                    />
                  </View>
                </View>
              )}
            </If>
            <Label
              wrap
              size={12}
              color={colors().muted}
              style={{ marginTop: 14, lineHeight: points(16) }}
            >
              {caption("预览不会保存项目或发送其中的业务请求。")}
            </Label>
            <If when={problem() && !review()}>
              {() => (
                <View accessibilityLiveRegion="polite" style={{ marginTop: 6 }}>
                  <Label id="settings-import-error" wrap color={colors().red}>
                    {problem()}
                  </Label>
                </View>
              )}
            </If>
            <View
              style={{
                ...row,
                justifyContent: "flex-end",
                marginTop: 17,
                paddingTop: 12,
                borderTopWidth: 1,
                borderColor: colors().line,
              }}
            >
              <Button
                id="manual-import-submit"
                primary
                label={caption(settingsSubmitLabel())}
                bind={(v) => (settingsSubmit = v)}
                style={{ height: 35, minWidth: 52, paddingHorizontal: 13 }}
                disabled={!!busy()}
                onPress={() => void importFile()}
              />
            </View>
          </View>
        }
      >
        {() => (
          <If when={!review()}>
            {() => (
              <ManualImportForm
                mode={mode()}
                chooseMode={changeMode}
                file={picked()?.name || ""}
                directory={directorySource()?.name || ""}
                pick={pick}
                paste={paste()}
                edit={editPaste}
                url={openAPIUrl()}
                editUrl={editOpenAPIUrl}
                previewUrl={() => void previewUrl()}
                busy={inputLocked()}
                previewing={busy() === "preview"}
                error={problem()}
                preview={(kind) => void preview(false, kind)}
                close={() => p.manual!.close()}
                submit={() => void importFile()}
              />
            )}
          </If>
        )}
      </If>
      <If when={review()}>
        {() => (
          <ImportReview
            plan={review()!}
            document={base?.document || ""}
            format={format()}
            owner={w.project()?.name || ""}
            filename={reviewLabel() || picked()?.name || ""}
            scope={scope()}
            keys={keys()}
            serverCandidates={serverCandidates()}
            serverMode={serverMode()}
            selectedServers={selectedServers()}
            defaultServer={defaultServer()}
            changeServers={changeServerConfig}
            canRefresh={
              !busy() &&
              reviewState() === "stale" &&
              (currentServerKey() !== appliedServerKey
                ? selectedServers().length > 0
                : keys().length > 0)
            }
            current={reviewState() !== "stale"}
            ready={reviewState() === "applicable"}
            busy={!!busy()}
            problem={problem()}
            change={toggle}
            refresh={() => void preview(true)}
            close={close}
            save={applyReview}
          />
        )}
      </If>
    </>
  );
}
