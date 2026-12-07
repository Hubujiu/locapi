import { formatFieldName } from "../../src/shared/field-naming.js";

type KeyMap = {
  fields?: Array<[string, string, KeyMap?]>;
  items?: KeyMap;
  tuple?: Array<KeyMap | null>;
  extra?: KeyMap;
};

const unsupportedMap = "此结构包含组合对象、动态字段或引用，请保留 JSON 属性名";

export function modelCodeKeyMap(schema: any, depth = 0): KeyMap | undefined {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return;
  if (depth > 25) throw Error("数据结构超过模型代码生成上限");
  if (schema.$ref || schema.$dynamicRef || schema.$recursiveRef) throw Error(unsupportedMap);
  for (const branches of [schema.anyOf, schema.oneOf, schema.allOf]) {
    if (Array.isArray(branches) && branches.some((child) => modelCodeKeyMap(child, depth + 1)))
      throw Error(unsupportedMap);
  }
  for (const child of [schema.if, schema.then, schema.else]) {
    if (modelCodeKeyMap(child, depth + 1)) throw Error(unsupportedMap);
  }
  const named = new Set<string>();
  const fields: NonNullable<KeyMap["fields"]> = [];
  if (!Array.isArray(schema.type) || schema.type.includes("object")) {
    for (const [key, child] of Object.entries(schema.properties || {})) {
      const property = formatFieldName(key, "camel");
      if (named.has(property)) throw Error("转换后字段名重复，请更换命名方式");
      named.add(property);
      const next = modelCodeKeyMap(child, depth + 1);
      fields.push(next ? [key, property, next] : [key, property]);
    }
  }
  const fixed = schema.prefixItems ?? (Array.isArray(schema.items) ? schema.items : null);
  const tuple = Array.isArray(fixed) ? fixed.map((item) => modelCodeKeyMap(item, depth + 1) ?? null) : [];
  const items = modelCodeKeyMap(Array.isArray(schema.items) ? schema.additionalItems : schema.items, depth + 1);
  const extra = modelCodeKeyMap(schema.additionalProperties, depth + 1);
  for (const source of [schema.patternProperties, schema.dependencies, schema.dependentSchemas]) {
    if (source && Object.values(source).some((item) => modelCodeKeyMap(item, depth + 1)))
      throw Error(unsupportedMap);
  }
  if (modelCodeKeyMap(schema.unevaluatedProperties, depth + 1) || modelCodeKeyMap(schema.unevaluatedItems, depth + 1))
    throw Error(unsupportedMap);
  const changesFields = fields.some(([wire, field, next]) => wire !== field || next);
  if (!changesFields && !tuple.some(Boolean) && !items && !extra) return;
  return {
    ...(fields.length && (changesFields || extra) ? { fields } : {}),
    ...(tuple.length ? { tuple } : {}),
    ...(items ? { items } : {}),
    ...(extra ? { extra } : {}),
  };
}

