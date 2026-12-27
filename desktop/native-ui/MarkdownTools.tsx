import { Scroll, View, computed, signal, windowSize } from "nsh";
import { Button, DropdownItem, DropdownMenu, Field, Glyph, Label, StatusDot, caption, colors, row } from "./controls";
import { markdownHighlights, markdownNotices } from "../../src/shared/design-markdown.js";
import type { Workspace } from "./workspace";
import type { MarkdownLayoutMode } from "./MarkdownEditor";

const headingNames = ["一级标题", "二级标题", "三级标题", "四级标题", "五级标题", "六级标题"];
const layouts = [
  { value: "source", label: "仅编辑", icon: "doc-edit-only" },
  { value: "both", label: "双栏", icon: "doc-split" },
  { value: "preview", label: "仅预览", icon: "preview" },
] as const;
const insertion = [
  ["details", "折叠块"],
  ["divider", "分割线"], ["table", "表格"],
];
const diagrams = [
  ["flow", "流程图"], ["sequence", "时序图"], ["class", "类图"],
  ["state", "状态图"], ["entity", "关系图"], ["journey", "旅程图"],
  ["gantt", "甘特图"], ["pie", "饼状图"],
];
const itemStyle = { ...row, gap: 10, minHeight: 31, paddingHorizontal: 9 };
const iconStyle = { width: 30, height: 30, paddingHorizontal: 0 };
const popupHeight = () => Math.max(100, Math.min(320, windowSize().height - 128));

export function HeadingMenu(p: {
  id?: string;
  disabled?: boolean;
  action: (action: string) => void;
}) {
  return (
    <DropdownMenu align="start" popupStyle={{ width: 146 }}
      trigger={<Button id={p.id} icon="markdown/heading" title={caption("标题")}
        disabled={p.disabled} size={15} style={iconStyle} />}>
      <Each of={headingNames}>
        {(name, i) => (
          <DropdownItem accessibilityLabel={caption(name())} style={itemStyle}
            onSelect={() => p.action("heading" + (i() + 1))}>
            <Label color={colors().muted}>{"H" + (i() + 1)}</Label>
            <Label>{caption(name())}</Label>
          </DropdownItem>
        )}
      </Each>
    </DropdownMenu>
  );
}

export function MoreMarkdownTools(p: {
  id?: string;
  tools: string[][];
  disabled?: boolean;
  action: (action: string) => void;
  bind?: (ref: any) => void;
}) {
  return (
    <DropdownMenu align="start" popupStyle={{ width: 172 }}
      trigger={<Button id={p.id} title={caption("更多格式")} icon="more" disabled={p.disabled}
        bind={p.bind} style={iconStyle} />}>
      <Scroll style={{ maxHeight: popupHeight() }}>
        <Each of={p.tools} key={(t) => t[0]}>
          {(item) => (
            <DropdownItem accessibilityLabel={caption(item()[2])} style={itemStyle}
              onSelect={() => p.action(item()[0])}>
              <Label>{caption(item()[2])}</Label>
            </DropdownItem>
          )}
        </Each>
      </Scroll>
    </DropdownMenu>
  );
}

