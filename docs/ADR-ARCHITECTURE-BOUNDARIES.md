# 当前工作台的架构边界

## HTTP 路由与领域模块

[server.mjs](../src/server.mjs) 负责创建应用、会话校验、路径和方法匹配、项目读取及公共错误处理。[路由处理函数](../src/server/routes/) 只接收当前分支需要的参数，不反向导入服务入口。入口在原来的异常处理范围内用 `return await` 调用异步处理函数。样例生成和 gRPC 请求示例继续按需加载，测试见[路由契约](../tests/server-route-contracts.test.mjs)。

HTTP 计时位于 [protocols/http](../src/protocols/http/http-timing.mjs)，SSE 解析位于 [protocols/sse](../src/protocols/sse/sse-parser.mjs)，计划失败策略位于 [engine/plans](../src/engine/plans/plan-failure-policy.mjs)。消费者直接导入具体模块。

### 路由导航

请求先经过原入口的会话检查与项目查找。原生写入回执和部分协议会话的终态查询保留原有例外，读取这些回执不要求项目文件仍可打开。下表中的文件名以 src/server/routes 为根目录。

| 功能 | 处理模块 | 需要保留的边界 |
|---|---|---|
| 项目与资源 | [projects](../src/server/routes/projects.mjs)、[project-queries](../src/server/routes/project-queries.mjs)、[project-resources](../src/server/routes/project-resources.mjs) | 普通输入上限 12 MiB，完整备份恢复上限 64 MiB。提交回执由宿主管理 |
| 环境、变量与历史 | [project-environments](../src/server/routes/project-environments.mjs)、[history](../src/server/routes/history.mjs)、[document-versions](../src/server/routes/document-versions.mjs) | 使用同一服务实例的调试环境与运行登记表 |
| 导入、导出 | [manual-import](../src/server/routes/manual-import.mjs)、[project-import](../src/server/routes/project-import.mjs)、[project-export](../src/server/routes/project-export.mjs) | 手动导入可取消。选择导出在读完请求体后重新获取项目 |
| 预览和生成 | [sample](../src/server/routes/sample.mjs)、[previews](../src/server/routes/previews.mjs)、[request-code](../src/server/routes/request-code.mjs) | 按需加载生成器，生成代码不发送请求 |
| 用例和计划 | [cases](../src/server/routes/cases.mjs)、[plans](../src/server/routes/plans.mjs) | 预检只处理副本，保存走版本管理 |
| 调试、执行和压测 | [execute](../src/server/routes/execute.mjs)、[run-plan](../src/server/routes/run-plan.mjs)、[load](../src/server/routes/load.mjs) | 每个调用保留自己的清理流程。桌面帧只影响响应传输 |
| Schema 和 gRPC | [graphql](../src/server/routes/graphql.mjs)、[grpc-schema](../src/server/routes/grpc-schema.mjs)、[grpc](../src/server/routes/grpc.mjs) | 保留异步加载、取消与会话归属校验 |
| 长连接 | [socketio](../src/server/routes/socketio.mjs)、[protocols](../src/server/routes/protocols.mjs)、[global-sessions](../src/server/routes/global-sessions.mjs) | 全局入口与项目入口分开，宿主统一关闭会话 |
| 数据库与 MCP | [database](../src/server/routes/database.mjs)、[database-owner](../src/server/routes/database-owner.mjs)、[mcp-config](../src/server/routes/mcp-config.mjs) | 授权状态按应用实例隔离，异步操作继续校验撤销状态 |

[项目更新校验](../src/server/project-update.mjs) 在自动导入会话暂停前运行。归档时撤销授权、文档同步、写入回执、MCP 消息调度和关停仍由 createApp 协调。跨模块共享的是[延迟加载函数](../src/server/lazy.mjs)，各调用方独立缓存加载结果。

## 工作台与服务

桌面入口在 [desktop/native-ui](../desktop/native-ui)，用 NSH 原生视图渲染工作区。HTTP 调试和用例抽屉共用 HTTPRequestParts 中的表单与响应组件。代码预览和编辑通过 CodeEditor 调用 nsh/base 的 Editor。独立文档分享页由 src/share-reader 提供。

| 职责 | 源文件与兼容入口 |
| --- | --- |
| 请求归一化及历史请求恢复 | [request-definition.mjs](../src/request-definition.mjs)。core.mjs 保留这两个函数的导出。 |
| 冻结计划快照 | [plan-snapshot.mjs](../src/plan-snapshot.mjs)。计划的执行和导入组合仍由 core.mjs 提供。 |
| HTTP 发送和响应证据 | [http-transport.mjs](../src/http-transport.mjs)。runtime.mjs 保留 executeRequest 的导出供现有调用方使用。 |
| 项目事务及写入回执 | [runtime.mjs](../src/runtime.mjs) 和 [project-commit-outcome.mjs](../src/project-commit-outcome.mjs)。锁释放失败时保留操作的原始错误，已发布写入的单独释放失败返回结果不确定。 |
| 环境及服务操作 | [environments.mjs](../src/environments.mjs) 定义分操作读写策略。HTTP 与 Workbench MCP 共用执行及保存入口。原版 MCP 有独立的参数和确认契约，沿用同一读写分类。 |

运行 npm run check:architecture 检查依赖路径、运行时循环、服务与 UI 的边界及宿主关停模型。检查区分运行时和仅类型依赖，并识别 NSH 编译器支持的无扩展名导入。运行 node scripts/architecture.mjs --all --json 可查看完整依赖图。通过 npm test 和 npm test --prefix desktop 验证正常入口。

## 项目接口共享契约

[共享模块](../src/shared/project-api-contract.js) 使用原生 ESM 和 JSDoc。Node 直接加载，NSH 通过类型导入读取输入和成功响应的公共字段。[桌面适配器](../desktop/native-ui/project-api.ts) 复用工作区现有传输函数，不负责重试、保存或修改请求体。类型描述已知调用方式，服务端继续独立处理不可信输入。

| 操作 | 请求 | 响应与边界 |
|---|---|---|
| POST /api/projects/:id/sample | schema 可省略或为 null。只有 socketioExample 严格等于 true 才使用 Socket.IO 示例生成器 | sample 保留原始值，包括 false 和 0。生成器按需加载 |
| POST /api/projects/:id/execute | request 与可选的环境、运行标识、函数和 Mock 识别选项。省略 recognizeMock 与传 false 的行为不同 | 返回运行标识、执行结果及可用的响应字段。运行标识释放、历史写入和取消逻辑仍由服务端负责 |

桌面端声明 X-Locapi-Frame 为 1 时，正文达到 262144 个 UTF-16 代码单元且不含孤立代理项才采用分帧。首行是元数据 JSON，其余为原始正文。内容长度按 UTF-8 字节计算。预览生成的严格大于判断与分帧的包含等号判断分别保留。普通调用方继续接收 JSON。

回归入口包括[真实 HTTP 路由](../tests/server-route-contracts.test.mjs)、[响应编码](../tests/http-response-encoding.test.mjs)和[原生调用适配器](../desktop/native-ui/tests/project-api.test.ts)。
