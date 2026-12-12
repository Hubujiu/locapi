import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Scroll,
  View,
  cleanup,
  createAnimatedValue,
  computed,
  effect,
  signal,
  type JSX,
  type ScrollRef,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  multipartSelection,
  debugPairFromKey,
  headerNames,
  newMultipartTextRow,
} from "../../src/shared/debug-pair-model.js";
import {
  changedProvisionalQuery,
  designQueryMetadata,
  designQueryTypes,
  prepareDesignQueryType,
  provisionalQueryDefaults,
} from "../../src/shared/design-query-model.js";
import { builtinParameterDescription } from "../../src/shared/dictionary-parameter-model.js";
import { designResponseHeaderRows } from "../../src/shared/design-response-model.js";
import { boundDesignPathNames, usesDesignPathDraft } from "../../src/shared/design-path-model.js";
import { requestParameterInheritance } from "../../src/shared/parameter-inheritance.js";
import { directoryParameterTypes } from "../../src/shared/global-parameters.js";
import { apipostFunctionSourceGroups } from "../../src/shared/apipost-function-template.js";
import { formFileRepresentation } from "../../src/shared/form-field-types.js";
import {
  Check,
  Button,
  Choice,
  DragHandle,
  DropdownContextMenu,
  DropdownItem,
  DropdownPopover,
  Field,
  Glyph,
  Label,
  Toggle,
  caption,
  colors,
  points,
  row,
} from "./controls";
import {
  DictionaryLibraryMenu,
  FormConvertDialog,
  FormDescriptionDialog,
  FormMediaDialog,
  FormNameInput,
  customPartMedia,
  partMedia,
  partMediaPresets,
  withPartMedia,
} from "./DebugFormOptions";
import { formFileControls } from "./form-files";
import { formSchemaTypes, formTypeColor } from "./form-presentation";
import { FormDynamicPopover } from "./FormDynamicPopover";
import { FormBulkEditor } from "./FormBulkEditor";
import { FormCodeDialog } from "./FormCodeDialog";
import { DictionaryWorkspace } from "./DictionaryWorkspace";
import {
  MockFieldSettings,
  changeMockFieldType,
  modelType,
} from "./MockSchemaField";
import { PairDialog } from "./PairCommands";
import { LiteralQuery } from "./LiteralQuery";
import { PublicParameterTable } from "./PublicParameterTable";
import { FormCell } from "./FormCell";
import type { RecordData, Workspace } from "./workspace";

const fieldStyle = {
  flex: 1,
  minWidth: 0,
  height: "100%" as const,
  paddingHorizontal: 10,
  backgroundColor: "transparent",
};
const actionStyle = {
  width: 24,
  height: 26,
  paddingHorizontal: 0,
  borderRadius: cornerRadius,
};
const dragSlotWidth = 22;
const checkSlotWidth = 26;
const selectionColumnWidth = dragSlotWidth + checkSlotWidth + 4;
type Group = "form" | "headers" | "query" | "path" | "cookies";
type ResponseHeaderSource = {
  rows: RecordData[];
  draft: RecordData;
  changeDraft: (row: RecordData) => void;
  write: (rows: RecordData[]) => void;
  editDefinition?: (name: string) => void;
  plain?: boolean;
  readonly?: boolean;
};
type ScopedParameterSource = {
  kind: string;
  rows: RecordData[];
  write: (rows: RecordData[]) => void;
  focusAdd?: boolean;
  folder?: boolean;
  queryEqual?: { checked: boolean; change: (checked: boolean) => void };
  systemHeaders?: {
    rows: RecordData[];
    toggle: (row: RecordData) => void;
  };
};
const formColumns = [
  ["type", "参数类型/必填"],
  ["description", "参数描述"],
  ["media", "Content-type"],
] as const;
type FormCommand =
  | { mode: "convert" | "import" | "dictionary" | "bulk" }
  | {
      mode: "choose" | "define" | "description" | "media";
      index: number;
      entry: RecordData;
    };

function FormActions(p: { visible: boolean; children: JSX.Element }) {
  const focus = signal(false);
  const shown = () => p.visible || focus();
  return (
    <View
      onFocusIn={() => focus.set(true)}
      onFocusOut={() => focus.set(false)}
      style={{
        ...row,
        flexShrink: 0,
        gap: 2,
        paddingRight: 3,
        opacity: shown() ? 1 : 0,
        pointerEvents: shown() ? "auto" : "none",
        transitionProperty: reduceAppMotion() ? "none" : "opacity",
        transitionDuration: reduceAppMotion() ? 0 : 130,
      }}
    >
      {p.children}
    </View>
  );
}

export function RequestForm(p: { w: Workspace; group?: Group; embedded?: boolean; footer?: JSX.Element }) {
  const w = p.w;
  const group = () => p.group ?? "form";
  return (
    <Each
      of={[
        JSON.stringify([
          w.project()?.id,
          w.selected(),
          group(),
          group() === "form" ? w.current()?.bodyType : undefined,
          w.mode(),
        ]),
      ]}
      key={(key) => key}
    >
      {() => <FormTable w={w} group={group()} embedded={p.embedded} footer={p.footer} />}
    </Each>
  );
}

export function ResponseHeaderForm(p: { w: Workspace; source: ResponseHeaderSource }) {
  return <FormTable w={p.w} group="headers" response={p.source} />;
}

export function ScopedRequestForm(p: { w: Workspace; source: ScopedParameterSource }) {
  return (
    <FormTable
      w={p.w}
      group={p.source.kind === "query" || p.source.kind === "form" || p.source.kind === "cookies" ? p.source.kind : "headers"}
      scoped={p.source}
    />
  );
}

export function MockHeaderForm(p: {
  w: Workspace;
  value: RecordData;
  change?: (headers: RecordData) => void;
}) {
  const blank = { key: "", value: "" };
  const pending = signal<RecordData>(blank);
  const projectRows = () => Object.entries(p.value).map(([key, value]) => ({ key, value: String(value) }));
  const rows = signal<RecordData[]>(projectRows());
  let published: RecordData | undefined;
  effect(() => {
    if (p.value !== published) rows.set(projectRows());
  });
  function write(next: RecordData[]) {
    rows.set(next);
    const headers = Object.fromEntries(next.filter((item) => item.key.trim()).map((item) => [item.key.trim(), item.value]));
    published = headers;
    p.change?.(headers);
  }
  return <ResponseHeaderForm w={p.w} source={{
    plain: !!p.change,
    readonly: !p.change,
    rows: p.change ? rows() : designResponseHeaderRows({ headers: Object.fromEntries(
      Object.entries(p.value).map(([key, value]) => [key, typeof value === "string" ? { example: value } : value]),
    ) }),
    draft: pending(),
    changeDraft: (next) => {
      if (!next.key.trim()) return pending.set(next);
      write([...rows(), next]);
      pending.set(blank);
    },
    write,
  }} />;
}

