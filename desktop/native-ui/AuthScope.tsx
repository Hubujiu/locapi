import { View } from "nsh";
import {
  fields,
  secret,
  hints,
  httpMethodLabels,
} from "../../src/shared/auth-field-model.js";
import { authTypes } from "../../src/shared/auth-model.js";
import { asapAlgorithms } from "../../src/shared/asap-auth-model.js";
import { jwtAlgorithms } from "../../src/shared/jwt-auth-model.js";
import { Choice, Field, Label, colors } from "./controls";
import { SettingRow } from "./components/SettingRow";
import type { RecordData } from "./workspace";

export const authChoices: Record<string, [string, string, string[]][]> = {
  asap: [["alg", "ASAP 算法", asapAlgorithms]],
  jwt: [
    ["algorithm", "JWT 算法", jwtAlgorithms],
    ["addTokenTo", "发送位置", ["header", "queryParam"]],
    ["isSecretBase64Encoded", "Secret 为 Base64", ["false", "true"]],
  ],
  hawk: [
    ["algorithm", "Hawk 算法", ["sha256", "sha1"]],
    ["payloadHash", "请求体 Hash", ["enabled", "disabled"]],
  ],
  oauth1: [
    [
      "signatureMethod",
      "签名算法",
      [
        "HMAC-SHA1",
        "HMAC-SHA256",
        "HMAC-SHA512",
        "RSA-SHA1",
        "RSA-SHA256",
        "RSA-SHA512",
        "PLAINTEXT",
      ],
    ],
  ],
  oauth2: [
    [
      "grantType",
      "授权方式",
      ["client_credentials", "authorization_code", "refresh_token"],
    ],
  ],
  apiKey: [["in", "API Key 位置", ["header", "query"]]],
};
export function AuthScope(p: {
  value: RecordData;
  disabled?: boolean;
  change: (v: RecordData) => void;
}) {
  const id = () => String(p.value.type || "none");
  const set = (key: string, value: any) =>
    p.change({ ...p.value, [key]: value });
  return (
    <View style={{ gap: 8 }}>
      <Choice
        label="认证类型"
        disabled={p.disabled}
        value={id()}
        options={authTypes.map((type) => ({
          value: type,
          label: (httpMethodLabels as RecordData)[type] || type,
        }))}
        change={(type) => p.change({ type })}
      />
      <Each of={authChoices[id()] || []} key={(f) => f[0]}>
        {(f) => (
          <SettingRow label={f()[1]}>
            <Choice
              label={f()[1]}
              disabled={p.disabled}
              value={String(p.value[f()[0]] ?? f()[2][0])}
              options={f()[2].map((value) => ({ value, label: value }))}
              change={(v) =>
                set(
                  f()[0],
                  f()[0] === "isSecretBase64Encoded" ? v === "true" : v,
                )
              }
            />
          </SettingRow>
        )}
      </Each>
      <Each
        of={
          ((fields as RecordData)[id()] || []).filter(
            (key: string) => !authChoices[id()]?.some((f) => f[0] === key),
          ) as string[]
        }
        key={(key) => key}
      >
        {(key) => (
          <View style={{ gap: 4 }}>
            <Label color={colors().secondary}>{key()}</Label>
            <Field
              label={key()}
              disabled={p.disabled}
              placeholder={(hints as RecordData)[key()] || key()}
              value={
                typeof p.value[key()] === "object"
                  ? JSON.stringify(p.value[key()])
                  : String(p.value[key()] ?? "")
              }
              multiline={[
                "privateKey",
                "secret",
                "payload",
                "header",
                "claims",
              ].includes(key())}
              secret={secret.has(key())}
              change={(v) => set(key(), v)}
              style={{
                height: [
                  "privateKey",
                  "secret",
                  "payload",
                  "header",
                  "claims",
                ].includes(key())
                  ? 75
                  : 32,
                padding: 7,
              }}
            />
          </View>
        )}
      </Each>
    </View>
  );
}
