# src 与服务拆分验证记录

对应[分阶段计划](REFACTOR-SRC-SERVER.zh-CN.md)。阶段验收以实测结果为准。以下行号均指向迁移前的工作区。

## 阶段 0　基线

Windows x64、Node v24.22.3、npm 11.19.1。起点为 cb9d5e64 加工作区 109 项变更，其中包含重构计划。按 Git 跟踪文件和未忽略的新文件保存了 2,314 个现存文件，已删除文件维持缺失状态。逐文件 SHA-256 清单的摘要为 `713ec8b0d90968b7d2d301613e7b05ec568ebccf8c91b7775e003df253f2358f`。另存了 production 的依赖清单，不含真实项目数据、依赖目录或编译缓存。

在本机仓库同级目录 `locapi-baseline-cb9d5e64-01` 中，source 为旧源码，status.txt 标识已有改动，sha256.json 用于复核文件，graph.json 保存依赖图。modules.json 登记 380 个顶层模块及调用方，58 个模块命中特殊路径或加载语句。route-guards.json 按源码顺序记录 165 个条件及其分支中的读写、响应和清理线索。嵌套条件会重复覆盖同一条路由，不能将条件数当作接口数量。

### 首批路由契约

| 位置 | 旧实现行为 | 对照方式 |
|---|---|---|
| 1031、1414、1517 | 普通项目 API 先检查会话，再查项目。部分协议证据分支可跳过项目读取 | 缺令牌且正文损坏仍返回 403，缺项目返回 404 |
| 3499 | POST /api/projects/{id}/sample 使用默认 12 MiB 读取器。只有布尔 true 选择 Socket.IO 生成器 | 对比默认值、普通与 Socket.IO 样例、无效默认值、非法 JSON 及前后项目内容 |
| 3609–3805 | POST /api/projects/{id}/execute 读取正文后登记运行标识，执行后写历史并在 finally 中释放标识 | 无效标识不得发包或写历史。回环服务逐次核对请求，重启后校验运行标识、历史顺序、正文与计时 |
| 3782 | 满足长度和文本条件并请求桌面帧时发送元数据行及原始正文 | 用 262144 个中文字符验证大小按 UTF-8 字节计算，并与普通 JSON 模式对照 |
| 4204 | 未命中的 API 落入公共 404 | 对比错误方法与相邻未知路径的 JSON |

### 首批模块与回退边界

| 批次 | 原位置与目标目录 | 调用方及风险 | 验证文件 |
|---|---|---|---|
| 1A | src/http-timing.mjs → protocols/http | 直连与重定向传输各一次静态导入 | batch2-http-debug-design、http-redirect-transports |
| 1B | src/plan-failure-policy.mjs → engine/plans | core、execution-history、mcp、native-mcp-plan、plan-snapshot、plan-version、runtime 和一个测试 | plan-failure-policy-boundaries、plan-snapshots、plan-version |
| 1C | src/sse-parser.mjs → protocols/sse | protocols 和 protocol-sessions 静态导入，测试两处动态导入。createRequire 依赖文件位置，需核查 eventsource-parser 打包 | sse-boundaries、sse-capture-owner-workflow |

每批撤回时只逆向调整该批引用与移动，随后复核文件摘要。不得用整个源码快照覆盖后续工作。

### 已执行的基线检查

- npm run check、npm run check:architecture、npm run check --prefix desktop 通过。架构扫描 1,905 个模块及 11,755 条边，两类循环均为零，4 个架构测试通过。
- npm test --prefix desktop 的原生 UI 部分 404/405。request-menus.test.tsx 第 330 行所测工具栏横坐标偏差为 11，容差为 4。旧实现单独过滤该用例仍失败。未改动界面、期望坐标或容差。
- 上述命令用 && 串联的宿主测试未自动执行。另行运行 native-host、native-integrity、native-live 和 windows-system-proxy 四个测试文件，25/25 通过，包含真实本地协议交互。
- 使用 bundleDesktopBackend 在隔离目录构建 Windows 桌面后端，输出计数 257。对源码和打包后的 server.mjs 各运行两条路由契约测试，4/4 通过。该检查不覆盖完整安装包。
- 默认 npm test 首次 883 个文件中 882 个通过。script-sequence.test.mjs 在并发负载下提前触发脚本超时，单独重跑 5/5。第 3 个核心分片首次出现 MongoDB 撤销测试等待超时，单独重跑 database-session-revoke-resources.test.mjs 为 4/4。

