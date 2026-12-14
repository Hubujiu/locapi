import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveDynamicValue,
  resolveDynamicRequest,
} from "../src/dynamic-values.mjs";
import { interpolate, runPlan, snapshotPlan } from "../src/core.mjs";
import {
  clearFormDynamic,
  insertFormDynamic,
} from "../src/shared/form-dynamic-model.js";
const functions = [
  { name: "double", kind: "transform", body: "return text * 2;" },
];
test("Faker and ordered form transforms use bounded generators and custom functions at execution", async () => {
  const name = "$fakerjs.Airline.aircraftType";
  const generated = await resolveDynamicValue(
    { source: "faker", value: name },
    { [name]: "shadowed" },
  );
  assert.match(generated, /^(narrowbody|regional|widebody)$/);
  await assert.rejects(
    resolveDynamicValue(
      { source: "faker", value: "$fakerjs.Unknown.method" },
      {},
    ),
    /Faker/,
  );
  const spec = {
    source: "fixed",
    value: "alpha 001",
    formTransforms: [
      { kind: "builtin", name: "upper", args: [] },
      { kind: "custom", name: "wrap" },
      { kind: "builtin", name: "concat", args: ["|!"] },
    ],
  };
  const row = insertFormDynamic({ key: "title", value: "base-" }, spec);
  const request = await resolveDynamicRequest(
    { bodyType: "urlencoded", form: [row] },
    {},
    [{ name: "wrap", kind: "transform", body: "return '[' + text + ']';" }],
    interpolate,
  );
  assert.equal(request.form[0].value, "base-[ALPHA 001]|!");
  await assert.rejects(
    resolveDynamicValue(
      {
        ...spec,
        formTransforms: [
          { kind: "builtin", name: "padEnd", args: ["100000000", "x"] },
        ],
      },
      {},
    ),
    /填充长度/,
  );
});
test("form insertions preserve literal text and evaluate Mock and variable fragments in order", async () => {
  const row = insertFormDynamic(
    { key: "field", value: "prefix-XX-{{plain}}" },
    { source: "mock", value: "@integer(2,2)", type: "integer" },
    { start: 7, end: 9 },
  );
  const composed = insertFormDynamic(row, {
    source: "variable",
    value: "literal",
  });
  const wrapped = insertFormDynamic(
    {
      key: "wrapped",
      value: "unused",
      dynamic: { source: "variable", value: "$isoTimestamp" },
    },
    { source: "mock", value: "@integer(2,2)", type: "integer" },
  );
  const scope = { plain: "text", literal: "{{unresolved}}" };
  for (const bodyType of ["form-data", "urlencoded"]) {
    const resolved = await resolveDynamicRequest(
      { bodyType, form: [composed, wrapped, { ...composed, enabled: false }] },
      scope,
      [],
      interpolate,
    );
    assert.equal(resolved.form[0].value, "prefix-2-text{{unresolved}}");
    assert.match(resolved.form[1].value, /^\d{4}-\d{2}-\d{2}T.*Z2$/);
    assert.equal(resolved.form[2].value, "");
    assert.equal(resolved.form[0].dynamic, undefined);
  }
  assert.deepEqual(clearFormDynamic(composed), {
    key: "field",
    value: "prefix--{{plain}}",
  });
  assert.equal(
    await resolveDynamicValue(
      { source: "variable", value: "$isoTimestamp" },
      { $isoTimestamp: "global" },
    ),
    "global",
  );
});
test("dynamic values use typed variables, ordered transforms and preserve returned literals", async () => {
  assert.equal(
    await resolveDynamicValue(
      { source: "variable", value: "n", functions: ["double", "double"] },
      { n: 3 },
      functions,
    ),
    12,
  );
  const r = await resolveDynamicRequest(
    {
      query: [
        {
          key: "x",
          value: "",
          dynamic: { source: "fixed", value: "{{untouched}}" },
        },
      ],
    },
    {},
    functions,
    interpolate,
  );
  assert.equal(r.query[0].value, "{{untouched}}");
  assert.equal(r.query[0].dynamic, undefined);
  await assert.rejects(
    resolveDynamicValue(
      { source: "variable", value: "missing" },
      {},
      functions,
    ),
  );
  await assert.rejects(
    resolveDynamicValue(
      { source: "fixed", value: 1, functions: ["missing"] },
      {},
      functions,
    ),
  );
});
test("dynamic request execution uses final pre-script scope and snapshotted functions", async () => {
  const plan = snapshotPlan({
    name: "dynamic",
    functions,
    steps: [
      {
        request: {
          url: "http://example.test",
          beforeScript: "apt.setVar('n', 4);",
          query: [
            {
              key: "n",
              value: "",
              dynamic: {
                source: "variable",
                value: "n",
                functions: ["double"],
              },
            },
          ],
        },
      },
    ],
  });
  let captured;
  const result = await runPlan(plan, { n: 1 }, async (r) => {
    captured = r;
    return { status: 200, body: "{}", headers: {} };
  });
  assert.equal(captured.query[0].value, "8");
  assert.equal(result.results[0].status, "passed");
  plan.steps[0].request.query[0].dynamic.functions = ["gone"];
  let called = false;
  const failed = await runPlan(plan, {}, async () => {
    called = true;
  });
  assert.equal(called, false);
  assert.equal(failed.results[0].status, "failed");
});
test("disabled dynamic rows skip evaluation and files cannot transform", async () => {
  const request = {
    query: [
      {
        key: "off",
        value: "",
        enabled: false,
        dynamic: { source: "variable", value: "missing" },
      },
    ],
  };
  await resolveDynamicRequest(request, {}, [], interpolate);
  await assert.rejects(
    resolveDynamicRequest(
      { form: [{ type: "file", dynamic: { source: "fixed", value: "x" } }] },
      {},
      [],
      interpolate,
    ),
  );
});

