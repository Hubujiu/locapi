import { Scroll, View, signal } from "nsh";
import { Button, Field, Label, caption, colors, points } from "./controls";
import type { RecordData } from "./workspace";
import type { Wire } from "./Protocols";

export function GrpcBrowser(p: {
  tab: Wire;
  compact: boolean;
  select: (service: string, method: string) => void;
  importProto: () => void;
}) {
  const tab = p.tab;
  const query = signal("");
  const open = signal(false);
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
  const results = () => {
    const keyword = query().trim().toLowerCase();
    return services().flatMap((service) => {
      const methods = (service.methods as RecordData[]).filter((method) =>
        [tab.def().target, service.name, method.name].join(" ").toLowerCase().includes(keyword),
      );
      return methods.length || !keyword ? [{ name: service.name as string, methods }] : [];
    });
  };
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
            <Scroll style={p.compact ? { height: 128 } : { flex: 1, minHeight: 0 }}>
              <View style={{ gap: 4 }}>
                <If when={!!tab.def().target}>
                  {() => <Label bold size={12}>{tab.def().target}</Label>}
                </If>
                <Each of={results()} key={(item) => item.name}>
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
                                  label={method().name} title={service().name + "/" + method().name}
                                  selected={tab.def().service === service().name && tab.def().method === method().name}
                                  disabled={tab.pending() || !!tab.session()}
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
                <If when={!results().length}>
                  {() => <Label wrap color={colors().muted}>{caption(query().trim() ? "暂无匹配项" : "导入或解析 Proto 后选择方法")}</Label>}
                </If>
                <Button id="grpc-tree-import" label={caption("导入 Proto 文件")} icon="folder"
                  disabled={tab.pending() || !!tab.session()} onPress={p.importProto}
                  style={{ justifyContent: "flex-start" }} />
              </View>
            </Scroll>
          </>
        )}
      </If>
    </View>
  );
}
