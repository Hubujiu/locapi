import { expect, test } from "nsh/test";
import { postExecute, postSample } from "../project-api";

test("sample keeps the encoded path, schema, Socket.IO flag and cancellation signal", async () => {
  const controller = new AbortController();
  const input = {
    schema: { type: "boolean", default: false },
    socketioExample: true,
  };
  const calls: unknown[][] = [];
  const result = await postSample(
    async (...args) => {
      calls.push(args);
      return { sample: false };
    },
    "/projects/a%2Fb",
    input,
    controller.signal,
  );
  expect(calls.length).toBe(1);
  expect(calls[0].slice(0, 3)).toEqual([
    "/projects/a%2Fb/sample",
    "POST",
    input,
  ]);
  expect(calls[0][3] === controller.signal).toBe(true);
  expect(result.sample).toBe(false);
});

test("execute forwards each send once and distinguishes omitted Mock recognition from false", async () => {
  const calls: unknown[][] = [];
  const reply = {
    runId: "r",
    outcome: "passed",
    status: 200,
    body: "one\ntwo",
  };
  const send = async (...args: unknown[]) => {
    calls.push(args);
    return reply;
  };
  const input = {
    request: { method: "GET" },
    runId: "r",
    environmentId: "env",
  };
  expect(await postExecute(send, "/projects/demo", input)).toEqual(reply);
  const manual = { ...input, recognizeMock: false };
  await postExecute(send, "/projects/demo", manual);
  expect(calls).toEqual([
    ["/projects/demo/execute", "POST", input],
    ["/projects/demo/execute", "POST", manual],
  ]);
  expect(Object.hasOwn(calls[0][2] as object, "recognizeMock")).toBe(false);
});
