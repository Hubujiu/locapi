import assert from "node:assert/strict";
import test from "node:test";
import { lintUIForms, uiFormFiles } from "../scripts/lint-ui-forms.mjs";

test("UI form discovery covers shared components and excludes fixtures", async () => {
  const files = await uiFormFiles();
  assert.ok(files.includes("requests/RequestForm.tsx"));
  assert.ok(files.includes("plans/PlanHTTPFields.tsx"));
  assert.ok(files.includes("database/DatabaseManager.tsx"));
  assert.ok(files.includes("components/FormCell.tsx"));
  assert.ok(files.includes("components/SettingRow.tsx"));
  assert.ok(!files.some((file) => file.startsWith("tests/")));
});

const mockFile = "desktop/native-ui/MockExpectation.tsx";
test("field extraction requires the interactive table for blank and populated rows", () => {
  const file = "desktop/native-ui/RawBodyDescriptions.tsx";
  const source =
    "import { ParameterDraftTable } from './requests/RequestForm'; const fields = <ParameterDraftTable />;";
  assert.deepEqual(lintUIForms(file, source), []);
  assert.match(
    lintUIForms(file, source + "const blank = <EmptyParameterRow />;").join(
      "\n",
    ),
    /已退役/,
  );
  assert.match(
    lintUIForms(file, "const fields = <View />;").join("\n"),
    /ParameterDraftTable/,
  );
});

const shared = `
  import { MockHeaderForm as Header } from './requests/RequestForm';
  import { ExpectationSettingsForm } from './ExpectationSettingsForm';
  import { ResponseSchemaTable } from './ResponseSchemaTable';
  const mock = <><Header /><ExpectationSettingsForm /><ResponseSchemaTable /></>;
`;

test("UI form lint accepts the shared Mock components and rejects a parallel local table", () => {
  assert.deepEqual(lintUIForms(mockFile, shared), []);
  for (const duplicate of [
    '<View role="table" />',
    '<View role={"columnheader"} />',
    '<Field label="参数名" />',
  ]) {
    const errors = lintUIForms(
      mockFile,
      shared + `const duplicate = ${duplicate};`,
    );
    assert.match(errors.join("\n"), /参数及响应表格应使用/);
  }
});

test("UI form lint rejects a local copy even with the expected component name", () => {
  const copy = shared.replace(
    "MockHeaderForm as Header } from './requests/RequestForm'",
    "MockHeaderForm as Header } from './LocalCopy'",
  );
  assert.match(
    lintUIForms(mockFile, copy).join("\n"),
    /使用 .+中的 MockHeaderForm/,
  );
  assert.match(
    lintUIForms(
      "FutureView.tsx",
      "import Legacy from './DesignPathParameters';",
    ).join("\n"),
    /已退役/,
  );
});
