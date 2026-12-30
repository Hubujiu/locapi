import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import net from "node:net";
import { once } from "node:events";
import { throwIfInactive, waitForControl } from "./request-control.mjs";

const unbracketHost = (host) => host.replace(/^\[|\]$/g, "");
function proxyOptions(request) {
  const proxy = new URL(request.proxy);
  if (!["http:", "https:"].includes(proxy.protocol))
    throw Error("仅支持 HTTP/HTTPS 代理");
  const headers = {};
  if (proxy.username || proxy.password)
    headers["Proxy-Authorization"] =
      "Basic " +
      Buffer.from(
        decodeURIComponent(proxy.username) +
          ":" +
          decodeURIComponent(proxy.password),
      ).toString("base64");
  proxy.username = "";
  proxy.password = "";
  const host = unbracketHost(proxy.hostname);
  return {
    proxy,
    headers,
    transport: proxy.protocol === "https:" ? https : http,
    tlsOptions: {
      rejectUnauthorized: true,
      servername: net.isIP(host) ? "" : host,
      ...(request.tls?.proxyCa ? { ca: request.tls.proxyCa } : {}),
    },
  };
}
async function openProxyTunnel(target, request, signal) {
  const { proxy, headers, transport, tlsOptions } = proxyOptions(request);
  const authority =
    target.hostname +
    ":" +
    (target.port || (target.protocol === "https:" ? "443" : "80"));
  return new Promise((resolve, reject) => {
    const connection = transport.request(proxy, {
      ...tlsOptions,
      method: "CONNECT",
      path: authority,
      headers: { Host: authority, ...headers },
      signal,
    });
    const timeout = setTimeout(
      () => connection.destroy(Error("代理连接超时")),
      request.timeout,
    );
    connection.once("connect", (response, socket, head) => {
      clearTimeout(timeout);
      if (response.statusCode !== 200) {
        socket.destroy();
        reject(Error("代理 CONNECT 失败: " + response.statusCode));
        return;
      }
      if (head.length) socket.unshift(head);
      resolve(socket);
    });
    connection.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    connection.end();
  });
}

function http2Connection(target, tlsOptions, tunnel, negotiatedSocket) {
  // No HTTP/2 session is needed for opening a local workspace.
  const http2 = process.getBuiltinModule("node:http2");
  let session,
    transportSocket = negotiatedSocket;
  return {
    httpVersion: "2",
    url: target,
    options: {},
    cleanup: () => {
      session?.destroy();
      transportSocket?.destroy();
      tunnel?.destroy();
    },
    client: {
      request(url, options, callback) {
        const headers = { ...options.headers };
        const authority = headers.host || target.host;
        delete headers.host;
        for (const name of Object.keys(headers))
          if (name.startsWith(":"))
            throw Error("请使用URL和方法字段设置HTTP/2伪头");
        const host = unbracketHost(target.hostname);
        if (tunnel)
          transportSocket =
            target.protocol === "https:"
              ? tls.connect({
                  ...tlsOptions,
                  socket: tunnel,
                  host,
                  servername: net.isIP(host) ? "" : host,
                  ALPNProtocols: ["h2"],
                })
              : tunnel;
        session = http2.connect(target.origin, {
          ...tlsOptions,
          servername: net.isIP(host) ? undefined : host,
          ...(transportSocket
            ? { createConnection: () => transportSocket }
            : {}),
        });
        options.timingTracker?.attachSocket(
          transportSocket || session.socket,
          false,
        );
        let stream,
          responded = false;
        session.on("error", (error) => stream?.destroy(error));
        try {
          stream = session.request(
            {
              ...headers,
              ":method": options.method,
              ":path": options.path ?? target.pathname + target.search,
              ":authority": authority,
            },
            { endStream: false, signal: options.signal },
          );
        } catch (error) {
          session.destroy();
          throw error;
        }
        stream.once("response", (responseHeaders, _flags, rawHeaders) => {
          stream.rawHeaders = rawHeaders;
          responded = true;
          stream.statusCode = Number(responseHeaders[":status"]);
          stream.statusMessage = "";
          stream.httpVersion = "2.0";
          stream.headers = Object.fromEntries(
            Object.entries(responseHeaders).filter(
              ([key]) => !key.startsWith(":"),
            ),
          );
          callback(stream);
        });
        stream.once("close", () => {
          if (!responded)
            stream.emit("error", Error("HTTP/2连接在返回响应前关闭"));
        });
        return stream;
      },
    },
  };
}
// Negotiate on the socket that carries the request. No probe request, replay,
// or second TLS connection is needed, including inside a CONNECT tunnel.
async function negotiateHTTPS(target, request, tlsOptions, signal, tracker) {
  const deadline = performance.now() + request.timeout;
  const host = unbracketHost(target.hostname);
  const tunnel = request.proxy
    ? await openProxyTunnel(target, request, signal)
    : undefined;
  let socket;
  try {
    throwIfInactive({ signal, deadline });
    socket = tls.connect({
      ...tlsOptions,
      ...(tunnel ? { socket: tunnel } : { port: Number(target.port || 443) }),
      host,
      servername: net.isIP(host) ? "" : host,
      ALPNProtocols: ["h2", "http/1.1"],
    });
    tracker?.attachSocket(socket);
    await waitForControl(once(socket, "secureConnect"), { signal, deadline });
    if (socket.alpnProtocol === "h2")
      return http2Connection(target, tlsOptions, undefined, socket);
    const agent = new https.Agent({ keepAlive: false });
    agent.createConnection = () => socket;
    return {
      httpVersion: "1.1",
      client: https,
      url: target,
      options: { ...tlsOptions, agent },
      cleanup: () => {
        agent.destroy();
        socket.destroy();
        tunnel?.destroy();
      },
    };
  } catch (error) {
    socket?.destroy();
    tunnel?.destroy();
    throw error;
  }
}

