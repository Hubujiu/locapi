import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  cleanup,
  keymap,
  platform,
  Scroll,
  signal,
  View,
  windowSize,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import { GenieDialogSurface, createDialogGenie } from "./DialogGenie";
import { Dialog } from "nsh/base";
import {
  validateCreatedProject,
  validateProjectRegistry,
} from "../../src/shared/project-creation-model.js";
import {
  Button,
  DialogHeader,
  Field,
  Label,
  caption,
  colors,
  dialogBackdrop,
  dialogSurfaceStyle,
  mountProjectDialog,
  points,
  row,
} from "./controls";
import { confirmDialogOpen } from "./ConfirmDialog";
import { VerticalResizeGrip } from "./VerticalResizeGrip";
import type { projectCreationState } from "./project-creation";
import type { Workspace } from "./workspace";

function invalidProjectLocation(directory: string) {
  if (!directory) return false;
  if (platform.os === "windows") return !/^(?:[\\/]|[a-z]:[\\/])/i.test(directory);
  return (
    (platform.os === "linux" || platform.os === "macos") &&
    !directory.startsWith("/")
  );
}

export function ProjectCreation(p: {
  w: Workspace;
  state: ReturnType<typeof projectCreationState>;
  active: () => boolean;
  close: (restore?: boolean) => void;
  prepare: () => Promise<boolean>;
  adopted: () => void;
}) {
  const w = p.w,
    ledger = p.state;
  const name = signal(""),
    directory = signal(""),
    description = signal("");
  const descriptionHeight = signal(71);
  const rejectedLocation = signal(false);
  const loaded = signal(false),
    working = signal(false),
    picking = signal(false),
    reading = signal(false),
    reviewed = signal(false),
    problem = signal("");
  let alive = true,
    nameInput: any,
    pathInput: any,
    dirButton: any,
    status: any;
  const projectId = w.project()?.id,
    view = w.pane(),
    selected = w.selected(),
    document = w.documentId();
  let owner = w.project(),
    registry = w.projects(),
    [opening, edits] = w.importVersion();
  const active = () => alive && p.active();
  const sameView = () =>
    active() &&
    w.project()?.id === projectId &&
    w.pane() === view &&
    w.selected() === selected &&
    w.documentId() === document;
  const sameOwner = () =>
    sameView() &&
    w.project() === owner &&
    w.projects() === registry &&
    w.importVersion()[1] === edits &&
    !w.lifecycle() &&
    !w.running() &&
    !w.saving();
  const current = () => sameOwner() && w.importVersion()[0] === opening;
  function ownsAction() {
    if (current()) return true;
    if (active()) problem.set("工作区已变化，请关闭并重新打开创建窗口。");
    return false;
  }
  const frozen = () => !loaded() || working() || !!ledger.current();
  const width = () => Math.min(600, windowSize().width - 28);
  const showPathError = () =>
    rejectedLocation() && invalidProjectLocation(directory());
  const message = () => {
    const op = ledger.current();
    if (problem()) return problem();
    if (!op) return "";
    if (op.phase() === "posting")
      return "正在创建项目。返回工作区不会撤回本次创建。";
    if (op.phase() === "checking")
      return "项目已创建，正在核对项目列表。返回不会撤回创建。";
    if (reviewed())
      return "已重新读取项目列表。请返回工作区后手动选择；未显示不代表创建失败。";
    return op.created
      ? "项目已创建，但未打开。请先重新读取项目列表。"
      : "创建结果尚未确认，未自动重试。请先重新读取项目列表。";
  };
  const reviewing = () => ledger.current()?.phase() === "review";
  const height = () =>
    Math.min(
      395 +
        descriptionHeight() -
        71 +
        (message() ? (width() < 470 ? 66 : 42) : 0) +
        (showPathError() ? (width() < 470 ? 40 : 26) : 0) +
        (reviewing() ? 40 : 0),
      windowSize().height - 28,
    );
  const focusStatus = () =>
    setTimeout(() => {
      if (active()) status?.focus();
    }, 0);
  const focusName = () =>
    setTimeout(() => {
      if (active() && !frozen()) nameInput?.focus();
    }, 0);
  mountProjectDialog();
  cleanup(() => {
    alive = false;
  });
  async function initialize() {
    try {
      await ledger.load();
      if (!active()) return;
      loaded.set(true);
      if (ledger.current()) focusStatus();
      else focusName();
    } catch {
      if (active()) problem.set("无法读取本机创建记录，请重新打开创建窗口。");
    }
  }
  void initialize();
  const left = () => (windowSize().width - width()) / 2;
  const top = () => (windowSize().height - height()) / 2;
  const genie = createDialogGenie({
    frame: () => ({
      left: left(),
      top: top(),
      width: width(),
      height: height(),
    }),
  });
  function close() {
    if (active()) genie.dismiss(() => p.close());
  }
  async function pick() {
    if (frozen() || picking() || !ownsAction()) return;
    const before = directory();
    picking.set(true);
    problem.set("");
    try {
      if (!w.desktop?.chooseDirectory)
        throw Error("当前宿主无法选择目录，请填写本机绝对路径");
      const path = await w.desktop.chooseDirectory();
      if (
        current() &&
        !frozen() &&
        directory() === before &&
        typeof path === "string"
      )
        directory.set(path);
    } catch (e) {
      if (active()) problem.set((e as Error).message);
    } finally {
      if (active()) {
        picking.set(false);
        setTimeout(() => {
          if (current() && !frozen()) dirButton?.focus();
        }, 0);
      }
    }
  }
  async function submit() {
    if (frozen() || picking() || !ownsAction()) return;
    if (invalidProjectLocation(directory())) {
      problem.set("");
      rejectedLocation.set(true);
      setTimeout(() => {
        if (active()) pathInput?.focus();
      }, 0);
      return;
    }
    const input = {
      name: name(),
      directory: directory() || undefined,
      description: description() || undefined,
    };
    if (input.name.length > 100 || (input.description?.length || 0) > 2000) {
      problem.set(
        input.name.length > 100
          ? "项目名称最多 100 个字符"
          : "项目描述最多 2000 个字符",
      );
      return;
    }
    working.set(true);
    problem.set("");
    let attempt: Awaited<ReturnType<typeof ledger.reserve>> = null;
    let posted = false;
    try {
      if (
        !(await p.prepare()) ||
        !sameView() ||
        w.importVersion()[0] !== opening
      )
        return;
      owner = w.project();
      registry = w.projects();
      edits = w.importVersion()[1];
      if (!current()) return;
      const existing = new Set(registry.map((v) => v.id));
      attempt = await ledger.reserve();
      if (!attempt) return;
      if (!current()) {
        await ledger.release(attempt);
        return;
      }
      focusStatus();
      posted = true;
      const created = validateCreatedProject(
        await w.api("/projects", "POST", input, undefined, 201),
        input,
        existing,
      );
      attempt.created = true;
      if (!current()) return;
      attempt.phase.set("checking");
      const list = validateProjectRegistry(await w.api("/projects"), created);
      if (!current()) return;
      const adopted = await w.choose(created.id, {
        registry: list,
        current: sameOwner,
      });
      if (!adopted) return;
      await ledger.release(attempt);
      if (active()) {
        p.adopted();
        genie.dismiss(() => p.close(false));
      }
    } catch (e) {
      if (!posted && active()) problem.set((e as Error).message);
    } finally {
      if (attempt && ledger.current() === attempt) {
        attempt.phase.set("review");
        focusStatus();
      }
      if (active()) working.set(false);
    }
  }
  async function readRegistry() {
    const attempt = ledger.current();
    if (!attempt || !reviewing() || reading() || reviewed() || !ownsAction())
      return;
    reading.set(true);
    problem.set("");
    try {
      const list = validateProjectRegistry(await w.api("/projects"));
      if (!current() || ledger.current() !== attempt) return;
      registry = list;
      w.projects.set(list);
      reviewed.set(true);
      focusStatus();
    } catch {
      if (active()) problem.set("未能读取项目列表；不会再次创建项目。");
    } finally {
      if (active()) reading.set(false);
    }
  }
  async function reset() {
    const attempt = ledger.current();
    if (!attempt || !reviewed() || reading() || !ownsAction()) return;
    reading.set(true);
    try {
      await ledger.release(attempt);
      if (!active()) return;
      reviewed.set(false);
      problem.set("");
      name.set("");
      directory.set("");
      description.set("");
      focusName();
    } catch {
      if (active()) problem.set("未能清除本机创建记录，请再次核对项目列表。");
    } finally {
      if (active()) reading.set(false);
    }
  }
  cleanup(
    keymap.bind(
      {
        escape: () => {
          if (!confirmDialogOpen()) close();
        },
        "mod+s": () => {
          if (!confirmDialogOpen()) void submit();
        },
      },
      { scope: "app", when: "always", overFocused: true },
    ),
  );
  const fieldStyle = () => ({
    height: 32,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: colors().bg,
    borderColor: colors().line,
    borderRadius: cornerRadius,
  });
  return (
    <Dialog
      testID="create-project-dialog"
      accessibilityLabel={caption("新建项目")}
      animation={reduceAppMotion() || genie.active() ? "none" : "fade"}
      closeOnEscape={false}
      closeOnBackdropPress={!genie.active()}
      onCancel={() => {
        if (genie.active() && !confirmDialogOpen()) close();
      }}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      onOpen={() => {
        if (genie.closing()) return;
        if (ledger.current()) focusStatus();
        else focusName();
      }}
      backdropStyle={{
        ...dialogBackdrop(),
        ...(genie.active() ? { opacity: genie.backdropOpacity } : undefined),
      }}
      style={{
        position: "absolute",
        left: left(),
        top: top(),
        width: width(),
        height: height(),
      }}
    >
      <GenieDialogSurface
        genie={genie}
        fallbackOrigin="center center"
        fallbackScale={0.94}
        fallbackOffsetY={10}
        style={{ flex: 1, minHeight: 0, ...dialogSurfaceStyle() }}
      >
      <DialogHeader
        id="create-project-header"
        title={caption("新建项目")}
        height={52}
        paddingHorizontal={19}
        borderBottom={false}
        onClose={close}
      />
      <Scroll
        style={{ flex: 1, minHeight: 0, paddingHorizontal: 19, paddingTop: 13 }}
      >
        <Label size={14} style={{ lineHeight: points(20), marginBottom: 3 }}>
          {caption("项目名称")}
        </Label>
        <Field
          id="create-project-name"
          label={caption("项目名称")}
          placeholder={caption("留空使用默认项目名")}
          value={name()}
          change={name.set}
          maxLength={100}
          disabled={frozen()}
          bind={(v) => (nameInput = v)}
          style={fieldStyle()}
          submit={() => void submit()}
        />
        <Label
          size={14}
          style={{ lineHeight: points(20), marginTop: 28, marginBottom: 3 }}
        >
          {caption("存储位置")}
        </Label>
        <View style={{ ...row, gap: 8 }}>
          <Field
            id="create-project-path"
            label={caption("存储位置")}
            placeholder={caption("留空使用默认目录")}
            value={directory()}
            change={directory.set}
            disabled={frozen()}
            bind={(v) => (pathInput = v)}
            style={{
              ...fieldStyle(),
              flex: 1,
              ...(showPathError() ? { borderColor: colors().red } : {}),
            }}
            submit={() => void submit()}
          />
          <Button
            id="create-project-pick"
            icon="folder"
            title={caption("选择位置")}
            label={caption("选择位置")}
            outline
            bind={(v) => (dirButton = v)}
            disabled={frozen() || picking()}
            style={{ width: 112, height: 32, gap: 7 }}
            onPress={() => void pick()}
          />
        </View>
        <If when={showPathError()}>
          {() => (
            <View
              role="alert"
              accessibilityLiveRegion="polite"
              style={{ marginTop: 6 }}
            >
              <Label id="create-project-path-error" wrap color={colors().red}>
                {caption("请输入本机绝对路径，或选择位置。")}
              </Label>
            </View>
          )}
        </If>
        <Label
          size={14}
          style={{ lineHeight: points(20), marginTop: 29, marginBottom: 3 }}
        >
          {caption("项目描述")}
        </Label>
        <View style={{ height: descriptionHeight(), minHeight: 71 }}>
          <Field
            id="create-project-description"
            label={caption("项目描述")}
            placeholder={caption("请输入项目描述")}
            value={description()}
            change={description.set}
            maxLength={2000}
            multiline
            disabled={frozen()}
            style={{ ...fieldStyle(), height: "100%", lineHeight: points(20) }}
          />
          <VerticalResizeGrip
            id="create-description-height"
            label="项目描述高度"
            height={descriptionHeight()}
            change={descriptionHeight.set}
            min={71}
            max={2400}
            disabled={frozen()}
          />
        </View>
        <If when={!!message()}>
          {() => (
            <View
              role="group"
              accessibilityLiveRegion="polite"
              accessibilityLabel={caption(message())}
              focusable
              ref={(v) => (status = v)}
              style={{ marginTop: 12, gap: 7 }}
            >
              <Label
                id="create-project-status"
                wrap
                color={problem() ? colors().red : colors().secondary}
              >
                {caption(message())}
              </Label>
              <If when={reviewing()}>
                {() => (
                  <Button
                    id="create-project-review"
                    outline
                    label={caption(
                      reviewed() ? "已核对，开始新的创建" : "重新读取项目列表",
                    )}
                    disabled={reading()}
                    style={{ alignSelf: "flex-start", height: 32 }}
                    onPress={() => void (reviewed() ? reset() : readRegistry())}
                  />
                )}
              </If>
            </View>
          )}
        </If>
      </Scroll>
      <View
        style={{
          ...row,
          height: 67,
          flexShrink: 0,
          paddingTop: 19,
          paddingBottom: 15,
          paddingHorizontal: 19,
          gap: 8,
          justifyContent: "flex-end",
        }}
      >
        <Button
          outline
          label={caption(ledger.current() ? "返回工作区" : "取消")}
          style={{ minWidth: 60, height: 32, paddingHorizontal: 12 }}
          onPress={close}
        />
        <Button
          id="create-project-submit"
          primary
          label={caption("确定")}
          disabled={frozen() || picking()}
          style={{ minWidth: 60, height: 32, paddingHorizontal: 12 }}
          onPress={() => void submit()}
        />
      </View>
      </GenieDialogSurface>
    </Dialog>
  );
}
