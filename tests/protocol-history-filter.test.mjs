import test from "node:test";
import assert from "node:assert/strict";
import { filterProtocolHistory } from "../src/shared/protocol-history-model.js";
const project = {
  id: "p",
  protocolRuns: [
    {
      id: "one",
      type: "socketio",
      status: "unknown",
      result: { events: [{ body: "Needle 中文" }] },
    },
    { runId: "two", type: "grpc", result: { status: { code: 0 } } },
    { id: "three", type: "tcp", status: "failed" },
    { id: "four", type: "socketio", status: "failed" },
  ],
};
test("AND filters full saved content without mutation, including unknown evidence", () => {
  const before = structuredClone(project);
  assert.deepEqual(filterProtocolHistory(project), [0, 1, 2, 3]);
  assert.deepEqual(
    filterProtocolHistory(project, { query: "  NEEDLE 中文 " }),
    [0],
  );
  assert.deepEqual(
    filterProtocolHistory(project, { type: "socketio", status: "failed" }),
    [3],
  );
  assert.deepEqual(
    filterProtocolHistory(project, { status: "gRPC 状态码 0" }),
    [1],
  );
  assert.deepEqual(
    filterProtocolHistory(project, { query: "[invalid regex" }),
    [],
  );
  assert.deepEqual(project, before);
});

test("empty and unknown types/states stay honest", () => {
  assert.deepEqual(filterProtocolHistory({ id: "p" }), []);
  const p = { id: "p", protocolRuns: [{ id: "a" }] };
  assert.deepEqual(
    filterProtocolHistory(p, { type: "未知协议", status: "未提供状态" }),
    [0],
  );
});

test("session state is explicitly labeled, not fabricated business success", () => {
  const p = {
    id: "p",
    protocolRuns: [
      {
        id: "stopped",
        type: "socketio",
        result: { state: "stopped", recordSaved: false },
      },
    ],
  };
  assert.deepEqual(filterProtocolHistory(p, { status: "会话状态 stopped" }), [
    0,
  ]);
  assert.deepEqual(filterProtocolHistory(p, { status: "success" }), []);
});
