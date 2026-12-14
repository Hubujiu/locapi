import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, View, signal, type JSX } from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import {
  interfaceStatuses,
  interfaceDefaultStatus,
  interfaceStatusQualifier,
  isInterfaceStatusColor,
} from "../../src/shared/interface-status-model.js";
import { Button, Field, Label, StatusDot, caption, colors, row } from "./controls";
import { StatusColorPicker } from "./StatusColorPicker";
import type { RecordData, Workspace } from "./workspace";

function replaceStatus(project: RecordData, removed: string, replacement: string) {
  const assign = (items: RecordData[]) =>
    items?.map((item) =>
      !item.deletedAt && item.statusId === removed ? { ...item, statusId: replacement } : item,
    );
  const next: RecordData = { ...project, settings: { ...project.settings } };
  for (const field of ["requests", "documents", "protocols"])
    if (project[field]) next[field] = assign(project[field]);
  for (const field of ["grpcDefinitions", "socketioDefinitions"])
    if (next.settings[field]) next.settings[field] = assign(next.settings[field]);
  return next;
}
export function InterfaceStatuses(p: {
  w: Workspace;
  layout?: (addAction: JSX.Element, content: JSX.Element) => JSX.Element;
}) {
  const w = p.w,
    owner = w.project()!.id,
    editing = signal<string | null>(null),
    name = signal(""),
    color = signal("#e87b28"),
    problem = signal(""),
    submitting = signal(false);
  let addButton: any, nameInput: any, colorInput: any;
  let returnFocus: (() => any) | undefined;
  let editBaseline = "";
  const rows = (): RecordData[] => interfaceStatuses(w.project()?.settings);
  const currentDefault = () => interfaceDefaultStatus(rows() as any)?.id;
  let paletteOpen = false,
    focusRevision = 0;
  function leaveRow() {
    const revision = ++focusRevision;
    setTimeout(() => {
      if (revision === focusRevision && !paletteOpen && editing() === "" && name().trim())
        void save(false);
    }, 0);
  }
  // Removing a focused native row during navigation does not dispatch focus-out.
  cleanup(() => {
    focusRevision++;
    if (
      editing() === "" &&
      name().trim() &&
      isInterfaceStatusColor(color().trim()) &&
      w.project()?.id === owner
    )
      void save(false);
  });
  function finish(restore = true) {
    focusRevision++;
    paletteOpen = false;
    editing.set(null);
    problem.set("");
    if (!restore) return;
    const focus = returnFocus;
    setTimeout(() => (focus?.() || addButton)?.focus(), 0);
  }
  function start(id: string, anchor?: () => any) {
    const status = rows().find((entry) => entry.id === id);
    editBaseline = JSON.stringify(rows());
    returnFocus = anchor;
    name.set(status?.name ?? "");
    color.set(status?.color ?? "#e87b28");
    problem.set("");
    editing.set(id);
    setTimeout(() => nameInput?.focus(), 0);
  }
  async function change(
    action: "add" | "edit" | "default" | "remove",
    id: string,
    draft?: { name: string; color: string },
  ) {
    const stamp = draft ? editBaseline : JSON.stringify(rows()),
      replacement = currentDefault() || "";
    if (action === "remove") {
      if (id === replacement) return;
      const target = rows().find((status) => status.id === id);
      if (!target) return;
      const decision = await confirmDialog.show({
        title: caption("删除接口状态"),
        description:
          target.name +
          " · " +
          (interfaceStatusQualifier(rows(), target) || target.color) +
          "\n" +
          caption("使用此状态的接口将切换到默认状态。"),
        actions: [
          { id: "cancel", label: caption("取消"), role: "cancel" },
          { id: "delete", label: caption("删除"), role: "destructive" },
        ],
      });
      if (decision.action !== "delete") return;
    }
    if (w.project()?.id !== owner) return;
    await w.commitProjectField(
      "statuses",
      "settings",
      (_previous, snapshot) => {
        const statuses: RecordData[] = interfaceStatuses(snapshot.settings);
        if (JSON.stringify(statuses) !== stamp || JSON.stringify(rows()) !== stamp)
          throw Error("状态已变化，请重新选择");
        if (action === "default")
          return statuses.map(({ isDefault, ...item }) =>
            item.id === id ? { ...item, isDefault: true } : item,
          );
        if (action === "remove") return statuses.filter((s) => s.id !== id);
        if (action === "edit")
          return statuses.map((status) => (status.id === id ? { ...status, ...draft } : status));
        if (statuses.length >= 100) throw Error(caption("最多可保存 100 个状态"));
        return [
          ...statuses,
          {
            id,
            ...draft,
            ...(statuses.length ? {} : { isDefault: true }),
          },
        ];
      },
      action === "remove" ? (next) => replaceStatus(next, id, replacement) : undefined,
    );
  }
  async function save(restore = true) {
    const id = editing();
    if (id === null || submitting() || w.lifecycle()) return;
    if (!name().trim()) {
      problem.set(caption("请输入状态名称"));
      nameInput?.focus();
      return;
    }
    if (!isInterfaceStatusColor(color().trim())) {
      problem.set(caption("请输入 HEX 颜色，例如 #7354cc 或 #7354cc80"));
      colorInput?.focus();
      return;
    }
    submitting.set(true);
    problem.set("");
    try {
      await change(id ? "edit" : "add", id || crypto.randomUUID(), {
        name: name().trim(),
        color: color().trim().toLowerCase(),
      });
      finish(restore);
    } catch (error) {
      problem.set((error as Error).message);
    } finally {
      submitting.set(false);
    }
  }
  const editor = () => (
    <View
      onFocusIn={() => {
        focusRevision++;
      }}
      onFocusOut={leaveRow}
      style={{
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderTopWidth: 1,
        borderColor: colors().line,
        backgroundColor: colors().bg,
      }}
    >
      <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
        <StatusColorPicker
          onOpen={(v) => {
            paletteOpen = v;
          }}
          value={color()}
          disabled={submitting()}
          change={(value) => {
            color.set(value);
            problem.set("");
          }}
        />
        <Field
          id="interface-status-color"
          submit={() => void save()}
          label={caption("状态颜色")}
          value={color()}
          change={(value) => {
            color.set(value);
            problem.set("");
          }}
          bind={(control) => (colorInput = control)}
          disabled={submitting()}
          style={{ width: 86 }}
        />
        <Field
          id="interface-status-name"
          submit={() => void save()}
          label={caption("状态名称")}
          value={name()}
          placeholder={caption("请输入状态名称")}
          change={(value) => {
            name.set(value);
            problem.set("");
          }}
          bind={(control) => (nameInput = control)}
          disabled={submitting()}
          cell
          style={{ flex: 1, minWidth: 94 }}
        />
        <If
          when={editing() === ""}
          else={
            <>
              <Button
                id="interface-status-save"
                label={caption(submitting() ? "保存中…" : "保存")}
                primary
                disabled={submitting() || w.lifecycle()}
                onPress={() => void save()}
              />
              <Button
                title={caption("取消编辑状态")}
                icon="close"
                disabled={submitting()}
                onPress={() => finish()}
              />
            </>
          }
        >
          {() => (
            <Button
              id="delete-interface-status-draft"
              title="删除新状态"
              icon="delete"
              disabled={submitting()}
              onPress={() => finish()}
            />
          )}
        </If>
      </View>
      <If when={problem()}>
        {() => (
          <View accessibilityLiveRegion="polite">
            <Label wrap color={colors().red}>
              {problem()}
            </Label>
          </View>
        )}
      </If>
    </View>
  );
  const addAction = (
    <Button
      id="new-interface-status"
      style={{ minWidth: 66, height: 32 }}
      label={caption("新建")}
      primary
      bind={(v) => {
        addButton = v;
      }}
      disabled={editing() !== null}
      onPress={() => start("")}
    />
  );
  const content = (
    <View style={{ gap: 16 }}>
      <View
        style={{
          gap: 3,
          paddingHorizontal: 16,
          paddingVertical: 8,
          borderRadius: cornerRadius,
          backgroundColor: colors().panel,
        }}
      >
        <Each
          of={[
            "1、设为默认状态后，新创建的接口开发状态会展示为该默认状态",
            "2、设为默认状态则不支持删除",
            "3、删除任意状态，正在使用该状态的接口会变为默认状态",
          ]}
        >
          {(line) => (
            <Label wrap color={colors().secondary}>
              {caption(line())}
            </Label>
          )}
        </Each>
      </View>
      <View
        style={{
          borderRadius: cornerRadius,
          borderWidth: 1,
          borderColor: colors().line,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            ...row,
            paddingHorizontal: 10,
            height: 40,
          }}
        >
          <Label color={colors().muted} style={{ flex: 1 }}>
            {caption("接口状态")}
          </Label>
          <Label color={colors().muted} style={{ width: 80 }}>
            {caption("操作")}
          </Label>
        </View>
        <Each of={rows()} key={(s) => s.id}>
          {(s) => {
            let editButton: any;
            const hover = signal(false),
              focused = signal(false);
            return (
              <If
                when={editing() === s().id}
                else={
                  <View
                    onMouseEnter={() => hover.set(true)}
                    onMouseLeave={() => hover.set(false)}
                    hoverStyle={{ backgroundColor: colors().subtle }}
                    style={{
                      ...row,
                      paddingHorizontal: 10,
                      gap: 8,
                      minHeight: 40,
                      borderTopWidth: 1,
                      borderColor: colors().line,
                    }}
                  >
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: cornerRadius,
                        backgroundColor: s().color,
                      }}
                    />
                    <Label wrap style={{ flexShrink: 1, minWidth: 0 }}>
                      {s().name}
                    </Label>
                    <If when={interfaceStatusQualifier(rows(), s())}>
                      {(qualifier) => (
                        <Label color={colors().secondary} size={11}>
                          {qualifier()}
                        </Label>
                      )}
                    </If>
                    <If when={s().id === currentDefault()}>
                      {() => (
                        <Label
                          size={12}
                          color={colors().green}
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: cornerRadius,
                            backgroundColor: colors().greenSoft,
                          }}
                        >
                          {caption("默认")}
                        </Label>
                      )}
                    </If>
                    <View style={{ flex: 1 }} />
                    <If when={s().id !== currentDefault()}>
                      {() => (
                        <Button
                          onFocusChange={focused.set}
                          style={{ opacity: hover() || focused() ? 1 : 0 }}
                          label={caption("设为默认")}
                          title={caption("设为默认") + " · " + s().name}
                          disabled={editing() !== null}
                          onPress={() => w.act(() => change("default", s().id))}
                        />
                      )}
                    </If>
                    <Button
                      id={"edit-interface-status-" + s().id}
                      title={caption("编辑") + " · " + s().name}
                      icon="edit"
                      onFocusChange={focused.set}
                      style={{ opacity: hover() || focused() ? 1 : 0 }}
                      bind={(control) => (editButton = control)}
                      disabled={editing() !== null}
                      onPress={() => start(s().id, () => editButton)}
                    />
                    <Button
                      title={"删除 " + s().name}
                      icon="delete"
                      style={{ marginRight: 58, width: 28, paddingHorizontal: 0 }}
                      disabled={editing() !== null || s().id === currentDefault()}
                      onPress={() => w.act(() => change("remove", s().id))}
                    />
                  </View>
                }
              >
                {editor}
              </If>
            );
          }}
        </Each>
        <If when={editing() === ""}>{editor}</If>
      </View>
    </View>
  );
  if (p.layout) return p.layout(addAction, content);
  return (
    <View style={{ gap: 16 }}>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <Label size={18} bold>
          {caption("接口状态")}
        </Label>
        {addAction}
      </View>
      {content}
    </View>
  );
}
