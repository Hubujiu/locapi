import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { httpMethodColor } from "./http-method-colors";
import { cleanup, Scroll, signal, View, windowSize, type JSX } from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import {
  caseFolderPath,
  orderedCaseEntries,
  removeEmptyCaseFolder,
} from "../../src/shared/case-folder-model.js";
import { deleteSelectedCases } from "../../src/shared/case-selection.js";
import { sameProjectData } from "../../src/shared/project-data-copy.js";
import { Button, Glyph, Label, caption, colors, points, row } from "./controls";
import { CaseDialog, type CaseForm } from "./CaseDialog";
import { CaseReportsDialog } from "./CaseReportsDialog";
import { createCaseActions } from "./case-actions";
import { OriginSpringSurface, SPRING_SNAPPY } from "./Motion";
import { ShareCheck } from "./SharePicker";
import type { RecordData, Workspace } from "./workspace";

function CaseRunPreview(p: { result: RecordData }) {
  const full = signal(false);
  const endpoint = () => p.result.request?.url;
  const body = () => p.result.body ?? p.result.bodyExcerpt;
  const clipped = () => p.result.evidenceTruncated || body()?.length > 4096;
  const code = () => ({
    padding: 8,
    borderRadius: cornerRadius,
    backgroundColor: colors().bg,
    fontFamily: "monospace",
    lineHeight: points(19),
    userSelect: "text" as const,
  });
  return (
    <OriginSpringSurface
      fromScale={0.995}
      offsetY={4}
      origin="top center"
      spring={SPRING_SNAPPY}
      style={{ gap: 6, minWidth: 0 }}
    >
      <If when={endpoint()}>
        {() => (
          <Label wrap size={12} color={colors().secondary} style={code()}>
            {[p.result.request?.method, endpoint()].filter(Boolean).join(" ")}
          </Label>
        )}
      </If>
      <If when={p.result.error || p.result.reason}>
        {() => (
          <Label wrap color={p.result.error ? colors().red : colors().muted}>
            {p.result.error || p.result.reason}
          </Label>
        )}
      </If>
      <If when={typeof body() === "string"}>
        {() => (
          <>
            <Label bold size={12}>
              {caption(clipped() ? "响应正文摘要" : "响应正文")}
            </Label>
            <Label wrap size={12} style={code()}>
              {body()?.length ? body().slice(0, 4096) : caption("响应体为空")}
              {body()?.length > 4096 ? "…" : ""}
            </Label>
          </>
        )}
      </If>
      <Button
        label={caption(
          p.result.evidenceTruncated
            ? "批量证据摘要 JSON"
            : "完整执行证据 JSON",
        )}
        expanded={full()}
        icon={full() ? "chevron-down" : "chevron-right"}
        style={{ alignSelf: "flex-start" }}
        onPress={() => full.set(!full())}
      />
      <If when={full()}>
        {() => (
          <Label wrap size={12} style={code()}>
            {JSON.stringify(p.result, null, 2)}
          </Label>
        )}
      </If>
    </OriginSpringSurface>
  );
}

