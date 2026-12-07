import { uiHTML, uiText } from "./workbench-language.js";
import { attributeOptions } from "./attribute-model.js";
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function attributeFields(fields, values = {}, dataName = "attribute") {
  return (fields || [])
    .filter((field) => field.enabled !== false)
    .map((field, index) => {
      const value = values?.[field.key],
        id = dataName + "-" + index,
        attr =
          ' id="' +
          id +
          '" data-' +
          dataName +
          '="' +
          esc(field.key) +
          '"' +
          (field.description
            ? ' title="' +
              esc(field.description) +
              '" aria-description="' +
              esc(field.description) +
              '"'
            : "");
      let control;
      if (field.type === "boolean")
        control =
          '<input type="checkbox"' +
          attr +
          " " +
          (value === true ? "checked" : "") +
          ">";
      else if (["select", "multiselect"].includes(field.type)) {
        const multiple = field.type === "multiselect";
        control =
          "<select" +
          attr +
          (multiple ? ' multiple size="4"' : "") +
          ">" +
          (!multiple ? uiHTML('<option value="">未选择</option>') : "") +
          attributeOptions(field)
            .map(
              (option) =>
                '<option value="' +
                esc(option.value) +
                '" ' +
                ((
                  multiple
                    ? Array.isArray(value) && value.includes(option.value)
                    : value === option.value
                )
                  ? "selected"
                  : "") +
                ">" +
                esc(option.label) +
                "</option>",
            )
            .join("") +
          "</select>";
      } else if (field.type === "string")
        control =
          '<textarea rows="2"' + attr + ">" + esc(value) + "</textarea>";
      else
        control =
          '<input type="' +
          ({ number: "number", date: "date", url: "url", email: "email" }[
            field.type
          ] || "text") +
          '"' +
          (field.type === "number" ? ' step="any"' : "") +
          attr +
          ' value="' +
          esc(value) +
          '">';
      return (
        '<label for="' + id + '">' + esc(field.label) + "</label>" + control
      );
    })
    .join("");
}
export function attributeChooser(project) {
  const fields = (project.settings?.attributes || []).filter(
    (field) => field.enabled !== false,
  );
  return fields.length
    ? uiHTML(
        "<fieldset><legend>选择要公开的接口/文档属性（默认不包含）</legend>",
      ) +
        fields
          .map(
            (field) =>
              '<label><input type="checkbox" data-share-attribute value="' +
              esc(field.key) +
              '">' +
              esc(field.label) +
              "</label>",
          )
          .join("") +
        "</fieldset>"
    : "";
}
function selectedAttributes(
  project,
  record,
  keys = [],
  text = (value) => value,
) {
  return (project.settings?.attributes || [])
    .filter(
      (field) =>
        field.enabled !== false &&
        keys.includes(field.key) &&
        !["__proto__", "prototype", "constructor"].includes(field.key) &&
        Object.hasOwn(record.attributes || {}, field.key),
    )
    .map((field) => {
      const value = record.attributes[field.key];
      const options = attributeOptions(field);
      const display =
        field.type === "multiselect" && Array.isArray(value)
          ? value
              .map(
                (item) =>
                  options.find((option) => option.value === item)?.label ||
                  item,
              )
              .join("、")
          : field.type === "select"
            ? options.find((option) => option.value === value)?.label || value
            : field.type === "boolean"
              ? value
                ? text("是")
                : text("否")
              : value;
      return [
        field.label,
        display === undefined || display === null || display === ""
          ? "—"
          : display,
      ];
    });
}
export function attributeHTML(project, record, keys = [], text = uiText) {
  const rows = selectedAttributes(project, record, keys, text);
  return rows.length
    ? '<table class="attribute-document"><tbody>' +
        rows
          .map(
            ([label, value]) =>
              "<tr><th>" + esc(label) + "</th><td>" + esc(value) + "</td></tr>",
          )
          .join("") +
        "</tbody></table>"
    : "";
}
export function attributeMarkdown(project, record, keys = []) {
  const rows = selectedAttributes(project, record, keys),
    cell = (value) =>
      esc(value)
        .replace(/([\\`*_{}\[\]()#+!|])/g, "\\$1")
        .replace(/\r?\n/g, " / ");
  return rows.length
    ? "\n\n| 属性 | 值 |\n| --- | --- |\n" +
        rows
          .map(
            ([label, value]) => "| " + cell(label) + " | " + cell(value) + " |",
          )
          .join("\n") +
        "\n"
    : "";
}
