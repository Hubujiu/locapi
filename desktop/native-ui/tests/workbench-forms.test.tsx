import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { clearField, origin, request, server, launch } from "./workbench-helpers";

test("native multipart composer keeps exact names, bytes and selection until an explicit conversion or send", async () => {
  const app = await launch();
  await app.waitFor("id:send");
  await app.press("label:form-data");
  await app.waitFor("id:debug-form-key-0");
  await app.compose("id:debug-form-key-0", "biao");
  expect(app.shows("id:debug-form-key-1")).toBe(false);
  await app.compose("id:debug-form-key-0", "");
  await app.type("id:debug-form-key-0", "标题 +");
  await app.type("id:debug-form-value-0", "甲 & 乙");
  await app.press("id:debug-form-type-1");
  await app.press("text:file");
  await app.waitFor("id:debug-form-file-1");
  app.onPick(() => [
    { name: "像素.bin", data: new Uint8Array([0, 255, 128, 13, 10]) },
  ]);
  await app.press("id:debug-form-file-1");
  await app.waitFor("text:像素.bin");
  await app.type("id:debug-form-key-1", "upload");
  expect(app.picks()[0].maxSize).toBe(6 * 1024 * 1024);
  expect(app.shows("text:AP+ADQo=")).toBe(false);
  await app.hover("id:debug-form-value-cell-1");
  await app.press("label:编辑动态值 upload");
  await app.waitFor("text:文件参数不能配置动态文本值");
  await app.press("label:urlencoded");
  await app.waitFor(
    "text:URLencoded 不支持文件或 multipart 分项内容类型，请先处理对应表单字段。",
  );
  await app.press("id:debug-form-type-1");
  await app.keyboard.press("home");
  await app.keyboard.press("down");
  await app.keyboard.press("enter");
  await chooseConfirmAction(app, "cancel");
  expect(app.shows("text:像素.bin")).toBe(true);
  expect(
    app
      .requests()
      .some((x) => x.url.endsWith("/execute") || x.method === "PUT"),
  ).toBe(false);
  await app.keyboard.press("mod+s");
  await app.press("id:send");
  await app.waitFor("text:200");
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  const sent = JSON.parse(
    app.requests().find((x) => x.url.endsWith("/execute"))!.body!,
  ).request;
  expect(saved.form).toEqual(sent.form);
  expect(sent.form).toEqual([
    { key: "标题 +", value: "甲 & 乙", enabled: true, type: "text" },
    {
      key: "upload",
      value: "AP+ADQo=",
      enabled: true,
      type: "file",
      filename: "像素.bin",
      requiresFile: false,
    },
  ]);
  await app.press("id:debug-form-type-1");
  await app.keyboard.press("home");
  await app.keyboard.press("down");
  await app.keyboard.press("enter");
  await chooseConfirmAction(app, "change");
  await app.press("label:urlencoded");
  await app.waitFor("label:URLencoded 参数");
  expect(app.value("id:debug-form-value-1")).toBe("");
  await app.type("id:debug-form-value-1", "复用");
  await app.press("label:启用全部表单参数");
  await app.keyboard.press("mod+s");
  await app.waitUntil(
    () => app.requests().filter((x) => x.method === "PUT").length === 2,
  );
  const converted = JSON.parse(
    app.requests().filter((x) => x.method === "PUT")[1].body!,
  ).requests[0];
  expect(converted.bodyType).toBe("urlencoded");
  expect(converted.form).toEqual([
    { key: "标题 +", value: "甲 & 乙", enabled: false, type: "text" },
    { key: "upload", value: "复用", enabled: false, type: "text" },
  ]);
});
test("legacy URLencoded file rows keep their bytes private while native form edits preserve metadata and mixed selection", async () => {
  const legacy = {
    key: "legacy",
    type: "text",
    filename: "archive.bin",
    value: "REVBREJFRUY=",
    enabled: false,
  };
  const text = {
    key: "name",
    value: "19",
    enabled: true,
    description: "保留",
    required: true,
    schema: { type: "string" },
    schemaDefined: false,
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [{ ...request, bodyType: "urlencoded", form: [legacy, text] }],
    }),
  });
  await app.waitFor("id:debug-form-type-0");
  expect(app.shows("id:debug-form-value-0")).toBe(false);
  expect(app.texts().includes(legacy.value)).toBe(false);
  expect(app.shows("id:debug-form-file-0")).toBe(false);
  await app.press("label:启用全部表单参数");
  await clearField(app, "id:debug-form-key-1");
  await app.type("id:debug-form-key-1", "renamed");
  await app.type("id:debug-form-key-2", "   ");
  await app.press("label:添加表单参数");
  expect(app.shows("id:debug-form-key-3")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.form).toEqual([
    { ...legacy, enabled: true },
    {
      key: "renamed",
      value: "19",
      enabled: true,
      description: "保留",
      required: true,
      schema: { type: "string" },
    },
  ]);
});

