import {
  cleanup,
  effect,
  keymap,
  Picker,
  signal,
} from "nsh";
import type { EditorRef } from "nsh/base";
import { codeSelection } from "./CodeEditor";
import { markdownEdit } from "../../src/shared/design-markdown.js";
import {
  documentImageLimit,
  documentImageMime,
  documentImagePatch,
} from "../../src/shared/document-image-model.js";
import { inlineImageURI } from "../../src/shared/inline-image.js";
import { decodeDocumentImage } from "./document-image-decode.js";

type Range = { start: number; end: number };
type Edit = { before: string; after: string; prior: Range; next: Range };
export function documentTextEditor(
  value: () => string,
  write: (value: string) => void,
  active: () => boolean,
  initial: Range = { start: 0, end: 0 },
  remember?: (range: Range) => void,
) {
  let input: EditorRef | undefined,
    mounted = true,
    selection = initial;
  let ticket = 0,
    pending: Edit | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const focused = signal(false),
    revision = signal(0);
  const past: Edit[] = [],
    future: Edit[] = [];
  const owns = () => mounted && active();
  cleanup(() => {
    mounted = false;
    if (timer) clearTimeout(timer);
  });
  effect(() => {
    if (!owns()) ticket++;
  });
  function select(start: number, end: number) {
    if (selection.start !== start || selection.end !== end) ticket++;
    selection = { start, end };
    remember?.(selection);
  }
  function restore(text: string, range: Range) {
    if (timer) clearTimeout(timer);
    const position = () => {
      if (!owns() || !input || value() !== text) return;
      input.focus();
      codeSelection(input, text, range.start, range.end);
      select(range.start, range.end);
    };
    position();
    timer = setTimeout(position, 0);
  }
  function travel(back: boolean) {
    const from = back ? past : future,
      to = back ? future : past,
      step = from.at(-1);
    if (!owns() || !step || value() !== (back ? step.after : step.before))
      return;
    from.pop();
    to.push(step);
    const text = back ? step.before : step.after;
    ticket++;
    write(text);
    revision.set(revision() + 1);
    restore(text, back ? step.prior : step.next);
  }
  effect(() => {
    revision();
    if (!focused() || !owns()) return;
    const bindings: Record<string, () => void> = {};
    if (past.at(-1)?.after === value()) bindings["mod+z"] = () => travel(true);
    if (future.at(-1)?.before === value()) {
      bindings["mod+shift+z"] = () => travel(false);
      bindings["mod+y"] = () => travel(false);
    }
    if (Object.keys(bindings).length)
      cleanup(
        keymap.bind(bindings, {
          scope: "app",
          when: "always",
          overFocused: true,
        }),
      );
  });
  function change(text: string) {
    if (!owns()) return;
    const step = pending;
    pending = undefined;
    ticket++;
    if (step && value() === step.before) {
      if (past.length && past.at(-1)!.after !== step.before) past.length = 0;
      past.push(step);
      if (past.length > 24) past.shift();
      future.length = 0;
      write(step.after);
      revision.set(revision() + 1);
      restore(step.after, step.next);
    } else if (text !== value()) {
      future.length = 0;
      write(text);
      revision.set(revision() + 1);
    }
  }
  function insert(
    start: number,
    end: number,
    replacement: string,
    next: Range,
  ) {
    if (!owns() || !input) return;
    const before = value();
    pending = {
      before,
      after: before.slice(0, start) + replacement + before.slice(end),
      prior: { ...selection },
      next,
    };
    input.focus();
    codeSelection(input, before, start, end);
    input.insert(replacement);
  }
  function format(action: string) {
    const patch = markdownEdit(action, value(), selection.start, selection.end);
    if (patch)
      insert(patch.start, patch.end, patch.replacement, {
        start: patch.anchor,
        end: patch.anchor + patch.length,
      });
  }
  function reference(kind: string, id: string, name: string) {
    const { start, end } = selection;
    const label = (value().slice(start, end) || name)
      .replace(/[\r\n]+/g, " ").replace(/[\\[\]]/g, "\\$&");
    const link = "[" + label + "](#locapi/" + kind + "/" + encodeURIComponent(id) + ")";
    insert(start, end, link, { start: start + link.length, end: start + link.length });
  }
  async function image(returnFocus?: () => void) {
    if (!owns() || !input) return;
    const seq = ++ticket,
      text = value(),
      range = { ...selection };
    const current = () => owns() && seq === ticket && value() === text;
    try {
      const [item] = await Picker.pickFiles({
        multiple: false,
        maxSize: documentImageLimit,
        filters: [{ name: "PNG / JPEG", extensions: ["png", "jpg", "jpeg"] }],
      });
      if (!current()) return;
      if (!item) {
        returnFocus?.();
        return;
      }
      if (item.status === "tooLarge") throw Error("图片最多128KiB");
      if (!item.file) throw Error("无法读取本地图片");
      const bytes = new Uint8Array(await item.file.arrayBuffer());
      if (!current()) return;
      const mime = documentImageMime(bytes, item.file.type);
      const uri = inlineImageURI(bytes, mime);
      try {
        decodeDocumentImage(bytes, mime);
      } catch {
        throw Error("图片内容无法解码");
      }
      if (!current()) return;
      const replacement = documentImagePatch(text, range.end, uri),
        end = range.end + replacement.length;
      insert(
        range.end,
        range.end,
        replacement,
        range.start !== range.end ? range : { start: end, end },
      );
    } catch (e) {
      if (current()) {
        returnFocus?.();
        throw e;
      }
    }
  }
  function reset(range: Range = { start: 0, end: 0 }) {
    if (timer) clearTimeout(timer);
    ticket++;
    pending = undefined;
    past.length = 0;
    future.length = 0;
    selection = range;
    revision.set(revision() + 1);
  }
  return {
    bind: (node: EditorRef) => {
      input = node;
    },
    select,
    reset,
    focus: () => restore(value(), selection),
    go: (start: number) => restore(value(), { start, end: start }),
    reference,
    focused,
    change,
    format,
    image,
  };
}
