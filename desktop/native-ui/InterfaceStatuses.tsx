import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, signal, type JSX } from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import {
  interfaceStatuses,
  interfaceDefaultStatus,
  interfaceStatusQualifier,
  isInterfaceStatusColor,
} from "../../src/shared/interface-status-model.js";
import {
  Button,
  Field,
  Label,
  StatusDot,
  caption,
  colors,
  row,
} from "./controls";
import { StatusColorPicker } from "./StatusColorPicker";
import type { RecordData, Workspace } from "./workspace";


function replaceStatus(
  project: RecordData,
  removed: string,
  replacement: string,
) {
  const assign = (items: RecordData[]) =>
    items?.map((item) =>
      !item.deletedAt && item.statusId === removed
        ? { ...item, statusId: replacement }
        : item,
    );
  const next: RecordData = { ...project, settings: { ...project.settings } };
  for (const field of ["requests", "documents", "protocols"])
    if (project[field]) next[field] = assign(project[field]);
  for (const field of ["grpcDefinitions", "socketioDefinitions"])
    if (next.settings[field])
      next.settings[field] = assign(next.settings[field]);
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
  function finish() {
    editing.set(null);
    problem.set("");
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
        if (
          JSON.stringify(statuses) !== stamp ||
          JSON.stringify(rows()) !== stamp
        )
          throw Error("状态已变化，请重新选择");
        if (action === "default")
          return statuses.map(({ isDefault, ...item }) =>
            item.id === id ? { ...item, isDefault: true } : item,
          );
        if (action === "remove") return statuses.filter((s) => s.id !== id);
        if (action === "edit")
          return statuses.map((status) =>
            status.id === id ? { ...status, ...draft } : status,
          );
        if (statuses.length >= 100)
          throw Error(caption("最多可保存 100 个状态"));
        return [
          ...statuses,
          {
            id,
            ...draft,
            ...(statuses.length ? {} : { isDefault: true }),
          },
        ];
      },
      action === "remove"
        ? (next) => replaceStatus(next, id, replacement)
        : undefined,
    );
  }
  async function save() {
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
      finish();
    } catch (error) {
      problem.set((error as Error).message);
    } finally {
      submitting.set(false);
    }
  }
  const editor = () => (
    <View
      style={{
        gap: 6,
        padding: 10,
        borderTopWidth: 1,
        borderColor: colors().line,
        backgroundColor: colors().subtle,
      }}
    >
      <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
        <StatusColorPicker value={color()} disabled={submitting()} change={(value) => {
          color.set(value);
          problem.set("");
        }} />
        <Field
          id="interface-status-color"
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
          label={caption("状态名称")}
          value={name()}
          placeholder={caption("请输入状态名称")}
          change={(value) => {
            name.set(value);
            problem.set("");
          }}
          bind={(control) => (nameInput = control)}
          disabled={submitting()}
          style={{ flex: 1, minWidth: 94 }}
        />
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
          onPress={finish}
        />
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
          gap: 4,
          padding: 12,
          borderRadius: cornerRadius,
          backgroundColor: colors().subtle,
        }}
      >
        <Each
          of={[
            "新建接口使用默认状态。",
            "默认状态不能删除。",
            "删除非默认状态后，相关接口会切换到默认状态。",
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
            paddingHorizontal: 14,
            height: 36,
            backgroundColor: colors().subtle,
          }}
        >
          <Label bold style={{ flex: 1 }}>
            {caption("接口状态")}
          </Label>
          <Label bold>{caption("操作")}</Label>
        </View>
        <Each of={rows()} key={(s) => s.id}>
          {(s) => {
            let editButton: any;
            return (
              <If
                when={editing() === s().id}
                else={
                  <View
                    style={{
                      ...row,
                      paddingHorizontal: 12,
                      gap: 8,
                      minHeight: 42,
                      borderTopWidth: 1,
                      borderColor: colors().line,
                    }}
                  >
                    <View
                      style={{
                        width: 9,
                        height: 9,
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
                          color={colors().blue}
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: cornerRadius,
                            backgroundColor: colors().soft,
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
                      bind={(control) => (editButton = control)}
                      disabled={editing() !== null}
                      onPress={() => start(s().id, () => editButton)}
                    />
                    <Button
                      title={"删除 " + s().name}
                      icon="delete"
                      disabled={
                        editing() !== null || s().id === currentDefault()
                      }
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
        <Label bold size={20}>
          {caption("接口状态")}
        </Label>
        {addAction}
      </View>
      {content}
    </View>
  );
}
