import { nativeModelFormats } from "../src/shared/model-code-native-options.js";

const versions = new Set(["3.5", "3.6", "3.7"]);

async function renderModels(
  schema,
  name,
  language,
  rendererOptions,
  outputFilename,
) {
  if (
    typeof schema !== "boolean" &&
    (!schema || typeof schema !== "object" || Array.isArray(schema))
  )
    throw Error("数据结构必须是 JSON Schema 对象或布尔值");
  if (typeof name !== "string" || !/^[A-Za-z_]\w{0,99}$/.test(name))
    throw Error("请输入有效的模型代码名称");
  const { InputData, JSONSchemaInput, quicktype, quicktypeMultiFile } =
    language === "dart" && rendererOptions["null-safety"] === false
      ? await import("quicktype-dart-legacy")
      : await import("quicktype-core");
  const inputs = new InputData();
  // Supplying no external store keeps reference resolution within this document.
  await inputs.addSource(
    "schema",
    { name, schema: JSON.stringify(schema) },
    () => new JSONSchemaInput(undefined),
  );
  const config = {
    inputData: inputs,
    lang:
      language === "pike"
        ? await pikeModelLanguage()
        : language === "smithy4a"
          ? await import("./model-code-smithy.mjs").then(
              ({ smithyModelLanguage }) => smithyModelLanguage(),
            )
          : language === "swift"
            ? await import("./model-code-swift.mjs").then(
                ({ swiftModelLanguage }) => swiftModelLanguage(),
              )
            : language,
    rendererOptions,
  };
  if (outputFilename) return quicktypeMultiFile({ ...config, outputFilename });
  const { lines } = await quicktype(config);
  return lines;
}

async function pikeModelLanguage() {
  const [{ PikeTargetLanguage }, { PikeRenderer }, { nullableFromUnion }] =
    await Promise.all([
      import("quicktype-core/dist/esm/language/Pike/language.js"),
      import("quicktype-core/dist/esm/language/Pike/PikeRenderer.js"),
      import("quicktype-core/dist/esm/Type/TypeUtils.js"),
    ]);
  class PikeModelRenderer extends PikeRenderer {
    decodeValue(type, value) {
      if (type.kind === "class")
        return [this.nameForNamedType(type), "_from_JSON(", value, ")"];
      const member =
        type.kind === "array"
          ? type.items
          : type.kind === "map"
            ? type.values
            : undefined;
      if (member) {
        const decoded = this.decodeValue(member, "item");
        return decoded === "item"
          ? value
          : ["map(", value, ", lambda(mixed item) { return ", decoded, "; })"];
      }
      if (type.kind === "union") {
        const inner = nullableFromUnion(type);
        if (inner) {
          const decoded = this.decodeValue(inner, value);
          if (decoded !== value)
            return [
              "(",
              value,
              " == Val.null || zero_type(",
              value,
              ") ? ",
              value,
              " : ",
              decoded,
              ")",
            ];
        }
      }
      return value;
    }

    emitTopLevelConverter(type, name) {
      this.emitBlock([name, " ", name, "_from_JSON(mixed json)"], () =>
        this.emitLine("return ", this.decodeValue(type, "json"), ";"),
      );
    }

    emitDecodingFunction(className, type) {
      this.emitBlock(
        [className, " ", className, "_from_JSON(mixed json)"],
        () => {
          this.emitLine(
            'if (!mappingp(json)) error("Expected a JSON object for ',
            className,
            '.");',
          );
          this.emitLine(className, " result = ", className, "();");
          this.ensureBlankLine();
          this.forEachClassProperty(type, "none", (name, key, property) => {
            const value = "json[" + JSON.stringify(key) + "]";
            this.emitLine(
              "result.",
              name,
              " = ",
              this.decodeValue(property.type, value),
              ";",
            );
          });
          this.ensureBlankLine();
          this.emitLine("return result;");
        },
      );
    }
  }
  class PikeModelTarget extends PikeTargetLanguage {
    makeRenderer(context) {
      return new PikeModelRenderer(this, context);
    }
  }
  return new PikeModelTarget();
}

