const quote = JSON.stringify;
const headerObject = (headers) =>
  Object.fromEntries(headers.map(({ name, value }) => [name, value]));
const singleQuote = (value) =>
  "'" + value.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'";
const shellQuote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
const contentType = (headers) =>
  headers.find(({ name }) => name.toLowerCase() === "content-type")?.value;

function rawHTTP({ method, url, headers, text, multipart }) {
  if (multipart) {
    text = multipart.bytes.toString("utf8");
    if (text.includes("\0") || !Buffer.from(text).equals(multipart.bytes))
      throw Error(
        "原始 HTTP 文本无法保留此文件的二进制字节，请选择可发送二进制正文的客户端",
      );
  }
  const lines = [
    `${method} ${url.pathname + url.search} HTTP/1.1`,
    `Host: ${url.host}`,
    ...headers.map(({ name, value }) => `${name}: ${value}`),
  ];
  if (text !== undefined)
    lines.push(`Content-Length: ${Buffer.byteLength(text)}`);
  return lines.join("\r\n") + "\r\n\r\n" + (text ?? "");
}

function wget({ method, url, headers, text, multipart }) {
  if (text?.includes("\0")) throw Error("Wget 的命令行正文不能包含 NUL");
  const command = [
    "wget --output-document=-",
    `--method=${shellQuote(method)}`,
    ...headers.map(
      ({ name, value }) => `--header=${shellQuote(name + ": " + value)}`,
    ),
    ...(text === undefined ? [] : [`--body-data=${shellQuote(text)}`]),
    ...(multipart ? ['--body-file="$body_file"'] : []),
    "-- " + shellQuote(url.href),
  ].join(" \\\n  ");
  if (!multipart) return command;
  return [
    "(",
    "body_file=$(mktemp) || exit 1",
    "trap 'rm -f -- \"$body_file\"' 0",
    "base64 -d > \"$body_file\" <<'LOCAL_API_MULTIPART'",
    shellMultipartData(multipart.base64),
    '[ "$?" -eq 0 ] || exit 1',
    command,
    ")",
  ].join("\n");
}

function nodeNative({ method, url, headers, text, multipart }) {
  const requestHeaders = headerObject(headers);
  if (multipart || text !== undefined)
    requestHeaders["Content-Length"] = String(
      multipart ? multipart.bytes.length : Buffer.byteLength(text),
    );
  const body = multipart ? nodeMultipartBytes(multipart.base64) : quote(text);
  return [
    `import { request } from "node:${url.protocol === "https:" ? "https" : "http"}";`,
    "",
    `const req = request(${quote(url.href)}, ${quote({ method, headers: requestHeaders }, null, 2)}, (res) => {`,
    '  res.setEncoding("utf8");',
    '  res.on("data", (chunk) => process.stdout.write(chunk));',
    "});",
    'req.on("error", console.error);',
    body === undefined ? "req.end();" : `req.end(${body});`,
  ].join("\n");
}

function nodeRequest({ method, url, headers, text, multipart }) {
  const options = quote(
    { method, url: url.href, headers: headerObject(headers), body: text },
    null,
    2,
  );
  const argumentsText = multipart
    ? options.slice(0, -2) +
      `,\n  "body": ${nodeMultipartBytes(multipart.base64)}\n}`
    : options;
  return [
    'const request = require("request");',
    "",
    `request(${argumentsText}, (error, response, body) => {`,
    "  if (error) throw error;",
    "  console.log(body);",
    "});",
  ].join("\n");
}

function nodeUnirest({ method, url, headers, text, multipart }) {
  const body = multipart
    ? nodeMultipartBytes(multipart.base64)
    : text === undefined
      ? undefined
      : `Buffer.from(${quote(text)}, "utf8")`;
  return [
    'const unirest = require("unirest");',
    "",
    `const req = unirest(${quote(method)}, ${quote(url.href)});`,
    ...(headers.length
      ? [`req.headers(${quote(headerObject(headers), null, 2)});`]
      : []),
    ...(body === undefined ? [] : [`req.send(${body});`]),
    "req.end((res) => {",
    "  if (res.error) throw res.error;",
    "  console.log(res.body);",
    "});",
  ].join("\n");
}

