# Locapi 桌面界面交接

2026 年 12 月 27 日 · GitHub 仓库 `Hubujiu/locapi` · 交接分支 `codex/apipost-ui-handoff`

**从交接分支继续，只核对 UI。** 参照 Apipost 单机版 2.0.1，保留 Locapi 的主题、图标和现有组件。优先查缺失的功能入口、按钮所属操作区和先后顺序、下拉项的内容、顺序及禁用状态。窄屏允许收纳到更多菜单。无需逐像素对齐。

## 开始工作

1. 确认当前仓库、分支及本地改动。云端预设可能从 `main` 启动。若是干净的新检出且允许访问远端，可在仓库根目录执行下方命令。已有交接分支就直接切换，保留现有改动。
2. 先看[动态界面清单中缺少同状态参照的 43 项](docs/visual/APIPOST-UI-STATES.md)，再按编号查[本地菜单顺序](docs/visual/APIPOST-UI-MENUS.md)。每处理一项，写下操作路径、参照依据、差异和处理结果。
3. 只做离线样例的界面观察、必要的界面修改和静态检查。保留独立分支，暂不合并 `main`，不开会触发回归的 PR。

```sh
git status -sb
git fetch origin refs/heads/codex/apipost-ui-handoff:refs/remotes/origin/codex/apipost-ui-handoff
git switch codex/apipost-ui-handoff
git merge-base --is-ancestor 115cc49b6c78f43dc8b14888af0600991a390962 HEAD
```

交接前的 `main` 为 `e54285da`。代码快照 `115cc49b` 包含之前尚未推送的 268 个项目文件，涵盖界面、共享逻辑、协议、导入与测试样例。文档在后续提交。代码快照也包含前期的非界面改动，本轮未做运行验收。

## 下一批按此顺序核对

| 优先检查 | 界面与状态编号 | 复查方法 |
| --- | --- | --- |
| 协议与资源树 | gRPC 1046、1073、1074、1078–1081，TCP 851–853、858、876–878、1058 | 依次检查资源行菜单、选择主文件后的依赖目录、方法树搜索与展开、设计和调试切换。参照的 gRPC 解析样例只显示工具栏，尚缺有方法的树。 |
| 分享、移动和版本 | 1037–1038、1047–1048、1071、1090 | 对比已保存和草稿的分享入口、目录选择、窄屏保存提示、历史和 Tag。停在确认前。 |
| 示例和助理 | 881、890–891、1033–1036、1128、1147、1149、1164、1206 | 观察选中项、滚动长列表、悬停工具、正文展开和折叠。请求示例的展开方式仍待同状态参照。 |
| 其余状态 | 清单中的其他仅本地项，包括窄屏、脚本、CSV、高级字段和 MCP | 先判断有无同等功能。若属于 Locapi 扩展，标注保留理由。有授权或系统依赖的弹窗只查看入口和可见表单。 |

不要执行功能回归、实库验收、发请求、连接服务、写真实项目或发布分享。不要实际更换密钥或开启 MCP。早期“跳过的 26 项”属于另一轮功能验收，和本次 43 个 UI 参照缺口口径不同。不要在本任务重跑。

## 已改动的关键路径

