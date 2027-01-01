import net from "node:net";

const round2 = (value) => Math.round(Math.max(0, value) * 100) / 100;
const unbracketHost = (host) => String(host || "").replace(/^\[|\]$/g, "");

export function createHttpTimingTracker({
  url,
  isHttps = false,
  httpVersion = "1.1",
  viaProxy = false,
  startAt = performance.now(),
} = {}) {
  const host =
    typeof url === "string"
      ? (() => {
          try {
            return unbracketHost(new URL(url).hostname);
          } catch {
            return "";
          }
        })()
      : unbracketHost(url?.hostname);
  const isIpLiteral = host ? net.isIP(host) !== 0 : false;
  let socketAssignedAt;
  let lookupAt;
  let connectAt;
  let tlsAt;
  let requestSentAt;
  let firstByteAt;
  let reusedConnection = false;
  let socketAttached = false;

  const attachSocket = (socket, reused = false) => {
    if (!socket || socketAttached) return;
    socketAttached = true;
    socketAssignedAt = performance.now();
    const alreadyConnected =
      reused === true ||
      (!socket.connecting &&
        Boolean(
          socket.remoteAddress || (isHttps && socket.authorized !== undefined),
        ));
    if (alreadyConnected) {
      reusedConnection = true;
      return;
    }
    socket.once("lookup", () => {
      if (lookupAt === undefined) lookupAt = performance.now();
    });
    socket.once("connect", () => {
      if (connectAt === undefined) connectAt = performance.now();
    });
    if (isHttps) {
      socket.once("secureConnect", () => {
        if (tlsAt === undefined) tlsAt = performance.now();
      });
    }
  };

  return {
    attachRequest(req) {
      if (!req || typeof req.once !== "function") return;
      if (req.socket) {
        attachSocket(req.socket, req.reusedSocket === true);
      } else {
        req.once("socket", (socket) => {
          attachSocket(socket, req.reusedSocket === true);
        });
      }
      req.once("finish", () => {
        if (requestSentAt === undefined) requestSentAt = performance.now();
      });
    },
    attachSocket,
    markFirstByte() {
      if (firstByteAt === undefined) firstByteAt = performance.now();
    },
    finish(protocol = httpVersion) {
      const endAt = performance.now();
      const totalMs = round2(endAt - startAt);
      const effectiveFirstByte = firstByteAt ?? endAt;
      const baseAt = socketAssignedAt ?? startAt;

      let dns;
      if (reusedConnection) {
        dns = { status: "reused", durationMs: null };
      } else if (lookupAt !== undefined) {
        dns = { status: "measured", durationMs: round2(lookupAt - baseAt) };
      } else if (isIpLiteral) {
        dns = {
          status: "not_applicable",
          durationMs: null,
          reason: "ip_literal",
        };
      } else {
        dns = { status: "unavailable", durationMs: null };
      }

      const connectOrigin = lookupAt ?? baseAt;
      let connect;
      if (reusedConnection) {
        connect = { status: "reused", durationMs: null };
      } else if (connectAt !== undefined) {
        connect = {
          status: "measured",
          durationMs: round2(connectAt - connectOrigin),
        };
      } else {
        connect = { status: "unavailable", durationMs: null };
      }

      const tlsOrigin = connectAt ?? lookupAt ?? baseAt;
      let tls;
      if (!isHttps) {
        tls = { status: "not_applicable", durationMs: null, reason: "no_tls" };
      } else if (reusedConnection) {
        tls = { status: "reused", durationMs: null };
      } else if (tlsAt !== undefined) {
        tls = { status: "measured", durationMs: round2(tlsAt - tlsOrigin) };
      } else {
        tls = { status: "unavailable", durationMs: null };
      }

      const readyAt = reusedConnection
        ? baseAt
        : (tlsAt ?? connectAt ?? lookupAt ?? baseAt);
      const ttfbStart =
        requestSentAt !== undefined &&
        requestSentAt >= readyAt &&
        requestSentAt <= effectiveFirstByte
          ? requestSentAt
          : readyAt;
      const ttfb = {
        status: "measured",
        durationMs: round2(effectiveFirstByte - ttfbStart),
      };
      const download = {
        status: "measured",
        durationMs: round2(endAt - effectiveFirstByte),
      };

      return {
        totalMs,
        reusedConnection,
        protocol: String(protocol || httpVersion),
        tlsUsed: Boolean(isHttps),
        ...(viaProxy ? { viaProxy: true } : {}),
        phases: {
          dns,
          connect,
          tls,
          ttfb,
          download,
        },
      };
    },
  };
}
