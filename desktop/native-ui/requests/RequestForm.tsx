import { createRowDragMotion, rowPanActivation } from "../row-drag";
import { cornerRadius } from "../../../src/shared/workbench-geometry.js";
import {
  Scroll,
  View,
  cleanup,
  computed,
  effect,
  signal,
  type JSX,
  type ScrollRef,
} from "nsh";
import { reduceAppMotion } from "../Motion";
import {
  multipartSelection,
  debugPairFromKey,
  headerNames,
  newMultipartTextRow,
} from "../../../src/shared/debug-pair-model.js";
import {
  changedProvisionalQuery,
  designQueryMetadata,
  queryTypeSchema,
  prepareDesignQueryType,
  provisionalQueryDefaults,
} from "../../../src/shared/design-query-model.js";
import { builtinParameterDescription } from "../../../src/shared/dictionary-parameter-model.js";
import { designResponseHeaderRows } from "../../../src/shared/design-response-model.js";
import { boundDesignPathNames, usesDesignPathDraft } from "../../../src/shared/design-path-model.js";
import { folderDisplayPath } from "../../../src/shared/folder-tree.js";
import { requestParameterInheritance } from "../../../src/shared/parameter-inheritance.js";
import { directoryParameterTypes } from "../../../src/shared/global-parameters.js";
import { apipostFunctionSourceGroups } from "../../../src/shared/apipost-function-template.js";
import { formFileRepresentation } from "../../../src/shared/form-field-types.js";
import {
  iconSize,
  Check,
  Button,
  Choice,
  compactIcons,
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
} from "../controls";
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
} from "../DebugFormOptions";
import { formFileControls } from "../form-files";
import { formSchemaTypes, formTypeColor } from "../form-presentation";
import { FormDynamicPopover } from "../FormDynamicPopover";
import { FormBulkEditor } from "../FormBulkEditor";
import { FormCodeDialog } from "../FormCodeDialog";
import { DictionaryWorkspace } from "../DictionaryWorkspace";
import {
  MockFieldSettings,
  changeMockFieldType,
  modelType,
} from "../MockSchemaField";
import { PairDialog } from "../PairCommands";
import { LiteralQuery } from "../LiteralQuery";
import { PublicParameterTable } from "../PublicParameterTable";
import { tableColumn } from "../theme";
import { FormCell } from "../components/FormCell";
import type { RecordData, Workspace } from "../workspace";

const fieldStyle = {
  ...tableColumn,
  height: "100%" as const,
  backgroundColor: "transparent",
};
const actionStyle = {
  width: 24,
  height: 26,
  paddingHorizontal: 0,
  borderRadius: cornerRadius,
};
const dragSlotWidth = 18;
const selectionColumnWidth = 38;
type Group = "form" | "headers" | "query" | "path" | "cookies";
type ResponseHeaderSource = {
  rows: RecordData[];
  draft: RecordData;
  changeDraft: (row: RecordData) => void;
  write: (rows: RecordData[]) => void;
  editDefinition?: (name: string) => void;
};
type ScopedParameterSource = {
  kind: string;
  prefix?: string;
  tableId?: string;
  transient?: boolean;
  formBodyType?: string;
  heading?: string;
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

export function RequestForm(p: { w: Workspace; group?: Group; embedded?: boolean }) {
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
      {() => <FormTable w={w} group={group()} embedded={p.embedded} />}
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
      group={p.source.kind === "query" || p.source.kind === "form" || p.source.kind === "cookies" || p.source.kind === "path" ? p.source.kind : "headers"}
      scoped={p.source}
    />
  );
}

// Previews own their rows. The table and its dialogs use the same write path
// as ordinary parameters, without falling through to the active request.
export function ParameterDraftTable(p: {
  w: Workspace;
  prefix: string;
  tableId?: string;
  initial: RecordData[];
  change?: (rows: RecordData[], previous: RecordData[]) => void;
}) {
  const rows = signal(p.initial);
  function write(next: RecordData[]) {
    const previous = rows();
    rows.set(next);
    p.change?.(next, previous);
  }
  return (
    <ScopedRequestForm w={p.w} source={{
      kind: "parameters", prefix: p.prefix, tableId: p.tableId,
      transient: true, rows: rows(), write,
    }} />
  );
}

