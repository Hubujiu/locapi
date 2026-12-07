import { multipartPartMedia } from "./multipart-part-media.mjs";

export function encodeMultipartBody(form, boundary) {
  const chunks = [];
  for (const field of form) {
    if (field.enabled === false) continue;
    if (field.requiresFile)
      throw Error("请重新选择导入的文件: " + field.filename);
    const name = String(field.key).replace(/["\r\n]/g, "");
    const filename =
      field.type === "file"
        ? String(field.filename || "file").replace(/["\r\n]/g, "")
        : "";
    const media = multipartPartMedia(field, Boolean(filename));
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"${filename ? `; filename="${filename}"` : ""}\r\n${media === undefined ? "" : "Content-Type: " + media + "\r\n"}\r\n`,
      ),
      filename
        ? Buffer.from(field.value || "", "base64")
        : Buffer.from(String(field.value ?? "")),
      Buffer.from("\r\n"),
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(chunks);
}