test("dynamic values reject invalid JSON and excessive aggregate work before evaluation", async () => {
  for (const value of [NaN, Infinity, undefined, { nested: undefined }])
    await assert.rejects(
      resolveDynamicValue({ source: "fixed", value }, {}, []),
    );
  await assert.rejects(
    resolveDynamicRequest(
      {
        query: Array.from({ length: 21 }, () => ({
          key: "x",
          value: "",
          dynamic: { source: "fixed", value: 1, functions: ["double"] },
        })),
      },
      {},
      functions,
      interpolate,
    ),
    /最多20/,
  );
  const result = await resolveDynamicRequest(
    {
      query: [
        {
          key: "x",
          value: "{{unused}}",
          dynamic: { source: "fixed", value: 0 },
        },
      ],
    },
    {},
    [],
    interpolate,
  );
  assert.equal(result.query[0].value, "0");
});

test("raw Body dynamic tokens preserve typed JSON and do not interpolate generated strings", async () => {
  const request = {
    body: '{"n":{{@value:one}},"text":{{@value:two}},"v":"{{v}}"}',
    bodyDynamic: {
      one: {
        source: "variable",
        value: "n",
        functions: ["double"],
        format: "json",
      },
      two: { source: "fixed", value: 'a"{{literal}}', format: "json" },
    },
  };
  const result = await resolveDynamicRequest(
    request,
    { n: 3, v: "ok" },
    functions,
    interpolate,
  );
  assert.deepEqual(JSON.parse(result.body), {
    n: 6,
    text: 'a"{{literal}}',
    v: "ok",
  });
  assert.equal(result.bodyDynamic, undefined);
  await assert.rejects(
    resolveDynamicRequest({ body: "{{@value:missing}}" }, {}, [], interpolate),
    /不存在/,
  );
});

