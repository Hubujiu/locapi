import {
  InputData,
  JSONSchemaInput,
  defaultTargetLanguages,
  inferenceFlags,
  jsonInputForTargetLanguage,
  quicktype,
  quicktypeMultiFile,
} from "quicktype-core";
import { nativeModelFormats } from "../src/shared/model-code-native-options.js";
import {
  generateJavaScriptModel,
  generateModelFiles,
  generatePythonModel,
  removeCSharpNamespace,
} from "./model-code-languages.mjs";

const reservedTypeNames = new Set(
  "any async await bigint boolean break case catch class const continue debugger declare default delete do else enum export extends false finally for function if implements import in instanceof interface let module namespace never new null number object package private protected public readonly return static string super switch symbol this throw true try type typeof undefined unknown var void while with yield".split(
    " ",
  ),
);

const cLabels = {
  "hashtable-size": "哈希表大小，创建映射时使用（默认值为 64）",
  "type-style": "类型的命名风格",
  "member-style": "成员的命名风格",
  "enumerator-style": "枚举成员的命名风格",
  "source-style": "源代码生成类型，是生成单个源文件还是多个源文件",
  "integer-size": "整数代码生成类型（默认使用 int64_t）",
  "typedef-alias":
    "为联合体、结构体和枚举添加 typedef 别名（默认不添加 typedef）",
  "print-style": "应使用哪种 cJSON 打印方式（默认使用格式化输出）",
};
const labels = {
  "just-types": "仅生成接口",
  "nice-property-names": "将属性名转换为符合 JavaScript 风格",
  "explicit-unions": "显式命名联合类型",
  "runtime-typecheck": "在运行时验证 JSON.parse 的结果",
  "prefer-unions": "使用联合类型代替枚举",
  "prefer-types": "使用类型代替接口",
  "prefer-const-values": "对于只有单个值的字符串枚举，使用字符串代替枚举",
  readonly: "使用只读类型成员",
  "acronym-style": "缩写命名风格",
  converters: "要生成哪些转换器（默认按顶层）",
  "raw-type": "原始输入的类型（默认是 json）",
  "runtime-typecheck-ignore-unknown-properties": "在运行时验证时忽略未知属性",
};
const optionOrder = {
  cjson: [
    "hashtable-size",
    "type-style",
    "member-style",
    "enumerator-style",
    "allOptional",
    "source-style",
    "integer-size",
    "typedef-alias",
    "print-style",
  ],
  typescript: [
    "just-types",
    "nice-property-names",
    "explicit-unions",
    "runtime-typecheck",
    "prefer-unions",
    "prefer-types",
    "prefer-const-values",
    "readonly",
    "allOptional",
    "acronym-style",
    "converters",
    "raw-type",
    "runtime-typecheck-ignore-unknown-properties",
  ],
};