test("editing example-only form values preserves their undeclared status until a definition is applied", async () => {
  const form = ["value", "manual", "chosen"].map((key) => ({
    key,
    value: "source",
    schemaDefined: false,
    enabled: true,
  }));
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [{ ...request, bodyType: "urlencoded", form }],
      parameterDictionary: [
        {
          id: "saved",
          key: "dictionary",
          type: "string",
          description: "saved",
          example: "from dictionary",
        },
      ],
    }),
  });
  await app.waitFor("id:debug-form-value-0");
  await clearField(app, "id:debug-form-value-0");
  await app.type("id:debug-form-value-0", "edited");
  await app.hover("id:debug-form-row-1");
  await app.rightClick("id:debug-form-row-1");
  await app.press("label:定义参数 manual");
  await app.press("id:share-window >> label:保存");
  await app.hover("id:debug-form-row-2");
  await app.rightClick("id:debug-form-row-2");
  await app.press("label:为参数 3 选择字典项");
  await app.press("id:share-window >> label:应用");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() =>
    app.requests().some((item) => item.method === "PUT"),
  );
  const saved = JSON.parse(
    app.requests().find((item) => item.method === "PUT")!.body!,
  ).requests[0].form;
  expect(
    saved.map((item: any) => [
      item.key,
      item.value,
      Object.hasOwn(item, "schemaDefined"),
    ]),
  ).toEqual([
    ["value", "edited", true],
    ["manual", "source", false],
    ["dictionary", "from dictionary", false],
  ]);
  expect(saved[0].schemaDefined).toBe(false);
});

test("native form drafts retain staged values, part media, definitions and dictionary descriptions on send", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({
        requests: [{ ...request, bodyType: "form-data", form: [] }],
        globalVariables: { currentUser: "user-123" },
        parameterDictionary: [
          {
            id: "saved",
            key: "otherName",
            type: "integer",
            description: "当前用户标识",
            example: 99,
          },
        ],
        settings: {
          parameterDescriptions: [{ key: "comment", description: "评论" }],
        },
      }),
      ["POST " + origin + "/api/projects/demo/dynamic-preview"]: {
        body: { value: 23 },
      },
    },
  });
  await app.waitFor("id:debug-form-key-0");
  expect(app.shows("label:multipart 参数 >> text:/^描述$/")).toBe(true);
  expect(app.shows("label:multipart 参数 >> text:/^操作$/")).toBe(false);
  await app.type("id:debug-form-value-0", "备用用户");
  await app.press("id:debug-form-media-0");
  await app.press("text:application/json");
  await app.hover("id:debug-form-row-0");
  await app.press("id:debug-form-required-0");
  await app.press("id:debug-form-description-library-0");
  await app.waitFor("id:debug-form-description-library-entry-0");
  expect(app.shows("id:share-window")).toBe(false);
  await app.press("id:debug-form-description-library-entry-0");
  await app.type("label:搜索描述", "otherName");
  await app.press("id:share-window >> label:应用描述");
  await app.hover("id:debug-form-value-cell-0");
  await app.press("id:debug-form-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  expect(app.shows("id:share-window")).toBe(false);
  await app.press("id:debug-form-dynamic-mock");
  await app.waitFor("id:form-mock-input");
  expect(app.shows("text:暂无数据")).toBe(true);
  expect(app.shows("id:form-mock-dropdown")).toBe(false);
  await app.press("label:返回动态值来源");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.press("id:debug-form-dynamic-variable");
  await app.waitFor("id:form-variable-input");
  expect(app.shows("id:form-variable-dropdown")).toBe(false);
  await app.press("id:form-variable-input");
  await app.waitFor("id:form-variable-details >> text:user-123");
  expect(app.shows("id:form-variable-dropdown >> label:$guid")).toBe(true);
  await app.type("id:form-variable-input", "CuRrEnT");
  expect(app.shows("id:form-variable-dropdown >> label:$guid")).toBe(false);
  expect(app.shows("id:form-variable-dropdown >> label:currentUser")).toBe(true);
  await app.press("text:currentUser");
  expect(app.shows("id:form-variable-dropdown")).toBe(false);
  await app.press("label:替换");
  expect(app.shows("id:debug-form-key-1")).toBe(false);
  await app.type("id:debug-form-key-0", "user");
  await app.hover("id:debug-form-name-cell-0");
  await app.press("id:debug-form-settings-0");
  await app.type("id:mock-field-settings-popover >> label:最短长度", "3");
  await app.press("id:mock-field-settings-apply");
  await app.hover("id:debug-form-row-0");
  await app.press("id:debug-form-convert");
  await app.waitFor("id:debug-form-model-code");
  await app.waitUntil(() => !!app.value("id:debug-form-model-code"));
  expect(app.value("id:debug-form-model-code")).toContain("user");
  await app.press("id:debug-form-import");
  await app.type("label:转换来源", '{"comment":"你好","count":2}');
  await app.press("id:share-window >> label:追加参数");
  await app.press("id:debug-form-type-2");
  await app.press("text:integer");
  await app.press("id:debug-form-media-2");
  const mediaOption = "role:option[application/json]";
  await app.waitFor(mediaOption);
  const defaultWidth = app.layout(mediaOption)!.width;
  await app.press("text:自定义内容类型…");
  await app.type("label:分项内容类型", "text/csv; charset=utf-8");
  await app.press("id:share-window >> label:应用");
  await app.press("id:debug-form-media-2");
  await app.waitFor(mediaOption);
  expect(app.layout(mediaOption)!.width).toBe(defaultWidth);
  await app.keyboard.press("Escape");
  await app.waitFor(mediaOption, { state: "gone" });
  await app.hover("id:debug-form-value-cell-2");
  await app.press("id:debug-form-dynamic-2");
  await app.press("id:debug-form-dynamic-mock");
  await app.waitFor("id:form-mock-input");
  await app.press("label:选择 Mock 规则");
  await app.press("label:基本变量");
  await app.press("text:整数  @integer(1,100)");
  await app.waitFor("text:/^23$/");
  await app.press("label:插入");
  expect(app.value("id:debug-form-value-2")).toBe("2{{@value:v1}}");
  await app.hover("id:debug-form-row-1");
  await app.press("id:debug-form-complete");
  expect(app.shows("label:从字典补全描述")).toBe(false);
  await app.press("label:Raw JSON 格式");
  expect(app.value("id:form-bulk-source")).toContain('"comment": "你好"');
  await app.press("label:带描述");
  expect(app.value("id:form-bulk-source")).toContain('"description": "当前用户标识"');
  await app.press("id:form-bulk-copy-table");
  await app.waitUntil(() => !!app.clipboard()?.includes("comment\t\u4f60\u597d\t"));
  await app.press("id:form-bulk-copy");
  await app.press("id:share-confirm");
  await app.rightClick("id:debug-form-row-1");
  await app.press("text:下移");
  expect(app.value("id:debug-form-key-1")).toBe("count");
  const firstGrip = "id:debug-form-grip-0";
  const lastGrip = "id:debug-form-grip-2";
  await app.drag(lastGrip, {
    x: 0,
    y: app.layout(firstGrip)!.y - app.layout(lastGrip)!.y,
  });
  await app.keyboard.press("mod+s");
  await app.press("id:send");
  await app.waitFor("text:200");
  const saved = JSON.parse(
    app.requests().find((item) => item.method === "PUT")!.body!,
  ).requests[0];
  const sent = JSON.parse(
    app.requests().find((item) => item.url.endsWith("/execute"))!.body!,
  ).request;
  expect(sent.form).toEqual(saved.form);
  expect(saved.form).toEqual([
    {
      enabled: true,
      key: "comment",
      type: "text",
      value: "你好",
    },
    {
      enabled: true,
      key: "user",
      type: "text",
      value: "备用用户",
      contentType: "application/json",
      required: true,
      description: "当前用户标识",
      schema: { type: "string", minLength: 3 },
      dynamic: { source: "variable", value: "currentUser", functions: [] },
    },
    {
      enabled: true,
      key: "count",
      type: "text",
      value: "2{{@value:v1}}",
      schema: { type: "integer" },
      contentType: "text/csv; charset=utf-8",
      dynamic: {
        source: "form-template",
        values: {
          v1: {
            source: "mock",
            value: "@integer(1,100)",
            type: "integer",
            functions: [],
          },
        },
      },
    },
  ]);
});