export function MarkdownInsertTools(p: {
  prefix: string;
  w?: Workspace;
  disabled?: boolean;
  action: (action: string) => void;
  insertReference: (kind: string, id: string, title: string) => void;
}) {
  const filter = signal("");
  const insertGroup = signal("");
  const groupOptions = () => insertGroup() === "highlight" ? markdownHighlights : markdownNotices;
  const referenceOpen = signal(false);
  const batchSize = 60;
  const limit = signal(batchSize);
  const choices = computed(() => {
    if (!referenceOpen() || !p.w) return [];
    const search = filter().trim().toLowerCase();
    return [
      ...p.w.requests().filter((r) => !r.deletedAt).map((r) => ({
        kind: "api", id: r.id, name: r.name || r.url, detail: r.method || "HTTP",
        path: [r.folder, r.url].filter(Boolean).join(" "),
      })),
      ...(p.w.project()?.documents || []).filter((d: any) => !d.deletedAt).map((d: any) => ({
        kind: "doc", id: d.id, name: d.title || caption("未命名文档"),
        detail: "MD", path: d.folder || "",
      })),
    ].filter((entry) => (entry.name + " " + entry.path).toLowerCase().includes(search));
  });
  const visibleChoices = computed(() => choices().slice(0, limit()));
  function search(value: string) {
    filter.set(value);
    limit.set(batchSize);
  }
  const actions = (tools: string[][]) => (
    <Each of={tools}>
      {(item) => (
        <DropdownItem accessibilityLabel={caption(item()[1])} style={itemStyle}
          onSelect={() => p.action(item()[0])}>
          <Label>{caption(item()[1])}</Label>
        </DropdownItem>
      )}
    </Each>
  );
  return (
    <>
      <DropdownMenu align="start" popupStyle={{ width: 192 }}
        onOpenChange={(event) => { if (event.open) insertGroup.set(""); }}
        trigger={<Button id={p.prefix + "insert"} label={caption("插入")} icon="add"
          color={colors().blue} disabled={p.disabled} style={{ height: 30, paddingHorizontal: 6 }} />}>
        <Scroll style={{ maxHeight: popupHeight() }}>
          <If when={!!insertGroup()} else={
            <View>
              <Each of={[["highlight", "高亮块"], ["notice", "告示"]]}>
                {(item) => (
                  <DropdownItem testID={p.prefix + "insert-" + item()[0]}
                    accessibilityLabel={caption(item()[1])} style={itemStyle} closeOnSelect={false}
                    onSelect={() => insertGroup.set(item()[0])}>
                    <Label style={{ flex: 1 }}>{caption(item()[1])}</Label>
                    <Glyph name="chevron-right" color={colors().muted} size={13} />
                  </DropdownItem>
                )}
              </Each>
              {actions(insertion)}
              <Label color={colors().muted} size={12} style={{ padding: 9 }}>{caption("图表")}</Label>
              {actions(diagrams)}
            </View>
          }>
            {() => (
              <View>
                <DropdownItem testID={p.prefix + "insert-back"} style={itemStyle}
                  closeOnSelect={false} onSelect={() => insertGroup.set("")}>
                  <Glyph name="chevron-left" color={colors().muted} size={13} />
                  <Label>{caption(insertGroup() === "highlight" ? "高亮块" : "告示")}</Label>
                </DropdownItem>
                <Each of={groupOptions()} key={(entry) => entry[0]}>
                  {(entry) => (
                    <DropdownItem testID={p.prefix + "insert-" + entry()[0]} style={itemStyle}
                      accessibilityLabel={caption(entry()[1])}
                      onSelect={() => p.action(insertGroup() + ":" + entry()[0])}>
                      <StatusDot color={entry()[2]} size={10} />
                      <Label>{caption(entry()[1])}</Label>
                      <If when={insertGroup() === "notice"}>
                        {() => <Label size={12} color={colors().muted}>{entry()[0]}</Label>}
                      </If>
                    </DropdownItem>
                  )}
                </Each>
              </View>
            )}
          </If>
        </Scroll>
      </DropdownMenu>
      <If when={!!p.w}>
        {() => (
          <DropdownMenu align="start" open={referenceOpen()}
            onOpenChange={(event) => { referenceOpen.set(event.open); if (!event.open) search(""); }}
            popupStyle={{ width: Math.min(332, windowSize().width - 32) }}
            trigger={<Button id={p.prefix + "reference"} title={caption("插入项目内接口/文档")}
              icon="request-desc" color={colors().blue} disabled={p.disabled} style={iconStyle} />}>
            <View style={{ gap: 4, padding: 5 }}>
              <Field label={caption("搜索接口或文档")} placeholder={caption("搜索接口或文档")}
                value={filter()} change={search} />
              <Scroll style={{ maxHeight: popupHeight() }}>
                <If when={!choices().length}>
                  {() => <Label color={colors().muted} style={{ padding: 12 }}>{caption("无匹配结果")}</Label>}
                </If>
                <Each of={visibleChoices()} key={(item) => item.kind + ":" + item.id}>
                  {(item) => (
                    <DropdownItem accessibilityLabel={item().detail + " " + item().name}
                      style={itemStyle} onSelect={() => p.insertReference(item().kind, item().id, item().name)}>
                      <Label color={colors().blue} size={12}>{item().detail}</Label>
                      <Label style={{ flexShrink: 1 }}>{item().name}</Label>
                    </DropdownItem>
                  )}
                </Each>
                <If when={choices().length > limit()}>
                  {() => (
                    <Button label={caption("加载更多")} color={colors().blue}
                      onPress={() => limit.set(limit() + batchSize)} />
                  )}
                </If>
              </Scroll>
            </View>
          </DropdownMenu>
        )}
      </If>
    </>
  );
}

