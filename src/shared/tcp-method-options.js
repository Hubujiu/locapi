export const tcpRequestEncodings = Object.freeze([
  "utf8",
  "GB2312",
  "GBK",
  "GB18030",
  "Windows936",
  "EUC-CN",
  "ISO-8859-1",
  "ISO-8859-16",
  "cesu8",
  "UTF7",
  "UTF7-IMAP",
  "UTF-16",
  "UTF-16BE",
  "utf16le",
  "UTF-32",
  "UTF-32LE",
  "ascii",
  "binary",
  "base64",
  "hex",
  "Big5",
  "Big5-HKSCS",
  "Windows950",
  "CP932",
  "CP936",
  "CP949",
  "CP950",
]);

export const tcpProcessingOptions = {
  request: [
    { value: "append", label: "包尾添加特殊字符" },
    { value: "prefix", label: "计算内容长度并添加到包头（文本）" },
  ],
  response: [
    { value: "strip", label: "去除包头（指定包头长度）" },
    { value: "trim", label: "去除行尾换行符" },
    { value: "xml", label: "XML转JSON" },
  ],
};

export function checkTCPProcessing(options) {
  if (!options || !tcpRequestEncodings.includes(options.encoding))
    throw Error("请求报文编码格式无效");
  for (const side of ["request", "response"]) {
    const operations = options[side];
    if (!Array.isArray(operations) || operations.length > 10)
      throw Error("数据处理函数最多 10 项");
    for (const step of operations) {
      if (
        !step ||
        typeof step.value !== "string" ||
        !tcpProcessingOptions[side].some(({ value }) => step.kind === value)
      )
        throw Error("数据处理函数无效");
      if (step.kind === "append") {
        if (
          !step.value ||
          step.value.length > 100 ||
          !step.value.isWellFormed()
        )
          throw Error("请填写包尾字符");
      } else if (step.kind === "strip" || step.kind === "prefix") {
        if (
          !/^\d+$/.test(step.value) ||
          Number(step.value) < 1 ||
          Number(step.value) > 64
        )
          throw Error("包头字节长度须为 1 至 64");
      }
    }
  }
}