test("native form shares column settings and row editing between design and debug", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 950,
    platform: "linux",
    network: server({ requests: [{ ...request, bodyType: "form-data", form: [{ key: "kept", value: "", enabled: true }] }] }),
  });
  await app.waitFor("id:debug-form-key-0");
  await app.hover("id:debug-form-row-0");
  expect(app.shows("id:generate-form-body")).toBe(false);
  const typeLabel = app.layout("id:debug-form-type-0 >> text:string")!;
  expect(typeLabel.clipped).toBe(false);
  expect(typeLabel.width).toBeGreaterThanOrEqual(56);
  await app.press("id:debug-form-type-0");
  await app.waitFor("role:option[boolean]");
  const longest = app.layout("role:option[boolean]")!;
  expect(longest.width).toBeGreaterThanOrEqual(80);
  expect(longest.width).toBeLessThan(104);
  expect(longest.height).toBeLessThan(30);
  await app.keyboard.press("Escape");
  await app.waitFor("role:option[boolean]", { state: "gone" });
  await app.hover("id:debug-form-row-0");
  const grip = "id:debug-form-grip-0";
  expect(app.viewStyle(grip)?.effectiveOpacity).toBeGreaterThan(0);
  await app.drag(grip, { x: 48, y: 52 });
  await app.wait(200);
  expect(app.value("id:debug-form-key-0")).toBe("kept");
  await app.press("id:request-form-columns");
  for (const column of ["type", "description", "media"]) {
    await app.press("id:request-form-column-" + column);
  }
  await app.keyboard.press("Escape");
  expect(app.shows("id:debug-form-type-0")).toBe(false);
  expect(app.shows("id:debug-form-description-0")).toBe(false);
  expect(app.shows("id:debug-form-media-0")).toBe(false);
  await app.press("label:设计");
  await app.press("id:design-tab-body");
  await app.waitFor("id:debug-form-key-0");
  expect(app.shows("id:debug-form-description-0")).toBe(false);
  await app.type("id:debug-form-value-0", "updated in design");
  await app.hover("id:debug-form-row-1");
  await app.press("id:debug-form-delete-1");
  expect(app.shows("id:debug-form-key-1")).toBe(false);
  await app.press("id:request-form-add-row");
  await app.type("id:debug-form-key-1", "temporary");
  await app.hover("id:debug-form-row-1");
  await app.press("id:debug-form-delete-1");
  expect(app.value("id:debug-form-key-1")).toBe("");
  await app.press("label:调试");
  await app.waitFor("id:debug-form-key-0");
  expect(app.value("id:debug-form-value-0")).toBe("updated in design");
  expect(app.shows("id:debug-form-type-0")).toBe(false);
});

