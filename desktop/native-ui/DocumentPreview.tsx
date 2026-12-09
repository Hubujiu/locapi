import { Clipboard, cleanup, computed, openUrl, signal, View, windowSize } from "nsh";
import {
  TextView,
  type TextViewBlock,
  type TextViewCodeBlock,
  type TextViewDocument,
  type TextViewInline,
} from "nsh/base";
import { inlineImagePixels } from "../../src/shared/inline-image.js";
import { Button, caption, colors, points } from "./controls";
import { CodePreview } from "./CodeEditor";
import { resolveCodeFontFamily, resolveUiFontFamily, uiFontSmoothing } from "./typography";

const allowedLink = (url: string) =>
  /^(https?:\/\/|mailto:|#)/i.test(url) && !/[\u0000-\u0020\u007f]/.test(url);
export function parseDocument(source: string): TextViewDocument {
  if (source.length > 256 * 1024)
    return {
      blocks: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "文档超过256KiB预览限制，请导出Markdown查看原文。",
            },
          ],
        },
      ],
    };
  let pixels = 0;
  function inline(items: TextViewInline[]): TextViewInline[] {
    const out: TextViewInline[] = [];
    for (const item of items) {
      if (item.type === "image") {
        const size = inlineImagePixels(item.src);
        if (size && pixels + size <= 16000000) {
          pixels += size;
          out.push(item);
        } else if (item.alt) out.push({ type: "text", text: item.alt });
      } else if (item.type === "link") {
        const content = inline(item.content);
        if (allowedLink(item.url)) out.push({ ...item, content });
        else out.push(...content);
      } else if ("content" in item && item.content)
        out.push({ ...item, content: inline(item.content) });
      else out.push(item);
    }
    return out;
  }
  function blocks(items: TextViewBlock[]): TextViewBlock[] {
    return items.map((b) => {
      switch (b.type) {
        case "paragraph":
        case "heading":
          return { ...b, content: inline(b.content) };
        case "codeBlock":
          return { ...b, content: b.content ? inline(b.content) : undefined };
        case "list":
          return {
            ...b,
            items: b.items.map((i) => ({ ...i, children: blocks(i.children) })),
          };
        case "blockquote":
          return { ...b, children: blocks(b.children) };
        case "details":
          return {
            ...b,
            summary: inline(b.summary),
            children: blocks(b.children),
          };
        case "table": {
          const cells = (row: typeof b.head) =>
            row.map((c) => ({ ...c, content: inline(c.content) }));
          return { ...b, head: cells(b.head), rows: b.rows?.map(cells) };
        }
        default:
          return b;
      }
    });
  }
  const doc = TextView.parse(source, {
    html: false,
    math: false,
    alerts: false,
  });
  return {
    blocks: blocks(doc.blocks),
    footnotes: doc.footnotes?.map((f) => ({
      ...f,
      children: blocks(f.children),
    })),
  };
}
function DocumentCodeBlock(p: { block: TextViewCodeBlock }) {
  const hovered = signal(false);
  const copied = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(timer));
  return (
    <View
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{ borderWidth: 1, borderColor: colors().line, borderRadius: 6, overflow: "hidden" }}
    >
      <CodePreview
        label={p.block.language || "代码预览"}
        value={p.block.code}
        language={p.block.language}
        softWrap={p.block.wrap ?? true}
        styles={{ content: { padding: 12, paddingRight: 36 } }}
      />
      <Button
        title={caption(copied() ? "已复制" : "复制代码")}
        icon={copied() ? "check" : "copy-request"}
        onPress={() => {
          void Clipboard.write({ text: p.block.code });
          copied.set(true);
          clearTimeout(timer);
          timer = setTimeout(() => copied.set(false), 1600);
        }}
        style={{ position: "absolute", top: 4, right: 4, opacity: hovered() ? 1 : 0.65 }}
      />
    </View>
  );
}

