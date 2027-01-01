# Locapi 桌面界面核对

参照 Apipost 单机版 2.0.1，保留 Locapi 的主题、图标和组件。按[状态编号](docs/visual/APIPOST-UI-STATES.md)查找界面，结合[菜单顺序](docs/visual/APIPOST-UI-MENUS.md)核对入口、操作区、顺序及禁用状态。窄屏允许收纳到更多菜单。

原清单中缺少参照的 43 项已完成[截图复核](docs/visual/APIPOST-UI-SCREENSHOTS.md)。其中 35 项有双方截图，8 项为 Locapi 特有操作。截图只验证界面状态。

## 已改动的关键路径

| 区域 | 代码位置 | 保留或待确认的行为 |
| --- | --- | --- |
| 资源与标签 | [WorkspaceTree](desktop/native-ui/WorkspaceTree.tsx)、[WorkspaceTabs](desktop/native-ui/WorkspaceTabs.tsx)、[DraftSharePrompt](desktop/native-ui/DraftSharePrompt.tsx) | 已区分资源类型与上下级菜单、草稿先保存提示。 |
| 请求与响应设计 | [RequestSchema](desktop/native-ui/requests/RequestSchema.tsx)、[DesignResponses](desktop/native-ui/DesignResponses.tsx)、[SchemaImportDialog](desktop/native-ui/SchemaImportDialog.tsx)、[GraphQLDesign](desktop/native-ui/GraphQLDesign.tsx) | Raw、预览、生成代码、智能导入。JSON、XML、JSON Schema、数据库导入共享入口。保留多示例和草稿操作。 |
| 响应与 Mock 示例 | [ResponseExampleTools](desktop/native-ui/ResponseExampleTools.tsx)、[ResponseExampleEditor](desktop/native-ui/ResponseExampleEditor.tsx)、[MockResponseEditor](desktop/native-ui/MockResponseEditor.tsx) | 最近核对 1187、1191–1207。悬停字段描述、美化、更多，右侧生成和参数助手，正文右上角展开。更多里有查找替换和简化。 |
| 协议 | [WireDesign](desktop/native-ui/WireDesign.tsx)、[WireVersions](desktop/native-ui/WireVersions.tsx)、[SSEFields](desktop/native-ui/SSEFields.tsx)、[TCPMethod](desktop/native-ui/TCPMethod.tsx)、[GrpcCreation](desktop/native-ui/GrpcCreation.tsx)、[GrpcBrowser](desktop/native-ui/GrpcBrowser.tsx) | 协议版本记录保留在标签会话中，最多 20 条。SSE 部分认证目前只提供设计表单。保留禁用提示。 |
| 配置及动态数据 | [ProjectMCP](desktop/native-ui/ProjectMCP.tsx)、[RecentPreview](desktop/native-ui/RecentPreview.tsx)、[DictionaryEntry](desktop/native-ui/DictionaryEntry.tsx)、[Mock 变量](src/shared/mock-field-presets.js) | MCP 的 8 个客户端页签使用关闭状态的样例。历史请求和响应使用合成记录。字典类型需滚动到组合类型。 |

代码生成菜单有 27 种语言。部分入口沿用本地 TypeScript 默认值，参照打开时为 C (cJSON)。保留本地 SQLite、GraphQL 的“编辑响应示例”、多示例和附加预设。新增客户端配置说明可查 [Kimi CLI](https://github.com/MoonshotAI/kimi-cli/blob/main/src/kimi_cli/cli/mcp.py) 和 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-manager/README.md)。

## 复现与检查

- 采用 Node.js 24，原环境为 24.22.3。依赖缺失时用 `npm ci --ignore-scripts --no-audit`，桌面依赖在 `desktop/` 下。原生工具由 [native-sdk.mjs](desktop/native-sdk.mjs) 定位，版本为 NSH 0.12.0，可通过 `NSH_CLI` 指向相应平台的工具。
- 用 [workbench-fixture.tsx](desktop/native-ui/tests/workbench-fixture.tsx) 和合成请求进行离线界面采集。桌面常用窗口为 1366×956，窄屏尺寸见清单。切换页签后先悬停卡片，再展开菜单并检查尾项。长列表按实际可见行的纵向顺序拼接，防止虚拟列表重复计数。
- 本机曾用 NSH 的 web 目标和临时界面样例。真实桌面专属能力在演示中使用占位数据，包括窗口边距、文件选择、MCP 状态和部分协议回执。不要把模拟值当作服务实测结果。
- 静态检查可运行 `npm run check` 和 `npm --prefix desktop run check`。核心回归用 `npm test`，桌面回归用 `npm --prefix desktop test`。

## 参照资料与统计口径

- [首轮记录](https://github.com/Hubujiu/locapi/blob/06a2d07171acb9fa52c26a8fcf495b04b356ad66/docs/visual/APIPOST-ALIGNMENT.md)保留 12 月 26 日的历史口径。本机累计采集 1,178 个 Locapi 界面状态、68 种窗口尺寸，包含同页变体。动态交接清单选取其中 531 个状态，覆盖 34 个模块。488 个状态有关联参照，43 个只有本地记录。151 个展开菜单状态在这 531 个状态之内，不能相加。
- Apipost 参照来自本机安装的单机版界面，使用隔离样例和模拟回执。原始对照图留在原电脑的 `test-results/apipost-align/` 下，参照编号对应 `dynamic/<编号>.jpg`，本地状态对应 `headless/<编号>-*.png`。未上传厂商程序、原始截图、临时采集脚本或项目私有数据。
- 云端若无同版参照，先按清单核对 Locapi 和已有观察记录。可以参考公开文档，但须区分版本和实际可见性。没有直接依据的项目保留为“待参照”。不要仅凭名称相似标为完成。