test("native form name suggests dictionary matches without changing the other fields", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [{ ...request, bodyType: "form-data", form: [] }],
      parameterDictionary: [
        { id: "account", key: "accountId", description: "账户标识", type: "integer" },
        { id: "trace", key: "traceId", description: "链路标识", type: "string" },
      ],
    }),
  });
  const name = "id:debug-form-key-0";
  const suggestions = "id:debug-form-name-suggestions";
  const type = "id:debug-form-type-0";
  await app.waitFor(name);
  expect(app.viewStyle("id:debug-form-required-0")?.effectiveOpacity).toBe(1);
  await app.type("id:debug-form-value-0", "keep me");
  await app.hover(name);
  const nameHighlight = app.viewStyle(name)?.backgroundColor;
  expect(app.shows(suggestions)).toBe(false);
  await app.press(name);
  await app.waitFor(suggestions + " >> label:traceId");

  await app.keyboard.press("a");
  await app.keyboard.press("c");
  await app.keyboard.press("x");
  expect(app.value(name)).toBe("acx");
  expect(app.shows("text:暂无匹配参数")).toBe(true);
  expect(app.shows("label:字典库")).toBe(true);
  await app.keyboard.press("Backspace");
  await app.keyboard.press("c");
  expect(app.value(name)).toBe("acc");
  await app.keyboard.press("ArrowLeft");
  await app.keyboard.press("Backspace");
  expect(app.value(name)).toBe("ac");
  await app.keyboard.press("c");
  expect(app.value(name)).toBe("acc");
  await app.waitFor(suggestions + " >> label:accountId");
  expect(app.shows(suggestions + " >> label:traceId")).toBe(false);
  await app.press(suggestions + " >> label:accountId");
  expect(app.value(name)).toBe("accountId");
  expect(app.value("id:debug-form-value-0")).toBe("keep me");
  expect(app.shows(suggestions)).toBe(false);
  await app.hover(type);
  expect(app.viewStyle(name)?.backgroundColor).not.toBe(nameHighlight);
  expect(app.viewStyle(type)?.backgroundColor).toBe(nameHighlight);
  await app.press(name);
  await app.press("label:字典库");
  await app.waitFor("id:share-window >> text:字典库");
  await app.press("id:dictionary-tab-builtin");
  await app.waitFor("id:dictionary-parameter-search");
  await app.press("id:dictionary-tab-custom");
  await app.press("id:dictionary-add");
  await app.waitFor("id:dict-key");
  await app.type("id:dict-key", "libraryNewParameter");
  await app.press("id:share-confirm");
  await app.waitFor("id:share-window >> text:libraryNewParameter");
  await app.press("id:share-window >> label:关闭");
  expect(app.value(name)).toBe("accountId");
  expect(app.value("id:debug-form-value-0")).toBe("keep me");
  await app.type("id:debug-form-key-1", "manualParameter");
  expect(app.value("id:debug-form-key-1")).toBe("manualParameter");
  expect(app.shows("text:暂无匹配参数")).toBe(true);
});

test("native form source menus lead each row with a tile washed in the source colour", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, bodyType: "form-data", form: [] }] }),
  });
  await app.waitFor("id:debug-form-key-0");
  await app.hover("id:debug-form-value-cell-0");
  await app.press("id:debug-form-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  // The original's source menu: 57px rows, each led by a 32px tile.
  for (const [source, color] of [
    ["variable", "#8353b6"],
    ["mock", "#2778b8"],
    ["fixed", "#137e72"],
    ["function", "#ad4f83"],
  ]) {
    const tile = "id:debug-form-dynamic-tile-" + source;
    expect([app.layout(tile)!.width, app.layout(tile)!.height]).toEqual([32, 32]);
    expect(app.viewStyle(tile)?.backgroundColor).toBe(color + "1a");
    expect(app.layout("id:debug-form-dynamic-" + source)!.height).toBe(57);
  }
  expect(app.layout("id:debug-form-dynamic-menu")!.height).toBe(236);
  await app.keyboard.press("Escape");
  await app.wait(500);

  await app.press("id:debug-form-description-library-0");
  await app.waitFor("id:debug-form-description-library-entry-0");
  expect(app.shows("text:从字典库中选取描述")).toBe(true);
  expect(app.layout("id:debug-form-description-library-entry-0")!.height).toBe(57);
  expect(app.viewStyle("id:debug-form-description-library-entry-0-tile")?.backgroundColor).toBe("#0e9f761a");
  await app.keyboard.press("Escape");
  await app.wait(500);
  expect(app.shows("id:debug-form-description-library-entry-0")).toBe(false);
});

