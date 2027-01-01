import { readFile, stat } from "fs/promises";
import { fileURLToPath } from "url";
import { Picker, cleanup, signal } from "nsh";
import { caption } from "./controls";
import { ManualImportForm } from "./ManualImportForm";
import { ProjectImportForm } from "./ProjectImportForm";
import { localImportFileModes } from "../../src/shared/local-import-modes.js";
import { ImportReview } from "./ImportReview";
import { clearsResources, importSourceRows, withImportPolicies } from "../../src/shared/import-policies.js";
import {
  assertOpenAPIReview,
  assertOpenAPIApplyReceipt,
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
  "apizza-file": "apizza",
  "eolink-file": "eolink",
  "postman-file": "postman",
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
    curlText = signal(""),
    newProject = signal(false),
    projectName = signal(""),
    projectDirectory = signal(""),
    swaggerPath = signal({ basePath: false, host: false }),
    parsingRule = signal("normal"),
    directorySource = signal<Source | null>(null),
    format = signal("openapi"),
    files = signal<Record<string, Source | null>>({}),
    reviewLabel = signal(""),
    review = signal<RecordData | null>(null),
    policies = signal<Record<string, string>>({}),
    targetFolder = signal(""),
    confirmedClear = signal(false),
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
  const fileMode = () => (p.manual ? "manual" : mode());
  const picked = () => files()[fileMode()];
  const setPicked = (file: Source | null) =>
    files.set({ ...files(), [fileMode()]: file });
  const source = () => (directory() ? directorySource() : picked());
  const creating = () => !p.manual && newProject() && mode() !== "restore";
  // A project preserving the original Apipost graph accepts whole-file
  // appends only. Its inherited folders and bindings form one unit.
  const appendOnly = () =>
    !creating() && w.project()?.settings?.nativeInheritance !== undefined;
  const importName = (label: string) =>
    projectName().trim() ||
    label
      .replace(/\.(json|ya?ml|export|har|md|markdown|curl|txt|sh)$/i, "")
      .trim()
      .slice(0, 100) ||
    "导入项目";
  function updateSetting<T>(state: { (): T; set(value: T): void }, value: T) {
    if (inputLocked() || state() === value) return;
    clearReview();
    problem.set("");
    state.set(value);
  }
  function clearReview() {
    seq++;
    policies.set({});
    targetFolder.set("");
    confirmedClear.set(false);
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
    parsingRule.set("normal");
    if (!p.manual && (name === "har-file" || name === "apidoc-file")) newProject.set(true);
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
  async function pickProjectDirectory() {
    if (busy()) return;
    const ticket = ++seq;
    busy.set("pick");
    problem.set("");
    try {
      const path = await w.desktop?.chooseDirectory?.();
      if (own(ticket) && typeof path === "string") projectDirectory.set(path);
    } catch (e) {
      if (own(ticket)) problem.set((e as Error).message);
    } finally {
      if (own(ticket)) busy.set("");
    }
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
  async function pick(uris?: string[]) {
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
            : !p.manual && mode() !== "postman-file"
              ? 1
              : 12) *
          1024 *
          1024;
        const filter = p.manual
          ? {
              name: mode() === "restore" ? "Locapi" : "本地定义文件",
              extensions: mode() === "restore" ? ["json"] : ["json", "yaml", "yml", "har", "txt"],
            }
          : {
              name: sourceMode().title,
              extensions: (sourceMode().accept || ".json").split(",").map(v => v.slice(1)),
            };
        const [chosen] = uris
          ? [await droppedImport(uris, limit, filter.extensions)]
          : await Picker.pickFiles({ multiple: false, maxSize: limit, filters: [filter] });
        if (chosen && !chosen.file) throw Error("所选文件超过可导入大小");
        if (chosen?.file) next = { name: chosen.name, file: chosen.file };
      }
      if (own(ticket) && next) {
        if (directory()) directorySource.set(next);
        else setPicked(next);
      }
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
    const options = {
      ...(!p.manual && !appendOnly() && previewFileFormat[mode()] === kind &&
        parsingRule() === "use_case" ? { fileParsingRules: "use_case" } : {}),
      ...(!p.manual && kind === "openapi"
        ? { swaggerPath: swaggerPath() }
        : {}),
      ...(serverOpt ? { openAPIServers: serverOpt } : {}),
    };
    const baseWithOptions = Object.keys(options).length
      ? { ...base, options }
      : base;
    const useSubset = subset && !optionsChanged && !!scope();
    const folder = creating() || appendOnly() ? "" : targetFolder();
    const policyInput = withImportPolicies(baseWithOptions, policies(), w.project()!, folder);
    const input = useSubset
      ? scopedOpenAPIInput(policyInput, chosen)
      : policyInput;
    const destination = creating()
      ? {
          name: importName(label),
          directory: projectDirectory().trim(),
        }
      : null;
    const plan = await w.api(
      route + (destination ? "/import-new-preview" : "/import-preview"),
      "POST",
      destination ? { ...destination, input } : input,
    );
    assertCurrent(ticket);
    const excluded = useSubset
      ? assertOpenAPISubsetPlan(scope(), chosen, plan, policies())
      : undefined;
    const allowed = assertOpenAPIReview(
      plan,
      destination ? 0 : (w.project()?.configRevision ?? w.project()?.revision),
      excluded,
      broadKinds,
      policies(),
      w.project(),
      folder,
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
      const incoming = { ...plan, items: importSourceRows(plan.items, policies()) };
      const inventory = appendOnly()
        ? null
        : broadKinds
          ? apipostFileSelectionScope(incoming, caption)
          : allowed
            ? openAPISelectionScope(input.document, incoming)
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
      if (allowed) pending = { input, plan, destination };
      reviewState.set(allowed ? "applicable" : "current");
    }
  }
  async function preview(subset = false, kind = subset ? format() : mode()) {
    if (!subset) {
      if ((!source() && !(kind === "curl" && curlText().trim())) || busy())
        return;
    } else if (!base || busy()) return;
    const ticket = ++seq;
    format.set(kind);
    if (!subset) {
      policies.set({});
      targetFolder.set("");
    }
    confirmedClear.set(false);
    pending = null;
    reviewState.set("stale");
    busy.set("preview");
    problem.set("");
    try {
      w.importGuard.assertCanStart(owner, "interfaces");
      let label = reviewLabel();
      if (!subset) {
        const src = source();
        if (!(await p.prepare()) || !own(ticket)) return;
        const version = fingerprint();
        let definition;
        if (kind === "apipost-directory") {
          definition = {
            format: kind,
            document: src!.document,
            selection: { mode: "all" },
          };
        } else if (kind === "curl") {
          const command = (
            curlText().trim() || (await src!.file!.text())
          ).trim();
          definition = {
            format: kind,
            document: command,
            selection: { mode: "all" },
          };
        } else {
          definition = await readDefinitionFileReviewInput(src!.file!, kind);
          if (kind === "postman") {
            try {
              JSON.parse(
                (definition.document as string).replace(/^\uFEFF/, ""),
              );
            } catch {
              throw Error(
                caption("Postman 文件的 JSON 格式无效，请检查后重新选择。"),
              );
            }
          }
        }
        if (!own(ticket)) return;
        diskVersion = version;
        assertCurrent(ticket);
        base = definition;
        label = src?.name || (kind === "curl" ? "cURL" : "导入项目");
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
    policies.set({});
    confirmedClear.set(false);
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
    confirmedClear.set(false);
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
  let revealAfterReview: string | undefined;
  function close() {
    clearReview();
    problem.set("");
    if (p.manual) {
      p.manual.close(!revealAfterReview);
      if (revealAfterReview) p.manual.reveal(revealAfterReview);
    }
    else
      setTimeout(
        () =>
          (mode() === "openapi-url" || source() || curlText()
            ? settingsSubmit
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
    if (clearsResources(accept.input.policies) && !confirmedClear())
      throw Error("请先核对移除范围");
    pending = null;
    reviewState.set("stale");
    const operation = w.importGuard.begin(owner, "interfaces");
    busy.set("apply");
    try {
      const payload = {
        input: accept.input,
        token: accept.plan.token,
      };
      const receipt = await w.api(
        route + (accept.destination ? "/import-new-apply" : "/import-apply"),
        "POST",
        accept.destination ? { ...accept.destination, ...payload } : payload,
      );
      assertOpenAPIApplyReceipt(receipt, accept.plan);
      assertCurrent(ticket);
      if (accept.destination) {
        const saved = receipt.project;
        if (
          !saved?.id ||
          saved.id === owner ||
          saved.name !== accept.destination.name ||
          !Array.isArray(saved.requests) ||
          saved.revision !== receipt.revision ||
          saved.configRevision !== receipt.configRevision
        )
          throw Error("新项目导入回执不完整");
        const list = await w.api("/projects");
        assertCurrent(ticket);
        if (
          !Array.isArray(list) ||
          !list.some((project) => project.id === saved.id)
        )
          throw Error("新项目尚未出现在项目列表中");
        operation.finish();
        await w.choose(saved.id, {
          current: () => own(ticket),
          registry: list,
        });
        w.say("已导入为新项目");
        return;
      }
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
      setPicked(null);
      if (directory()) directorySource.set(null);
      if (p.manual && w.pane() === "apis" && !w.current()) {
        const first = latest.requests.find(
          (item: RecordData) => !item.deletedAt,
        );
        revealAfterReview = first?.id;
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
  async function importFile(dismiss?: (complete: () => void) => void) {
    if (busy()) return;
    if (!p.manual && mode() === "openapi-url") return previewUrl();
    const inputSource = source();
    const pastedCurl = !p.manual && mode() === "curl-file" && curlText().trim();
    if (
      !inputSource &&
      !pastedCurl &&
      (!p.manual || directory() || !paste().trim())
    ) {
      problem.set(
        directory()
          ? "请先选择项目目录"
          : p.manual
            ? "请选择本地文件或粘贴内容"
            : "请先选择导入文件",
      );
      return;
    }
    const mappedPreview =
      previewFileFormat[mode()] ??
      (!p.manual && mode() === "interfaces" ? "openapi" : undefined);
    if (mappedPreview) return preview(false, mappedPreview);
    if (creating()) {
      if (directory()) return preview(false, "apipost-directory");
      if (mode() === "curl-file") return preview(false, "curl");
      if (mode() === "markdown-file") return preview(false, "markdown");
    }
    const ticket = ++seq,
      restore = mode() === "restore";
    let operation: ReturnType<typeof w.importGuard.begin> | undefined;
    let posted = false;
    busy.set("import");
    problem.set("");
    try {
      const local = ["curl-file", "markdown-file"].includes(mode());
      if (
        local &&
        !pastedCurl &&
        (!inputSource?.file || inputSource.file.size > 1024 * 1024)
      )
        throw Error("请选择不超过 1 MiB 的本地文本文件");
      if (!local) {
        operation = w.importGuard.begin(
          owner,
          restore ? "restore" : "interfaces",
        );
        if (!(await operation.saveDraft(p.prepare)) || !own(ticket)) return;
      }
      diskVersion = fingerprint();
      const content =
        pastedCurl ||
        (inputSource?.file
          ? await inputSource.file.text()
          : (inputSource?.document ?? paste()));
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
        dismiss?.(() => p.manual?.close(false));
        w.say("恢复完成");
      } else {
        w.acceptSavedProject(saved);
        if (directory()) directorySource.set(null);
        else setPicked(null);
        const last = saved.requests
          .filter((r: RecordData) => !r.deletedAt)
          .at(-1);
        if (p.manual) {
          dismiss?.(() => {
            p.manual!.close(false);
            if (last) p.manual!.reveal(last.id);
          });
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
  return (
    <>
      <If
        when={!!p.manual}
        else={
          <ProjectImportForm
            mode={mode()}
            chooseMode={changeMode}
            parsingRule={previewFileFormat[mode()] && !appendOnly() ? parsingRule() : ""}
            changeParsingRule={(value) => updateSetting(parsingRule, value)}
            newProject={newProject()}
            changeDestination={(value) => updateSetting(newProject, value)}
            name={projectName()}
            changeName={(value) => updateSetting(projectName, value)}
            path={projectDirectory()}
            changePath={(value) => updateSetting(projectDirectory, value)}
            pickPath={() => void pickProjectDirectory()}
            basePath={swaggerPath().basePath}
            host={swaggerPath().host}
            changePathOption={(key, value) =>
              updateSetting(swaggerPath, { ...swaggerPath(), [key]: value })
            }
            url={openAPIUrl()}
            editUrl={editOpenAPIUrl}
            curl={curlText()}
            editCurl={(value) => updateSetting(curlText, value)}
            filename={source()?.name || ""}
            pick={pick}
            locked={inputLocked()}
            busy={!!busy()}
            error={review() ? "" : problem()}
            submitLabel={
              mode() === "restore" ||
              (!creating() &&
                (directory() ||
                  ["curl-file", "markdown-file"].includes(mode())))
                ? "导入"
                : "继续"
            }
            submit={() => void importFile()}
            bindPicker={(value) => (settingsPicker = value)}
            bindSubmit={(value) => (settingsSubmit = value)}
          />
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
                submit={importFile}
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
            owner={
              creating() ? importName(reviewLabel()) : w.project()?.name || ""
            }
            filename={reviewLabel() || picked()?.name || ""}
            scope={scope()}
            keys={keys()}
            serverCandidates={serverCandidates()}
            serverMode={serverMode()}
            selectedServers={selectedServers()}
            defaultServer={defaultServer()}
            changeServers={changeServerConfig}
            policies={policies()}
              targetFolder={targetFolder()}
              changeFolder={creating() || appendOnly() ? undefined : (value) => {
                if (busy() || targetFolder() === value) return;
                targetFolder.set(value);
                toggle(keys());
              }}
            project={w.project()!}
            changePolicy={
              creating() || appendOnly()
                ? undefined
                : (field, value) => {
                    if (busy()) return;
                    policies.set({ ...policies(), [field]: value });
                    toggle(keys());
                  }
            }
            confirmedClear={confirmedClear()}
            confirmClear={(value) => confirmedClear.set(value)}
            canRefresh={
              !busy() &&
              reviewState() === "stale" &&
              (currentServerKey() !== appliedServerKey
                ? selectedServers().length > 0
                : !scope() || keys().length > 0)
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

// Desktop NSH grants read access to the dropped file only. Use the same
// extension and size limits as the picker, then follow its usual review flow.
async function droppedImport(uris: string[], limit: number, extensions: string[]) {
  if (uris.length !== 1 || !uris[0].startsWith("file:"))
    throw Error("请拖入一个本地文件");
  const path = fileURLToPath(uris[0]);
  const name = path.split(/[\\/]/).pop()!;
  if (!extensions.some(ext => name.toLowerCase().endsWith("." + ext.toLowerCase())))
    throw Error("不支持的文件格式");
  const info = await stat(path);
  if (!info.isFile() || info.size > limit) return { name, file: null };
  const bytes = await readFile(path);
  return { name, file: bytes.length <= limit ? new File([bytes], name) : null };
}
