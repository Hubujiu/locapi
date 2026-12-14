/** @type {[target: string, name: string, language: string, clients: [client: string, title: string, id?: string][]][]} */
const groups = [
  [
    "shell",
    "Shell",
    "bash",
    [
      ["curl", "cURL", "curl"],
      ["httpie", "HTTPie"],
      ["wget", "Wget"],
    ],
  ],
  ["c", "C", "c", [["libcurl", "libcurl"]]],
  ["clojure", "Clojure", "clojure", [["clj_http", "clj-http"]]],
  [
    "csharp",
    "C#",
    "csharp",
    [
      ["httpclient", "HttpClient"],
      ["restsharp", "RestSharp"],
    ],
  ],
  ["go", "Go", "go", [["native", "net/http", "go"]]],
  ["http", "HTTP", "http", [["1.1", "1.1"]]],
  [
    "java",
    "Java",
    "java",
    [
      ["asynchttp", "AsyncHttpClient"],
      ["nethttp", "HttpClient"],
      ["okhttp", "OkHttp"],
      ["unirest", "Unirest"],
    ],
  ],
  [
    "javascript",
    "JavaScript",
    "javascript",
    [
      ["axios", "Axios"],
      ["fetch", "Fetch"],
      ["jquery", "jQuery"],
      ["xhr", "XHR"],
    ],
  ],
  ["kotlin", "Kotlin", "kotlin", [["okhttp", "OkHttp"]]],
  [
    "node",
    "Node.js",
    "javascript",
    [
      ["axios", "Axios"],
      ["fetch", "Fetch", "node"],
      ["native", "http / https"],
      ["request", "request"],
      ["unirest", "Unirest"],
    ],
  ],
  ["objc", "Objective-C", "objective-c", [["nsurlsession", "URLSession"]]],
  ["ocaml", "OCaml", "ocaml", [["cohttp", "Cohttp"]]],
  [
    "php",
    "PHP",
    "php",
    [
      ["curl", "cURL"],
      ["http1", "PECL HTTP v1"],
      ["http2", "PECL HTTP v2"],
    ],
  ],
  [
    "powershell",
    "PowerShell",
    "powershell",
    [
      ["webrequest", "Invoke-WebRequest"],
      ["restmethod", "Invoke-RestMethod"],
    ],
  ],
  [
    "python",
    "Python",
    "python",
    [
      ["python3", "http.client", "python"],
      ["requests", "requests"],
    ],
  ],
  ["r", "R", "r", [["httr", "httr"]]],
  ["ruby", "Ruby", "ruby", [["native", "Net::HTTP"]]],
  ["swift", "Swift", "swift", [["nsurlsession", "URLSession"]]],
];

export const requestCodeTargets = groups.flatMap(
  ([target, name, language, clients]) =>
    clients.map(([client, title, id]) => ({
      id: id || target + "-" + client,
      target,
      client,
      name,
      title,
      label: name + " · " + title,
      language,
    })),
);
