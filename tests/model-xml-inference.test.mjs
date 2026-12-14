import test from "node:test";
import assert from "node:assert/strict";
import { DOMParser } from "@xmldom/xmldom";
import { inferSchemaFromXML } from "../src/shared/schema-inference.js";
import { sampleFromSchema } from "../src/core.mjs";
import { xmlToValue } from "../src/shared/xml-value.js";

test("XML model inference shares the explicit JSON mapping without guessing text types", () => {
  const schema = inferSchemaFromXML(
    '<root id="7"><item>one</item><item><![CDATA[two<3]]></item><flag>true</flag><empty/></root>',
    DOMParser,
  );
  const expected = {
    root: { $: { id: "7" }, item: ["one", "two<3"], flag: "true", empty: "" },
  };
  assert.deepEqual(schema.example, expected);
  assert.deepEqual(sampleFromSchema(schema), expected);
  assert.equal(schema.properties.root.properties.flag.type, "string");
  assert.equal(schema.properties.root.required, undefined);
});

test("qualified names, attributes and leaf content retain their text across ignored nodes", () => {
  const schema = inferSchemaFromXML(
    '<x:r xmlns:x="urn:example"><x:a id="7">01<!--ignore--><?skip unused?><![CDATA[2]]></x:a><b>middle</b><x:a>03</x:a></x:r>',
    DOMParser,
  );
  assert.deepEqual(schema.example, {
    "x:r": {
      $: { "xmlns:x": "urn:example" },
      "x:a": [{ $: { id: "7" }, _: "012" }, "03"],
      b: "middle",
    },
  });
});

test("XML and converted model each enforce their own structural limits", () => {
  const nested = (n) => "<r>".repeat(n) + "</r>".repeat(n);
  assert.doesNotThrow(() => xmlToValue(nested(32), DOMParser));
  assert.throws(() => xmlToValue(nested(33), DOMParser), /深度/);
  assert.throws(
    () => xmlToValue("<r>" + "<b/>".repeat(10000) + "</r>", DOMParser),
    /节点/,
  );
  assert.throws(
    () => inferSchemaFromXML("<r>" + "<b/>".repeat(2000) + "</r>", DOMParser),
    /2000/,
  );
  const variants = (n) =>
    "<r>" +
    Array.from({ length: n }, (_, i) => "<e><k" + i + "/></e>").join("") +
    "</r>";
  assert.equal(
    inferSchemaFromXML(variants(16), DOMParser).example.r.e.length,
    16,
  );
  assert.throws(() => inferSchemaFromXML(variants(17), DOMParser), /16/);
  const quotes = "<r>" + '"'.repeat(33000) + "</r>";
  assert.doesNotThrow(() => xmlToValue(quotes, DOMParser));
  assert.throws(
    () => inferSchemaFromXML(quotes, DOMParser),
    /JSON样例最多64KiB/,
  );
});
test("XML model inference rejects DTD entities malformed and mixed-content input before draft mutation", () => {
  for (const source of [
    '<!DOCTYPE r [<!ENTITY x SYSTEM "file:///fictional">]><r>&x;</r>',
    "<r>",
    "<r>mixed<c/></r>",
    "<r>&unknown;</r>",
    "<r>" + "中".repeat(22000) + "</r>",
    "<r>".repeat(22) + "x" + "</r>".repeat(22),
  ])
    assert.throws(() => inferSchemaFromXML(source, DOMParser));
  assert.throws(() => inferSchemaFromXML({}, DOMParser));
});

test("native browser XML error documents are rejected across Gecko and WebKit namespaces", () => {
  for (const namespace of [
    "http://www.mozilla.org/newlayout/xml/parsererror.xml",
    "http://www.w3.org/1999/xhtml",
  ]) {
    class NativeErrorParser {
      parseFromString() {
        return new DOMParser().parseFromString(
          `<parsererror xmlns="${namespace}"><h3>XML parsing error</h3></parsererror>`,
          "application/xml",
        );
      }
    }
    assert.throws(
      () => inferSchemaFromXML("<root>", NativeErrorParser),
      /XML格式错误/,
    );
  }
  assert.deepEqual(
    inferSchemaFromXML(
      "<parsererror>ordinary user element</parsererror>",
      DOMParser,
    ).example,
    { parsererror: "ordinary user element" },
  );
});
