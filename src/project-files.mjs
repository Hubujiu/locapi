import {
  filterStoredLiteralQueryEditor,
  validateLiteralQueryEditor,
} from "./literal-query-editor.mjs";
import { validateLoadRuns } from "./load-report-evidence.mjs";
import { ProjectCommitUncertain } from "./project-commit-outcome.mjs";
import { validateRequestDefinitionHistory } from "./request-definition-history.mjs";
import {
  lstat,
  mkdir,
  open,
  readFile,
  writeFile,
  rename,
  rm,
  readdir,
  stat,
} from "node:fs/promises";
import path from "node:path";
import {
  stageRequestRecords,
  verifyRequestRecords,
  readRequestRecords,
  pruneRequestRecords,
} from "./request-records.mjs";
import { openRequestIndex, openBodyIndex } from "./request-index.mjs";
import { randomUUID, createHash } from "node:crypto";
const groups = {
  requests: "apis",
  environments: "envs",
  plans: "plans",
  cases: "cases",
  protocols: "protocols",
};
const filename = (id) => {
  if (typeof id !== "string" || !id || id.length > 200 || !id.isWellFormed())
    throw Error("记录ID无效");
  const name =
    (/^[a-f0-9-]{36}$/i.test(id)
      ? id
      : "key-" + Buffer.from(id).toString("base64url")) + ".json";
  // Atomic writes add "." + a 36-character UUID + ".tmp". Validate the
  // complete component before publishing a journal, on every supported OS.
  if (Buffer.byteLength(name) + 41 > 255)
    throw Error("记录ID编码后的文件名过长");
  return name;
};
function validateLayout(project, skipHistoryValidation = false) {
  for (const key of Object.keys(groups)) {
    const values = project[key] || [];
    if (!Array.isArray(values)) throw Error("项目集合格式无效");
    if (new Set(values.map((item) => item?.id)).size !== values.length)
      throw Error("项目记录ID重复");
    const diskNames = new Set();
    for (const item of values) {
      // Encoded names are ASCII; account for case-insensitive filesystems.
      const name = filename(item?.id).toLowerCase();
      if (diskNames.has(name)) throw Error("项目记录ID映射到重复文件名");
      diskNames.add(name);
    }
  }
  // Preserve existing layout diagnostics, then validate history as part of the
  // same pre-publication/pre-recovery gate. Neither check may apply any bytes.
  if (!skipHistoryValidation) validateRequestDefinitionHistory(project);
  validateLoadRuns(project.loadRuns === undefined ? [] : project.loadRuns);
  validateLiteralQueryEditor(project);
}
async function finishFileOperations(operations) {
  const results = await Promise.allSettled(operations);
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
}

