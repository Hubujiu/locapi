import { effect } from "nsh";
import type { EditorViewState } from "../CodeEditor";

export function createEditorViews(
  projectId: () => unknown,
  tabs: () => string[],
  selected: () => string,
) {
  const views = new Map<string, Map<string, EditorViewState>>();
  let viewProject = projectId();
  effect(() => {
    if (viewProject !== projectId()) {
      views.clear();
      viewProject = projectId();
    }
    const open = new Set(tabs());
    for (const id of views.keys()) if (!open.has(id)) views.delete(id);
  });
  function editorView(field: string) {
    const id = selected();
    let fields = views.get(id);
    if (!fields) views.set(id, (fields = new Map()));
    let state = fields.get(field);
    if (!state) fields.set(field, (state = {}));
    return state;
  }
  return editorView;
}
