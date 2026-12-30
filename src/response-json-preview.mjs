import { setImmediate as yieldTurn } from "node:timers/promises";
import {
  responsePage,
  formatJSONSlice,
  parseLimit,
  renderLimit,
  responseSubpages,
} from "./shared/response-json.js";

// A strict recognizer, not a deserializer. It retains the nesting stack and a
// partial lexical token across pages. No values, key maps or numeric conversions.
export function incrementalJSON() {
  const stack = [];
  let expect = "value",
    last = "",
    quoted = false,
    escape = false,
    hex = 0,
    literal = "",
    number = "",
    extra = 0,
    failed = false;
  const stringControl = /["\\\u0000-\u001f]/g;
  const numberComplete = () =>
    number === "zero" ||
    number === "integer" ||
    number === "fraction" ||
    number === "expDigits";
  function consume(text) {
    let i = 0;
    while (i < text.length) {
      if (quoted) {
        if (hex) {
          if (!/[0-9a-fA-F]/.test(text[i++])) return false;
          hex--;
          continue;
        }
        if (escape) {
          escape = false;
          const c = text[i++];
          if (c === "u") hex = 4;
          else if (!'"\\/bfnrt'.includes(c)) return false;
          continue;
        }
        stringControl.lastIndex = i;
        if (!stringControl.test(text)) return true;
        i = stringControl.lastIndex;
        if (text[i - 1] === '"') quoted = false;
        else if (text[i - 1] === "\\") escape = true;
        else return false;
        continue;
      }
      if (literal) {
        if (text[i++] !== literal[0]) return false;
        literal = literal.slice(1);
        continue;
      }
      if (number) {
        const c = text[i];
        if (c >= "0" && c <= "9") {
          if (number === "zero") return false;
          if (number === "minus") number = c === "0" ? "zero" : "integer";
          else if (number === "point") number = "fraction";
          else if (number === "exp" || number === "sign") number = "expDigits";
        } else if (c === "." && (number === "zero" || number === "integer"))
          number = "point";
        else if (
          (c === "e" || c === "E") &&
          (number === "zero" || number === "integer" || number === "fraction")
        )
          number = "exp";
        else if ((c === "+" || c === "-") && number === "exp") number = "sign";
        else {
          if (!numberComplete()) return false;
          number = "";
          continue;
        }
        i++;
        continue;
      }
      const c = text[i++];
      if (c === " " || c === "\t" || c === "\r" || c === "\n") continue;
      const parent = stack[stack.length - 1];
      last = c;
      // Conservative upper bound for generated whitespace, including a
      // newline carried over from a comma or opening delimiter on a prior page.
      if (c === ":") extra++;
      else if (c === "," || c === "{" || c === "[" || c === "}" || c === "]")
        extra += 1 + Math.min(stack.length + 1, 16) * 4;
      if (c === "}" || c === "]") {
        if (parent !== (c === "}" ? "{" : "[")) return false;
        if (
          expect !== "after" &&
          expect !== "emptyObject" &&
          expect !== "emptyArray"
        )
          return false;
        stack.pop();
        expect = "after";
      } else if (expect === "after") {
        if (!parent || c !== ",") return false;
        expect = parent === "{" ? "key" : "value";
      } else if (expect === "emptyObject" || expect === "key") {
        if (c !== '"') return false;
        quoted = true;
        expect = "colon";
      } else if (expect === "colon") {
        if (c !== ":") return false;
        expect = "value";
      } else if (c === "[" || c === "{") {
        if (stack.length >= 65536) return false;
        stack.push(c);
        expect = c === "[" ? "emptyArray" : "emptyObject";
      } else {
        expect = "after";
        if (c === '"') quoted = true;
        else if (c === "n") literal = "ull";
        else if (c === "t") literal = "rue";
        else if (c === "f") literal = "alse";
        else if (c === "-") number = "minus";
        else if (c === "0") number = "zero";
        else if (c >= "1" && c <= "9") number = "integer";
        else return false;
      }
    }
    return true;
  }
  return {
    push(text) {
      failed ||= !consume(text);
      return !failed;
    },
    expansion: () => extra,
    checkpoint: () => ({ depth: stack.length, last, quoted, escape }),
    complete: () =>
      !failed &&
      !stack.length &&
      !quoted &&
      !literal &&
      (!number || numberComplete()) &&
      expect === "after",
  };
}

// Runs in the local Node service, concurrently with saving the record. Yield
// after each 64 KiB page so cancellation and unrelated requests are served.
export async function prepareJSONPreview(raw, signal) {
  if (
    typeof raw !== "string" ||
    raw.length <= parseLimit ||
    raw.length > 8 * 1024 * 1024
  )
    return;
  const parser = incrementalJSON();
  const checkpoints = [];
  const pages = responsePage(raw, 0, true).pages;
  let dense = false;
  // Keep fine checkpoints until we know whether *any* page is too dense.
  // This avoids revalidating the prefix when only the last page expands.
  for (let i = 0; i < pages; i += responseSubpages) {
    await yieldTurn();
    if (signal?.aborted) return;
    const initial = parser.expansion();
    let size = 65;
    for (let j = i; j < Math.min(pages, i + responseSubpages); j++) {
      const { text } = responsePage(raw, j, true);
      checkpoints.push(parser.checkpoint());
      size += text.length;
      if (!parser.push(text)) return false;
    }
    if (size + parser.expansion() - initial > renderLimit) dense = true;
  }
  if (!parser.complete()) return false;
  const states = dense
    ? checkpoints
    : checkpoints.filter((_, i) => i % responseSubpages === 0);
  const text = responsePage(raw, 0, dense).text;
  return { states, dense, first: formatJSONSlice(text, states[0]).text };
}