async function mapLimit(items, limit, fn) {
  if (!items.length) return [];
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index], index);
      }
    },
  );
  await finishFileOperations(workers);
  return results;
}
function writeJSON(
  file,
  value,
  beforePublish,
  onPublicationPossible,
  knownFiles,
  existingFiles,
) {
  return writeText(
    file,
    JSON.stringify(value, null, 2) + "\n",
    beforePublish,
    onPublicationPossible,
    knownFiles,
    existingFiles,
  );
}
async function writeText(
  file,
  text,
  beforePublish,
  onPublicationPossible,
  knownFiles,
  existingFiles,
) {
  if (knownFiles && knownFiles.get(file) === text) {
    onPublicationPossible?.();
    beforePublish?.();
    return;
  }
  if (!existingFiles || existingFiles.has(path.basename(file))) {
    try {
      if ((await readFile(file, "utf8")) === text) {
        knownFiles?.set(file, text);
        onPublicationPossible?.();
        beforePublish?.();
        return;
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, text, { mode: 0o600 });
    // No await between this gate and beginning the atomic journal rename.
    // Cancellation after publication cannot promise rollback.
    beforePublish?.();
    onPublicationPossible?.();
    await rename(temporary, file);
    knownFiles?.set(file, text);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}
const localHistoryFile = ".local-history.json";
const literalQueryFile = "history/literal-query-editor.json";
const retainLiteralQueryInJournal = "_retainLiteralQueryEditorFile";
const historyFields = [
  "requestDefinitionHistoryFormat",
  "loadReportFormat",
  "literalQueryEditorFormat",
];

async function requestFileIdentity(directory, requestId) {
  const info = await lstat(path.join(directory, "apis", filename(requestId)), {
    bigint: true,
  });
  if (!info.isFile()) return null;
  return createHash("sha256")
    .update(
      [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(":"),
    )
    .digest("hex");
}

const privateGitRules = [
  "/history/",
  "/.transaction.json",
  "*.tmp",
  "/" + localHistoryFile,
];
async function ensureGitIgnore(directory) {
  const file = path.join(directory, ".gitignore");
  let text;
  try {
    if (!(await lstat(file)).isFile())
      throw Error("项目 Git 忽略规则必须是普通文件");
    text = await readFile(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    text = "";
  }
  if (
    text.trimEnd().split(/\r?\n/).slice(-privateGitRules.length).join("\n") ===
    privateGitRules.join("\n")
  )
    return;
  await writeText(
    file,
    text +
      (text === "" || text.endsWith("\n") ? "" : "\n") +
      privateGitRules.join("\n") +
      "\n",
  );
}

async function historyManifest(directory, metadata, rawFiles) {
  if (metadata.storageFormat === 2) return metadata;
  if (historyFields.some((key) => Object.hasOwn(metadata, key)))
    throw Error("本地历史清单格式无效");
  let manifest;
  try {
    const file = path.join(directory, localHistoryFile);
    if (!(await lstat(file)).isFile())
      throw Error("本地历史清单必须是普通文件");
    const text = await readFile(file, "utf8");
    rawFiles?.set(file, text);
    manifest = JSON.parse(text);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    // A definitions-only Git clone has neither this local manifest nor its
    // ignored history tree. Missing only the manifest is not a clean clone.
    try {
      await lstat(path.join(directory, "history"));
    } catch (historyError) {
      if (historyError.code === "ENOENT") return {};
      throw historyError;
    }
    throw error;
  }
  if (
    !manifest ||
    manifest.version !== 1 ||
    manifest.projectId !== metadata.id ||
    Object.keys(manifest).some(
      (key) => !["version", "projectId", ...historyFields].includes(key),
    )
  )
    throw Error("本地历史清单格式无效");
  return manifest;
}

const preHistorySidecars = {
  settings: "settings/project.json",
  globalVariables: "envs/globals.json",
  servers: "envs/servers.json",
};
const historySidecars = {
  history: "history/requests.json",
  runs: "history/runs.json",
  loadRuns: "history/load-reports.json",
  protocolRuns: "history/protocols.json",
};
const postHistorySidecars = {
  documents: "settings/documents.json",
  dictionary: "settings/dictionary.json",
  parameterDictionary: "settings/parameter-dictionary.json",
  folders: "settings/folders.json",
};
const allSidecars = {
  ...preHistorySidecars,
  ...historySidecars,
  ...postHistorySidecars,
};

async function apply(
  directory,
  project,
  retainLiteralQueryFile = false,
  knownFiles,
) {
  const metadata = { ...project, storageFormat: 3, collections: {} };
  delete metadata._diskFingerprint;
  delete metadata.literalQueryEditor;
  delete metadata.loadReportFormat;
  delete metadata.requestDefinitionHistory;
  delete metadata.requestDefinitionHistoryFormat;
  const localHistory = { version: 1, projectId: project.id };
  if (project.loadRuns !== undefined) localHistory.loadReportFormat = 1;
  if (project.requestDefinitionHistory !== undefined)
    localHistory.requestDefinitionHistoryFormat = 1;
  const groupTasks = [];
  for (const [key, folder] of Object.entries(groups)) {
    const values = project[key] || [];
    if (!Array.isArray(values)) throw Error("项目集合格式无效");
    if (new Set(values.map((item) => item.id)).size !== values.length)
      throw Error("项目记录ID重复");
    metadata.collections[key] = values.map((item) => item.id);
    delete metadata[key];
    groupTasks.push({ folder, values });
  }
  // Drain every in-flight write before a failure can release the project lock.
  await finishFileOperations(
    groupTasks.map(async ({ folder, values }) => {
      const target = path.join(directory, folder);
      await mkdir(target, { recursive: true });
      const existing = new Set(await readdir(target));
      const expected = new Set(
        folder === "envs" ? ["globals.json", "servers.json"] : [],
      );
      const itemEntries = values.map((item) => {
        const name = filename(item.id);
        expected.add(name);
        return { file: path.join(target, name), item };
      });
      await mapLimit(itemEntries, 24, ({ file, item }) =>
        writeJSON(file, item, undefined, undefined, knownFiles, existing),
      );
      const stale = [];
      for (const name of existing)
        if (name.endsWith(".json") && !expected.has(name)) stale.push(name);
      if (stale.length)
        await mapLimit(stale, 24, async (name) => {
          const full = path.join(target, name);
          await rm(full);
          knownFiles?.delete(full);
        });
    }),
  );
  // Keep the established collection/settings-before-history and
  // documents/folders-after-history apply order so partial-apply evidence
  // remains exact while the complete journal stays the sole recovery authority.
  const writeSidecar = async (key, file) => {
    const value =
      project[key] ?? (["settings", "globalVariables"].includes(key) ? {} : []);
    delete metadata[key];
    const full = path.join(directory, file);
    const text = JSON.stringify(value, null, 2) + "\n";
    await writeText(full, text);
    knownFiles?.set(full, text);
  };
  await finishFileOperations(
    Object.entries(preHistorySidecars).map(([key, file]) =>
      writeSidecar(key, file),
    ),
  );
  await finishFileOperations(
    Object.entries(historySidecars).map(async ([key, file]) => {
      const full = path.join(directory, file);
      if (key === "loadRuns" && project.loadRuns === undefined) {
        await rm(full, { force: true });
        knownFiles?.delete(full);
        delete metadata.loadRuns;
        return;
      }
      await writeSidecar(key, file);
    }),
  );
  await finishFileOperations(
    Object.entries(postHistorySidecars).map(([key, file]) =>
      writeSidecar(key, file),
    ),
  );
  if (project.requestDefinitionHistory !== undefined) {
    const defFile = path.join(directory, "history/definitions.json");
    const defText =
      JSON.stringify(project.requestDefinitionHistory, null, 2) + "\n";
    await writeText(defFile, defText);
    knownFiles?.set(defFile, defText);
  }
  if (retainLiteralQueryFile) localHistory.literalQueryEditorFormat = 1;
  else if (project.literalQueryEditor?.entries.length) {
    const data = project.literalQueryEditor;
    const witnesses = await Promise.all(
      data.entries.map(async ({ requestId }) => ({
        requestId,
        identity: await requestFileIdentity(directory, requestId),
      })),
    );
    if (witnesses.some(({ identity }) => !identity))
      throw Error("URL 查询编辑状态的接口文件无效");
    const litFile = path.join(directory, literalQueryFile);
    const litText = JSON.stringify({ data, witnesses }, null, 2) + "\n";
    await writeText(litFile, litText);
    knownFiles?.set(litFile, litText);
    localHistory.literalQueryEditorFormat = 1;
  } else {
    const full = path.join(directory, literalQueryFile);
    await rm(full, { force: true });
    knownFiles?.delete(full);
  }
  await ensureGitIgnore(directory);
  const localHistoryPath = path.join(directory, localHistoryFile);
  const localHistoryText = JSON.stringify(localHistory, null, 2) + "\n";
  const projectJsonPath = path.join(directory, "project.json");
  const projectJsonText = JSON.stringify(metadata, null, 2) + "\n";
  await writeText(localHistoryPath, localHistoryText);
  knownFiles?.set(localHistoryPath, localHistoryText);
  await writeText(projectJsonPath, projectJsonText);
  knownFiles?.set(projectJsonPath, projectJsonText);
}
export async function recoverProject(directory, expectedId) {
  let journal;
  try {
    journal = JSON.parse(
      await readFile(path.join(directory, ".transaction.json"), "utf8"),
    );
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
  if (journal.id !== expectedId) throw Error("项目恢复日志ID不匹配");
  const retainLiteralQueryFile = Object.hasOwn(
    journal,
    retainLiteralQueryInJournal,
  );
  if (
    retainLiteralQueryFile &&
    (journal[retainLiteralQueryInJournal] !== true ||
      Object.hasOwn(journal, "literalQueryEditor"))
  )
    throw Error("URL 查询编辑状态恢复日志无效");
  if (Object.hasOwn(journal, "literalQueryEditorIssue"))
    throw Error("URL 查询诊断不能写入恢复日志");
  delete journal[retainLiteralQueryInJournal];
  validateLayout(journal);
  if (journal.history != null && !Array.isArray(journal.history))
    await readRequestRecords(directory, journal.history);
  try {
    await apply(directory, journal, retainLiteralQueryFile);
    await rm(path.join(directory, ".transaction.json"));
    await pruneRequestRecords(directory, journal.history);
    return true;
  } catch (error) {
    throw new ProjectCommitUncertain(expectedId, error);
  }
}
export async function writeProject(
  directory,
  project,
  {
    signal,
    beforePublish,
    retainLiteralQueryFile = false,
    knownFiles,
    previousHistory,
    skipHistoryValidation = false,
  } = {},
) {
  const assertNotAborted = () => {
    if (signal?.aborted)
      throw Object.assign(Error("项目保存已取消"), {
        code: "STORE_SAVE_ABORTED",
      });
  };
  assertNotAborted();
  if (
    Object.hasOwn(project, retainLiteralQueryInJournal) ||
    Object.hasOwn(project, "literalQueryEditorIssue") ||
    (retainLiteralQueryFile && Object.hasOwn(project, "literalQueryEditor"))
  )
    throw Error("URL 查询编辑状态不能写入该项目事务");
  validateLayout(project, skipHistoryValidation);
  await mkdir(directory, { recursive: true });
  // The journal can reference immutable history records staged under this lock.
  // This covers process interruption, not a promise of power-loss durability.
  const journal = path.join(directory, ".transaction.json");
  let publicationPossible = false;
  try {
    project = await stageRequestRecords(
      directory,
      project,
      knownFiles,
      previousHistory,
    );
    await writeJSON(
      journal,
      retainLiteralQueryFile
        ? { ...project, [retainLiteralQueryInJournal]: true }
        : project,
      () => {
        assertNotAborted();
        beforePublish?.();
      },
      () => {
        publicationPossible = true;
      },
    );
  } catch (error) {
    // Pre-write/read/temp/gate failures never began publication. Once rename
    // begins (or identical journal bytes were observed), an acknowledgment can
    // fail after publication, so missing journal evidence must be established.
    if (!publicationPossible) {
      if (previousHistory) {
        const current = await readFile(
          path.join(directory, "history/requests.json"),
          "utf8",
        )
          .then(JSON.parse)
          .catch(() => null);
        if (current) await pruneRequestRecords(directory, current);
      }
      throw error;
    }
    let absent = false;
    try {
      await readFile(journal);
    } catch (readError) {
      absent = readError.code === "ENOENT";
    }
    if (!absent) throw new ProjectCommitUncertain(project.id, error);
    throw error;
  }
  try {
    await apply(directory, project, retainLiteralQueryFile, knownFiles);
    await rm(path.join(directory, ".transaction.json"));
    await pruneRequestRecords(directory, project.history);
  } catch (error) {
    throw new ProjectCommitUncertain(project.id, error);
  }
}
export async function readProject(directory, expectedId, options = {}) {
  const recovered = await recoverProject(directory, expectedId);
  const rawFiles = options.rawFiles || (options.cache ? new Map() : undefined);
  const metadataFile = path.join(directory, "project.json");
  const metadataText = await readFile(metadataFile, "utf8");
  rawFiles?.set(metadataFile, metadataText);
  const metadata = JSON.parse(metadataText);
  if (metadata.id !== expectedId || ![2, 3].includes(metadata.storageFormat))
    throw Error("项目清单格式或ID无效");
  const project = { ...metadata };
  const history = await historyManifest(directory, metadata, rawFiles);
  delete project.loadRuns;
  if (
    Object.hasOwn(metadata, "loadRuns") ||
    (Object.hasOwn(history, "loadReportFormat") &&
      history.loadReportFormat !== 1)
  )
    throw Error("压测报告清单格式无效");
  if (
    Object.hasOwn(metadata, "requestDefinitionHistory") ||
    (history.requestDefinitionHistoryFormat !== undefined &&
      history.requestDefinitionHistoryFormat !== 1)
  )
    throw Error("接口定义历史清单格式无效");
  const groupDefs = [];
  for (const [key, folder] of Object.entries(groups)) {
    const ids = metadata.collections?.[key] || [];
    if (!Array.isArray(ids) || ids.length > 10000)
      throw Error("项目集合清单无效");
    for (let index = 0; index < ids.length; index++)
      groupDefs.push({
        key,
        index,
        id: ids[index],
        file: path.join(directory, folder, filename(ids[index])),
      });
  }
  const sidecarEntries = Object.entries(allSidecars).filter(
    ([key]) => !(key === "loadRuns" && history.loadReportFormat !== 1),
  );
  if (
    !recovered &&
    options.cache?.stats &&
    history.literalQueryEditorFormat !== 1 &&
    options.cache.files.get(metadataFile) === metadataText
  ) {
    const localHistFile = path.join(directory, localHistoryFile);
    const histMatch =
      !rawFiles?.has(localHistFile) ||
      options.cache.files.get(localHistFile) === rawFiles.get(localHistFile);
    if (histMatch) {
      const expectedFiles = [];
      if (history.requestDefinitionHistoryFormat === 1)
        expectedFiles.push(path.join(directory, "history/definitions.json"));
      for (const entry of groupDefs) expectedFiles.push(entry.file);
      for (const [, file] of sidecarEntries) {
        const full = path.join(directory, file);
        if (options.cache.files.has(full)) expectedFiles.push(full);
      }
      const expectedTotal = expectedFiles.length + (rawFiles?.size || 0);
      if (expectedTotal === options.cache.files.size) {
        const now = Date.now();
        let allUnchanged = true;
        await mapLimit(expectedFiles, 32, async (full) => {
          if (!allUnchanged) return;
          const prev = options.cache.stats.get(full);
          if (!prev) {
            allUnchanged = false;
            return;
          }
          try {
            const info = await stat(full);
            if (
              info.size !== prev.size ||
              info.mtimeMs !== prev.mtimeMs ||
              info.ctimeMs !== prev.ctimeMs ||
              now - info.mtimeMs <= 50
            )
              allUnchanged = false;
          } catch {
            allUnchanged = false;
          }
        });
        if (
          allUnchanged &&
          (await verifyRequestRecords(directory, options.cache.files, rawFiles))
        ) {
          if (rawFiles) {
            for (const [k, v] of options.cache.files) rawFiles.set(k, v);
          }
          if (options.fileStats) {
            for (const [k, v] of options.cache.stats)
              options.fileStats.set(k, v);
          }
          options.hit = true;
          return options.cache.project;
        }
      }
    }
  }
  const bodyIndex =
    options.summariesOnly &&
    !options.skipBodyIndex &&
    options.indexRoot &&
    !recovered &&
    !history.literalQueryEditorFormat
      ? await openBodyIndex(options.indexRoot, directory)
      : null;
  const index =
    options.indexRoot &&
    options.fileStats &&
    !recovered &&
    metadata.collections?.requests?.length >= 256
      ? await openRequestIndex(options.indexRoot, directory)
      : null;
  const collectStat = async (full, handle) => {
    if (!options.fileStats) return;
    try {
      const info = handle ? await handle.stat() : await stat(full);
      options.fileStats.set(full, {
        size: info.size,
        mtimeMs: info.mtimeMs,
        ctimeMs: info.ctimeMs,
      });
      return info;
    } catch {}
  };
  const readDefinitionsPromise =
    history.requestDefinitionHistoryFormat === 1
      ? (async () => {
          const defFile = path.join(directory, "history/definitions.json");
          const [text] = await Promise.all([
            readFile(defFile, "utf8"),
            collectStat(defFile),
          ]);
          rawFiles?.set(defFile, text);
          return text;
        })()
      : null;
  const [defText, collectionTexts, sidecarResults] = await Promise.all([
    readDefinitionsPromise,
    mapLimit(groupDefs, 32, async (entry) => {
      if ((index || bodyIndex) && entry.key === "requests") {
        let text;
        if (index?.has(entry.id) || bodyIndex?.has(entry.id)) {
          const info = await collectStat(entry.file);
          entry.info = info;
          text =
            bodyIndex?.lookup(entry.id, info) ?? index?.lookup(entry.id, info);
        }
        if (text === undefined) {
          // For a miss, stat the open file, not the path. This both avoids
          // a second OS open on Windows and ties the stamp to the data read.
          const handle = await open(entry.file);
          try {
            entry.info = await collectStat(entry.file, handle);
            // Decode large definitions once, avoiding multi-chunk string joins.
            text =
              entry.info?.size >= 65536
                ? (await handle.readFile()).toString("utf8")
                : await handle.readFile("utf8");
          } finally {
            await handle.close();
          }
        }
        rawFiles?.set(entry.file, text);
        return text;
      }
      const [text] = await Promise.all([
        readFile(entry.file, "utf8"),
        collectStat(entry.file),
      ]);
      rawFiles?.set(entry.file, text);
      return text;
    }),
    Promise.all(
      sidecarEntries.map(async ([key, file]) => {
        const full = path.join(directory, file);
        try {
          const [text] = await Promise.all([
            readFile(full, "utf8"),
            collectStat(full),
          ]);
          rawFiles?.set(full, text);
          return { key, text, missing: false };
        } catch (error) {
          if (
            error.code === "ENOENT" &&
            ["history", "runs", "protocolRuns", "parameterDictionary"].includes(
              key,
            )
          )
            return { key, text: null, missing: true };
          throw error;
        }
      }),
    ),
  ]);
  if (
    Object.hasOwn(metadata, "literalQueryEditor") ||
    Object.hasOwn(metadata, "literalQueryEditorIssue") ||
    Object.hasOwn(metadata, retainLiteralQueryInJournal) ||
    (Object.hasOwn(history, "literalQueryEditorFormat") &&
      (metadata.storageFormat !== 3 || history.literalQueryEditorFormat !== 1))
  )
    throw Error("URL 查询编辑状态清单无效");
  if (
    !recovered &&
    options.cache &&
    history.literalQueryEditorFormat !== 1 &&
    rawFiles &&
    rawFiles.size === options.cache.files.size
  ) {
    let exactMatch = true;
    for (const [file, text] of rawFiles) {
      if (options.cache.files.get(file) !== text) {
        exactMatch = false;
        break;
      }
    }
    if (
      exactMatch &&
      (await verifyRequestRecords(directory, options.cache.files, rawFiles))
    ) {
      options.hit = true;
      return options.cache.project;
    }
  }
  if (defText !== null) project.requestDefinitionHistory = JSON.parse(defText);
  for (const key of Object.keys(groups)) project[key] = [];
  for (let i = 0; i < groupDefs.length; i++) {
    const { key, id } = groupDefs[i];
    const item = JSON.parse(collectionTexts[i]);
    if (item.id !== id) throw Error("项目记录ID与清单不一致");
    project[key].push(item);
  }
  for (const entry of sidecarResults) {
    project[entry.key] = entry.missing ? [] : JSON.parse(entry.text);
  }
  project.history = await readRequestRecords(
    directory,
    project.history,
    rawFiles,
    options.summariesOnly,
    options.startup,
  );
  if (history.literalQueryEditorFormat === 1) {
    try {
      const sidecar = path.join(directory, literalQueryFile);
      const stat = await lstat(sidecar);
      if (!stat.isFile() || stat.size > 8 * 1024 * 1024)
        throw Error("URL 查询编辑状态文件无效");
      const disk = JSON.parse(await readFile(sidecar, "utf8"));
      if (
        !disk ||
        Object.keys(disk).length !== 2 ||
        !Array.isArray(disk.witnesses) ||
        disk.witnesses.length > 100 ||
        !Array.isArray(disk.data?.entries) ||
        disk.witnesses.length !== disk.data.entries.length
      )
        throw Error("URL 查询编辑状态文件无效");
      const visible = new Set();
      const known = new Set(project.requests.map(({ id }) => id));
      const seen = new Set();
      for (const [index, witness] of disk.witnesses.entries()) {
        if (
          !witness ||
          Object.keys(witness).length !== 2 ||
          typeof witness.requestId !== "string" ||
          witness.requestId !== disk.data.entries[index]?.requestId ||
          seen.has(witness.requestId) ||
          typeof witness.identity !== "string" ||
          !/^[a-f0-9]{64}$/.test(witness.identity)
        )
          throw Error("URL 查询编辑状态文件身份无效");
        seen.add(witness.requestId);
        if (
          known.has(witness.requestId) &&
          witness.identity ===
            (await requestFileIdentity(directory, witness.requestId))
        )
          visible.add(witness.requestId);
      }
      const editor = filterStoredLiteralQueryEditor(
        project,
        disk.data,
        visible,
      );
      if (editor) project.literalQueryEditor = editor;
    } catch (error) {
      project.literalQueryEditorIssue =
        error?.code === "ENOENT" ? "missing" : "invalid";
    }
  }
  delete project.loadReportFormat;
  delete project.storageFormat;
  delete project.collections;
  delete project.requestDefinitionHistoryFormat;
  validateRequestDefinitionHistory(project);
  validateLoadRuns(project.loadRuns === undefined ? [] : project.loadRuns);
  project._diskFingerprint = projectFingerprint(project);
  if (bodyIndex) {
    if (
      !(await bodyIndex.finish(
        project,
        groupDefs,
        collectionTexts,
        projectFingerprint,
        options.startup && rawFiles,
      ))
    ) {
      options.skipBodyIndex = true;
      options.cache = undefined;
      rawFiles?.clear();
      options.fileStats?.clear();
      return readProject(directory, expectedId, options);
    }
    options.partialBodies = bodyIndex.partial();
  }
  index?.schedule(groupDefs, collectionTexts);
  return project;
}

export async function loadIndexedBody(directory, request) {
  if (!request?._bodyFile) return request?.body;
  const text = await readFile(
    path.join(directory, "apis", filename(request.id)),
    "utf8",
  );
  if (createHash("sha256").update(text).digest("hex") !== request._bodyFile)
    throw Error("接口正文已变化，请刷新");
  return JSON.parse(text).body;
}

const fingerprintIgnoredKeys = new Set([
  "_diskFingerprint",
  "loadReportFormat",
  "revision",
  "updatedAt",
  "history",
  "runs",
  "loadRuns",
  "protocolRuns",
]);
export function projectFingerprint(project) {
  const hash = createHash("sha256");
  const chunks = [];
  const push = (str) => {
    if (str?.length >= 32768) {
      if (chunks.length) hash.update(chunks.join(""));
      chunks.length = 0;
      hash.update(str);
      return;
    }
    chunks.push(str);
    if (chunks.length >= 512) {
      hash.update(chunks.join(""));
      chunks.length = 0;
    }
  };
  const write = (value, isRoot = false) => {
    // JSON-stringify bounded chunks, keeping surrogate pairs together. The
    // resulting byte stream must exactly match JSON.stringify(value).
    if (typeof value === "string" && value.length >= 131072) {
      push('"');
      for (let i = 0; i < value.length; ) {
        let end = Math.min(i + 65536, value.length);
        const last = value.charCodeAt(end - 1);
        if (end < value.length && last >= 0xd800 && last <= 0xdbff) end--;
        push(JSON.stringify(value.slice(i, end)).slice(1, -1));
        i = end;
      }
      push('"');
      return;
    }
    if (value === null || typeof value !== "object") {
      push(JSON.stringify(value));
      return;
    }
    if (Array.isArray(value)) {
      push("[");
      for (let i = 0; i < value.length; i++) {
        if (i > 0) push(",");
        const item = value[i];
        if (
          item === undefined ||
          typeof item === "function" ||
          typeof item === "symbol"
        )
          push("null");
        else write(item);
      }
      push("]");
      return;
    }
    const keys = Object.keys(value).sort();
    push("{");
    let first = true;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (isRoot && fingerprintIgnoredKeys.has(key)) continue;
      const v = value[key];
      if (v === undefined || typeof v === "function" || typeof v === "symbol")
        continue;
      if (!first) push(",");
      first = false;
      push(JSON.stringify(key));
      push(":");
      write(v);
    }
    push("}");
  };
  write(project, true);
  if (chunks.length) hash.update(chunks.join(""));
  return hash.digest("hex");
}