function validatorModule(schema: any) {
  const dialect = schema?.$schema?.replace(/#$/, "").replace(/^http:/, "https:");
  if (!dialect || dialect === "https://json-schema.org/draft-07/schema") return "ajv";
  if (dialect === "https://json-schema.org/draft/2019-09/schema") return "ajv/dist/2019.js";
  if (dialect === "https://json-schema.org/draft/2020-12/schema") return "ajv/dist/2020.js";
  if (dialect === "https://json-schema.org/draft-04/schema") return "ajv-draft-04";
  throw Error("此 JSON Schema 版本暂不支持生成运行时校验");
}

const transformSource = `type __ModelKeyMap = {
  fields?: [string, string, __ModelKeyMap?][];
  items?: __ModelKeyMap;
  tuple?: (__ModelKeyMap | null)[];
  extra?: __ModelKeyMap;
};

function __mapModelKeys(value: unknown, map: __ModelKeyMap | null | undefined, toModel: boolean): unknown {
  if (!map || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      __mapModelKeys(item, map.tuple && index < map.tuple.length ? map.tuple[index] : map.items, toModel));
  }
  const fields = new Map(map.fields?.map(([wire, model, next]) =>
    [toModel ? wire : model, { key: toModel ? model : wire, next }] as const));
  const output = Object.create(null) as Record<string, unknown>;
  const targetKeys = new Set(Array.from(fields.values(), (field) => field.key));
  for (const [key, item] of Object.entries(value)) {
    const field = fields.get(key);
    const target = field?.key ?? key;
    if ((!field && targetKeys.has(key)) || Object.prototype.hasOwnProperty.call(output, target))
      throw new TypeError("Conflicting JSON property: " + key);
    output[target] = __mapModelKeys(item, field ? field.next : map.extra, toModel);
  }
  return output;
}`;

export function modelCodeRuntime(
  declaration: string,
  schema: any,
  name: string,
  options: { validate: boolean; map?: KeyMap },
) {
  const validator = options.validate ? modelCodeValidator(schema, name) : undefined;
  const sections = [];
  if (validator) sections.push(validator.imports);
  sections.push(declaration.trimEnd());
  if (validator) sections.push(validator.definition, `function __assertWireModel(value: unknown): void {
  if (!__validateModel(value)) throw new TypeError(__modelValidationError());
}`);
  if (options.map) {
    sections.push(transformSource, `const __modelKeyMap: __ModelKeyMap = ${JSON.stringify(options.map, null, 2)};`);
  }
  sections.push(`export function parse${name}(json: string): ${name} {
  const wire: unknown = JSON.parse(json);${options.validate ? "\n  __assertWireModel(wire);" : ""}
  return ${options.map ? "__mapModelKeys(wire, __modelKeyMap, true)" : "wire"} as ${name};
}

export function stringify${name}(value: ${name}): string {
  const json = JSON.stringify(${options.map ? "__mapModelKeys(value, __modelKeyMap, false)" : "value"});
  if (json === undefined) throw new TypeError("The model cannot be represented as JSON.");${options.validate ? "\n  __assertWireModel(JSON.parse(json));" : ""}
  return json;
}`);
  return sections.join("\n\n") + "\n";
}

function modelCodeValidator(schema: any, name: string, javascript = false) {
  const module = validatorModule(schema);
  const ajv = name === "__ModelAjv" ? "__ModelAjv2" : "__ModelAjv";
  const formats = name === "__addModelFormats" ? "__addModelFormats2" : "__addModelFormats";
  return {
    imports: `// Runtime dependencies: ${module.startsWith("ajv/") ? "ajv" : module} and ajv-formats.
import ${ajv} from ${JSON.stringify(module)};
import ${formats} from "ajv-formats";`,
    definition: `const __modelAjv = new ${ajv}({ strict: false, ownProperties: true, addUsedSchema: false });
${formats}(__modelAjv);
const __wireSchema = JSON.parse(${JSON.stringify(JSON.stringify(schema))});
const __validateModel = __modelAjv.compile(__wireSchema);
if (__validateModel.$async) throw new TypeError("Async JSON schemas are not supported.");${javascript ? "" : `

function __modelValidationError(): string {
  return __modelAjv.errorsText(__validateModel.errors, { dataVar: "JSON" });
}`}`,
  };
}

export function modelCodePropTypes(
  schema: any,
  name: string,
  options: { acronyms: string; converters: string },
) {
  if (!/^[$A-Z_a-z][$\w]{0,99}$/.test(name) || name === "default")
    throw Error("请输入有效的 JavaScript 模型名称");
  const validator = modelCodeValidator(schema, name, true);
  const used = new Set([name]);
  const exports = [`export { __makeRootPropType as ${name} };`];
  const definitions = ["const __makeRootPropType = __propType(__validateModel);"];
  const objectType = (node: any) => node?.type === "object" || !!node?.properties;
  function nested(node: any, pointer: string, label: string, depth: number) {
    if (!node || typeof node !== "object") return;
    if (depth > 25 || used.size > 2000) throw Error("数据结构超过模型代码生成上限");
    if (pointer && objectType(node)) {
      const words = String(node.title || label).match(/\p{Lu}+(?=\p{Lu}\p{Ll}|[^\p{L}]|$)|\p{Lu}?\p{Ll}+|\p{N}+/gu) || [];
      const base = words.map((word, index) => {
        const acronym = /^\p{Lu}{2,}$/u.test(word);
        if (acronym && ["original", "pascal"].includes(options.acronyms)) return word;
        if (acronym && options.acronyms === "lowerCase" && index !== 0) return word.toLowerCase();
        return word[0].toUpperCase() + word.slice(1).toLowerCase();
      }).join("").replace(/[^\w$]/g, "");
      const prefix = /^[A-Z_$]/.test(base) ? base : "Model" + base;
      let symbol = prefix;
      for (let sequence = 2; used.has(symbol); sequence++) symbol = prefix + sequence;
      used.add(symbol);
      definitions.push(`const __propType${used.size} = __propType(__modelAjv.compile({
  $ref: __rootModelUri + ${JSON.stringify("#" + pointer)},
}));`);
      exports.push(`export { __propType${used.size} as ${symbol} };`);
    }
    const component = (key: string) => encodeURIComponent(key.replace(/~/g, "~0").replace(/\//g, "~1"));
    const join = (key: string) => pointer + "/" + component(key);
    for (const field of ["properties", "$defs", "definitions", "patternProperties"]) {
      for (const [key, child] of Object.entries(node[field] || {})) {
        nested(child, join(field) + "/" + component(key), key, depth + 1);
      }
    }
    for (const field of ["items", "prefixItems", "additionalProperties", "allOf", "oneOf", "anyOf"]) {
      if (Array.isArray(node[field])) {
        node[field].forEach((child: any, index: number) =>
          nested(child, join(field) + "/" + index, label + " " + (index + 1), depth + 1));
      } else {
        nested(node[field], join(field), label + " Item", depth + 1);
      }
    }
  }
  if (options.converters === "all-objects") nested(schema, "", name, 0);
  const register = definitions.length > 1 ? `const __rootModelUri = "https://local-api.invalid/export/model";
__modelAjv.addSchema(__wireSchema, __rootModelUri);

` : "";
  return [
    validator.imports,
    "",
    validator.definition,
    "",
    "// Use these validators as values in React propTypes or with prop-types checkPropTypes.",
    `function __propType(validate) {
  function check(required, props, key, component, _location, fullName) {
    const value = Object.prototype.hasOwnProperty.call(props, key) ? props[key] : undefined;
    if (value === undefined) {
      return required ? new Error((component || "Component") + ": " + (fullName || key) + " is required.") : null;
    }
    if (validate(value)) return null;
    const message = __modelAjv.errorsText(validate.errors, { dataVar: fullName || key });
    return new Error((component || "Component") + ": " + message);
  }
  const optional = check.bind(null, false);
  optional.isRequired = check.bind(null, true);
  return optional;
}`,
    "",
    register + definitions.join("\n"),
    exports.join("\n"),
    "",
  ].join("\n");
}

export function modelCodeSchemaAdapter(
  declaration: string,
  schema: any,
  name: string,
  format: "zod" | "effect",
) {
  const validator = modelCodeValidator(schema, name);
  const alias = name === "__SchemaAdapter" ? "__SchemaAdapter2" : "__SchemaAdapter";
  const adapt = format === "zod"
    ? `${alias}.custom<${name}>().superRefine((input, ctx) => {
  if (!__validateModel(input)) {
    ctx.addIssue({ code: "custom", message: __modelValidationError() });
  }
})`
    : `${alias}.Unknown.pipe(
  ${alias}.filter((input): input is ${name} => __validateModel(input), {
    identifier: ${JSON.stringify(name)},
    message: __modelValidationError,
  }),
)`;
  return [
    format === "zod" ? "// Requires Zod 4." : "// Requires Effect 3.",
    validator.imports,
    `import * as ${alias} from ${format === "zod" ? '"zod"' : '"effect/Schema"'};`,
    "",
    declaration.trimEnd(),
    "",
    validator.definition,
    "",
    `export const ${name}Schema = ${adapt};`,
    "",
  ].join("\n");
}
