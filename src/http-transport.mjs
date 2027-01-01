import { randomUUID as id } from "node:crypto";
import { normalizeRequest } from "./request-definition.mjs";
import { rejectGraphQLVariableTemplate } from "./graphql-variable-template.mjs";
import { assertActiveFormFileEncoding } from "./form-wire-guard.mjs";
import { loadNetworkBudget } from "./load-network-budget.mjs";
import { createHttpTimingTracker } from "./protocols/http/http-timing.mjs";
import { validateCookieObjectRequest } from "./openapi-cookie-objects.mjs";
import { isMessagePackResponseType } from "./shared/response-media.js";
import {
  applyPostmanRawMedia,
  validatePostmanRawBodyRequest,
} from "./postman-raw-body.mjs";
import { applyPostmanOAuth2 } from "./postman-oauth2-token.mjs";
import { serializeRequestPath } from "./path-serialization.mjs";
import {
  captureResponseHeaderEvidence,
  HTTP1_HEADER_PAIR_LIMIT,
} from "./response-header-evidence.mjs";
import {
  validateRedirectAdmission,
  validatePreparedRedirectHeaders,
} from "./http-redirect.mjs";
import { executePreparedRedirect } from "./http-redirect-transport.mjs";
import { validateQueryArrayRequest } from "./openapi-query-arrays.mjs";
import { encodeMultipartBody } from "./multipart-body.mjs";
import { applyNativeOAuth2 } from "./native-oauth2-token.mjs";
import { requestCookieHeader } from "./request-cookies.mjs";
import {
  appendRequestQuery,
  setURLQuery,
  setAPIKeyQuery,
} from "./query-serialization.mjs";
import {
  generatedHTTP1Headers,
  requestHeaderMap,
  applySystemRequestHeaders,
  systemConnectionHeader,
} from "./request-headers.mjs";
import { asapAuthorization } from "./asap-auth.mjs";
import { jwtAuthorization } from "./jwt-auth.mjs";
import { ntlmType1, parseNtlmChallenge, ntlmType3 } from "./ntlm.mjs";
import { edgegridAuthorization } from "./edgegrid-auth.mjs";
import { hawkAuthorization } from "./hawk-auth.mjs";
import { awsSignatureRequest, validateAWSQueryURL } from "./aws-signature.mjs";
import { oauth1Request, oauth1ParameterPolicy } from "./oauth1.mjs";
import { rejectHTTPPreWait } from "./http-pre-wait.mjs";
import {
  throwIfInactive,
  interruptionKind,
  requestTimeout,
  waitForControl,
} from "./request-control.mjs";
import {
  httpFinalizationFailure,
  readHttpFinalizationFailure,
} from "./http-finalization.mjs";
import { prepareConnection } from "./connection.mjs";
import {
  digestAuthorization,
  digestChallengePolicy,
  preemptiveDigestAuthorization,
} from "./digest.mjs";
import { responseContentDecoder } from "./http-response-content.mjs";
import { performance } from "node:perf_hooks";

export async function executeRequest(
  input,
  signal,
  {
    cookieSession,
    networkBudget,
    configureTransport,
    captureTextPreviewBytes,
    receiveLargeResponse,
  } = {},
) {
  if (input?.nativeInheritance !== undefined)
    throw Error("请求须先按当前项目解析原生继承图");

  rejectHTTPPreWait(input, "直接 HTTP 传输");
  rejectGraphQLVariableTemplate(input);
  const r = normalizeRequest(input);
  assertActiveFormFileEncoding(r);
  const admittedNetworkBudget = loadNetworkBudget(networkBudget);
  if (admittedNetworkBudget)
    validateRedirectAdmission({ ...r, redirect: true }, {});
  return executeRequestWithinDeadline(
    r,
    signal,
    cookieSession,
    performance.now() + r.timeout,
    undefined,
    admittedNetworkBudget,
    configureTransport,
    captureTextPreviewBytes,
    receiveLargeResponse,
  );
}