function axios({ method, url, headers, text, multipart, target }) {
  const body = multipart
    ? (target === "javascript" ? browserMultipartBytes : nodeMultipartBytes)(
        multipart.base64,
      )
    : quote(text);
  return [
    'import axios from "axios";',
    "",
    "const response = await axios.request({",
    `  method: ${quote(method)},`,
    `  url: ${quote(url.href)},`,
    `  headers: ${quote(headerObject(headers), null, 2).replaceAll("\n", "\n  ")},`,
    ...(body === undefined
      ? []
      : [`  data: ${body},`, "  transformRequest: [(body) => body],"]),
    "});",
    "console.log(response.data);",
  ].join("\n");
}

function phpHeaders(headers) {
  return headers.length
    ? "[\n" +
        headers
          .map(
            ({ name, value }) =>
              `    ${singleQuote(name)} => ${singleQuote(value)},`,
          )
          .join("\n") +
        "\n]"
    : "[]";
}

function phpBody(text, multipart) {
  if (multipart) return `base64_decode('${multipart.base64}')`;
  if (text === undefined) return undefined;
  if (text.includes("\0"))
    return `base64_decode('${Buffer.from(text).toString("base64")}')`;
  return singleQuote(text);
}

function phpCurl({ method, url, headers, text, multipart }) {
  const body = phpBody(text, multipart);
  return [
    "<?php",
    "",
    `$ch = curl_init(${singleQuote(url.href)});`,
    "curl_setopt_array($ch, [",
    "    CURLOPT_RETURNTRANSFER => true,",
    `    CURLOPT_CUSTOMREQUEST => ${singleQuote(method)},`,
    ...(method === "HEAD" ? ["    CURLOPT_NOBODY => true,"] : []),
    ...(headers.length
      ? [
          "    CURLOPT_HTTPHEADER => [",
          ...headers.map(
            ({ name, value }) =>
              `        ${singleQuote(value === "" ? name + ";" : name + ": " + value)},`,
          ),
          "    ],",
        ]
      : []),
    ...(body === undefined ? [] : [`    CURLOPT_POSTFIELDS => ${body},`]),
    "]);",
    "echo curl_exec($ch);",
    "curl_close($ch);",
  ].join("\n");
}

function phpHTTP1({ method, url, headers, text, multipart }) {
  const body = phpBody(text, multipart);
  return [
    "<?php",
    "",
    `$method = ${singleQuote(method)};`,
    "$constant = 'HTTP_METH_' . $method;",
    "$methodId = defined($constant) ? constant($constant) : HttpRequest::methodRegister($method);",
    `$request = new HttpRequest(${singleQuote(url.href)}, $methodId);`,
    ...(headers.length
      ? [`$request->setHeaders(${phpHeaders(headers)});`]
      : []),
    ...(body === undefined ? [] : [`$request->setBody(${body});`]),
    "echo $request->send()->getBody();",
  ].join("\n");
}

function phpHTTP2({ method, url, headers, text, multipart }) {
  const body = phpBody(text, multipart);
  return [
    "<?php",
    "",
    "$client = new http\\Client();",
    `$request = new http\\Client\\Request(${singleQuote(method)}, ${singleQuote(url.href)}, ${phpHeaders(headers)});`,
    ...(body === undefined ? [] : [`$request->getBody()->append(${body});`]),
    "$client->enqueue($request)->send();",
    "echo $client->getResponse($request)->getBody();",
  ].join("\n");
}

