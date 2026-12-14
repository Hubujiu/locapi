import { expect, open, test } from "nsh/test";

test("project settings use the shared variable table and preserve JSON values when switching editors", async () => {
  const app = await open("./project-environment-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
  });
  await app.press("label:编辑全局变量");
  await app.waitFor("id:variable-table");
  await app.type("id:variable-search", "key00");
  await app.clear("id:environment-variable-name-0");
  await app.type("id:environment-variable-name-0", "renamed");
  expect(app.value("id:environment-variable-name-0")).toBe("renamed");
  await app.press("label:JSON 编辑");
  await app.waitFor("id:environment-variables");
  expect(JSON.parse(app.value("id:environment-variables")!)).toMatchObject({
    renamed: 0,
    key01: 1,
  });
  await app.press("label:表格编辑");
  await app.waitFor("id:variable-table");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.press("label:编辑全局变量");
  expect(app.value("id:environment-variable-name-0")).toBe("renamed");
});

test("variable definition paging retains unsaved JSON and description cells", async () => {
  const app = await open("./project-environment-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
  });
  await app.press("label:初始值 / 当前值");
  const first = "label:当前值 JSON >> nth=0";
  await app.clear(first);
  await app.type(first, "42");
  await app.press("label:下一页");
  await app.waitFor("text:2 / 2");
  const description = "label:说明";
  await app.type(description, "Two");
  await app.press("label:上一页");
  await app.waitFor("text:1 / 2");
  expect(app.value(first)).toBe("42");
  await app.press("label:下一页");
  expect(app.value(description)).toBe("Two");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.press("label:初始值 / 当前值");
  expect(app.value(first)).toBe("42");
  await app.press("label:下一页");
  expect(app.value(description)).toBe("Two");
});

test("variable definition confirmation rejects a draft opened before a project revision change", async () => {
  const app = await open("./project-environment-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
  });
  const first = "label:当前值 JSON >> nth=0";
  await app.press("label:初始值 / 当前值");
  await app.clear(first);
  await app.type(first, "42");
  await app.keyboard.press("mod+shift+y");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form-error");
  await app.keyboard.press("Escape");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.press("label:初始值 / 当前值");
  expect(app.value(first)).toBe("0");
  await app.clear(first);
  await app.type(first, "17");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.press("label:初始值 / 当前值");
  expect(app.value(first)).toBe("17");
});
