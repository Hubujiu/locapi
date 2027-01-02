/** @typedef {{schema?: unknown, socketioExample?: boolean}} SampleInput */
/** @typedef {{sample: unknown}} SampleReply */
/**
 * @typedef {object} ExecuteInput
 * @property {Record<string, unknown>} request
 * @property {string} [environmentId]
 * @property {string} [runId]
 * @property {unknown[]} [functions]
 * @property {boolean} [recognizeMock]
 */
/**
 * @typedef {object} ExecuteReply
 * @property {string} runId
 * @property {string} outcome
 * @property {boolean} [cancelled]
 * @property {number} [status]
 * @property {string} [body]
 * @property {string} [error]
 */

function post(action) {
  return Object.freeze({ action, method: "POST", suffix: "/" + action });
}

export const sampleEndpoint = post("sample");
export const executeEndpoint = post("execute");
const responseHeader = "X-Locapi-Frame";
export const executeFrame = Object.freeze({
  header: responseHeader.toLowerCase(),
  responseHeader,
  version: "1",
  minimumLength: 262144,
});

export function canFrameBody(body) {
  return (
    typeof body === "string" &&
    body.length >= executeFrame.minimumLength &&
    !/[\ud800-\udfff]/u.test(body)
  );
}
