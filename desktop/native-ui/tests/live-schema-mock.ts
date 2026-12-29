import { expect } from "nsh/test";

export async function exerciseSchemaMock(launch: () => Promise<any>) {
  const name = "原生窗口 Schema Mock";
  const document = JSON.stringify({
    openapi: "3.0.3",
    info: { title: name, version: "1" },
    paths: {
      "/from-schema": {
        get: {
          summary: name,
          responses: {
            201: {
              description: "created",
              content: {
                "application/problem+json": {
                  schema: { type: "string", enum: ["persisted-schema-reply"] },
                },
              },
            },
          },
        },
      },
    },
  });
  const importer = await launch();
  await importer.waitFor("id:page-settings");
  await importer.press("id:page-settings");
  await importer.press("id:settings-nav-import");
  importer.onPick(() => [
    {
      name: "schema-mock.json",
      type: "application/json",
      data: new TextEncoder().encode(document),
    },
  ]);
  await importer.press("id:manual-import-file");
  await importer.press("id:manual-import-submit");
  await importer.waitFor("id:import-review-content");
  await importer.press("id:project-form-submit");
  await importer.waitFor("id:import-review-content", { state: "gone" });

  const sender = await launch();
  await sender.waitFor("label:" + name);
  expect(sender.value("id:url")?.endsWith("/from-schema")).toBe(true);
  await sender.press("label:Mock");
  const target = sender.value("id:mock-url");
  expect(target?.includes("/mock/")).toBe(true);
  await sender.press("id:mock-add");
  const dialog = sender.layout("id:share-window");
  const submit = sender.layout("id:share-window >> label:确定");
  const fields = [
    "示例名称",
    "示例状态码",
    "示例延迟",
    "响应内容",
    "示例响应头 JSON",
  ];
  const positions = fields.map((label) => sender.layout("label:" + label));
  for (const field of positions) {
    expect(field.width > 0 && field.height > 0).toBe(true);
    expect(
      field.x >= dialog.x && field.x + field.width <= dialog.x + dialog.width,
    ).toBe(true);
    expect(field.y >= dialog.y && field.y + field.height <= submit.y).toBe(
      true,
    );
  }
  expect(positions.slice(0, 3).map((field) => field.y)).toEqual(
    Array(3).fill(positions[0].y),
  );
  await sender.keyboard.press("escape");
  await sender.press("id:mock-debug");
  await sender.waitFor("id:send");
  expect(sender.value("id:url")).toBe(target);
  await sender.press("id:send");
  await sender.waitFor("id:response-code");
  await sender.press("id:response-view-raw");
  await sender.press("label:复制响应正文");
  expect(sender.clipboard()).toBe('"persisted-schema-reply"');
  await sender.press("id:workspace-tab-strip >> label:" + name);
  expect(sender.value("id:url")?.endsWith("/from-schema")).toBe(true);
  await sender.press("label:设计");
  const branch = (kind: string) => ({
    type: "object",
    required: ["kind"],
    properties: { kind: { const: kind } },
  });
  const schema = {
    type: "object",
    required: ["joint", "alternative", "union", "tagged", "tuple"],
    $defs: { id: { type: "integer", minimum: 10 } },
    properties: {
      joint: {
        allOf: [
          {
            type: "object",
            required: ["id"],
            properties: { id: { $ref: "#/$defs/id", minimum: 2 } },
          },
          {
            type: "object",
            required: ["name"],
            properties: { name: { type: "string", minLength: 3 } },
          },
        ],
      },
      alternative: { minimum: 7, anyOf: [false, { type: "integer" }] },
      union: { oneOf: [{ type: "integer", minimum: 4 }, { type: "string" }] },
      tagged: { oneOf: [branch("cat"), branch("dog")] },
      tuple: {
        type: "array",
        minItems: 1,
        prefixItems: [{ type: "integer", minimum: 3 }],
        items: false,
      },
    },
  };
  await sender.press("id:design-tab-body");
  await sender.press("label:raw");
  await sender.waitFor("id:design-body-card");
  await sender.hover("id:design-body-card");
  await sender.press("id:design-request-schema-inline");
  await sender.clear("id:request-schema-json");
  await sender.type("id:request-schema-json", JSON.stringify(schema));
  await sender.press("id:design-body-example");
  await sender.press("id:generate-raw-body");
  await sender.waitFor("label:请求正文");
  expect(JSON.parse(sender.value("label:请求正文"))).toEqual({
    joint: { id: 10, name: "xxx" },
    alternative: 7,
    union: 4,
    tagged: { kind: "cat" },
    tuple: [3],
  });
}