function FormTable(p: { w: Workspace; group: Group; response?: ResponseHeaderSource; scoped?: ScopedParameterSource; embedded?: boolean; footer?: JSX.Element }) {
  const w = p.w,
    owner = w.project()!.id,
    id = w.selected(),
    bodyType = w.current()?.bodyType,
    mode = w.mode();
  const design = mode === "设计" || !!p.response;
  const group = p.group;
  const scoped = () => p.scoped;
  const requestForm = () => !scoped() && !p.response;
  const body = group === "form";
  const bodyDraftUsesAdd = body && !scoped();
  const query = group === "query";
  const header = group === "headers";
  const path = group === "path";
  const response = () => p.response;
  const readOnly = () => !!response()?.readonly;
  const urlPath = () => path && usesDesignPathDraft(w.project(), w.current());
  const fixedPathNames = computed(() => path ? boundDesignPathNames(w.project(), w.current()) : new Set<string>());
  const withoutDraft = () => path && (design || urlPath());
  const parameter = body ? "body" : group;
  const label = group === "cookies" ? "Cookie" : body ? "表单" : query ? "Query" : path ? "Path" : "Header";
  const prefix = scoped() ? "global-param" : response() ? "response-header" : path ? "design-path" : (design && !body ? "design-" : "debug-") + group;
  const emptyRows: RecordData[] = [];
  const multipart = body && !scoped() && bodyType === "form-data";
  const rows = (): RecordData[] => scoped()?.rows ?? response()?.rows ?? w.current()?.[group] ?? emptyRows;
  const newRow = (): RecordData =>
    body && !scoped()
      ? { key: "", value: "", enabled: true, type: "text" }
      : { key: "", value: "", enabled: true };
  const createRow = (key: string) =>
    scoped()
      ? (key.trim() ? { ...newRow(), key } : null)
      : (body ? newMultipartTextRow : debugPairFromKey)(key);
  const provisional = () => !scoped() && design && query && !rows().length;
  const addsQueryEqual = () =>
    scoped()?.queryEqual?.checked ?? (w.current()?.queryAddEqual !== false);
  const viewport = signal(842),
    blank = signal<RecordData>(newRow()),
    draftShown = signal(true),
    columnsOpen = signal(false),
    command = signal<FormCommand | null>(null);
  const refs = new Map<number, any>(),
    files = formFileControls(w, { read: blank, write: blank.set });
  const pendingEntry = computed(() => {
    if (response()) return response()!.draft;
    if (!provisional()) return blank();
    const { type, ...options } = w.queryOptions();
    return { ...blank(), ...options, schema: { type } };
  });
  const inherited = computed(() => {
    if (scoped()?.systemHeaders)
      return scoped()!.systemHeaders!.rows.map((row) => ({ row, scope: "" }));
    if (path || !requestForm() || !w.project() || !w.current()) return [];
    try {
      return requestParameterInheritance(w.project(), w.current())(group);
    } catch {
      // Invalid settings are reported by the project settings editor and the server.
      return [];
    }
  });
  const scrollFocused = signal(false);
  const tableHovered = signal(false);
  const dragState = signal<{
    from: number;
    to: number;
    rows: RecordData[];
    startScroll: number;
  } | null>(null);
  const settledRow = signal<{
    index: number;
    offset: number;
    token: number;
  } | null>(null);
  let dragSequence = 0;
  let dragFrame: number | undefined;
  let scroll: ScrollRef | undefined,
    offset = 0,
    verticalOffset = 0,
    mounted = true;
  cleanup(() => {
    mounted = false;
    ++dragSequence;
    if (dragFrame !== undefined) cancelAnimationFrame(dragFrame);
  });
  const owns = () =>
    mounted &&
    w.project()?.id === owner &&
    (!!scoped() || (
    w.pane() === "apis" &&
    w.mode() === mode &&
    w.selected() === id &&
    (response() || (design ? w.designParameter() : w.parameter()) === parameter) &&
    (!body || w.current()?.bodyType === bodyType)));
  const canAppend = () => !scoped() || rows().length < 100;
  const showDraft = () => canAppend() && draftShown() && !withoutDraft() && !readOnly();
  const emptyPath = () => path && rows().length === 0 && !showDraft();
  const emptyPathHeight = () => Math.max(82, points(58) + 24);
  const showSelection = () => !readOnly() && (!path || rows().length > 0 || showDraft());
  const selectionWidth = () => showSelection() ? selectionColumnWidth : 0;
  const rowMenuStyle = () => ({
    style: { paddingHorizontal: 10, paddingVertical: 6 },
  });
  const columnKey = (key: string) => "request-form-column-" + key;
  const columnVisible = (key: string) =>
    w.preferences()[columnKey(key)] !== "hidden";
  const fieldTypes = (): readonly string[] =>
    scoped()?.folder ? directoryParameterTypes : query ? designQueryTypes : formSchemaTypes;
  // The runtime accepts an Apipost function template only in the group it was written for.
  const rowTemplate = () =>
    !body && scoped()
      ? undefined
      : Object.entries(apipostFunctionSourceGroups).find(
          ([, takes]) => takes === group,
        )?.[0];
  const showMedia = () => multipart && columnVisible("media");
  const tableWidth = () => Math.max(showMedia() ? 820 : scoped() ? 560 : 660, viewport() - 2);
  const keyWidth = () =>
    Math.max(points(216), Math.round(tableWidth() * (multipart ? 0.265 : 0.33)));
  const mediaWidth = () => (showMedia() ? Math.round(tableWidth() * 0.215) : 0);
  const detailWidth = () =>
    columnVisible("description")
      ? Math.max(points(188), Math.round(tableWidth() * (multipart ? 0.26 : 0.31)))
      : Math.max(188, points(176));
  const valueWidth = () =>
    tableWidth() - selectionWidth() - keyWidth() - mediaWidth() - detailWidth();
  const headerHeight = () => Math.max(34, points(24) + 10);
  const lineHeight = () => Math.max(38, points(27) + 11);
  const all = () => multipartSelection(rows());
  function write(form: RecordData[]) {
    if (!owns() || readOnly()) return;
    if (scoped()) {
      if (form.length > 100) throw Error("每类全局参数最多 100 条");
      scoped()!.write(form);
    }
    else if (response()) response()!.write(form);
    else w.edit({ [group]: form });
  }
  const entryAt = (index: number) => rows()[index] ?? pendingEntry();
  function replace(index: number, next: RecordData) {
    if (!owns() || readOnly()) return;
    if (response()) {
      if (index === rows().length) response()!.changeDraft(next);
      else write(rows().map((entry, rowIndex) => rowIndex === index ? next : entry));
      return;
    }
    if (index === rows().length) {
      if (provisional())
        w.queryOptions.set({
          type: next.schema?.type ?? "string",
          required: next.required === true,
          enabled: next.enabled !== false,
        });
      blank.set(next);
    } else if (scoped()) {
      write(rows().map((entry, rowIndex) => rowIndex === index ? next : entry));
    } else w.replacePair(group, index, next);
  }
  function name(index: number, key: string) {
    if (!owns()) return;
    if (response()) return replace(index, { ...entryAt(index), key });
    if (index < rows().length) {
      const entry = entryAt(index);
      const next: RecordData = { ...entry, key };
      if (body && key !== entry.key) delete next.schemaDefined;
      replace(index, next);
      return;
    }
    if (!canAppend()) return;
    const entry = createRow(key);
    if (!entry) {
      blank.set({ ...blank(), key });
      return;
    }
    const next: RecordData = { ...entry, ...pendingEntry(), key };
    if (provisional()) {
      if (next.required !== true) delete next.required;
      if (next.schema?.type === "string") delete next.schema;
    }
    write([...rows(), next]);
    blank.set(newRow());
  }
  function add() {
    if (owns()) refs.get(rows().length)?.focus();
  }
  function remove(index: number) {
    if (!owns()) return;
    if (index === rows().length) {
      if (response()) response()!.changeDraft(newRow());
      else {
        blank.set(newRow());
        draftShown.set(false);
      }
    } else write(rows().filter((_, rowIndex) => rowIndex !== index));
  }
  function open(
    mode: "choose" | "define" | "description" | "media",
    index: number,
  ) {
    command.set({ mode, index, entry: entryAt(index) });
  }
  function applyToRow(index: number, initial: RecordData, next: RecordData) {
    if (!owns() || entryAt(index) !== initial)
      throw Error("参数草稿已经变化，请重新打开");
    replace(index, next);
  }
  function applyPairCommand(active: { index: number; entry: RecordData; mode: string }, next: RecordData) {
    const { index, entry } = active;
    if (!owns() || entryAt(index) !== entry)
      throw Error("参数草稿已经变化，请重新打开");
    if (scoped()?.folder && next.schema)
      next = { ...next, schema: { type: next.schema.type } };
    if (active.mode !== "choose" || index < rows().length || !next.key.trim()) {
      replace(index, next);
    } else {
      write([...rows(), next]);
      blank.set(newRow());
    }
  }
  function moveRow(index: number, target: number) {
    const next = rows().slice();
    if (index === target || !next[index] || !next[target]) return;
    const [entry] = next.splice(index, 1);
    next.splice(target, 0, entry);
    write(next);
  }
  function renderDialog(active: FormCommand) {
    const close = () => command.set(null);
    switch (active.mode) {
      case "dictionary":
        return <DictionaryWorkspace w={w} closeLibrary={close} />;
      case "convert":
        return (
          <FormCodeDialog
            w={w} rows={rows()}
            onImportParameters={() => command.set({ mode: "import" })}
            close={close}
          />
        );
      case "bulk": {
        const initial = rows();
        return (
          <FormBulkEditor
            w={w}
            rows={initial}
            createRow={createRow}
            close={close}
            apply={(next) => {
              if (!owns() || rows() !== initial)
                throw Error("参数草稿已经变化，请重新打开");
              if (next !== initial) write(next);
            }}
          />
        );
      }
      case "import":
        return (
          <FormConvertDialog
            append={(converted) =>
              write([
                ...rows(),
                ...converted.map((row: RecordData) => {
                  if (body && !scoped()) return row;
                  const { type: _type, ...pair } = row;
                  return pair;
                }),
              ])
            }
            close={close}
          />
        );
      case "choose":
      case "define": {
        const pending = active.index === rows().length;
        const controlled = !!scoped() || (pending && active.mode !== "choose");
        return (
          <PairDialog
            w={w}
            group={group}
            command={{
              mode: active.mode,
              index: pending && !body ? -1 : active.index,
            }}
            source={controlled
              ? { entry: active.entry, apply: (next) => applyPairCommand(active, next) }
              : undefined}
            close={() => {
              if (pending && rows().length > active.index) blank.set(newRow());
              close();
            }}
          />
        );
      }
      default: {
        const props = {
          entry: active.entry,
          close,
          apply: (next: RecordData) =>
            applyToRow(active.index, active.entry, next),
        };
        if (active.mode === "description")
          return <FormDescriptionDialog w={w} {...props} />;
        return <FormMediaDialog {...props} />;
      }
    }
  }
  function move(key: string) {
    const max = Math.max(0, tableWidth() - viewport() + 2);
    const next = {
      Home: 0,
      End: max,
      ArrowLeft: offset - 64,
      ArrowRight: offset + 64,
    }[key];
    if (next !== undefined)
      scroll?.scrollTo({
        x: Math.min(max, Math.max(0, next)),
        animated: false,
      });
  }
  const check = (
    on: boolean,
    mixed: boolean,
    disabled: boolean,
    label: string,
    change: () => void,
    id?: string,
  ) => (
    <Check
      layout="cell"
      id={id}
      checked={on}
      indeterminate={mixed}
      disabled={disabled}
      size={15}
      label={label}
      onChange={change}
    />
  );
  const table = (
    <View
      onLayout={(e) => viewport.set(e.bounds.size.width)}
      style={{ gap: 8, minWidth: 0 }}
    >
      <If when={!scoped() && !design && query && w.current()?.graphqlEditorVersion !== 1}>
        {() => <LiteralQuery w={w} />}
      </If>
      <If when={!!scoped()?.systemHeaders || (requestForm() && (header || inherited().length > 0))}>
        {() => (
          <PublicParameterTable
            w={w}
            label={label}
            entries={inherited()}
            selectionWidth={selectionWidth()}
            nameWidth={keyWidth()}
            valueWidth={valueWidth()}
            mediaWidth={mediaWidth()}
            detailWidth={detailWidth()}
            lineHeight={lineHeight()}
            showType={columnVisible("type")}
            embedded={p.embedded}
            system={scoped()?.systemHeaders}
          />
        )}
      </If>
      <Scroll
        horizontal
        role="region"
        accessibilityLabel={label + " 参数，可横向滚动"}
        ref={(v) => {
          scroll = v;
        }}
        focusable
        captureKeys={
          scrollFocused()
            ? ["ArrowLeft", "ArrowRight", "Home", "End"]
            : undefined
        }
        onFocus={() => scrollFocused.set(true)}
        onBlur={() => scrollFocused.set(false)}
        onScroll={(e) => {
          offset = e.offset.x;
        }}
        onKeyDown={(e) => {
          if (scrollFocused()) move(e.key);
        }}
        style={{
          height:
            headerHeight() +
            (emptyPath()
              ? emptyPathHeight()
              : (rows().length + Number(showDraft())) * lineHeight()) +
            2,
          flexGrow: 0,
          flexShrink: 0,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius + 1,
          backgroundColor: colors().bg,
          overflow: "hidden",
        }}
        focusVisibleStyle={{ outlineWidth: 2, outlineColor: colors().blue }}
      >
        <View
          role="table"
          onMouseEnter={() => tableHovered.set(true)}
          onMouseLeave={() => tableHovered.set(false)}
          testID={prefix + "-parameter-table"}
          accessibilityLabel={
            body
              ? multipart
                ? "multipart 参数"
                : "URLencoded 参数"
              : label + " 参数"
          }
          style={{ width: tableWidth() }}
        >
          <View
            role="row"
            style={{
              ...row,
              height: headerHeight(),
              backgroundImage: colors().headerFill,
              borderBottomWidth:
                rows().length > 0 || showDraft() || emptyPath() ? 1 : 0,
              borderColor: colors().line,
            }}
          >
            <If when={showSelection()}>{() => <FormCell first compact heading width={selectionWidth()}>
              <View style={{ width: dragSlotWidth, flexShrink: 0 }} />
              <View
                style={{
                  width: checkSlotWidth,
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {check(
                  !bodyDraftUsesAdd && all().disabled && showDraft()
                    ? pendingEntry().enabled !== false
                    : all().checked,
                  all().indeterminate,
                  !!response() || path || (all().disabled && (bodyDraftUsesAdd || !showDraft())),
                  provisional()
                    ? "启用待命名 Query 参数（表头）"
                    : body
                      ? "启用全部表单参数"
                      : "启用全部 " + label + " 参数",
                  () => {
                    if (!bodyDraftUsesAdd && all().disabled)
                      replace(rows().length, {
                        ...pendingEntry(),
                        enabled: pendingEntry().enabled === false,
                      });
                    else
                      write(
                        rows().map((v) => ({ ...v, enabled: !all().checked })),
                      );
                  },
                  scoped() ? "global-parameter-check-all" : undefined,
                )}
              </View>
            </FormCell>}</If>
            <FormCell first={!showSelection()} heading width={keyWidth()}>
              <Label
                size={12}
                color={colors().muted}
                style={{ flex: 1, fontWeight: "500" }}
              >
                参数名
              </Label>
              <If when={query && (!scoped() || !!scoped()?.queryEqual)}>
                {() => (
                  <Button
                    id={prefix + "-empty-value-equals"}
                    title="空值 Query 参数添加等号"
                    description={caption(
                      scoped()
                        ? "继承的全局 Query 参数值为空时添加等号"
                        : "参数值为空时自动添加等号",
                    )}
                    label="="
                    size={12}
                    pressed={addsQueryEqual()}
                    selected={addsQueryEqual()}
                    style={{ ...actionStyle, width: 20, height: 20 }}
                    onPress={() => {
                      const setting = scoped()?.queryEqual;
                      if (setting) setting.change(!addsQueryEqual());
                      else w.edit({ queryAddEqual: !addsQueryEqual() });
                    }}
                  />
                )}
              </If>
            </FormCell>
            <FormCell heading width={valueWidth()}>
              <Label
                size={12}
                color={colors().muted}
                style={{ fontWeight: "500" }}
              >
                参数值
              </Label>
            </FormCell>
            <If when={showMedia()}>
              {() => (
                <FormCell heading width={mediaWidth()}>
                  <Label
                    size={12}
                    color={colors().muted}
                    style={{ fontWeight: "500" }}
                  >
                    内容类型
                  </Label>
                </FormCell>
              )}
            </If>
            <FormCell heading width={detailWidth()}>
              <View style={{ flex: 1 }}>
                <If when={columnVisible("description")}>
                  {() => (
                    <Label
                      size={12}
                      color={colors().muted}
                      style={{ fontWeight: "500" }}
                    >
                      描述
                    </Label>
                  )}
                </If>
              </View>
              <If when={!response() && !withoutDraft()}>{() => <FormActions visible={tableHovered() || columnsOpen()}>
                <Button
                  id={prefix + "-complete"}
                  title="批量补全"
                  tooltip="批量编辑参数"
                  label="批量补全"
                  size={11}
                  color={colors().muted}
                  style={{ height: 26, paddingHorizontal: 4 }}
                  onPress={() => command.set({ mode: "bulk" })}
                />
                <DropdownPopover
                  open={columnsOpen()}
                  onOpenChange={(e) => columnsOpen.set(e.open)}
                  align="end"
                  popupStyle={{ width: 224, padding: 10, gap: 6 }}
                  trigger={
                    <Button
                      id="request-form-columns"
                      title="显示列"
                      icon="more"
                      size={13}
                      style={actionStyle}
                      expanded={columnsOpen()}
                    />
                  }
                >
                  <Label size={12} color={colors().muted}>
                    显示列
                  </Label>
                  <Each
                    of={multipart ? formColumns : formColumns.slice(0, 2)}
                    key={(column) => column[0]}
                  >
                    {(column) => (
                      <View
                        style={{
                          ...row,
                          justifyContent: "space-between",
                          height: 24,
                        }}
                      >
                        <Label size={12}>{column()[1]}</Label>
                        <Toggle
                          id={"request-form-column-" + column()[0]}
                          label={column()[1]}
                          compact
                          checked={columnVisible(column()[0])}
                          change={(visible) =>
                            w.act(() =>
                              w.prefer(
                                columnKey(column()[0]),
                                visible ? null : "hidden",
                              ),
                            )
                          }
                        />
                      </View>
                    )}
                  </Each>
                  <Button
                    id={prefix + "-import"}
                    label="追加参数…"
                    outline
                    onPress={() => {
                      columnsOpen.set(false);
                      command.set({ mode: "import" });
                    }}
                  />
                </DropdownPopover>
                <Button
                  id={prefix + "-convert"}
                  label="智能转换"
                  size={11}
                  color={colors().muted}
                  style={{ height: 26, paddingHorizontal: 4 }}
                  onPress={() => command.set({ mode: "convert" })}
                />
              </FormActions>}</If>
            </FormCell>
          </View>
          <Each
            of={Array.from(
              { length: rows().length + Number(showDraft()) },
              (_, i) => i,
            )}
            key={(i) => i}
          >
            {(pos) => {
              const i = () => pos(),
                pending = () => i() === rows().length,
                entry = () => entryAt(i());
              const file = () => body && !scoped() && formFileRepresentation(entry());
              const patch = (fields: RecordData) =>
                replace(i(), { ...entry(), ...fields });
              const define = (fields: RecordData) => {
                const next = { ...entry(), ...fields };
                if (body) delete next.schemaDefined;
                replace(i(), next);
              };
              const fieldType = () =>
                file()
                  ? "file"
                  : entry().schema === undefined
                    ? "string"
                    : modelType(entry().schema);
              const editedName = signal(false);
              const queryType = () =>
                !query || pending()
                  ? fieldType()
                  : designQueryMetadata(entry())?.type;
              const suggested = () => query && pending() && provisional();
              const linked = () => fixedPathNames().has(entry().key);
              const generated = () => linked() && w.linkedPath(w.current()!, entry());
              const responseRef = () => !!response() && !!entry().responseHeader?.$ref;
              const complexHeader = () => !!response() && (responseRef() || !!entry().responseHeader?.content);
              const editableExample = () => !readOnly() && !complexHeader() && (!response() || entry().responseHeader?.example === undefined || typeof entry().responseHeader.example === "string");
              const fieldId = (field: string) => response() && pending()
                ? "response-header-" + ({ key: "name", value: "example" }[field] ?? field)
                : prefix + "-" + field + "-" + i();
              const requiredTitle = () =>
                suggested()
                  ? "待命名 Query 参数必填"
                  : query
                    ? "Query 参数必填"
                    : entry().required
                      ? "设为选填"
                      : "设为必填";
              const more = signal(false);
              const hovered = signal(false),
                gripHovered = signal(false),
                dynamicOpen = signal(false),
                libraryOpen = signal(false);
              const highlighted = () =>
                hovered() || dynamicOpen() || libraryOpen() || more();
              const displacement = createAnimatedValue(0);
              const settling = signal(false);
              let valueFocused = false;
              let valueSelection:
                | { entry: RecordData; start: number; end: number }
                | undefined;
              const canDrag = () => !readOnly() && !pending() && rows().length > 1;
              const isDragging = () => !pending() && dragState()?.from === i();
              const isAnyDragging = () => dragState() !== null;
              const neighborShift = () => {
                const active = dragState();
                if (!active || pending() || active.from === i()) return 0;
                const at = i();
                if (active.from < at && at <= active.to) return -lineHeight();
                if (active.to <= at && at < active.from) return lineHeight();
                return 0;
              };
              const targetFor = (from: number, distance: number) =>
                Math.max(
                  0,
                  Math.min(
                    rows().length - 1,
                    from + Math.round(distance / lineHeight()),
                  ),
                );
              function trackDrag(
                token: number,
                from: number,
                startScroll: number,
              ) {
                dragFrame = requestAnimationFrame(async () => {
                  const dy = await displacement.getValue();
                  const active = dragState();
                  if (token !== dragSequence || !active || active.from !== from)
                    return;
                  const distance = dy + verticalOffset - startScroll;
                  const nextTo = targetFor(from, distance);
                  if (active.to !== nextTo) {
                    dragState.set({ ...active, to: nextTo });
                  }
                  trackDrag(token, from, startScroll);
                });
              }
              effect(() => {
                const landed = settledRow();
                if (!landed || landed.index !== i() || pending()) return;
                if (reduceAppMotion() || Math.abs(landed.offset) < 1) {
                  displacement.set(0);
                  settledRow.set(null);
                  return;
                }
                const token = landed.token;
                settling.set(true);
                displacement.set(landed.offset);
                void displacement
                  .timing(0, { duration: 150, easing: "easeOut" })
                  .then(() => {
                    if (settledRow()?.token === token) settledRow.set(null);
                    settling.set(false);
                  });
              });
              return (
                <View
                  role="row"
                  onContextMenu={() => !pending() && more.set(true)}
                  testID={prefix + "-row-" + i()}
                  onMouseEnter={() => hovered.set(true)}
                  onMouseLeave={() => hovered.set(false)}
                  style={{
                    ...row,
                    height: lineHeight(),
                    borderTopWidth: isDragging() ? 1 : 0,
                    borderBottomWidth:
                      pending() || (!showDraft() && i() === rows().length - 1)
                        ? 0
                        : 1,
                    borderColor: isDragging()
                      ? colors().blue + "70"
                      : colors().line,
                    transform: [
                      {
                        translateY:
                          isDragging() || settling()
                            ? displacement
                            : neighborShift(),
                      },
                    ],
                    transitionProperty:
                      !reduceAppMotion() && isAnyDragging() && !isDragging()
                        ? "transform"
                        : reduceAppMotion()
                          ? "none"
                          : "background-color",
                    transitionDuration:
                      !reduceAppMotion() && isAnyDragging() && !isDragging()
                        ? 180
                        : 120,
                    transitionTimingFunction:
                      !reduceAppMotion() && isAnyDragging() && !isDragging()
                        ? "cubic-bezier(0.2, 0.9, 0.3, 1)"
                        : "ease",
                    boxShadow: isDragging() ? colors().cardShadow : undefined,
                    zIndex: isDragging() ? 10 : settling() ? 5 : 0,
                    backgroundColor: isDragging()
                      ? colors().surface
                      : hovered() && !isAnyDragging()
                        ? colors().tableHover
                        : colors().bg,
                  }}
                >
                  <If when={showSelection()}>{() => <FormCell first compact width={selectionWidth()}>
                    <If
                      when={pending()}
                      else={
                        <>
                          <DropdownContextMenu
                            open={more()}
                            onOpenChange={(event) => more.set(event.open)}
                            popupStyle={{ width: 158 }}
                            trigger={
                              <View
                                testID={prefix + "-grip-" + i()}
                                accessibilityLabel="拖动排序表单参数"
                                focusable
                                pan={
                                  canDrag() ? { y: displacement } : undefined
                                }
                                panActivation={{
                                  activeOffsetY: 4,
                                  failOffsetX: 16,
                                }}
                                onMouseEnter={() => gripHovered.set(true)}
                                onMouseLeave={() => gripHovered.set(false)}
                                onPanStart={() => {
                                  const from = i();
                                  const token = ++dragSequence;
                                  if (dragFrame !== undefined)
                                    cancelAnimationFrame(dragFrame);
                                  settledRow.set(null);
                                  dragState.set({
                                    from,
                                    to: from,
                                    rows: rows(),
                                    startScroll: verticalOffset,
                                  });
                                  trackDrag(token, from, verticalOffset);
                                }}
                                onPanEnd={(e) => {
                                  if (dragFrame !== undefined)
                                    cancelAnimationFrame(dragFrame);
                                  dragFrame = undefined;
                                  const token = ++dragSequence;
                                  const active = dragState();
                                  const from = i();
                                  dragState.set(null);
                                  if (
                                    e.cancelled ||
                                    !active ||
                                    active.rows !== rows()
                                  ) {
                                    if (!reduceAppMotion()) {
                                      settling.set(true);
                                      void displacement
                                        .timing(0, {
                                          duration: 150,
                                          easing: "easeOut",
                                        })
                                        .then(() => settling.set(false));
                                    } else {
                                      displacement.set(0);
                                    }
                                    return;
                                  }
                                  const distance =
                                    e.translation.y +
                                    verticalOffset -
                                    active.startScroll;
                                  const target = targetFor(from, distance);
                                  if (target !== from) {
                                    const remainder =
                                      distance - (target - from) * lineHeight();
                                    displacement.set(0);
                                    moveRow(from, target);
                                    if (
                                      !reduceAppMotion() &&
                                      Math.abs(remainder) >= 1
                                    ) {
                                      settledRow.set({
                                        index: target,
                                        offset: remainder,
                                        token,
                                      });
                                    }
                                  } else if (!reduceAppMotion()) {
                                    settling.set(true);
                                    void displacement
                                      .timing(0, {
                                        duration: 150,
                                        easing: "easeOut",
                                      })
                                      .then(() => settling.set(false));
                                  } else {
                                    displacement.set(0);
                                  }
                                }}
                                style={{
                                  width: dragSlotWidth,
                                  height: 26,
                                  borderRadius: 4,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  flexShrink: 0,
                                  backgroundColor: isDragging()
                                    ? colors().soft
                                    : gripHovered() && canDrag()
                                      ? colors().hover
                                      : "transparent",
                                  opacity:
                                    canDrag() && (highlighted() || isDragging())
                                      ? gripHovered() || isDragging()
                                        ? 1
                                        : 0.72
                                      : 0,
                                  cursor: canDrag()
                                    ? isDragging()
                                      ? "grabbing"
                                      : "grab"
                                    : "default",
                                  transitionProperty: reduceAppMotion()
                                    ? "none"
                                    : "opacity, background-color",
                                  transitionDuration: reduceAppMotion() ? 0 : 130,
                                }}
                              >
                                <DragHandle
                                  color={
                                    isDragging()
                                      ? colors().blue
                                      : gripHovered()
                                        ? colors().secondary
                                        : colors().muted
                                  }
                                />
                              </View>
                            }
                          >
                            <DropdownItem
                              {...rowMenuStyle()}
                              accessibilityLabel="上移"
                              disabled={i() === 0}
                              onSelect={() => moveRow(i(), i() - 1)}
                            >
                              <Label>上移</Label>
                            </DropdownItem>
                            <DropdownItem
                              {...rowMenuStyle()}
                              accessibilityLabel="下移"
                              disabled={i() === rows().length - 1}
                              onSelect={() => moveRow(i(), i() + 1)}
                            >
                              <Label>下移</Label>
                            </DropdownItem>
                            <DropdownItem
                              {...rowMenuStyle()}
                              accessibilityLabel={
                                "定义参数 " + (entry().key || i() + 1)
                              }
                              disabled={!!scoped()?.folder || (!!response() && !response()?.editDefinition)}
                              onSelect={() => response() ? response()?.editDefinition?.(entry().key) : open("define", i())}
                            >
                              <Label>定义参数</Label>
                            </DropdownItem>
                            <DropdownItem
                              {...rowMenuStyle()}
                              accessibilityLabel={
                                "为参数 " + (i() + 1) + " 选择字典项"
                              }
                              disabled={!!response() || linked()}
                              onSelect={() => open("choose", i())}
                            >
                              <Label>应用字典参数</Label>
                            </DropdownItem>
                          </DropdownContextMenu>
                          <View
                            style={{
                              width: checkSlotWidth,
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                            }}
                          >
                            {check(
                              entry().enabled !== false,
                              false,
                              !!response() || generated(),
                              "启用参数",
                              () =>
                                patch({ enabled: entry().enabled === false }),
                              scoped() ? fieldId("enable") : undefined,
                            )}
                          </View>
                        </>
                      }
                    >
                      {() => (
                        <>
                          <View
                            style={{ width: dragSlotWidth, flexShrink: 0 }}
                          />
                          <View
                            style={{
                              width: checkSlotWidth,
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                            }}
                          >
                            <If
                              when={!bodyDraftUsesAdd}
                              else={
                                <Button
                                  icon="add"
                                  size={14}
                                  title={"添加" + label + "参数"}
                                  color={colors().muted}
                                  style={{
                                    height: 24,
                                    width: 24,
                                    paddingHorizontal: 0,
                                  }}
                                  onPress={add}
                                />
                              }
                            >
                              {() =>
                                check(
                                  entry().enabled !== false,
                                  false,
                                  !!response(),
                                  suggested()
                                    ? "启用待命名 Query 参数"
                                    : "启用新 " + label + " 参数",
                                  () =>
                                    patch({
                                      enabled: entry().enabled === false,
                                    }),
                                  scoped() ? fieldId("enable") : undefined,
                                )
                              }
                            </If>
                          </View>
                        </>
                      )}
                    </If>
                  </FormCell>}</If>
                  <FormCell
                    first={!showSelection()}
                    width={keyWidth()}
                    id={prefix + "-name-cell-" + i()}
                    editing
                  >
                    <If when={!!response() || linked()} else={<FormNameInput
                      w={w}
                      id={prefix + "-key-" + i()}
                      label={
                        !body && pending() ? "新" + label + "参数名" : "参数名"
                      }
                      placeholder={pending() ? "参数名" : undefined}
                      presets={header ? headerNames : undefined}
                      maxLength={scoped() ? 200 : undefined}
                      bind={(v) => refs.set(i(), v)}
                      value={String(entry().key ?? "")}
                      change={(v) => {
                        editedName.set(true);
                        name(i(), v);
                      }}
                      blur={() => {
                        if (!scoped() && !design && query && editedName() && !pending()) {
                          const description = builtinParameterDescription(
                            w.project(),
                            entry(),
                          );
                          if (description) patch({ description });
                        }
                        editedName.set(false);
                      }}
                      style={fieldStyle}
                      browse={() => command.set({ mode: "dictionary" })}
                    />}>
                      {() => <Field
                        id={fieldId("key")}
                        label={pending() ? "响应头名称" : "参数名"}
                        disabled={linked() || readOnly() || (!pending() && !response()?.plain)}
                        cell
                        value={String(entry().key ?? "")}
                        change={(value) => name(i(), value)}
                        style={fieldStyle}
                      />}
                    </If>
                    <If when={columnVisible("type")}>
                      {() => (
                        <>
                          <Choice
                            label={
                              suggested()
                                ? "待命名 Query 参数类型"
                                : query
                                  ? "Query 参数类型"
                                  : "字段类型"
                            }
                            id={prefix + "-type-" + i()}
                            disabled={readOnly() || !!response()?.plain || (query && !queryType()) || generated() || complexHeader() || (path && !!entry().pathSerialization)}
                            value={fieldType()}
                            options={[
                              ...(multipart || file()
                                ? [
                                    {
                                      value: "file",
                                      label: "file",
                                      disabled: !multipart,
                                    },
                                  ]
                                : []),
                              ...fieldTypes().map((type) => ({
                                value: type,
                                label: type,
                              })),
                              ...(!file() && !fieldTypes().includes(fieldType())
                                ? [
                                    {
                                      value: fieldType(),
                                      label: fieldType(),
                                    },
                                  ]
                                : []),
                            ]}
                            valueColor={formTypeColor}
                            cell
                            popupMinWidth={148}
                            style={{
                              width: 78,
                              flexShrink: 0,
                              height: "100%",
                            }}
                            change={(type) =>
                              w.act(() => {
                                if (type === fieldType()) return;
                                if (scoped()?.folder) {
                                  define({ schema: type === "string" ? undefined : { type } });
                                  return;
                                }
                                if (query && !pending()) {
                                  const schema = prepareDesignQueryType(
                                    entry(),
                                    type,
                                  );
                                  if (schema) define({ schema });
                                  return;
                                }
                                if (type === "file")
                                  return files.change(i(), "file");
                                if (file())
                                  return files.change(i(), "text", (next) => {
                                    if (
                                      type === "string" &&
                                      next.schema === undefined
                                    )
                                      return next;
                                    delete next.schemaDefined;
                                    return {
                                      ...next,
                                      schema: changeMockFieldType(
                                        next.schema ?? {},
                                        type,
                                      ),
                                    };
                                  });
                                define({
                                  schema: changeMockFieldType(
                                    entry().schema ?? {},
                                    type,
                                  ),
                                });
                              })
                            }
                          />
                          <FormActions visible={highlighted()}>
                            <If
                              when={body && !scoped()?.folder}
                              else={
                                <Button
                                  title={"定义参数 " + (entry().key || i() + 1)}
                                  icon="field-settings"
                                  size={13}
                                  style={actionStyle}
                                  disabled={!!scoped()?.folder || (!!response() && (pending() || !response()?.editDefinition))}
                                  onPress={() => response() ? response()?.editDefinition?.(entry().key) : open("define", i())}
                                />
                              }
                            >
                              {() => (
                                <MockFieldSettings
                                  id={String(i())}
                                  formField={file() ? "file" : "text"}
                                  node={entry().schema ?? { type: "string" }}
                                  required={entry().required === true}
                                  property
                                  functions={w.project()?.settings?.functions}
                                  apply={(schema, required) =>
                                    define({ schema, required })
                                  }
                                />
                              )}
                            </If>
                          </FormActions>
                          <Button
                            id={prefix + "-required-" + i()}
                            title={requiredTitle()}
                            tooltip={entry().required ? "设为选填" : "设为必填"}
                            label="*"
                            size={15}
                            selected={entry().required === true}
                            pressed={entry().required === true}
                            disabled={readOnly() || !!response()?.plain || generated() || responseRef()}
                            color={
                              entry().required
                                ? formTypeColor("string")
                                : colors().muted
                            }
                            style={actionStyle}
                            onPress={() =>
                              define({
                                required: entry().required !== true,
                              })
                            }
                          />
                        </>
                      )}
                    </If>
                  </FormCell>
                  <FormCell
                    width={valueWidth()}
                    id={prefix + "-value-cell-" + i()}
                    editing={!file()}
                  >
                    <If
                      when={file()}
                      else={
                        <Field
                          id={fieldId("value")}
                          label={
                            !body && pending()
                              ? "新" + label + "参数值"
                              : "参数值"
                          }
                          cell
                          disabled={!editableExample()}
                          value={file() ? "" : String(entry().value ?? "")}
                          change={(value) => {
                            if (!file()) patch({ value });
                          }}
                          focus={() => {
                            valueFocused = true;
                          }}
                          blur={() => {
                            valueFocused = false;
                          }}
                          selection={(start, end) => {
                            if (valueFocused)
                              valueSelection = {
                                entry: entry(),
                                start,
                                end,
                              };
                          }}
                          revealStart
                          style={fieldStyle}
                        />
                      }
                    >
                      {() => (
                        <If
                          when={multipart && entry().type === "file"}
                          else={
                            <Label color={colors().muted} style={{ flex: 1 }}>
                              请切换为文本后编辑参数值
                            </Label>
                          }
                        >
                          {() => (
                            <Button
                              id={prefix + "-file-" + i()}
                              title="选择参数文件"
                              label={entry().filename || "请选择文件"}
                              color={colors().muted}
                              style={{
                                flex: 1,
                                minWidth: 0,
                                height: 28,
                                paddingHorizontal: 1,
                                justifyContent: "flex-start",
                              }}
                              onPress={() => w.act(() => files.pick(i()))}
                            />
                          )}
                        </If>
                      )}
                    </If>
                    <If when={!response() && !scoped()?.folder}>{() => <FormActions visible={highlighted() || !!entry().dynamic}>
                      <FormDynamicPopover
                        w={w}
                        id={prefix + "-dynamic-" + i()}
                        index={i()}
                        entry={entry()}
                        template={rowTemplate()}
                        insert={body}
                        range={() =>
                          valueSelection?.entry === entry()
                            ? valueSelection
                            : undefined
                        }
                        openChange={dynamicOpen.set}
                        apply={(initial, next) =>
                          applyToRow(i(), initial, next)
                        }
                      />
                    </FormActions>}</If>
                  </FormCell>
                  <If when={showMedia()}>
                    {() => {
                      const media = () => partMedia(entry());
                      const standard = () =>
                        partMediaPresets.some(
                          (option) => option.value === media(),
                        );
                      return (
                        <FormCell width={mediaWidth()} editing>
                          <Choice
                            id={prefix + "-media-" + i()}
                            label="内容类型"
                            value={media()}
                            cell
                            popupMinWidth={215}
                            options={[
                              ...partMediaPresets,
                              ...(!standard() && media() !== customPartMedia
                                ? [{ value: media(), label: media() }]
                                : []),
                              {
                                value: customPartMedia,
                                label: "自定义内容类型…",
                              },
                            ]}
                            style={{ flex: 1, minWidth: 0, height: "100%" }}
                            change={(value) =>
                              w.act(() =>
                                value === customPartMedia
                                  ? open("media", i())
                                  : replace(i(), withPartMedia(entry(), value)),
                              )
                            }
                          />
                        </FormCell>
                      );
                    }}
                  </If>
                  <FormCell width={detailWidth()} editing>
                    <If
                      when={columnVisible("description")}
                      else={<View style={{ flex: 1 }} />}
                    >
                      {() => (
                        <Field
                          id={fieldId("description")}
                          label={
                            !body && pending()
                              ? "新" + label + "参数描述"
                              : "描述"
                          }
                          cell
                          maxLength={scoped() ? 10000 : undefined}
                          disabled={readOnly() || !!response()?.plain || responseRef()}
                          value={String(entry().description ?? "")}
                          change={(description) => patch({ description })}
                          revealStart
                          style={fieldStyle}
                        />
                      )}
                    </If>
                    <FormActions
                      visible={highlighted() || (!design && (!body || !!scoped()) && pending())}
                    >
                      <If when={(!body || !!scoped()) && pending()}>
                        {() => (
                          <Button
                            title="从字典添加"
                            icon="dictionary-add"
                            size={13}
                            style={actionStyle}
                            onPress={() => open("choose", i())}
                          />
                        )}
                      </If>
                      <If when={!response() && columnVisible("description")}>
                        {() => (
                          <DictionaryLibraryMenu
                            id={prefix + "-description-library-entry-" + i()}
                            open={libraryOpen()}
                            openChange={libraryOpen.set}
                            select={() => {
                              libraryOpen.set(false);
                              open("description", i());
                            }}
                            trigger={
                              <Button
                                title="从字典库选取描述"
                                id={prefix + "-description-library-" + i()}
                                icon="field-desc"
                                size={13}
                                color={colors().muted}
                                expanded={libraryOpen()}
                                style={actionStyle}
                              />
                            }
                          />
                        )}
                      </If>
                      <If when={!readOnly()}>{() => <Button
                        id={prefix + "-delete-" + i()}
                        title="删除参数"
                        disabled={linked()}
                        icon="delete"
                        size={13}
                        color={colors().muted}
                        style={actionStyle}
                        onPress={() => remove(i())}
                      />}</If>
                    </FormActions>
                  </FormCell>
                </View>
              );
            }}
          </Each>
          <If when={emptyPath()}>
            {() => (
              <View
                testID={prefix + "-empty-guidance"}
                style={{
                  width: viewport() > 2 ? Math.min(tableWidth(), viewport() - 2) : undefined,
                  minHeight: emptyPathHeight(),
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  backgroundColor: colors().bg,
                }}
              >
                <View style={{ ...row, gap: 6 }}>
                  <Glyph name="info" size={14} color={colors().muted} />
                  <Label size={13} color={colors().secondary} style={{ fontWeight: "500" }}>
                    {caption("暂无路径参数")}
                  </Label>
                </View>
                <Label size={12} wrap color={colors().muted} style={{ textAlign: "center" }}>
                  {caption("在请求地址中使用 {id} 或 :id（如 /users/{id}），系统将自动解析到此处")}
                </Label>
              </View>
            )}
          </If>
        </View>
      </Scroll>
      {p.footer}
      <If when={canAppend() && ((!withoutDraft() && !draftShown()) || !!scoped()?.focusAdd)}>
        {() => (
          <Button
            id="request-form-add-row"
            label="＋ 添加参数"
            outline
            style={{ alignSelf: "flex-start" }}
            onPress={() => {
              draftShown.set(true);
              requestAnimationFrame(add);
            }}
          />
        )}
      </If>
      <If when={provisional() && changedProvisionalQuery(w.queryOptions())}>
        {() => (
          <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
            <Label wrap color={colors().muted} style={{ flex: 1 }}>
              待命名 Query 参数选项尚未加入接口，填写参数名后才能保存。
            </Label>
            <Button
              label="重置待命名选项"
              onPress={() => {
                w.queryOptions.set({ ...provisionalQueryDefaults });
                add();
              }}
            />
          </View>
        )}
      </If>
      <If when={body && !scoped()}>
        {() => (
          <Button
            id="generate-form-body"
            label="基于数据结构生成 JSON"
            size={11}
            color={colors().muted}
            style={{ alignSelf: "flex-start" }}
            onPress={() => w.act(w.generateBody)}
          />
        )}
      </If>
    </View>
  );
  return (
    <>
      {design || scoped() ? (
        table
      ) : (
        <Scroll
          style={{ flex: 1 }}
          onScroll={(e) => {
            verticalOffset = e.offset.y;
          }}
        >
          <View style={{ paddingTop: 10, paddingBottom: 12, minWidth: 0 }}>
            {table}
          </View>
        </Scroll>
      )}
      <Each of={command() ? [command()!] : []} key={(active) => active.mode}>
        {(active) => renderDialog(active())}
      </Each>
    </>
  );
}
