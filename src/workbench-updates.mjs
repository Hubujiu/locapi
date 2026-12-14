import { checkedProductVersion } from "./shared/product-version.js";

const endpoint = "https://api.github.com/repos/Hubujiu/locapi/releases/latest";

export async function latestRelease(request = fetch) {
  const reply = await request(endpoint, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "Locapi" },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (reply.status === 404) return { version: null };
  if (!reply.ok) throw Error("Release lookup failed");
  const { tag_name, draft, prerelease } = await reply.json();
  if (
    draft ||
    prerelease ||
    typeof tag_name !== "string" ||
    !tag_name.startsWith("v") ||
    !checkedProductVersion(tag_name.slice(1))
  )
    throw Error("Invalid release");
  return { version: tag_name.slice(1) };
}
