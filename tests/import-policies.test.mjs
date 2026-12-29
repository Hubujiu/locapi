import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/runtime.mjs";
import { normalizeRequest } from "../src/core.mjs";
import {
  importAPIModes,
  importPolicyAllows,
  withImportPolicies,
} from "../src/shared/import-policies.js";
import {
  assertOpenAPIReview,
  assertOpenAPIApplyReceipt,
} from "../src/shared/import-review-model.js";
import {
  apipostFileSelectionScope,
  scopedOpenAPIInput,
  assertOpenAPISubsetPlan,
} from "../src/shared/import-selection-model.js";
import { buildManualImportPlan } from "../src/manual-import-planner.mjs";
import { buildManualImportSourceGraph } from "../src/manual-import-source.mjs";
import {
  importModelModes,
  importEnvironmentModes,
  verifyClearPreview,
} from "../src/shared/import-policies.js";
import { manualImportCanonicalFixture } from "./fixtures/manual-import-source.mjs";

test("file parsing groups only incoming route variants and freezes the chosen requests", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "import-cases-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new Store(root);
  const project = await store.create("Variants");
  const session = { sessionId: "variant-import" };
  const endpoint = "https://api.example.test/orders";
  const item = (name, method, url, body = "") => ({
    name,
    method,
    url,
    bodyType: "raw",
    body,
  });
  const input = {
    selection: { mode: "all" },
    format: "auto",
    document: {
      requests: [
        item("first", "POST", endpoint, "initial"),
        item("second", "POST", endpoint + "?page=2", "second body"),
        item("other method", "GET", endpoint),
        item("other path", "POST", endpoint + "/"),
        item("other service", "POST", "https://billing.example.test/orders"),
        item("third", "POST", endpoint, "third body"),
      ],
    },
  };
  const preview = (data) =>
    store.previewManualImport(project.id, data, session);
  const standard = await preview(input);
  assert.equal(standard.items.filter((row) => row.kind === "api").length, 6);
  const grouped = { ...input, options: { fileParsingRules: "use_case" } };
  const plan = await preview(grouped);
  assert.deepEqual(plan.blockers, []);
  const apis = plan.items.filter((row) => row.kind === "api");
  const cases = plan.items.filter((row) => row.kind === "case");
  assert.equal(apis.length, 4);
  assert.equal(cases.length, 2);
  assert.ok(cases.every((row) => row.dependencies.includes(apis[0].key)));
  assert.equal((await store.get(project.id)).requests.length, 0);
  await assert.rejects(
    store.applyManualImport(
      project.id,
      { token: standard.token, input: grouped },
      session,
    ),
  );
  await assert.rejects(
    preview({ ...input, options: { fileParsingRules: "invalid" } }),
  );
  const subset = scopedOpenAPIInput(grouped, [cases[0].key]);
  const chosen = await preview(subset);
  assert.deepEqual(chosen.blockers, []);
  const receipt = await store.applyManualImport(
    project.id,
    { token: chosen.token, input: subset },
    session,
  );
  assertOpenAPIApplyReceipt(receipt, chosen);
  const saved = await new Store(root).get(project.id);
  assert.deepEqual(
    saved.requests.map((r) => r.name),
    ["first"],
  );
  assert.equal(saved.cases.length, 1);
  assert.equal(saved.cases[0].sourceRequestId, saved.requests[0].id);
  assert.equal(saved.cases[0].request.body, "second body");
  assert.equal(saved.cases[0].request.url, endpoint + "?page=2");
  assert.equal(saved.cases[0].request.authSnapshot, true);
});