function finishRubySource(lines, namespace) {
  const typesModule = lines.findIndex((line) =>
    /^ *include Dry\.Types\(default: :nominal\)$/.test(line),
  );
  if (
    typesModule >= 0 &&
    lines.some((line) => /\bTypes::Double\b/.test(line)) &&
    !lines.some((line) => /^ *Double += /.test(line))
  ) {
    const indent = lines[typesModule].match(/^ */)[0];
    lines.splice(typesModule + 1, 0, indent + "Double = Float | Integer");
  }
  for (let index = 0; index < lines.length; index++) {
    lines[index] = lines[index]
      .replace(/^( +Bool += )Coercible::Bool$/, "$1Strict::Bool")
      .replace(
        /^([\t ]+if )schema\[:(\w+)\]\.right\.valid\? (d|value)$/,
        (_line, indent, member, value) => {
          const type = "schema.key(:" + member + ").type.right";
          return (
            indent +
            type +
            ".primitive?(" +
            value +
            ") && " +
            type +
            ".valid?(" +
            value +
            ")"
          );
        },
      )
      .replace(
        /^(\s+\w+:\s+)(d\["(?:\\.|[^"\\])*"\]) \? (\w+\.from_dynamic!\(.*\)) : nil,$/,
        "$1$2.nil? ? nil : $3,",
      );
    if (namespace)
      lines[index] = lines[index].replace(
        /^(#\s+\w+ = )([A-Z]\w*\.from_json!)/,
        "$1" + namespace + "::$2",
      );
  }
}

export async function generatePythonModel({ schema, name, options }) {
  if (typeof name !== "string" || !/^[A-Za-z_]\w{0,99}$/.test(name))
    throw Error("请输入有效的 Python 模型名称");
  if (
    !versions.has(options?.version) ||
    ["classesOnly", "pythonNames", "pydantic"].some(
      (option) => typeof options[option] !== "boolean",
    )
  )
    throw Error("无效的 Python 生成选项");
  if (options.pydantic && options.version === "3.5")
    throw Error("Pydantic 输出需要 Python 3.6 或 3.7");

  const lines = await renderModels(schema, name, "python", {
    "python-version": options.version,
    "just-types": options.classesOnly,
    "nice-property-names": options.pythonNames,
    "pydantic-base-model": options.pydantic,
  });
  if (options.pydantic && !options.classesOnly) {
    // Quicktype 26 emits positional model calls in from_dict. BaseModel takes keyword arguments.
    const modelCall =
      /^(        return [_\p{ID_Continue}]+)\(([_\p{ID_Continue}]+(?:, [_\p{ID_Continue}]+)*)\)$/u;
    for (let index = 0; index < lines.length; index++) {
      const call = lines[index].match(modelCall);
      if (
        !call ||
        lines[index + 1] !== "" ||
        !/^    def to_dict\(/.test(lines[index + 2] || "")
      )
        continue;
      const keywords = call[2].split(", ").map((name) => name + "=" + name);
      lines[index] = call[1] + "(" + keywords.join(", ") + ")";
    }
  }
  return lines.join("\n");
}

export async function generateJavaScriptModel({ schema, name, options }) {
  if (
    !["original", "pascal", "camel", "lowerCase"].includes(options?.acronyms) ||
    !["top-level", "all-objects"].includes(options.converters) ||
    !["json", "any"].includes(options.input) ||
    typeof options.validate !== "boolean" ||
    typeof options.ignoreUnknown !== "boolean"
  )
    throw Error("无效的 JavaScript 生成选项");

  const lines = await renderModels(schema, name, "javascript", {
    "acronym-style": options.acronyms,
    converters: options.converters,
    "raw-type": options.input,
    "runtime-typecheck": options.validate,
    "runtime-typecheck-ignore-unknown-properties": options.ignoreUnknown,
  });
  const exportsStart = lines.lastIndexOf("module.exports = {");
  if (options.converters === "all-objects" && exportsStart !== -1) {
    // Quicktype 26 emits nested converter functions but exports only the root ones.
    const signatures = lines.slice(0, exportsStart).flatMap((line) => {
      const signature =
        /^function (to[$_A-Z\p{L}][$\p{ID_Continue}]*|[$\p{ID_Start}][$\p{ID_Continue}]*ToJson)\(/u.exec(
          line,
        );
      return signature ? [signature[1]] : [];
    });
    lines.splice(
      exportsStart + 1,
      lines.indexOf("};", exportsStart) - exportsStart - 1,
      ...signatures.map(
        (symbol) => "    " + JSON.stringify(symbol) + ": " + symbol + ",",
      ),
    );
  }
  // Keep JSON keys as data, including keys with special meaning on Object.prototype.
  return lines
    .join("\n")
    .replace(
      'const Convert = require("./file");',
      "const Convert = require(" + JSON.stringify("./" + name + ".cjs") + ");",
    )
    .replaceAll("const map = {};", "const map = Object.create(null);")
    .replace(
      "result[prop.key] = transform(v, prop.typ, getProps, key, ref);",
      "Object.defineProperty(result, prop.key, { value: transform(v, prop.typ, getProps, key, ref), enumerable: true, configurable: true, writable: true });",
    )
    .replace(
      /result\[key\] = (val\[key\]|transform\(val\[key\], additional, getProps, key, ref\));/,
      "Object.defineProperty(result, key, { value: $1, enumerable: true, configurable: true, writable: true });",
    );
}

const goKeywords = new Set(
  "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var".split(
    " ",
  ),
);
const javaKeywords = new Set(
  "abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null _".split(
    " ",
  ),
);

function normalizeGoImports(lines) {
  const packageIndex = lines.findIndex((line) => line.startsWith("package "));
  if (packageIndex === -1) return lines;
  const imports = new Set(
    lines.filter((line) => /^import "[^"]+"$/.test(line)),
  );
  if (!imports.size) return lines;
  const code = lines
    .slice(packageIndex + 1)
    .filter((line) => !imports.has(line));
  while (code[0] === "") code.shift();
  // Split output can merge generated converter and type fragments into one file.
  return [...lines.slice(0, packageIndex + 1), "", ...imports, "", ...code];
}

function kotlinUnionSerializers(lines) {
  const serializers = [];
  for (let index = 1; index < lines.length; index++) {
    const name = /^sealed class (\w+) \{$/.exec(lines[index])?.[1];
    if (!name || lines[index - 1] !== "@Serializable") continue;
    const end = lines.indexOf("}", index + 1);
    const variants = lines.slice(index + 1, end).flatMap((line) => {
      const variant = /^    class (\w+)\(val value: (.+)\)\s+: \w+\(\)$/.exec(
        line,
      );
      return variant ? [{ name: variant[1], type: variant[2] }] : [];
    });
    if (variants.length !== end - index - 1 || variants.length < 2) continue;
    lines[index - 1] = `@Serializable(with = ${name}.WireSerializer::class)`;
    const candidates = variants.map(({ name: variant, type }) => {
      let condition = "element !is JsonNull";
      if (type === "String")
        condition = "(element as? JsonPrimitive)?.isString == true";
      if (["Long", "Int", "Double", "Boolean"].includes(type))
        condition = "(element as? JsonPrimitive)?.isString == false";
      return `            if (${condition}) {
                runCatching { jsonInput.json.decodeFromJsonElement<${type}>(element) }
                    .getOrNull()?.let { return ${variant}(it) }
            }`;
    });
    const encodeCases = variants.map(
      ({ name: variant, type }) =>
        `                is ${variant} -> jsonOutput.json.encodeToJsonElement<${type}>(value.value)`,
    );
    const serializer = `

    object WireSerializer : KSerializer<${name}> {
        override val descriptor = buildClassSerialDescriptor(${JSON.stringify(name)})

        override fun deserialize(decoder: Decoder): ${name} {
            val jsonInput = decoder as? JsonDecoder ?: throw SerializationException("Expected a JSON decoder")
            val element = jsonInput.decodeJsonElement()
${candidates.join("\n")}
            throw SerializationException("Value does not match ${name}")
        }

        override fun serialize(encoder: Encoder, value: ${name}) {
            val jsonOutput = encoder as? JsonEncoder ?: throw SerializationException("Expected a JSON encoder")
            jsonOutput.encodeJsonElement(when (value) {
${encodeCases.join("\n")}
            })
        }
    }`;
    serializers.push({ end, serializer });
  }
  for (const { end, serializer } of serializers.reverse())
    lines.splice(end, 0, ...serializer.split("\n"));
}

function finishDartSource(lines, options) {
  if (options["null-safety"]) {
    const metaImport = lines.indexOf("import 'package:meta/meta.dart';");
    if (metaImport !== -1) lines.splice(metaImport, 1);
  } else {
    const reverseMap = lines.findIndex((line) =>
      /^\s*late Map<T, String> reverseMap;$/.test(line),
    );
    if (reverseMap !== -1)
      lines[reverseMap] = lines[reverseMap].replace("late ", "");
    lines.unshift("// @dart=2.9", "");
  }
  if (options["use-hive"]) {
    const classIds = lines.flatMap((line) => {
      const id = /^@HiveType\(typeId: (\d+)\)$/.exec(line);
      return id ? [Number(id[1])] : [];
    });
    let nextId = Math.max(0, ...classIds) + 1;
    for (let i = 0; i < lines.length; i++) {
      if (!/^enum \w+ \{$/.test(lines[i])) continue;
      lines.splice(i++, 0, `@HiveType(typeId: ${nextId++})`);
      let field = 0;
      while (++i < lines.length && lines[i] !== "}") {
        const item = /^(\s*)\w+,?$/.exec(lines[i]);
        if (item) lines.splice(i++, 0, `${item[1]}@HiveField(${field++})`);
      }
    }
  }
  if (options["use-json-annotation"] && !options["use-freezed"]) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const factory =
        /^(\s*)factory (\w+)\.fromJson\(Map<String, dynamic> json\) => _\$\2FromJson\(json\);$/.exec(
          lines[i],
        );
      if (!factory) continue;
      const [, indent, type] = factory;
      const helpers = [];
      if (options["from-map"])
        helpers.push(
          `\n${indent}factory ${type}.fromMap(Map<String, dynamic> json) => ${type}.fromJson(json);`,
          `${indent}Map<String, dynamic> toMap() => toJson();`,
        );
      if (options["coders-in-class"])
        helpers.push(
          `\n${indent}factory ${type}.fromRawJson(String str) => ${type}.fromJson(json.decode(str));`,
          `${indent}String toRawJson() => json.encode(toJson());`,
        );
      lines.splice(i + 1, 0, ...helpers);
    }
  }
}

function finishElixirSource(lines, typesOnly) {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i] !== "  @valid_enum_members [") continue;
    const end = lines.indexOf("  ]", i);
    if (end < 0) continue;
    const members = lines
      .slice(i + 1, end)
      .map((line) => line.trim().replace(/,$/, ""));
    if (!members.length || !members.every((member) => member.startsWith(":")))
      continue;
    const type = "  @type t :: " + members.join(" | ");
    if (typesOnly) {
      const moduleEnd = lines.indexOf("end", end);
      if (
        moduleEnd !== -1 &&
        lines.slice(end + 1, moduleEnd).includes("  def from_json(json) do")
      )
        lines.splice(i, moduleEnd - i, type);
    } else {
      lines.splice(end + 1, 0, "", type);
    }
  }
}

