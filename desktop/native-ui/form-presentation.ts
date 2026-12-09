import { colorScheme } from "nsh";
import { colors } from "./controls";

export const formSchemaTypes = [
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
  "null",
  "any",
  "allOf",
  "anyOf",
  "oneOf",
];

const typeColors: Record<string, [light: string, dark: string]> = {
  file: ["#9b631d", "#e9b16b"],
  string: ["#a25021", "#ffab75"],
  number: ["#b04546", "#ff9895"],
  integer: ["#087969", "#6ed6bd"],
  boolean: ["#8b690c", "#e5c360"],
  object: ["#2464a6", "#87bcfa"],
  array: ["#8951a4", "#d5a5ea"],
  null: ["#906243", "#e0af88"],
  any: ["#6d687b", "#c8c0d8"],
  allOf: ["#334d9d", "#a8b8ff"],
  anyOf: ["#117281", "#76ccd9"],
  oneOf: ["#a04678", "#ee9dce"],
};

export const formTypeColor = (type: string) =>
  typeColors[type]?.[colorScheme() === "dark" ? 1 : 0] ?? colors().secondary;

export const formFormats: Record<string, readonly string[]> = {
  string: [
    "date",
    "date-time",
    "time",
    "duration",
    "idn-email",
    "email",
    "hostname",
    "idn-hostname",
    "ipv4",
    "ipv6",
    "uri",
    "uri-reference",
    "iri",
    "iri-reference",
    "uuid",
    "json-pointer",
    "regex",
    "password",
    "binary",
    "byte",
    "char",
  ],
  integer: ["int32", "int64"],
  number: ["float", "double"],
};
