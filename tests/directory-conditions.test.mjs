import test from "node:test";
import assert from "node:assert/strict";
import { filterDirectoryRows } from "../src/shared/directory-list-model.js";

test("directory filters combine any selected value with exclusions across fields", () => {
  const rows = [
    { name: "A", requestType: "HTTP", tags: ["blue", "red"] },
    { name: "B", requestType: "SSE", tags: [] },
    { name: "C", requestType: "HTTP", tags: ["blue"] },
    { name: "D", requestType: "gRPC", tags: [] },
  ];
  const filters = [
    { field: "method", options: new Set(["HTTP", "SSE"]) },
    { field: "tags", operator: "exclude", options: new Set(["red", "green"]) },
    { field: "folder", operator: "exclude", options: new Set() },
  ];
  const names = () => filterDirectoryRows(rows, "", filters).map((r) => r.name);
  assert.deepEqual(names(), ["B", "C"]);
  filters[1].operator = "include";
  assert.deepEqual(names(), ["A"]);
});