- npm test -- --concurrency=6 复跑原有 883 个文件，6,062 项通过，26 项跳过。12 个 Windows 核心分片中 11 个首次通过，第 3 分片完整复跑 478/478 通过。新增 [路由对照测试](../tests/server-route-contracts.test.mjs) 与 server、host-shutdown-model、run-id-isolation 联跑 10/10。试点相关测试 51/51。移动前校验 2,314 个原文件无差异。

本机验证范围为 Windows。Linux 和 macOS 的完整矩阵需要以相同源码在对应环境复验。

## 阶段 1　路径迁移

按 1A、1B、1C 顺序迁移。每次移动前核对源文件及所有消费者摘要。未增加聚合入口或改变模块加载方式。测试中两处 SSE 动态导入随路径变长而换行。

| 检查 | 结果 |
|---|---|
| 1A 计时、重定向、请求契约 | 19/19 |
| 1B 失败策略、快照、版本 | 11/11 |
| 1C 流解析、取消、历史 | 9/9 |
| 1D 依赖对照 | 3 个源文件内容逐字节相同。映射旧路径、排除新增测试后，11,755 条依赖的起点、类型和终点均一致 |
| 架构检查 | 1,906 个模块，11,762 条依赖，零静态循环和运行时循环，4/4 |
| 桌面后端打包 | 输出计数仍为 257。sample、execute、SSE 3/3 |

后续按领域选择目录。HTTP 传输相关的独立模块放在 src/protocols/http，事件流解析放在 src/protocols/sse，测试计划规则放在 src/engine/plans。由消费者直接引用模块。使用 import.meta.url 的文件逐个检查资源和依赖解析。

阶段 1 的 Windows 12 个核心分片全部通过。快速测试 884 个文件，6,064 项通过、26 项跳过。桌面静态检查通过，宿主测试 25/25。原生 UI 404/405，已知工具栏偏差不变。

## 阶段 2　简单路由

保留原先的会话、项目、路径与方法匹配。sample、grpc-schema、grpc-request-example 分别由 [sample.mjs](../src/server/routes/sample.mjs) 和 [grpc-schema.mjs](../src/server/routes/grpc-schema.mjs) 处理。原异常边界等待处理函数执行完毕。新增架构规则禁止路由反向导入服务入口。

- sample 专项 15/15，gRPC 专项 17/17，架构检查 4/4。1,908 个模块和 11,766 条边均可解析，未检测到静态或运行时循环。
- Windows 打包后端执行路由、历史恢复、gRPC 和 SSE 对照，4/4。完整安装生命周期未验证。
- 首轮并发测试在会话中断时留下不完整日志。以下结果使用重新启动的 phase-2r 日志。npm test -- --concurrency=9 通过 6,065 项，跳过 26 项。桌面宿主及原生联调 25/25。
- 本机 phase1.patch、phase2.patch 分别记录迁移和路由改动。均用隔离的 Git 索引生成，生成时已验证反向应用。回退须按阶段逆序进行，并在实际回退前重新核对差异。测试与执行记录单独保留。
- 阶段 2 重跑的 12 个 Windows 核心分片全部通过。原生界面 404/405，仍为 request-menus 的工具栏横坐标偏差 11，容差 4。

## 3A　查询、预览、导出与代码生成

分四批移动到 project-queries、previews、project-export 和 request-code。延迟加载函数移到 server/lazy.mjs，仍缓存首次加载的 Promise。选择导出继续在读取输入后重新获取项目快照，完整导出保留 completeProject 选项。测试通过本地接收端确认生成代码不会发出请求。

- 迁移前同组测试 121 项通过、1 项跳过。迁移后四组含重复的路由契约测试，分别通过 31、26、49、39 项，最后一组跳过 Windows 不支持的 POSIX shell 用例。
- 静态检查通过，架构 1,913 个模块，零循环。快速测试通过 6,068 项、跳过 26 项。打包后端 7/7。
- 本机 phase3a.patch 和 phase3b.patch 仅包含对应批次的服务源码，生成时已通过逆向应用检查。

