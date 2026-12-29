import { cleanup, Clipboard, computed, openUrl, signal, View, windowSize } from "nsh";
import {
  TextView,
  type TextViewBlock,
  type TextViewCodeBlock,
  type TextViewDocument,
  type TextViewInline,
} from "nsh/base";
import { inlineImagePixels } from "../../src/shared/inline-image.js";
import { markdownHighlights, markdownNotices } from "../../src/shared/design-markdown.js";
import { CodePreview } from "./CodeEditor";
import { Button, Label, caption, colors, points } from "./controls";
import { codeFontFamily, uiFontFamily, uiFontSmoothing } from "./typography";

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

// Recognize the toolbar's markers after sanitizing the Markdown, never inside code.
function noticeBlock(block: TextViewBlock): TextViewBlock {
  if (block.type !== "blockquote") return block;
  const [first, ...children] = block.children;
  if (first?.type !== "paragraph") return block;
  const [head, ...content] = first.content;
  if (head?.type !== "text") return block;
  const match = /^\[!(HIGHLIGHT-)?([A-Z]+)\](?:\s+|$)/.exec(head.text);
  if (!match) return block;
  const options = match[1] ? markdownHighlights : markdownNotices;
  const option = options.find(([id]) => id.toUpperCase() === match[2]);
  if (!option) return block;
  const text = head.text.slice(match[0].length);
  if (text) content.unshift({ type: "text", text });
  else if (content[0]?.type === "break") content.shift();
  if (content.length) children.unshift({ ...first, content });
  return {
    type: "custom",
    name: "notice",
    attributes: { title: match[1] ? "" : option[1], color: option[2] },
    children,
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
      style={{
        borderWidth: 1,
        borderColor: colors().line,
        borderRadius: 10,
        overflow: "hidden",
      }}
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
        style={{
          position: "absolute",
          top: 4,
          right: 4,
          opacity: hovered() ? 1 : 0.65,
        }}
      />
    </View>
  );
}

export function DocumentPreview(p: {
  source: string;
  projectLink?: (kind: string, id: string) => void;
  error?: (msg: string) => void;
  compact?: boolean;
  testID?: string;
}) {
  const doc = computed(() => {
    const parsed = parseDocument(p.source);
    return { ...parsed, blocks: parsed.blocks.map(noticeBlock) };
  });
  const wide = () => !p.compact && windowSize().width >= 1240;

  async function link(url: string) {
    if (!allowedLink(url)) return;
    try {
      if (url.startsWith("#")) {
        const match = /^#locapi\/(api|doc)\/([^/]+)$/.exec(url);
        if (match) p.projectLink?.(match[1], decodeURIComponent(match[2]));
        return;
      }
      if (!(await openUrl(url)).opened) throw Error("未能打开链接");
    } catch (e) {
      p.error?.((e as Error).message);
    }
  }

  const textStyles = computed(() => {
    const c = colors(),
      compact = !!p.compact,
      bodySize = points(compact ? 13 : wide() ? 14 : 13),
      bodyLine = points(compact ? 20 : wide() ? 21 : 22);
    return {
      root: {
        alignSelf: "stretch" as const,
        color: c.text,
        fontFamily: uiFontFamily,
        fontSmoothing: uiFontSmoothing,
        fontSize: bodySize,
        lineHeight: bodyLine,
      },
      heading1: {
        color: c.text,
        fontSize: points(compact ? 18 : wide() ? 28 : 27),
        lineHeight: points(compact ? 26 : wide() ? 39 : 46),
        fontWeight: "700" as const,
        borderColor: c.line,
        borderBottomWidth: compact ? 0 : 1,
        paddingBottom: compact ? 0 : 8,
      },
      heading2: {
        color: c.text,
        fontSize: points(compact ? 15 : wide() ? 21 : 19.5),
        lineHeight: points(compact ? 22 : wide() ? 30 : 33),
        fontWeight: "700" as const,
        borderColor: c.line,
        borderBottomWidth: !compact && wide() ? 1 : 0,
        paddingBottom: !compact && wide() ? 6 : 0,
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
      listMarker: { color: c.link },
      paragraph: { margin: 0, fontSize: bodySize, lineHeight: bodyLine },
      link: { color: c.link },
      code: {
        backgroundColor: "transparent",
        fontFamily: codeFontFamily,
        color: c.text,
      },
      codeBlock: {
        backgroundColor: c.panel,
        borderColor: c.line,
        borderWidth: 1,
        borderRadius: 10,
        fontFamily: codeFontFamily,
      },
      blockquote: {
        borderColor: c.blue,
        borderLeftWidth: 3,
        paddingLeft: 13,
        color: c.secondary,
      },
      tableGrid: { borderColor: c.line },
      tableHead: { backgroundColor: c.track },
      tableCell: { borderColor: c.line, color: c.text },
      tableHeaderCell: { borderColor: c.line, color: c.text, fontWeight: "600" as const },
      rule: { borderColor: c.line },
    };
  });

  return (
    <View
      testID={p.testID ?? (p.compact ? undefined : "document-preview")}
      style={{ minWidth: 0 }}
    >
      <TextView
        document={doc()}
        selectable
        renderCustom={(node) =>
          node.name === "notice" && node.attributes ? (
            <View style={{
              alignSelf: "stretch",
              borderLeftWidth: 3, borderColor: node.attributes.color,
              backgroundColor: node.attributes.color + "16",
              padding: p.compact ? 7 : 11, borderRadius: 5, gap: 4,
            }}>
              <If when={!!node.attributes.title}>
                {() => <Label bold>{caption(node.attributes!.title)}</Label>}
              </If>
              <TextView
                document={{ blocks: node.children || [] }}
                selectable
                renderCodeBlock={(value) => <DocumentCodeBlock block={value} />}
                links="report"
                onLinkPress={(e) => void link(e.url)}
                styles={textStyles()}
              />
            </View>
          ) : null
        }
        renderCodeBlock={(value) => <DocumentCodeBlock block={value} />}
        links="report"
        onLinkPress={(e) => void link(e.url)}
        styles={textStyles()}
      />
    </View>
  );
}
