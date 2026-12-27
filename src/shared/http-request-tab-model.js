import { operationLayout } from "./operation-layout.js";
import { designPathTabLabel } from "./design-path-model.js";
import { resolveEffectiveAuth } from "./debug-auth-choice.js";
const tabs = [
  ["headers", "Header"],
  ["query", "Query"],
  ["path", "Path"],
  ["body", "Body"],
  ["auth", "认证"],
  ["cookies", "Cookie"],
  ["before", "预执行操作"],
  ["after", "后执行操作"],
];

const graphqlTabs = [
  ["graphql", "Query"],
  ["headers", "Header"],
  ["auth", "认证"],
  ["cookies", "Cookie"],
  ["before", "预执行操作"],
  ["after", "后执行操作"],
  ["query", "URL 参数"],
  ["path", "Path"],
];
export const namedFormRows = (request) =>
  (request.form || []).filter((row) => String(row.key || "").trim()).length;

const bodyCount = (request) =>
  ["form-data", "urlencoded"].includes(request.bodyType)
    ? namedFormRows(request)
    : Number(!!request.bodyType && request.bodyType !== "none");
const hasAuth = (project, request) =>
  resolveEffectiveAuth(project, request).type !== "none";

export function designParameterTabs(request, project) {
  const counted = (label, count) => label + (count ? " (" + count + ")" : "");
  const named = (key) =>
    (request[key] || []).filter((row) => String(row.key || "").trim()).length;
  if (request.graphqlEditorVersion === 1)
    return [
      ["headers", counted("Header", named("headers"))],
      ["auth", "认证", hasAuth(project, request) ? "已配置" : ""],
      ["cookies", counted("Cookie", named("cookies"))],
    ];
  return [
    ["headers", counted("Header", named("headers"))],
    ["query", counted("Query", named("query"))],
    ["path", designPathTabLabel(request, { debug: true })],
    ["body", counted("Body", bodyCount(request))],
    ["auth", "认证", hasAuth(project, request) ? "已配置" : ""],
  ];
}

export function requestParameterItems(
  request,
  pathLinked = false,
  translate = (text) => text,
  project,
) {
  return (request.graphqlEditorVersion === 1 ? graphqlTabs : tabs).map(
    ([key, label]) => {
      const count =
        key === "body"
          ? bodyCount(request)
          : (key === "before" || key === "after") &&
              !request.graphqlEditorVersion &&
              !request.nativeTasks &&
              !request.nativeInheritance
            ? operationLayout(request, key).length
            : Array.isArray(request[key])
              ? request[key].length
              : 0;
      if (
        ((key === "before" || key === "after") && count > 0) ||
        (key === "auth" && hasAuth(project, request))
      )
        return { key, label: translate(label), status: translate("已配置") };
      return {
        key,
        label:
          key === "path" && pathLinked
            ? designPathTabLabel(request, { debug: true })
            : translate(label) + (count ? " (" + count + ")" : ""),
      };
    },
  );
}
