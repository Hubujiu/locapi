import { jsonPathSegments } from "../json-path.mjs";
import { wireEventData } from "./protocol-tab-model.js";

export const SSE_AGGREGATE_FORMATS = Object.freeze([
  { value: "raw", label: "原始数据" },
  { value: "openai", label: "OpenAI 格式" },
  { value: "gemini", label: "Gemini 格式" },
  { value: "claude", label: "Claude 格式" },
  { value: "deepseek", label: "DeepSeek 格式" },
  { value: "doubao", label: "豆包 格式" },
  { value: "kimi", label: "KIMI 格式" },
  { value: "ollama_generate", label: "Ollama-Generate" },
  { value: "ollama_chat", label: "Ollama-Chat" },
  { value: "path", label: "自定义JSONPath提取" },
  { value: "ollama", label: "Ollama 自动识别" },
]);

function eventNameOf(entry) {
  return String(entry?.sse?.event || entry?.event || "message");
}

function eventDataOf(entry) {
  if (typeof entry === "string") return entry;
  return String(wireEventData(entry) ?? "");
}

function parseJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function readValueAtPath(value, segments) {
  let current = value;
  for (const segment of segments) {
    if (
      !current ||
      typeof current !== "object" ||
      !Object.hasOwn(current, segment)
    )
      return "";
    current = current[segment];
  }
  return typeof current === "string" ? current : "";
}

function describeErrorPayload(payload, fallbackRaw) {
  if (typeof payload === "string" && payload.trim()) {
    return { message: payload.trim(), code: undefined };
  }
  if (payload && typeof payload === "object") {
    const err =
      payload.error && typeof payload.error === "object"
        ? payload.error
        : typeof payload.error === "string"
          ? { message: payload.error }
          : payload;
    const message =
      typeof err.message === "string" && err.message.trim()
        ? err.message.trim()
        : typeof err.error === "string" && err.error.trim()
          ? err.error.trim()
          : fallbackRaw.trim() || "流式响应错误";
    const code = err.type ?? err.status ?? err.code;
    return { message, code };
  }
  return { message: fallbackRaw.trim() || "流式响应错误", code: undefined };
}

function pushError(errors, entry, eventName, payload, raw) {
  const { message, code } = describeErrorPayload(payload, raw);
  errors.push({
    eventId: entry?.id ?? entry?.sse?.id ?? "",
    eventName,
    message: code ? `${code}: ${message}` : message,
    ...(code !== undefined ? { code } : {}),
    raw,
  });
}

function processOpenAIFrame(entry, eventName, raw, state) {
  const trimmed = raw.trim();
  if (!trimmed) return;
  if (trimmed === "[DONE]") {
    state.done = true;
    if (!state.finishReason) state.finishReason = "done";
    return;
  }
  const parsed = parseJSON(trimmed);
  if (parsed === undefined) {
    if (eventName === "error")
      pushError(state.errors, entry, eventName, trimmed, raw);
    return;
  }
  if (
    eventName === "error" ||
    parsed?.type === "error" ||
    parsed?.type === "response.failed" ||
    parsed?.error
  ) {
    pushError(
      state.errors,
      entry,
      eventName,
      parsed?.response?.error ?? parsed,
      raw,
    );
    return;
  }
  // OpenAI Responses API events
  if (
    parsed?.type === "response.output_text.delta" &&
    typeof parsed.delta === "string"
  ) {
    state.chunks.push(parsed.delta);
    if (parsed.delta) state.matchedChunks++;
    return;
  }
  if (
    parsed?.type === "response.completed" ||
    eventName === "response.completed"
  ) {
    state.done = true;
    state.finishReason =
      parsed?.response?.status || state.finishReason || "completed";
    return;
  }
  // Chat Completions & legacy Completions
  if (Array.isArray(parsed?.choices) && parsed.choices.length > 0) {
    const choice = parsed.choices[0];
    if (typeof choice?.delta?.content === "string") {
      state.chunks.push(choice.delta.content);
      if (choice.delta.content) state.matchedChunks++;
    } else if (typeof choice?.text === "string") {
      state.chunks.push(choice.text);
      if (choice.text) state.matchedChunks++;
    }
    if (typeof choice?.finish_reason === "string" && choice.finish_reason) {
      state.done = true;
      state.finishReason = choice.finish_reason;
    }
  }
}

function processGeminiChunk(entry, eventName, chunk, raw, state) {
  if (!chunk || typeof chunk !== "object") return;
  if (chunk.error) {
    pushError(state.errors, entry, eventName, chunk, raw);
    return;
  }
  if (chunk.promptFeedback?.blockReason) {
    pushError(
      state.errors,
      entry,
      eventName,
      {
        error: {
          code: chunk.promptFeedback.blockReason,
          message:
            chunk.promptFeedback.blockReasonMessage ||
            `请求被安全策略拦截 (${chunk.promptFeedback.blockReason})`,
        },
      },
      raw,
    );
  }
  const candidates = Array.isArray(chunk.candidates) ? chunk.candidates : [];
  if (candidates.length > 0) {
    const candidate = candidates[0];
    const parts = Array.isArray(candidate?.content?.parts)
      ? candidate.content.parts
      : [];
    let added = false;
    for (const part of parts) {
      if (part?.thought === true) continue;
      if (typeof part?.text === "string") {
        state.chunks.push(part.text);
        if (part.text) added = true;
      }
    }
    if (added) state.matchedChunks++;
    if (
      typeof candidate?.finishReason === "string" &&
      candidate.finishReason &&
      candidate.finishReason !== "FINISH_REASON_UNSPECIFIED"
    ) {
      state.done = true;
      state.finishReason = candidate.finishReason;
    }
  }
}

