export const scopes = [
  ["runtime", "临时变量"],
  ["environment", "环境变量"],
  ["global", "全局变量"],
  ["local", "本请求"],
].map(([value, label]) => ({ value, label }));
export const sources = [
  ["json", "Response JSON"],
  ["xml", "Response XML"],
  ["text", "Response Text"],
  ["header", "Response Header"],
  ["cookie", "Response Cookie"],
  ["status", "响应码"],
  ["duration", "响应时间"],
  ["size", "响应大小 (B)"],
  ["requestHeader", "Request Header"],
  ["requestBody", "Request Body"],
  ["regex", "文本正则"],
].map(([value, label]) => ({ value, label }));
export const noExtractionPath = (source) =>
  ["status", "size", "duration", "text"].includes(source);
export function extractionPathLabel(source) {
  if (noExtractionPath(source)) return "无需路径";
  switch (source) {
    case "requestHeader":
      return "请求头名称";
    case "header":
      return "响应头名称";
    case "cookie":
      return "Cookie 名称";
    case "regex":
      return "正则表达式";
    case "xml":
      return "XPath 表达式";
    default:
      return "JSONPath表达式";
  }
}
