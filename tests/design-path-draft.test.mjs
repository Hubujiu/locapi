import assert from "node:assert/strict";
import test from "node:test";
import {
  boundDesignPathNames,
  designPathNames,
} from "../src/shared/design-path-model.js";

const absolute = "http://127.0.0.1:38982/verification";
test("recognizes only whole braced path segments; handles duplicates without binding non-path/partial text", () => {
  for (const source of [absolute, "/verification", "{{base}}/verification"]) {
    assert.deepEqual(
      designPathNames(source + "/{one}/{two}/{one}?x={query}#{fragment}"),
      ["one", "two"],
    );
    assert.deepEqual(designPathNames(source + "/{one}/{two}?x={one}"), ["two"]);
    assert.deepEqual(designPathNames(source + "/{one}/{one}.txt"), []);
    assert.deepEqual(
      designPathNames(source + "/:id/{{variable}}/%7Bid%7D/{__proto__}/{open"),
      [],
    );
  }
  assert.deepEqual(designPathNames("http://{authority}/status"), []);
  assert.deepEqual(designPathNames("//example.invalid/{id}"), []);
  assert.deepEqual(designPathNames("ftp://example.invalid/{id}"), []);
});

test("a loaded path row binds to one current placeholder without claiming ambiguous or imported parameters", () => {
  const request = {
    url: absolute + "/{loaded}/{duplicate}/{again}/{again}?copy={query}",
    path: [
      { key: "loaded", value: "A42" },
      { key: "duplicate", value: "first" },
      { key: "duplicate", value: "second", enabled: false },
      { key: "again", value: "repeated path segment" },
      { key: "query", value: "outside the path" },
    ],
  };
  const before = structuredClone(request);
  assert.deepEqual([...boundDesignPathNames({}, request)], ["loaded", "again"]);
  assert.deepEqual(
    [...boundDesignPathNames({}, { ...request, url: absolute + "/{again}" })],
    ["again"],
  );
  assert.equal(
    boundDesignPathNames({}, { ...request, scriptURLMode: "sdk" }).size,
    0,
  );
  assert.equal(
    boundDesignPathNames({ settings: { nativeInheritance: {} } }, request).size,
    0,
  );
  assert.deepEqual(request, before);
});
