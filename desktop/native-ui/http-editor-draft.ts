import { postSample } from "./project-api";
import { effect, signal, type Signal } from "nsh";
import {
  syncDesignPathRows,
  usesDesignPathDraft,
} from "../../src/shared/design-path-model.js";
import { expireLiteralURLQueryRows } from "../../src/shared/debug-url-query-model.js";
import { applyBodyEdit } from "../../src/shared/http-body-family.js";
import type { RecordData, Workspace } from "./workspace";

export function createHTTPEditorDraft(
  w: Workspace,
  request: Signal<RecordData | undefined>,
  options: {
    available: () => boolean;
    parameter: Signal<string>;
    replace?: (value: RecordData) => void;
  },
) {
  const designInputs = signal<ReturnType<Workspace["designInputs"]>>({});
  const graphqlDrafts = signal<ReturnType<Workspace["graphqlDrafts"]>>({});
  const projectPatch = signal<RecordData>({});
  let pathOwners = new Map<RecordData, string>();
  const project = signal(w.project());
  effect(() => {
    const parent = w.project();
    project.set(parent ? { ...parent, ...projectPatch() } : null);
  });
  function edit(patch: RecordData, scope?: RecordData) {
    const before = request();
    if (!options.available() || !before) return;
    const next = applyBodyEdit(before, patch);
    if (scope) projectPatch.set({ ...projectPatch(), ...scope });
    if (options.replace) options.replace(next);
    else request.set(next);
  }
  const draft: Workspace = {
    ...w,
    current: request,
    project,
    parameter: options.parameter,
    graphqlDrafts,
    designInputs,
    localGraphQLSchemas: new Map(),
    inactiveAuth: new Map(),
    clearResult: () => {},
    pendingGraphql(id, value) {
      if (!options.available()) return;
      const next = { ...graphqlDrafts() };
      if (value) next[id] = value;
      else delete next[id];
      graphqlDrafts.set(next);
    },
    pendingDesign(id, field, value) {
      if (!options.available()) return;
      const next = { ...designInputs()[id] };
      if (value) next[field] = value;
      else delete next[field];
      designInputs.set({ ...designInputs(), [id]: next });
    },
    edit,
    editURL(url) {
      const target = request();
      if (!target || !options.available()) return;
      const currentProject = project();
      const projected = currentProject && { ...currentProject };
      const scope =
        projected && expireLiteralURLQueryRows(projected, { ...target, url })
          ? { literalQueryEditor: projected.literalQueryEditor }
          : undefined;
      if (url !== target.url) {
        for (const [id, fields] of Object.entries(designInputs()))
          for (const name of Object.keys(fields))
            if (name.startsWith("debug-literal/"))
              draft.pendingDesign(id, name);
      }
      if (!usesDesignPathDraft(currentProject, target))
        return edit({ url }, scope);
      const { path, keep } = syncDesignPathRows(target.path, url, pathOwners);
      pathOwners = keep;
      edit({ url, path }, scope);
    },
    linkedPath: (target, entry) =>
      pathOwners.has(entry) || w.linkedPath(target, entry),
    replacePair(group, index, value) {
      const list = (request()?.[group] || []) as RecordData[];
      if (!options.available() || !list[index]) return;
      const key = pathOwners.get(list[index]);
      if (key) {
        pathOwners.delete(list[index]);
        if (value.key === key) pathOwners.set(value, key);
      }
      edit({ [group]: list.map((item, i) => (i === index ? value : item)) });
    },
    async generateBody() {
      const original = request();
      if (!original) return;
      const data = await postSample(w.api, w.projectPath(), {
        schema: original.schema ?? {},
      });
      if (request() === original)
        edit({ bodyType: "json", body: JSON.stringify(data.sample, null, 2) });
    },
  };
  function issue() {
    return (
      Object.values(graphqlDrafts())[0]?.error ||
      Object.values(designInputs()).flatMap(Object.values)[0]?.error
    );
  }
  function reset() {
    projectPatch.set({});
    graphqlDrafts.set({});
    designInputs.set({});
    pathOwners.clear();
  }
  return { draft, issue, reset };
}
