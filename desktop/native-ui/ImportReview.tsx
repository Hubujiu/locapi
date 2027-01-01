import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { httpMethodColor } from "./http-method-colors";
import { computed, signal, View, windowSize } from "nsh";
import {
  importReviewPresentation,
  actionLabels,
  previewFormatTitles,
} from "../../src/shared/import-review-model.js";
import { Check, Button, Choice, Label, caption, colors, row } from "./controls";
import {
  clearsResources,
  importAPIModes,
  importEnvironmentModes,
  importModelModes,
  importNameModes,
} from "../../src/shared/import-policies.js";
import { ProjectDialog } from "./ProjectDialog";
import { requestFolders } from "./requests/RequestSaveFolders";
import { UnderlineTabs } from "./UnderlineTabs";
import type { RecordData } from "./workspace";

function catalogConflict(blockers: RecordData[], policies: Record<string, string>) {
  const codes = new Set(blockers.map((item) => item.code));
  if (codes.has("unselected_model_consumer"))
    return caption("已有接口或计划仍在引用模型，请保留这些模型。");
  if (codes.has("unselected_environment_consumer"))
    return caption("执行计划仍在使用已有环境，请保留这些环境。");
  if (codes.has("clear_without_incoming_models") || codes.has("clear_without_incoming_environments"))
    return caption("没有选中可替换的数据，请调整选择或取消清空。");
  if (codes.has("ambiguous_environment_match") || codes.has("ambiguous_model_match"))
    return caption("匹配到多个同名资源，请更改导入方式。");
  if (policies.environments === "ignore" && codes.has("unavailable_required_dependency"))
    return caption("所选资源依赖环境，请同时导入环境。");
  return "";
}

