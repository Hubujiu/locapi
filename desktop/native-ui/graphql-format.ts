// Indent selection sets without changing string literals, block strings,
// comments, or the spelling of arguments and numeric literals.
export function formatGraphQL(source: string) {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const lines: string[] = [];
  let line = "", depth = 0, bytes = 0;
  function flush() {
    if (line.trim()) {
      const next = "  ".repeat(depth) + line.trim();
      bytes += next.length + eol.length;
      if (bytes > 2 * 1024 * 1024) throw Error("格式化后的 Query 过长");
      lines.push(next);
    }
    line = "";
  }
  for (let i = 0; i < source.length;) {
    const char = source[i];
    if (char === '"') {
      const start = i, quote = source.startsWith('"""', i) ? '"""' : '"';
      i += quote.length;
      while (i < source.length && !source.startsWith(quote, i)) {
        if (quote.length === 1 && /[\r\n]/.test(source[i])) break;
        if (source[i] === "\\" && (quote.length === 1 || source.startsWith(quote, i + 1)))
          i += quote.length + 1;
        else i++;
      }
      if (!source.startsWith(quote, i)) throw Error("请先补全 Query 中的字符串");
      i += quote.length;
      line += source.slice(start, i);
      continue;
    }
    if (char === "#") {
      const start = i;
      while (i < source.length && !/[\r\n]/.test(source[i])) i++;
      line += source.slice(start, i);
      flush();
      continue;
    }
    if (source.startsWith("{{", i)) {
      const end = source.indexOf("}}", i + 2);
      if (end < 0) throw Error("请先补全 Query 中的变量");
      line += source.slice(i, end + 2);
      i = end + 2;
      continue;
    }
    if (char === "{") {
      line = line.trimEnd() + (line.trim() ? " {" : "{");
      flush();
      if (++depth > 128) throw Error("Query 嵌套层级过深");
    } else if (char === "}") {
      flush();
      if (--depth < 0) throw Error("请先检查 Query 中的花括号");
      line = "}";
      if (!/^[\]),]/.test(source[i + 1] || "")) flush();
    } else if (char === "\n" || char === "\r") flush();
    else line += char;
    i++;
  }
  if (depth) throw Error("请先补全 Query 中的花括号");
  flush();
  return lines.join(eol);
}
