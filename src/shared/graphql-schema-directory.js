export {
  LOCAL_SCHEMA_LIMIT,
  readCachedGraphQLSchema,
  readLocalGraphQLSchema,
} from "./graphql-schema-model.js";

export function createGraphQLSchemaDirectory() {
  const directory = new WeakMap();
  const byRequest = new WeakMap();
  const selection = (request) => {
    if (!byRequest.has(request)) byRequest.set(request, new Map());
    const named = byRequest.get(request);
    const id = request.graphqlNamedQueries?.activeId ?? "default";
    if (!named.has(id))
      named.set(id, { leaves: new Map(), arguments: new Map() });
    return named.get(id);
  };
  return {
    get: (request) => directory.get(request),
    install: (request, summary) => directory.set(request, summary),
    clear: (request) => directory.delete(request),
    selection,
    clearSelection: (request) => {
      const state = selection(request);
      state.leaves.clear();
      state.arguments.clear();
    },
  };
}