function processGeminiFrame(entry, eventName, raw, state) {
  const trimmed = raw.trim();
  if (!trimmed) return;
  if (trimmed === "[DONE]") {
    state.done = true;
    if (!state.finishReason) state.finishReason = "done";
    return;
  }
  const parsed = parseJSON(trimmed);
  if (parsed === undefined) {
    if (eventName === "error")
      pushError(state.errors, entry, eventName, trimmed, raw);
    return;
  }
  if (eventName === "error") {
    pushError(state.errors, entry, eventName, parsed, raw);
    return;
  }
  if (Array.isArray(parsed)) {
    for (const item of parsed)
      processGeminiChunk(entry, eventName, item, raw, state);
  } else {
    processGeminiChunk(entry, eventName, parsed, raw, state);
  }
}

function processClaudeFrame(entry, eventName, raw, state) {
  const trimmed = raw.trim();
  if (!trimmed) return;
  const parsed = parseJSON(trimmed);
  if (parsed === undefined) {
    if (eventName === "error")
      pushError(state.errors, entry, eventName, trimmed, raw);
    return;
  }
  const kind = String(parsed?.type || eventName);
  if (kind === "error" || eventName === "error" || parsed?.error) {
    pushError(state.errors, entry, eventName, parsed, raw);
    return;
  }
  if (kind === "content_block_delta") {
    if (
      parsed?.delta?.type === "text_delta" &&
      typeof parsed.delta.text === "string"
    ) {
      state.chunks.push(parsed.delta.text);
      if (parsed.delta.text) state.matchedChunks++;
    }
    return;
  }
  if (kind === "content_block_start") {
    if (
      parsed?.content_block?.type === "text" &&
      typeof parsed.content_block.text === "string" &&
      parsed.content_block.text.length > 0
    ) {
      state.chunks.push(parsed.content_block.text);
      state.matchedChunks++;
    }
    return;
  }
  if (kind === "message_delta") {
    if (
      typeof parsed?.delta?.stop_reason === "string" &&
      parsed.delta.stop_reason
    ) {
      state.finishReason = parsed.delta.stop_reason;
    }
    return;
  }
  if (kind === "message_stop") {
    state.done = true;
    if (!state.finishReason) state.finishReason = "message_stop";
  }
}

function processOllamaFrame(entry, eventName, raw, state, format) {
  const trimmed = raw.trim();
  if (!trimmed) return;
  const parsed = parseJSON(trimmed);
  if (parsed === undefined) {
    if (eventName === "error")
      pushError(state.errors, entry, eventName, trimmed, raw);
    return;
  }
  if (eventName === "error" || parsed?.error) {
    pushError(state.errors, entry, eventName, parsed, raw);
    return;
  }
  if (
    format !== "ollama_generate" &&
    typeof parsed?.message?.content === "string"
  ) {
    state.chunks.push(parsed.message.content);
    if (parsed.message.content) state.matchedChunks++;
  } else if (format !== "ollama_chat" && typeof parsed?.response === "string") {
    state.chunks.push(parsed.response);
    if (parsed.response) state.matchedChunks++;
  }
  if (parsed?.done === true) {
    state.done = true;
    state.finishReason =
      typeof parsed.done_reason === "string" && parsed.done_reason
        ? parsed.done_reason
        : state.finishReason || "done";
  }
}

export function aggregateSSEEvents(events, { format = "raw", path = "" } = {}) {
  const list = Array.isArray(events) ? events : [];
  if (format === "raw") {
    const text = list.map(eventDataOf).join("");
    return {
      text,
      matchedChunks: list.length,
      done: false,
      finishReason: "",
      errors: [],
      pathError: "",
    };
  }

  if (format === "path") {
    const trimmedPath = String(path || "").trim();
    if (!trimmedPath) {
      return {
        text: "",
        matchedChunks: 0,
        done: false,
        finishReason: "",
        errors: [],
        pathError: "请输入要提取的 JSON 路径",
      };
    }
    let segments;
    try {
      segments = jsonPathSegments(trimmedPath);
    } catch {
      return {
        text: "",
        matchedChunks: 0,
        done: false,
        finishReason: "",
        errors: [],
        pathError: "请输入有效的 JSON 路径",
      };
    }
    const chunks = [];
    let matchedChunks = 0;
    for (const entry of list) {
      const parsed = parseJSON(eventDataOf(entry));
      if (parsed === undefined) continue;
      const value = readValueAtPath(parsed, segments);
      if (value) {
        chunks.push(value);
        matchedChunks++;
      }
    }
    return {
      text: chunks.join(""),
      matchedChunks,
      done: false,
      finishReason: "",
      errors: [],
      pathError: "",
    };
  }

  const state = {
    chunks: [],
    matchedChunks: 0,
    done: false,
    finishReason: "",
    errors: [],
  };

  for (const entry of list) {
    const eventName = eventNameOf(entry);
    const raw = eventDataOf(entry);
    if (
      format === "openai" ||
      format === "deepseek" ||
      format === "doubao" ||
      format === "kimi"
    )
      processOpenAIFrame(entry, eventName, raw, state);
    else if (format === "gemini")
      processGeminiFrame(entry, eventName, raw, state);
    else if (format === "claude")
      processClaudeFrame(entry, eventName, raw, state);
    else if (
      format === "ollama" ||
      format === "ollama_generate" ||
      format === "ollama_chat"
    )
      processOllamaFrame(entry, eventName, raw, state, format);
  }

  return {
    text: state.chunks.join(""),
    matchedChunks: state.matchedChunks,
    done: state.done,
    finishReason: state.finishReason,
    errors: state.errors,
    pathError: "",
  };
}
