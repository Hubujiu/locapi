import { folderDisplayPath } from "../../src/shared/folder-tree.js";
import { matchesConditions } from "../../src/shared/directory-list-model.js";
import { createFilterState } from "./directory-list-state";
import { DirectoryFiltersMenu } from "./DirectoryListMenus";
import type { RecordData } from "./workspace";

type FilterField = {
  key: string;
  label: string;
  options?: string[][] | (() => string[][]);
  value?: (row: RecordData) => string;
  display?: (value: string) => string;
};

export function createListFilters(
  definitions: FilterField[],
  rows: () => RecordData[] = () => [],
  reset?: () => void,
) {
  const fields = new Map(definitions.map((field) => [field.key, field.label]));
  const byKey = new Map(definitions.map((field) => [field.key, field]));
  const state = createFilterState(fields, reset);
  function value(row: RecordData, key: string) {
    return String(byKey.get(key)?.value?.(row) ?? row[key] ?? "");
  }
  function choices(key: string) {
    const { options, display } = byKey.get(key)!;
    const entries = typeof options === "function" ? options() : options;
    if (entries) return new Map(entries.map(([id, label]) => [id, label] as const));
    const values = new Set(rows().map((row) => value(row, key)).filter(Boolean));
    return new Map([...values].map((id) => [id, display?.(id) ?? id] as const));
  }
  return {
    ...state, fields, choices,
    active: () => state.filters().some((item) => item.options.size > 0),
    matches: (row: RecordData) =>
      matchesConditions(row, state.filters(), (item: RecordData, key: string) => [value(item, key)]),
  };
}

export function createRequestFilters(rows: () => RecordData[], settings: () => RecordData | undefined) {
  return createListFilters([
    { key: "method", label: "请求方法" },
    { key: "folder", label: "接口目录", value: (r) => folderDisplayPath(r.folder || "", settings()) || "根目录" },
  ], rows);
}

export function ListFilters(p: {
  id: string;
  state: ReturnType<typeof createListFilters>;
  count?: number;
  compact?: boolean;
  title?: string;
  bind?: (v: any) => void;
  onFocusChange?: (focused: boolean) => void;
}) {
  const state = p.state;
  return (
    <DirectoryFiltersMenu
      triggerId={p.id}
      compact={p.compact}
      triggerTitle={p.title}
      bindTrigger={p.bind}
      onFocusChange={p.onFocusChange}
      fields={state.fields}
      choices={state.choices}
      rows={[]}
      items={state.filters()}
      resultCount={p.count}
      update={state.updateFilter}
      add={state.addFilter}
      remove={state.removeFilter}
      clear={state.clearFilters}
    />
  );
}
