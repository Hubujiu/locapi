import { codeFontFamily } from "./typography";
import { View } from "nsh";
import {
  parameterTabs,
  readAuth,
  readParameters,
  readScripts,
} from "../../src/shared/directory-parameter-model.js";
import { Check, Field, Label, caption, colors } from "./controls";
import { AuthScope } from "./AuthScope";
import { UnderlineTabs } from "./UnderlineTabs";
import { ScopedRequestForm } from "./requests/RequestForm";
import type { RecordData, Workspace } from "./workspace";

const titles = new Map<string, string>(
  parameterTabs.map(([key, label]) => [key, label]),
);
export function DirectoryParameters(p: {
  w: Workspace;
  path: string;
  active: string;
  choose: (value: string) => void;
}) {
  const w = p.w;
  const tabRefs = new Map<string, any>();
  const scope = () => ({
    path: p.path,
    directoryChanges: w.directoryScopeDrafts()[p.path],
  });
  const heading = () => caption(titles.get(p.active) || "Header");
  const records = () =>
    readParameters(w.project(), scope(), p.active) as RecordData[];
  const auth = () =>
    readAuth(w.project(), scope()) as RecordData | undefined | null;
  const scripts = () => readScripts(w.project(), scope()) as RecordData;
  const disabled = () => w.savingDirectoryScopes();
  const updateRows = (values: RecordData[]) =>
    w.editDirectoryScope(p.path, {
      parameters: {
        ...scope().directoryChanges?.parameters,
        [p.active]: values,
      },
    });
  function tab(key: string) {
    p.choose(key);
    requestAnimationFrame(() => {
      const control = tabRefs.get(key);
      control?.focus();
      control?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: false,
      });
    });
  }
  return (
    <View
      testID="directory-parameters"
      accessibilityLabel={caption("目录参数")}
      style={{ gap: 11 }}
    >
      <UnderlineTabs
        label="目录参数类型"
        prefix="directory-parameter-tab-"
        items={parameterTabs.map(([key, label]) => ({ key, label }))}
        value={p.active}
        onChange={tab}
        height={37}
        gap={4}
        tabPadding={12}
        fontSize={13}
        onBindTab={(key, v) => {
          if (v) tabRefs.set(key, v);
          else tabRefs.delete(key);
        }}
      />
      <If when={p.active === "auth"}>
        {() => (
          <View style={{ gap: 13 }}>
            <Check
              layout="row"
              id="directory-auth-enabled"
              label={caption("覆盖上级认证")}
              checked={!!auth()}
              disabled={disabled()}
              onChange={(on) =>
                w.editDirectoryScope(p.path, {
                  auth: on ? { type: "none" } : null,
                })
              }
            >
              <Label>{caption("覆盖上级认证")}</Label>
            </Check>
            <If when={auth()}>
              {() => (
                <AuthScope
                  value={auth()!}
                  disabled={disabled()}
                  change={(value) =>
                    w.editDirectoryScope(p.path, { auth: value })
                  }
                />
              )}
            </If>
          </View>
        )}
      </If>
      <If when={p.active === "beforeScript" || p.active === "afterScript"}>
        {() => (
          <View style={{ gap: 10 }}>
            <Check
              layout="row"
              id="directory-scripts-enabled"
              label={caption("启用目录脚本")}
              checked={scripts().enabled !== false}
              disabled={disabled()}
              onChange={(enabled) =>
                w.editDirectoryScope(p.path, {
                  scripts: { ...scripts(), enabled },
                })
              }
            >
              <Label>{caption("启用目录脚本")}</Label>
            </Check>
            <Field
              id={"directory-" + p.active}
              label={heading()}
              multiline
              value={scripts()[p.active] || ""}
              disabled={disabled()}
              change={(value) =>
                w.editDirectoryScope(p.path, {
                  scripts: { ...scripts(), [p.active]: value },
                })
              }
              style={{ fontFamily: codeFontFamily, height: 180 }}
            />
          </View>
        )}
      </If>
      <If when={["headers", "form", "query", "cookies"].includes(p.active)}>
        {() => (
          <View style={{ gap: 12 }}>
            <Label color={colors().muted} style={{ marginTop: 4 }}>
              {caption("公共参数")}（{heading()}）
            </Label>
            <Each of={[JSON.stringify([p.path, p.active])]} key={(key) => key}>
              {() => (
                <ScopedRequestForm w={w} source={{
                  kind: p.active, folder: true, prefix: "directory-param",
                  heading: heading(), tableId: "directory-parameter-grid",
                  rows: records(), write: updateRows,
                }} />
              )}
            </Each>
          </View>
        )}
      </If>
    </View>
  );
}
