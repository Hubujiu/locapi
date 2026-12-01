# 工作台架构与修改入口

工作台在本机处理 API 定义、项目、调试请求、计划、持久化历史和导入导出。浏览器、桌面、CLI 与 MCP 共享项目契约。一次真实发送可能有外部副作用，网络结果和历史保存回执需要分别保留。已有项目磁盘格式、历史快照、原生交换文件、冻结计划和三平台交付构成重构的主要兼容边界。[当前交付矩阵](DELIVERY-STATUS.md) · [治理进度和任务池](ARCHITECTURE-PROGRESS.md) · [本轮架构决策](ADR-ARCHITECTURE-BOUNDARIES.md)

## 运行时依赖

```mermaid
flowchart TD
    Browser["浏览器与编辑器草稿"] --> HTTP["本地 HTTP / server.mjs"]
    NSH["NSH 源码窗口"] --> Browser
    Electron["Electron 正式及便携宿主"] --> Browser
    Electron --> Host["宿主关停与系统接口"]
    HTTP --> Models["请求定义、计划冻结、项目交换"]
    HTTP --> Engine["协议执行、数据库、脚本"]
    HTTP --> Store["Store 项目事务"]
    CLI["CLI / MCP stdio"] --> Models
    CLI --> Engine
    CLI --> Store
    MCP["官方 SDK / MCP HTTP"] --> HTTP
    Models --> Shared["浏览器与 Node 可共用的纯字段模型"]
    Engine --> Workers["QuickJS 隔离执行、数据库 worker、达梦子进程"]
    Engine --> Evidence["执行证据与保存回执"]
    Evidence --> Store
    Store --> Disk["项目分文件、历史与恢复日志"]
```

图中箭头表示调用或数据流。逐文件依赖可用 `node scripts/architecture.mjs --all --json` 导出，省略 `--all` 可聚焦运行时。每条边记录源文件、目标和引用种类。检查识别字面量模块路径、静态重导出、CommonJS 和模块 URL。运行时计算的路径、子进程命令、原生产物、HTTP 和 IPC 需结合入口契约与集成测试核验。生产模块同时按静态、动态和 CommonJS 边检查进程内环。把 worker 启动 URL 也计入时，数据库调度四个模块和 MongoDB 两个模块分别出现往返边，分别对应父进程发起工作、独立 worker 加载驱动。Node 可依赖共享纯模型；从 src 经任意共享模块到达浏览器入口、以 -view.js 结尾的视图，或标注 @browser-only 的 DOM 适配器，CI 会报告完整路径。第三方及生成目录作为外部依赖处理。

## 职责和状态所有权

| 修改的概念 | 权威入口与状态寿命 | 调用方与验证 |
| --- | --- | --- |
| 页面、导航、草稿与设计 | `public/app.js` 组合页面和事件。当前编辑器持有未保存草稿，选中项目不等于持久化写入。基础视觉位于 `public/style.css`，功能样式按视图分文件，由该入口的 @import 统一加载。 | 功能视图接收快照与动作。浏览器用例核对键盘、折叠、切换、保存冲突和请求证据。 |
| 文本与共享字段 | `public/html-escape.js` 拥有 HTML 文本和带引号属性的转义。`public/variable-definitions.js` 拥有变量名规则。JS、URL、Markdown 与 JSON 各自使用其输出契约。 | 浏览器、文档导出与脚本运行时共享纯函数。外部格式有额外约束时在对应适配器检查。 |
| 请求、历史、计划 | `src/request-definition.mjs` 归一化活动请求和恢复历史定义。`src/plan-snapshot.mjs` 冻结计划并调用各协议快照规则。`src/core.mjs` 仍拥有导入导出组合和已有公共导出。 | UI、导入、手动同步、MCP、Store 与执行器均使用同一语义。测试覆盖冻结后修改原请求、旧数据和两阶段原生继承。 |
| 用例与分组 | `public/case-folders.js` 校验归属、父子关系和同级顺序。树索引只在当前项目快照内使用。`public/case-cards.js` 渲染该顺序。 | 手动运行、批量执行、原生样例导出和回读验证共用排序。 |
| HTTP 与身份 | `createApp` 组合本地监听器、每次启动的 owner token、Origin 检查、协议管理器及关闭入口。浏览器经 `/api/session` 建立本次会话。 | 桌面窗口、浏览器、公开 mock 路由和 SDK 会话有不同权限。权限测试覆盖令牌、跨 origin、跨项目和归档变更。 |
| MCP 与 CLI | `mcp-config-publication.mjs` 串行发布配置，`mcp-config-store.mjs` 保存明确选择记住的配置。HTTP/stdio 会话和项目数据库授权分别由各自管理器持有。 | 独立宿主的授权、撤销、到期或服务重启都需要重新检查。CLI 按命令与目标访问运行凭据。 |
| 环境操作与写权限 | `src/environments.mjs` 定义 15 个环境与服务操作的读写权限。HTTP 和 Workbench MCP 使用相同的执行与持久化入口。 | 两种 MCP 方言各自拥有参数模式，原版还校验删除确认和默认资源保护。回归测试检查只读工具清单和保存次数。 |
| 执行与暂态会话 | `protocol-sessions.mjs`、`grpc-sessions.mjs` 与数据库管理器拥有活动连接、并发名额与截止时间。QuickJS/worker 在独立预算中执行脚本和特定数据库操作。 | HTTP 发送由 `src/http-transport.mjs` 负责。执行器产生线缆证据及实际终态，宿主关闭汇总保存回执。取消、迟到响应、断开和重复关闭均有契约测试。 |
| 变量、草稿提交与自动导入 | `variable-scopes.mjs` 负责运行作用域、差异和条件提交。`active-project-import.mjs` 拥有当前项目身份、工作取消和轮询计时器。 | 提交前验证原值、类型、项目身份及修订号。切换项目会释放原项目工作，每一次已发布结果单独核对。 |
| 存储与缓存 | `src/runtime.mjs` 的 `Store` 管理项目读写、锁、冲突和历史。`project-files.mjs` 管理磁盘布局及事务日志恢复。`grpc-schema.mjs` 按签名缓存最多 8 个编译结果。 | 新旧格式、恢复、提交结果未知、同项目竞争及重新打开是存储验收入口。索引按快照重建，禁止把编辑器状态写入协议缓存。 |
| 配置与系统集成 | Node 源码入口读取 `PORT` 和 `LOCAL_API_DATA`。Electron 的 `LOCAL_API_DESKTOP_DATA` 指定不同的宿主数据根。根包、桌面包和锁文件版本由 `scripts/desktop-package-version.mjs` 交叉校验。 | 源码、便携包和安装版有不同的产品契约。NSH 构建从同一产品版本读取，并显式锁定工具链。 |
| 错误、重试与可观测性 | `project-commit-outcome.mjs` 描述项目发布结果，`execution-history.mjs` 和协议记录器保存执行事实，`mcp-activity.mjs` 维护可展示的活动。`host-shutdown.mjs` 按关停回执输出有限状态。 | 已执行请求和保存失败分开报告。乐观并发只能在业务字段仍匹配时重试提交。宿主报告路径或凭据需要独立审查。 |
| 原生、构建与测试 | `native/dameng` 拥有达梦 Rust 子进程。构建脚本生成沙箱资源、便携包和哈希清单。Windows MSI 有独立签名、升级和回滚验收。 | Node 契约测试按三平台分片运行。浏览器测试检查真实操作。发布测试检查实际二进制、文件清单与系统状态。 |

