export const stepRowSources = {
  responseBody: "Response Body",
  responseHeader: "Response Header",
  responseCookie: "Response Cookie",
  code: "Code",
  url: "URL",
  path: "路径变量",
  query: "Request Query",
  requestBody: "Request Body",
  requestHeader: "Request Header",
  requestCookie: "Request Cookie",
};

export function stepRowField(source) {
  if (source === "responseBody" || source === "requestBody") return "json";
  if (source === "code" || source === "url") return "none";
  return "name";
}