const schemaOptionOrder = {
  cjson: optionOrder.cjson.filter((key) => key !== "allOptional"),
  cs: [
    "framework",
    "namespace",
    "array-type",
    "features",
    "virtual",
    "check-required",
    "keep-property-name",
    "csharp-version",
    "density",
    "number-type",
    "any-type",
    "base-class",
  ],
  "c++": [
    "namespace",
    "code-format",
    "wstring",
    "const-style",
    "type-style",
    "member-style",
    "enumerator-style",
    "just-types",
    "boost",
    "hide-null-optional",
    "source-style",
    "include-location",
    "enum-type",
  ],
  dart: [
    "null-safety",
    "just-types",
    "coders-in-class",
    "required-props",
    "final-props",
    "copy-with",
    "part-name",
    "from-map",
    "use-freezed",
    "use-hive",
    "use-json-annotation",
  ],
  elixir: ["namespace", "just-types"],
  elm: ["module", "array-type", "just-types"],
  flow: optionOrder.typescript.filter((key) => key !== "allOptional"),
  go: [
    "package",
    "field-tags",
    "just-types",
    "just-types-and-package",
    "multi-file-output",
    "omit-empty",
  ],
  haskell: ["module", "array-type", "just-types"],
  java: [
    "array-type",
    "datetime-provider",
    "package",
    "just-types",
    "lombok",
    "acronym-style",
    "lombok-copy-annotations",
  ],
  javascript: [
    "runtime-typecheck",
    "acronym-style",
    "converters",
    "raw-type",
    "runtime-typecheck-ignore-unknown-properties",
  ],
  "javascript-prop-types": ["acronym-style", "converters"],
  kotlin: ["framework", "package", "acronym-style"],
  objc: [
    "class-prefix",
    "features",
    "just-types",
    "extra-comments",
    "functions",
  ],
  php: ["with-get", "fast-get", "with-set", "with-closing", "acronym-style"],
  python: [
    "python-version",
    "just-types",
    "nice-property-names",
    "pydantic-base-model",
  ],
  ruby: ["strictness", "just-types", "namespace"],
  rust: [
    "density",
    "visibility",
    "derive-debug",
    "derive-clone",
    "derive-partial-eq",
    "edition-2018",
    "leading-comments",
    "skip-serializing-none",
  ],
  scala3: ["framework", "package"],
  smithy4a: ["framework", "package"],
  swift: [
    "struct-or-class",
    "just-types",
    "initializers",
    "coding-keys",
    "alamofire",
    "objective-c-support",
    "optional-enums",
    "sendable",
    "swift-5-support",
    "multi-file-output",
    "mutable-properties",
    "density",
    "coding-keys-protocol",
    "access-level",
    "type-prefix",
    "protocol",
    "acronym-style",
    "support-linux",
  ],
  typescript: optionOrder.typescript.filter((key) => key !== "allOptional"),
};
const schemaDefaults = {
  objc: { "extra-comments": true },
  rust: { density: "dense" },
  swift: { initializers: false },
};
const schemaLabels = {
  "any-type": "任意值类型",
  "datetime-provider": "日期时间提供程序类型",
  "derive-clone": "派生 Clone 实现",
  "derive-debug": "派生 Debug 实现",
  "derive-partial-eq": "派生 PartialEq 实现",
  "edition-2018": "2018 版",
  "field-tags": "为字段生成的标签列表",
  framework: "序列化框架",
  "just-types-and-package": "仅生成类型和包声明",
  "leading-comments": "前置注释",
  lombok: "使用 Lombok",
  "lombok-copy-annotations": "复制访问器注解",
  "multi-file-output": "按顶层类型拆分文件",
  "omit-empty": "为非必填字段添加 omitempty",
  package: "包名",
  "pydantic-base-model": "使用 Pydantic 基础模型",
  "python-version": "Python 版本",
  "skip-serializing-none": "跳过序列化空的 Option 字段",
  "swift-5-support": "以 Swift 5 兼容模式生成",
  visibility: "字段可见性",
};
const flagLabels = {
  inferUuids: "检测 UUID",
  inferDateTimes: "检测日期和时间",
  inferEnums: "检测枚举",
  inferMaps: "检测映射",
  ignoreJsonRefs: "不要将 $ref 视为 JSON 中的引用",
  combineClasses: "合并相似类",
};
const optional = {
  key: "allOptional",
  label: "将所有属性设为可选",
  initial: false,
  hint: "开启后，生成代码中的属性允许缺省。",
};
const flags = Object.entries(flagLabels).map(([key, label]) => ({
  key,
  label,
  initial: true,
  hint: inferenceFlags[key].explanation,
}));
const targets = new Map(
  defaultTargetLanguages.map((target) => [target.names[0], target]),
);
// The existing compatibility dependency exposes the option names and choices
// shown by the reference model dialog. Form conversion keeps the current renderer catalog.
let referenceQuicktypePromise;
let schemaTargetsCache;
async function loadReferenceQuicktype() {
  referenceQuicktypePromise ??= import("quicktype-dart-legacy");
  const mod = await referenceQuicktypePromise;
  schemaTargetsCache ??= new Map(
    mod.defaultTargetLanguages.map((target) => [target.names[0], target]),
  );
  return { referenceQuicktype: mod, schemaTargets: schemaTargetsCache };
}
const targetOrder = [
  "cjson",
  "cs",
  "c++",
  "crystal",
  "dart",
  "elixir",
  "elm",
  "flow",
  "go",
  "haskell",
  "java",
  "javascript",
  "javascript-prop-types",
  "schema",
  "kotlin",
  "objc",
  "php",
  "pike",
  "python",
  "ruby",
  "rust",
  "scala3",
  "smithy4a",
  "swift",
  "typescript",
  "typescript-effect-schema",
  "typescript-zod",
];
const titleCase = (value) =>
  value
    .replace(/[-_]/g, " ")
    .replace(/([a-z])([A-Z0-9])/g, "$1 $2")
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