export function MockHeaderForm(p: {
  w: Workspace;
  value: RecordData;
  change?: (headers: RecordData) => void;
}) {
  const projectRows = () => p.change
    ? Object.entries(p.value).map(([key, value]) => ({ key, value: String(value) }))
    : designResponseHeaderRows({ headers: Object.fromEntries(
        Object.entries(p.value).map(([key, value]) => [key, typeof value === "string" ? { example: value } : value]),
      ) });
  const rows = signal<RecordData[]>(projectRows());
  let published: RecordData | undefined;
  effect(() => {
    if (p.value !== published) rows.set(projectRows());
  });
  function write(next: RecordData[]) {
    rows.set(next);
    if (!p.change) return;
    const headers = Object.fromEntries(next.filter((item) => item.key.trim() && item.enabled !== false)
      .map((item) => [item.key, item.value]));
    published = headers;
    p.change(headers);
  }
  return <ScopedRequestForm w={p.w} source={{
    kind: "headers", prefix: "response-header", transient: true, rows: rows(), write,
  }} />;
}

function FormTable(p: { w: Workspace; group: Group; response?: ResponseHeaderSource; scoped?: ScopedParameterSource; embedded?: boolean }) {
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
  const urlPath = () => !scoped() && path && usesDesignPathDraft(w.project(), w.current());
  const fixedPathNames = computed(() => path && !scoped() ? boundDesignPathNames(w.project(), w.current()) : new Set<string>());
  const withoutDraft = () => !scoped() && path && (design || urlPath());
  const parameter = body ? "body" : group;
  const label = group === "cookies" ? "Cookie" : body ? "表单" : query ? "Query" : path ? "Path" : "Header";
  const prefix = scoped() ? scoped()!.prefix || "global-param" : response() ? "response-header" : path ? "design-path" : (design && !body ? "design-" : "debug-") + group;
  const emptyRows: RecordData[] = [];
  const fileForm = body && (!scoped() || !!scoped()?.formBodyType);
  const multipart = fileForm && (scoped()?.formBodyType ?? bodyType) === "form-data";
  // Folder and OpenAPI header formats only store a subset of the editor fields.
  // Retain the rest while editing, resetting when the underlying rows change.
  const local = signal<{ saved: RecordData[]; edited: RecordData[] }>();
  const sourceRows = (): RecordData[] => scoped()?.rows ?? response()?.rows ?? w.current()?.[group] ?? emptyRows;
  const rows = (): RecordData[] => {
    const source = sourceRows();
    if (local()?.saved === source) return local()!.edited;
    return source.length ? source : emptyRows;
  };
  const newRow = (): RecordData =>
    fileForm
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
    files = formFileControls(w, { read: blank, write: blank.set }, scoped() ? {
      bodyType: scoped()!.formBodyType || "",
      read: (index) => entryAt(index),
      write: replace,
    } : undefined);
  const pendingEntry = computed(() => {
    if (response()) return response()!.draft;
    if (!provisional()) return blank();
    const { type, ...options } = w.queryOptions();
    return { ...blank(), ...options, schema: queryTypeSchema(type) };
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
  const hoveredRow = signal<number | null>(null);
  const menuRow = signal<number | null>(null);
  const popoverRow = signal<number | null>(null);
  const settlingIndex = signal<number | null>(null);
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
  const motions = new Map<number, ReturnType<typeof createRowDragMotion>>();
  const rowMotion = (index: number) => {
    let m = motions.get(index);
    if (!m) {
      m = createRowDragMotion();
      motions.set(index, m);
    }
    return m;
  };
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
  const limited = () => !!scoped() && !scoped()?.transient;
  const canAppend = () => !limited() || rows().length < 100;
  const showDraft = () => canAppend() && draftShown() && !withoutDraft();
  const emptyPath = () => path && rows().length === 0 && !showDraft();
  const emptyPathHeight = () => Math.max(82, points(58) + 24);
  const showSelection = () => (!path || rows().length > 0 || showDraft());
  const gutterWidth = () => (showSelection() ? dragSlotWidth : 0);
  const selectionWidth = () => showSelection() ? selectionColumnWidth : 0;
  const rowMenuStyle = () => ({
    style: { paddingHorizontal: 10, paddingVertical: 6 },
  });
  const columnKey = (key: string) => "request-form-column-" + key;
  const columnVisible = (key: string) =>
    w.preferences()[columnKey(key)] !== "hidden";
  const fieldTypes = (): readonly string[] =>
    scoped()?.folder ? directoryParameterTypes : formSchemaTypes;
  // The runtime accepts an Apipost function template only in the group it was written for.
  const rowTemplate = () =>
    !body && limited()
      ? undefined
      : Object.entries(apipostFunctionSourceGroups).find(
          ([, takes]) => takes === (scoped()?.kind ?? group),
        )?.[0];
  const showMedia = () => multipart && columnVisible("media");
  const tableViewport = () => Math.max(0, viewport() - gutterWidth() * 2);
  const tableWidth = () =>
    Math.max(showMedia() ? 820 : scoped() ? 560 : 660, tableViewport() - 2);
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
  const lineHeight = () => Math.max(36, points(27) + 9);
  const isAnyDragging = () => dragState() !== null;
  const neighborShiftFor = (at: number, pending: boolean) => {
    const active = dragState();
    if (!active || pending || active.from === at) return 0;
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
    displacement: ReturnType<typeof createRowDragMotion>["pan"]["y"],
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
      trackDrag(token, from, startScroll, displacement);
    });
  }
  effect(() => {
    const landed = settledRow();
    if (!landed) return;
    const displacement = rowMotion(landed.index).pan.y;
    if (reduceAppMotion() || Math.abs(landed.offset) < 1) {
      displacement.set(0);
      settledRow.set(null);
      settlingIndex.set(null);
      return;
    }
    const token = landed.token;
    settlingIndex.set(landed.index);
    displacement.set(landed.offset);
    void displacement
      .timing(0, { duration: 150, easing: "easeOut" })
      .then(() => {
        if (settledRow()?.token === token) {
          settledRow.set(null);
          settlingIndex.set(null);
        }
      });
  });
  const all = () => multipartSelection(rows());
  function write(form: RecordData[]) {
    if (!owns()) return;
    if (scoped()) {
      if (limited() && form.length > 100) throw Error("每类全局参数最多 100 条");
      if (scoped()?.folder) {
        const saved = form.map(({ key, value, description, enabled, required, schema }) => ({
          key, value,
          ...(description !== undefined && { description }),
          ...(enabled !== undefined && { enabled }),
          ...(required !== undefined && { required }),
          ...(schema?.type && { schema: { type: schema.type } }),
        }));
        scoped()!.write(saved);
        local.set({ saved: sourceRows(), edited: form });
      } else scoped()!.write(form);
    } else if (response()) {
      response()!.write(form);
      local.set({ saved: sourceRows(), edited: form });
    } else w.edit({ [group]: form });
  }
  const entryAt = (index: number) => rows()[index] ?? pendingEntry();
  function replace(index: number, next: RecordData) {
    if (!owns()) return;
    if (response()) {
      if (index === rows().length) response()!.changeDraft(next);
      else write(rows().map((entry, rowIndex) => rowIndex === index ? next : entry));
      return;
    }
    if (index === rows().length) {
      if (provisional())
        w.queryOptions.set({
          type: next.schema === undefined ? "string" : modelType(next.schema),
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
    if (response() || active.mode !== "choose" || index < rows().length || !next.key.trim()) {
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
            preview={(rows, write) => (
              <ScopedRequestForm w={w} source={{
                kind: fileForm ? "form" : "parameters", prefix: "bulk-param", transient: true,
                formBodyType: fileForm ? (scoped()?.formBodyType ?? bodyType) : undefined,
                rows: rows(), write,
              }} />
            )}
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
        const controlled = !!scoped() || !!response() || active.index === rows().length;
        return (
          <PairDialog
            w={w}
            group={group}
            command={{ mode: active.mode, index: active.index }}
            source={controlled
              ? { entry: active.entry, apply: (next) => applyPairCommand(active, next) }
              : undefined}
            close={close}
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
    const max = Math.max(0, tableWidth() - tableViewport() + 2);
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
            embedded={p.embedded}
            system={!!scoped()?.systemHeaders}
          >
            <Each of={[JSON.stringify(inherited())]} key={(snapshot) => snapshot}>
              {() => (
                <ParameterDraftTable
                  w={w}
                  prefix="public-param"
                  tableId="public-parameter-table"
                  initial={inherited().map(({ row: entry, scope }) => ({
                    ...entry,
                    systemKey: scoped()?.systemHeaders ? entry.key : undefined,
                    scopeLabel: scope ? folderDisplayPath(scope, w.project()?.settings) : caption("全局"),
                  }))}
                  change={(next, previous) => {
                    const system = scoped()?.systemHeaders;
                    if (!system) return;
                    for (const entry of next) {
                      const prior = previous.find((v) => v.systemKey === entry.systemKey);
                      if (entry.systemKey && prior && prior.enabled !== entry.enabled)
                        system.toggle({ key: entry.systemKey, enabled: prior.enabled });
                    }
                  }}
                />
              )}
            </Each>
          </PublicParameterTable>
        )}
      </If>
      <compactIcons.Provider value={true}>
      <View
        style={{
          ...row,
          alignItems: "flex-start",
          paddingRight: gutterWidth(),
        }}
      >
        <If when={showSelection()}>
          {() => (
            <View
              style={{
                width: dragSlotWidth,
                flexShrink: 0,
                paddingTop: headerHeight() + 1,
              }}
            >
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
                    entry = () => entryAt(i()),
                    linked = () => fixedPathNames().has(entry().key);
                  const gripHovered = signal(false),
                    gripFocused = signal(false);
                  const canDrag = () => !pending();
                  const isDragging = () => !pending() && dragState()?.from === i();
                  const settling = () => settlingIndex() === i();
                  const motion = rowMotion(pos());
                  const displacement = motion.pan.y;
                  const highlighted = () =>
                    hoveredRow() === i() ||
                    menuRow() === i() ||
                    popoverRow() === i() ||
                    gripHovered() ||
                    gripFocused();
                  return (
                    <View
                      onMouseEnter={() => {
                        hoveredRow.set(i());
                        tableHovered.set(true);
                      }}
                      onMouseLeave={() => {
                        if (hoveredRow() === i()) hoveredRow.set(null);
                      }}
                      style={{
                        height: lineHeight(),
                        alignItems: "center",
                        justifyContent: "center",
                        paddingRight: 2,
                        transform: [
                          {
                            translateY:
                              isDragging() || settling()
                                ? displacement
                                : neighborShiftFor(i(), pending()),
                          },
                        ],
                        transitionProperty:
                          !reduceAppMotion() && isAnyDragging() && !isDragging()
                            ? "transform"
                            : "none",
                        transitionDuration:
                          !reduceAppMotion() && isAnyDragging() && !isDragging()
                            ? 180
                            : 0,
                        transitionTimingFunction: "cubic-bezier(0.2, 0.9, 0.3, 1)",
                        zIndex: isDragging() ? 10 : settling() ? 5 : 0,
                      }}
                    >
                      <DropdownContextMenu
                        open={menuRow() === i()}
                        onOpenChange={(event) => {
                          if (event.open) menuRow.set(i());
                          else if (menuRow() === i()) menuRow.set(null);
                        }}
                        popupStyle={{ width: 158 }}
                        trigger={
                          <View
                            testID={prefix + "-grip-" + i()}
                            accessibilityLabel="拖动排序表单参数"
                            focusable
                            pan={canDrag() ? motion.pan : undefined}
                            panActivation={rowPanActivation}
                            onFocus={() => gripFocused.set(true)}
                            onBlur={() => gripFocused.set(false)}
                            onMouseEnter={() => gripHovered.set(true)}
                            onMouseLeave={() => gripHovered.set(false)}
                            onPanStart={() => {
                              if (!canDrag()) return;
                              const from = i();
                              const token = ++dragSequence;
                              if (dragFrame !== undefined)
                                cancelAnimationFrame(dragFrame);
                              settledRow.set(null);
                              settlingIndex.set(null);
                              dragState.set({
                                from,
                                to: from,
                                rows: rows(),
                                startScroll: verticalOffset,
                              });
                              trackDrag(token, from, verticalOffset, displacement);
                            }}
                            onPanEnd={(e) => {
                              if (dragFrame !== undefined)
                                cancelAnimationFrame(dragFrame);
                              dragFrame = undefined;
                              const token = ++dragSequence;
                              const active = dragState();
                              const from = i();
                              dragState.set(null);
                              void motion.resetX(true);
                              if (
                                e.cancelled ||
                                !active ||
                                active.rows !== rows()
                              ) {
                                if (!reduceAppMotion()) {
                                  settlingIndex.set(from);
                                  void displacement
                                    .timing(0, {
                                      duration: 150,
                                      easing: "easeOut",
                                    })
                                    .then(() => {
                                      if (settlingIndex() === from)
                                        settlingIndex.set(null);
                                    });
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
                                settlingIndex.set(from);
                                void displacement
                                  .timing(0, {
                                    duration: 150,
                                    easing: "easeOut",
                                  })
                                  .then(() => {
                                    if (settlingIndex() === from)
                                      settlingIndex.set(null);
                                  });
                              } else {
                                displacement.set(0);
                              }
                            }}
                            style={{
                              width: 16,
                              height: 26,
                              borderRadius: 4,
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                              backgroundColor: isDragging()
                                ? colors().soft
                                : gripHovered()
                                  ? colors().hover
                                  : "transparent",
                              opacity:
                                highlighted() || isDragging()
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
                          disabled={pending() || i() === 0}
                          onSelect={() => moveRow(i(), i() - 1)}
                        >
                          <Label>上移</Label>
                        </DropdownItem>
                        <DropdownItem
                          {...rowMenuStyle()}
                          accessibilityLabel="下移"
                          disabled={pending() || i() === rows().length - 1}
                          onSelect={() => moveRow(i(), i() + 1)}
                        >
                          <Label>下移</Label>
                        </DropdownItem>
                        <DropdownItem
                          {...rowMenuStyle()}
                          accessibilityLabel={
                            "定义参数 " + (entry().key || i() + 1)
                          }
                          onSelect={() =>
                            response()?.editDefinition && !pending()
                              ? response()?.editDefinition?.(entry().key)
                              : open("define", i())
                          }
                        >
                          <Label>定义参数</Label>
                        </DropdownItem>
                        <DropdownItem
                          {...rowMenuStyle()}
                          accessibilityLabel={
                            "为参数 " + (i() + 1) + " 选择字典项"
                          }
                          disabled={linked()}
                          onSelect={() => open("choose", i())}
                        >
                          <Label>应用字典参数</Label>
                        </DropdownItem>
                      </DropdownContextMenu>
                    </View>
                  );
                }}
              </Each>
            </View>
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
          flex: 1,
          minWidth: 0,
          height:
            headerHeight() +
            (emptyPath()
              ? emptyPathHeight()
              : (rows().length + Number(showDraft())) * lineHeight()) +
            2,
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
          testID={scoped()?.tableId ?? prefix + "-parameter-table"}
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
              backgroundColor: colors().subtle,
              backgroundImage: colors().headerFill,
              borderBottomWidth:
                rows().length > 0 || showDraft() || emptyPath() ? 1 : 0,
              borderColor: colors().line,
            }}
          >
            <If when={showSelection()}>{() => <FormCell first compact heading center width={selectionWidth()}>
              <Check
                layout="cell"
                size={15}
                id={scoped() ? (scoped()?.prefix ? prefix + "-check-all" : "global-parameter-check-all") : undefined}
                checked={!bodyDraftUsesAdd && all().disabled && showDraft()
                  ? pendingEntry().enabled !== false
                  : all().checked}
                indeterminate={all().indeterminate}
                disabled={path || (all().disabled && (bodyDraftUsesAdd || !showDraft()))}
                label={provisional() ? "启用待命名 Query 参数（表头）"
                  : body ? "启用全部表单参数" : "启用全部 " + label + " 参数"}
                onChange={(enabled) => {
                  if (!bodyDraftUsesAdd && all().disabled)
                    replace(rows().length, { ...pendingEntry(), enabled });
                  else write(rows().map((v) => ({ ...v, enabled })));
                }}
              />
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
              <If when={!withoutDraft()}>{() => <FormActions visible={tableHovered() || columnsOpen()}>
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
                      id={scoped()?.prefix ? prefix + "-columns" : "request-form-columns"}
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
                          id={(scoped()?.prefix ? prefix : "request-form") + "-column-" + column()[0]}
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
              const file = () => fileForm && formFileRepresentation(entry());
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
              const fieldId = (field: string) => prefix === "response-header" && pending()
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
              const dynamicOpen = signal(false),
                libraryOpen = signal(false);
              const setPopoverOpen = (
                target: typeof dynamicOpen,
                openState: boolean,
              ) => {
                target.set(openState);
                if (openState) popoverRow.set(i());
                else if (!dynamicOpen() && !libraryOpen() && popoverRow() === i())
                  popoverRow.set(null);
              };
              const highlighted = () =>
                hoveredRow() === i() ||
                dynamicOpen() ||
                libraryOpen() ||
                menuRow() === i();
              const motion = rowMotion(pos());
              const displacement = motion.pan.y;
              const settling = () => settlingIndex() === i();
              let valueFocused = false;
              let valueSelection:
                | { entry: RecordData; start: number; end: number }
                | undefined;
              const isDragging = () => !pending() && dragState()?.from === i();
              return (
                <View
                  role="row"
                  onContextMenu={() => menuRow.set(i())}
                  testID={prefix + "-row-" + i()}
                  onMouseEnter={() => hoveredRow.set(i())}
                  onMouseLeave={() => {
                    if (hoveredRow() === i()) hoveredRow.set(null);
                  }}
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
                      { translateX: motion.pan.x },
                      {
                        translateY:
                          isDragging() || settling()
                            ? displacement
                            : neighborShiftFor(i(), pending()),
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
                      : highlighted() && !isAnyDragging()
                        ? colors().tableHover
                        : colors().bg,
                  }}
                >
                  <If when={showSelection()}>{() => <FormCell first compact center width={selectionWidth()}>
                    <If when={pending() && bodyDraftUsesAdd} else={
                      <Check
                        layout="cell"
                        size={15}
                        id={scoped() ? fieldId("enable") : undefined}
                        checked={entry().enabled !== false}
                        disabled={generated()}
                        label={pending()
                          ? suggested() ? "启用待命名 Query 参数" : "启用新 " + label + " 参数"
                          : entry().systemKey || "启用参数"}
                        onChange={(enabled) => patch({ enabled })}
                      />
                    }>
                      {() => (
                        <Button
                          icon="add"
                          size={14}
                          title={"添加" + label + "参数"}
                          color={colors().muted}
                          style={{ height: 24, width: 24, paddingHorizontal: 0 }}
                          onPress={add}
                        />
                      )}
                    </If>
                  </FormCell>}</If>
                  <FormCell
                    first={!showSelection()}
                    width={keyWidth()}
                    id={prefix + "-name-cell-" + i()}
                    editing
                  >
                    <If when={linked()} else={<FormNameInput
                      w={w}
                      id={fieldId("key")}
                      label={
                        scoped()?.heading
                          ? scoped()!.heading + " 参数名 " + (i() + 1)
                          : response() && pending() ? "响应头名称"
                          : !body && pending() ? "新" + label + "参数名" : "参数名"
                      }
                      placeholder={pending() ? "参数名" : undefined}
                      presets={header && scoped()?.kind !== "parameters" ? headerNames : undefined}
                      maxLength={limited() ? 200 : undefined}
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
                      addFromDictionary={pending() ? () => open("choose", i()) : undefined}
                    />}>
                      {() => <Field
                        id={fieldId("key")}
                        label={pending() ? "响应头名称" : "参数名"}
                        disabled={linked()}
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
                              scoped()?.heading ? scoped()!.heading + " 参数类型 " + (i() + 1) : suggested()
                                ? "待命名 Query 参数类型"
                                : query
                                  ? "Query 参数类型"
                                  : "字段类型"
                            }
                            id={prefix + "-type-" + i()}
                            disabled={(query && !queryType()) || generated() || (path && !!entry().pathSerialization)}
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
                            style={{
                              width: points(60) + 26,
                              paddingHorizontal: 4,
                              gap: 2,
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
                                if (query) {
                                  const schema = pending()
                                    ? queryTypeSchema(type)
                                    : prepareDesignQueryType(entry(), type);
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
                              when={body}
                              else={
                                <Button
                                  title={"定义参数 " + (entry().key || i() + 1)}
                                  icon="field-settings"
                                  size={13}
                                  style={actionStyle}
                                  onPress={() => response()?.editDefinition && !pending() ? response()?.editDefinition?.(entry().key) : open("define", i())}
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
                            icon="asterisk"
                            size={iconSize.mark}
                            hitSlop={0}
                            selected={entry().required === true}
                            pressed={entry().required === true}
                            disabled={generated()}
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
                            scoped()?.heading ? scoped()!.heading + " 参数值 " + (i() + 1) : !body && pending()
                              ? "新" + label + "参数值"
                              : "参数值"
                          }
                          cell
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
                    <FormActions visible={highlighted() || !!entry().dynamic}>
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
                        openChange={(v) => setPopoverOpen(dynamicOpen, v)}
                        apply={(initial, next) =>
                          applyToRow(i(), initial, next)
                        }
                      />
                    </FormActions>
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
                            customNames label="内容类型"
                            value={media()}
                            cell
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
                            scoped()?.heading ? scoped()!.heading + " 说明 " + (i() + 1) : !body && pending()
                              ? "新" + label + "参数描述"
                              : "描述"
                          }
                          cell
                          maxLength={limited() ? 10000 : undefined}
                          value={String(entry().description ?? "")}
                          change={(description) => patch({ description })}
                          revealStart
                          style={fieldStyle}
                        />
                      )}
                    </If>
                    <If when={!!entry().scopeLabel}>
                      {() => <Label size={12} color={colors().blue}
                        style={{ maxWidth: "32%", paddingHorizontal: 5, backgroundColor: colors().soft }}>
                        {entry().scopeLabel}
                      </Label>}
                    </If>
                    <FormActions visible={highlighted()}>
                      <If when={columnVisible("description")}>
                        {() => (
                          <DictionaryLibraryMenu
                            id={prefix + "-description-library-entry-" + i()}
                            open={libraryOpen()}
                            openChange={(v) => setPopoverOpen(libraryOpen, v)}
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
                      <Button
                        id={prefix + "-delete-" + i()}
                        title="删除参数"
                        disabled={linked()}
                        icon="delete"
                        size={13}
                        color={colors().muted}
                        style={actionStyle}
                        onPress={() => remove(i())}
                      />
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
                  width: tableViewport() > 2 ? Math.min(tableWidth(), tableViewport() - 2) : undefined,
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
      </View>
      </compactIcons.Provider>
      <If when={canAppend() && ((!withoutDraft() && !draftShown()) || !!scoped()?.focusAdd)}>
        {() => (
          <Button
            id={scoped()?.prefix ? prefix + "-add-row" : "request-form-add-row"}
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
