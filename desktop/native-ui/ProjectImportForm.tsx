import { CodeField } from "./CodeEditor";
import { signal, View, windowSize } from "nsh";
import { localImportFileModes } from "../../src/shared/local-import-modes.js";
import {
  Button,
  Choice,
  Field,
  Glyph,
  Label,
  Toggle,
  TooltipBubble,
  caption,
  colors,
  row,
} from "./controls";
import { ImportChooser, ImportSources } from "./ImportSources";
import { RadioOption, RadioOptionGroup } from "./primitives";

const destinationLabels = ["导入当前项目，当前分支", "作为新项目"];
const divider = { borderTopWidth: 1, paddingTop: 16 };
const apipostMethods = [
  { value: "apipost-file", label: "项目 JSON", icon: "json-file" },
  { value: "apipost-directory", label: "本地项目目录", icon: "folder" },
];
const sourceCards = localImportFileModes.filter(({ value }) => value !== "apipost-directory");

export function ProjectImportForm(p: {
  mode: string;
  chooseMode: (mode: string) => void;
  parsingRule: string;
  changeParsingRule: (value: string) => void;
  newProject: boolean;
  changeDestination: (value: boolean) => void;
  name: string;
  changeName: (value: string) => void;
  path: string;
  changePath: (value: string) => void;
  pickPath: () => void;
  basePath: boolean;
  host: boolean;
  changePathOption: (name: "basePath" | "host", value: boolean) => void;
  url: string;
  editUrl: (value: string) => void;
  curl: string;
  editCurl: (value: string) => void;
  filename: string;
  pick: (uris?: string[]) => Promise<void>;
  locked: boolean;
  busy: boolean;
  error: string;
  submitLabel: string;
  submit: () => void;
  bindPicker: (value: any) => void;
  bindSubmit: (value: any) => void;
}) {
  const help = signal(false);
  const advanced = signal(false);
  const item = () => localImportFileModes.find((source) => source.value === p.mode)!;
  const url = () => p.mode === "openapi-url";
  const curl = () => p.mode === "curl-file";
  const restore = () => p.mode === "restore";
  const directory = () => p.mode === "apipost-directory";
  const activeSource = () => (directory() ? "apipost-file" : p.mode);
  const hasPathOptions = () => p.mode === "interfaces" || url();
  return (
    <View testID="settings-file-import">
      <ImportSources
        items={sourceCards}
        mode={activeSource()}
        choose={(mode) => {
          help.set(false);
          if (mode !== activeSource()) advanced.set(false);
          if (mode !== activeSource()) p.chooseMode(mode);
        }}
        busy={p.locked}
        settings
      />
      <If when={activeSource() === "apipost-file"}>
        {() => (
          <View style={{ ...divider, borderColor: colors().line, gap: 10, paddingBottom: 16 }}>
            <Label>{caption("Apipost 导入方式")}</Label>
            <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
              <Each of={apipostMethods}>
                {(method) => (
                  <Button
                    id={"import-method-" + method().value}
                    label={caption(method().label)}
                    icon={method().icon}
                    outline
                    selected={p.mode === method().value}
                    disabled={p.locked}
                    onPress={() => {
                      help.set(false);
                      p.chooseMode(method().value);
                    }}
                  />
                )}
              </Each>
            </View>
          </View>
        )}
      </If>
      <View
        testID="import-destination"
        style={{
          ...divider,
          borderColor: colors().line,
          gap: 7,
          paddingBottom: 16,
        }}
      >
        <Label>{caption("导入位置")}</Label>
        <If
          when={restore()}
          else={
            <RadioOptionGroup label="导入位置" style={{ gap: 16 }}>
              <Each of={destinationLabels}>
                {(label, i) => (
                  <RadioOption
                    style={{ paddingHorizontal: 0 }}
                    id={i() === 0 ? "import-destination-current" : "import-destination-new"}
                    label={label()}
                    checked={p.newProject === !!i()}
                    disabled={p.locked}
                    onSelect={() => p.changeDestination(!!i())}
                  />
                )}
              </Each>
            </RadioOptionGroup>
          }
        >
          {() => <Label>{caption(item().target)}</Label>}
        </If>
      </View>
      <If when={p.newProject && !restore()}>
        {() => (
          <View
            style={{
              ...divider,
              borderColor: colors().line,
              gap: 10,
              paddingBottom: 16,
            }}
          >
            <Label>{caption("项目名称")}</Label>
            <Field
              id="settings-import-project-name"
              label={caption("项目名称")}
              placeholder={caption("默认使用来源文件名")}
              value={p.name}
              change={p.changeName}
              disabled={p.locked}
            />
            <Label>{caption("存储位置")}</Label>
            <View style={{ ...row, gap: 8 }}>
              <Field
                id="settings-import-project-path"
                label={caption("存储位置")}
                placeholder={caption("默认项目存储目录")}
                value={p.path}
                change={p.changePath}
                disabled={p.locked}
                style={{ flex: 1, minWidth: 0 }}
              />
              <Button
                id="settings-import-pick-directory"
                icon="folder-open"
                outline
                label={caption("选择位置")}
                disabled={p.locked}
                onPress={p.pickPath}
              />
            </View>
          </View>
        )}
      </If>
      <If when={!!p.parsingRule}>
        {() => (
          <View style={{ gap: 8, paddingBottom: 12 }}>
            <Button
              id="import-advanced"
              label={caption("高级配置")}
              icon={advanced() ? "chevron-down" : "chevron-right"}
              style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
              onPress={() => advanced.set(!advanced())}
            />
            <If when={advanced()}>
              {() => (
                <View style={{ ...row, flexWrap: "wrap", gap: 12 }}>
                  <Label>{caption("文件解析规则")}</Label>
                  <Choice
                    id="import-parsing-rule"
                    label={caption("文件解析规则")}
                    bordered
                    value={p.parsingRule}
                    options={[
                      { value: "normal", label: caption("标准模式（推荐）") },
                      { value: "use_case", label: caption("相同接口，作为用例解析") },
                    ]}
                    disabled={p.locked}
                    change={p.changeParsingRule}
                    style={{ width: Math.min(360, windowSize().width - 64) }}
                  />
                  <If when={p.parsingRule === "use_case"}>
                    {() => <Label size={12} color={colors().secondary}>
                      {caption("文件内方法和路径相同的后续请求会作为用例，归到第一个匹配的接口下。")}
                    </Label>}
                  </If>
                </View>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={hasPathOptions()}>
        {() => (
          <View
            style={{
              ...row,
              ...divider,
              borderColor: colors().line,
              flexWrap: "wrap",
              gap: 16,
              paddingTop: 20,
              paddingBottom: 24,
            }}
          >
            <View
              style={{ ...row, gap: 4 }}
              tooltip={
                <TooltipBubble
                  text={caption("仅对 Swagger 2 生效。OpenAPI 3 使用定义中的 servers。")}
                />
              }
            >
              <Label>{caption("路径处理方式")}</Label>
              <Glyph name="info" size={13} />
            </View>
            <Each of={["basePath", "host"] as const}>
              {(key) => (
                <View style={{ ...row, gap: 5 }}>
                  <Label>{caption("接口路径加上 " + key())}</Label>
                  <Toggle
                    id={"import-path-" + key()}
                    label={"接口路径加上 " + key()}
                    checked={p[key()]}
                    compact
                    disabled={p.locked}
                    change={(value) => p.changePathOption(key(), value)}
                  />
                </View>
              )}
            </Each>
          </View>
        )}
      </If>
      <View style={{ ...divider, borderColor: colors().line, gap: 12 }}>
        <View
          style={{
            ...row,
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 6,
          }}
        >
          <Label>
            {caption(
              url()
                ? "输入 Swagger 地址"
                : curl()
                  ? "输入 cURL 命令"
                  : directory()
                    ? "选择项目目录"
                    : "选择导入文件",
            )}
          </Label>
          <Button
            id="settings-import-details"
            label={caption(help() ? "收起说明" : "查看详细说明")}
            style={{ paddingHorizontal: 0, height: 24 }}
            onPress={() => help.set(!help())}
          />
        </View>
        <If when={help()}>
          {() => (
            <Label id="manual-import-help" wrap color={colors().muted}>
              {caption(item().help) +
                " " +
                caption(
                  hasPathOptions()
                    ? "Swagger 2 的 basePath 和 host 可分别加到接口路径。URL 应指向定义文件本身。"
                    : "请使用与所选数据来源对应的导出文件。",
                )}
            </Label>
          )}
        </If>
        <If
          when={url()}
          else={
            <>
              <If when={curl()}>
                {() => (
                  <CodeField
                    id="settings-import-curl"
                    label={caption("cURL 命令")}
                    placeholder="curl https://example.com/api"
                    value={p.curl}
                    change={p.editCurl}
                    language="bash"
                    disabled={p.locked}
                    style={{ height: 94 }}
                  />
                )}
              </If>
              <ImportChooser
                label={directory() ? "选择本地项目目录" : "上传文件"}
                filename={p.filename}
                help={help() ? undefined : item().help}
                height={curl() ? 128 : windowSize().width <= 790 ? 154 : 220}
                directory={directory()}
                busy={p.locked}
                pick={p.pick}
                bind={p.bindPicker}
                settings
              />
            </>
          }
        >
          {() => (
            <Field
              id="manual-import-url"
              label={caption("OpenAPI URL")}
              placeholder="http://127.0.0.1:8080/openapi.json"
              value={p.url}
              change={p.editUrl}
              disabled={p.locked}
            />
          )}
        </If>
      </View>
      <If when={p.error}>
        {() => (
          <View accessibilityLiveRegion="polite" style={{ marginTop: 10 }}>
            <Label id="settings-import-error" wrap color={colors().red}>
              {p.error}
            </Label>
          </View>
        )}
      </If>
      <View
        style={{
          ...row,
          ...divider,
          borderColor: colors().line,
          justifyContent: "flex-end",
          marginTop: 16,
        }}
      >
        <Button
          id={url() ? "manual-preview-openapi-url" : "manual-import-submit"}
          primary
          label={caption(p.submitLabel)}
          icon={restore() || curl() ? "import-project" : "arrow-right"}
          bind={p.bindSubmit}
          disabled={p.busy}
          onPress={p.submit}
        />
      </View>
    </View>
  );
}