export function DocumentPreview(p: {
  source: string;
  error?: (msg: string) => void;
  compact?: boolean;
  testID?: string;
}) {
  const doc = computed(() => parseDocument(p.source));
  const wide = () => !p.compact && windowSize().width >= 1240;
  const nodes = new Map<string, any>();
  async function link(url: string) {
    if (!allowedLink(url)) return;
    if (url.startsWith("#")) {
      let anchor = url.slice(1);
      try {
        anchor = decodeURIComponent(anchor);
      } catch {
        return;
      }
      nodes
        .get(anchor)
        ?.reveal({ vertical: "start", horizontal: "nearest", animated: false });
      return;
    }
    try {
      if (!(await openUrl(url)).opened) throw Error("未能打开链接");
    } catch (e) {
      p.error?.((e as Error).message);
    }
  }
  function level(block: TextViewBlock) {
    return block.type === "heading" ? block.level : 0;
  }
  function gap(block: TextViewBlock, next?: TextViewBlock) {
    const h = level(block),
      upcoming = next ? level(next) : 0;
    if (p.compact) return !next ? 0 : upcoming && upcoming <= 2 ? 12 : 8;
    if (wide()) return upcoming && upcoming <= 2 ? 24 : 16;
    return Math.max(
      h === 1 ? 13.5 : h === 2 ? 9.75 : 13,
      upcoming === 1 ? 27 : upcoming === 2 ? 19.5 : 13,
    );
  }
  const textStyles = () => {
    const c = colors(),
      compact = !!p.compact,
      bodySize = points(compact ? 13 : wide() ? 14 : 13),
      bodyLine = points(compact ? 20 : wide() ? 21 : 22);
    return {
      root: {
        color: c.text,
        fontFamily: resolveUiFontFamily(),
        fontSmoothing: uiFontSmoothing,
        fontSize: bodySize,
        lineHeight: bodyLine,
      },
      heading1: {
        color: c.text,
        fontSize: points(compact ? 18 : wide() ? 28 : 27),
        lineHeight: points(compact ? 26 : wide() ? 39 : 46),
        fontWeight: "700" as const,
      },
      heading2: {
        color: c.text,
        fontSize: points(compact ? 15 : wide() ? 21 : 19.5),
        lineHeight: points(compact ? 22 : wide() ? 30 : 33),
        fontWeight: "700" as const,
      },
      heading3: {
        color: c.text,
        fontSize: points(compact ? 14 : 16),
        lineHeight: points(compact ? 20 : 24),
        fontWeight: "600" as const,
      },
      list: {
        paddingLeft: compact ? 16 : wide() ? 7 : 19,
        gap: compact ? 2 : wide() ? 4 : 0,
      },
      listMarker: { color: c.text },
      paragraph: { margin: 0, fontSize: bodySize, lineHeight: bodyLine },
      link: { color: c.blue },
      code: {
        backgroundColor: "transparent",
        fontFamily: resolveCodeFontFamily(),
        color: c.text,
      },
      blockquote: {
        borderColor: c.edge,
        borderLeftWidth: 3,
        paddingLeft: 13,
        opacity: 0.85,
        color: c.text,
      },
      tableGrid: { borderColor: c.line },
      tableHead: { backgroundColor: c.subtle },
      tableCell: { borderColor: c.line, color: c.text },
      tableHeaderCell: { borderColor: c.line, color: c.text, fontWeight: "600" as const },
      rule: { borderColor: c.line },
    };
  };
  return (
    <View
      testID={p.testID ?? (p.compact ? undefined : "document-preview")}
      style={{ minWidth: 0 }}
    >
      <Each of={doc().blocks}>
        {(block, index) => (
          <View
            ref={(node) => {
              const b = block();
              if (b.type === "heading" && b.anchor) {
                if (node) nodes.set(b.anchor, node);
                else nodes.delete(b.anchor);
              }
            }}
            style={{
              minWidth: 0,
              marginBottom: gap(block(), doc().blocks[index() + 1]),
              borderColor: colors().line,
              borderBottomWidth:
                !p.compact &&
                block().type === "heading" &&
                (level(block()) === 1 || (wide() && level(block()) === 2))
                  ? 1
                  : 0,
              paddingBottom: p.compact
                ? 0
                : level(block()) === 1
                  ? 8
                  : wide() && level(block()) === 2
                    ? 6
                    : 0,
            }}
          >
            <If
              when={block().type === "codeBlock" ? (block() as TextViewCodeBlock) : null}
              else={
                <TextView
                  document={{ blocks: [block()], footnotes: [] }}
                  selectable
                  renderCodeBlock={(value) => <DocumentCodeBlock block={value} />}
                  links="report"
                  onLinkPress={(e) => void link(e.url)}
                  styles={textStyles()}
                />
              }
            >
              {(code) => <DocumentCodeBlock block={code()} />}
            </If>
          </View>
        )}
      </Each>
      <If when={doc().footnotes?.length}>
        {() => (
          <TextView
            document={{ blocks: [], footnotes: doc().footnotes }}
            selectable
            renderCodeBlock={(block) => <DocumentCodeBlock block={block} />}
            links="report"
            onLinkPress={(e) => void link(e.url)}
            styles={textStyles()}
          />
        )}
      </If>
    </View>
  );
}
