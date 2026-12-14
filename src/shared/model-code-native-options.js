const namingStyles = [
  ["pascal-case", "PascalCase"],
  ["underscore-case", "snake_case"],
  ["camel-case", "camelCase"],
  ["upper-underscore-case", "大写下划线"],
  ["pascal-case-upper-acronyms", "PascalCase + HTTP"],
  ["camel-case-upper-acronyms", "camelCase + HTTP"],
];
const sourceStyles = [
  ["single-source", "单文件"],
  ["multi-source", "按类型拆分"],
];
const sourceOption = {
  key: "source-style",
  label: "源文件组织",
  initial: "single-source",
  choices: sourceStyles,
};
const cSourceOption = {
  ...sourceOption,
  choices: [["single-source", "单个编译单元"], sourceStyles[1]],
};
const names = [
  {
    key: "type-style",
    label: "类型命名",
    initial: "pascal-case",
    choices: namingStyles,
  },
  {
    key: "member-style",
    label: "成员命名",
    initial: "underscore-case",
    choices: namingStyles,
  },
  {
    key: "enumerator-style",
    label: "枚举值命名",
    initial: "upper-underscore-case",
    choices: namingStyles,
  },
];
const functionalModuleOptions = (arrayLabel) => [
  {
    key: "module",
    label: "模块名称",
    initial: "QuickType",
    limit: 120,
    placeholder: "例如 Audit.Wire",
    pattern: /^[A-Z][A-Za-z0-9_]*(?:\.[A-Z][A-Za-z0-9_]*)*$/,
  },
  {
    key: "array-type",
    label: "集合类型",
    initial: "array",
    choices: [
      ["array", arrayLabel],
      ["list", "List"],
    ],
  },
  { key: "just-types", label: "仅类型", initial: false },
];