function httr({ method, url, headers, text, multipart }) {
  const body = multipart
    ? `jsonlite::base64_dec("${multipart.base64}")`
    : text?.includes("\0")
      ? `as.raw(c(${Array.from(Buffer.from(text)).join(", ")}))`
      : `charToRaw(enc2utf8(${quote(text)}))`;
  return [
    "library(httr)",
    "",
    "response <- VERB(",
    [
      `  ${quote(method)}, ${quote(url.href)}`,
      ...(headers.length
        ? [
            "  add_headers(.headers = c(\n" +
              headers
                .map(
                  ({ name, value }) => `    ${quote(name)} = ${quote(value)}`,
                )
                .join(",\n") +
              "\n  ))",
          ]
        : []),
      ...(text === undefined && !multipart
        ? ["  body = FALSE"]
        : [`  body = ${body}`, '  encode = "raw"']),
    ].join(",\n"),
    ")",
    'content(response, as = "text")',
  ].join("\n");
}

function clojure({ method, url, headers, text, multipart }) {
  const body = multipart
    ? `(.decode (java.util.Base64/getDecoder) (apply str [\n${multipart.base64
        .match(/.{1,48000}/g)
        .map((chunk) => quote(chunk))
        .join("\n")}]))`
    : text === undefined
      ? undefined
      : `(.getBytes ${quote(text)} "UTF-8")`;
  return [
    "(require '[clj-http.client :as client])",
    "",
    "(client/request",
    `  {:method (keyword ${quote(method.toLowerCase())})`,
    `   :url ${quote(url.href)}`,
    ...(headers.length
      ? [
          "   :headers {" +
            headers
              .map(({ name, value }) => `${quote(name)} ${quote(value)}`)
              .join("\n             ") +
            "}",
        ]
      : []),
    ...(body === undefined ? [] : [`   :body ${body}`]),
    "  })",
  ].join("\n");
}

function csharp({ method, url, headers, text, multipart }) {
  const hasContent =
    multipart ||
    text !== undefined ||
    headers.some(({ name }) => name.toLowerCase().startsWith("content-"));
  const body = multipart
    ? `Convert.FromBase64String("${multipart.base64}")`
    : `Encoding.UTF8.GetBytes(${quote(text ?? "")})`;
  return [
    "using System;",
    "using System.Net.Http;",
    "using System.Text;",
    "",
    "using var client = new HttpClient();",
    `using var request = new HttpRequestMessage(new HttpMethod(${quote(method)}), ${quote(url.href)});`,
    ...(hasContent ? [`request.Content = new ByteArrayContent(${body});`] : []),
    ...headers.map(
      ({ name, value }) =>
        `request.${name.toLowerCase().startsWith("content-") ? "Content." : ""}Headers.TryAddWithoutValidation(${quote(name)}, ${quote(value)});`,
    ),
    "using var response = await client.SendAsync(request);",
    "Console.WriteLine(await response.Content.ReadAsStringAsync());",
  ].join("\n");
}

function restSharp({ method, url, headers, text, multipart }) {
  const methods = [
    "Get",
    "Post",
    "Put",
    "Delete",
    "Patch",
    "Head",
    "Options",
    "Copy",
    "Search",
    "Merge",
  ];
  const verb = methods.find((name) => name.toUpperCase() === method);
  if (!verb) throw Error("RestSharp 不支持此 HTTP 方法");
  const media = contentType(headers) || "application/octet-stream";
  return [
    "using System;",
    "using RestSharp;",
    "",
    `using var client = new RestClient(${quote(url.href)});`,
    `var request = new RestRequest("", Method.${verb});`,
    ...headers
      .filter(
        ({ name }) =>
          (text === undefined && !multipart) ||
          name.toLowerCase() !== "content-type",
      )
      .map(
        ({ name, value }) =>
          `request.AddHeader(${quote(name)}, ${quote(value)});`,
      ),
    ...(multipart
      ? [
          `request.AddParameter(new BodyParameter("", Convert.FromBase64String("${multipart.base64}"), ${quote(media)}, DataFormat.Binary));`,
        ]
      : text === undefined
        ? []
        : [
            `request.AddParameter(${quote(media)}, ${quote(text)}, ParameterType.RequestBody);`,
          ]),
    "var response = await client.ExecuteAsync(request);",
    "Console.WriteLine(response.Content);",
  ].join("\n");
}

