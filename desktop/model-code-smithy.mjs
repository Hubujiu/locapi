import { getOptionValues } from "quicktype-core/dist/esm/RendererOptions/index.js";
import {
  SmithyTargetLanguage,
  smithyOptions,
} from "quicktype-core/dist/esm/language/Smithy4s/language.js";
import { Smithy4sRenderer } from "quicktype-core/dist/esm/language/Smithy4s/Smithy4sRenderer.js";
import { nullableFromUnion } from "quicktype-core/dist/esm/Type/TypeUtils.js";

class SmithyModelRenderer extends Smithy4sRenderer {
  collections = new Map();

  arrayType(type) {
    return this.collectionName(type);
  }

  mapType(type) {
    return this.collectionName(type);
  }

  collectionName(type) {
    if (!this.collections.has(type)) {
      this.collections.set(type, "_Collection" + (this.collections.size + 1));
    }
    return this.collections.get(type);
  }

  emitCollection(type, name) {
    const isList = type.kind === "array";
    const member = isList ? type.items : type.values;
    if (
      member.kind === "null" ||
      (member.kind === "union" && nullableFromUnion(member))
    ) {
      this.emitLine("@sparse");
    }
    this.emitLine(isList ? "list " : "map ", name, " {");
    this.indent(() => {
      if (!isList) this.emitLine("key: String");
      this.emitLine(isList ? "member: " : "value: ", this.scalaType(member));
    });
    this.emitLine("}");
  }

  emitClassDefinition(type, className) {
    this.emitDescription(this.descriptionForType(type));
    this.emitLine("structure ", className, " {");
    const names = new Set();
    const reserved = new Set(
      [...type.getProperties().keys()].map((key) => key.toLowerCase()),
    );
    this.indent(() =>
      this.forEachClassProperty(type, "none", (name, key, property) => {
        const description = this.descriptionForClassProperty(type, key);
        if (description) this.emitDescription(description);
        let member =
          /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && !names.has(key.toLowerCase())
            ? key
            : this.sourcelikeToString(name);
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(member)) member = "field";
        while (
          names.has(member.toLowerCase()) ||
          (member !== key && reserved.has(member.toLowerCase()))
        )
          member += "_";
        names.add(member.toLowerCase());
        if (member !== key)
          this.emitLine("@jsonName(", JSON.stringify(key), ")");
        if (
          !property.isOptional &&
          property.type.kind !== "null" &&
          !(property.type.kind === "union" && nullableFromUnion(property.type))
        ) {
          this.emitLine("@required");
        }
        this.emitLine(member, ": ", this.scalaType(property.type));
      }),
    );
    this.emitLine("}");
  }

  emitEnumDefinition(type, enumName) {
    this.emitDescription(this.descriptionForType(type));
    this.emitLine("enum ", enumName, " {");
    const names = new Set();
    this.indent(() =>
      this.forEachEnumCase(type, "none", (_name, value) => {
        let member = value
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "");
        if (!/^[A-Z]/.test(member))
          member = "VALUE" + (member ? "_" + member : "");
        while (names.has(member)) member += "_";
        names.add(member);
        this.emitLine(member, " = ", JSON.stringify(value));
      }),
    );
    this.emitLine("}");
  }

  emitUnionDefinition(type, name) {
    this.emitDescription(this.descriptionForType(type));
    this.emitLine("@alloy#untagged");
    this.emitLine("union ", name, " {");
    this.indent(() => {
      let index = 0;
      const members = [...type.members].sort(
        (left, right) => (left.kind === "null") - (right.kind === "null"),
      );
      for (const member of members) {
        this.emitLine(
          "alternative",
          String(++index),
          ": ",
          this.scalaType(member),
        );
      }
    });
    this.emitLine("}");
  }

  emitSourceStructure() {
    this.emitLine('$version: "2"');
    this.emitLine("namespace ", this._scalaOptions.packageName);
    let hasUntaggedUnion = false;
    this.forEachUnion("none", () => {
      hasUntaggedUnion = true;
    });
    if (hasUntaggedUnion) {
      this.ensureBlankLine();
      this.emitLine(
        "// Untagged unions use the com.disneystreaming.alloy:alloy-core model dependency.",
      );
    }
    this.forEachTopLevel("leading-and-interposing", (type, name) => {
      if (type.kind === "array" || type.kind === "map") {
        this.collections.set(type, name);
      } else if (this.namedTypeToNameForTopLevel(type) === undefined) {
        const primitive = {
          any: "document",
          null: "document",
          bool: "boolean",
          integer: "long",
          double: "double",
          string: "string",
        };
        this.emitLine(primitive[type.kind] ?? "document", " ", name);
      }
    });
    this.forEachNamedType(
      "leading-and-interposing",
      (type, name) => this.emitClassDefinition(type, name),
      (type, name) => this.emitEnumDefinition(type, name),
      (type, name) => this.emitUnionDefinition(type, name),
    );
    for (const [type, name] of this.collections) {
      this.ensureBlankLine();
      this.emitCollection(type, name);
    }
  }
}

export function smithyModelLanguage() {
  return new (class extends SmithyTargetLanguage {
    makeRenderer(context, options) {
      return new SmithyModelRenderer(
        this,
        context,
        getOptionValues(smithyOptions, options),
      );
    }
  })();
}
