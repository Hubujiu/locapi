import assert from "node:assert/strict";
import test from "node:test";
import { createPlanPickerSelection } from "../src/shared/plan-picker-model.js";
import { planPickerEntries } from "../src/shared/plan-picker-model.js";

test("picker trees combine requests in nested folders and exclude deleted ones", () => {
  const root = { id: "root" };
  const accounts = { id: "accounts", folder: "Fixtures/Accounts" };
  const payments = { id: "payments", folder: "Fixtures/Payments" };
  const direct = { id: "direct", folder: "Fixtures" };
  const unusual = { id: "unusual", folder: "older//flat" };
  assert.deepEqual(
    planPickerEntries([
      root,
      accounts,
      payments,
      direct,
      unusual,
      { id: "deleted", folder: "Hidden", deletedAt: "previously" },
    ]),
    [
      {
        name: "Fixtures",
        children: [
          { name: "Accounts", children: [{ request: accounts }] },
          { name: "Payments", children: [{ request: payments }] },
          { request: direct },
        ],
      },
      { name: "older//flat", children: [{ request: unusual }] },
      { request: root },
    ],
  );
});

test("folder selection keeps outside IDs and adds only missing descendants in order", () => {
  const selection = createPlanPickerSelection();
  const ids = ["create", "read", "nested", "delete"];
  assert.deepEqual(selection.state(ids), { checked: false, mixed: false });
  selection.set("outside", true);
  selection.toggleFolder(ids);
  assert.deepEqual(selection.ids(), ["outside", ...ids]);
  assert.deepEqual(selection.state(ids), { checked: true, mixed: false });
  selection.set("create", false);
  assert.deepEqual(selection.state(ids), { checked: false, mixed: true });
  selection.toggleFolder(ids);
  assert.deepEqual(selection.ids(), [
    "outside",
    "read",
    "nested",
    "delete",
    "create",
  ]);
  selection.toggleFolder(ids);
  assert.deepEqual(selection.ids(), ["outside"]);
  assert.deepEqual(selection.state(ids), { checked: false, mixed: false });
  assert.deepEqual(createPlanPickerSelection().ids(), []);
});
