export const multipartCodeLimit = 12 * 1024 * 1024;

export function shellMultipartData(base64) {
  return base64.match(/.{1,76}/g).join("\n") + "\nLOCAL_API_MULTIPART";
}

export function shellMultipartInput(base64, command) {
  return (
    "base64 -d <<'LOCAL_API_MULTIPART' | " +
    command +
    "\n" +
    shellMultipartData(base64)
  );
}

export function javaMultipartBytes(base64) {
  // Each JVM string constant must fit in the class file's UTF-8 constant pool.
  const chunks = base64.match(/.{1,48000}/g);
  const value =
    chunks.length === 1
      ? JSON.stringify(chunks[0])
      : 'String.join("", new String[] {\n' +
        chunks.map((chunk) => JSON.stringify(chunk)).join(",\n") +
        "\n})";
  return `java.util.Base64.getDecoder().decode(${value})`;
}

export function browserMultipartBytes(base64) {
  return `Uint8Array.from(atob(${JSON.stringify(base64)}), (char) => char.charCodeAt(0))`;
}

export function nodeMultipartBytes(base64) {
  return `Buffer.from(${JSON.stringify(base64)}, "base64")`;
}

function replaceBodySlot(code, literal, expression) {
  if (
    code.indexOf(literal) < 0 ||
    code.indexOf(literal) !== code.lastIndexOf(literal)
  )
    throw Error("客户端代码模板没有提供唯一的 multipart 正文位置");
  return code.replace(literal, () => expression);
}

// Reuse the pinned snippet clients' method, URL, headers and response handling.
// Only the generated body expression is adapted to the prepared multipart bytes.
export function multipartSnippet(print, target, client, request, base64, slot) {
  if (target === "shell" && client === "httpie") {
    const command = print(target, client, request);
    return shellMultipartInput(
      base64,
      replaceBodySlot(command, "http --ignore-stdin", "http"),
    );
  }
  const code = print(target, client, { ...request, postData: { text: slot } });
  const literal = JSON.stringify(slot);
  if (target === "js")
    return replaceBodySlot(
      code,
      client === "fetch" ? `'${slot}'` : literal,
      browserMultipartBytes(base64),
    );
  if (target === "node")
    return replaceBodySlot(code, `'${slot}'`, nodeMultipartBytes(base64));
  if (target === "go") {
    const imports = replaceBodySlot(
      code,
      '"strings"',
      '"bytes"\n\t"encoding/base64"',
    );
    return replaceBodySlot(
      imports,
      `payload := strings.NewReader(${literal})`,
      `multipartBytes, err := base64.StdEncoding.DecodeString(${JSON.stringify(base64)})\n\tif err != nil { panic(err) }\n\tpayload := bytes.NewReader(multipartBytes)`,
    );
  }
  if (target === "java")
    return replaceBodySlot(
      code,
      client === "okhttp"
        ? literal
        : literal + ".getBytes(java.nio.charset.StandardCharsets.UTF_8)",
      javaMultipartBytes(base64),
    );
  if (target === "objc")
    return replaceBodySlot(
      code,
      `[@${literal} dataUsingEncoding:NSUTF8StringEncoding]`,
      `[[NSData alloc] initWithBase64EncodedString:@${JSON.stringify(base64)} options:0]`,
    );
  if (target === "ocaml")
    return replaceBodySlot(
      code,
      literal,
      `Base64.decode_exn ${JSON.stringify(base64)}`,
    );
  if (target === "powershell")
    return replaceBodySlot(
      code,
      `[System.Text.Encoding]::UTF8.GetBytes('${slot}')`,
      `[System.Convert]::FromBase64String('${base64}')`,
    );
  throw Error("此客户端缺少 multipart 正文模板");
}
