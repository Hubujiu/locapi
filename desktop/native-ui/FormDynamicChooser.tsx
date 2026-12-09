import { Scroll, View, computed, signal, type JSX } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { builtinVariableNames } from "../../src/shared/builtin-variable-catalog.js";
import { rawHelperMockGroups } from "../../src/shared/raw-helper-model.js";
import { Button, Field, Label, colors, row } from "./controls";
import type { RecordData, Workspace } from "./workspace";

const groups = rawHelperMockGroups as [
  string,
  [string, string, string, string][],
][];
const groupLabels: Record<string, string> = {
  数值与布尔: "基本变量",
  日期: "日期变量",
  标识: "主键变量",
  网络与邮箱: "WEB 变量",
  姓名和文本: "人名与文本",
};
type Rule = [string, string, string, string];
const fakerGroups = new Map<string, Rule[]>();
for (const expression of builtinVariableNames) {
  if (!expression.startsWith("$fakerjs.")) continue;
  const [, category, method] = expression.split(".");
  const list = fakerGroups.get(category) || [];
  list.push([expression, method, expression, "string"]);
  fakerGroups.set(category, list);
}
const libraries = [
  {
    name: "Mock.js",
    groups: groups.map(
      ([name, rules]) => [groupLabels[name] || name, rules] as const,
    ),
  },
  {
    name: "Faker",
    groups: [...fakerGroups].sort(([a], [b]) => a.localeCompare(b)),
  },
];
const builtinDescriptions: Record<string, string> = {
  $guid: "随机 UUID",
  $randomUUID: "随机 UUID",
  $timestamp: "当前 Unix 时间戳（秒）",
  $microTimestamp: "当前 Unix 时间戳（毫秒）",
  $isoTimestamp: "当前 UTC 时间（ISO 8601）",
  $randomEmail: "随机生成的电子邮箱地址",
  $randomIP: "随机生成的 IPv4 地址",
};
type Variable = { name: string; scope: string; badge: string; value: string };

function readable(value: unknown) {
  const text =
    typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? "");
  return text.length > 4096 ? text.slice(0, 4096) + "…" : text;
}

function availableVariables(w: Workspace) {
  const project = w.project()!;
  const collectionId = w.current()?.postmanCollectionId;
  const environment = project.environments?.find(
    (item: RecordData) => item.id === w.environment(),
  );
  const collection =
    collectionId === undefined
      ? undefined
      : project.postmanCollections?.items?.find(
          (item: RecordData) => item.id === collectionId,
        );
  const variables = new Map<string, Variable>(
    builtinVariableNames.map((name) => [
      name,
      {
        name,
        scope: "内置变量",
        badge: "G",
        value: builtinDescriptions[name] || "发送请求时生成",
      },
    ]),
  );
  for (const [source, scope, badge] of [
    [project.globalVariables, "全局变量", "G"],
    [collection?.variables, "集合变量", "C"],
    [environment?.variables, "环境变量", "E"],
  ] as const) {
    for (const [name, value] of Object.entries(source || {})) {
      variables.delete(name);
      variables.set(name, { name, scope, badge, value: readable(value) });
    }
  }
  return [...variables.values()].sort(
    (a, b) => Number(a.scope === "内置变量") - Number(b.scope === "内置变量"),
  );
}

export function formMockType(value: string) {
  const rule = /^\s*@([a-z]+)\b/i.exec(value)?.[1]?.toLowerCase();
  if (rule === "integer" || rule === "natural") return "integer";
  if (rule === "float") return "number";
  if (rule === "boolean") return "boolean";
  return "string";
}

