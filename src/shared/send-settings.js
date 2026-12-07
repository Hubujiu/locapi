export const newHTTPTimeoutKey = "new-http-request-timeout-ms";
export const defaultNewHTTPTimeout = 10000;
const redirectKey = "new-http-redirect";

export function readNewHTTPRedirect(storage) {
  const maxHops = Number(storage.getItem(redirectKey));
  return Number.isInteger(maxHops) && maxHops >= 1 && maxHops <= 5
    ? { mode: "same-origin", maxHops }
    : undefined;
}

export function validateNewHTTPTimeout(input) {
  const value = String(input ?? "").trim();
  if (!/^\d{1,5}$/.test(value)) return null;
  const number = Number(value);
  return number >= 100 && number <= 60000 ? number : null;
}

export const readNewHTTPTimeout = (storage) =>
  validateNewHTTPTimeout(storage.getItem(newHTTPTimeoutKey)) ??
  defaultNewHTTPTimeout;

export function saveNewHTTPTimeout(storage, input) {
  const timeout = validateNewHTTPTimeout(input);
  if (timeout === null) return false;
  if (timeout === defaultNewHTTPTimeout) storage.removeItem(newHTTPTimeoutKey);
  else storage.setItem(newHTTPTimeoutKey, String(timeout));
  return true;
}
