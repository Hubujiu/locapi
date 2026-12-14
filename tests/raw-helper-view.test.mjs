import assert from "node:assert/strict";
import test from "node:test";
import { resolveDynamicRequest } from "../src/dynamic-values.mjs";
import { interpolate } from "../src/core.mjs";
import { debugEnvironment } from "../src/environments.mjs";
import { effectiveScopes, projectScopes } from "../src/variable-scopes.mjs";

import { matchesRawHelperEntry } from "../src/shared/raw-helper-model.js";
import { bodyDynamicToken } from "../src/shared/raw-helper-model.js";
import { rawHelperFixedValue } from "../src/shared/raw-helper-model.js";

import { rawHelperVariableNames } from "../src/shared/raw-helper-model.js";

const entry = {
  id: 'id" data-test="escape',
  key: "RequestId",
  note: "手工输入",
  description: "描述 <img src=x>",
  type: "string",
  default: "non-searchable value",
};

test("Raw helper search matches only actual parameter names, notes, or descriptions", () => {
  for (const query of ["", "  requestid  ", "输入", "描述"])
    assert(matchesRawHelperEntry(entry, query));
  for (const query of ["string", "non-searchable value", "absent"])
    assert(!matchesRawHelperEntry(entry, query));
});

test("fixed chooser preview agrees with the existing no-transform body token contract", async () => {
  const id = "owned-fixed-draft";
  const text = '  local "fixed" 中文 {{ordinary text}}  ';
  const { preview, spec } = rawHelperFixedValue(text);
  const draft = {
    url: "http://127.0.0.1:38982/verification",
    method: "POST",
    bodyType: "json",
    body: bodyDynamicToken(id),
    bodyDynamic: { [id]: spec },
  };
  const savedDraft = structuredClone(draft);
  const resolved = await resolveDynamicRequest(draft, {}, [], interpolate);
  assert.equal(resolved.body, preview);
  assert.equal(JSON.parse(resolved.body), text);
  assert.deepEqual(draft, savedDraft);
  assert.deepEqual(spec, {
    source: "fixed",
    value: text,
    format: "json",
    functions: [],
  });
});

test("fixed chooser rejects missing and oversized serialized values before insertion", () => {
  assert.equal(rawHelperFixedValue(""), null);
  assert.equal(rawHelperFixedValue(undefined), null);
  assert(rawHelperFixedValue("x".repeat(65534)));
  assert.equal(rawHelperFixedValue("x".repeat(65535)), null);
  assert.equal(rawHelperFixedValue("中".repeat(22000)), null);
});

test("variable names are read only from the current owned request and its live collection", () => {
  const neverRead = () => {
    throw Error("unrelated or secret value accessor invoked");
  };
  const request = { postmanCollectionId: "own" };
  const picked = {
    id: "own",
    variables: {
      collectionWinner: "value",
      envWinner: "loses",
      onlyCollection: "value",
    },
  };
  Object.defineProperty(picked, "definitions", {
    enumerable: true,
    get: neverRead,
  });
  Object.defineProperty(picked.variables, "noValueRead", {
    enumerable: true,
    get: neverRead,
  });
  const unrelated = { id: "other" };
  Object.defineProperty(unrelated, "variables", {
    enumerable: true,
    get: neverRead,
  });
  const project = {
    requests: [request],
    postmanCollections: { items: [unrelated, picked] },
    globalVariables: {
      onlyGlobal: "value",
      collectionWinner: "loses",
      envWinner: "loses",
    },
    environments: [
      { id: "active", variables: { envWinner: "value", onlyEnv: "value" } },
    ],
  };
  const labels = Object.fromEntries(
    rawHelperVariableNames(project, "active", request).map(
      ({ name, scope }) => [name, scope],
    ),
  );
  assert.deepEqual(labels, {
    onlyGlobal: "全局变量",
    collectionWinner: "集合变量",
    envWinner: "环境变量",
    onlyCollection: "集合变量",
    noValueRead: "集合变量",
    onlyEnv: "环境变量",
  });
  assert.throws(
    () => rawHelperVariableNames(project, "active", { ...request }),
    /不属于此项目/,
  );
  project.postmanCollections.items = [unrelated];
  assert.throws(
    () => rawHelperVariableNames(project, "active", request),
    /集合不可用/,
  );
});

test("chooser winners match the real Debug environment and scope precedence without dispatch", () => {
  const request = { postmanCollectionId: "own" };
  const collectionVariables = {
    collectionWinner: "collection",
    envWinner: "collection",
    onlyCollection: "collection",
  };
  const project = {
    id: "owned-helper-fixture",
    requests: [request],
    globalVariables: {
      onlyGlobal: "global",
      collectionWinner: "global",
      envWinner: "global",
    },
    environments: [
      {
        id: "active",
        variables: { envWinner: "environment", onlyEnv: "environment" },
      },
    ],
    postmanCollections: {
      items: [
        {
          id: "own",
          variables: collectionVariables,
          definitions: Object.fromEntries(
            Object.keys(collectionVariables).map((key) => [
              key,
              { type: "string" },
            ]),
          ),
        },
      ],
    },
  };
  const debug = debugEnvironment(
    project,
    "active",
    new Map(),
    request.postmanCollectionId,
  );
  const scopes = effectiveScopes(
    projectScopes(
      project,
      debug.environment.id,
      debug.variables,
      request.postmanCollectionId,
    ),
  );
  const scopeLabels = {
    global: "全局变量",
    collection: "集合变量",
    environment: "环境变量",
  };
  const expected = Object.fromEntries(
    Object.entries(scopes).map(([name, value]) => [name, scopeLabels[value]]),
  );
  assert.deepEqual(
    { ...scopes },
    {
      onlyGlobal: "global",
      collectionWinner: "collection",
      envWinner: "environment",
      onlyCollection: "collection",
      onlyEnv: "environment",
    },
  );
  const actual = Object.fromEntries(
    rawHelperVariableNames(project, "active", request).map(
      ({ name, scope }) => [name, scope],
    ),
  );
  assert.deepEqual(actual, expected);
});

test("variable options read only names and prioritize the active environment", () => {
  const neverRead = () => {
    throw Error("secret value accessor invoked");
  };
  const globals = { duplicate: "private global", globalName: "private value" };
  Object.defineProperty(globals, "privateName", {
    enumerable: true,
    get: neverRead,
  });
  const selected = { duplicate: "private env", activeName: "private value" };
  Object.defineProperty(selected, "quoted'Name", {
    enumerable: true,
    get: neverRead,
  });
  const entries = rawHelperVariableNames(
    {
      globalVariables: globals,
      environments: [
        { id: "active", variables: selected },
        { id: "other", variables: { unrelatedName: "private value" } },
      ],
    },
    "active",
  );
  assert.deepEqual(
    entries.map((entry) => [entry.name, entry.scope]),
    [
      ["duplicate", "环境变量"],
      ["globalName", "全局变量"],
      ["privateName", "全局变量"],
      ["activeName", "环境变量"],
      ["quoted'Name", "环境变量"],
    ],
  );
});
