import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Scroll, View, signal, windowSize } from "nsh";
import { PacketArt } from "./PacketArt";
import { welcomeSteps } from "../../src/shared/api-welcome-steps.js";
import { Button, Label, caption, colors, points, row } from "./controls";

export function WorkspaceWelcome(p: {
  settings: () => void;
  importProject: (opener: any) => void;
  create: () => void;
}) {
  let importButton: any;
  const hostWidth = signal(0);
  const narrow = () =>
    hostWidth() > 0 ? hostWidth() < 520 : windowSize().width <= 680;
  const contentWidth = signal(0);
  const columns = () => contentWidth() >= 520;
  const description = { lineHeight: points(21) };
  return (
    <Scroll
      testID="workspace-welcome"
      accessibilityLabel={caption("在本机管理和调试 API")}
      onLayout={(e) => hostWidth.set(e.bounds.size.width)}
      style={{
        flex: 1,
        minHeight: 0,
        backgroundColor: colors().bg,
        backgroundImage:
          "linear-gradient(155deg," +
          colors().subtle +
          "," +
          colors().bg +
          " 60%)",
      }}
    >
      <View
        style={{
          alignItems: "center",
          paddingTop: narrow()
            ? 24
            : Math.min(120, Math.max(28, windowSize().height * 0.11)),
          paddingLeft: narrow() ? 12 : 36,
          paddingRight: narrow() ? 12 : 28,
          paddingBottom: narrow() ? 24 : 28,
        }}
      >
        <View
          onLayout={(e) => contentWidth.set(e.bounds.size.width)}
          style={{ width: "100%", maxWidth: 620, minWidth: 0 }}
        >
          <View
            style={{
              ...row,
              minWidth: 0,
              marginBottom: 16,
              padding: columns() ? 24 : 0,
              backgroundImage: columns() ? colors().heroFill : undefined,
              borderRadius: 18,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Label
                id="welcome-title"
                wrap
                size={narrow() ? 22 : 26}
                style={{
                  lineHeight: points(narrow() ? 32 : 40),
                  fontWeight: "700",
                  letterSpacing: -0.5,
                }}
              >
                {caption("在本机管理和调试 API")}
              </Label>
              <Label
                wrap
                color={colors().secondary}
                style={{ ...description, marginTop: 7 }}
              >
                {caption(
                  "创建或导入接口，也可让 Agent 通过 locapi 访问已授权项目。",
                )}
              </Label>
              <View style={{ ...row, flexWrap: "wrap", gap: 8, marginTop: 18 }}>
                <Button
                  id="welcome-add"
                  label={caption("新建 HTTP 接口")}
                  icon="add"
                  primary
                  onPress={p.create}
                  style={{ height: 38, paddingHorizontal: 13 }}
                />
                <Button
                  id="welcome-import"
                  label={caption("导入项目")}
                  icon="import-project"
                  outline
                  bind={(v) => (importButton = v)}
                  onPress={() => p.importProject(importButton)}
                  style={{ height: 38, paddingHorizontal: 13 }}
                />
              </View>
            </View>
            <If when={columns()}>
              {() => <PacketArt width={Math.min(230, contentWidth() * 0.36)} />}
            </If>
          </View>
          <View
            testID="welcome-card"
            style={{
              padding: columns() ? 22 : 14,
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius + 11,
              backgroundColor: colors().surface,
              boxShadow: colors().cardShadow,
            }}
          >
            <Label
              bold
              size={16}
              wrap
              style={{ lineHeight: points(23), marginBottom: 4 }}
            >
              {caption("四步启用 Locapi CLI")}
            </Label>
            <Label wrap color={colors().secondary} style={description}>
              {caption("以下配置均由你确认。打开设置不会启用服务或授予权限。")}
            </Label>
            <View
              role="list"
              style={{
                display: "grid",
                gridTemplateColumns: columns()
                  ? "repeat(2, minmax(0, 1fr))"
                  : "1fr",
                rowGap: 15,
                columnGap: 18,
                marginTop: 18,
              }}
            >
              <Each of={welcomeSteps} key={(step) => step[0]}>
                {(step, index) => (
                  <View
                    style={{
                      ...row,
                      alignItems: "flex-start",
                      gap: 8,
                      minWidth: 0,
                    }}
                  >
                    <View
                      style={{
                        width: 23,
                        height: 23,
                        borderRadius: 12,
                        backgroundColor:
                          index() === 3 ? colors().greenSoft : colors().soft,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Label
                        bold
                        color={index() === 3 ? colors().mint : colors().link}
                        size={12}
                      >
                        {index() + 1}
                      </Label>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Label
                        wrap
                        bold
                        size={14}
                        style={{ lineHeight: points(21), marginBottom: 2 }}
                      >
                        {caption(step()[0])}
                      </Label>
                      <Label
                        wrap
                        size={13}
                        color={colors().secondary}
                        style={description}
                      >
                        {caption(step()[1])}
                      </Label>
                    </View>
                  </View>
                )}
              </Each>
            </View>
            <Button
              id="welcome-cli"
              outline
              label={caption("打开 CLI 设置")}
              icon="import-curl"
              onPress={p.settings}
              style={{
                height: 34,
                paddingHorizontal: 11,
                marginTop: 16,
                alignSelf: "flex-start",
                backgroundColor: colors().subtle,
              }}
            />
          </View>
        </View>
      </View>
    </Scroll>
  );
}