function describeFormat(format, schemaMode = false, schemaTargets) {
  const target = (schemaMode ? schemaTargets : targets).get(format);
  const definitions = Object.values(target.getOptions()).map(
    ({ definition }) => definition,
  );
  const order = (schemaMode
    ? (schemaOptionOrder[format] ?? [])
    : optionOrder[format]) ?? [
    ...definitions
      .filter((option) => option.kind === "primary")
      .map(({ name }) => name),
    "allOptional",
    ...definitions
      .filter((option) => option.kind !== "primary")
      .map(({ name }) => name),
  ];
  const options = order.flatMap((key) => {
    if (key === "allOptional") return [optional];
    const definition = definitions.find((option) => option.name === key);
    if (!definition) return [];
    const nativeFormat = { cs: "csharp", "c++": "cpp" }[format] ?? format;
    const localOption = nativeModelFormats[nativeFormat]?.options.find(
      (option) => option.key === key,
    );
    const label =
      format === "cjson"
        ? cLabels[key]
        : format === "typescript" || format === "flow"
          ? labels[key]
          : (localOption?.label ??
            (key === "just-types" ? "仅生成类型" : labels[key]));
    const schemaLabel =
      format === "python"
        ? {
            "just-types": "仅生成类",
            "nice-property-names": "将属性名转换为符合 Python 风格",
          }[key]
        : undefined;
    return [
      {
        key,
        label:
          (schemaMode ? (schemaLabel ?? schemaLabels[key]) : undefined) ??
          label ??
          definition.description,
        initial: schemaMode
          ? (schemaDefaults[format]?.[key] ?? definition.defaultValue)
          : key === "prefer-unions" && format === "typescript"
            ? false
            : definition.defaultValue,
        choices:
          definition.values &&
          Object.keys(definition.values).map((value) => [
            value,
            titleCase(value),
          ]),
      },
    ];
  });
  return {
    value: format,
    label: target.displayName,
    options: schemaMode ? options : [...options, ...flags],
  };
}