test("Mock dynamic sources are seeded, typed and feed transforms without arbitrary evaluation", async () => {
  const spec = {
    source: "mock",
    value: "@integer(7,7)",
    type: "integer",
    seed: 42,
    functions: ["double"],
  };
  assert.equal(await resolveDynamicValue(spec, {}, functions), 14);
  const name = { source: "mock", value: "@cname()", type: "string", seed: 42 };
  assert.equal(
    await resolveDynamicValue(name, {}, []),
    await resolveDynamicValue(name, {}, []),
  );
  await assert.rejects(
    resolveDynamicValue({ ...name, value: "@execute()" }, {}, []),
  );
  await assert.rejects(resolveDynamicValue({ ...name, seed: -1 }, {}, []));
});

test("dynamic value budgets measure serialized UTF-8 bytes across fixed and variable sources", async () => {
  const fits = "界".repeat(21844) + "ab";
  assert.equal(Buffer.byteLength(JSON.stringify(fits), "utf8"), 65536);
  assert.equal(
    await resolveDynamicValue({ source: "fixed", value: fits }, {}),
    fits,
  );
  assert.equal(
    await resolveDynamicValue(
      { source: "variable", value: "text" },
      { text: fits },
    ),
    fits,
  );
  const exceeds = fits + "x";
  for (const [spec, variables] of [
    [{ source: "fixed", value: exceeds }, {}],
    [{ source: "variable", value: "text" }, { text: exceeds }],
    [{ source: "fixed", value: "🙂".repeat(16384) }, {}],
  ])
    await assert.rejects(resolveDynamicValue(spec, variables), /64KiB/);
});

test("dynamic transforms stop between calls at the shared monotonic deadline", async () => {
  const { performance } = await import("node:perf_hooks");
  const prior = Object.getOwnPropertyDescriptor(performance, "now");
  let clock = 0;
  let resolve;
  try {
    Object.defineProperty(performance, "now", {
      configurable: true,
      value: () => clock,
    });
    ({ resolveDynamicValue: resolve } = await import(
      "../src/dynamic-values.mjs?clock-boundary"
    ));
  } finally {
    if (prior) Object.defineProperty(performance, "now", prior);
    else delete performance.now;
  }
  const first = {
    name: "advance",
    kind: "transform",
    get body() {
      clock = 501;
      return "return text + 1;";
    },
  };
  const spec = { source: "fixed", value: 1, functions: ["advance", "missing"] };
  await assert.rejects(resolve(spec, {}, [first], 500), /超过5秒总预算/);
  clock = 0;
  assert.equal(
    await resolve({ ...spec, functions: ["advance"] }, {}, [first], 501),
    2,
  );
});

test("every dynamic transform result must fit 64 KiB UTF-8 before a downstream transform can shrink it", async () => {
  const expand = {
    name: "expand",
    kind: "transform",
    body: "return '中'.repeat(text);",
  };
  const shrink = {
    name: "shrink",
    kind: "transform",
    body: "return text.length;",
  };
  const evaluate = (value) =>
    resolveDynamicValue(
      { source: "fixed", value, functions: ["expand", "shrink"] },
      {},
      [expand, shrink],
    );
  assert.equal(await evaluate(21844), 21844);
  await assert.rejects(evaluate(21845), /64KiB/);
});

test("dynamic quotas count live row and body occurrences and reject excessive chains before lookup", async () => {
  const fixed = { source: "fixed", value: 7 };
  const request = (count) => ({
    query: Array.from({ length: count }, (_, i) => ({
      key: "q" + i,
      value: "",
      dynamic: fixed,
    })),
    body: "{{@value:x}}",
    bodyDynamic: {
      x: { ...fixed, format: "json" },
      unused: { ...fixed, format: "text" },
    },
  });
  const input = request(99);
  assert.equal(
    (await resolveDynamicRequest(input, {}, [], interpolate)).body,
    "7",
  );
  assert.equal(input.bodyDynamic.unused.format, "text");
  await assert.rejects(
    resolveDynamicRequest(request(100), {}, [], interpolate),
    /最多100个/,
  );
  const transform = (n) =>
    resolveDynamicValue(
      { ...fixed, functions: Array(n).fill("missing") },
      {},
      [],
    );
  await assert.rejects(transform(10), /函数不存在/);
  await assert.rejects(transform(11), /10/);
});