export function CaseWorkspace(p: { w: Workspace; createPlan: () => void }) {
  const w = p.w,
    owner = w.project()!.id,
    source = w.selected();
  let mounted = true,
    focusTarget: any,
    add: any,
    addGroup: any,
    move: any;
  cleanup(() => {
    mounted = false;
  });
  const owns = () =>
    mounted &&
    w.project()?.id === owner &&
    w.selected() === source &&
    w.pane() === "apis" &&
    w.mode() === "接口用例";
  const a = createCaseActions(w, owner, source, owns),
    session = a.state,
    busy = a.locked,
    folders = () =>
      ((w.project()?.caseFolders || []) as RecordData[]).filter(
        (v) => v.sourceRequestId === source,
      ),
    cases = () =>
      ((w.project()?.cases || []) as RecordData[]).filter(
        (v) => v.sourceRequestId === source,
      );
  const form = signal<CaseForm | null>(null),
    reportsOpen = signal(false),
    help = signal(false),
    closed = signal<string[]>([]),
    urls = signal<string[]>([]),
    paneWidth = signal(0),
    compact = () => paneWidth() < 610,
    empty = () => !cases().length && !folders().length;
  const selected = () =>
      cases().filter((v) => session.selection().includes(v.id)),
    active = () => w.caseRun()?.key === a.key;
  function open(formState: CaseForm, button?: any) {
    if (!busy()) {
      focusTarget = button || add;
      form.set(formState);
    }
  }
  function close() {
    form.set(null);
    setTimeout(() => {
      if (owns()) (focusTarget || add)?.focus();
    }, 0);
  }
  function toggle(list: string[], id: string) {
    return list.includes(id) ? list.filter((v) => v !== id) : [...list, id];
  }
  async function remove(items: RecordData[]) {
    if (!owns() || busy() || !items.length) return;
    const { action } = await confirmDialog.show({
      title: "删除接口用例",
      description:
        items.length === 1
          ? "删除用例「" + items[0].name + "」？历史执行记录仍保留。"
          : "删除选中的 " +
            items.length +
            " 个接口用例？历史执行记录及分组仍保留。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (!owns() || action !== "delete" || busy()) return;
    const ids = items.map((v) => v.id);
    await a.changeList("cases", (project) => {
      if (
        items.some(
          (v) =>
            !sameProjectData(
              project.cases.find((item: RecordData) => item.id === v.id),
              v,
            ),
        )
      )
        throw Error("选中用例已更新");
      deleteSelectedCases(project, source, ids);
    });
    session.selection.set(
      session.selection().filter((id) => !ids.includes(id)),
    );
  }
  async function removeFolder(folder: RecordData) {
    const { action } = await confirmDialog.show({
      title: "删除空用例分组",
      description: "删除空分组「" + folder.name + "」？",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (action !== "delete" || !owns() || busy()) return;
    await a.changeList("caseFolders", (project) => {
      if (
        !sameProjectData(
          project.caseFolders.find((v: RecordData) => v.id === folder.id),
          folder,
        )
      )
        throw Error("分组已变化");
      removeEmptyCaseFolder(project, folder.id);
    });
  }
  const small = {
    height: 26,
    paddingHorizontal: 7,
    borderRadius: cornerRadius,
  };
  function group(parent: string, depth = 0): JSX.Element {
    const direct = () =>
        orderedCaseEntries(
          cases().filter((v) => (v.folderId || "") === parent),
        ) as RecordData[],
      children = () =>
        orderedCaseEntries(
          folders().filter((v) => (v.parentId || "") === parent),
        ) as RecordData[];
    return (
      <View style={{ gap: 8, minWidth: 0 }}>
        <Each of={direct()} key={(v) => v.id}>
          {(item) => {
            let edit: any;
            const chosen = () => session.selection().includes(item().id),
              evidence = () => session.evidence()[item().id],
              method = () => String(item().request.method || "GET"),
              showURL = () => urls().includes(item().id);
            function flip() {
              session.selection.set(toggle(session.selection(), item().id));
            }
            return (
              <View
                style={{
                  gap: 4,
                  minWidth: 0,
                  padding: 7,
                  borderWidth: 1,
                  borderRadius: cornerRadius,
                  borderColor: chosen() ? colors().blue : colors().line,
                  backgroundColor: chosen() ? colors().hover : colors().subtle,
                }}
              >
                <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                  <ShareCheck
                    label={"选择用例 " + item().name}
                    on={chosen()}
                    disabled={busy()}
                    change={flip}
                  />
                  <Label bold size={12} color={httpMethodColor(method())}>
                    {method()}
                  </Label>
                  <Label wrap bold style={{ minWidth: 72, flexGrow: 1 }}>
                    {item().name}
                  </Label>
                  <View
                    style={{
                      ...row,
                      gap: 5,
                      flexWrap: "wrap",
                      flexShrink: 1,
                      minWidth: 0,
                    }}
                  >
                    <Button
                      label="地址"
                      title={item().name + " 的快照地址"}
                      size={12}
                      style={small}
                      expanded={showURL()}
                      onPress={() => urls.set(toggle(urls(), item().id))}
                    />
                    <Button
                      label="运行用例"
                      id={"run-case-" + item().id}
                      size={12}
                      outline
                      disabled={busy()}
                      style={small}
                      onPress={() => w.act(() => a.run([item().id], true))}
                    />
                    <Button
                      label="编辑快照"
                      bind={(v) => (edit = v)}
                      id={"edit-case-" + item().id}
                      size={12}
                      outline
                      disabled={busy()}
                      style={small}
                      onPress={() => open({ kind: "case", item: item() }, edit)}
                    />
                    <Button
                      label="删除"
                      id={"delete-case-" + item().id}
                      size={12}
                      outline
                      color={colors().red}
                      disabled={busy()}
                      style={small}
                      onPress={() => w.act(() => remove([item()]))}
                    />
                  </View>
                </View>
                <If when={showURL()}>
                  {() => (
                    <Label
                      wrap
                      size={12}
                      style={{
                        padding: 6,
                        fontFamily: "monospace",
                        userSelect: "text",
                      }}
                    >
                      {item().request.url}
                    </Label>
                  )}
                </If>
                <If when={evidence()}>
                  {() => {
                    const data = () => evidence()!.data,
                      text = () =>
                        (data().outcome === "passed"
                          ? "通过"
                          : data().outcome === "cancelled" || data().cancelled
                            ? "已取消"
                            : data().outcome === "not-run"
                              ? "本批次未运行"
                              : data().outcome === "error"
                                ? "调用错误"
                                : "未通过") +
                        " · " +
                        (data().status != null
                          ? "HTTP " + data().status
                          : data().outcome === "not-run"
                            ? "未发送"
                            : data().outcome === "cancelled" || data().cancelled
                              ? "已取消"
                              : "未取得 HTTP 响应") +
                        (Number.isFinite(data().duration)
                          ? " · " + data().duration + " ms"
                          : "") +
                        (data().evidenceTruncated ? " · 摘要" : "");
                    return (
                      <View style={{ paddingHorizontal: 8, gap: 4 }}>
                        <Button
                          id={"case-result-" + item().id}
                          expanded={evidence()!.open}
                          label={text()}
                          color={
                            data().outcome === "passed"
                              ? colors().green
                              : data().outcome === "not-run" ||
                                  data().outcome === "cancelled" ||
                                  data().cancelled
                                ? colors().muted
                                : colors().red
                          }
                          icon={
                            evidence()!.open ? "chevron-down" : "chevron-right"
                          }
                          style={{ alignSelf: "flex-start" }}
                          onPress={() => {
                            session.evidence.set({
                              ...session.evidence(),
                              [item().id]: {
                                data: data(),
                                open: !evidence()!.open,
                              },
                            });
                          }}
                        />
                        <If when={evidence()!.open}>
                          {() => <CaseRunPreview result={data()} />}
                        </If>
                      </View>
                    );
                  }}
                </If>
              </View>
            );
          }}
        </Each>
        <Each of={children()} key={(v) => v.id}>
          {(folder) => {
            let edit: any;
            const openFolder = () => !closed().includes(folder().id),
              occupied = () =>
                cases().some((v) => v.folderId === folder().id) ||
                folders().some((v) => v.parentId === folder().id);
            return (
              <View
                style={{
                  borderWidth: 1,
                  borderRadius: cornerRadius,
                  borderColor: colors().line,
                  minWidth: 0,
                }}
              >
                <View style={{ ...row, gap: 5, flexWrap: "wrap", padding: 5 }}>
                  <Button
                    title={caseFolderPath(folders(), folder().id)}
                    label={folder().name}
                    icon={openFolder() ? "chevron-down" : "chevron-right"}
                    expanded={openFolder()}
                    style={{ flexGrow: 1, justifyContent: "flex-start" }}
                    onPress={() => closed.set(toggle(closed(), folder().id))}
                  />
                  <Button
                    label="编辑分组"
                    bind={(v) => (edit = v)}
                    size={12}
                    outline
                    disabled={busy()}
                    style={small}
                    onPress={() =>
                      open({ kind: "folder", item: folder() }, edit)
                    }
                  />
                  <Button
                    label="删除空分组"
                    size={12}
                    outline
                    disabled={busy() || occupied()}
                    style={small}
                    onPress={() => w.act(() => removeFolder(folder()))}
                  />
                </View>
                <If when={openFolder()}>
                  {() => (
                    <View style={{ padding: depth > 2 ? 3 : 8 }}>
                      <If
                        when={occupied()}
                        else={<Label color={colors().muted}>空用例分组</Label>}
                      >
                        {() => group(folder().id, depth + 1)}
                      </If>
                    </View>
                  )}
                </If>
              </View>
            );
          }}
        </Each>
      </View>
    );
  }
  const menu = () => (
    <View
      style={{
        padding: 8,
        gap: 5,
        minWidth: 0,
        borderRadius: cornerRadius,
        backgroundColor: colors().panel,
      }}
    >
      <If when={!compact()}>
        {() => (
          <View
            style={{ ...row, minHeight: 32, paddingHorizontal: 16, gap: 6 }}
          >
            <Glyph name="☷" size={14} />
            <Label>接口用例</Label>
          </View>
        )}
      </If>
      <View
        style={{
          flexDirection: compact() ? "row" : "column",
          alignItems: compact() ? "center" : "stretch",
          flexWrap: compact() ? "wrap" : "nowrap",
          gap: 4,
        }}
      >
        <View
          style={{
            minHeight: 32,
            paddingHorizontal: 9,
            borderRadius: cornerRadius,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors().hover,
          }}
        >
          <Label bold={compact()}>请求快照</Label>
        </View>
        <Button
          label="创建执行计划"
          icon="⑂"
          style={{
            justifyContent: "flex-start",
            paddingHorizontal: 9,
            height: 32,
          }}
          disabled={busy()}
          onPress={p.createPlan}
        />
        <Button
          id="case-help"
          label="用例说明"
          icon={help() ? "chevron-down" : "chevron-right"}
          size={12}
          color={colors().muted}
          expanded={help()}
          style={{ justifyContent: "flex-start" }}
          onPress={() => help.set(!help())}
        />
        <Button
          id="case-reports-open"
          label={caption("历史报告")}
          outline
          size={12}
          style={small}
          onPress={() => reportsOpen.set(true)}
        />
      </View>
      <If when={help()}>
        {() => (
          <View style={{ paddingHorizontal: 8, gap: 6 }}>
            <Label wrap size={12} color={colors().muted}>
              每个用例保存独立请求快照，可覆盖参数、断言和脚本。原接口修改不会自动覆盖用例。分组仅组织用例，不改变请求快照。
            </Label>
            <If when={!empty()}>
              {() => (
                <Label wrap size={12} color={colors().muted}>
                  单次最多 100 个、请求快照总量 4
                  MiB，按列表顺序串行运行。用例未通过会继续，调用错误会停止。取消会停止后续用例。
                </Label>
              )}
            </If>
          </View>
        )}
      </If>
    </View>
  );
  function tile(
    label: string,
    kind: "case" | "folder",
    icon: string,
    tint: string,
  ) {
    let ref: any;
    return (
      <Button
        id={"new-" + kind + "-tile"}
        title={label}
        outline
        disabled={busy()}
        bind={(v) => {
          ref = v;
          if (kind === "case") add = v;
        }}
        style={{
          flexDirection: "column",
          width: compact()
            ? Math.min(150, Math.max(102, (paneWidth() - 72) / 2))
            : 160,
          height: compact() ? 126 : 160,
          gap: 20,
          backgroundColor: colors().panel,
          borderColor: colors().line,
          borderRadius: cornerRadius,
        }}
        onPress={() => open({ kind }, ref)}
      >
        <View
          style={{
            height: 34,
            width: 34,
            borderRadius: cornerRadius,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: tint,
          }}
        >
          <Glyph name={icon} size={24} color="#ffffff" />
        </View>
        <Label bold size={14}>
          {label}
        </Label>
      </Button>
    );
  }
  return (
    <View
      onLayout={(event) => paneWidth.set(event.bounds.size.width)}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        paddingHorizontal: 16,
        flexDirection: compact() ? "column" : "row",
        gap: empty() && !compact() ? 0 : 12,
      }}
    >
      <If
        when={compact()}
        else={
          <Scroll
            style={{
              width: 184,
              flexShrink: 0,
              borderRadius: cornerRadius,
              backgroundColor: colors().panel,
            }}
          >
            {menu()}
          </Scroll>
        }
      >
        {menu}
      </If>
      <If
        when={empty()}
        else={
          <Scroll style={{ flex: 1, minWidth: 0, paddingBottom: 16 }}>
            <View style={{ gap: 10 }}>
              <View
                style={{
                  ...row,
                  gap: 6,
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                }}
              >
                <View
                  style={{
                    ...row,
                    gap: 4,
                    flexWrap: "wrap",
                    minWidth: 70,
                    flexShrink: 1,
                  }}
                >
                  <ShareCheck
                    label="全选用例"
                    on={
                      !!cases().length && selected().length === cases().length
                    }
                    mixed={
                      selected().length > 0 &&
                      selected().length < cases().length
                    }
                    disabled={busy() || !cases().length}
                    change={() =>
                      session.selection.set(
                        selected().length === cases().length
                          ? []
                          : cases().map((v) => v.id),
                      )
                    }
                  />
                  <Label size={12}>全选</Label>
                  <If when={selected().length > 0}>
                    {() => (
                      <View
                        style={{
                          ...row,
                          gap: 4,
                          flexWrap: "wrap",
                          flexShrink: 1,
                          minWidth: 0,
                        }}
                      >
                        <Label size={12} color={colors().muted}>
                          已选 {selected().length} 项
                        </Label>
                        <Button
                          label="运行所选"
                          outline
                          size={12}
                          disabled={busy()}
                          style={small}
                          onPress={() =>
                            w.act(() => a.run(selected().map((v) => v.id)))
                          }
                        />
                        <Button
                          label="移动所选"
                          bind={(view) => (move = view)}
                          outline
                          size={12}
                          disabled={busy()}
                          style={small}
                          onPress={() =>
                            open({ kind: "move", cases: selected() }, move)
                          }
                        />
                        <Button
                          label="删除所选"
                          outline
                          size={12}
                          disabled={busy()}
                          color={colors().red}
                          style={small}
                          onPress={() => w.act(() => remove(selected()))}
                        />
                      </View>
                    )}
                  </If>
                </View>
                <View
                  style={{
                    ...row,
                    gap: 5,
                    flexWrap: "wrap",
                    flexShrink: 1,
                    minWidth: 0,
                  }}
                >
                  <Button
                    label="添加分组"
                    bind={(view) => (addGroup = view)}
                    outline
                    size={12}
                    disabled={busy()}
                    style={small}
                    onPress={() => open({ kind: "folder" }, addGroup)}
                  />
                  <Button
                    label="添加用例"
                    bind={(v) => (add = v)}
                    outline
                    size={12}
                    disabled={busy()}
                    style={small}
                    onPress={() => open({ kind: "case" }, add)}
                  />
                  <Button
                    label="全部运行"
                    id="run-all-cases"
                    primary
                    size={12}
                    disabled={busy() || !cases().length}
                    style={small}
                    onPress={() =>
                      w.act(() => a.run(a.rows().map((v) => v.id)))
                    }
                  />
                  <If when={active()}>
                    {() => (
                      <Button
                        label="取消运行"
                        outline
                        size={12}
                        style={small}
                        onPress={() => w.act(w.cancelRun)}
                      />
                    )}
                  </If>
                </View>
              </View>
              <If when={session.batch()}>
                {() => (
                  <Label id="case-batch-status" wrap>
                    {session.batch()!.running
                      ? "运行中"
                      : session.batch()!.cancelled
                        ? "已取消"
                        : session.batch()!.stoppedOnError
                          ? "已停止（调用错误）"
                          : "已完成"}{" "}
                    {session.batch()!.completed} / {session.batch()!.total} ·
                    通过 {session.batch()!.passed} · 未通过{" "}
                    {session.batch()!.failed}{" "}
                    {session.batch()!.currentName || ""}
                  </Label>
                )}
              </If>
              {group("")}
            </View>
          </Scroll>
        }
      >
        {() => (
          <Scroll style={{ flex: 1, minWidth: 0 }}>
            <View
              style={{
                minHeight: Math.max(
                  compact() ? 180 : 215,
                  windowSize().height -
                    (compact() ? (help() ? 411 : 372) : 164),
                ),
                alignItems: "center",
                justifyContent: "center",
                paddingLeft: windowSize().width >= 1000 ? 12 : 0,
                paddingTop: windowSize().width >= 1000 ? 22 : 0,
              }}
            >
              <View
                style={{
                  ...row,
                  gap: 18,
                  justifyContent: "center",
                  flexWrap: "wrap",
                  padding: 8,
                }}
              >
                {tile(caption("添加用例"), "case", "☷", "#5284ff")}
                {tile(caption("添加分组"), "folder", "folder-add", "#aa7aec")}
              </View>
            </View>
          </Scroll>
        )}
      </If>
      <If when={form()}>
        {() => {
          const opened = form()!;
          return (
            <CaseDialog
              w={w}
              actions={a}
              form={opened}
              live={() => owns() && form() === opened}
              close={close}
            />
          );
        }}
      </If>
      <If when={reportsOpen()}>
        {() => (
          <CaseReportsDialog
            w={w}
            sourceRequestId={source}
            version={session.reportVersion()}
            close={() => reportsOpen.set(false)}
          />
        )}
      </If>
    </View>
  );
}