## 重复实现与规范偏离

| 扫描结果 | 处理或成立的契约 |
| --- | --- |
| 变量名检查分散在 UI、计划与脚本，新旧实现产生两组相关依赖关系 | 已把共享变量名规则收回纯模块。外部集合的 Unicode 检查、数据库专用名字及旧字典的宽松字段均保留各自的调用契约。 |
| 请求定义与原生导入互相导入 | 已分开归一化、冻结与上层事务。两组已识别的静态 ESM 循环均消除。 |
| HTML 五种字符的转义表在多个组件重写 | 已迁移手写表。AST 检查会拒绝新增同样的五实体映射，按 HTML 上下文的行为测试单独运行。 |
| 服务端载入同文件中的 DOM 视图 | 参数说明、模型目录、原生脚本来源与字面查询行的验证/解析可独立加载。对应视图调用型契约和浏览器入口已迁移。 |
| 同一用例图被各接口重复校验，显示与运行另行排序 | 以每份项目快照的分组树统一排序、运行和导出。原始的跨分组布局与同级缺省顺序均保留。 |
| 代码生成、SSH 和签名库占用空闲服务启动资源 | 已改为对应功能首次调用时加载。库仍使用原本的算法、错误及底层驱动。 |
| DOM 页面组合、HTTP 路由和项目 Store 文件很大 | 按真实改动概念提取。只有复用或封装数据所有权的边界进入公共模块，现有契约在分批迁移中保留。 |
| Socket.IO 新旧协议、数据库供应商、历史格式、外部交换格式并存 | 有不同的对端握手、权限或持久化契约。对应的兼容路径由真实协议及回读测试覆盖。 |
| 样式定义、浏览器测试选择器与构建产物 | 既有视觉基线和准确字节哈希是产品/供应链契约。生成文件由其构建输入负责，修改源后重新生成并核验。 |

## 开发与验收

- 涉及共享规则，先用 `node scripts/architecture.mjs --all --json` 查入边，判断改动会影响哪些 UI、执行器、导入或历史读者。新增开发工具只应出现在开发依赖中。
- 运行 `npm run check:architecture` 检查 Oxlint、依赖边界、循环和宿主关停模型。模型与实际轨迹在 `tests/models/HostShutdown.tla`、`tests/host-shutdown-model.test.mjs`。 [everystate](https://github.com/mattzcarey/everystate)
- 运行 `npm run check:readability` 获取有文件、行号、种类与概率的代码复审线索。相邻行可以来自同一结构，维护者应结合实际控制流判断。 [codehygiene](https://github.com/brianbell-x/codehygiene)
- 先执行对应契约与正常入口测试，再运行 `npm test`、`npm run format:check`。GUI、数据库、离线包、正式签名升级各有独立验收。在目标平台实际运行后记录结果。
- 性能对照用 `node scripts/bench-workbench.mjs sidebar`、`service` 或 `cases`。同一脚本加 `--root <已安装依赖的基线检出目录>` 可运行旧版本，包括原来的用例排序入口。固定输入、平台、Node 版本和并发条件，查看每次样本、中位数以及有序输出的哈希。
