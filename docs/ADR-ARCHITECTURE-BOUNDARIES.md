# 当前工作台的架构边界

桌面入口在 [desktop/native-ui](../desktop/native-ui)，用 NSH 原生视图渲染工作区。HTTP 调试和用例抽屉共用 HTTPRequestParts 中的表单与响应组件。代码预览和编辑通过 CodeEditor 调用 nsh/base 的 Editor。独立文档分享页由 src/share-reader 提供。

| 职责 | 源文件与兼容入口 |
| --- | --- |
| 请求归一化及历史请求恢复 | [request-definition.mjs](../src/request-definition.mjs)。core.mjs 保留这两个函数的导出。 |
| 冻结计划快照 | [plan-snapshot.mjs](../src/plan-snapshot.mjs)。计划的执行和导入组合仍由 core.mjs 提供。 |
| HTTP 发送和响应证据 | [http-transport.mjs](../src/http-transport.mjs)。runtime.mjs 保留 executeRequest 的导出供现有调用方使用。 |
| 项目事务及写入回执 | [runtime.mjs](../src/runtime.mjs) 和 [project-commit-outcome.mjs](../src/project-commit-outcome.mjs)。锁释放失败时保留操作的原始错误，已发布写入的单独释放失败返回结果不确定。 |
| 环境及服务操作 | [environments.mjs](../src/environments.mjs) 定义分操作读写策略。HTTP 与 Locapi CLI 共用执行及保存入口。CLI 通过本机工作台的独立凭证访问，按设置中的项目和读写权限筛选命令。 |

运行 npm run check:architecture 检查依赖路径、运行时循环、服务与 UI 的边界及宿主关停模型。检查区分运行时和仅类型依赖，并识别 NSH 编译器支持的无扩展名导入。运行 node scripts/architecture.mjs --all --json 可查看完整依赖图。通过 npm test 和 npm test --prefix desktop 验证正常入口。