| 区域 | 代码位置 | 保留或待确认的行为 |
| --- | --- | --- |
| 资源与标签 | [WorkspaceTree](desktop/native-ui/WorkspaceTree.tsx)、[WorkspaceTabs](desktop/native-ui/WorkspaceTabs.tsx)、[DraftSharePrompt](desktop/native-ui/DraftSharePrompt.tsx) | 已区分资源类型与上下级菜单、草稿先保存提示。 |
| 请求与响应设计 | [RequestSchema](desktop/native-ui/RequestSchema.tsx)、[DesignResponses](desktop/native-ui/DesignResponses.tsx)、[SchemaImportDialog](desktop/native-ui/SchemaImportDialog.tsx)、[GraphQLDesign](desktop/native-ui/GraphQLDesign.tsx) | Raw、预览、生成代码、智能导入。JSON、XML、JSON Schema、数据库导入共享入口。保留多示例和草稿操作。 |
| 响应与 Mock 示例 | [ResponseExampleTools](desktop/native-ui/ResponseExampleTools.tsx)、[ResponseExampleEditor](desktop/native-ui/ResponseExampleEditor.tsx)、[MockResponseEditor](desktop/native-ui/MockResponseEditor.tsx) | 最近核对 1187、1191–1207。悬停字段描述、美化、更多，右侧生成和参数助手，正文右上角展开。更多里有查找替换和简化。 |
| 协议 | [WireDesign](desktop/native-ui/WireDesign.tsx)、[WireVersions](desktop/native-ui/WireVersions.tsx)、[SSEFields](desktop/native-ui/SSEFields.tsx)、[TCPMethod](desktop/native-ui/TCPMethod.tsx)、[GrpcCreation](desktop/native-ui/GrpcCreation.tsx)、[GrpcBrowser](desktop/native-ui/GrpcBrowser.tsx) | 协议版本记录保留在标签会话中，最多 20 条。SSE 部分认证目前只提供设计表单。保留禁用提示。 |
| 配置及动态数据 | [ProjectMCP](desktop/native-ui/ProjectMCP.tsx)、[RecentPreview](desktop/native-ui/RecentPreview.tsx)、[DictionaryEntry](desktop/native-ui/DictionaryEntry.tsx)、[Mock 变量](src/shared/mock-field-presets.js) | MCP 的 8 个客户端页签使用关闭状态的样例。历史请求和响应使用合成记录。字典类型需滚动到组合类型。 |

代码生成菜单有 27 种语言。部分入口沿用本地 TypeScript 默认值，参照打开时为 C (cJSON)。保留本地 SQLite、GraphQL 的“编辑响应示例”、多示例和附加预设。新增客户端配置说明可查 [Kimi CLI](https://github.com/MoonshotAI/kimi-cli/blob/main/src/kimi_cli/cli/mcp.py) 和 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-manager/README.md)。

## 复现与检查

- 采用 Node.js 24，原环境为 24.22.3。依赖缺失时用 `npm ci --ignore-scripts --no-audit`，桌面依赖在 `desktop/` 下。原生工具由 [native-sdk.mjs](desktop/native-sdk.mjs) 定位，版本为 NSH 0.9.0，可通过 `NSH_CLI` 指向相应平台的工具。
- 用 [workbench-fixture.tsx](desktop/native-ui/tests/workbench-fixture.tsx) 和合成请求进行离线界面采集。桌面常用窗口为 1366×956，窄屏尺寸见清单。切换页签后先悬停卡片，再展开菜单并检查尾项。长列表按实际可见行的纵向顺序拼接，防止虚拟列表重复计数。
- 本机曾用 NSH 的 web 目标和临时界面样例。真实桌面专属能力在演示中使用占位数据，包括窗口边距、文件选择、MCP 状态和部分协议回执。不要把模拟值当作服务实测结果。
- 以下命令只做静态检查。避免直接执行包含测试的 `npm run check:architecture` 或全量测试命令。

```sh
node scripts/architecture.mjs --all
node scripts/lint-ui-forms.mjs
(cd desktop && node native-cli.mjs check)
git diff --check
```

本机提交前，依赖检查覆盖 1,871 个模块，报告 0 个静态 ESM 循环和 0 个进程内运行时循环。187 个界面文件的共享表单检查、桌面类型检查及 108 个已变更脚本的语法检查均通过。

## 参照资料与统计口径

- [首轮记录](docs/visual/APIPOST-ALIGNMENT.md)保留 12 月 26 日的历史口径。本机累计采集 1,178 个 Locapi 界面状态、68 种窗口尺寸，包含同页变体。动态交接清单选取其中 531 个状态，覆盖 34 个模块。488 个状态有关联参照，43 个只有本地记录。151 个展开菜单状态在这 531 个状态之内，不能相加。
- Apipost 参照来自本机安装的单机版界面，使用隔离样例和模拟回执。原始对照图留在原电脑的 `test-results/apipost-align/` 下，参照编号对应 `dynamic/<编号>.jpg`，本地状态对应 `headless/<编号>-*.png`。未上传厂商程序、原始截图、临时采集脚本或项目私有数据。
- 云端若无同版参照，先按清单核对 Locapi 和已有观察记录。可以参考公开文档，但须区分版本和实际可见性。没有直接依据的项目保留为“待参照”。不要仅凭名称相似标为完成。
