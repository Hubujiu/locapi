export const httpVersionOptions = Object.freeze([
  { value: "auto", label: "Auto" },
  { value: "1.1", label: "http/1.1" },
  { value: "2", label: "http/2" },
]);

export const isHTTPVersion = (value) =>
  httpVersionOptions.some((option) => option.value === value);

export const openAPIHTTPMethods = Object.freeze([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]);

export const endpointMethods = Object.freeze([
  "POST",
  "GET",
  "PUT",
  "PATCH",
  "DELETE",
  "COPY",
  "HEAD",
  "OPTIONS",
  "LINK",
  "UNLINK",
  "PURGE",
  "LOCK",
  "UNLOCK",
  "PROPFIND",
  "VIEW",
]);