function outline(markdown: string) {
  const entries = [];
  let fence = "";
  for (const match of markdown.matchAll(/^ {0,3}(\x60{3,}|~{3,}|#{1,6}(?=\s))[^\r\n]*/gm)) {
    const marker = match[1];
    if (marker[0] !== "#") {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = "";
    } else if (!fence) {
      const name = match[0].trim().slice(marker.length).trim();
      if (name) entries.push({ name, level: marker.length, start: match.index });
    }
  }
  return entries;
}
const help = [
  ["标题", "## "], ["加粗", "** … **"], ["斜体", "* … *"], ["引用", "> "],
  ["链接", "[…](https://…)"], ["行内代码", "\x60…\x60"], ["代码块", "\x60\x60\x60 … \x60\x60\x60"],
  ["无序列表", "- "], ["有序列表", "1. "], ["删除线", "~~ … ~~"], ["任务列表", "- [ ] "],
];

export function MarkdownViewTools(p: {
  id: string;
  text: string;
  go: (offset: number) => void;
  mode?: MarkdownLayoutMode;
  setMode?: (mode: MarkdownLayoutMode) => void;
  zoomed?: boolean;
  zoom?: () => void;
  bindZoom?: (ref: any) => void;
}) {
  const open = signal(false);
  const entries = computed(() => open() ? outline(p.text) : []);
  return (
    <View style={{ ...row, justifyContent: "flex-end", flexShrink: 0 }}>
      <DropdownMenu align="end" open={open()} onOpenChange={(event) => open.set(event.open)}
        popupStyle={{ width: Math.min(296, windowSize().width - 32) }}
        trigger={<Button id={p.id + "outline"} title={caption("目录")} icon="request-desc" style={iconStyle} />}>
        <Scroll style={{ maxHeight: popupHeight() }}>
          <If when={!entries().length}>
            {() => <Label color={colors().muted} style={{ padding: 12 }}>{caption("暂无标题")}</Label>}
          </If>
          <Each of={entries()}>
            {(entry) => (
              <DropdownItem accessibilityLabel={entry().name}
                style={{ ...itemStyle, paddingLeft: 8 + 10 * (entry().level - 1) }}
                onSelect={() => p.go(entry().start)}>
                <Label style={{ flexShrink: 1 }}>{entry().name}</Label>
              </DropdownItem>
            )}
          </Each>
        </Scroll>
      </DropdownMenu>
      <DropdownMenu align="end" popupStyle={{ width: Math.min(252, windowSize().width - 32) }}
        trigger={<Button id={p.id + "help"} title={caption("Markdown 语法")} icon="info" style={iconStyle} />}>
        <Scroll style={{ maxHeight: popupHeight() }}>
          <Label bold style={{ padding: 9 }}>{caption("Markdown 语法")}</Label>
          <Each of={help}>
            {(line) => (
              <View style={{ ...itemStyle, justifyContent: "space-between" }}>
                <Label>{caption(line()[0])}</Label>
                <Label color={colors().muted}>{line()[1]}</Label>
              </View>
            )}
          </Each>
        </Scroll>
      </DropdownMenu>
      <If when={!!p.setMode}>
        {() => (
          <Each of={layouts} key={(item) => item.value}>
            {(item) => (
              <Button id={p.id + item().value} title={caption(item().label)}
                icon={item().icon} iconVariant="outline" size={16} style={iconStyle}
                selected={p.mode === item().value} pressed={p.mode === item().value}
                onPress={() => p.setMode?.(item().value)} />
            )}
          </Each>
        )}
      </If>
      <If when={!!p.zoom}>
        {() => (
          <Button id={p.id + "zoom"} title={caption(p.zoomed ? "退出全屏" : "全屏编辑")}
            icon="editor-expand" iconVariant="outline" size={16} selected={p.zoomed}
            pressed={p.zoomed} bind={p.bindZoom} style={iconStyle} onPress={() => p.zoom?.()} />
        )}
      </If>
    </View>
  );
}