export function FormDynamicChooser(p: {
  w: Workspace;
  kind: "variable" | "mock";
  value: string;
  change: (value: string, type?: string) => void;
  children?: JSX.Element;
}) {
  const variable = p.kind === "variable";
  const expanded = signal(false),
    highlighted = signal("");
  const openGroups = signal<string[]>([]),
    roots = signal(["Mock.js"]);
  const variables = computed(() => (variable ? availableVariables(p.w) : []));
  const entries = computed(() =>
    variables().filter((item) =>
      item.name.toLowerCase().includes(p.value.trim().toLowerCase()),
    ),
  );
  const details = computed(
    () =>
      entries().find((entry) => entry.name === highlighted()) || entries()[0],
  );
  const filteredLibraries = computed(() => {
    const term = p.value.trim().toLowerCase();
    return libraries.map((library) => ({
      name: library.name,
      groups: library.groups
        .map(([name, rules]) => ({
          id: library.name + "/" + name,
          name,
          rules: rules.filter(
            ([, label, expression]) =>
              !term ||
              (library.name + " " + name + " " + label + " " + expression)
                .toLowerCase()
                .includes(term),
          ),
        }))
        .filter((group) => group.rules.length),
    }));
  });
  function input(value: string) {
    highlighted.set("");
    expanded.set(true);
    p.change(value, variable ? undefined : formMockType(value));
    if (!variable && value.trim()) {
      roots.set(
        filteredLibraries()
          .filter((library) => library.groups.length)
          .map((library) => library.name),
      );
      openGroups.set(
        filteredLibraries().flatMap((library) =>
          library.groups.map((group) => group.id),
        ),
      );
    } else if (!variable) {
      roots.set(["Mock.js"]);
      openGroups.set([]);
    }
  }
  function toggle(values: string[], item: string) {
    return values.includes(item)
      ? values.filter((value) => value !== item)
      : [...values, item];
  }
  const selectorHeight = 33;
  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        position: "relative",
        paddingHorizontal: 8,
        gap: 5,
      }}
    >
      <Label size={12} color={colors().muted}>
        {variable ? "变量名" : "Mock 规则"}
      </Label>
      <View
        style={{
          ...row,
          height: selectorHeight,
          borderWidth: 1,
          borderRadius: cornerRadius,
          borderColor: expanded() ? colors().blue : colors().edge,
        }}
      >
        <Field
          id={variable ? "form-variable-input" : "form-mock-input"}
          label={variable ? "变量名" : "Mock 规则"}
          placeholder={variable ? "请输入或选择变量名" : "请输入或选择"}
          value={p.value}
          change={input}
          press={variable ? () => expanded.set(true) : undefined}
          focus={variable ? undefined : () => expanded.set(true)}
          cancel={() => expanded.set(false)}
          submit={() => {
            if (!variable) {
              expanded.set(false);
            } else if (!expanded()) {
              expanded.set(true);
            } else if (details()) {
              p.change(details()!.name);
              expanded.set(false);
            }
          }}
          style={{
            flex: 1,
            height: 30,
            borderWidth: 0,
            backgroundColor: "transparent",
            fontSize: 12,
          }}
        />
        <Button
          title={variable ? "选择变量" : "选择 Mock 规则"}
          icon={expanded() ? "search" : "chevron-down"}
          size={12}
          expanded={expanded()}
          style={{ width: 29, height: 29, paddingHorizontal: 0 }}
          onPress={() => expanded.set(!expanded())}
        />
      </View>
      <If when={variable} else={p.children}>
        {() => (
          <View
            onPress={expanded() ? () => expanded.set(false) : undefined}
            style={{ flex: 1, minHeight: 0 }}
          />
        )}
      </If>
      <If when={expanded()}>
        {() => (
          <View
            testID={variable ? "form-variable-dropdown" : "form-mock-dropdown"}
            style={{
              position: "absolute",
              top: 58,
              left: 8,
              right: 8,
              zIndex: 3,
              backgroundColor: colors().surface,
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius,
              boxShadow: "0 8px 22px #00000019",
              padding: 7,
            }}
          >
            <If
              when={variable}
              else={
                <Scroll style={{ maxHeight: 249 }}>
                  <Each
                    of={filteredLibraries()}
                    key={(library) => library.name}
                  >
                    {(library) => (
                      <>
                        <Button
                          label={library().name}
                          icon={
                            roots().includes(library().name)
                              ? "chevron-down"
                              : "chevron-right"
                          }
                          expanded={roots().includes(library().name)}
                          style={{ justifyContent: "flex-start", height: 28 }}
                          onPress={() =>
                            roots.set(toggle(roots(), library().name))
                          }
                        />
                        <If when={roots().includes(library().name)}>
                          {() => (
                            <View style={{ paddingLeft: 10 }}>
                              <Each
                                of={library().groups}
                                key={(group) => group.id}
                              >
                                {(group) => (
                                  <>
                                    <Button
                                      label={group().name}
                                      icon={
                                        openGroups().includes(group().id)
                                          ? "chevron-down"
                                          : "chevron-right"
                                      }
                                      expanded={openGroups().includes(
                                        group().id,
                                      )}
                                      style={{
                                        justifyContent: "flex-start",
                                        height: 28,
                                      }}
                                      onPress={() =>
                                        openGroups.set(
                                          toggle(openGroups(), group().id),
                                        )
                                      }
                                    />
                                    <If
                                      when={openGroups().includes(group().id)}
                                    >
                                      {() => (
                                        <Each
                                          of={group().rules}
                                          key={([id]) => id}
                                        >
                                          {(rule) => (
                                            <Button
                                              label={
                                                rule()[1] + "  " + rule()[2]
                                              }
                                              title={
                                                rule()[2].startsWith(
                                                  "$fakerjs.",
                                                )
                                                  ? rule()[2]
                                                  : undefined
                                              }
                                              selected={p.value === rule()[2]}
                                              style={{
                                                height: 28,
                                                justifyContent: "flex-start",
                                                paddingLeft: 16,
                                              }}
                                              onPress={() => {
                                                p.change(rule()[2], rule()[3]);
                                                expanded.set(false);
                                              }}
                                            />
                                          )}
                                        </Each>
                                      )}
                                    </If>
                                  </>
                                )}
                              </Each>
                              <If when={!library().groups.length}>
                                {() => (
                                  <Label
                                    size={12}
                                    color={colors().muted}
                                    style={{ padding: 7 }}
                                  >
                                    没有匹配的规则
                                  </Label>
                                )}
                              </If>
                            </View>
                          )}
                        </If>
                      </>
                    )}
                  </Each>
                </Scroll>
              }
            >
              {() => (
                <If
                  when={details()}
                  else={
                    <Label
                      size={12}
                      color={colors().muted}
                      style={{ padding: 7 }}
                    >
                      没有匹配的变量
                    </Label>
                  }
                >
                  {() => (
                    <View style={{ flexDirection: "row", minHeight: 198 }}>
                      <Scroll
                        style={{
                          width: "48%",
                          maxHeight: 205,
                          paddingRight: 5,
                        }}
                      >
                        <Each of={entries()} key={(entry) => entry.name}>
                          {(entry) => (
                            <View
                              onMouseEnter={() => highlighted.set(entry().name)}
                            >
                              <Button
                                title={entry().name}
                                selected={details()?.name === entry().name}
                                style={{
                                  ...row,
                                  justifyContent: "flex-start",
                                  height: 32,
                                  gap: 8,
                                  paddingHorizontal: 6,
                                }}
                                onFocusChange={(focused) => {
                                  if (focused) highlighted.set(entry().name);
                                }}
                                onPress={() => {
                                  p.change(entry().name);
                                  expanded.set(false);
                                }}
                              >
                                <Label
                                  size={11}
                                  color="#ffffff"
                                  style={{
                                    backgroundColor: colors().blue,
                                    borderRadius: 4,
                                    paddingHorizontal: 4,
                                    paddingVertical: 2,
                                  }}
                                >
                                  {entry().badge}
                                </Label>
                                <Label
                                  size={12}
                                  style={{ flex: 1, minWidth: 0 }}
                                >
                                  {entry().name}
                                </Label>
                              </Button>
                            </View>
                          )}
                        </Each>
                      </Scroll>
                      <Scroll
                        testID="form-variable-details"
                        style={{
                          flex: 1,
                          minWidth: 0,
                          maxHeight: 205,
                          borderLeftWidth: 1,
                          borderColor: colors().line,
                          paddingHorizontal: 8,
                        }}
                      >
                        <View style={{ gap: 5 }}>
                          <Label size={11} color={colors().muted}>
                            变量名
                          </Label>
                          <Label size={12} wrap>
                            {details()?.name}
                          </Label>
                          <Label size={11} color={colors().muted}>
                            变量值
                          </Label>
                          <Label size={12} wrap>
                            {details()?.value || "（空值）"}
                          </Label>
                          <Label size={11} color={colors().muted}>
                            所属
                          </Label>
                          <Label size={12}>{details()?.scope}</Label>
                        </View>
                      </Scroll>
                    </View>
                  )}
                </If>
              )}
            </If>
          </View>
        )}
      </If>
    </View>
  );
}