test("header and query rows share the form's dynamic-value menu and replace their value whole", async () => {
  const headerTemplate = "Bearer {{token|upper}}!";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({
        requests: [
          {
            ...request,
            headers: [
              { key: "X-Token", value: "abc", enabled: true },
              {
                key: "X-Sign",
                value: "",
                enabled: true,
                dynamic: { source: "apipost-header-function", value: headerTemplate, functions: [] },
              },
            ],
            query: [{ key: "page", value: "1", enabled: true }],
          },
        ],
      }),
      ["POST " + origin + "/api/projects/demo/dynamic-preview"]: {
        body: { value: "preview-sample" },
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("text:/^Header/");
  await app.waitFor("id:debug-headers-key-0");
  await app.hover("id:debug-headers-value-cell-0");
  await app.press("id:debug-headers-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  expect(app.shows("id:share-window")).toBe(false);
  for (const source of ["variable", "mock", "fixed", "function"])
    expect(app.shows("id:debug-form-dynamic-" + source)).toBe(true);
  await app.press("id:debug-form-dynamic-fixed");
  await app.waitFor("id:form-fixed-input");
  // Only a form row's value may hold several dynamic parts.
  expect(app.shows("label:替换")).toBe(true);
  expect(app.shows("label:插入")).toBe(false);
  await app.type("id:form-fixed-input", "header-dynamic");
  await app.press("label:替换");

  // A stored Apipost function template stays editable under its own group's name.
  await app.hover("id:debug-headers-value-cell-1");
  await app.press("id:debug-headers-dynamic-1");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.press("label:编辑 ApiPost Header 函数模板");
  await app.waitFor("label:应用动态值");
  expect(app.shows("text:ApiPost Header 函数模板")).toBe(true);
  await app.keyboard.press("Escape");
  await app.wait(600);

  // Each group offers the template the runtime accepts for it.
  await app.press("text:/^Query/");
  await app.waitFor("id:debug-query-key-0");
  await app.hover("id:debug-query-value-cell-0");
  await app.press("id:debug-query-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.press("id:debug-form-dynamic-function");
  await app.waitFor("id:form-function-search");
  await app.press("label:选择自定义函数");
  await app.waitFor("id:form-function-menu");
  expect(app.shows("label:使用 ApiPost Query 函数模板")).toBe(true);
  expect(app.shows("label:使用 ApiPost 表单函数模板")).toBe(false);
  await app.keyboard.press("Escape");
  await app.wait(600);

  await app.keyboard.press("mod+s");
  await app.waitFor("text:接口保存成功");
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.headers).toEqual([
    {
      key: "X-Token",
      value: "abc",
      enabled: true,
      dynamic: { source: "fixed", value: "header-dynamic", functions: [] },
    },
    {
      key: "X-Sign",
      value: "",
      enabled: true,
      dynamic: {
        source: "apipost-header-function",
        value: headerTemplate,
        functions: [],
      },
    },
  ]);
});

// The Windows host judges a popup's room by the display rather than the window, so the popup
// places itself: a narrow window puts the rows at its right edge.
async function popupKeepsToTheWindow(height: number, least: number) {
  const app = await open("./workbench-fixture.tsx", {
    width: 800,
    height,
    platform: "linux",
    network: server({
      requests: [
        {
          ...request,
          headers: Array.from({ length: 12 }, (_, i) => ({
            key: "X-Row-" + i,
            value: "v" + i,
            enabled: true,
          })),
        },
      ],
    }),
  });
  await app.waitFor("id:url");
  await app.press("text:/^Header/");
  await app.waitFor("id:debug-headers-key-0");
  // The lowest row that shows whole, and at least which.
  let low = 0;
  for (let i = 1; i < 12; i++) {
    const cell = app.layout("id:debug-headers-value-cell-" + i);
    if (cell && cell.y + cell.height <= height - 8) low = i;
  }
  expect(low).toBeGreaterThanOrEqual(least);
  // What shows of the popup: its content, its 10px padding and 1px border out from it.
  const shown = (selector: string) => {
    const { x, y, width, height: tall } = app.layout(selector)!;
    return { left: x - 11, top: y - 11, right: x + width + 11, bottom: y + tall + 11 };
  };
  for (const index of [0, low]) {
    await app.hover("id:debug-headers-value-cell-" + index);
    await app.press("id:debug-headers-dynamic-" + index);
    await app.waitFor("id:debug-form-dynamic-menu");
    const trigger = app.layout("id:debug-headers-dynamic-" + index)!,
      middle = trigger.y + trigger.height / 2,
      below = height - 8 - trigger.y,
      above = trigger.y + trigger.height - 8,
      centred = 2 * Math.min(middle, height - middle) - 16;
    // How it hangs on the row: centred while the whole panel fits there, otherwise the
    // longer way round, from the row's top or from its bottom.
    const hang =
      centred >= 534 || centred >= Math.max(below, above)
        ? "centre"
        : below >= above
          ? "top"
          : "bottom";
    for (const [selector, part] of [
      ["id:debug-form-dynamic-menu", "menu"],
      ["id:debug-form-dynamic-details", "panel"],
    ] as const) {
      if (part === "panel") {
        await app.press("id:debug-form-dynamic-fixed");
        await app.waitFor("id:form-fixed-input");
      }
      const frame = shown(selector);
      // Left of the row, inside the window, and on its row.
      expect(frame.right).toBeLessThanOrEqual(trigger.x);
      expect(frame.left).toBeGreaterThanOrEqual(0);
      expect(frame.top).toBeGreaterThanOrEqual(0);
      expect(frame.bottom).toBeLessThanOrEqual(height);
      if (hang === "centre")
        expect(Math.abs((frame.top + frame.bottom) / 2 - middle)).toBeLessThanOrEqual(1);
      else if (hang === "top")
        expect(Math.abs(frame.top - trigger.y)).toBeLessThanOrEqual(1);
      else expect(frame.bottom).toBeLessThanOrEqual(trigger.y + trigger.height + 1);
    }
    // The panel takes the room there is: its buttons stay within reach.
    const replace = app.layout("label:替换")!;
    expect(replace.y).toBeGreaterThanOrEqual(10);
    expect(replace.y + replace.height).toBeLessThanOrEqual(height - 10);
    await app.keyboard.press("Escape");
    await app.wait(600);
  }
}
test("the dynamic-value popup keeps to the window from a row near its edges", async () => {
  await popupKeepsToTheWindow(900, 3);
});
test("the dynamic-value popup fits the shortest window", async () => {
  // The first row alone shows whole there, right above the window's bottom edge.
  await popupKeepsToTheWindow(540, 0);
});

test("native form dynamic source and panel animate in both directions", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    network: server({ requests: [{ ...request, bodyType: "form-data", form: [] }] }),
  });
  const menu = "id:debug-form-dynamic-menu";
  const details = "id:debug-form-dynamic-details";
  const content = "id:debug-form-dynamic-content";
  const fixed = "id:form-fixed-input";
  await app.waitFor("id:debug-form-key-0");
  await app.hover("id:debug-form-value-cell-0");
  await app.press("id:debug-form-dynamic-0");
  const menuHeight = app.layout(menu)!.height;
  await app.press("id:debug-form-dynamic-fixed");
  expect(app.shows(details)).toBe(false);
  await app.waitFor(details);
  expect(app.layout(details)!.height).toBe(menuHeight);
  expect(app.shows(fixed)).toBe(false);
  await app.wait(80);
  expect(app.layout(details)!.height).toBeGreaterThan(menuHeight);
  expect(app.shows(fixed)).toBe(false);
  await app.waitFor(fixed);
  const expandedHeight = app.layout(details)!.height;
  expect(expandedHeight).toBeGreaterThan(menuHeight);
  await app.press("label:返回动态值来源");
  expect(app.layout(details)!.height).toBe(expandedHeight);
  expect(app.viewStyle(content)?.opacity).toBe(0);
  expect(app.shows(menu)).toBe(false);
  await app.wait(235);
  expect(app.layout(details)!.height).toBeLessThan(expandedHeight);
  expect(app.layout(details)!.height).toBeGreaterThan(menuHeight);
  expect(app.shows(fixed)).toBe(false);
  await app.waitUntil(() => !app.shows(details));
  expect(app.shows(menu)).toBe(false);
  await app.waitFor(menu);
  expect(app.layout(menu)!.height).toBe(menuHeight);
  await app.press("id:debug-form-dynamic-function");
  await app.keyboard.press("Escape");
  await app.wait(500);
  expect(app.shows(details)).toBe(false);
  expect(app.shows(menu)).toBe(false);

  await app.press("id:debug-form-dynamic-0");
  await app.press("id:debug-form-dynamic-fixed");
  await app.waitFor(fixed);
  await app.press("label:返回动态值来源");
  await app.keyboard.press("Escape");
  await app.wait(600);
  expect(app.shows(details)).toBe(false);
  expect(app.shows(menu)).toBe(false);
});

