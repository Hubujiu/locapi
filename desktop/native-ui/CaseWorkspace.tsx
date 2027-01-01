import { codeFontFamily } from "./typography";
import { CodePreview } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { httpMethodColor } from "./http-method-colors";
import { cleanup, computed, Scroll, signal, View, windowSize, type JSX } from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import {
  caseFolderPath,
  createCaseTree,
  removeEmptyCaseFolder,
} from "../../src/shared/case-folder-model.js";
import { deleteSelectedCases } from "../../src/shared/case-selection.js";
import { sameProjectData } from "../../src/shared/project-data-copy.js";
import { iconSize, Check, Button, DropdownItem, DropdownMenu, Glyph, Label, caption, colors, points, row } from "./controls";
import { CaseDialog, type CaseForm } from "./CaseDialog";
import { CaseReports } from "./CaseReports";
import { createCaseActions } from "./case-actions";
import { OriginSpringSurface, SPRING_SNAPPY } from "./Motion";
import { MockHoverAction as HoverAction } from "./MockConditions";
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
    fontFamily: codeFontFamily,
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
          <CodePreview
            label="完整结果"
            language="json"
            value={JSON.stringify(p.result, null, 2)}
          />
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
  const caseTree = computed(() => createCaseTree({
    requests: [{ id: source }],
    caseFolders: folders(),
    cases: cases(),
  }));
  const form = signal<CaseForm | null>(null),
    reportsOpen = signal(false),
    help = signal(false),
    dataOpen = signal(true),
    dataHovered = signal(false),
    dataFocused = signal(false),
    sidebarOpen = signal(true),
    expanded = signal<Record<string, boolean>>({}),
    urls = signal<string[]>([]),
    paneWidth = signal(0),
    compact = () => paneWidth() < 680,
    empty = () => !cases().length && !folders().length;
  const selected = () =>
      cases().filter((v) => session.selection().includes(v.id)),
    active = () => w.caseRun()?.key === a.key;
  const caseIdsByGroup = computed(() => {
    const parents = new Map(folders().map((folder) => [folder.id, folder.parentId]));
    const groups = new Map<string, string[]>();
    for (const item of cases()) {
      let groupId = item.folderId;
      for (let depth = 0; groupId && depth < 20; depth++) {
        const ids = groups.get(groupId) ?? [];
        ids.push(item.id);
        groups.set(groupId, ids);
        groupId = parents.get(groupId);
      }
    }
    return groups;
  });
  function toggleSelection(ids: string[]) {
    const current = new Set(session.selection());
    if (ids.every((id) => current.has(id))) {
      for (const id of ids) current.delete(id);
    } else {
      for (const id of ids) current.add(id);
    }
    session.selection.set([...current]);
  }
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
    paddingHorizontal: 10,
    borderRadius: cornerRadius,
  };
  const listRow = (selected = false) => ({
    ...row,
    minHeight: 40,
    minWidth: 0,
    gap: 3,
    paddingLeft: 10,
    paddingRight: 8,
    backgroundColor: selected ? colors().soft : colors().panel,
  });
  function group(parent: string, depth = 0): JSX.Element {
    const siblings = () => caseTree().entries(source, parent);
    const direct = () => (siblings()?.cases || []) as RecordData[],
      children = () => (siblings()?.children || []) as RecordData[];
    return (
      <View style={{ gap: 10, minWidth: 0 }}>
        <Each of={direct()} key={(v) => v.id}>
          {(item) => {
            let edit: any;
            const hovered = signal(false);
            const chosen = () => session.selection().includes(item().id),
              evidence = () => session.evidence()[item().id],
              method = () => String(item().request.method || "GET"),
              showURL = () => urls().includes(item().id);
            const editCase = () => open({ kind: "case", item: item() }, edit);
            return (
              <View
                style={{
                  gap: 4,
                  minWidth: 0,
                  borderWidth: 1,
                  borderRadius: cornerRadius,
                  borderColor: chosen() ? colors().blue : colors().line,
                }}
              >
                <View
                  testID={"case-row-" + item().id}
                  style={listRow(chosen())}
                  onMouseEnter={() => hovered.set(true)}
                  onMouseLeave={() => hovered.set(false)}
                >
                  <Check
                    layout="cell"
                    label={"选择用例 " + item().name}
                    checked={chosen()}
                    disabled={busy()}
                    onChange={() => toggleSelection([item().id])}
                  />
                  <Label bold size={12} color={httpMethodColor(method())}>
                    {method()}
                  </Label>
                  <Button
                    label={item().name}
                    disabled={busy()}
                    style={{ flex: 1, minWidth: 0, paddingHorizontal: 5, justifyContent: "flex-start" }}
                    onPress={editCase}
                  />
                  <View
                    style={{
                      ...row,
                      gap: 3,
                      minWidth: 0,
                    }}
                  >
                    <HoverAction
                      visible={hovered()}
                      icon="external-link"
                      title={item().name + " 的快照地址"}
                      onPress={() => urls.set(toggle(urls(), item().id))}
                    />
                    <HoverAction
                      visible={hovered()}
                      title="运行用例"
                      icon="case-run"
                      id={"run-case-" + item().id}
                      disabled={busy()}
                      onPress={() => w.act(() => a.run([item().id], true))}
                    />
                    <HoverAction
                      visible={hovered()}
                      title="编辑快照"
                      icon="edit"
                      bind={(v) => (edit = v)}
                      id={"edit-case-" + item().id}
                      disabled={busy()}
                      onPress={editCase}
                    />
                    <HoverAction
                      visible={hovered()}
                      title="删除"
                      icon="delete"
                      id={"delete-case-" + item().id}
                      disabled={busy()}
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
                        fontFamily: codeFontFamily,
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
            let edit: any, addCase: any;
            const hovered = signal(false);
            const ids = () => caseIdsByGroup().get(folder().id) ?? [];
            const picked = () => ids().filter((id) => session.selection().includes(id)).length;
            const openFolder = () => expanded()[folder().id] ??
                ids().some((id) => !!session.evidence()[id]),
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
                <View
                  testID={"case-group-" + folder().id}
                  style={listRow(picked() > 0)}
                  onMouseEnter={() => hovered.set(true)}
                  onMouseLeave={() => hovered.set(false)}
                >
                  <Check
                    layout="cell"
                    label={"选择分组 " + folder().name}
                    checked={ids().length > 0 && picked() === ids().length}
                    indeterminate={picked() > 0 && picked() < ids().length}
                    disabled={busy() || !ids().length}
                    onChange={() => toggleSelection(ids())}
                  />
                  <Button
                    id={"case-group-toggle-" + folder().id}
                    title={caseFolderPath(folders(), folder().id)}
                    expanded={openFolder()}
                    style={{ flex: 1, minWidth: 0, paddingHorizontal: 0, justifyContent: "flex-start" }}
                    onPress={() => expanded.set({ ...expanded(), [folder().id]: !openFolder() })}
                  >
                    <Label style={{ flexShrink: 1 }}>{folder().name}</Label>
                    <Glyph name={openFolder() ? "chevron-down" : "chevron-right"} size={12} />
                  </Button>
                  <HoverAction
                    visible={hovered()}
                    title="在分组中添加用例"
                    icon="add-circle"
                    id={"case-group-add-" + folder().id}
                    bind={(v) => (addCase = v)}
                    disabled={busy()}
                    onPress={() => {
                      expanded.set({ ...expanded(), [folder().id]: true });
                      open({ kind: "case", folderId: folder().id }, addCase);
                    }}
                  />
                  <HoverAction
                    visible={hovered()}
                    title="编辑分组"
                    icon="edit"
                    id={"case-group-edit-" + folder().id}
                    bind={(v) => (edit = v)}
                    disabled={busy()}
                    onPress={() =>
                      open({ kind: "folder", item: folder() }, edit)
                    }
                  />
                  <HoverAction
                    visible={hovered()}
                    title="删除空分组"
                    icon="delete"
                    id={"case-group-delete-" + folder().id}
                    disabled={busy() || occupied()}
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
    <View testID="case-workspace-navigation"
      style={{ padding: 8, paddingTop: compact() ? 8 : 4, paddingRight: compact() ? 8 : 16, gap: 5, minWidth: 0, borderRadius: cornerRadius, backgroundColor: colors().subtle }}>
      <View style={{ flexDirection: compact() ? "row" : "column", flexWrap: compact() ? "wrap" : "nowrap", gap: compact() ? 5 : 8 }}>
        <View
          style={{ ...row, gap: 3 }}
          onMouseEnter={() => dataHovered.set(true)}
          onMouseLeave={() => dataHovered.set(false)}
          onFocusIn={() => dataFocused.set(true)}
          onFocusOut={() => dataFocused.set(false)}
        >
          <Button id="case-test-data" label={caption("测试数据")} icon="case-data"
            expanded={dataOpen()} style={{ flex: 1, height: 32, justifyContent: "flex-start" }}
            onPress={() => dataOpen.set(!dataOpen())}>
            <View style={{ flex: 1 }} />
            <View style={{ transform: [{ rotate: dataOpen() ? "180deg" : "0deg" }] }}>
              <Glyph name="chevron-down" size={12} />
            </View>
          </Button>
          <DropdownMenu align="end" popupStyle={{ width: 152 }} trigger={
            <Button id="case-data-options" title={caption("测试数据选项")} icon="more"
              style={{ width: 16, height: 28, paddingHorizontal: 0,
                opacity: dataHovered() || dataFocused() ? 1 : 0 }} />
          }>
            <DropdownItem accessibilityLabel={caption("创建执行计划")} disabled={busy()} onSelect={p.createPlan}>
              <Label size={12} style={{ padding: 7 }}>{caption("创建执行计划")}</Label>
            </DropdownItem>
            <DropdownItem accessibilityLabel={caption("用例说明")} onSelect={() => help.set(!help())}>
              <Label size={12} style={{ padding: 7 }}>{caption("用例说明")}</Label>
            </DropdownItem>
          </DropdownMenu>
        </View>
        <If when={dataOpen()}>
          {() => <Button id="case-default-pool" label={caption("常规数据池")} selected={!reportsOpen()}
            style={{ paddingHorizontal: 28, height: 32, justifyContent: "flex-start" }}
            onPress={() => reportsOpen.set(false)} />}
        </If>
        <Button id="case-reports-open" label={caption("测试报告")} icon="case-report" selected={reportsOpen()}
          style={{ height: 32, justifyContent: "flex-start" }} onPress={() => {
            dataOpen.set(false);
            reportsOpen.set(true);
          }} />
      </View>
      <If when={help()}>{() => (
        <Label wrap size={12} color={colors().muted} style={{ padding: 7 }}>
          {caption("用例保存独立请求快照，支持覆盖参数、断言和脚本。分组用于组织用例。")}
        </Label>
      )}</If>
    </View>
  );
  function tile(
    label: string,
    kind: "case" | "folder",
    icon: string,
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
          gap: 16,
          backgroundColor: colors().subtle,
          borderColor: colors().line,
          borderRadius: cornerRadius,
        }}
        onPress={() => open({ kind }, ref)}
      >
        <Glyph name={icon} variant="solid-tint" size={iconSize.feature} color={colors().blue} />
        <Label size={14} color={colors().secondary}>{label}</Label>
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
        paddingLeft: paneWidth() < 420 ? 8 : 16,
        paddingRight: 8,
        flexDirection: compact() ? "column" : "row",
        gap: empty() && !compact() && !reportsOpen() ? 0 : 12,
      }}
    >
      <If
        when={compact()}
        else={
          <View style={{ flexShrink: 0, minHeight: 0, position: "relative",
            width: sidebarOpen() ? 178 : 18, backgroundColor: colors().subtle, borderRadius: cornerRadius }}>
            <If when={sidebarOpen()}>{() => (
              <Scroll style={{ flex: 1, minWidth: 0 }}>{menu()}</Scroll>
            )}</If>
            <Button id="case-sidebar-toggle" icon={sidebarOpen() ? "chevron-left" : "chevron-right"}
              title={caption(sidebarOpen() ? "收起测试导航" : "展开测试导航")}
              expanded={sidebarOpen()} size={10}
              style={{ position: "absolute", right: 0, top: "50%",
                transform: [{ translateY: -12 }], width: 10, height: 24,
                borderRadius: 4, paddingHorizontal: 0, backgroundColor: colors().soft }}
              onPress={() => sidebarOpen.set(!sidebarOpen())} />
          </View>
        }
      >
        {menu}
      </If>
      <If when={reportsOpen()} else={
      <If
        when={empty()}
        else={
          <Scroll style={{ flex: 1, minWidth: 0, paddingBottom: 16 }}>
            <View style={{ gap: 12 }}>
              <View
                testID="case-list-toolbar"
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
                    gap: 3,
                    paddingLeft: 10,
                    flexWrap: "wrap",
                    minWidth: 70,
                    flexShrink: 1,
                  }}
                >
                  <Check
                    layout="cell"
                    label="全选用例"
                    checked={
                      !!cases().length && selected().length === cases().length
                    }
                    indeterminate={
                      selected().length > 0 &&
                      selected().length < cases().length
                    }
                    disabled={busy() || !cases().length}
                    onChange={() => toggleSelection(cases().map((v) => v.id))}
                  />
                  <Label size={12}>{caption("全选")}</Label>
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
                        <Button
                          title={caption("移动所选")}
                          label={caption("移动")}
                          icon="folder-move"
                          bind={(view) => (move = view)}
                          size={12}
                          disabled={busy()}
                          style={small}
                          onPress={() =>
                            open({ kind: "move", cases: selected() }, move)
                          }
                        />
                        <Button
                          title={caption("删除所选")}
                          label={caption("删除")}
                          icon="delete"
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
                    gap: 8,
                    flexWrap: "wrap",
                    flexShrink: 1,
                    minWidth: 0,
                    justifyContent: "flex-end",
                  }}
                >
                  <Button
                    label={caption("添加分组")}
                    bind={(view) => (addGroup = view)}
                    outline
                    size={12}
                    disabled={busy()}
                    style={{ ...small, minWidth: 80 }}
                    onPress={() => open({ kind: "folder" }, addGroup)}
                  />
                  <Button
                    label={caption("添加用例")}
                    bind={(v) => (add = v)}
                    outline
                    size={12}
                    disabled={busy()}
                    style={{ ...small, minWidth: 80 }}
                    onPress={() => open({ kind: "case" }, add)}
                  />
                  <Button
                    label={caption("测试")}
                    title={caption(selected().length ? "运行所选" : "全部运行")}
                    id="run-all-cases"
                    primary
                    size={12}
                    disabled={busy() || !cases().length}
                    style={{ ...small, minWidth: 60 }}
                    onPress={() => w.act(() => a.run(
                      (selected().length ? selected() : a.rows()).map((v) => v.id),
                    ))}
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
                {tile(caption("添加用例"), "case", "case-add")}
                {tile(caption("添加分组"), "folder", "folder-add")}
              </View>
            </View>
          </Scroll>
        )}
      </If>
      }>
        {() => (
          <CaseReports w={w} sourceRequestId={source} version={session.reportVersion()} />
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
    </View>
  );
}
