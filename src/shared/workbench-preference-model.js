import { endpointMethods } from "./http-methods.js";

export { endpointMethods };

export const settingsKey = "local-api-workbench-defaults";
export const preferences = {
  requestMode: {
    label: "新建或打开接口默认 tab 页",
    fallback: "debug",
    options: [
      ["design", "设计"],
      ["debug", "调试"],
    ],
  },
  requestMethod: {
    label: "新建接口默认请求 Method",
    fallback: "POST",
    options: endpointMethods.map((method) => [method, method]),
  },
  requestBody: {
    label: "新建接口默认请求方式",
    fallback: "none",
    options: [
      ["none", "none"],
      ["form-data", "multipart/form-data"],
      ["urlencoded", "application/x-www-form-urlencoded"],
      ["json", "application/json"],
      ["xml", "application/xml"],
      ["javascript", "application/javascript"],
      ["raw", "text/plain"],
      ["html", "text/html"],
    ],
  },
  queryAddEqual: {
    label: "新建接口默认 Query 值为空时添加等号",
    fallback: true,
  },
  cookieEncoding: {
    label: "新增接口请求时默认的 Cookie 值处理方式",
    fallback: "apipost",
    options: [
      ["apipost", "编码处理"],
      ["raw", "不编码处理"],
    ],
  },
  folderClick: {
    label: "目录点击设置",
    fallback: "expand-open",
    options: [
      ["open", "打开标签（建议）"],
      ["expand", "目录折叠打开"],
      ["expand-open", "展开并打开标签"],
    ],
  },
  activateClone: { label: "克隆后自动跳转至新标签", fallback: false },
};

export function defaultRequestBody(format) {
  const media = preferences.requestBody.options.find(
    ([key]) => key === format,
  )?.[1];
  if (["xml", "javascript", "raw", "html"].includes(format) && media)
    return {
      bodyType: "raw",
      headers: [
        {
          key: "Content-Type",
          value: media,
          enabled: true,
          defaultMedia: media,
        },
      ],
    };
  return { bodyType: format };
}

export function readWorkbenchSettings(storage) {
  let raw;
  try {
    raw = JSON.parse(storage.getItem(settingsKey));
  } catch {
    raw = {};
  }
  return Object.fromEntries(
    Object.entries(preferences).map(([key, { fallback, options }]) => {
      const value = raw?.[key];
      const valid = options
        ? options.some(([option]) => value === option)
        : typeof value === "boolean";
      return [key, valid ? value : fallback];
    }),
  );
}
