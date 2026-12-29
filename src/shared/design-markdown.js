export const markdownTools = [
  ["heading", "H", "标题"],
  ["bold", "B", "加粗"],
  ["italic", "I", "斜体"],
  ["quote", "❝", "引用"],
  ["link", "↗", "链接"],
  ["code", "‹/›", "行内代码"],
  ["block", "{ }", "代码块"],
  ["bullet", "☷", "无序列表"],
  ["number", "≡", "有序列表"],
  ["strike", "S", "删除线"],
  ["task", "☑", "任务列表"],
  ["table", "▦", "表格"],
];

const inline = {
  bold: ["**", "文字", "**"],
  italic: ["*", "文字", "*"],
  link: ["[", "链接文字", "](https://example.com)"],
  strike: ["~~", "文字", "~~"],
};

const prefix = {
  heading: () => "## ",
  quote: () => "> ",
  bullet: () => "- ",
  number: (i) => i + 1 + ". ",
  task: () => "- [ ] ",
};

const diagramExamples = {
  flow: "flowchart LR\n  A[请求] --> B[响应]",
  sequence:
    "sequenceDiagram\n  Client->>Server: GET /orders\n  Server-->>Client: 200 OK",
  class: "classDiagram\n  Order --> Item",
  state: "stateDiagram-v2\n  [*] --> Pending\n  Pending --> Completed",
  entity: "erDiagram\n  ORDER ||--|{ ITEM : contains",
  journey: "journey\n  title 接口调试\n  section 调试\n    发送请求: 5: 开发者",
  gantt:
    "gantt\n  title 迭代计划\n  dateFormat YYYY-MM-DD\n  接口设计 :a, 2026-01-01, 1d\n  联调 :after a, 1d",
  pie: 'pie title 请求结果\n  "成功" : 95\n  "失败" : 5',
};

export const markdownHighlights = [
  ["purple", "紫色", "#8957d8"],
  ["yellow", "黄色", "#c49b17"],
  ["orange", "橙色", "#da792a"],
  ["red", "红色", "#cf4550"],
  ["blue", "蓝色", "#3872d6"],
  ["green", "绿色", "#259368"],
  ["gray", "灰色", "#788496"],
];

export const markdownNotices = [
  ["note", "笔记", "#8957d8"],
  ["tip", "提示", "#259368"],
  ["info", "信息", "#3872d6"],
  ["caution", "注意", "#da792a"],
  ["danger", "危险", "#cf4550"],
];