export function ImportReview(p: {
  plan: RecordData;
  document: string;
  format: string;
  owner: string;
  filename: string;
  policies: Record<string, string>;
  targetFolder?: string;
  changeFolder?: (folder: string) => void;
  project: RecordData;
  changePolicy?: (key: string, mode: string) => void;
  confirmedClear: boolean;
  confirmClear: (value: boolean) => void;
  scope: any;
  keys: string[];
  serverCandidates?: RecordData[];
  serverMode?: "inline" | "services" | "environments";
  selectedServers?: number[];
  defaultServer?: number;
  changeServers?: (next: {
    mode?: "inline" | "services" | "environments";
    selected?: number[];
    defaultIndex?: number;
  }) => void;
  canRefresh?: boolean;
  current: boolean;
  ready: boolean;
  busy: boolean;
  problem: string;
  change: (keys: string[]) => void;
  refresh: () => void;
  save: () => Promise<void>;
  close: () => void;
}) {
  const page = signal(0);
  const model = computed(() =>
    importReviewPresentation(
      p.plan,
      { format: p.format, document: p.document },
      p.scope,
      p.ready,
      caption,
    ),
  );
  const narrow = () => windowSize().width < 730;
  const group = signal("api");
  const selected = computed(() => new Set(p.keys));
  const groupFor = (kind: string) => {
    if (kind === "api" || kind === "document" || kind === "case" || kind === "case-folder")
      return "api";
    if (kind === "model" || kind === "model-folder") return "model";
    if (kind === "environment") return "environment";
    return "other";
  };
  const tabs = computed(() =>
    [
      ["api", "接口"],
      ["model", "数据模型"],
      ["environment", "环境"],
      ["other", "其他资源"],
      ["all", "资源"],
    ]
      .map(([key, title]) => {
        const rows = model().rows.filter(
          ({ row }) => row.action !== "trash" && (key === "all" || groupFor(row.kind) === key),
        );
        const choices = rows.filter((item) => item.choice).map(({ row }) => row.key as string);
        const count = choices.length
          ? choices.filter((key) => selected().has(key)).length + "/" + choices.length
          : rows.length;
        return { key, label: caption(title) + "（" + count + "）", choices, size: rows.length };
      })
      .filter((tab) => tab.size > 0 || tab.key === "all"),
  );
  const current = computed(() => tabs().find((tab) => tab.key === group()) ?? tabs().at(-1)!);
  const rows = computed(() =>
    model().rows.filter(
      ({ row }) =>
        current().key === "all" || row.action === "trash" || groupFor(row.kind) === current().key,
    ),
  );
  const pageIndex = () => Math.max(0, Math.min(page(), Math.ceil(rows().length / 40) - 1));
  const destinations = computed(() => requestFolders(p.project, {}));
  const showFolder = () =>
    !!p.changeFolder &&
    ["api", "all"].includes(current().key) &&
    (model().count("api") > 0 || model().count("document") > 0);
  const policyFields = () =>
    [
      { key: "api", label: "接口处理方式", modes: importAPIModes, show: model().count("api") > 0 },
      { key: "models", label: "数据模型", modes: importModelModes, show: model().count("model") > 0 },
      {
        key: "samples",
        label: "接口用例处理方式",
        modes: importNameModes,
        show: model().count("case") > 0 || (p.format === "apipost" && model().count("api") > 0),
      },
      {
        key: "environments",
        label: "环境",
        modes: importEnvironmentModes,
        show: model().count("environment") > 0,
      },
    ].filter(
      (field) =>
        field.show &&
        !!p.changePolicy &&
        (current().key === "all" ||
          current().key ===
            (field.key === "models" ? "model" : field.key === "environments" ? "environment" : "api")),
    );
  const hasSettings = () => showFolder() || policyFields().length > 0;
  const clear = () => clearsResources(p.policies);
  const clearWarning = () =>
    [
      p.policies.api === "clear" &&
        (p.targetFolder
          ? caption(
              "将「{folder}」及其子目录内的接口和文档移到回收站，再导入所选内容。保留目录。",
            ).replace(
              "{folder}",
              () => destinations().find((d) => d.value === p.targetFolder)?.label || p.targetFolder!,
            )
          : caption("将当前项目的全部接口和文档移到回收站，再导入所选内容。保留目录。")),
      p.policies.models === "clear" &&
        caption("将永久移除已有数据模型和组件架构，保留目录。仍被引用的模型会阻止导入。"),
      p.policies.environments === "clear" &&
        caption("将永久移除已有环境，保留受保护的默认环境。已绑定的执行计划会阻止导入。"),
    ]
      .filter(Boolean)
      .join(" ");
  const clearLabel = () =>
    caption("已核对将移除的 {count} 项").replace("{count}", String(p.plan.counts.trashed));
  const existingNames = computed(() => {
    const names = new Map<string, string>();
    for (const id of Object.keys(p.project.openapiComponents?.schemas || {}))
      names.set("model:" + id, id);
    for (const [field, kind] of [["requests", "api"], ["documents", "document"], ["dictionary", "model"], ["environments", "environment"]])
      for (const entry of p.project[field] || [])
        if (!entry.deletedAt)
          names.set(kind + ":" + entry.id, [entry.folder, entry.title || entry.name || entry.id].filter(Boolean).join(" / "));
    return names;
  });
  const all = () => current().choices.length > 0 && current().choices.every((key) => selected().has(key));
  const partial = () => !all() && current().choices.some((key) => selected().has(key));
  const selectLabel = () => caption(current().key === "api" ? "全选接口"
    : current().key === "all" ? "全选资源" : "全选当前组");
  const toggleAll = () => {
    const next = new Set(p.keys);
    const remove = all();
    for (const key of current().choices) {
      if (remove) next.delete(key);
      else next.add(key);
    }
    p.change([...next]);
  };
  const toggle = (key: string) =>
    p.change(
      p.keys.includes(key) ? p.keys.filter((v) => v !== key) : [...p.keys, key],
    );
  const candidates = () =>
    p.format === "openapi" && Array.isArray(p.serverCandidates)
      ? p.serverCandidates
      : [];
  const chosenServers = () => p.selectedServers || [];
  const serverMode = () => p.serverMode || "inline";
  const toggleServer = (index: number, bindable: boolean) => {
    if (!p.changeServers || p.busy) return;
    if (serverMode() === "inline") {
      p.changeServers({ selected: [index], defaultIndex: index });
      return;
    }
    if (!bindable) return;
    const current = chosenServers();
    const next = current.includes(index)
      ? current.filter((v) => v !== index)
      : [...current, index];
    p.changeServers({ selected: next });
  };
  const action = ({ choice, row: item }: RecordData) => {
    if (!p.current) return caption("待更新");
    if (p.scope && item.action === "skip" && item.reason === "not_selected")
      return caption("未选");
    const label = caption((actionLabels as RecordData)[item.action]);
    return p.scope && choice && !p.keys.includes(item.key) &&
      (item.action === "create" || item.action === "reuse")
      ? caption("必需依赖") + " · " + label
      : label;
  };
  const note = () =>
    [
      p.current ? caption(model().notice) : "",
      p.current && p.plan.blockers?.length ? catalogConflict(p.plan.blockers, p.policies) : "",
      caption("此预览不保存项目或发送请求。"),
      p.current && p.plan.warnings?.length
        ? caption("有 {count} 条警告。").replace(
            "{count}",
            String(p.plan.warnings.length),
          )
        : "",
      p.current && p.plan.blockers?.length
        ? caption("有 {count} 处阻止导入的冲突。").replace(
            "{count}",
            String(p.plan.blockers.length),
          )
        : "",
    ]
      .filter(Boolean)
      .join(" ");
  let heading: any;
  const dialogTitle =
    (previewFormatTitles as RecordData)[p.format] || "预览导入文件";
  return (
    <ProjectDialog
      fileReview
      footerNote={note()}
      footerError
      title={dialogTitle}
      width={818}
      height={671}
      submitLabel="确认导入"
      canSave={p.ready && !p.busy && (!clear() || p.confirmedClear)}
      close={p.close}
      save={p.save}
      focus={() => heading?.focus()}
    >
      <View
        ref={(v) => (heading = v)}
        focusable
        accessibilityLabel={caption("文件导入计划")}
        testID="import-review-content"
        style={{ minHeight: Math.min(671, windowSize().height - 24) - 123 }}
      >
        <UnderlineTabs label={caption("计划导入资源")} prefix="import-review-group-"
          items={tabs()} value={current().key} borderBottom overflow height={42}
          onChange={(key) => { group.set(key); page.set(0); }} />
        <Label wrap style={{ marginTop: 12, marginBottom: 4 }}>
          {caption("{file} · 导入到「{project}」").replace(
            /\{(file|project)\}/g,
            (_, key) => (key === "file" ? p.filename : p.owner),
          )}
        </Label>
        <If when={candidates().length > 0 && !!p.changeServers}>
          {() => (
            <View
              testID="import-openapi-servers"
              style={{
                marginTop: 8,
                marginBottom: 8,
                padding: 10,
                borderWidth: 1,
                borderColor: colors().line,
                borderRadius: cornerRadius,
                backgroundColor: colors().panel,
                gap: 8,
              }}
            >
              <View
                style={{
                  ...row,
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                <Label bold>{caption("OpenAPI 服务与环境（servers）")}</Label>
                <View style={{ ...row, flexWrap: "wrap", gap: 6 }}>
                  <Button
                    id="openapi-server-mode-inline"
                    outline={serverMode() !== "inline"}
                    primary={serverMode() === "inline"}
                    label={caption("仅展开地址")}
                    disabled={p.busy}
                    onPress={() => p.changeServers!({ mode: "inline" })}
                  />
                  <Button
                    id="openapi-server-mode-services"
                    outline={serverMode() !== "services"}
                    primary={serverMode() === "services"}
                    label={caption("保存为项目服务")}
                    disabled={p.busy}
                    onPress={() => p.changeServers!({ mode: "services" })}
                  />
                  <Button
                    id="openapi-server-mode-environments"
                    outline={serverMode() !== "environments"}
                    primary={serverMode() === "environments"}
                    label={caption("保存为项目环境")}
                    disabled={p.busy}
                    onPress={() => p.changeServers!({ mode: "environments" })}
                  />
                </View>
              </View>
              <View style={{ gap: 4 }}>
                <Each of={candidates()} key={(item: any) => String(item.index)}>
                  {(item: any) => (
                    <View
                      style={{
                        ...row,
                        gap: 8,
                        minHeight: 28,
                        alignItems: "center",
                      }}
                    >
                      <Check
                        layout="cell"
                        size={16}
                        label={item().name + " " + item().url}
                        checked={chosenServers().includes(item().index)}
                        disabled={
                          p.busy ||
                          (serverMode() !== "inline" && !item().bindable)
                        }
                        onChange={() =>
                          toggleServer(item().index, !!item().bindable)
                        }
                      />
                      <View
                        testID={"openapi-server-" + item().index}
                        style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                        onPress={() =>
                          toggleServer(item().index, !!item().bindable)
                        }
                      >
                        <Label wrap size={12}>
                          {item().name + " · " + item().url}
                        </Label>
                      </View>
                      <If
                        when={
                          serverMode() !== "inline" &&
                          chosenServers().includes(item().index)
                        }
                      >
                        {() => (
                          <Button
                            id={"openapi-server-default-" + item().index}
                            outline={p.defaultServer !== item().index}
                            primary={p.defaultServer === item().index}
                            label={
                              p.defaultServer === item().index
                                ? caption("默认绑定")
                                : caption("设为默认")
                            }
                            disabled={p.busy}
                            onPress={() =>
                              p.changeServers!({ defaultIndex: item().index })
                            }
                          />
                        )}
                      </If>
                    </View>
                  )}
                </Each>
              </View>
            </View>
          )}
        </If>
        <View style={{
          flexDirection: narrow() ? "column" : "row-reverse", gap: 14,
          marginVertical: 8, alignItems: "stretch",
        }}>
          <If when={hasSettings()}>
            {() => (
              <View style={{
                width: narrow() ? undefined : 306, alignSelf: narrow() ? "stretch" : "flex-start",
                borderRadius: cornerRadius, backgroundColor: colors().panel, padding: 14, gap: 12,
              }}>
                <If when={showFolder()}>
                  {() => (
                    <View style={{ gap: 5 }}>
                      <Label size={12} color={colors().secondary}>{caption("选择目录")}</Label>
                      <Choice id="import-review-folder" customNames label={caption("目标目录")}
                        options={destinations()} value={p.targetFolder || ""} disabled={p.busy}
                        change={(value) => p.changeFolder?.(value)}
                        style={{ height: 34, borderWidth: 1, borderColor: colors().edge, backgroundColor: colors().bg }} />
                    </View>
                  )}
                </If>
                <View style={{ gap: 12 }}>
                  <Each of={policyFields()} key={(field) => field.key}>
                    {(field) => (
                      <View style={{ minWidth: 0, gap: 4 }}>
                        <Label size={12} color={colors().secondary}>{caption(field().label)}</Label>
                        <Choice
                          id={"import-policy-" + field().key}
                          label={caption(field().label)}
                          options={field().modes.map(([value, label]) => ({ value, label: caption(label) }))}
                          value={p.policies[field().key] ?? "both"}
                          change={(value) => p.changePolicy?.(field().key, value)}
                          disabled={p.busy}
                          style={{ height: 34, backgroundColor: colors().bg, borderColor: colors().edge, borderWidth: 1, borderRadius: cornerRadius }}
                        />
                      </View>
                    )}
                  </Each>
                </View>
              </View>
            )}
          </If>
          <View style={{ flex: narrow() ? undefined : 1, minWidth: 0 }}>
            <If when={p.scope || candidates().length > 0 || p.changePolicy || p.changeFolder}>
              {() => (
                <View>
                  <View
                    style={{
                      ...row,
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                      paddingTop: 4,
                    }}
                  >
                    <If when={!!p.scope && current().choices.length > 0} else={<View />}>
                      {() => (
                        <View style={{ ...row, gap: 3 }}>
                          <Check id="import-review-select-all"
                            layout="cell"
                            size={16}
                            label={selectLabel()}
                            checked={all()}
                            indeterminate={partial()}
                            disabled={p.busy}
                            onChange={toggleAll}
                          />
                          <View
                            onPress={() => {
                              if (!p.busy) toggleAll();
                            }}
                            style={{ cursor: "pointer" }}
                          >
                            <Label>
                              {selectLabel()}
                            </Label>
                          </View>
                        </View>
                      )}
                    </If>
                    <View style={{ ...row, gap: 8, flex: 1, minWidth: 0, justifyContent: "flex-end" }}>
                      <If when={!p.current}>
                        {() => (
                          <Label
                            wrap
                            size={12}
                            color={colors().secondary}
                            style={{ flexShrink: 1, minWidth: 0 }}
                          >
                            {caption("请更新预览以核对实际导入的资源与依赖。")}
                          </Label>
                        )}
                      </If>
                      <Button
                        id="import-review-refresh"
                        outline
                        label={caption("更新预览")}
                        disabled={
                          p.canRefresh !== undefined
                            ? !p.canRefresh
                            : p.busy || p.current || !p.keys.length
                        }
                        onPress={p.refresh}
                      />
                    </View>
                  </View>
                </View>
              )}
            </If>
            <View
              role="list"
              accessibilityLabel={caption("计划导入资源")}
              style={{ marginTop: 4, marginBottom: 20, paddingLeft: 8, gap: 1 }}
            >
              <Each
                of={rows().slice(pageIndex() * 40, (pageIndex() + 1) * 40)}
                key={(item: any) => item.row.key || item.name}
              >
                {(item: any) => (
                  <View style={{ ...row, minHeight: 34, gap: 8 }}>
                    <If when={item().choice}>
                      {() => (
                        <Check
                          layout="cell"
                          size={16}
                          label={item().name}
                          checked={selected().has(item().row.key)}
                          disabled={p.busy}
                          onChange={() => toggle(item().row.key)}
                        />
                      )}
                    </If>
                    <View
                      style={{
                        ...row,
                        flex: 1,
                        minWidth: 0,
                        gap: 8,
                        cursor: item().choice ? "pointer" : "default",
                      }}
                      onPress={() => {
                        if (item().choice && !p.busy) toggle(item().row.key);
                      }}
                    >
                      <If when={!!item().method && (current().key === "all" || item().row.kind === "api" || current().key === "other")}>
                        {() => (
                          <Label bold color={httpMethodColor(item().method)}>
                            {item().method}
                          </Label>
                        )}
                      </If>
                      <Label wrap style={{ flex: 1, minWidth: 0 }}>
                        {item().row.action === "trash"
                          ? existingNames().get(item().row.kind + ":" + item().row.targetId) || item().name
                          : item().name}
                      </Label>
                    </View>
                    <Label
                      color={
                        p.current && ["block", "trash"].includes(item().row.action)
                          ? colors().red
                          : colors().secondary
                      }
                      style={{
                        paddingHorizontal: 7,
                        paddingVertical: 4,
                        borderRadius: cornerRadius,
                        backgroundColor:
                          p.current && item().row.action === "block"
                            ? colors().red + "14"
                            : colors().panel,
                      }}
                    >
                      {action(item())}
                    </Label>
                  </View>
                )}
              </Each>
            </View>
            <If when={rows().length > 40}>
              {() => (
                <View style={{ ...row, gap: 6 }}>
                  <Button
                    label={caption("上一页")}
                    disabled={!pageIndex()}
                    onPress={() => page.set(pageIndex() - 1)}
                  />
                  <Label>
                    {pageIndex() + 1 + " / " + Math.ceil(rows().length / 40)}
                  </Label>
                  <Button
                    label={caption("下一页")}
                    disabled={(pageIndex() + 1) * 40 >= rows().length}
                    onPress={() => page.set(pageIndex() + 1)}
                  />
                </View>
              )}
            </If>
          </View>
        </View>
        <If when={clear()} else={
          <If when={showFolder() && ["url", "url_and_folder", "ignore"].includes(p.policies.api)}>
            {() => <Label size={12} color={colors().muted} wrap>{caption("按请求方法和 URL 匹配，同目录覆盖还会匹配目标目录。")}</Label>}
          </If>
        }>
          {() => (
            <View style={{ gap: 6 }}>
              <Label size={12} color={colors().red} wrap>
                {clearWarning()}
              </Label>
              <If when={p.ready && p.current}>
                {() => (
                  <Check
                    id="import-policy-clear-confirm"
                    layout="detail"
                    label={clearLabel()}
                    checked={p.confirmedClear}
                    disabled={p.busy}
                    onChange={p.confirmClear}
                  >
                    <Label>{clearLabel()}</Label>
                  </Check>
                )}
              </If>
            </View>
          )}
        </If>
        <If when={p.problem}>
          {() => (
            <Label wrap color={colors().red}>
              {p.problem}
            </Label>
          )}
        </If>
      </View>
    </ProjectDialog>
  );
}
