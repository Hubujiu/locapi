import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { acquireFileLock } from "./file-lock.mjs";
import { ignoreLocalDataFiles } from "./data-root-files.mjs";

const MAX_VERSIONS_PER_DOCUMENT = 100;
const MAX_DOCUMENT_VERSION_FILE_BYTES = 16 * 1024 * 1024;
const MAX_CONTENT_BYTES = 4 * 1024 * 1024;
const MAX_TAGS_PER_VERSION = 20;
const MAX_TAG_LENGTH = 64;
const VALID_SOURCES = new Set(["save", "manual", "restore"]);

function hashKey(value, label) {
  if (typeof value !== "string" || !value.trim() || value.length > 200)
    throw Error(`${label}无效`);
  return createHash("sha256").update(value).digest("hex");
}

function versionFile(root, projectId, documentId) {
  return path.join(
    root,
    ".document-versions",
    hashKey(projectId, "项目标识"),
    hashKey(documentId, "文档标识") + ".json",
  );
}

export function normalizeTagName(value) {
  if (typeof value !== "string") throw Error("标签名称必须是字符串");
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_TAG_LENGTH)
    throw Error(`标签名称须为 1 至 ${MAX_TAG_LENGTH} 个字符`);
  if (/[\x00-\x1f\x7f]/.test(trimmed)) throw Error("标签名称不能包含控制字符");
  return trimmed;
}

function summarizeVersion(entry) {
  const content = String(entry.content ?? "");
  return {
    id: entry.id,
    version: entry.version,
    title: entry.title,
    createdAt: entry.createdAt,
    source: entry.source,
    note: entry.note || "",
    tags: (entry.tags || []).map((tag) => ({ ...tag })),
    contentLength: content.length,
    preview: content.slice(0, 160),
  };
}

async function readStoreUnlocked(file, projectId, documentId) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.projectId !== projectId ||
      parsed.documentId !== documentId ||
      !Array.isArray(parsed.versions)
    )
      throw Error("文档版本存储格式无效");
    return parsed;
  } catch (error) {
    if (error.code === "ENOENT")
      return {
        projectId,
        documentId,
        nextVersionNumber: 1,
        versions: [],
      };
    throw error;
  }
}

function pruneVersions(versions) {
  const list = versions.slice();
  while (list.length > MAX_VERSIONS_PER_DOCUMENT) {
    // Prefer dropping oldest untagged snapshot first.
    let dropIndex = -1;
    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i].tags?.length) {
        dropIndex = i;
        break;
      }
    }
    if (dropIndex < 0) dropIndex = list.length - 1;
    list.splice(dropIndex, 1);
  }
  return list;
}