function finishElmSource(lines, moduleName, typesOnly) {
  if (typesOnly) {
    const source = lines.join("\n");
    const imports = [];
    if (/\bArray\b/.test(source)) imports.push("import Array exposing (Array)");
    if (/\bDict\b/.test(source)) imports.push("import Dict exposing (Dict)");
    if (/\bJdec\.Value\b/.test(source))
      imports.push("import Json.Decode as Jdec");
    lines.unshift(
      "module " + moduleName + " exposing (..)",
      "",
      ...imports,
      ...(imports.length ? [""] : []),
    );
  } else {
    const legacy = lines.findIndex((line) =>
      line.includes("elm-package install"),
    );
    if (legacy !== -1)
      lines[legacy] = lines[legacy].replace(
        "elm-package install",
        "elm install",
      );
  }
}

function finishHaskellSource(lines, moduleName, typesOnly) {
  if (typesOnly) {
    const start = lines.findIndex((line) => /^(data|type) /.test(line));
    const end = lines.findIndex((line) => line.startsWith("decodeTopLevel ::"));
    const types = lines.slice(start, end === -1 ? undefined : end);
    const body = types.join("\n");
    const imports = [
      [/\bValue\b/, "import Data.Aeson (Value)"],
      [/\bHashMap\b/, "import Data.HashMap.Strict (HashMap)"],
      [/\bText\b/, "import Data.Text (Text)"],
      [/\bVector\b/, "import Data.Vector (Vector)"],
    ].flatMap(([word, declaration]) => (word.test(body) ? [declaration] : []));
    lines.splice(
      0,
      lines.length,
      "{-# LANGUAGE StrictData #-}",
      "",
      "module " + moduleName + " where",
      "",
      ...imports,
      ...(imports.length ? [""] : []),
      ...types,
    );
    return;
  }
  const aliases = new Set(
    lines.flatMap((line) => /^type (\w+)\s*=/.exec(line)?.[1] ?? []),
  );
  let alternatives = false;
  for (let i = lines.length - 1; i >= 0; i--) {
    const alias = /^(\s*[,(]\s*)(\w+) \(\.\.\)$/.exec(lines[i]);
    if (alias && aliases.has(alias[2])) lines[i] = alias[1] + alias[2];
    const instance = /^instance FromJSON (\w+) where$/.exec(lines[i]);
    if (!instance) continue;
    const type = instance[1],
      first = lines[i + 1];
    if (first.startsWith("    parseJSON (Object v)")) {
      lines[i + 1] = first.replace(
        "parseJSON (Object v) = ",
        'parseJSON = withObject "' + type + '" $ \\v -> ',
      );
    } else if (first.startsWith("    parseJSON emptyObject")) {
      lines[i + 1] = first.replace(
        "parseJSON emptyObject = ",
        'parseJSON = withObject "' + type + '" $ \\_ -> ',
      );
    } else if (first.startsWith("    parseJSON = withText")) {
      let end = i + 3;
      while (lines[end]?.startsWith("            parseText ")) end++;
      lines.splice(
        end,
        0,
        '            parseText _ = fail "Invalid ' + type + '"',
      );
    } else if (/^    parseJSON (xs@\(|Null = )/.test(first)) {
      let end = i + 1;
      const parsers = [];
      while (lines[end]?.startsWith("    parseJSON ")) {
        const line = lines[end++];
        const variant =
          /^    parseJSON xs@\(\w+ _\) = \(fmap (\w+) \. parseJSON\) xs$/.exec(
            line,
          );
        const empty = /^    parseJSON Null = return (\w+)$/.exec(line);
        if (variant) parsers.push("(" + variant[1] + " <$> parseJSON value)");
        else if (empty)
          parsers.push(
            "(if value == Null then pure " +
              empty[1] +
              ' else fail "Expected null")',
          );
      }
      if (parsers.length !== end - i - 1) continue;
      alternatives ||= parsers.length > 1;
      lines.splice(
        i + 1,
        parsers.length,
        "    parseJSON value = " + parsers.join("\n        <|> "),
      );
    }
  }
  const imports = lines.indexOf("import Data.Aeson");
  if (alternatives && imports !== -1)
    lines.splice(imports, 0, "import Control.Applicative ((<|>))");
}

function finishFlowSource(lines, options) {
  for (let i = 0; i < lines.length; i++) {
    lines[i] = lines[i]
      .replace(/^(    )readonly /, "$1+")
      .replace(/Object\.prototype\.hasOwnProperty\.call\(/g, "Object.hasOwn(")
      .replace("const map: any = {};", "const map: any = Object.create(null);")
      .replace(
        "result[prop.key] = transform(v, prop.typ, getProps, key, ref);",
        "Object.defineProperty(result, prop.key, { value: transform(v, prop.typ, getProps, key, ref), enumerable: true, configurable: true, writable: true });",
      )
      .replace(
        /result\[key\] = (val\[key\]|transform\(val\[key\], additional, getProps, key, ref\));/,
        "Object.defineProperty(result, key, { value: $1, enumerable: true, configurable: true, writable: true });",
      );
  }
  const exportsStart = lines.lastIndexOf("module.exports = {");
  if (exportsStart !== -1 && options.converters === "all-objects") {
    const converterSection = lines
      .slice(0, exportsStart)
      .filter((line) => line.startsWith("function "));
    const names = converterSection.flatMap(
      (line) =>
        /^function (to[$_A-Z\p{L}][\w$\p{ID_Continue}]*|[$\p{ID_Start}][$\p{ID_Continue}]*ToJson)\(/u.exec(
          line,
        )?.[1] ?? [],
    );
    lines.splice(
      exportsStart + 1,
      lines.indexOf("};", exportsStart) - exportsStart - 1,
      ...names.map((name) => "    " + name + ","),
    );
  }
}

function finishPhpSource(lines) {
  const opening = lines.indexOf("<?php");
  if (opening !== -1) lines.splice(opening + 1, 0, "declare(strict_types=1);");
  let inFactory = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (
      /^    public static function from\(stdClass \$obj\): \w+ \{$/.test(line)
    ) {
      inFactory = true;
      continue;
    }
    if (inFactory) {
      if (/^        \w+::validate\w+\(\$this->\w+, true\);$/.test(line)) {
        lines.splice(i--, 1);
      } else if (/^        return new \w+\($/.test(line)) {
        lines[i] = line.replace("return new", "$value = new");
      } else if (/^        [ ,]\w+::from\w+\(\$obj->\{'/.test(line)) {
        lines[i] = line.replace(/\}\)$/, "} ?? null)");
      } else if (line === "        );") {
        lines.splice(
          i + 1,
          0,
          "        $value->validate();",
          "        return $value;",
        );
        inFactory = false;
      } else if (line === "    }") {
        inFactory = false;
      }
    }
    if (/^        \|\| \w+::validate\w+\(\$this->/.test(line))
      lines[i] = line.replace("||", "&&");
  }
}

function finishObjectiveCSource(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    lines[i] = lines[i].replace(" options:kNilOptions ", " options:0 ");
    if (
      /^\w+\s*\*_Nullable \w+(FromData|ToData)\(.*NSError \*\*error\)$/.test(
        lines[i],
      ) &&
      lines[i + 1] === "{"
    ) {
      lines.splice(
        i + 2,
        0,
        "    NSError *__autoreleasing localError = nil;",
        "    if (error == NULL) error = &localError;",
        "    *error = nil;",
      );
    }
    lines[i] = lines[i]
      .replace("NSError **error", "NSError * _Nullable * _Nullable error")
      .replace(
        "NSError *_Nullable *)error",
        "NSError * _Nullable * _Nullable)error",
      );
  }
}

export function removeCSharpNamespace(lines) {
  const namespace = lines.findIndex((line) => line.startsWith("namespace "));
  const end = lines.lastIndexOf("}");
  if (namespace !== -1 && lines[namespace + 1] === "{" && end > namespace)
    lines.splice(
      namespace,
      end - namespace + 1,
      ...lines
        .slice(namespace + 2, end)
        .map((line) => line.replace(/^    /, "")),
    );
}

export async function generateModelFiles({ schema, name, format, options }) {
  let rendererOptions;
  const extensions = { go: "go", java: "java", kotlin: "kt", rust: "rs" };
  const nativeFormat = Object.hasOwn(nativeModelFormats, format)
    ? nativeModelFormats[format]
    : undefined;
  if (format === "go") {
    const { packageName, tags, mode, split, omitEmpty } = options ?? {};
    if (
      typeof packageName !== "string" ||
      !/^[A-Za-z_]\w*$/.test(packageName) ||
      packageName === "_" ||
      goKeywords.has(packageName)
    )
      throw Error("请输入有效的 Go 包名");
    if (
      typeof tags !== "string" ||
      !/^\s*[A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*\s*$/.test(tags)
    )
      throw Error("请输入逗号分隔的字段标签");
    if (
      !["full", "types", "package"].includes(mode) ||
      typeof split !== "boolean" ||
      typeof omitEmpty !== "boolean"
    )
      throw Error("无效的模型代码选项");
    rendererOptions = {
      package: packageName,
      "field-tags": [...new Set(tags.split(",").map((tag) => tag.trim()))].join(
        ",",
      ),
      "just-types": mode === "types",
      "just-types-and-package": mode === "package",
      "multi-file-output": split,
      "omit-empty": omitEmpty,
    };
  } else if (format === "java") {
    const {
      packageName,
      array,
      dates,
      acronyms,
      typesOnly,
      lombok,
      annotations,
    } = options ?? {};
    if (
      typeof packageName !== "string" ||
      packageName
        .split(".")
        .some(
          (part) => !/^[A-Za-z_$][$\w]*$/.test(part) || javaKeywords.has(part),
        )
    )
      throw Error("请输入有效的 Java 包名");
    if (
      !["array", "list"].includes(array) ||
      !["java8", "legacy"].includes(dates) ||
      !["pascal", "camel", "original", "lowerCase"].includes(acronyms) ||
      [typesOnly, lombok, annotations].some(
        (value) => typeof value !== "boolean",
      )
    )
      throw Error("无效的模型代码选项");
    rendererOptions = {
      package: packageName,
      "array-type": array,
      "datetime-provider": dates,
      "acronym-style": acronyms,
      "just-types": typesOnly,
      lombok,
      "lombok-copy-annotations": annotations,
    };
  } else if (format === "kotlin") {
    const { packageName, framework, acronyms } = options ?? {};
    const keywords = new Set(
      "as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while _".split(
        " ",
      ),
    );
    if (
      typeof packageName !== "string" ||
      packageName
        .split(".")
        .some((part) => !/^[A-Za-z_]\w*$/.test(part) || keywords.has(part))
    )
      throw Error("请输入有效的 Kotlin 包名");
    if (
      !["types", "jackson", "klaxon", "kotlinx"].includes(framework) ||
      !["pascal", "camel", "original", "lowerCase"].includes(acronyms)
    )
      throw Error("无效的模型代码选项");
    rendererOptions = {
      package: packageName,
      "just-types": framework === "types",
      framework: framework === "types" ? "jackson" : framework,
      "acronym-style": acronyms,
    };
  } else if (format === "rust") {
    const {
      density,
      visibility,
      edition,
      debug,
      clone,
      equality,
      skipNone,
      comments,
    } = options ?? {};
    if (
      !["normal", "dense"].includes(density) ||
      !["private", "crate", "public"].includes(visibility) ||
      !["2015", "2018"].includes(edition) ||
      [debug, clone, equality, skipNone, comments].some(
        (value) => typeof value !== "boolean",
      )
    )
      throw Error("无效的模型代码选项");
    rendererOptions = {
      density,
      visibility,
      "derive-debug": debug,
      "derive-clone": clone,
      "derive-partial-eq": equality,
      "skip-serializing-none": skipNone,
      "leading-comments": comments,
    };
  } else if (nativeFormat) {
    rendererOptions = {};
    for (const option of nativeFormat.options) {
      const value = options?.[option.key] ?? option.initial;
      const valid = option.choices
        ? option.choices.some(([choice]) => choice === value)
        : typeof option.initial === "boolean"
          ? typeof value === "boolean"
          : typeof value === "string" &&
            value.length <= option.limit &&
            option.pattern.test(value);
      if (!valid) throw Error("无效的模型代码选项：" + option.label);
      rendererOptions[option.key] = value;
    }
    if (format === "cjson") rendererOptions["header-only"] = false;
    if (format === "swift") {
      if (
        rendererOptions["objective-c-support"] &&
        rendererOptions["support-linux"]
      )
        throw Error("Swift 的 Objective-C 互操作与 Linux 支持不能同时启用");
      if (rendererOptions["objective-c-support"])
        rendererOptions["struct-or-class"] = "class";
      rendererOptions["final-classes"] = rendererOptions.sendable === true;
    }
    if (format === "scala3") {
      if (rendererOptions.framework === "types") {
        rendererOptions["just-types"] = true;
        delete rendererOptions.framework;
      }
      const { keywords } = await import(
        "quicktype-core/dist/esm/language/Scala3/constants.js"
      );
      rendererOptions.package = rendererOptions.package
        .split(".")
        .map((segment) =>
          keywords.includes(segment) ? "`" + segment + "`" : segment,
        )
        .join(".");
    }
    if (format === "csharp" && rendererOptions.framework === "SystemTextJson") {
      if (options?.["csharp-version"] && options["csharp-version"] !== "8")
        throw Error("System.Text.Json 输出需要 C# 8");
      rendererOptions["csharp-version"] = "8";
    }
    if (format === "csharp" && rendererOptions.features.startsWith("types")) {
      rendererOptions.features = "complete";
      rendererOptions["just-types"] = true;
    }
    if (format === "dart") {
      const freezed = rendererOptions["use-freezed"];
      const hive = rendererOptions["use-hive"];
      const annotation = rendererOptions["use-json-annotation"];
      if (rendererOptions["just-types"] && (freezed || hive || annotation))
        throw Error("Dart 仅类型模式请关闭框架注解");
      if (
        freezed &&
        (hive ||
          rendererOptions["from-map"] ||
          rendererOptions["coders-in-class"])
      )
        throw Error(
          "Freezed 使用自己的 JSON 转换器，请关闭 Hive、类内转换器和 Map 方法名",
        );
      if (freezed) rendererOptions["use-json-annotation"] = true;
    }
    if (
      format === "flow" &&
      !rendererOptions["just-types"] &&
      rendererOptions["nice-property-names"] &&
      !rendererOptions["runtime-typecheck"]
    )
      throw Error("Flow 属性改名需要运行时转换，请开启运行时校验");
  } else {
    throw Error("无效的模型代码格式");
  }
  const results = await renderModels(
    schema,
    name,
    format,
    rendererOptions,
    (format === "elm" || format === "haskell"
      ? rendererOptions.module.split(".").at(-1)
      : format === "objc"
        ? name.startsWith(rendererOptions["class-prefix"])
          ? name
          : rendererOptions["class-prefix"] + name
        : format === "swift"
          ? rendererOptions["type-prefix"] + name
          : name) +
      "." +
      (nativeFormat?.extension ?? extensions[format]),
  );
  const names = new Set();
  const files = [];
  const swift =
    format === "swift" ? await import("./model-code-swift.mjs") : undefined;
  for (const [filename, { lines }] of results) {
    if (
      !/^[\p{L}\p{N}_$]+\.(go|java|kt|rs|c|h|hpp|cs|cr|dart|ex|elm|hs|js|m|php|pmod|rb|scala|smithy|swift)$/u.test(
        filename,
      ) ||
      names.has(filename.toLowerCase())
    )
      throw Error("生成的文件名无效或重复");
    names.add(filename.toLowerCase());
    const source =
      format === "java"
        ? lines.map((line) =>
            line.replace(
              /^(\/\/\s+(?:org\.projectlombok|com\.fasterxml\.jackson\.[\w.]+)\s+:\s+\S+)\s+:\s+\d+(?:\.\d+)+$/,
              "$1",
            ),
          )
        : format === "go"
          ? normalizeGoImports(lines)
          : lines;
    if (format === "rust" && options.edition === "2015") {
      const imports = source.findIndex((line) =>
        line.startsWith("use serde::"),
      );
      if (imports !== -1) source.splice(imports, 0, "extern crate serde;", "");
    }
    if (format === "rust" && options.skipNone) {
      for (let index = source.length - 1; index >= 0; index--) {
        const field = /^(\s+)(?:pub(?:\(crate\))? )?\w+: Option</.exec(
          source[index],
        );
        if (!field) continue;
        let previous = index - 1;
        while (previous >= 0 && source[previous].trimStart().startsWith("#["))
          previous--;
        if (
          source
            .slice(previous + 1, index)
            .some((line) => line.includes("skip_serializing_if"))
        )
          continue;
        source.splice(
          index,
          0,
          field[1] + '#[serde(skip_serializing_if = "Option::is_none")]',
        );
      }
    }
    if (format === "kotlin" && options.framework === "kotlinx") {
      kotlinUnionSerializers(source);
      for (let index = 0; index < source.length; index++) {
        // Kotlin serialization's current API uses decodeFromString and encodeToString.
        if (source[index].startsWith("// val ")) {
          source[index] = source[index].replace(
            " = json.parse(",
            " = json.decodeFromString(",
          );
        }
      }
    }
    if (format === "csharp" && options?.features === "types")
      removeCSharpNamespace(source);
    if (format === "csharp" && rendererOptions.framework === "SystemTextJson") {
      const settings = source.findIndex((line) =>
        line
          .trimStart()
          .startsWith(
            "public static readonly JsonSerializerOptions Settings = new(",
          ),
      );
      if (settings !== -1)
        source[settings] = source[settings].replace(
          "Settings = new(",
          "Settings = new JsonSerializerOptions(",
        );
    }
    if (format === "cpp" && rendererOptions["just-types"]) {
      const usingJson = /^\s*using nlohmann::json;$/;
      const needsJson = source.some(
        (line) =>
          !/^\s*\/\//.test(line) &&
          !usingJson.test(line) &&
          /\bjson\b/.test(line),
      );
      const headers = [
        "cstdint",
        "map",
        "memory",
        "string",
        "utility",
        "vector",
      ].map((header) => "#include <" + header + ">");
      if (needsJson)
        headers.push(
          rendererOptions["include-location"] === "global-include"
            ? "#include <nlohmann/json.hpp>"
            : '#include "json.hpp"',
        );
      const pragma = source.indexOf("#pragma once");
      if (pragma !== -1) source.splice(pragma + 1, 0, "", ...headers);
      if (!needsJson) {
        for (let index = source.length - 1; index >= 0; index--) {
          if (usingJson.test(source[index])) source.splice(index, 1);
        }
      }
    } else if (format === "cpp") {
      const usage = source.findIndex((line) =>
        /^\/\/\s+\S+ data = nlohmann::json::parse\(jsonString\);$/.test(line),
      );
      if (usage !== -1 && rendererOptions["source-style"] === "multi-source") {
        source.splice(
          usage - 2,
          3,
          '//  Include "Generators.hpp" and call nlohmann::json::parse(jsonString).get<T>(),',
          "//  where T is the fully qualified generated model type.",
        );
      } else if (usage !== -1) {
        source[usage] = source[usage].replace(
          /^(\/\/\s+)/,
          "$1" + rendererOptions.namespace + "::",
        );
      }
    }
    let sourceName = filename;
    if (format === "dart") {
      finishDartSource(source, rendererOptions);
      const part = source.find((line) =>
        /^part '[a-z\d_]+\.(?:g|freezed)\.dart';$/.test(line),
      );
      const basename =
        part?.split("'")[1].split(".")[0] ??
        name
          .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
          .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
          .toLowerCase();
      sourceName = basename + ".dart";
    }
    if (format === "elixir")
      finishElixirSource(source, rendererOptions["just-types"]);
    if (format === "elm")
      finishElmSource(
        source,
        rendererOptions.module,
        rendererOptions["just-types"],
      );
    if (format === "haskell")
      finishHaskellSource(
        source,
        rendererOptions.module,
        rendererOptions["just-types"],
      );
    if (format === "flow") finishFlowSource(source, rendererOptions);
    if (format === "php") finishPhpSource(source);
    if (format === "ruby") finishRubySource(source, rendererOptions.namespace);
    if (format === "objc") finishObjectiveCSource(source);
    const output = swift
      ? swift.finishSwiftSource(source, rendererOptions)
      : source;
    files.push({ name: sourceName, text: output.join("\n") });
  }
  if (!files.length) throw Error("模型未生成源文件");
  if (
    swift &&
    files.some((file) => file.text.includes("@OptionallyDecodable "))
  ) {
    files.at(-1).text += "\n" + swift.swiftOptionalEnums;
  }
  if (format === "objc") {
    const header = files.findIndex((file) => file.name.endsWith(".h"));
    if (header > 0) files.unshift(...files.splice(header, 1));
    return files;
  }
  const entry = files.findIndex(
    (file) =>
      file.name ===
      (format === "cpp" && !rendererOptions["just-types"] && files.length > 1
        ? "Generators.hpp"
        : (format === "swift" ? rendererOptions["type-prefix"] + name : name) +
          "." +
          (nativeFormat?.extension ?? extensions[format])),
  );
  if (nativeFormat && entry > 0) files.unshift(...files.splice(entry, 1));
  return files;
}
