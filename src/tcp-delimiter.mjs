// Pure bounded byte matching; no transport, timers, script engine or I/O.
export function normalizeTCPDelimiter(value) {
  if (typeof value !== "string" || !/^(?:[0-9a-fA-F]{2}){1,64}$/.test(value))
    throw Error("TCP 结束标记须为1至64字节的完整十六进制文本");
  return value.toLowerCase();
}

export function createTCPDelimiterMatcher(value) {
  const delimiter = Buffer.from(normalizeTCPDelimiter(value), "hex"),
    prefix = new Uint8Array(delimiter.length),
    received = Buffer.alloc(1048576);
  for (let i = 1, j = 0; i < delimiter.length; i++) {
    while (j && delimiter[i] !== delimiter[j]) j = prefix[j - 1];
    if (delimiter[i] === delimiter[j]) j++;
    prefix[i] = j;
  }
  let total = 0,
    matchedPrefix = 0,
    frameSize;
  return {
    push(chunk) {
      if (frameSize !== undefined) throw Error("TCP 结束标记已经匹配");
      if (!Buffer.isBuffer(chunk)) throw Error("TCP 响应分块须为字节");
      if (total + chunk.length > 1048576) throw Error("TCP 响应超过 1 MiB");
      const offset = total;
      received.set(chunk, offset);
      total += chunk.length;
      for (let i = offset; i < total; i++) {
        while (matchedPrefix && received[i] !== delimiter[matchedPrefix])
          matchedPrefix = prefix[matchedPrefix - 1];
        if (received[i] === delimiter[matchedPrefix]) matchedPrefix++;
        if (matchedPrefix === delimiter.length) {
          frameSize = i + 1;
          break;
        }
      }
      return frameSize !== undefined;
    },
    snapshot() {
      const end = frameSize ?? total;
      return {
        matched: frameSize !== undefined,
        frame: Buffer.from(received.subarray(0, end)),
        trailing: Buffer.from(received.subarray(end, total)),
      };
    },
  };
}

export function isLengthFrame(completion) {
  return completion === "length-prefix" || completion === "fixed-length";
}

export function normalizeFrameBytes(completion, value) {
  const limit = completion === "length-prefix" ? 4 : 1048576;
  if (
    !isLengthFrame(completion) ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > limit
  )
    throw Error("TCP 报文或包头字节长度无效");
  return value;
}

// The prefix is a big-endian, unsigned body length. Keep the prefix in the
// raw response just as the delimiter stays in a delimiter-terminated frame.
function expectedLength(definition, data) {
  const bytes = normalizeFrameBytes(
    definition.completion,
    definition.frameBytes,
  );
  if (definition.completion === "fixed-length") return bytes;
  if (data.length < bytes) return undefined;
  const length = bytes + data.readUIntBE(0, bytes);
  if (length > 1048576) throw Error("TCP 响应超过 1 MiB");
  return length;
}

export function createTCPLengthMatcher(definition) {
  const received = Buffer.alloc(1048576);
  let total = 0,
    end;
  return {
    push(chunk) {
      if (end !== undefined) throw Error("TCP 报文已完整接收");
      if (!Buffer.isBuffer(chunk)) throw Error("TCP 响应分块须为字节");
      if (total + chunk.length > received.length)
        throw Error("TCP 响应超过 1 MiB");
      received.set(chunk, total);
      total += chunk.length;
      const size = expectedLength(definition, received.subarray(0, total));
      if (size !== undefined && total >= size) end = size;
      return end !== undefined;
    },
    snapshot() {
      return {
        matched: end !== undefined,
        frame: Buffer.from(received.subarray(0, end ?? total)),
        trailing: Buffer.from(received.subarray(end ?? total, total)),
      };
    },
  };
}

// Shared data-only evidence check. It cannot create or repair a historical record.
export function validateTCPDelimiterEvidence(definition, result) {
  if (definition?.completion !== "delimiter")
    throw Error("TCP 结束标记证据无效");
  return validateTCPFrameEvidence(definition, result);
}
export function validateTCPFrameEvidence(definition, result) {
  const fail = () => {
    throw Error("TCP 结束标记证据无效");
  };
  const framing = result?.framing;
  if (
    (definition?.completion !== "delimiter" &&
      !isLengthFrame(definition?.completion)) ||
    !framing ||
    typeof framing !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(framing)) ||
    Object.keys(framing).sort().join(",") !==
      "matched,trailingBase64,trailingSize" ||
    typeof framing.matched !== "boolean" ||
    typeof result.partial !== "boolean" ||
    typeof result.timedOut !== "boolean"
  )
    fail();
  const decode = (value, size) => {
    if (
      typeof value !== "string" ||
      value.length > 1400000 ||
      !Number.isInteger(size) ||
      size < 0 ||
      size > 1048576
    )
      fail();
    const bytes = Buffer.from(value, "base64");
    if (bytes.length !== size || bytes.toString("base64") !== value) fail();
    return bytes;
  };
  const frame = decode(result.base64, result.size),
    tail = decode(framing.trailingBase64, framing.trailingSize);
  if (frame.length + tail.length > 1048576) fail();
  if (isLengthFrame(definition.completion)) {
    const length = expectedLength(definition, frame);
    if (framing.matched) {
      if (length !== frame.length || result.partial || result.timedOut) fail();
    } else if (
      (length !== undefined && frame.length >= length) ||
      tail.length ||
      !result.partial
    )
      fail();
    return true;
  }
  const delimiter = Buffer.from(
      normalizeTCPDelimiter(definition.delimiterHex),
      "hex",
    ),
    position = frame.indexOf(delimiter);
  if (framing.matched) {
    if (
      position < 0 ||
      position + delimiter.length !== frame.length ||
      result.partial ||
      result.timedOut
    )
      fail();
  } else if (position !== -1 || tail.length || !result.partial) fail();
  return true;
}