async function writeStoreUnlocked(root, file, state) {
  await mkdir(path.dirname(file), { recursive: true });
  await ignoreLocalDataFiles(root);
  const versions = pruneVersions(state.versions);
  let payload = JSON.stringify({
    projectId: state.projectId,
    documentId: state.documentId,
    nextVersionNumber: state.nextVersionNumber,
    versions,
  });
  while (
    Buffer.byteLength(payload, "utf8") > MAX_DOCUMENT_VERSION_FILE_BYTES &&
    versions.length > 1
  ) {
    versions.pop();
    payload = JSON.stringify({
      projectId: state.projectId,
      documentId: state.documentId,
      nextVersionNumber: state.nextVersionNumber,
      versions,
    });
  }
  if (Buffer.byteLength(payload, "utf8") > MAX_DOCUMENT_VERSION_FILE_BYTES)
    throw Error("文档历史版本超过存储上限（16MiB）");
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, payload, { mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function recordDocumentVersion(
  root,
  projectId,
  documentId,
  {
    title,
    content,
    source = "save",
    note = "",
    tag = "",
    onlyIfChanged = false,
  } = {},
) {
  if (typeof title !== "string" || typeof content !== "string")
    throw Error("文档版本必须包含字符串标题与正文");
  if (Buffer.byteLength(content, "utf8") > MAX_CONTENT_BYTES)
    throw Error("单版文档正文超过 4MiB 上限");
  const normalizedSource = VALID_SOURCES.has(source) ? source : "save";
  const normalizedNote = String(note ?? "")
    .trim()
    .slice(0, 200);
  const initialTag = tag ? normalizeTagName(tag) : "";

  const file = versionFile(root, projectId, documentId);
  await mkdir(path.dirname(file), { recursive: true });
  const release = await acquireFileLock(file + ".lock");
  try {
    const state = await readStoreUnlocked(file, projectId, documentId);
    const latest = state.versions[0];
    if (
      onlyIfChanged &&
      latest &&
      latest.title === title &&
      latest.content === content &&
      !initialTag
    ) {
      return { created: false, version: summarizeVersion(latest) };
    }
    const now = new Date().toISOString();
    const versionNumber = Number.isSafeInteger(state.nextVersionNumber)
      ? state.nextVersionNumber
      : state.versions.reduce(
          (max, item) => Math.max(max, item.version || 0),
          0,
        ) + 1;
    const entry = {
      id: randomUUID(),
      version: versionNumber,
      title,
      content,
      createdAt: now,
      source: normalizedSource,
      note: normalizedNote,
      tags: initialTag
        ? [{ id: randomUUID(), name: initialTag, createdAt: now }]
        : [],
    };
    state.versions.unshift(entry);
    state.nextVersionNumber = versionNumber + 1;
    await writeStoreUnlocked(root, file, state);
    return { created: true, version: summarizeVersion(entry) };
  } finally {
    await release();
  }
}

const syncedDocSignatures = new Map();
const MAX_SYNCED_DOC_SIGNATURES = 4096;

export async function syncProjectDocumentVersions(
  root,
  projectId,
  documents,
  previousDocuments,
) {
  if (!Array.isArray(documents) || !documents.length) return;
  const prevById = Array.isArray(previousDocuments)
    ? new Map(
        previousDocuments
          .filter((doc) => doc && typeof doc.id === "string")
          .map((doc) => [doc.id, doc]),
      )
    : null;
  for (const doc of documents) {
    if (
      !doc ||
      typeof doc.id !== "string" ||
      !doc.id.trim() ||
      typeof doc.title !== "string" ||
      typeof doc.content !== "string"
    )
      continue;
    const cacheKey = `${root}\0${projectId}\0${doc.id}`;
    const prev = prevById?.get(doc.id);
    const cached = syncedDocSignatures.get(cacheKey);
    if (
      prev &&
      prev.title === doc.title &&
      prev.content === doc.content &&
      cached &&
      cached.title === doc.title &&
      cached.content === doc.content
    ) {
      continue;
    }
    await recordDocumentVersion(root, projectId, doc.id, {
      title: doc.title,
      content: doc.content,
      source: "save",
      onlyIfChanged: true,
    });
    if (
      syncedDocSignatures.size >= MAX_SYNCED_DOC_SIGNATURES &&
      !syncedDocSignatures.has(cacheKey)
    ) {
      syncedDocSignatures.delete(syncedDocSignatures.keys().next().value);
    }
    syncedDocSignatures.set(cacheKey, {
      title: doc.title,
      content: doc.content,
    });
  }
}

export async function listDocumentVersions(
  root,
  projectId,
  documentId,
  options = {},
) {
  const file = versionFile(root, projectId, documentId);
  const state = await readStoreUnlocked(file, projectId, documentId);
  function selected(input) {
    return new Set(
      (Array.isArray(input) ? input : [input])
        .filter((value) => typeof value === "string" && value.trim())
        .map((value) => value.trim().toLowerCase()),
    );
  }
  const tags = selected(options.tag);
  const excludedTags = selected(options.excludeTag);
  const sources = selected(options.source);
  const excludedSources = selected(options.excludeSource);
  const availableTags = new Map();
  const matched = state.versions.filter((entry) => {
    const names = (entry.tags || []).map(({ name }) => {
      const key = name.toLowerCase();
      availableTags.set(key, name);
      return key;
    });
    return (
      (!sources.size || sources.has(entry.source)) &&
      !excludedSources.has(entry.source) &&
      (!tags.size || names.some((name) => tags.has(name))) &&
      !names.some((name) => excludedTags.has(name))
    );
  });
  return {
    projectId,
    documentId,
    availableTags: [...availableTags.values()],
    total: matched.length,
    versions: matched.map(summarizeVersion),
  };
}

export async function getDocumentVersion(
  root,
  projectId,
  documentId,
  versionId,
) {
  if (typeof versionId !== "string" || !versionId.trim())
    throw Error("文档版本 ID 无效");
  const file = versionFile(root, projectId, documentId);
  const state = await readStoreUnlocked(file, projectId, documentId);
  const found = state.versions.find((entry) => entry.id === versionId.trim());
  if (!found) {
    const err = Error("未找到对应的文档历史版本");
    err.status = 404;
    throw err;
  }
  return {
    projectId,
    documentId,
    version: {
      ...found,
      tags: (found.tags || []).map((t) => ({ ...t })),
    },
  };
}

export async function addDocumentVersionTag(
  root,
  projectId,
  documentId,
  versionId,
  tagName,
) {
  if (typeof versionId !== "string" || !versionId.trim())
    throw Error("文档版本 ID 无效");
  const normalized = normalizeTagName(tagName);
  const file = versionFile(root, projectId, documentId);
  await mkdir(path.dirname(file), { recursive: true });
  const release = await acquireFileLock(file + ".lock");
  try {
    const state = await readStoreUnlocked(file, projectId, documentId);
    const entry = state.versions.find((item) => item.id === versionId.trim());
    if (!entry) {
      const err = Error("未找到对应的文档历史版本");
      err.status = 404;
      throw err;
    }
    entry.tags = Array.isArray(entry.tags) ? entry.tags : [];
    if (entry.tags.some((t) => t.name === normalized))
      throw Error(`标签「${normalized}」已存在`);
    if (entry.tags.length >= MAX_TAGS_PER_VERSION)
      throw Error(`单个版本最多添加 ${MAX_TAGS_PER_VERSION} 个标签`);
    entry.tags.push({
      id: randomUUID(),
      name: normalized,
      createdAt: new Date().toISOString(),
    });
    await writeStoreUnlocked(root, file, state);
    return {
      projectId,
      documentId,
      version: summarizeVersion(entry),
    };
  } finally {
    await release();
  }
}

export async function removeDocumentVersionTag(
  root,
  projectId,
  documentId,
  versionId,
  { tagId, tag } = {},
) {
  if (typeof versionId !== "string" || !versionId.trim())
    throw Error("文档版本 ID 无效");
  const matchId = typeof tagId === "string" ? tagId.trim() : "";
  const matchName = typeof tag === "string" ? tag.trim() : "";
  if (!matchId && !matchName) throw Error("请指定要移除的标签");
  const file = versionFile(root, projectId, documentId);
  await mkdir(path.dirname(file), { recursive: true });
  const release = await acquireFileLock(file + ".lock");
  try {
    const state = await readStoreUnlocked(file, projectId, documentId);
    const entry = state.versions.find((item) => item.id === versionId.trim());
    if (!entry) {
      const err = Error("未找到对应的文档历史版本");
      err.status = 404;
      throw err;
    }
    const before = Array.isArray(entry.tags) ? entry.tags : [];
    const next = before.filter((t) =>
      matchId ? t.id !== matchId : t.name !== matchName,
    );
    if (next.length === before.length) {
      const err = Error("未找到要移除的标签");
      err.status = 404;
      throw err;
    }
    entry.tags = next;
    await writeStoreUnlocked(root, file, state);
    return {
      projectId,
      documentId,
      version: summarizeVersion(entry),
    };
  } finally {
    await release();
  }
}