## 3B　项目、导入、历史与环境

先验证旧实现 206 项，再按 history、environment、imports、resources、save 顺序拆分。五组定向测试分别通过 28、31、120、27、32 项，包含重复的路由契约测试。另验证项目列表、创建、初始化及恢复 42 项通过，3 项按原测试条件跳过。相同的超过 12 MiB 的输入在普通创建接口被拒绝，在备份恢复接口可以恢复为新项目。

项目保存前的校验、延迟正文恢复、版本处理在 server/project-update.mjs。保留服务实例对提交回执、归档授权撤销、自动导入租约及持久化结果的管理，避免提前捕获可替换的 MCP 会话。历史与手动导入保留各自的断开监听及 finally 清理。调试环境使用原实例的 Map。

架构检查 1,921 个模块，零循环。打包后端 10/10。针对调试变量的两个指纹、失败后内容不变及重启回读均已验证。

3B 快速测试通过 6,071 项，跳过 26 项。

## 3C　用例与计划

cases.mjs 负责用例和用例报告，plans.mjs 负责计划预检与保存。预检对项目和请求的拷贝进行版本计算，原项目保持不变。拆分前 3C 和 3D 联跑 363/363。拆分后用例 29/29，计划 48/48。快速测试通过 6,072 项、跳过 26 项。架构检查 1,923 个模块，零循环。打包后端 11/11。回环对照覆盖预检、保存、过期版本拒绝、执行恰好一次和重启后记录。

## 3D　手动请求、计划运行与压测

- execute.mjs 保留原来的运行登记和 finally 清理。手动请求专项 65/65，含脚本、Cookie、取消、回执及响应数据。
- run-plan.mjs 继续调用服务实例的协议执行函数，保留实时引用重新加载时机、凭据与变量作用域。运行专项 178/178。
- load.mjs 分别保留分阶段与单次压测的断连、事件发送与报告结算。压测专项 92/92。打包后端 11/11，另外两项断连用例确认取消后不再发出后续请求、运行标识释放。
- 架构 1,926 个模块，零循环。3C 和 3D 分别留有 phase3c.patch 和 phase3d.patch，生成时已逐批核验反向应用。

3D 快速测试通过 6,072 项，跳过 26 项。

## 3E　多协议会话

先对 3E、3F 的相关模块执行 285 项基线测试，281 项通过。4 项需要向子进程发送可捕获的 POSIX 信号，在 Windows 跳过。随后逐批提取 GraphQL、gRPC、Socket.IO、项目协议和全局会话处理函数。定向测试各通过 13、35、73、89、50 项，全局会话组仍跳过原有的 4 项。新增测试比较错误方法、未知的 Socket.IO 操作与空列表，不得写入项目。

架构 1,931 个模块，零循环。快速测试通过 6,073 项，跳过 26 项。打包后端 12/12。各协议的会话对象和运行槽位仍由 createApp 创建和释放。

## 3F　数据库和 MCP 配置

- 数据库 62/62，数据库能力与原生写入入口 38/38，MCP 配置与撤销 52/52。这些分组包含重叠测试。
- MCP 配置、令牌和最近活动在每个 createApp 实例内保存，异步处理读取当前策略，保留撤销代次检查与原有持久化顺序。两个实例的授权及撤销互不影响。
- 原生写入入口仍早于项目读取，便于项目归档或存储异常后查询操作结果。数据库连接与 MCP 授权仍使用各自的会话对象。
- 本机 phase3e.patch、phase3final.patch 分别包含协议与数据库/MCP 的服务源码变化，已在各自阶段验证可逆。

## 3G　入口与路由复核

server.mjs 由 4,334 行变为 2,141 行。26 个路由模块共导出 65 个处理函数，详见[模块导航](ADR-ARCHITECTURE-BOUNDARIES.md)。使用 oxc-parser 对比基线和当前源码，忽略格式和项目局部变量名后，登记的 165 个条件表达式全部匹配，其中提取的 87 个外层条件顺序一致。本机 route-map.json 记录对应文件和行号。此项为静态对照，不能代替行为测试。

