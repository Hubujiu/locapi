import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { awsSignatureRequest } from "../src/aws-signature.mjs";
import { asapAuthorization } from "../src/asap-auth.mjs";
import { edgegridAuthorization } from "../src/edgegrid-auth.mjs";

test("S3 query signing enforces byte limits on final URL and credentials, and counts duplicate pairs", async () => {
  const auth = {
    addAuthDataToQuery: true,
    accessKey: "fixture",
    secretKey: "sample",
    region: "us-east-1",
    service: "s3",
    signingDate: "2013-05-24T00:00:00Z",
  };
  const base = "https://fixture.example/object?";
  const sign = (query, patch = {}) =>
    awsSignatureRequest(base + query, "GET", {}, null, { ...auth, ...patch });
  const input = Array(10000).fill("tag=x").join("&");
  assert.equal(
    new URL((await sign(input)).url).searchParams.getAll("tag").length,
    10000,
  );
  await assert.rejects(sign(input + "&tag=x"), /参数过多/);
  await sign("q=x", { secretKey: "é".repeat(32768) });
  await assert.rejects(
    sign("q=x", { secretKey: "é".repeat(32768) + "a" }),
    /有效凭据/,
  );
  const overhead = Buffer.byteLength((await sign("q=")).url);
  const atLimit = "x".repeat(1024 * 1024 - overhead);
  assert.equal(
    Buffer.byteLength((await sign("q=" + atLimit)).url),
    1024 * 1024,
  );
  await assert.rejects(sign("q=" + atLimit + "x"), /1MiB/);
});

test("ASAP accepts ten distinct audiences and rejects eleven or a reserved claim at one second TTL", async () => {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { format: "pem", type: "pkcs8" },
    publicKeyEncoding: { format: "pem", type: "spki" },
  });
  const audience = Array.from({ length: 10 }, (_, i) => "service-" + i);
  const auth = {
    iss: "user",
    kid: "user/key",
    aud: JSON.stringify(audience),
    ttlSeconds: 1,
    privateKey,
  };
  const { token } = await asapAuthorization(auth, 100);
  const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
  assert.deepEqual(payload.aud, audience);
  assert.equal(payload.exp, 101);
  await assert.rejects(
    asapAuthorization(
      { ...auth, aud: JSON.stringify([...audience, "eleven"]) },
      100,
    ),
    /Audience/,
  );
  for (const key of ["iss", "aud", "sub", "iat", "exp", "jti"]) {
    await assert.rejects(
      asapAuthorization(
        { ...auth, claims: JSON.stringify({ [key]: "fixed" }) },
        100,
      ),
      /覆盖/,
    );
  }
});

test("EdgeGrid default byte window and maximum are exact, and each unsigned-time request chooses a fresh nonce", () => {
  const input = {
    clientToken: "fixture",
    clientSecret: "example",
    accessToken: "sample",
    nonce: "fixed",
    timestamp: "20140321T19:34:21+0000",
  };
  const sign = (body, patch = {}) =>
    edgegridAuthorization("https://fixture.example/", "POST", {}, body, {
      ...input,
      ...patch,
    });
  const prefix = Buffer.alloc(131072, 65);
  assert.equal(sign(prefix), sign(Buffer.concat([prefix, Buffer.from("x")])));
  assert.notEqual(sign(prefix), sign(prefix.subarray(1)));
  assert.equal(sign("short", { maxBodySize: 8 * 1024 * 1024 }), sign("short"));
  assert.throws(
    () => sign("short", { maxBodySize: 8 * 1024 * 1024 + 1 }),
    /Hash/,
  );
  assert.notEqual(
    sign("", { nonce: "", timestamp: "" }),
    sign("", { nonce: "", timestamp: "" }),
  );
});
