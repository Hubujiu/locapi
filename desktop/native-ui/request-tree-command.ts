import { Clipboard } from "nsh";
import { rawBodyFormats } from "../../src/shared/http-body-family.js";
import { directoryResourceList } from "../../src/shared/protocol-organization.js";
import { copyResourceClipboard } from "../../src/shared/directory-clipboard.js";
import { caption } from "./controls";
import { openSavedShare } from "./share-data";
import type { RecordData, Workspace } from "./workspace";

// Convert only the stored SSE definition. Live handshake fields stay in the tab.
function sseCurlRequest(source: RecordData) {
  const type = source.bodyType ?? (source.body === undefined ? "none" : "text");
  const format = rawBodyFormats.find((item) => item.value === (type === "text" ? "plain" : type));
  const headers = [{ key: "Accept", value: "text/event-stream" }];
  if (format || type === "urlencoded")
    headers.push({ key: "Content-Type", value: format?.media || "application/x-www-form-urlencoded" });
  const form = type === "form-data"
    ? JSON.parse(source.body).map(([key, value]: [string, string]) => ({ key, value }))
    : [];
  return {
    name: source.name,
    url: source.url,
    method: source.method || "GET",
    headers,
    auth: { type: "none" },
    bodyType: format || type === "urlencoded" ? "raw" : type,
    body: form.length ? "" : source.body || "",
    form,
  };
}

export async function runRequestTreeCommand(
  w: Workspace,
  action: string,
  id: string,
  active: () => boolean,
  restore: () => void,
  kind = "http",
) {
  const owner = w.project();
  if (!owner || !active()) return;
  const items = kind === "http" ? w.listedRequests() : directoryResourceList(owner, kind);
  const resource = items.find((item: RecordData) => item.id === id && !item.deletedAt);
  if (!resource) return;
  if (action === "share") {
    const shareKind = kind === "http" && resource.graphqlEditorVersion === 1 ? "graphql" : kind;
    return openSavedShare(w, shareKind, id, active, restore);
  }
  let text: string;
  if (action === "curl") {
    if (kind !== "sse" && kind !== "http") return;
    const request = kind === "sse" ? sseCurlRequest(resource) : resource;
    const environmentId = w.environment();
    const result = await w.api(w.projectPath() + "/curl", "POST", {
      request,
      environmentId,
    });
    if (!active() || w.environment() !== environmentId) return;
    if (typeof result?.curl !== "string" || !result.curl.trim())
      throw Error(caption("未能生成 cURL"));
    text = kind === "sse" ? result.curl.replace(/^curl --disable /, "curl --disable --no-buffer ") : result.curl;
  } else if (action === "copy") {
    text = copyResourceClipboard(owner, kind, id);
  } else return;
  await Clipboard.write({ text });
  if (active()) {
    restore();
    w.say(caption("复制成功"));
  }
}
