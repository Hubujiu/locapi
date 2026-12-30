import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";

// Only the native host can redeem a handle, through its system save dialog.
export function responseDownloads() {
  const files = new Map();
  let closed = false;
  async function discard(token) {
    const item = files.get(token);
    if (!item) return;
    files.delete(token);
    clearTimeout(item.timer);
    await rm(item.dir, { recursive: true, force: true, maxRetries: 3 });
  }
  return {
    async receive(source, signal) {
      if (closed || files.size >= 8) throw Error("大响应临时文件数量已达上限");
      const token = randomUUID();
      const dir = await mkdtemp(path.join(tmpdir(), "locapi-response-"));
      const file = path.join(dir, "body");
      const item = { dir, file };
      let size = 0,
        preview = Buffer.alloc(0);
      try {
        if (closed || files.size >= 8) throw Error("无法创建更多临时响应");
        files.set(token, item);
        async function* bounded() {
          for await (const chunk of source) {
            size += chunk.length;
            if (size > 128 * 1024 * 1024) throw Error("响应超过 128 MiB");
            if (preview.length < 4096)
              preview = Buffer.concat([
                preview,
                chunk.subarray(0, 4096 - preview.length),
              ]);
            yield chunk;
          }
        }
        await pipeline(
          bounded(),
          createWriteStream(file, { flags: "wx", mode: 0o600 }),
          { signal },
        );
        if (closed) throw Error("窗口已关闭");
        item.timer = setTimeout(
          () => discard(token).catch(() => {}),
          30 * 60 * 1000,
        ).unref();
        return {
          downloadToken: token,
          size,
          downloadPreview: preview.toString("utf8"),
        };
      } catch (error) {
        files.delete(token);
        await rm(dir, { recursive: true, force: true, maxRetries: 3 });
        throw error;
      }
    },
    open(token) {
      const entry = files.get(token);
      if (!entry?.timer) throw Error("响应文件已过期，请重新发送请求");
      return createReadStream(entry.file);
    },
    async close() {
      closed = true;
      await Promise.all([...files.keys()].map(discard));
    },
  };
}
