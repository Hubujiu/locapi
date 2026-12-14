import { getOptionValues } from "quicktype-core/dist/esm/RendererOptions/index.js";
import {
  SwiftTargetLanguage,
  swiftOptions,
} from "quicktype-core/dist/esm/language/Swift/language.js";
import { SwiftRenderer } from "quicktype-core/dist/esm/language/Swift/SwiftRenderer.js";

class SwiftModelRenderer extends SwiftRenderer {
  constructor(language, context, options, controls) {
    super(language, context, options);
    this.controls = controls;
  }

  getEnumPropertyGroups(type) {
    const groups = super.getEnumPropertyGroups(type);
    if (this.controls["coding-keys"] && !this._options.codingKeysProtocol)
      return groups;
    const normalized = groups.map((group) =>
      group.map((entry) => {
        const label = this.sourcelikeToString(entry.name);
        return entry.label === label && !this.controls["coding-keys"]
          ? { name: entry.name }
          : entry;
      }),
    );
    if (
      this._options.codingKeysProtocol &&
      normalized.length &&
      normalized.every((group) =>
        group.every((entry) => entry.label === undefined),
      )
    ) {
      const [first, ...others] = normalized[0];
      normalized.splice(
        0,
        1,
        [{ name: first.name, label: this.sourcelikeToString(first.name) }],
        ...(others.length ? [others] : []),
      );
    }
    return normalized;
  }

  forbiddenNamesForGlobalNamespace() {
    return [...super.forbiddenNamesForGlobalNamespace(), "OptionallyDecodable"];
  }

  getProtocolsArray(kind) {
    const protocols = super.getProtocolsArray(kind);
    return protocols.filter((protocol) => {
      if (
        kind === "class" &&
        this._options.objcSupport &&
        (protocol === "Hashable" || protocol === "Equatable")
      )
        return false;
      return (
        protocol !== "Sendable" ||
        (!this.controls["swift5-compatibility"] &&
          !(kind === "class" && this._options.optionalEnums))
      );
    });
  }

  propertyLinesDefinition(name, property) {
    if (this._options.optionalEnums && property.type.kind === "enum") {
      return [
        "@OptionallyDecodable ",
        this.accessLevel,
        "var ",
        name,
        ": ",
        this.swiftPropertyType(property),
      ];
    }
    return super.propertyLinesDefinition(name, property);
  }

  renderClassDefinition(type, name) {
    this.classBeingRendered = { type, name };
    super.renderClassDefinition(type, name);
  }

  endFile() {
    const current = this.classBeingRendered;
    this.classBeingRendered = undefined;
    if (current) {
      const { type, name } = current;
      const isClass = this._options.useClasses || this.isCycleBreakerType(type);
      const { hashable, equatable } = this._options.protocol;
      if (isClass && !this._options.objcSupport && (hashable || equatable)) {
        const properties = this.initializableProperties(type);
        this.ensureBlankLine();
        this.emitBlock(["extension ", name], () => {
          this.emitBlockWithAccess(
            ["static func == (lhs: ", name, ", rhs: ", name, ") -> Bool"],
            () => {
              this.emitLine(
                "return ",
                properties.length === 0
                  ? "true"
                  : properties
                      .map(({ name: property }) => [
                        "lhs.",
                        property,
                        " == rhs.",
                        property,
                      ])
                      .flatMap((part, i) => (i ? [" && ", part] : [part])),
              );
            },
          );
          if (hashable) {
            this.ensureBlankLine();
            this.emitBlockWithAccess(
              "func hash(into hasher: inout Hasher)",
              () => {
                for (const { name: property } of properties)
                  this.emitLine("hasher.combine(", property, ")");
              },
            );
          }
        });
      }
    }
    super.endFile();
  }

  emitAlamofireExtension() {
    this.ensureBlankLine();
    this.emitBlockWithAccess("extension DataRequest", () => {
      this.forEachTopLevel("interposing", (_, name) => {
        this.emitLine("@discardableResult");
        this.emitBlock(
          [
            "func response",
            name,
            "(queue: DispatchQueue = .main, completionHandler: @escaping @Sendable ",
            "(Result<",
            name,
            ", Error>) -> Void) -> Self",
          ],
          () => {
            this.emitLine("return responseData(queue: queue) { response in");
            this.indent(() => {
              this.emitLine("completionHandler(Result {");
              this.indent(() =>
                this.emitLine(
                  "try newJSONDecoder().decode(",
                  name,
                  ".self, from: response.result.get())",
                ),
              );
              this.emitLine("})");
            });
            this.emitLine("}");
          },
        );
      });
    });
  }
}

export function swiftModelLanguage() {
  return new (class extends SwiftTargetLanguage {
    makeRenderer(context, controls) {
      const options = getOptionValues(swiftOptions, {
        ...controls,
        "coding-keys": true,
      });
      if (options.justTypes) options.optionalEnums = false;
      return new SwiftModelRenderer(this, context, options, controls);
    }
  })();
}

export function finishSwiftSource(lines, controls) {
  const output = lines
    .map((line) =>
      line
        .replace("Alamofire.request(url).response", "AF.request(url).response")
        .replace(
          /^(\/\/\s+if let .* = )response\.result\.value/,
          "$1try? result.get()",
        )
        .replace(
          /^(\/\/\s+AF\.request\(url\)\.response\w+ \{ )response in$/,
          "$1result in",
        ),
    )
    .filter((line) => !line.startsWith("import OptionallyDecodable"));

  if (controls["swift5-compatibility"] && controls.sendable) {
    for (const line of output.slice()) {
      const match =
        /^(?:public )?(?:final )?(struct|class|enum) ([\w]+).*\{$/.exec(line);
      if (
        !match ||
        controls["objective-c-support"] ||
        (match[1] === "class" &&
          (controls["mutable-properties"] || controls["optional-enums"]))
      )
        continue;
      output.push(
        "#if compiler(>=5.5)",
        "extension " + match[2] + ": Sendable {}",
        "#endif",
        "",
      );
    }
  }
  return output;
}

export const swiftOptionalEnums = `
@propertyWrapper
public struct OptionallyDecodable<Value: Codable>: Codable {
    public var wrappedValue: Value?

    public init(wrappedValue: Value?) {
        self.wrappedValue = wrappedValue
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        wrappedValue = try? container.decode(Value.self)
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(wrappedValue)
    }
}

extension OptionallyDecodable: Equatable where Value: Equatable {}
extension OptionallyDecodable: Hashable where Value: Hashable {}

extension KeyedDecodingContainer {
    func decode<Value>(_ type: OptionallyDecodable<Value>.Type, forKey key: Key) throws -> OptionallyDecodable<Value> {
        try decodeIfPresent(type, forKey: key) ?? .init(wrappedValue: nil)
    }
}

#if compiler(>=5.5)
extension OptionallyDecodable: Sendable where Value: Sendable {}
#endif
`;
