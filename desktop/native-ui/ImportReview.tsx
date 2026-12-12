import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { httpMethodColor } from "./http-method-colors";
import { computed, signal, View, windowSize } from "nsh";
import {
  importReviewPresentation,
  actionLabels,
  kindLabels,
  previewFormatTitles,
} from "../../src/shared/import-review-model.js";
import { Check, Button, Label, caption, colors, row } from "./controls";
import { ProjectDialog } from "./ProjectDialog";
import type { RecordData } from "./workspace";

export function ImportReview(p: {
  plan: RecordData;
  document: string;
  format: string;
  owner: string;
  filename: string;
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
  const total = () => p.scope?.labels.size || 0;
  const all = () => total() > 0 && p.keys.length === total();
  const toggleAll = () =>
    p.change(all() ? [] : Array.from(p.scope.labels.keys()));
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
  const summary = (kind: string) =>
    kind === "selected"
      ? caption("资源") + "（" + p.keys.length + "/" + total() + "）"
      : caption((kindLabels as RecordData)[kind]) +
        "（" +
        (p.scope && !model().apipost && kind === "api"
          ? p.keys.length + "/"
          : "") +
        model().count(kind) +
        "）";
  const action = ({ choice, row: item }: RecordData) => {
    if ((p.scope || candidates().length) && !p.current) return caption("待更新");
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
      title={dialogTitle}
      width={818}
      height={671}
      submitLabel="确认导入"
      canSave={p.ready && !p.busy}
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
        <View
          style={{
            ...row,
            flexWrap: "wrap",
            gap: 8,
            paddingTop: 10,
            paddingBottom: 14,
            borderBottomWidth: 1,
            borderColor: colors().line,
          }}
        >
          <Each
            of={
              p.scope && model().apipost
                ? ["api", "model", "environment", "folder", "selected"]
                : ["api", "model", "environment", "folder"]
            }
            key={(v) => v}
          >
            {(kind) => (
              <Label
                size={12}
                color={colors().secondary}
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 6,
                  borderRadius: cornerRadius,
                  backgroundColor: colors().panel,
                }}
              >
                {summary(kind())}
              </Label>
            )}
          </Each>
        </View>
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
        <If when={p.scope || candidates().length > 0}>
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
                <If when={!!p.scope} else={<View />}>
                  {() => (
                    <View style={{ ...row, gap: 3 }}>
                      <Check
                        layout="cell"
                        size={16}
                        label={caption(model().apipost ? "全选资源" : "全选接口")}
                        checked={all()}
                        indeterminate={p.keys.length > 0 && !all()}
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
                          {caption(model().apipost ? "全选资源" : "全选接口")}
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
          style={{ marginTop: 4, marginBottom: 20, paddingLeft: 14, gap: 1 }}
        >
          <Each
            of={model().rows.slice(page() * 40, (page() + 1) * 40)}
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
                      checked={p.keys.includes(item().row.key)}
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
                  <If when={item().method}>
                    {() => (
                      <Label bold color={httpMethodColor(item().method)}>
                        {item().method}
                      </Label>
                    )}
                  </If>
                  <Label wrap style={{ flex: 1, minWidth: 0 }}>
                    {item().name}
                  </Label>
                </View>
                <Label
                  color={
                    p.current && item().row.action === "block"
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
        <If when={model().rows.length > 40}>
          {() => (
            <View style={{ ...row, gap: 6 }}>
              <Button
                label={caption("上一页")}
                disabled={!page()}
                onPress={() => page.set(page() - 1)}
              />
              <Label>
                {page() + 1 + " / " + Math.ceil(model().rows.length / 40)}
              </Label>
              <Button
                label={caption("下一页")}
                disabled={(page() + 1) * 40 >= model().rows.length}
                onPress={() => page.set(page() + 1)}
              />
            </View>
          )}
        </If>
        <View style={{ flexGrow: 1 }} />
        <Label wrap style={{ paddingVertical: 8 }}>
          {note()}
        </Label>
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
