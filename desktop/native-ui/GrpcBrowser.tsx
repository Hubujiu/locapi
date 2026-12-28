import { Scroll, View, computed, signal } from "nsh";
import { Button, DropdownItem, DropdownMenu, Field, Label, caption, colors, points, row } from "./controls";
import type { RecordData } from "./workspace";
import { CodePreview } from "./CodeEditor";
import { SidePanel } from "./SidePanel";
import { ProjectDialog } from "./ProjectDialog";
import type { Wire } from "./Protocols";

function methodKind(method: RecordData) {
  if (method.requestStream === undefined) return "";
  return caption(method.requestStream
    ? method.responseStream ? "双向流" : "客户端流"
    : method.responseStream ? "服务端流" : "单次调用");
}

export function GrpcBrowser(p: {
  tab: Wire;
  compact: boolean;
  select: (service: string, method: string) => void;
  importProto: () => void;
  reflect: () => void;
  removeProto: () => void;
}) {
  const tab = p.tab;
  const query = signal("");
  const open = signal(false);
  const dialog = signal("");
  const collapsed = signal(false);
  const hasSource = () => !!(tab.def().proto || tab.def().schema);
  const sourceName = () => tab.def().protoName || (tab.def().schema ? tab.def().target : "") || caption("Proto 定义");
  const busy = () => tab.pending() || !!tab.session();
  const actions = () => {
    const add = { label: "导入 Proto 文件", run: p.importProto };
    const reflection = { label: "服务反射", run: p.reflect };
    const remove = { label: "删除", run: () => dialog.set("remove") };
    if (!hasSource()) return [add, reflection];
    if (tab.def().schema) return [{ label: "检查服务更新", run: p.reflect }, add, remove];
    return [
      { label: "查看 Proto", run: () => dialog.set("view") },
      { label: "重新导入", run: p.importProto },
      reflection, remove,
    ];
  };
  const folded = signal(new Set<string>());
  const services = () => {
    const current = tab.def();
    const list = tab.services();
    if (list.length) return list;
    return current.service ? [{
      name: current.service,
      methods: current.method ? [{ name: current.method }] : [],
    }] : [];
  };
  const results = computed(() => {
    const keyword = query().trim().toLowerCase();
    return services().flatMap((service) => {
      const methods = (service.methods as RecordData[]).filter((method) =>
        [tab.def().protoName, tab.def().target, service.name, method.name].join(" ").toLowerCase().includes(keyword),
      );
      return methods.length || !keyword || service.name.toLowerCase().includes(keyword) ? [{ name: service.name as string, methods }] : [];
    });
  });
  const sourceOpen = () => !hasSource() || !collapsed() || !!query().trim();
  function toggle(name: string) {
    const next = new Set(folded());
    if (next.has(name)) next.delete(name);
    else next.add(name);
    folded.set(next);
  }
  return (
    <View style={p.compact ? { gap: 5 } : {
      gap: 9, width: points(192), minHeight: 0,
      borderRightWidth: 1, borderColor: colors().line, paddingRight: 10,
    }}>
      <If when={p.compact}>
        {() => <Button id="grpc-browse" label={caption("服务器/方法")}
          icon={open() ? "chevron-down" : "chevron-right"} expanded={open()}
          onPress={() => open.set(!open())} style={{ alignSelf: "flex-start" }} />}
      </If>
      <If when={!p.compact || open()}>
        {() => (
          <>
            <Field id="grpc-tree-search" label={caption("服务器/方法")}
              placeholder={caption("服务器/方法")} value={query()} change={query.set} />
            <View style={{ ...row, gap: 3 }}>
              <If when={hasSource()}>
                {() => <Button label={sourceName()} title={sourceName()}
                  expanded={sourceOpen()} disabled={!!query().trim()}
                  icon={sourceOpen() ? "chevron-down" : "chevron-right"}
                  style={{ flex: 1, minWidth: 0, justifyContent: "flex-start" }}
                  onPress={() => collapsed.set(!collapsed())} />}
              </If>
              <DropdownMenu align="end" popupStyle={{ width: 156 }}
                trigger={<Button id="grpc-source-actions" hasPopup disabled={busy()}
                  icon={hasSource() ? "more" : "folder-add"}
                  label={hasSource() ? undefined : caption("新建")}
                  title={caption(hasSource() ? "更多操作" : "新建")} />}>
                <Each of={actions()} key={(action) => action.label}>
                  {(action) => (
                    <DropdownItem accessibilityLabel={caption(action().label)} disabled={busy()}
                      style={{ ...row, height: 32, paddingHorizontal: 10 }}
                      onSelect={() => action().run()}>
                      <Label>{caption(action().label)}</Label>
                    </DropdownItem>
                  )}
                </Each>
              </DropdownMenu>
            </View>
            <If when={dialog() === "view"}>
              {() => (
                <SidePanel id="grpc-source-preview" title={sourceName()} modal width={640}
                  closePlacement="leading" close={() => dialog.set("")}>
                  <CodePreview label={caption("Proto 定义")} value={tab.def().proto || ""} language="proto"
                    style={{ flex: 1, minHeight: 0 }} />
                </SidePanel>
              )}
            </If>
            <If when={dialog() === "remove"}>
              {() => (
                <ProjectDialog title={caption("删除 Proto 定义")} danger submitLabel={caption("删除")}
                  canSave={!busy() && hasSource()} close={() => dialog.set("")}
                  save={async () => {
                    if (busy() || !hasSource()) return false;
                    p.removeProto();
                    collapsed.set(false);
                    query.set("");
                    folded.set(new Set());
                  }}>
                  <Label wrap>{caption("从当前草稿移除定义、依赖和方法选择，保留本地文件。")}</Label>
                </ProjectDialog>
              )}
            </If>
            <Scroll style={p.compact ? { height: 128 } : { flex: 1, minHeight: 0 }}>
              <View style={{ gap: 4 }}>
                <If when={sourceOpen() && !!tab.def().target && tab.def().target !== sourceName()}>
                  {() => <Label bold size={12}>{tab.def().target}</Label>}
                </If>
                <Each of={sourceOpen() ? results() : []} key={(item) => item.name}>
                  {(service) => {
                    const expanded = () => !!query().trim() || !folded().has(service().name);
                    return (
                      <View style={{ gap: 2 }}>
                        <Button label={service().name} title={service().name} expanded={expanded()}
                          icon={expanded() ? "chevron-down" : "chevron-right"}
                          style={{ justifyContent: "flex-start" }}
                          onPress={() => toggle(service().name)} />
                        <If when={expanded()}>
                          {() => (
                            <Each of={service().methods} key={(method) => method.name}>
                              {(method) => (
                                <Button
                                  id={"grpc-method-" + service().name + "-" + method().name}
                                  label={[method().name, methodKind(method())].filter(Boolean).join(" · ")}
                                  title={[service().name + "/" + method().name, methodKind(method())].filter(Boolean).join(" · ")}
                                  selected={tab.def().service === service().name && tab.def().method === method().name}
                                  disabled={busy()}
                                  style={{ justifyContent: "flex-start", paddingLeft: 24 }}
                                  onPress={() => {
                                    p.select(service().name, method().name);
                                    open.set(false);
                                  }}
                                />
                              )}
                            </Each>
                          )}
                        </If>
                      </View>
                    );
                  }}
                </Each>
                <If when={sourceOpen() && !results().length}>
                  {() => <Label wrap color={colors().muted}>{caption(query().trim() ? "暂无匹配项" : "导入或解析 Proto 后选择方法")}</Label>}
                </If>
                <Button id="grpc-tree-import" label={caption(tab.def().proto ? "重新导入" : "导入 Proto 文件")} icon="folder"
                  disabled={busy()} onPress={p.importProto}
                  style={{ justifyContent: "flex-start" }} />
              </View>
            </Scroll>
          </>
        )}
      </If>
    </View>
  );
}