function ruby({ method, url, headers, text, multipart }) {
  const body = multipart
    ? `"${multipart.base64}".unpack1("m0")`
    : text === undefined
      ? undefined
      : quote(text).replace(/#(?=[{@$])/g, "\\#");
  return [
    'require "net/http"',
    'require "uri"',
    "",
    `url = URI(${singleQuote(url.href)})`,
    `request = Net::HTTPGenericRequest.new(${singleQuote(method)}, ${body !== undefined}, ${method !== "HEAD"}, url.request_uri)`,
    ...headers.map(
      ({ name, value }) =>
        `request[${singleQuote(name)}] = ${singleQuote(value)}`,
    ),
    // Preserve Ruby's string escapes while keeping interpolation literal.
    ...(body === undefined ? [] : [`request.body = ${body}`]),
    "",
    'response = Net::HTTP.start(url.host, url.port, use_ssl: url.scheme == "https") do |http|',
    "  http.request(request)",
    "end",
    "puts response.body",
  ].join("\n");
}

function cString(value, encoding = "utf8") {
  const octets = Buffer.from(value, encoding);
  return (
    '"' +
    Array.from(octets, (byte) =>
      byte >= 0x20 && byte < 0x7f && ![0x22, 0x3f, 0x5c].includes(byte)
        ? String.fromCharCode(byte)
        : "\\" + byte.toString(8).padStart(3, "0"),
    ).join("") +
    '"'
  );
}

function libcurl({ method, url, headers, text, multipart }) {
  const decode = multipart
    ? [
        "  const char *encoded[] = {",
        ...multipart.base64
          .match(/.{1,8192}/g)
          .map((chunk) => `    ${quote(chunk)},`),
        "  };",
        '  const char *alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";',
        `  unsigned char *payload = malloc(${multipart.bytes.length});`,
        "  if (!payload) { curl_easy_cleanup(curl); curl_global_cleanup(); return 1; }",
        "  unsigned long value = 0;",
        "  unsigned bits = 0;",
        "  size_t offset = 0;",
        "  for (size_t i = 0; i < sizeof(encoded) / sizeof(encoded[0]); ++i) {",
        "    for (const char *p = encoded[i]; *p && *p != '='; ++p) {",
        "      value = (value << 6) | (unsigned long)(strchr(alphabet, *p) - alphabet);",
        "      bits += 6;",
        "      if (bits >= 8) {",
        "        bits -= 8;",
        "        payload[offset++] = (unsigned char)(value >> bits);",
        "      }",
        "    }",
        "  }",
        "  curl_easy_setopt(curl, CURLOPT_POSTFIELDS, (const char *)payload);",
        "  curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, (long)offset);",
      ]
    : [];
  return [
    "#include <curl/curl.h>",
    ...(multipart ? ["#include <stdlib.h>", "#include <string.h>"] : []),
    "",
    "int main(void) {",
    "  if (curl_global_init(CURL_GLOBAL_DEFAULT) != CURLE_OK) return 1;",
    "  CURL *curl = curl_easy_init();",
    "  if (!curl) { curl_global_cleanup(); return 1; }",
    `  curl_easy_setopt(curl, CURLOPT_URL, ${cString(url.href)});`,
    `  curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, ${cString(method)});`,
    ...(method === "HEAD"
      ? ["  curl_easy_setopt(curl, CURLOPT_NOBODY, 1L);"]
      : []),
    "  struct curl_slist *headers = NULL;",
    ...headers.map(
      ({ name, value }) =>
        `  headers = curl_slist_append(headers, ${cString(value === "" ? name + ";" : name + ": " + value, "latin1")});`,
    ),
    "  curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);",
    ...decode,
    ...(text === undefined
      ? []
      : [
          `  curl_easy_setopt(curl, CURLOPT_POSTFIELDS, ${cString(text)});`,
          `  curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, ${Buffer.byteLength(text)}L);`,
        ]),
    "  CURLcode result = curl_easy_perform(curl);",
    "  curl_easy_cleanup(curl);",
    ...(multipart ? ["  free(payload);"] : []),
    "  curl_slist_free_all(headers);",
    "  curl_global_cleanup();",
    "  return (int)result;",
    "}",
  ].join("\n");
}

function kotlin({ method, url, headers, text, multipart }) {
  const literal = (value) =>
    quote(value).replace(/\\[\\f]|\$/g, (token) =>
      token === "$" ? "\\$" : token === "\\f" ? "\\u000c" : token,
    );
  const hasBody =
    multipart ||
    text !== undefined ||
    ["POST", "PUT", "PATCH", "PROPPATCH", "REPORT"].includes(method);
  const body = multipart
    ? `java.util.Base64.getDecoder().decode(listOf(\n${multipart.base64
        .match(/.{1,48000}/g)
        .map((chunk) => quote(chunk))
        .join(",\n")}\n).joinToString("")).toRequestBody()`
    : hasBody
      ? literal(text ?? "") + ".encodeToByteArray().toRequestBody()"
      : "null";
  return [
    "import okhttp3.OkHttpClient",
    "import okhttp3.Request",
    "import okhttp3.RequestBody.Companion.toRequestBody",
    "",
    "val client = OkHttpClient()",
    "val request = Request.Builder()",
    `  .url(${literal(url.href)})`,
    ...headers.map(
      ({ name, value }) => `  .addHeader(${literal(name)}, ${literal(value)})`,
    ),
    `  .method(${literal(method)}, ${body})`,
    "  .build()",
    "client.newCall(request).execute().use { response ->",
    "  println(response.body?.string())",
    "}",
  ].join("\n");
}

function swift({ method, url, headers, text, multipart }) {
  const literal = (value) =>
    quote(value).replace(/\\(?:\\|b|f|u00[\da-f]{2})/g, (token) =>
      token === "\\\\"
        ? token
        : "\\u{" +
          (token === "\\b" ? "08" : token === "\\f" ? "0c" : token.slice(2)) +
          "}",
    );
  return [
    "import Foundation",
    "#if canImport(FoundationNetworking)",
    "import FoundationNetworking",
    "#endif",
    "",
    `var request = URLRequest(url: URL(string: ${literal(url.href)})!)`,
    `request.httpMethod = ${literal(method)}`,
    ...headers.map(
      ({ name, value }) =>
        `request.setValue(${literal(value)}, forHTTPHeaderField: ${literal(name)})`,
    ),
    ...(multipart
      ? [`request.httpBody = Data(base64Encoded: "${multipart.base64}")!`]
      : []),
    ...(text === undefined
      ? []
      : [`request.httpBody = Data(${literal(text)}.utf8)`]),
    "",
    "let (data, _) = try await URLSession.shared.data(for: request)",
    "print(String(decoding: data, as: UTF8.self))",
  ].join("\n");
}

export const literalCodeClients = new Map([
  ["http/1.1", rawHTTP],
  ["shell/wget", wget],
  ["node/native", nodeNative],
  ["node/request", nodeRequest],
  ["node/unirest", nodeUnirest],
  ["node/axios", axios],
  ["javascript/axios", axios],
  ["php/curl", phpCurl],
  ["php/http1", phpHTTP1],
  ["php/http2", phpHTTP2],
  ["r/httr", httr],
  ["clojure/clj_http", clojure],
  ["csharp/httpclient", csharp],
  ["csharp/restsharp", restSharp],
  ["ruby/native", ruby],
  ["c/libcurl", libcurl],
  ["kotlin/okhttp", kotlin],
  ["swift/nsurlsession", swift],
]);
import {
  browserMultipartBytes,
  nodeMultipartBytes,
  shellMultipartData,
} from "./request-code-multipart.mjs";