test("the five import policies preview and commit only the selected resources against real versioned projects", async (t) => {
  assert.deepEqual(
    importAPIModes.map(([key]) => key),
    ["clear", "url", "url_and_folder", "ignore", "both"],
  );
  const root = await mkdtemp(join(tmpdir(), "desktop-policy-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new Store(root);
  const session = { sessionId: "local-import-test" };
  const value = (name, path = "items") => ({
    name,
    method: "GET",
    url: "https://example.invalid/" + path,
  });
  const base = {
    format: "auto",
    selection: { mode: "all" },
    document: {
      requests: [
        value("replacement"),
        value("additional", "new"),
        value("unselected", "other"),
      ],
    },
  };
  assert.strictEqual(withImportPolicies(base, {}), base);
  assert.throws(() => withImportPolicies(base, { api: "unknown" }));
  for (const [api] of importAPIModes) {
    const project = await store.create("Fixture " + api);
    project.requests = [
      normalizeRequest({ id: "before", ...value("before") }),
      normalizeRequest({ id: "keep", ...value("other", "keep") }),
    ];
    await store.save(project);
    const original = await store.previewManualImport(project.id, base, session);
    const scope = apipostFileSelectionScope(original);
    const chosen = [...scope.labels.keys()].slice(0, 2);
    const input = scopedOpenAPIInput(withImportPolicies(base, { api }), chosen);
    const plan = await store.previewManualImport(project.id, input, session);
    assert.deepEqual(plan.blockers, []);
    const excluded = assertOpenAPISubsetPlan(scope, chosen, plan, { api });
    assert.equal(
      assertOpenAPIReview(
        plan,
        project.configRevision,
        excluded,
        true,
        { api },
        project,
      ),
      true,
      api,
    );
    if (api !== "both")
      assert.equal(
        assertOpenAPIReview(plan, project.configRevision, excluded, true),
        false,
      );
    if (api === "clear") {
      assert.equal(plan.counts.trashed, 2);
      assert.equal(
        assertOpenAPIReview(
          plan,
          project.configRevision,
          excluded,
          true,
          { api },
          { requests: [] },
        ),
        false,
      );
    }
    assert.equal((await store.get(project.id)).requests[0].name, "before");
    const receipt = await store.applyManualImport(
      project.id,
      { token: plan.token, input },
      session,
    );
    assertOpenAPIApplyReceipt(receipt, plan);
    const saved = await store.get(project.id);
    const names = saved.requests.filter((r) => !r.deletedAt).map((r) => r.name);
    assert.equal(names.includes("additional"), true);
    assert.equal(names.includes("unselected"), false);
    assert.equal(names.includes("other"), api !== "clear");
    assert.equal(names.includes("before"), ["both", "ignore"].includes(api));
    assert.equal(names.includes("replacement"), api !== "ignore");
    if (api === "clear")
      assert.equal(saved.apiResourceTrash.batches.at(-1).requestIds.length, 2);
    if (api.startsWith("url"))
      assert.equal(
        saved.requests.find((r) => r.id === "before").name,
        "replacement",
      );
  }
});

test("each name policy only permits updates to its own type and exact target", () => {
  for (const [key, kind] of [
    ["samples", "case"],
    ["models", "model"],
  ]) {
    const row = { kind, targetId: "x", action: "update" };
    assert.equal(importPolicyAllows(row, { [key]: "name" }), true);
    assert.equal(importPolicyAllows(row, { [key]: "both" }), false);
    assert.equal(
      importPolicyAllows({ ...row, targetId: "" }, { [key]: "name" }),
      false,
    );
    assert.equal(
      importPolicyAllows({ ...row, kind: "globals" }, { [key]: "name" }),
      false,
    );
  }
});

const context = {
  nonce: Buffer.alloc(32, 16).toString("base64url"),
  issuedAt: 1700000000000,
  expiresAt: 1700000060000,
};
const catalogProject = () => ({
  id: "target",
  name: "Fixture",
  requests: [],
  documents: [],
  folders: [],
  cases: [],
  plans: [],
  settings: {},
  dictionary: [{ id: "old-a", name: "A", schema: { type: "string" } }],
  openapiComponents: { schemas: { "old-a": { type: "string" } } },
  environments: [
    {
      id: "keep-id",
      name: "Dev",
      variables: { old: 1, token: "old" },
      variableDefinitions: { token: { initialValue: "before" } },
    },
  ],
  currentEnvironmentId: "keep-id",
});
const all = { format: "auto", document: {}, selection: { mode: "all" } };
function catalogPlan(project, modes, source = manualImportCanonicalFixture()) {
  return buildManualImportPlan(
    project,
    buildManualImportSourceGraph(source, context),
    withImportPolicies(all, modes, project),
    context,
  );
}
test("catalog import matches by name, rewrites references and retains unrelated local variables", () => {
  assert.deepEqual(
    importModelModes.map(([value]) => value),
    ["clear", "name", "ignore", "both"],
  );
  assert.deepEqual(
    importEnvironmentModes.map(([value]) => value),
    ["name", "clear", "both", "ignore"],
  );
  const project = catalogProject(),
    before = structuredClone(project);
  const result = catalogPlan(project, {
    models: "ignore",
    environments: "name",
  });
  assert.deepEqual(result.blockers, []);
  assert.equal(result.project.dictionary.length, 2);
  assert.deepEqual(result.project.dictionary[0], project.dictionary[0]);
  assert.deepEqual(result.project.openapiComponents.schemas["old-a"], {
    type: "string",
  });
  assert.equal(
    result.project.requests[0].schema.$ref,
    "#/components/schemas/old-a",
  );
  assert.equal(result.project.environments.length, 1);
  const [env] = result.project.environments;
  assert.equal(env.id, "keep-id");
  assert.equal(env.variables.old, 1);
  assert.equal(env.variables.token, "current");
  assert.equal(env.variableDefinitions.token.initialValue, "initial");
  assert.equal(result.project.plans[0].environmentId, env.id);
  assert.deepEqual(project, before);
});

test("clear previews enumerate each catalog independently and reject missing rows and stale identities", () => {
  const project = catalogProject(),
    modes = { models: "clear", environments: "clear" };
  const result = catalogPlan(project, modes);
  assert.deepEqual(result.blockers, []);
  assert.equal(result.counts.trashed, 2);
  assert.equal(verifyClearPreview(result.items, project, modes), true);
  assert.equal(
    verifyClearPreview(result.items.slice(0, -1), project, modes),
    false,
  );
  assert.equal(
    verifyClearPreview(result.items, project, { models: "clear" }),
    false,
  );
  assert.equal(result.project.openapiComponents.schemas["old-a"], undefined);
  assert.equal(result.project.environments.length, 1);
  assert.notEqual(result.project.environments[0].id, "keep-id");
  assert.equal(
    result.project.currentEnvironmentId,
    result.project.environments[0].id,
  );
  const input = withImportPolicies(all, modes, project);
  project.environments.push({ id: "new", name: "New", variables: {} });
  assert.throws(
    () =>
      buildManualImportPlan(
        project,
        buildManualImportSourceGraph(manualImportCanonicalFixture(), context),
        input,
        context,
      ),
    { code: "MANUAL_IMPORT_SELECTION_INVALID" },
  );
});

test("existing references, ambiguous environment names and absent imports block clear or merge without partial edits", () => {
  const project = catalogProject();
  project.requests.push({
    id: "local",
    name: "linked",
    method: "GET",
    url: "/item",
    schema: { $ref: "#/components/schemas/old-a" },
  });
  project.plans.push({
    id: "run",
    name: "Existing",
    environmentId: "keep-id",
    steps: [],
  });
  const result = catalogPlan(project, {
    models: "clear",
    environments: "clear",
  });
  assert.deepEqual(result.project, project);
  assert.ok(
    result.blockers.some((b) => b.code === "unselected_model_consumer"),
  );
  assert.ok(
    result.blockers.some((b) => b.code === "unselected_environment_consumer"),
  );
  project.environments.push({ id: "duplicate", name: "Dev", variables: {} });
  assert.ok(
    catalogPlan(project, { environments: "name" }).blockers.some(
      (b) => b.code === "ambiguous_environment_match",
    ),
  );
  const none = catalogPlan(
    catalogProject(),
    { models: "clear", environments: "clear" },
    { requests: [] },
  );
  assert.ok(
    none.blockers.some((b) => b.code === "clear_without_incoming_models"),
  );
  assert.ok(
    none.blockers.some((b) => b.code === "clear_without_incoming_environments"),
  );
});

test("ignoring environments leaves them untouched, rejects dangling dependencies and keeps the protected default on replacement", () => {
  const project = catalogProject();
  const source = {
    environments: [{ id: "local", name: "another", variables: { x: "test" } }],
  };
  const result = catalogPlan(project, { environments: "ignore" }, source);
  assert.deepEqual(result.blockers, []);
  assert.deepEqual(result.project, project);
  assert.equal(result.noOp, true);
  assert.equal(result.items[0].reason, "environment_excluded");
  const dependent = catalogPlan(project, { environments: "ignore" });
  assert.ok(
    dependent.blockers.some(
      (b) => b.code === "unavailable_required_dependency",
    ),
  );
  assert.deepEqual(dependent.project, project);
  project.nativeMCPDefaults = { environmentId: "keep-id" };
  const replaced = catalogPlan(project, { environments: "clear" }, source);
  assert.deepEqual(replaced.blockers, []);
  assert.deepEqual(replaced.project.environments[0], project.environments[0]);
  assert.equal(replaced.project.environments.length, 2);
  assert.equal(replaced.counts.trashed, 0);
});

test("preview and apply keep the reviewed model and environment scope across a real store reopen", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "desktop-catalog-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new Store(root),
    session = { sessionId: "catalog-test" };
  let owner = await store.create("Catalog");
  owner.dictionary = [
    { id: "before", name: "Before", schema: { type: "string" } },
  ];
  owner.openapiComponents = { schemas: { before: { type: "string" } } };
  owner.environments[0].variables = { local: "keep" };
  await store.save(owner);
  const oldId = owner.environments[0].id;
  const env = (name) =>
    JSON.stringify({
      _postman_variable_scope: "environment",
      name,
      values: [{ key: "v", value: "imported", enabled: true }],
    });
  async function apply(format, document, policies) {
    const base = { format, document, selection: { mode: "all" } };
    const input = withImportPolicies(base, policies, owner);
    const plan = await store.previewManualImport(owner.id, input, session);
    assert.deepEqual(plan.blockers, []);
    assert.equal(
      assertOpenAPIReview(
        plan,
        owner.configRevision,
        undefined,
        format !== "openapi",
        policies,
        owner,
      ),
      true,
    );
    assert.equal(
      (await store.get(owner.id)).configRevision,
      owner.configRevision,
    );
    const receipt = await store.applyManualImport(
      owner.id,
      { token: plan.token, input },
      session,
    );
    assertOpenAPIApplyReceipt(receipt, plan);
    owner = await new Store(root).get(owner.id);
  }
  await apply("postman", env(owner.environments[0].name), {
    environments: "name",
  });
  assert.equal(owner.environments[0].id, oldId);
  assert.deepEqual(owner.environments[0].variables, {
    local: "keep",
    v: "imported",
  });
  await apply("postman", env("Imported"), { environments: "clear" });
  assert.equal(owner.environments.length, 1);
  assert.equal(owner.environments[0].name, "Imported");
  assert.equal(owner.currentEnvironmentId, owner.environments[0].id);
  await apply(
    "openapi",
    JSON.stringify({
      openapi: "3.0.3",
      info: { title: "Fixture", version: "1" },
      paths: {
        "/items": {
          get: {
            responses: {
              200: {
                description: "OK",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/Item" },
                  },
                },
              },
            },
          },
        },
      },
      components: { schemas: { Item: { type: "object" } } },
    }),
    { models: "clear" },
  );
  assert.equal(owner.openapiComponents.schemas.before, undefined);
  assert.equal(Object.keys(owner.openapiComponents.schemas).length, 1);
  assert.equal(owner.requests.length, 1);
});