async function executeRequestWithinDeadline(
  r,
  signal,
  cookieSession,
  deadline,
  replay,
  networkBudget,
  configureTransport,
  captureTextPreviewBytes,
  receiveLargeResponse,
) {
  const controls = { signal, deadline, networkBudget, captureTextPreviewBytes };
  throwIfInactive(controls);
  validatePostmanRawBodyRequest(r);
  // Detach the admitted policy before any connection/cookie await.
  const digestPolicy =
    r.auth.type === "digest" ? digestChallengePolicy(r.auth) : undefined;
  if (digestPolicy) r.auth.challengePolicy = digestPolicy;
  const oauthPolicy =
    r.auth.type === "oauth1" ? oauth1ParameterPolicy(r.auth) : undefined;
  if (oauthPolicy) r.auth.parameterPolicy = oauthPolicy;
  const raw = serializeRequestPath(r);
  if (r.auth.type === "aws" && r.auth.addAuthDataToQuery === true)
    validateAWSQueryURL(raw);
  const u = new URL(raw);
  if (!["http:", "https:"].includes(u.protocol))
    throw Error("仅支持 HTTP/HTTPS");
  if (u.username || u.password) throw Error("请在认证面板配置凭据");
  validateQueryArrayRequest(r);
  appendRequestQuery(u, r.query, r.queryAddEqual);
  const headers = requestHeaderMap(r.headers, r.auth.type);
  validateRedirectAdmission(r, headers);
  applySystemRequestHeaders(r, headers);
  if (r.redirect && Buffer.byteLength(u.href) > 8192)
    throw Error("redirect URL 超过 8 KiB");
  const tokenPolicy =
    applyPostmanOAuth2(u, headers, r.auth) ||
    applyNativeOAuth2(u, headers, r.auth);
  if (!tokenPolicy && (r.auth.type === "bearer" || r.auth.type === "oauth2")) {
    if (!r.auth.token) throw Error("请填写或获取 Bearer Token");
    if (r.auth.type === "oauth2" && r.auth.addTokenTo === "queryParams") {
      setURLQuery(u, "access_token", r.auth.token);
    } else {
      const prefix =
        r.auth.type === "oauth2" && r.auth.headerPrefix !== undefined
          ? String(r.auth.headerPrefix)
          : "Bearer";
      headers.authorization = (prefix ? prefix + " " : "") + r.auth.token;
    }
  }
  if (r.auth.type === "basic")
    headers.authorization =
      "Basic " +
      Buffer.from(`${r.auth.username || ""}:${r.auth.password || ""}`).toString(
        "base64",
      );
  if (r.auth.type === "apiKey") {
    if (r.auth.in === "query") setAPIKeyQuery(u, r.auth);
    // Keep auth overrides in the same case-insensitive map as request rows
    // before body defaults, computed framing and signing inspect it.
    else headers[String(r.auth.key).toLowerCase()] = r.auth.value;
  }
  if (r.auth.type === "asap")
    headers.authorization = (await asapAuthorization(r.auth)).value;
  if (r.auth.type === "jwt") {
    const jwt = await jwtAuthorization(r.auth);
    if (jwt.in === "query") setURLQuery(u, jwt.key, jwt.value);
    else headers[jwt.key] = jwt.value;
  }
  validateCookieObjectRequest(r);
  const cookieHeader = requestCookieHeader(r.cookies, r.cookieEncoding);
  if (cookieHeader !== undefined) headers.cookie = cookieHeader;
  if (cookieSession) {
    const managed = await cookieSession.header(u.href, controls);
    if (managed !== null) {
      if (managed) headers.cookie = managed;
      else delete headers.cookie;
    }
  }
  let body;
  if (replay) {
    body = replay.body;
    if (replay.contentType !== undefined)
      headers["content-type"] = replay.contentType;
  } else if (r.bodyType === "msgpack") {
    const { encode } = await import("@msgpack/msgpack");
    body = Buffer.from(encode(JSON.parse(r.body || "{}"), { maxDepth: 64 }));
    headers["content-type"] ??= "application/msgpack";
  } else if (r.bodyType === "json") {
    JSON.parse(r.body || "{}");
    body = r.body || "{}";
    headers["content-type"] ??= "application/json";
  } else if (r.bodyType === "urlencoded") {
    body = new URLSearchParams(
      r.form.filter((f) => f.enabled !== false).map((f) => [f.key, f.value]),
    ).toString();
    headers["content-type"] ??= "application/x-www-form-urlencoded";
  } else if (r.bodyType === "form-data") {
    const boundary = "----localapi" + id();
    body = encodeMultipartBody(r.form, boundary);
    headers["content-type"] = "multipart/form-data; boundary=" + boundary;
  } else if (r.bodyType === "binary") {
    body = Buffer.from(r.body, "base64");
  } else if (r.bodyType !== "none") body = r.body;
  applyPostmanRawMedia(r, headers, body);
  if (body && Buffer.byteLength(body) > 8 * 1024 * 1024)
    throw Error("请求体超过 8 MiB");
  if (body) headers["content-length"] = Buffer.byteLength(body);
  if (r.auth.type === "oauth1") {
    const signed = oauth1Request(u.href, r.method, headers, body, r.auth, {
      bodyType: r.bodyType,
    });
    u.href = signed.url;
    body = signed.body;
    delete headers.authorization;
    Object.assign(headers, signed.headers);
  }
  if (r.auth.type === "aws") {
    const signed = await awsSignatureRequest(
      u.href,
      r.method,
      headers,
      body,
      r.auth,
    );
    u.href = signed.url;
    // Query signing removes/hoists authentication headers. Object.assign alone
    // would leave old Authorization or session-token headers on the wire.
    if (r.auth.addAuthDataToQuery === true)
      for (const key of Object.keys(headers)) delete headers[key];
    Object.assign(headers, signed.headers);
  }
  if (r.auth.type === "digest") {
    const preemptive = preemptiveDigestAuthorization(
      r.auth,
      r.method,
      u.pathname + u.search,
      body || "",
    );
    if (preemptive) headers.authorization = preemptive;
  }
  if (r.auth.type === "hawk")
    headers.authorization = hawkAuthorization(
      u.href,
      r.method,
      headers,
      body,
      r.auth,
    ).header;
  if (r.auth.type === "edgegrid")
    headers.authorization = edgegridAuthorization(
      u.href,
      r.method,
      headers,
      body,
      r.auth,
    );
  if (r.auth.type === "ntlm") {
    headers.authorization = ntlmType1(r.auth);
    headers.connection = "keep-alive";
  }
  throwIfInactive(controls);
  if (configureTransport)
    r = await waitForControl(configureTransport(r, u), controls);
  if (r.redirect) validatePreparedRedirectHeaders(headers);
  if (r.redirect)
    return executePreparedRedirect(
      r,
      u,
      headers,
      body,
      controls,
      cookieSession,
      (response) =>
        captureResponseHeaderEvidence(
          response,
          response.rawHeaders,
          response.protocol,
        ),
    );
  const start = performance.now();
  const connectionBudget = deadline - performance.now();
  if (connectionBudget <= 0) throw requestTimeout();
  networkBudget?.reserve();
  const newTracker = () =>
    createHttpTimingTracker({
      url: u,
      isHttps: u.protocol === "https:",
      httpVersion: r.httpVersion || "1.1",
      viaProxy: Boolean(r.proxy),
      startAt: start,
    });
  const initialTracker = newTracker();
  const connection = await prepareConnection(
    u,
    { ...r, timeout: Math.min(r.timeout, connectionBudget) },
    headers,
    signal,
    initialTracker,
  );
  const httpVersion = connection.httpVersion || "1.1";
  let authSocket;
  const requestOnce = async (headers, expectedSocket) => {
    throwIfInactive(controls);
    const remainingTimeout = deadline - performance.now();
    if (remainingTimeout <= 0) throw requestTimeout();
    return await new Promise((resolve, reject) => {
      const tracker = expectedSocket ? newTracker() : initialTracker;
      const systemConnection = systemConnectionHeader(r, headers, httpVersion);
      if (systemConnection) headers.connection = systemConnection;
      const req = connection.client.request(
        connection.url,
        {
          method: r.method,
          headers,
          signal,
          ...connection.options,
          ...(httpVersion === "2" ? { timingTracker: tracker } : {}),
        },
        (res) => {
          tracker.markFirstByte();
          const chunks = [];
          const transportHeaders = generatedHTTP1Headers(req, headers);
          let size = 0;
          const decoder = responseContentDecoder(
            r.method,
            res.statusCode,
            res.headers["content-encoding"],
          );
          const stream = decoder ? res.pipe(decoder) : res;
          if (decoder) res.on("error", (e) => decoder.destroy(e));
          function capture(timing, fields) {
            return captureResponseHeaderEvidence(
              {
                status: res.statusCode,
                protocol: res.httpVersion || "1.1",
                statusText: res.statusMessage,
                headers: res.headers,
                ...fields,
                size,
                duration: timing.totalMs,
                timing,
                request: {
                  method: r.method,
                  url: u.href,
                  headers: { ...headers },
                  ...(transportHeaders && { transportHeaders }),
                  body: body?.toString() || "",
                },
              },
              res.rawHeaders,
              res.httpVersion,
            );
          }
          const declared = Number(res.headers["content-length"]);
          let contiguous =
            !decoder &&
            Number.isInteger(declared) &&
            declared >= 262144 &&
            declared <= 8 * 1024 * 1024;
          let streaming = false;
          function collect(c) {
            if (contiguous) {
              if (size + c.length <= declared) {
                if (!size) chunks[0] = Buffer.allocUnsafe(declared);
                c.copy(chunks[0], size);
                size += c.length;
                return;
              }
              if (size) chunks[0] = chunks[0].subarray(0, size);
              contiguous = false;
            }
            size += c.length;
            if (size > 8 * 1024 * 1024) {
              if (
                receiveLargeResponse &&
                !(
                  res.statusCode === 401 &&
                  ["digest", "ntlm"].includes(r.auth.type)
                )
              ) {
                streaming = true;
                stream.pause();
                stream.off("data", collect);
                chunks.push(c);
                async function* bytes() {
                  yield* chunks;
                  chunks.length = 0;
                  yield* stream;
                }
                receiveLargeResponse(bytes(), signal)
                  .then(
                    (length) => {
                      size = length;
                      resolve(
                        capture(tracker.finish(res.httpVersion || "1.1"), {
                          body: "",
                          bodyStreamed: true,
                        }),
                      );
                    },
                    (error) => {
                      stream.destroy();
                      res.destroy();
                      req.destroy();
                      reject(error);
                    },
                  )
                  .finally(() => clearTimeout(totalTimer));
                return;
              }
              stream.destroy(Error("响应超过 8 MiB"));
              res.destroy();
              req.destroy();
            } else chunks.push(c);
          }
          stream.on("data", collect);
          stream.on("error", (error) => {
            clearTimeout(totalTimer);
            reject(error);
          });
          stream.on("end", async () => {
            if (streaming) return;
            clearTimeout(totalTimer);
            const timing = tracker.finish(res.httpVersion || "1.1");
            const raw =
              chunks.length === 1
                ? chunks[0].subarray(0, size)
                : Buffer.concat(chunks, size);
            chunks.length = 0;
            let displayBody = raw.toString("utf8"),
              rawBodyBase64,
              codecError;
            if (isMessagePackResponseType(res.headers["content-type"])) {
              rawBodyBase64 = raw.toString("base64");
              try {
                const { decode } = await import("@msgpack/msgpack");
                displayBody = JSON.stringify(
                  decode(raw, {
                    useBigInt64: true,
                    maxStrLength: 8388608,
                    maxBinLength: 8388608,
                    maxArrayLength: 100000,
                    maxMapLength: 100000,
                    maxExtLength: 8388608,
                  }),
                  (_key, value) =>
                    typeof value === "bigint"
                      ? value.toString()
                      : value instanceof Uint8Array
                        ? {
                            type: "binary",
                            base64: Buffer.from(value).toString("base64"),
                          }
                        : value,
                  null,
                  2,
                );
              } catch (error) {
                codecError = error.message;
                displayBody = rawBodyBase64;
              }
            }
            const captured = capture(timing, {
              body: displayBody,
              rawBodyBase64,
              codecError,
            });
            captureTextPreviewBytes?.(captured, raw);
            resolve(captured);
          });
        },
      );
      if (systemConnection === false) req.removeHeader("Connection");
      tracker.attachRequest(req);
      // Keep Node's existing default range visible to ordinary requests. Set the
      // public parser cap before socket/parser binding, never the smaller native
      // extraction cap. Saturated/oversized evidence is rejected independently.
      if (httpVersion !== "2") req.maxHeadersCount = HTTP1_HEADER_PAIR_LIMIT;
      const totalTimer = setTimeout(
        () => req.destroy(requestTimeout()),
        remainingTimeout,
      );
      req.setTimeout(remainingTimeout, () => req.destroy(requestTimeout()));
      req.on("error", (error) => {
        clearTimeout(totalTimer);
        reject(error);
      });
      const sendBody = () => {
        networkBudget?.start();
        if (body) req.write(body);
        req.end();
      };
      if (r.auth.type === "ntlm")
        req.once("socket", (socket) => {
          if (expectedSocket && socket !== expectedSocket) {
            req.destroy(Error("NTLM连接已更换，拒绝重放凭据"));
            return;
          }
          authSocket = socket;
          sendBody();
        });
      else sendBody();
    });
  };
  const response = await (async () => {
    const first = await requestOnce(headers);
    if (
      r.auth.type !== "ntlm" ||
      first.status !== 401 ||
      r.auth.disableRetryRequest === true
    )
      return first;
    const challenge = parseNtlmChallenge(first.headers["www-authenticate"]);
    if (
      !authSocket ||
      authSocket.destroyed ||
      String(first.headers.connection || "").toLowerCase() === "close"
    )
      throw Error("NTLM服务器关闭连接，拒绝重放凭据");
    const authenticatedHeaders = {
      ...headers,
      authorization: ntlmType3(challenge, r.auth, headers.authorization),
    };
    try {
      throwIfInactive(controls);
      if (cookieSession) {
        await cookieSession.capture(
          u.href,
          first.headers["set-cookie"],
          controls,
        );
        const managed = await cookieSession.header(u.href, controls);
        if (managed !== null) {
          if (managed) authenticatedHeaders.cookie = managed;
          else delete authenticatedHeaders.cookie;
        }
      }
      throwIfInactive(controls);
    } catch (error) {
      if (interruptionKind(error))
        throw httpFinalizationFailure(first, error, "auth-cookie");
      throw error;
    }
    const final = await requestOnce(authenticatedHeaders, authSocket);
    final.authHandshake = {
      status: first.status,
      duration: first.duration,
      roundTrips: 2,
      protocol: "NTLMv2",
    };
    return final;
  })().finally(() => connection.cleanup());
  try {
    throwIfInactive(controls);
    if (cookieSession)
      await cookieSession.capture(
        u.href,
        response.headers["set-cookie"],
        controls,
      );
    throwIfInactive(controls);
  } catch (error) {
    if (interruptionKind(error))
      throw httpFinalizationFailure(
        response,
        error,
        cookieSession ? "cookie-capture" : "response-finalization",
      );
    // Ordinary persistence errors remain warnings, but cannot mask an abort
    // that arrived during the same filesystem operation.
    try {
      throwIfInactive(controls);
    } catch (interruption) {
      throw httpFinalizationFailure(response, interruption);
    }
    response.cookieError = "Cookie保存失败：" + error.message;
  }
  if (
    r.auth.type === "digest" &&
    response.status === 401 &&
    digestPolicy?.retry !== false
  ) {
    throwIfInactive(controls);
    const authorization = digestAuthorization(
      response.headers["www-authenticate"],
      r.auth,
      r.method,
      u.pathname + u.search,
      body || "",
    );
    if (authorization === null) return response;
    const authenticated = await executeRequestWithinDeadline(
      {
        ...r,
        auth: { type: "none" },
        headers: [
          ...r.headers.filter(
            (header) => header.key.toLowerCase() !== "authorization",
          ),
          { key: "Authorization", value: authorization, enabled: true },
        ],
      },
      signal,
      cookieSession,
      deadline,
      { body, contentType: headers["content-type"] },
      undefined,
      undefined, // The first attempt already resolved the transport.
      captureTextPreviewBytes,
      receiveLargeResponse,
    ).catch((error) => {
      // Retain newer evidence (e.g. final 200 capture) before consulting controls.
      if (readHttpFinalizationFailure(error)) throw error;
      if (interruptionKind(error))
        throw httpFinalizationFailure(response, error, "auth-cookie");
      // Native transport AbortErrors are not our branded interruptions. Use the
      // actual controls, never an arbitrary error.code/response, to classify.
      try {
        throwIfInactive(controls);
      } catch (interruption) {
        throw httpFinalizationFailure(response, interruption, "auth-cookie");
      }
      throw error;
    });
    authenticated.authHandshake = {
      status: response.status,
      duration: response.duration,
    };
    return authenticated;
  }
  return response;
}