const schemaFileGenerators = {
  "c++": (options) => ({ format: "cpp", options }),
  dart: (options) => ({ format: "dart", options }),
  elm: (options) => ({ format: "elm", options }),
  go: (options) => ({
    format: "go",
    options: {
      packageName: options.package,
      tags: options["field-tags"],
      mode: options["just-types"]
        ? "types"
        : options["just-types-and-package"]
          ? "package"
          : "full",
      split: options["multi-file-output"],
      omitEmpty: options["omit-empty"],
    },
  }),
  haskell: (options) => ({ format: "haskell", options }),
  java: (options) => ({
    format: "java",
    options: {
      packageName: options.package,
      array: options["array-type"],
      dates: options["datetime-provider"],
      acronyms: options["acronym-style"],
      typesOnly: options["just-types"],
      lombok: options.lombok,
      annotations: options["lombok-copy-annotations"],
    },
  }),
  kotlin: (options) => ({
    format: "kotlin",
    options: {
      framework:
        options.framework === "just-types" ? "types" : options.framework,
      packageName: options.package,
      acronyms: options["acronym-style"],
    },
  }),
  objc: (options) => ({ format: "objc", options }),
  pike: (options) => ({ format: "pike", options }),
  ruby: (options) => ({ format: "ruby", options }),
  rust: (options) => ({
    format: "rust",
    options: {
      density: options.density,
      visibility: options.visibility,
      edition: options["edition-2018"] ? "2018" : "2015",
      debug: options["derive-debug"],
      clone: options["derive-clone"],
      equality: options["derive-partial-eq"],
      comments: options["leading-comments"],
      skipNone: options["skip-serializing-none"],
    },
  }),
  scala3: (options) => ({
    format: "scala3",
    options: {
      ...options,
      framework:
        options.framework === "just-types" ? "types" : options.framework,
    },
  }),
  smithy4a: ({ package: namespace }) => ({
    format: "smithy4a",
    options: { package: namespace },
  }),
  swift: (options) => ({
    format: "swift",
    options: { ...options, "swift5-compatibility": options["swift-5-support"] },
  }),
};

