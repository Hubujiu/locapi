const shared = [
  [
    "local-set",
    "设置当前请求变量",
    'pm.variables.set("exampleKey", "exampleValue");',
  ],
  [
    "local-get",
    "读取可用变量（优先当前请求）",
    '{ const exampleValue = pm.variables.get("exampleKey"); /* 在此使用值 */ }',
  ],
  [
    "environment-get",
    "读取环境变量",
    '{ const exampleValue = pm.environment.get("exampleKey"); /* 在此使用值 */ }',
  ],
];
const common = [
  [
    "global-get",
    "获取一个全局变量",
    'console.log(pm.globals.get("exampleKey"));',
  ],
  [
    "environment-set",
    "设置一个环境变量",
    'pm.environment.set("exampleKey","demo");',
  ],
  ["global-set", "设置一个全局变量", 'pm.globals.set("exampleKey","demo");'],
  [
    "environment-remove",
    "删除一个环境变量",
    'pm.environment.unset("exampleKey");',
  ],
  ["global-remove", "删除一个全局变量", 'pm.globals.unset("exampleKey");'],
];
const beforeOnly = [
  [
    "environment-url",
    "获取当前环境前置 URL",
    'console.log(pm.environment.get("baseUrl") || pm.request.url.toString().split("/").slice(0,3).join("/"));',
  ],
  ["environment-name", "获取当前环境名称", "console.log(pm.environment.name);"],
  [
    "environment-all",
    "获取当前环境变量集合",
    "console.log(pm.environment.toObject());",
  ],
  ["environment-clear", "清空环境变量", "pm.environment.clear();"],
  ["global-clear", "清空全局变量", "pm.globals.clear();"],
  ["query-set", "设置一个请求 Query", 'apt.setRequestQuery("key","value");'],
  ["query-remove", "删除一个请求 Query", 'apt.removeRequestQuery("key");'],
  [
    "header-set",
    "设置一个请求头",
    'apt.setRequestHeader("X-Example","value");',
  ],
  ["header-remove", "删除一个请求头", 'apt.removeRequestHeader("X-Example");'],
  ["body-set", "设置一个请求 Body 字段", 'apt.setRequestBody("key","value");'],
  ["body-remove", "删除一个请求 Body 字段", 'apt.removeRequestBody("key");'],
  [
    "body-json",
    "将请求 Body 设置为 JSON",
    'apt.setRequestBody({key:"value"});',
  ],
];
const send = [
  "send",
  "发送一个请求",
  'pm.sendRequest("https://example.com/", (err, res) => console.log(err || res.code));',
];
const afterOnly = [
  [
    "status-ok",
    "响应码为 200",
    'pm.test("状态码为 200", () => pm.expect(pm.response.code).to.equal(200));',
  ],
  [
    "match-text",
    "正文匹配含有字符串",
    'pm.test("正文包含字符串", () => pm.expect(pm.response.text().includes("success")).to.equal(true));',
  ],
  [
    "match-message",
    "响应 JSON 的 errstr 字段值为 success",
    'pm.test("errstr", () => pm.expect(pm.response.json().errstr).to.equal("success"));',
  ],
  [
    "match-body",
    "响应体等于一个字符串",
    'pm.test("响应体", () => pm.expect(pm.response.text()).to.equal("success"));',
  ],
  [
    "has-type",
    "存在响应头 Content-Type",
    'pm.test("Content-Type", () => pm.expect(Boolean(pm.response.headers.get("Content-Type"))).to.equal(true));',
  ],
  [
    "duration",
    "响应时间小于 200ms",
    'pm.test("响应时间", () => pm.expect(pm.response.responseTime < 200).to.equal(true));',
  ],
  [
    "created",
    "成功的 POST 请求",
    'pm.test("请求成功", () => pm.expect([200, 201, 202, 204].includes(pm.response.code)).to.equal(true));',
  ],
  [
    "status-text",
    "状态码包含字符串",
    'pm.test("状态码包含 20",()=>pm.expect(String(pm.response.code).includes("20")).to.equal(true));',
  ],
  ["xml", "XML 转换为 JSON", "console.log(xml2Json(pm.response.text()));"],
  [
    "validate",
    "校验 JSON 数据结构",
    'pm.test("校验 JSON 数据结构",()=>{const data=pm.response.json();pm.expect(typeof data.id).to.equal("number");});',
  ],
  ["response-set", "设置响应体", "apt.response.setBody({success:true});"],
];

export function httpScriptSnippets(stage) {
  if (stage !== "before" && stage !== "after") return [];
  return (
    stage === "after"
      ? [...afterOnly, ...shared, ...common, send]
      : [...shared, ...common, ...beforeOnly, send]
  ).map(([id, label, code]) => ({ id, label, code }));
}

export function scriptSnippetInsertion(source, selectionEnd, code) {
  const nextBreak = /\r?\n/u.exec(source.slice(selectionEnd));
  const lineEnd = nextBreak ? selectionEnd + nextBreak.index : source.length;
  const newline = nextBreak?.[0] ?? /\r?\n/u.exec(source)?.[0] ?? "\n";
  return {
    start: lineEnd,
    end: lineEnd,
    replacement: source.length ? newline + code : code,
  };
}