test("native form configures Faker, ordered fixed transforms and custom functions from the row", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "linux",
    network: {
      ...server({ requests: [{ ...request, bodyType: "form-data", form: ["faker", "fixed", "custom"].map((key) => ({ key, value: "base-", enabled: true })) }] }),
      ["POST " + origin + "/api/projects/demo/dynamic-preview"]: { body: { value: "preview-sample" } },
      ["POST " + origin + "/api/projects/demo/function-preview"]: (input: StubRequest) => ({ body: { value: JSON.parse(input.body!).value, logs: [] } }),
    },
  });
  await app.waitFor("id:debug-form-value-0");
  async function openSource(index: number, source: "mock" | "fixed" | "function") {
    await app.hover("id:debug-form-value-cell-" + index);
    await app.press("id:debug-form-dynamic-" + index);
    await app.press("id:debug-form-dynamic-" + source);
    await app.waitFor({
      mock: "id:form-mock-input",
      fixed: "id:form-fixed-input",
      function: "id:form-function-search",
    }[source]);
  }
  await openSource(0, "mock");
  await app.press("label:选择 Mock 规则");
  await app.press("label:Faker");
  await app.press("label:Airline");
  await app.press("label:$fakerjs.Airline.aircraftType");
  await app.waitFor("text:preview-sample");
  await app.press("label:替换");
  await openSource(1, "fixed");
  await app.type("id:form-fixed-input", "Alpha 001");
  await app.press("label:添加处理函数");
  await app.press("id:share-window >> label:upper");
  await app.press("id:share-window >> label:添加");
  await app.waitFor("id:form-transform-0");
  await app.press("label:添加处理函数");
  await app.press("id:share-window >> label:concat");
  await app.press("id:share-window >> label:添加");
  await app.type("id:form-transform-1 >> label:拼接文本", "!");
  await app.press("label:插入");
  expect(app.value("id:debug-form-value-1")).toBe("base-{{@value:v1}}");
  await openSource(2, "function");
  await app.press("label:选择自定义函数");
  await app.press("id:form-function-menu >> label:自定义函数管理");
  await app.press("id:new-functions");
  await app.type("id:resource-input-name", "echo");
  await app.type("id:resource-input-description", "返回原文");
  await app.type("id:resource-input-input", "验证值");
  await app.press("id:share-window >> label:测试函数");
  await app.waitFor("text:/^验证值$/");
  await app.press("id:share-confirm");
  await app.waitFor("id:share-window >> text:fn_echo");
  await app.press("id:share-window >> id:share-confirm");
  await app.waitFor("id:form-function-search");
  await app.press("label:选择自定义函数");
  await app.press("label:fn_echo");
  await app.type("id:form-function-input", "调用入参");
  await app.press("label:替换");
  await app.press("id:send");
  await app.waitFor("text:200");
  const sent = JSON.parse(app.requests().find((item) => item.url.endsWith("/execute"))!.body!).request;
  expect(sent.form.map((entry: any) => entry.dynamic)).toEqual([
    { source: "faker", value: "$fakerjs.Airline.aircraftType", functions: [] },
    { source: "form-template", values: { v1: { source: "fixed", value: "Alpha 001", functions: [], formTransforms: [
      { kind: "builtin", name: "upper", args: [] }, { kind: "builtin", name: "concat", args: ["!"] },
    ] } } },
    { source: "fixed", value: "调用入参", functions: ["fn_echo"] },
  ]);
});

