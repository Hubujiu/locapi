import { expect, test } from "nsh/test";
import { launchOrigin } from "./launch-origin.ts";

test("only the launched loopback service receives a WebView grant", () => {
  const fragment = "/#token=" + "a".repeat(64);
  const origin = "http://127.0.0.1:49152";
  expect(launchOrigin(origin + fragment)).toBe(origin);
  for (const input of [
    undefined,
    origin,
    origin + fragment + "\n",
    "http://127.0.0.1:0" + fragment,
    "http://127.0.0.1:65536" + fragment,
    "http://127.0.0.1:1234@elsewhere.invalid" + fragment,
    "https://127.0.0.1:49152" + fragment,
    "http://localhost:49152" + fragment,
    origin + "/other" + fragment,
  ])
    expect(launchOrigin(input)).toBe(undefined);
});
