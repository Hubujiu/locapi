import assert from "node:assert/strict";
import test from "node:test";
import {
  httpResponseCookieFields,
  httpResponseCookieLines,
  httpResponseHeaderRows,
} from "../src/shared/http-response-headers.js";

test("completed response projects only transport strings without losing arrays, commas, or leading zeros", () => {
  const cookies = Object.freeze(["first=0007; Path=/", "second=two; Path=/"]);
  const headers = Object.freeze({
    "x-literal": "0007, a,, b",
    "x-empty": "",
    "set-cookie": cookies,
  });
  const response = Object.freeze({
    status: 403,
    headers,
    scriptResponse: { status: 200, headers: { "x-pretend": "not network" } },
  });
  assert.deepEqual(httpResponseHeaderRows(response), [
    ["x-literal", "0007, a,, b"],
    ["x-empty", ""],
    ["set-cookie", cookies[0]],
    ["set-cookie", cookies[1]],
  ]);
  assert.deepEqual(httpResponseHeaderRows({ status: 204, headers: {} }), []);
  for (const incomplete of [
    null,
    { status: 0, headers },
    { error: "no response", headers },
    { status: 400, scriptResponse: { headers } },
    { status: "200", headers },
    { status: 200, headers: { malformed: [7] } },
  ])
    assert.equal(httpResponseHeaderRows(incomplete), null);
});

test("cookie display keeps separate transport values and server-supplied attributes", () => {
  const first =
    'id="00=7"; Domain=.Example.COM; pAtH=/audit; Expires=Fri, 04 Dec 2026 07:30:00 GMT; HttpOnly; Secure; SameSite=Lax';
  const second = "id=; Path=/other";
  const malformed = "legacy-token; Secure";
  const response = {
    status: 200,
    headers: { "Set-Cookie": [first, second, malformed], "x-content": "a,b" },
  };
  assert.deepEqual(httpResponseCookieLines(response), [
    first,
    second,
    malformed,
  ]);
  assert.deepEqual(httpResponseCookieFields(first), [
    "id",
    '"00=7"',
    ".Example.COM",
    "/audit",
    "Fri, 04 Dec 2026 07:30:00 GMT",
    "✓",
    "✓",
  ]);
  assert.deepEqual(httpResponseCookieFields(second), [
    "id",
    "",
    null,
    "/other",
    null,
    null,
    null,
  ]);
  assert.deepEqual(httpResponseCookieFields(malformed), [
    null,
    malformed,
    null,
    null,
    null,
    null,
    null,
  ]);
  const scalar = "only=1, x=2; Path=/";
  assert.deepEqual(
    httpResponseCookieLines({ status: 200, headers: { "set-cookie": scalar } }),
    [scalar],
  );
  assert.deepEqual(httpResponseCookieLines({ status: 204, headers: {} }), []);
  assert.equal(
    httpResponseCookieLines({ status: 0, headers: response.headers }),
    undefined,
  );
});