test("native body family keyboard controls keep the raw subtype and follow the responsive split panel", async () => {
  const app = await launch();
  await app.waitFor("label:Raw 格式");
  await app.press("label:Raw 格式");
  await app.press("text:Text");
  await app.press("label:raw");
  expect(app.shows("label:Raw 格式 >> text:Text")).toBe(true);
  await app.press("id:response-layout");
  await app.press("label:左右分屏");
  await app.waitFor("id:split-body-family");
  await app.press("id:split-body-family");
  await app.keyboard.press("Home");
  await app.keyboard.press("Enter");
  await app.waitFor("text:当前请求未包含 Body");
  await app.press("id:split-body-family");
  await app.keyboard.press("Home");
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("Enter");
  await app.waitFor("id:debug-form-key-0");
  await app.type("id:debug-form-key-0", "via-keyboard");
  expect(app.shows("label:请求正文类型 >> text:form-data")).toBe(true);
  await app.press("id:split-body-family");
  await app.press("text:urlencoded");
  await app.waitFor("label:URLencoded 参数");
  expect(app.value("id:debug-form-key-0")).toBe("via-keyboard");
  await app.setViewport(430, 740);
  await app.waitFor("id:compact-body-family >> text:urlencoded");
  expect(app.shows("id:split-body-family")).toBe(false);
  expect(app.value("id:debug-form-key-0")).toBe("via-keyboard");
  await app.setViewport(1188, 848);
  await app.waitFor("id:split-body-family");
  expect(app.shows("id:split-body-family >> text:urlencoded")).toBe(true);
  expect(
    app
      .requests()
      .some((x) => x.method === "PUT" || x.url.endsWith("/execute")),
  ).toBe(false);
});

test("native wait validation follows its row across reorder, tabs and removal and blocks premature save or send", async () => {
  const app = await launch();
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  for (let i = 0; i < 2; i++) {
    await app.press("id:add-request-operation");
    await app.press("label:等待");
  }
  await clearField(app, "id:wait-ms-0");
  await app.type("id:wait-ms-0", "invalid");
  await app.press("label:下移操作 1");
  expect(app.value("id:wait-ms-1")).toBe("invalid");
  await app.press("id:param-after");
  await app.keyboard.press("mod+s");
  await app.press("id:send");
  expect(
    app
      .requests()
      .some((x) => x.method === "PUT" || x.url.endsWith("/execute")),
  ).toBe(false);
  await app.press("id:param-before");
  expect(app.value("id:wait-ms-1")).toBe("invalid");
  await app.press("label:删除等待 >> nth=1");
  await chooseConfirmAction(app, "cancel");
  expect(app.value("id:wait-ms-1")).toBe("invalid");
  await clearField(app, "id:wait-ms-1");
  await app.type("id:wait-ms-1", "9500");
  await app.waitFor("text:启用的前置等待累计不能超过 10000 毫秒");
  await app.press("label:启用等待 >> nth=0");
  await clearField(app, "id:wait-ms-1");
  await app.type("id:wait-ms-1", "9500");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.before.map((v: any) => [v.enabled, v.milliseconds])).toEqual([
    [false, 1000],
    [true, 9500],
  ]);
});

test("native script snippets insert after the selected line with Unicode and CRLF, and expanded editors apply only to the open stage", async () => {
  const source = "// 🌱已有行\r\n// 保留第二行";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, beforeScript: source }] }),
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.type("id:script-code", "");
  await app.keyboard.press("mod+home");
  await app.press("id:script-snippet-local-set");
  const inserted = 'pm.variables.set("exampleKey", "exampleValue");';
  const edited = "// 🌱已有行\r\n" + inserted + "\r\n// 保留第二行";
  const editorText = edited.replace(/\r\n/g, "\n");
  expect(app.value("id:script-code")).toBe(editorText);
  await app.keyboard.press("mod+z");
  expect(app.value("id:script-code")).toBe(source.replace(/\r\n/g, "\n"));
  await app.keyboard.press("mod+shift+z");
  expect(app.value("id:script-code")).toBe(editorText);
  await app.keyboard.press("mod+z");
  expect(app.value("id:script-code")).toBe(source.replace(/\r\n/g, "\n"));
  await app.press("id:script-snippet-local-set");
  expect(app.value("id:script-code")).toBe(editorText);
  await app.press("id:script-snippets");
  expect(app.shows("id:script-snippet-local-get")).toBe(false);
  await app.press("label:展开脚本编辑器");
  await app.type("id:expanded-script-code", " discard");
  await app.keyboard.press("escape");
  await app.waitFor("id:share-window", { state: "gone" });
  expect(app.value("id:script-code")).toBe(editorText);
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("label:自定义脚本");
  await app.waitFor("label:展开脚本编辑器");
  await app.press("label:展开脚本编辑器");
  await app.type("id:expanded-script-code", "// result");
  await app.keyboard.press("mod+s");
  await app.waitFor("id:share-window", { state: "gone" });
  expect(
    app
      .requests()
      .some((x) => x.method === "PUT" || x.url.endsWith("/execute")),
  ).toBe(false);
  expect(app.shows("label:脚本与高级设置")).toBe(false);
  await app.waitFor("id:script-snippet-status-ok");
  expect(app.value("id:script-code")).toBe("// result");
  await app.press("id:param-before");
  expect(app.shows("id:script-snippet-local-get")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.afterScript).toBe("// result");
  expect(saved.beforeScript).toBe(edited);
});

