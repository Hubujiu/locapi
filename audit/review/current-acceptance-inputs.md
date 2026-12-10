# 0.1.1 现行验收所需材料

候选为受保护 `main` 的 `78755923fbd4e2e4ec7ff841c80f51925e106102`，源码树 `ee218fc9cf083dbd59920bc8cdb1dcdbf9c2b46d`。四项依赖修复由 PR #452 合入，合入前通过 `required` 和三平台下载旅程。同一合入提交的 CI、三平台下载与正常重启、强制停止恢复均已通过。[同提交的 main CI](https://github.com/Hubujiu/local-api-workbench/actions/runs/47465518797) · [合入回执](logs/followup-desktop-protected-merge.json)

PR #452 首轮的 macOS 原生协议和浏览器历史重载失败，第二轮均通过。[首轮回执](logs/followup-desktop-pr-attempt1.json) · [第二轮下载与旅程回执](logs/followup-desktop-pr-attempt2-download-journeys.json)

桌面 CI 和 SQL Server 运行中撤权均已获准。签名发行及相关最终介质验收已暂缓，B/C 共 10 条。条款号对应 `blocked-claims.tsv` 的 `span`，一条可以依赖多个材料组。

| 材料组 | 提供已有回执，或授权在指定环境生成 | 可解锁的条款 |
| --- | --- | --- |
| A　成品桌面完整旅程 | CI、三平台包 SHA-256 与正常重启/强制停止恢复已核验。同版 [13 个场景索引](logs/followup-desktop-main-scenario-index.json) 记录剩余成品场景。逐条缺口见阻塞清单。 | `342:7216:7268` `342:8966:8986` `342:9077:9169` `342:9804:9832` `342:10637:10658` `342:10660:10697` |
| B　Windows 签名发行与生命周期（暂缓） | 提供上述候选最终时间戳签名的 **Windows x64 每用户 MSI**、SHA-256、发布者链和 SDK ICE 输出。也可为 `windows-signing` 提供带现有授权证书及 SDK 的 `workbench-signing` runner，为 `windows-acceptance` 提供干净可回滚的 `workbench-disposable-standard-user` x64 Windows 非管理员 runner，并授权在其上执行受保护工作流与隔离的故障测试。正常信任策略下核对 SmartScreen、注册、安装后重启、锁文件/运行中应用、外来同名目录、重解析点/并发、故障回滚、数据保留、卸载/重装及开始菜单。已有发布 MSI 时提供该版实际 SHA、签名回执和同系列介质；仓库目前没有可见正式 Release，首发则记录该事实。0.1.0 → 0.1.1 的隔离测试仍用锁定的 0.1.0 基线对应版本和摘要。依赖 A 的同提交产物。 | `9:4145:4177` `347:3707:3735` `368:4400:4598` `368:11837:11975` `370:6690:7014` `372:803:839` `372:839:888` `372:888:954` `372:954:973` `374:8487:8507` |
| C　macOS 与 Linux 安装介质（暂缓） | 提供同一候选的 macOS Developer ID 签名、公证及装订的最终分发介质。提供拟发行 Linux 版本、架构、包格式和信任渠道，以及该渠道的最终介质与验证输出。附最终 SHA-256、干净标准用户机器回执，或授权在相应机型和发行版上运行。保持正常 Gatekeeper 和 Linux 信任策略。macOS 另验首次启动、托盘与重启。两端均按实际支持的前版和安装格式核查升级、卸载与数据保留。依赖 A 的候选身份。 | `9:4145:4177` `347:3707:3735` |

当前候选的 CI 构建清单确认三套介质为 Windows x64、macOS arm64、Linux x64。Windows 0.1.0 升级基线是 `f59b11ac3dc96c567db155dd871ef08ba445937c`，运行 `44130790449` 的原始产物 `14350955078` 和独立元数据 `14349438597` 已在本机找到。两份 ZIP 摘要、包内清单与解包后的 18,144 个文件均校验通过。重跑正式工作流时，请在 B 组授权使用这两份归档，并指定受保护工作流可读的制品来源。现有下载步骤所指的原 GitHub Actions 产物已不可用。[Windows 升级基线](../../packaging/windows-msi/windows-baseline-lock.json) · [本机核验回执](logs/current-acceptance-ci.json)

Windows 的旧版记录对应 `d89cc05ca368a157c169615731c587f40d6bafba`，当时的非管理员作业通过。SQL Server 同一旧版 CI 的真实只读门禁也通过。[Windows 原始作业](https://github.com/Hubujiu/local-api-workbench/actions/runs/44284284094/job/134736823738) · [SQL Server 原始作业](https://github.com/Hubujiu/local-api-workbench/actions/runs/44284284067/job/134732807105)

SQL Server 的 `512:2411:2428` 已关闭。Windows 客户端通过 TLS 连接至隔离的 SQL Server 2022 CU22 (`16.0.4225.2`) 容器。独立连接在撤权前观察到阻塞请求，撤权后 22 毫秒观察到会话终止。去掉撤权调用的反例在服务端终态断言失败。[通过回执](logs/followup-sqlserver-real-revocation.tap) · [反例](logs/followup-sqlserver-real-no-revoke-negative.tap)