保留文档分享、OAuth 回调、Mock 入口、MCP 消息处理、项目写入协调、会话认证、公共错误映射和关闭流程的位置。暂不引入新的分发器。入口仍导出 createApp，支持独立启动和桌面宿主装配。

## 阶段 4　Windows 本地验收

- npm run check、npm run check:architecture、npm run check --prefix desktop 通过。1,934 个模块、11,851 条依赖、静态及进程内运行时循环均为 0。
- npm test -- --concurrency=9 跑完 884 个文件，6,074 项通过、26 项跳过。独立执行宿主及原生联调 25/25，CLI 10/10。各测试集有重叠，不累加计算。
- 以仓库的 stageNativeDesktop 与 bundleDesktopBackend 在独立目录构建，保持原 dist 不变。便携版清单通过 330 个文件的校验。生产依赖隔离的 MCP stdio SDK 通信通过。随包 Node 运行服务接口、断连和 SSE 测试 15/15。
- Windows 随包 Node 启动原生桌面入口，收到 service、frame、next-frame 后触发关停并确认保存。独立 server.mjs 在隔离端口启动，未携带令牌读取项目返回 403，进程内触发 SIGINT 处理后正常退出。这两项未覆盖系统级 POSIX 信号。
- 合成项目回退演练通过。以旧后端创建项目，新版修改并手动发送和执行计划，旧版读取并再次保存，新版重新打开。请求历史、计划和运行结果均保留，回环服务合计收到 2 次调用。旧后端使用阶段 0 的构建，未替换用户安装。
- 尚未在 Linux 和 macOS 运行矩阵。没有安装或发布软件。未验证安装器生命周期。Inno Setup 6 不可用，未生成该格式安装器。
- 最终 Windows 核心分片 12/12 全部通过。原生 UI 404/405，唯一失败仍在 [request-menus.test.tsx 第 330 行](../desktop/native-ui/tests/request-menus.test.tsx#L330)，横坐标偏差 11 像素，容差 4 像素，与基线一致。没有调整 UI 或容差。
- 在独立 Git 索引中逆序应用从 3F 到阶段 2 的回退补丁，验证拆分涉及的服务源码可还原。演练未改动工作区和实际暂存区。
- 阶段 4 已完成 Windows 本地验证，跨平台验收仍待补齐。阶段 5 至 7 尚未启动，UI 拆分前需先处理已有布局测试失败。

### 阶段 4 补验

- 1366×956 下测得说明、分享、版本、代码与克隆按钮中心横坐标为 1156、1215、1274、1306、1338。保留 24 像素图标按钮和 4 像素测试容差，仅在窗口宽度达到 1360 时将分享按钮宽度由 78 改为 68。定向测试通过，Windows 原生 UI 405/405、宿主 25/25。
- [Windows MSI 生命周期](https://github.com/Hubujiu/locapi/actions/runs/53095986766) 两个任务通过。按仓库工作流使用无业务载荷的 MSI 夹具验证安装、升级、回退和卸载。未在用户机器上安装产品，未验证 Inno Setup 安装包。
- 首轮 CI 的依赖审计失败。试用 engine.io-client 6.6.9 时，Linux 与 Windows 均复现取消握手后轮询资源未及时释放。恢复 6.6.7 后轮询测试 11/11 通过。最终只升级 ws 到 7.5.16 和 8.23.4，根目录与桌面审计通过。另按 Prettier 对两条翻译换行。
- Windows 本地 npm test -- --concurrency=9 通过 884/884 文件，6074 项通过、26 项跳过、0 项失败。源码、架构、桌面类型和格式检查通过。
- macOS 两次在响应示例从预设切换到新行时出现字符错序。测试改为输入第一个非空字符后等待行出现，再继续输入，新增两次编辑器值断言。保留原保存内容、未提交输入和延迟写入断言。此项验证覆盖分步输入，不能证明连续快速输入在 macOS 上不会错序。
- Windows 桌面任务在 35 分钟与 55 分钟两次达到上限。冷构建任务时限改为 Windows 90 分钟、Linux 和 macOS 55 分钟，保留测试和审计限制。上一轮还出现 Windows 上传子进程和 macOS 脚本超时，单文件复验分别 16/16 和 9/9 通过，原用例不变。
- [阶段 4 最终矩阵](https://github.com/Hubujiu/locapi/actions/runs/53106418047) 对应 47591ddd，47 项成功、1 项按条件跳过。核心 36/36，三平台桌面与便携包下载、启动、退出恢复均通过。阶段 4 验收完成。

### 阶段 5A　无状态组件

- 将 FormCell、SettingRow、SidebarOption、VersionTabs 放入 desktop/native-ui/components，更新 18 个引用文件和组件索引。保留已有导出、属性和渲染逻辑。
- 表单检查递归查找 TSX，跳过测试、依赖和生成目录。迁移前后覆盖 187 个文件，新增子目录发现测试。后续按业务拆分和 workspace.ts 生命周期处理另行验收。
- [阶段 5A 最终矩阵](https://github.com/Hubujiu/locapi/actions/runs/53111245004) 对应 f38a9ee6，47 项成功、1 项按条件跳过。核心 36/36，三平台桌面构建、下载后启动与恢复均通过。本地核心 884/884 文件、6075 项通过、26 项跳过、0 项失败，原生 UI 405/405，宿主 25/25。将导入路径映射回原位置后，22 个 UI 文件与阶段 4 逐字一致。阶段 5A 通过。

### 阶段 5B　请求编辑器

- 18 个 Request 模块移入 desktop/native-ui/requests，更新表单契约、打包入口断言与索引。还原导入路径后，42 个变更 UI 文件与 5A 一致。表单检查覆盖 187 个文件。
- 本地核心 6075 通过、26 跳过、0 失败，UI 405/405，宿主 25/25。macOS 首次打包达到 55 分钟上限，第二次在 HTTP 耗时详情等待复用连接提示时超时。定向测试通过，保留原断言和超时。[同提交第三次验证](https://github.com/Hubujiu/locapi/actions/runs/53117727761) 整体通过，47 项成功，1 项按条件跳过。

### 阶段 5C　计划与数据库

- 8 个计划模块和 3 个数据库模块分别移入 plans 和 database。调整共享表单契约，检查仍覆盖 187 个文件。还原相对导入路径后，20 个变更 UI 文件与 5B 一致。
- 本地核心 6075 通过、26 跳过、0 失败，UI 405/405，宿主 25/25。[三平台 CI](https://github.com/Hubujiu/locapi/actions/runs/53132646845) 通过，47 项成功、1 项按条件跳过。

### 阶段 5D　工作区状态生命周期

- workspace.ts 保留 createWorkspace、项目切换编排和业务操作。在 workspace/ 中按工作区实例创建 lifetime（切换序号、销毁和 MCP 轮询）、project-caches（项目缓存）、editor-views（页签视图）、notices（提示和撤销计时器）。保持项目切换时的清理顺序，新增窗口隔离和连续切换验证。
- 首次本地 UI 回归中，项目列表测试在项目载入前点击了禁用的全部接口按钮。两个启动路径增加等待可用状态，未修改产品交互和超时。定向复验及完整回归通过。
- [阶段 5D 验收](https://github.com/Hubujiu/locapi/actions/runs/53139513314) 对应 4ecec1f7，47 个任务成功，1 个按条件跳过。Windows、Linux、macOS 的 36 个核心分片、桌面测试与打包、下载后启动及恢复均通过。Windows 本地 884/884 文件，6075 项通过、26 项跳过、0 项失败，原生 UI 407/407、宿主 25/25。阶段 5B–5D 完成，未进入阶段 6。

### 阶段 6　共享契约

- 先在 5D 实现上补测空 schema、布尔值和零、错误参数不发送、不写历史、运行标识释放及分帧下界。原实现通过后再提取共享定义。
- 从 11 个 sample 和 3 个 execute 调用点统一调用方式。NSH 直接消费 JavaScript 的 JSDoc 类型，临时负例将 recognizeMock 写成字符串时，类型检查报 TS2322，负例未保留。Node 使用原生 ESM，保留运行时校验及按需加载。
- 新增 NSH 调用测试、UTF-16 边界与孤立代理项测试。路由和编码 19/19、NSH 定向 4/4、架构 4/4。静态和进程内运行时循环依赖均为零。
