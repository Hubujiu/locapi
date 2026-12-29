import test from "node:test";
import assert from "node:assert/strict";
import { resolveApipostFunctionTemplate } from "../src/apipost-function-templates.mjs";
import { parseApipostFunctionTemplate } from "../src/shared/apipost-function-template.js";
import { dateFormatPresets } from "../src/shared/date-formats.js";
import { resolveDynamicValue } from "../src/dynamic-values.mjs";

test("all date presets format the same instant in the selected offset in native fields", async () => {
  const date = "2024-02-29T23:30:05.123Z";
  const expected = [
    "2024-03-01",
    "2024-03-01 01:30:05",
    "2024-03-01T01:30:05",
    "2024-03-01T01:30:05+02:00",
    "24",
    "2024",
    "3",
    "03",
    "Mar",
    "March",
    "1",
    "01",
    "5",
    "Fr",
    "Fri",
    "Friday",
    "1",
    "01",
    "1",
    "01",
    "30",
    "30",
    "5",
    "05",
    "123",
    "+02:00",
    "+0200",
    "AM",
    "am",
    "1",
    "1st",
    "1",
    "01",
    String(Math.floor(Date.parse(date) / 1000)),
    String(Date.parse(date)),
  ];
  const run = (value, pattern, offset = "+02:00") =>
    resolveDynamicValue(
      {
        source: "fixed",
        value,
        formTransforms: [
          { kind: "builtin", name: "format", args: [pattern, offset] },
        ],
      },
      {},
    );
  assert.equal(dateFormatPresets.length, expected.length);
  for (const [index, pattern] of dateFormatPresets.entries()) {
    assert.equal(await run(date, pattern), expected[index], pattern);
    parseApipostFunctionTemplate("{{token|format(" + pattern + ",+02:00)}}");
  }
  assert.equal(await run(expected.at(-1), "SSS"), "123");
  assert.equal(await run(expected.at(-2), "YYYY-MM-DD"), "2024-03-01");
  await assert.rejects(run("2024-02-30", "D"), /日期/);
  await assert.rejects(run(date, "undefined"), /格式/);
  await assert.rejects(run(date, "YYYY-MM-DD", "+28:00"), /时区/);
  assert.equal(
    await resolveApipostFunctionTemplate(
      "{{'2024-02-29T23:30:05Z'|format(dddd,+02:00)}}",
      [],
      "body",
    ),
    "Friday",
  );
});

test("source date format subset keeps explicit timezones and numeric calendar tokens", async () => {
  for (const [expression, expected] of [
    [
      "{{'2024-02-29T23:30:00Z'|format(YYYY-MM-DD HH:mm:ss,+02:00)}}",
      "2024-03-01 01:30:00",
    ],
    ["{{'2024-01-01T00:30:00+02:00'|format}}", "2023-12-31 22:30:00"],
    [
      "{{'2024-01-01T00:30:00.123Z'|format(YY/M/D H:m:s.SSS Z ZZ,-05:00)}}",
      "23/12/31 19:30:0.123 -05:00 -0500",
    ],
    [
      "{{'2024-01-01T00:30:00Z'|format([UTC] YYYY-MM-DDTHH:mm:ss[Z])}}",
      "UTC 2024-01-01T00:30:00Z",
    ],
  ])
    assert.equal(
      await resolveApipostFunctionTemplate(expression, [], "body"),
      expected,
    );
});

test("date format rejects unknown tokens, implicit zones and custom-code mixtures", async () => {
  for (const suffix of [
    "format(unsupported)",
    "format(YYYY-MM-DD,+05:30)",
    "format(YYYY,+15:00)",
    "format(YYYY,UTC)",
    "format(YYYY,+00:00,extra)",
    "format(" + "Y".repeat(257) + ")",
  ])
    assert.throws(() =>
      parseApipostFunctionTemplate("{{'2024-01-01T00:00:00Z'|" + suffix + "}}"),
    );
  for (const token of [
    "2024-01-01",
    "2024-01-01T00:00:00",
    "not-a-date",
    "2024-02-30T00:00:00Z",
    0,
    null,
  ])
    await assert.rejects(
      resolveApipostFunctionTemplate("{{token|format}}", [], "body", { token }),
      /ISO|时间/,
    );
  assert.throws(
    () => parseApipostFunctionTemplate("{{$function.fn_seed(x)|format}}"),
    /共享函数/,
  );
});
