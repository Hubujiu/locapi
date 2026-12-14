import { signal } from "nsh";
import {
  directoryColumns,
  directoryFilterFields,
  directoryPinnedColumns,
} from "../../src/shared/directory-list-model.js";
import type { DirectoryFilter } from "./DirectoryListMenus";

export function createTableState(initialColumns: string[][]) {
  const search = signal(""),
    size = signal(10),
    page = signal(1);
  const sort = signal<{ key: string; direction: number } | null>(null);
  const columns = signal(initialColumns);
  const hidden = signal(new Set<string>()),
    selected = signal(new Set<string>());
  function chooseRows(keys: string[], on: boolean) {
    const next = new Set(selected());
    for (const key of keys) {
      if (on) next.add(key);
      else next.delete(key);
    }
    selected.set(next);
  }
  function showColumn(key: string, show: boolean) {
    const next = new Set(hidden());
    if (show) next.delete(key);
    else next.add(key);
    hidden.set(next);
  }
  function moveColumn(key: string, destination: string) {
    if (directoryPinnedColumns.has(key) || directoryPinnedColumns.has(destination)) return;
    const current = columns();
    const from = current.findIndex(([id]) => id === key);
    const to = current.findIndex(([id]) => id === destination);
    if (from < 0 || to < 0 || from === to) return;
    const next = current.slice();
    next.splice(to, 0, next.splice(from, 1)[0]);
    columns.set(next);
  }
  return { search, size, page, sort, columns, hidden, selected, chooseRows, showColumn, moveColumn };
}

export function createDirectoryListState() {
  const table = createTableState(directoryColumns);
  const activePanel = signal("description"),
    parameter = signal("headers"),
    descriptionMode = signal<"source" | "both" | "preview">("both"),
    descriptionExpanded = signal(false),
    descriptionLinked = signal(true);
  const descriptionPosition = {
    source: 0,
    preview: 0,
    selection: { start: 0, end: 0 },
  };
  return {
    ...table,
    ...createFilterState(directoryFilterFields, () => table.page.set(1)),
    activePanel,
    parameter,
    descriptionMode,
    descriptionExpanded,
    descriptionLinked,
    descriptionPosition,
  };
}
export type DirectoryListState = ReturnType<typeof createDirectoryListState>;

export function createFilterState(fields: Map<string, string>, reset: () => void = () => {}) {
  const filters = signal<DirectoryFilter[]>([]);
  let sequence = 0;
  function updateFilter(id: number, patch: Partial<DirectoryFilter>) {
    if (
      patch.field &&
      filters().some((filter) => filter.id !== id && filter.field === patch.field)
    )
      return;
    filters.set(
      filters().map((filter) =>
        filter.id === id ? { ...filter, ...patch } : filter,
      ),
    );
    reset();
  }
  function addFilter() {
    const used = new Set(filters().map(({ field }) => field));
    const field = [...fields.keys()].find((key) => !used.has(key));
    if (!field) return;
    filters.set([
      ...filters(),
      { id: ++sequence, field, options: new Set() },
    ]);
  }
  function removeFilter(id: number) {
    filters.set(filters().filter((filter) => filter.id !== id));
    reset();
  }
  function clearFilters() {
    filters.set([]);
    reset();
  }
  return { filters, updateFilter, addFilter, removeFilter, clearFilters };
}