export async function prepareConnection(
  target,
  request,
  headers,
  signal,
  tracker,
) {
  const certificates = request.tls || {};
  const tlsOptions = {
    rejectUnauthorized: true,
    ...(certificates.ca ? { ca: certificates.ca } : {}),
    ...(Buffer.isBuffer(certificates.pfx) ? { pfx: certificates.pfx } : {}),
    ...(certificates.cert ? { cert: certificates.cert } : {}),
    ...(certificates.key ? { key: certificates.key } : {}),
    ...(certificates.passphrase ? { passphrase: certificates.passphrase } : {}),
  };
  if (request.httpVersion === "auto") {
    // Keep explicit connection-specific headers and connection-bound auth on
    // HTTP/1.1. For cleartext Auto, never assume HTTP/2 prior knowledge.
    const requiresHTTP1 =
      request.auth?.type === "ntlm" ||
      [
        "connection",
        "keep-alive",
        "proxy-connection",
        "upgrade",
        "transfer-encoding",
      ].some((key) => Object.hasOwn(headers, key)) ||
      (headers.te !== undefined && headers.te !== "trailers");
    if (target.protocol === "https:" && !requiresHTTP1)
      return negotiateHTTPS(target, request, tlsOptions, signal, tracker);
    request = { ...request, httpVersion: "1.1" };
  }
  if (request.auth?.type === "ntlm") {
    if (request.httpVersion !== "1.1") throw Error("NTLM仅支持HTTP/1.1");
    if (request.proxy) throw Error("NTLM暂不支持代理连接");
    const client = target.protocol === "https:" ? https : http;
    const agent = new client.Agent({
      keepAlive: true,
      maxSockets: 1,
      maxFreeSockets: 1,
    });
    return {
      client,
      url: target,
      options: { ...tlsOptions, agent },
      cleanup: () => agent.destroy(),
    };
  }
  if (request.httpVersion === "2") {
    const tunnel = request.proxy
      ? await openProxyTunnel(target, request, signal)
      : undefined;
    return http2Connection(target, tlsOptions, tunnel);
  }
  if (!request.proxy)
    return {
      client: target.protocol === "https:" ? https : http,
      url: target,
      options: tlsOptions,
      cleanup: () => {},
    };
  const proxy = proxyOptions(request);
  if (target.protocol === "http:") {
    // Absolute-form excludes fragments. Clone to retain the saved URL and exact
    // serialized path/query, including encoded hashes and an empty query marker.
    const requestTarget = new URL(target.href);
    requestTarget.hash = "";
    return {
      client: proxy.transport,
      url: proxy.proxy,
      options: {
        ...proxy.tlsOptions,
        path: requestTarget.href,
        headers: {
          ...headers,
          host: headers.host || target.host,
          ...proxy.headers,
        },
      },
      cleanup: () => {},
    };
  }
  const socket = await openProxyTunnel(target, request, signal),
    agent = new https.Agent({ keepAlive: false });
  const host = unbracketHost(target.hostname);
  agent.createConnection = (options) =>
    tls.connect({
      ...options,
      ...tlsOptions,
      socket,
      host,
      servername: net.isIP(host) ? "" : host,
    });
  return {
    client: https,
    url: target,
    options: { ...tlsOptions, agent },
    cleanup: () => {
      agent.destroy();
      socket.destroy();
    },
  };
}
