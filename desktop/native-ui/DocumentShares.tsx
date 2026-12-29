import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, Scroll, cleanup, signal, windowSize } from "nsh";
import { reduceAppMotion } from "./Motion";
import { confirmDialog } from "./ConfirmDialog";
import {
  documentShareTypes,
  sharePeriodLabel,
  readDocumentShares,
  documentShareConfigured,
} from "../../src/shared/document-share-model.js";
import { Check, Button, Glyph, Label, colors, row } from "./controls";
import { UnderlineTabs } from "./UnderlineTabs";
import { EmptyState, SearchField } from "./primitives";
import { exportDocs, visitShare } from "./share-data";
import type { RecordData, Workspace } from "./workspace";

export function DocumentShares(p: { w: Workspace }) {
  const w = p.w,
    owner = w.project()!.id,
    query = signal(""),
    kind = signal("all"),
    selected = signal<string[]>([]),
    pending = signal(false);
  let mounted = true;
  const tabRefs = new Map<string, any>();
  let addButton: any;
  const focusSoon = (button: any) =>
    setTimeout(() => {
      if (mounted) button?.focus();
    }, 0);
  cleanup(() => {
    mounted = false;
    tabRefs.clear();
  });
  const rows = (): RecordData[] =>
    readDocumentShares(w.project() || {}).filter(
      (r) =>
        (kind() === "all" || r.kind === kind()) &&
        r.name.toLowerCase().includes(query().trim().toLowerCase()),
    );
  const checked = (id: string) => selected().includes(id);
  const toggle = (ids: string[]) => {
    const set = new Set(selected()),
      all = ids.every((id) => set.has(id));
    for (const id of ids)
      if (all) set.delete(id);
      else set.add(id);
    selected.set([...set]);
  };
  const add = () =>
    w.shareEditor.set({ project: owner, restore: () => focusSoon(addButton) });
  async function remove(items: RecordData[]) {
    if (!items.length || pending()) return;
    const previous = new Map(items.map((r) => [r.id, JSON.stringify(r)]));
    const result = await confirmDialog.show({
      title: "删除文档分享",
      description:
        "删除选中的 " + items.length + " 条分享？原链接将停止提供文档。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "remove", label: "删除", role: "destructive" },
      ],
    });
    if (result.action !== "remove" || !mounted || w.project()?.id !== owner)
      return;
    pending.set(true);
    try {
      await w.commitProjectField("documentShares", "settings", (raw) => {
        const current: RecordData[] = raw || [];
        if (
          items.some(
            (r) =>
              JSON.stringify(current.find((v) => v.id === r.id)) !==
              previous.get(r.id),
          )
        )
          throw Error("分享已变化，请重新选择");
        return current.filter((r) => !previous.has(r.id));
      });
      selected.set(selected().filter((id) => !previous.has(id)));
    } finally {
      pending.set(false);
    }
  }
  const typeName = (k: string) =>
    documentShareTypes.find(([id]) => id === k)?.[1] || k;
  const small = () => windowSize().width <= 670;
  function batch() {
    return (
      <View
        style={{
          ...row,
          gap: 8,
          minHeight: 44,
          paddingHorizontal: 12,
          borderBottomWidth: 1,
          borderColor: colors().line,
        }}
      >
        <Check
          layout="cell"
          label="全选当前分享"
          checked={rows().length > 0 && rows().every((r) => checked(r.id))}
          indeterminate={
            rows().some((r) => checked(r.id)) &&
            !rows().every((r) => checked(r.id))
          }
          onChange={() => toggle(rows().map((r) => r.id))}
        />
        <Label>{"已选择 " + selected().length + " 项"}</Label>
        <Button
          label="批量删除"
          color={colors().red}
          disabled={pending()}
          onPress={() =>
            w.act(() => remove(rows().filter((r) => checked(r.id))))
          }
        />
        <Button
          label="取消"
          onPress={() => {
            selected.set([]);
            focusSoon(tabRefs.get(kind()) ?? addButton);
          }}
        />
      </View>
    );
  }
  function listItem(item: () => RecordData) {
    const hovering = signal(false);
    const selected = () => checked(item().id);
    const actions = () => hovering() || selected() || small();
    const password = () => item().access === "password";
    const hue = () => (password() ? colors().amber : colors().green);
    const icon = () =>
      (
        ({
          custom: "share",
          document: "protocol-markdown",
          folder: "folder",
          websocket: "protocol-ws",
        }) as Record<string, string>
      )[item().kind] || "protocol-" + item().kind;
    let nameButton: any, editButton: any;
    const edit = (trigger: { focus: () => void } | undefined) =>
      w.shareEditor.set({
        project: owner,
        id: item().id,
        restore: () => focusSoon(trigger),
      });
    const actionStyle = () => ({
      width: 28,
      height: 28,
      paddingHorizontal: 0,
      opacity: actions() ? 1 : 0,
      transitionProperty: "opacity" as const,
      transitionDuration: reduceAppMotion() ? 0 : 100,
    });
    const buttons = () => (
      <View
        style={{
          ...row,
          gap: 2,
          justifyContent: "flex-end",
          width: 148,
        }}
      >
        <If when={documentShareConfigured(item())}>
          {() => (
            <Button
              title={"打开 " + item().name + " 的链接"}
              icon="external-link"
              revealOnKeyboardFocus
              style={actionStyle()}
              onPress={() => w.act(() => visitShare(w, owner, item()))}
            />
          )}
        </If>
        <Button
          title={"导出 " + item().name}
          icon="export-project"
          revealOnKeyboardFocus
          style={actionStyle()}
          onPress={() => w.act(() => exportDocs(w, owner, "html", item()))}
        />
        <Button
          title={"复制 " + item().name + " 的链接"}
          icon="copy-request"
          revealOnKeyboardFocus
          style={actionStyle()}
          disabled={!documentShareConfigured(item())}
          onPress={() => w.act(() => visitShare(w, owner, item(), true))}
        />
        <Button
          bind={(v) => (editButton = v)}
          title={"编辑 " + item().name}
          icon="edit"
          revealOnKeyboardFocus
          style={actionStyle()}
          onPress={() => edit(editButton)}
        />
        <Button
          title={"删除 " + item().name}
          icon="delete"
          color={colors().red}
          revealOnKeyboardFocus
          style={actionStyle()}
          disabled={pending()}
          onPress={() => w.act(() => remove([item()]))}
        />
      </View>
    );
    const updated = () => {
      const date = new Date(item().updatedAt),
        pad = (v: number) => String(v).padStart(2, "0");
      return (
        date.getFullYear() +
        "/" +
        (date.getMonth() + 1) +
        "/" +
        date.getDate() +
        " " +
        pad(date.getHours()) +
        ":" +
        pad(date.getMinutes()) +
        ":" +
        pad(date.getSeconds())
      );
    };
    return (
      <View
        testID={"share-row-" + item().id}
        onMouseEnter={() => hovering.set(true)}
        onMouseLeave={() => hovering.set(false)}
        style={{
          justifyContent: "center",
          minHeight: 58,
          paddingVertical: 7,
          paddingHorizontal: small() ? 6 : 10,
          borderRadius: cornerRadius,
          gap: 4,
          borderWidth: 1,
          borderColor: selected()
            ? colors().soft
            : hovering()
              ? colors().line
              : "transparent",
          backgroundColor: selected()
            ? colors().blue + "0f"
            : hovering()
              ? colors().subtle
              : "transparent",
        }}
      >
        <View style={{ ...row, gap: small() ? 4 : 9 }}>
          <Check
            layout="cell"
            label={"选择 " + item().name}
            checked={selected()}
            onChange={() => toggle([item().id])}
          />
          <Glyph
            name={icon()}
            variant="solid-tint"
            size={24}
            color={colors().blue}
          />
          <View style={{ ...row, flex: 1.2, minWidth: 0, gap: 6 }}>
            <Label
              color={hue()}
              size={11}
              style={{
                backgroundColor: hue() + "20",
                paddingVertical: 2,
                paddingHorizontal: 6,
                borderRadius: cornerRadius,
              }}
            >
              {password() ? "密码" : "公开"}
            </Label>
            <Label
              color={colors().secondary}
              size={11}
              style={{
                backgroundColor: colors().panel,
                paddingVertical: 2,
                paddingHorizontal: 6,
                borderRadius: cornerRadius,
              }}
            >
              {typeName(item().kind)}
            </Label>
            <Button
              bind={(v) => (nameButton = v)}
              label={item().name}
              onPress={() => edit(nameButton)}
              style={{ flexShrink: 1, minWidth: 0, paddingHorizontal: 4 }}
            />
          </View>
          <If when={windowSize().width > 1040}>
            {() => (
              <View style={{ ...row, flex: 1.2, minWidth: 0, gap: 6 }}>
                <Glyph
                  name="brand-locapi"
                  variant="solid-tint"
                  size={20}
                  color={colors().blue}
                />
                <Label color={colors().muted} style={{ flex: 1 }}>
                  {"最后更新于 " + updated()}
                </Label>
              </View>
            )}
          </If>
          <If when={!small()}>
            {() => (
              <View style={{ ...row, flex: 0.6, minWidth: 64 }}>
                <Label color={colors().muted}>{sharePeriodLabel(item())}</Label>
              </View>
            )}
          </If>
          <If when={!small()}>{buttons}</If>
        </View>
        <If when={small()}>
          {() => (
            <View
              style={{
                ...row,
                paddingLeft: 28,
                justifyContent: "space-between",
              }}
            >
              <Label size={11} color={colors().muted}>
                {sharePeriodLabel(item())}
              </Label>
              {buttons()}
            </View>
          )}
        </If>
      </View>
    );
  }
  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        paddingTop: 16,
        paddingHorizontal: small() ? 12 : 24,
        backgroundColor: colors().bg,
      }}
    >
      <SearchField
        label="搜索分享名称"
        placeholder="请输入名称"
        height={34}
        iconSize={15}
        value={query()}
        change={(v) => {
          query.set(v);
          selected.set([]);
        }}
        style={{
          marginBottom: 12,
          width: Math.min(310, windowSize().width - 100),
        }}
      />
      <If when={!selected().length} else={batch()}>
        {() => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 44,
              borderBottomWidth: 1,
              borderColor: colors().line,
            }}
          >
            <UnderlineTabs
              id="share-kind-tabs"
              label="分享类型"
              prefix="share-tab-"
              items={documentShareTypes.map(([key, label]) => ({ key, label }))}
              value={kind()}
              onChange={(next) => {
                kind.set(next);
                selected.set([]);
              }}
              onBindTab={(key, node) => {
                if (node) tabRefs.set(key, node);
                else tabRefs.delete(key);
              }}
              height={44}
              gap={10}
              tabPadding={6}
              fontSize={14}
              overflow
              borderBottom={false}
              style={{ flex: 1, minWidth: 0 }}
            />
            <View
              style={{
                ...row,
                gap: 5,
                justifyContent: "flex-end",
                paddingBottom: 6,
                flexShrink: 0,
              }}
            >
              <Button
                bind={(v) => (addButton = v)}
                id="share-new"
                label="新建分享"
                icon="add"
                primary
                style={{ height: 34, paddingHorizontal: 14 }}
                onPress={add}
              />
            </View>
          </View>
        )}
      </If>
      <If
        when={rows().length}
        else={
          <EmptyState
            icon={query() ? "search" : "body-empty"}
            iconSize={36}
            iconColor={colors().muted}
            title={query() ? "无匹配数据" : "暂无数据"}
            titleColor={colors().muted}
            style={{ flex: 1, paddingTop: 10 }}
          />
        }
      >
        {() => (
          <Scroll style={{ flex: 1, minHeight: 0, paddingTop: 10 }}>
            <Each of={rows()} key={(r) => r.id}>
              {(r) => listItem(r)}
            </Each>
          </Scroll>
        )}
      </If>
    </View>
  );
}