export async function formCode(args) {
  const schemaMode = args.schemaMode === true;
  const legacy = schemaMode ? await loadReferenceQuicktype() : null;
  const schemaTargets = legacy?.schemaTargets;
  if (!args.format)
    return targetOrder.map((format) =>
      describeFormat(format, schemaMode, schemaTargets),
    );
  const { format, name, schema, samples, inferKeys, options = {} } = args;
  const target = targets.get(format);
  if (!target || typeof name !== "string" || !/^[A-Za-z_]\w{0,99}$/.test(name))
    throw Error("请输入有效的代码格式和数据模型名");
  if (
    typeof schema !== "boolean" &&
    (!schema || typeof schema !== "object" || Array.isArray(schema))
  )
    throw Error("数据结构必须是 JSON Schema 对象或布尔值");
  if (
    schemaMode &&
    format.startsWith("typescript") &&
    reservedTypeNames.has(name)
  )
    throw Error("请输入有效的 TypeScript 模型名称");
  const rendererOptions = {};
  const settings = { inferIntegerStrings: false, inferBooleanStrings: false };
  for (const { key, initial, choices, label } of describeFormat(
    format,
    schemaMode,
    schemaTargets,
  ).options) {
    const value = options[key] ?? initial;
    if (
      choices
        ? !choices.some(([choice]) => choice === value)
        : typeof value !== typeof initial ||
          (typeof value === "string" && value.length > 512)
    )
      throw Error("无效的代码生成选项：" + label);
    if (Object.hasOwn(flagLabels, key)) settings[key] = value;
    else if (key !== "allOptional") rendererOptions[key] = value;
  }
  if (
    format === "cjson" &&
    !/^[1-9]\d{0,8}$/.test(rendererOptions["hashtable-size"])
  )
    throw Error("哈希表大小须为正整数");
  if (schemaMode && format === "schema")
    return [
      { name: `${name}.schema.json`, text: JSON.stringify(schema, null, 2) },
    ];
  if (schemaMode && schema === false && format === "typescript")
    return [{ name: `${name}.ts`, text: `export type ${name} = never;\n` }];
  if (schemaMode && format === "python") {
    const text = await generatePythonModel({
      schema,
      name,
      options: {
        version: rendererOptions["python-version"],
        classesOnly: rendererOptions["just-types"],
        pythonNames: rendererOptions["nice-property-names"],
        pydantic: rendererOptions["pydantic-base-model"],
      },
    });
    return [{ name: `${name}.py`, text }];
  }
  if (schemaMode && format === "javascript") {
    const text = await generateJavaScriptModel({
      schema,
      name,
      options: {
        acronyms: rendererOptions["acronym-style"],
        converters: rendererOptions.converters,
        input: rendererOptions["raw-type"],
        validate: rendererOptions["runtime-typecheck"],
        ignoreUnknown:
          rendererOptions["runtime-typecheck-ignore-unknown-properties"],
      },
    });
    return [{ name: `${name}.cjs`, text }];
  }
  if (schemaMode && Object.hasOwn(schemaFileGenerators, format)) {
    return generateModelFiles({
      schema,
      name,
      ...schemaFileGenerators[format](rendererOptions),
    });
  }
  if (schemaMode && format === "cs") {
    const { referenceQuicktype } = legacy;
    const inputs = new referenceQuicktype.InputData();
    await inputs.addSource(
      "schema",
      { name, schema: JSON.stringify(schema) },
      () => new referenceQuicktype.JSONSchemaInput(undefined),
    );
    const { lines } = await referenceQuicktype.quicktype({
      inputData: inputs,
      lang: schemaTargets.get(format),
      rendererOptions,
    });
    if (rendererOptions.features === "just-types") removeCSharpNamespace(lines);
    return [{ name: `${name}.cs`, text: lines.join("\n") }];
  }
  const inputData = new InputData();
  const hasSamples =
    Array.isArray(samples) &&
    samples.length > 0 &&
    samples.length <= 16 &&
    samples.every((sample) => typeof sample === "string");
  if (hasSamples && !Array.isArray(inferKeys)) {
    await inputData.addSource("json", { name, samples }, () =>
      jsonInputForTargetLanguage(target),
    );
  } else {
    let model = schema;
    if (hasSamples && inferKeys.length && schema.properties) {
      const examples = new InputData();
      await examples.addSource("json", { name, samples }, () =>
        jsonInputForTargetLanguage("schema"),
      );
      const { lines } = await quicktype({
        ...settings,
        inputData: examples,
        lang: "schema",
        inferMaps: false,
      });
      const inferred = JSON.parse(lines.join("\n"));
      const properties = inferred.definitions?.[name]?.properties;
      const keys = new Set(inferKeys);
      model = {
        ...schema,
        properties: Object.fromEntries(
          Object.entries(schema.properties).map(([key, property]) => {
            const fromSample =
              keys.has(key) && Object.hasOwn(properties ?? {}, key)
                ? properties[key]
                : undefined;
            const ref = fromSample?.$ref?.replace(/^#\/definitions\//, "");
            const definition =
              ref && Object.hasOwn(inferred.definitions, ref)
                ? inferred.definitions[ref]
                : fromSample;
            const enrichment =
              definition?.type === "string"
                ? {
                    ...(definition.format ? { format: definition.format } : {}),
                    ...(Array.isArray(definition.enum)
                      ? { enum: definition.enum }
                      : {}),
                  }
                : {};
            return [key, { ...property, ...enrichment }];
          }),
        ),
      };
    }
    await inputData.addSource(
      "schema",
      {
        name,
        schema: JSON.stringify(model),
      },
      () => new JSONSchemaInput(undefined),
    );
  }
  const singleC =
    format === "cjson" && rendererOptions["source-style"] === "single-source";
  const extension =
    (schemaMode
      ? {
          "javascript-prop-types": "prop-types.mjs",
          "typescript-effect-schema": "effect.ts",
          "typescript-zod": "zod.ts",
        }[format]
      : undefined) ?? (format === "schema" ? "json" : target.extension);
  const results = await quicktypeMultiFile({
    ...settings,
    inputData,
    lang: target,
    rendererOptions,
    allPropertiesOptional: !schemaMode && options.allOptional === true,
    outputFilename: singleC ? "stdout" : `${name}.${extension}`,
  });
  return [...results].map(([file, { lines }]) => {
    if (!/^[\p{L}\p{N}_$-]+(?:\.[\p{L}\p{N}_$-]+)*$/u.test(file))
      throw Error("生成的源文件名无效");
    return {
      name: file === "stdout" ? `${name}.h` : file,
      text: lines.join("\n"),
    };
  });
}
