import { once } from "node:events";
import { createServer } from "node:net";

// NSH otherwise replaces the development session already using the port.
export async function devArgs(preview = false, entry = "Preview.tsx") {
  const host = "127.0.0.1";
  const port = preview ? 8791 : 8790;
  const probe = createServer();
  try {
    probe.listen({ host, port });
    await once(probe, "listening");
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    throw new Error(
      `端口 ${port} 已被占用。请检查现有的${preview ? "组件预览" : "工作台"}窗口，当前会话已保留。`,
    );
  } finally {
    if (probe.listening) await new Promise((resolve) => probe.close(resolve));
  }
  return [
    "dev",
    preview ? entry : "App.tsx",
    "--host",
    host,
    "--port",
    String(port),
  ];
}