function fenceLength(value) {
  let longest = 0;
  for (const [run] of value.matchAll(/`+/g))
    longest = Math.max(longest, run.length);
  return longest + 1;
}

export function markdownEdit(action, text, start, end) {
  if (
    typeof text !== "string" ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start ||
    end > text.length
  )
    return null;
  const selected = text.slice(start, end);
  const variant = /^(notice|highlight):([a-z]+)$/.exec(action);
  if (variant) {
    const colored = variant[1] === "highlight";
    const options = colored ? markdownHighlights : markdownNotices;
    const option = options.find(([id]) => id === variant[2]);
    if (!option) return null;
    const marker = (colored ? "HIGHLIGHT-" : "") + option[0].toUpperCase();
    // Recoloring the selected body should replace its marker, leaving the quote intact.
    const previous = /(?:^|\n)(> \[!(?:HIGHLIGHT-)?[A-Z]+\] *\r?\n> )$/.exec(
      text.slice(Math.max(0, start - 50), start),
    );
    if (previous && selected && (end === text.length || text[end] === "\n")) {
      const from = start - previous[1].length;
      const head = "> [!" + marker + "]  \n> ";
      return {
        start: from,
        end,
        replacement: head + selected,
        anchor: from + head.length,
        length: selected.length,
      };
    }
    const prefix = start && text[start - 1] !== "\n" ? "\n\n" : "";
    const suffix = end < text.length && text[end] !== "\n" ? "\n\n" : "";
    const head = prefix + "> [!" + marker + "]  \n> ";
    const body = (selected || (colored ? "高亮内容" : option[1])).replaceAll(
      "\n",
      "\n> ",
    );
    return {
      start,
      end,
      replacement: head + body + suffix,
      anchor: start + head.length,
      length: body.length,
    };
  }
  if (/^heading[1-6]$/.test(action)) {
    const line = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
    const next = text.indexOf("\n", Math.max(start, end - 1));
    const stop = next < 0 ? text.length : next;
    const marker = "#".repeat(Number(action.slice(-1))) + " ";
    const replacement = text
      .slice(line, stop)
      .split("\n")
      .map((part) => marker + (part.replace(/^ {0,3}#{1,6}\s+/, "") || "标题"))
      .join("\n");
    return {
      start: line,
      end: stop,
      replacement,
      anchor: line + marker.length,
      length: replacement.length - marker.length,
    };
  }
  if (
    Object.hasOwn(diagramExamples, action) ||
    ["notice", "highlight", "details", "divider"].includes(action)
  ) {
    const before = start && text[start - 1] !== "\n" ? "\n\n" : "";
    const after = end < text.length && text[end] !== "\n" ? "\n\n" : "";
    const fence = "\x60".repeat(Math.max(3, fenceLength(selected)));
    const block =
      action === "notice"
        ? "> [!NOTE]\n> " + (selected || "告示").replaceAll("\n", "\n> ")
        : action === "highlight"
          ? "> **" + (selected || "高亮内容") + "**"
          : action === "details"
            ? "<details>\n<summary>详情</summary>\n\n" +
              (selected || "这是详情内容") +
              "\n\n</details>"
            : action === "divider"
              ? (selected ? selected + "\n\n" : "") + "---"
              : fence +
                "mermaid\n" +
                (selected || diagramExamples[action]) +
                "\n" +
                fence;
    return {
      start,
      end,
      replacement: before + block + after,
      anchor: start + before.length + block.length,
      length: 0,
    };
  }
  if (Object.hasOwn(inline, action) || action === "code") {
    const marker = action === "code" ? "`".repeat(fenceLength(selected)) : "";
    const padding =
      selected.startsWith("`") || selected.endsWith("`") ? " " : "";
    const [before, fallback, after] =
      action === "code"
        ? [marker + padding, "代码", padding + marker]
        : inline[action];
    const value = selected || fallback;
    return {
      start,
      end,
      replacement: before + value + after,
      anchor: start + before.length,
      length: value.length,
    };
  }
  if (Object.hasOwn(prefix, action)) {
    const lineStart = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
    const effectiveEnd = end > start && text[end - 1] === "\n" ? end - 1 : end;
    const lineEnd = text.indexOf("\n", effectiveEnd);
    const stop = lineEnd === -1 ? text.length : lineEnd;
    const lines = text.slice(lineStart, stop).split("\n");
    const replacement = lines
      .map((line, i) => prefix[action](i) + (line || "文字"))
      .join("\n");
    return {
      start: lineStart,
      end: stop,
      replacement,
      anchor: lineStart + prefix[action](0).length,
      length: replacement.length - prefix[action](0).length,
    };
  }
  if (action === "block" || action === "table") {
    const marker = "`".repeat(Math.max(3, fenceLength(selected)));
    const block =
      action === "block"
        ? selected || "代码"
        : "| 列 A | 列 B |\n| --- | --- |\n| 内容 | 内容 |";
    const lead = start && text[start - 1] !== "\n" ? "\n\n" : "";
    const tail = end < text.length && text[end] !== "\n" ? "\n\n" : "";
    const opener = action === "block" ? marker + "\n" : "";
    const closer = action === "block" ? "\n" + marker : "";
    // A table replaces nothing unless the selection was empty.
    if (action === "table" && selected) {
      const pad = selected.endsWith("\n\n")
        ? ""
        : selected.endsWith("\n")
          ? "\n"
          : "\n\n";
      return {
        start: end,
        end,
        replacement: pad + block + tail,
        anchor: end + pad.length,
        length: block.length,
      };
    }
    return {
      start,
      end,
      replacement: lead + opener + block + closer + tail,
      anchor: start + lead.length + opener.length,
      length: block.length,
    };
  }
  return null;
}
