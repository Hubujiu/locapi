import {
  recordDocumentVersion,
  listDocumentVersions,
  getDocumentVersion,
  addDocumentVersionTag,
  removeDocumentVersionTag,
} from "../../document-versions.mjs";

export async function handleDocumentVersions({
  req,
  res,
  project,
  parts,
  u,
  store,
  body,
  json,
}) {
  const singleVersion = parts.length === 5 && parts[4] === "version";
  if (parts.length !== 4 && !singleVersion)
    return json(res, 404, { error: "文档版本路径无效" });
  if (req.method === "GET") {
    const documentId = u.searchParams.get("documentId") || "";
    if (!documentId.trim()) throw Error("请指定 documentId 参数");
    if (singleVersion) {
      const versionId = u.searchParams.get("versionId") || "";
      try {
        return json(
          res,
          200,
          await getDocumentVersion(
            store.root,
            project.id,
            documentId,
            versionId,
          ),
        );
      } catch (err) {
        if (err?.status === 404) return json(res, 404, { error: err.message });
        throw err;
      }
    }
    return json(
      res,
      200,
      await listDocumentVersions(store.root, project.id, documentId, {
        tag: u.searchParams.getAll("tag"),
        excludeTag: u.searchParams.getAll("excludeTag"),
        source: u.searchParams.getAll("source"),
        excludeSource: u.searchParams.getAll("excludeSource"),
      }),
    );
  }
  if (req.method === "POST" && !singleVersion) {
    const b = await body(req);
    const documentId =
      typeof b?.documentId === "string" ? b.documentId.trim() : "";
    if (!documentId) throw Error("请指定 documentId");
    try {
      if (b.operation === "snapshot") {
        const doc = (project.documents || []).find(
          (entry) => entry && entry.id === documentId,
        );
        if (!doc) return json(res, 404, { error: "当前项目中未找到该文档" });
        const created = await recordDocumentVersion(
          store.root,
          project.id,
          doc.id,
          {
            title: typeof b.title === "string" ? b.title : doc.title,
            content: typeof b.content === "string" ? b.content : doc.content,
            source: b.source === "restore" ? "restore" : "manual",
            note: b.note,
            tag: b.tag,
            onlyIfChanged: false,
          },
        );
        return json(res, 201, {
          projectId: project.id,
          documentId: doc.id,
          ...created,
        });
      }
      if (b.operation === "add-tag") {
        return json(
          res,
          200,
          await addDocumentVersionTag(
            store.root,
            project.id,
            documentId,
            b.versionId,
            b.tag,
          ),
        );
      }
      if (b.operation === "remove-tag") {
        return json(
          res,
          200,
          await removeDocumentVersionTag(
            store.root,
            project.id,
            documentId,
            b.versionId,
            { tagId: b.tagId, tag: b.tag },
          ),
        );
      }
      throw Error("未知文档版本操作");
    } catch (err) {
      if (err?.status === 404) return json(res, 404, { error: err.message });
      throw err;
    }
  }
  res.setHeader("Allow", singleVersion ? "GET" : "GET, POST");
  return json(res, 405, { error: "文档版本方法无效" });
}