test("native database operation forms require explicit rebind and keep data editing independent from query execution", async () => {
  const original = {
    type: "database",
    connectionId: "expired",
    sql: 'SELECT ? AS "row.value"',
    parameters: ["old"],
    name: "value",
    path: '$.rows[0]["row.value"]',
    enabled: false,
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({ requests: [{ ...request, before: [original] }] }),
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        body: [{ id: "current", name: "会话只读", type: "sqlite" }],
      },
    },
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.press("id:db-select-0");
  await app.press("label:编辑 / 重新绑定");
  await app.waitFor("id:operation-db-connection");
  expect(app.value("id:operation-db-sql")).toBe(original.sql);
  expect(app.value("label:结果JSON路径")).toBe(original.path);
  await app.press("label:保存查询");
  await app.waitFor("text:请明确选择一个已授权的会话连接");
  await app.press("id:operation-db-connection");
  await app.press("text:会话只读 · sqlite");
  await clearField(app, "id:operation-db-parameters");
  await app.type("id:operation-db-parameters", "[9e99]");
  await app.press("label:保存查询");
  await app.waitFor(
    "text:数据库参数数字须有限且整数须安全；精确数字请使用字符串",
  );
  await clearField(app, "id:operation-db-parameters");
  await app.type("id:operation-db-parameters", '["001",true]');
  await app.press("label:保存查询");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.before).toEqual([
    { ...original, connectionId: "current", parameters: ["001", true] },
  ]);
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("label:数据库");
  await app.waitFor("id:db-select-0");
  await app.press("id:db-select-0");
  await app.waitFor("text:会话只读");
  await app.keyboard.press("Escape");
  await app.waitFor("id:db-manage", { state: "gone" });
  expect(app.requests().filter((x) => x.method === "POST")).toEqual([]);
});
test("a post-request database operation opens nested connection setup without leaving the editor", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        body: [],
      },
      ["GET " + origin + "/api/database-capabilities"]: { body: {} },
    },
  });
  await app.waitFor("id:param-after");
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("label:数据库");
  expect(app.shows("text:配置数据库连接")).toBe(false);
  await app.waitUntil(() => app.shows("id:db-select-0") && app.enabled("id:db-select-0"));
  await app.press("id:db-select-0");
  await app.waitFor("text:暂无数据");
  await app.press("id:db-manage");
  await app.waitFor("id:grant-new");
  await app.press("id:grant-new");
  await app.waitFor("id:db-host");
  await app.type("id:db-host","default.local");
  await app.press("id:db-profile-dev");
  await app.waitFor("label:使用默认配置");
  expect(app.shows("id:db-host")).toBe(false);
  await app.press("label:单独配置");
  await app.waitFor("id:db-host");
  expect(app.value("id:db-host")).toBe("default.local");
  await clearField(app, "id:db-host");
  await app.type("id:db-host","dev.local");
  await app.press("label:使用默认配置");
  await app.waitFor("id:db-host", {state:"gone"});
  await app.press("label:单独配置");
  await app.waitFor("id:db-host");
  expect(app.value("id:db-host")).toBe("dev.local");
  await app.press("id:db-profile-default");
  expect(app.value("id:db-host")).toBe("default.local");
  await app.press("id:db-profile-dev");
  expect(app.value("id:db-host")).toBe("dev.local");
  await app.press("label:SSH");
  await app.waitFor("label:通过 SSH 连接");
  await app.keyboard.press("Escape");
  await app.waitFor("id:grant-engine",{state:"gone"});
  await app.waitFor("id:grant-new");
  await app.press("label:关闭");
  await app.waitFor("id:db-select-0");
  expect(app.requests().filter((x) => ["POST", "PUT"].includes(x.method))).toEqual([]);
});
test("a native session-connection list resolving after a tab change cannot open a stale HTTP operation editor", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    network: {
      ...server(),
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        delay: 1100,
        body: [{ id: "current", name: "只读", type: "sqlite" }],
      },
    },
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.press("id:add-request-operation");
  await app.press("label:数据库");
  await app.press("id:param-after");
  await app.wait(1500);
  expect(app.shows("id:operation-db-connection")).toBe(false);
  expect(
    app.requests().some((x) => x.method === "PUT" || x.method === "POST"),
  ).toBe(false);
});

test("script inline completion uses the local stage examples", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "linux",
    network: server({ requests: [{ ...request, beforeScript: "pm.variables.s" }] }),
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.type("id:script-code", "");
  await app.keyboard.press("mod+end");
  await app.keyboard.press("e");
  await app.wait(500);
  await app.keyboard.press("Tab");
  expect(app.value("id:script-code")).toContain('pm.variables.set("exampleKey", "exampleValue");');
});