/** @type {Record<string, {label: string, extension: string, options: Array<{key: string, label: string, initial: string | boolean, choices?: string[][], limit?: number, pattern?: RegExp, placeholder?: string}>}>} */
export const nativeModelFormats = {
  cjson: {
    label: "C (cJSON)",
    extension: "h",
    options: [
      cSourceOption,
      {
        key: "integer-size",
        label: "整数类型",
        initial: "int64_t",
        choices: ["int8_t", "int16_t", "int32_t", "int64_t"].map((type) => [
          type,
          type,
        ]),
      },
      {
        key: "hashtable-size",
        label: "哈希表容量",
        initial: "64",
        limit: 9,
        pattern: /^[1-9]\d{0,8}$/,
      },
      ...names,
      {
        key: "typedef-alias",
        label: "类型别名",
        initial: "no-typedef",
        choices: [
          ["no-typedef", "无"],
          ["add-typedef", "typedef"],
        ],
      },
      {
        key: "print-style",
        label: "JSON 打印",
        initial: "print-formatted",
        choices: [
          ["print-formatted", "格式化"],
          ["print-unformatted", "紧凑"],
        ],
      },
    ],
  },
  csharp: {
    label: "C#",
    extension: "cs",
    options: [
      {
        key: "framework",
        label: "序列化框架",
        initial: "NewtonSoft",
        choices: [
          ["NewtonSoft", "Newtonsoft.Json"],
          ["SystemTextJson", "System.Text.Json"],
        ],
      },
      {
        key: "namespace",
        label: "命名空间",
        initial: "QuickType",
        limit: 120,
        pattern: /^@?[A-Za-z_]\w*(?:\.@?[A-Za-z_]\w*)*$/,
      },
      {
        key: "array-type",
        label: "集合类型",
        initial: "array",
        choices: [
          ["array", "T[]"],
          ["list", "List<T>"],
        ],
      },
      {
        key: "features",
        label: "输出特性",
        initial: "complete",
        choices: [
          ["complete", "完整代码"],
          ["attributes-only", "类型与序列化特性"],
          ["types-namespace", "类型与命名空间"],
          ["types", "仅类型"],
        ],
      },
      { key: "virtual", label: "虚属性", initial: false },
      { key: "check-required", label: "验证必填属性", initial: false },
      { key: "keep-property-name", label: "保留原字段名", initial: false },
      {
        key: "csharp-version",
        label: "C# 版本",
        initial: "6",
        choices: [
          ["5", "5"],
          ["6", "6"],
          ["8", "8"],
        ],
      },
      {
        key: "density",
        label: "代码密度",
        initial: "normal",
        choices: [
          ["normal", "常规"],
          ["dense", "紧凑"],
        ],
      },
      {
        key: "number-type",
        label: "数字类型",
        initial: "double",
        choices: [
          ["double", "double"],
          ["decimal", "decimal"],
        ],
      },
      {
        key: "any-type",
        label: "任意值类型",
        initial: "object",
        choices: [
          ["object", "object"],
          ["dynamic", "dynamic"],
        ],
      },
      {
        key: "base-class",
        label: "基类",
        initial: "Object",
        choices: [
          ["Object", "Object"],
          ["EntityData", "EntityData"],
        ],
      },
    ],
  },
  cpp: {
    label: "C++",
    extension: "hpp",
    options: [
      {
        key: "namespace",
        label: "命名空间",
        initial: "quicktype",
        limit: 120,
        pattern: /^[A-Za-z_]\w*(?:::[A-Za-z_]\w*)*$/,
      },
      sourceOption,
      {
        key: "code-format",
        label: "对象表示",
        initial: "with-getter-setter",
        choices: [
          ["with-getter-setter", "类 · 访问器"],
          ["with-struct", "结构体"],
        ],
      },
      {
        key: "wstring",
        label: "字符串类型",
        initial: "use-string",
        choices: [
          ["use-string", "std::string"],
          ["use-wstring", "std::wstring"],
        ],
      },
      {
        key: "const-style",
        label: "const 位置",
        initial: "west-const",
        choices: [
          ["west-const", "const T"],
          ["east-const", "T const"],
        ],
      },
      ...names,
      { key: "just-types", label: "仅类型", initial: false },
      { key: "boost", label: "使用 Boost", initial: true },
      { key: "hide-null-optional", label: "省略空可选字段", initial: false },
      {
        key: "include-location",
        label: "JSON 头文件位置",
        initial: "local-include",
        choices: [
          ["local-include", "本地 json.hpp"],
          ["global-include", "全局 nlohmann/json.hpp"],
        ],
      },
      {
        key: "enum-type",
        label: "枚举底层类型",
        initial: "int",
        limit: 80,
        pattern: /^(?:::)?[A-Za-z_]\w*(?:::[A-Za-z_]\w*| [A-Za-z_]\w*)*$/,
      },
    ],
  },
  crystal: {
    label: "Crystal",
    extension: "cr",
    options: [],
  },
  dart: {
    label: "Dart",
    extension: "dart",
    options: [
      { key: "null-safety", label: "空安全", initial: true },
      { key: "just-types", label: "仅类型", initial: false },
      { key: "coders-in-class", label: "类内转换器", initial: false },
      { key: "required-props", label: "全部属性必填", initial: false },
      { key: "final-props", label: "属性为 final", initial: false },
      { key: "copy-with", label: "生成 copyWith", initial: false },
      { key: "from-map", label: "使用 fromMap / toMap", initial: false },
      { key: "use-freezed", label: "Freezed", initial: false },
      { key: "use-hive", label: "Hive 适配器", initial: false },
      {
        key: "use-json-annotation",
        label: "json_serializable",
        initial: false,
      },
      {
        key: "part-name",
        label: "part 文件名",
        initial: "",
        limit: 100,
        placeholder: "随模型名称",
        pattern: /^(?:[A-Za-z][A-Za-z0-9_]*)?$/,
      },
    ],
  },
  elixir: {
    label: "Elixir",
    extension: "ex",
    options: [
      {
        key: "namespace",
        label: "模块命名空间",
        initial: "",
        limit: 120,
        placeholder: "例如 Audit.Wire",
        pattern: /^(?:[A-Z][A-Za-z0-9_]*(?:\.[A-Z][A-Za-z0-9_]*)*)?$/,
      },
      { key: "just-types", label: "仅类型", initial: false },
    ],
  },
  elm: {
    label: "Elm",
    extension: "elm",
    options: functionalModuleOptions("Array"),
  },
  flow: {
    label: "Flow",
    extension: "js",
    options: [
      { key: "just-types", label: "仅类型", initial: false },
      { key: "runtime-typecheck", label: "运行时校验", initial: true },
      { key: "nice-property-names", label: "属性转为小驼峰", initial: false },
      { key: "explicit-unions", label: "命名联合类型", initial: false },
      { key: "prefer-const-values", label: "单值用字面量", initial: false },
      { key: "readonly", label: "只读成员", initial: false },
      {
        key: "runtime-typecheck-ignore-unknown-properties",
        label: "忽略额外属性",
        initial: false,
      },
      {
        key: "acronym-style",
        label: "缩写命名",
        initial: "pascal",
        choices: [
          ["original", "Original"],
          ["pascal", "Pascal"],
          ["camel", "Camel"],
          ["lowerCase", "Lower Case"],
        ],
      },
      {
        key: "converters",
        label: "生成范围",
        initial: "top-level",
        choices: [
          ["top-level", "仅根模型"],
          ["all-objects", "全部对象"],
        ],
      },
      {
        key: "raw-type",
        label: "输入类型",
        initial: "json",
        choices: [
          ["json", "JSON 字符串"],
          ["any", "JavaScript 值"],
        ],
      },
    ],
  },
  haskell: {
    label: "Haskell",
    extension: "hs",
    options: functionalModuleOptions("Vector"),
  },
  objc: {
    label: "Objective-C",
    extension: "m",
    options: [
      {
        key: "class-prefix",
        label: "类名前缀",
        initial: "QT",
        limit: 24,
        placeholder: "例如 QT",
        pattern: /^(?:[A-Za-z][A-Za-z0-9_]*)?$/,
      },
      {
        key: "features",
        label: "输出文件",
        initial: "all",
        choices: [
          ["all", "接口与实现"],
          ["interface", "仅头文件"],
          ["implementation", "仅实现"],
        ],
      },
      { key: "just-types", label: "仅类型", initial: false },
      { key: "extra-comments", label: "附带用法注释", initial: true },
      { key: "functions", label: "C 风格转换函数", initial: false },
    ],
  },
  php: {
    label: "PHP",
    extension: "php",
    options: [
      { key: "with-get", label: "生成 Getter", initial: true },
      { key: "with-set", label: "生成 Setter", initial: false },
      {
        key: "acronym-style",
        label: "缩写命名",
        initial: "pascal",
        choices: [
          ["original", "Original"],
          ["pascal", "Pascal"],
          ["camel", "Camel"],
          ["lowerCase", "Lower Case"],
        ],
      },
      { key: "fast-get", label: "Getter 跳过重复校验", initial: false },
      { key: "with-closing", label: "添加 PHP 结束标签", initial: false },
    ],
  },
  pike: {
    label: "Pike",
    extension: "pmod",
    options: [],
  },
  ruby: {
    label: "Ruby",
    extension: "rb",
    options: [
      {
        key: "strictness",
        label: "类型严格性",
        initial: "strict",
        choices: [
          ["strict", "Strict"],
          ["coercible", "Coercible"],
          ["none", "None"],
        ],
      },
      {
        key: "namespace",
        label: "包装命名空间",
        initial: "",
        limit: 120,
        placeholder: "例如 Audit::Wire",
        pattern: /^(?:[A-Z][A-Za-z0-9_]*(?:::[A-Z][A-Za-z0-9_]*)*)?$/,
      },
      { key: "just-types", label: "仅类型", initial: false },
    ],
  },
  scala3: {
    label: "Scala 3",
    extension: "scala",
    options: [
      {
        key: "framework",
        label: "序列化框架",
        initial: "types",
        choices: [
          ["types", "仅类型"],
          ["circe", "Circe"],
          ["upickle", "uPickle"],
        ],
      },
      {
        key: "package",
        label: "包名",
        initial: "quicktype",
        limit: 120,
        placeholder: "例如 audit.wire",
        pattern: /^[A-Za-z][\w]*(?:\.[A-Za-z][\w]*)*$/,
      },
    ],
  },
  smithy4a: {
    label: "Smithy",
    extension: "smithy",
    options: [
      {
        key: "package",
        label: "命名空间",
        initial: "quicktype",
        limit: 120,
        placeholder: "例如 audit.wire",
        pattern: /^[A-Za-z][\w]*(?:\.[A-Za-z][\w]*)*$/,
      },
    ],
  },
  swift: {
    label: "Swift",
    extension: "swift",
    options: [
      {
        key: "struct-or-class",
        label: "模型类型",
        initial: "struct",
        choices: [
          ["struct", "Struct"],
          ["class", "Class"],
        ],
      },
      { key: "just-types", label: "仅类型", initial: false },
      { key: "multi-file-output", label: "按类型拆分", initial: false },
      { key: "initializers", label: "生成初始化器", initial: false },
      { key: "coding-keys", label: "显式 CodingKey", initial: true },
      { key: "alamofire", label: "Alamofire 扩展", initial: false },
      {
        key: "objective-c-support",
        label: "Objective-C 互操作",
        initial: false,
      },
      { key: "optional-enums", label: "未知枚举转为空值", initial: false },
      { key: "sendable", label: "生成 Sendable", initial: false },
      { key: "swift5-compatibility", label: "Swift 5 兼容", initial: false },
      { key: "mutable-properties", label: "可变属性", initial: false },
      {
        key: "density",
        label: "代码密度",
        initial: "dense",
        choices: [
          ["dense", "Dense"],
          ["normal", "Normal"],
        ],
      },
      {
        key: "coding-keys-protocol",
        label: "CodingKey 协议",
        initial: "",
        limit: 120,
        placeholder: "例如 CaseIterable",
        pattern:
          /^(?:[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*(?:\s*,\s*[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)*)?$/,
      },
      {
        key: "access-level",
        label: "访问级别",
        initial: "internal",
        choices: [
          ["internal", "Internal"],
          ["public", "Public"],
        ],
      },
      {
        key: "type-prefix",
        label: "类型名前缀",
        initial: "",
        limit: 24,
        placeholder: "例如 Wire",
        pattern: /^(?:[A-Z][A-Za-z0-9_]*)?$/,
      },
      {
        key: "protocol",
        label: "类型协议",
        initial: "none",
        choices: [
          ["none", "None"],
          ["equatable", "Equatable"],
          ["hashable", "Hashable"],
        ],
      },
      {
        key: "acronym-style",
        label: "缩写命名",
        initial: "pascal",
        choices: [
          ["original", "Original"],
          ["pascal", "Pascal"],
          ["camel", "Camel"],
          ["lowerCase", "Lower Case"],
        ],
      },
      { key: "support-linux", label: "支持 Linux", initial: false },
    ],
  },
};
