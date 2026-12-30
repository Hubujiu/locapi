<p align="center">
  <img src="desktop/native-ui/icon.png" alt="Locapi Logo" width="84" height="84" />
</p>

<h1 align="center">Locapi</h1>

<p align="center">
  <strong>本地优先、离线可用的原生桌面 API 工作台、多协议接口调试客户端与 MCP 服务。</strong>
</p>

<p align="center">
  <a href="https://github.com/Hubujiu/locapi/actions/workflows/ci.yml"><img src="https://github.com/Hubujiu/locapi/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI 状态" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT 协议" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D24-339933.svg" alt="Node.js >= 24" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg" alt="Windows | macOS | Linux" />
  <img src="https://img.shields.io/badge/MCP-ready-6f42c1.svg" alt="支持 Model Context Protocol" />
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="llms.txt">llms.txt（供 AI 与检索模型读取）</a>
</p>

---

**Locapi** 是一款本地优先（Local-First）的开源 API 工作台，可作为 Postman、Apipost、Apifox、Insomnia 的离线原生桌面替代方案。它采用跨平台原生桌面界面（基于 **NSH**，不依赖 Electron 浏览器壳）、隔离的 **QuickJS** 脚本沙箱、回环 HTTP API 以及支持精细权限控制的 **MCP（Model Context Protocol）** 服务，将接口定义、环境配置、Mock 规则、测试计划与执行历史完全保留在本地，无需强制登录或云端绑定。

## 核心能力一览

| 模块 | 支持特性 |
| --- | --- |
| **多协议接口调试** | **HTTP / HTTPS（REST）**、**SSE（Server-Sent Events）**（含多厂商流式响应聚合）、**GraphQL**（Schema 内省与变量模板）、**gRPC**（服务反射、`.proto` 加载、一元/流式/双向实时会话）、**WebSocket**、**Socket.IO**（v2 兼容与 v4 现代版）、**原生 TCP / UDP / Wire 报文**，支持 **ISO 8583 / Protobuf / MessagePack** 编解码 |
| **鉴权与签名** | Bearer、Basic、API Key、**OAuth 2.0**、**OAuth 1.0**、**AWS Signature v4**（含查询参数预签名）、**Digest**、**NTLMv2**、**JWT**、**Hawk**、**Akamai EdgeGrid**、**Atlassian ASAP**，支持目录与项目级共享鉴权继承 |
| **内置数据库与 SSH 隧道** | **MySQL**、**PostgreSQL**、**SQLite**、**MongoDB**、**Redis**、**ClickHouse**；另提供需显式开启的企业级只读预览：**SQL Server**、**Oracle（Thin / TCPS）**、**达梦 DM8**（基于 Rust 原生助手，支持全会话 TLS / 双向 mTLS）；支持 **SSH 隧道**与显式 CA 证书校验 |
| **隔离脚本沙箱与断言** | 基于 **QuickJS-Emscripten** 的独立 Worker 沙箱，带堆内存精确记账与执行时间预算；内置 `chai`、`crypto-js`、`lodash`、`moment`、`uuid`、`ajv`（JSON Schema 校验）、`xml2json`、`json5`、`faker`、Handlebars 响应可视化器及 Mock.js 模板；兼容 Postman 与 Apipost 脚本方言 |
| **接口设计、Mock 与离线文档** | 可视化**数据模型 / JSON Schema**、**公共参数描述库**、带条件规则的本地 **Mock 服务**、带版本历史的 **Markdown 文档**、离线 HTML 导出、独立文档分享阅读器，以及多语言请求代码生成 |
| **自动化测试计划与分阶段压测** | 跨 HTTP、gRPC、Socket.IO、Wire/TCP 与数据库操作的多步骤执行计划，支持 `if` 条件分支、循环与重复间隔、CSV/运行时数据驱动、失败策略、批量用例报告与分阶段负载运行 |
| **全格式迁移（导入 / 导出）** | 支持导入 **OpenAPI 3 / Swagger 2**（本地文件或 URL）、**Postman**（Collection 与环境）、**Apipost**（JSON 与本地项目目录）、**Apifox**、**YApi**、**Insomnia**（v4/v5）、**HAR 1.2**、**Apidoc**、**Apizza**、**Eolink**、**cURL**、**Markdown** 及 **Locapi** 完整项目备份；支持按资源范围预览依赖后导出，或导出含本地历史的完整 JSON 备份 |
| **AI Agent 集成（MCP）** | 内置标准输入输出 **MCP 服务**（`src/mcp.mjs`），显式限定可访问项目并实行分级授权：默认只读、`--write` 开启写入、`--write --execute` 开启已保存计划的执行权 |
| **跨平台原生与双语体验** | Windows / macOS / Linux 原生桌面界面，内置**简体中文与英文**界面切换、浅色/深色主题、Git 友好的本地项目目录结构 |

### 编辑请求与对比版本

- 在 JSON 或纯文本请求正文中，粘贴完整的 JSON 对象或数组时，空正文和全选替换会自动排版。局部粘贴、无效 JSON 和超出格式化限制的内容保留原文。粘贴 cURL 可选择新建请求草稿、粘贴原文或取消，草稿不会自动发送。
- 在接口多行字段、Markdown 文档和 Wire 报文的版本对比中，输入关键词可搜索新旧两侧。按 Enter 跳到下一处，或使用上下箭头按钮循环定位。搜索忽略大小写，最多显示前 5,000 处匹配。
- 在同一项目的已打开 HTTP 标签页间切换时，请求正文、前置脚本和后置脚本分别记住光标、选区、折叠和滚动位置。关闭标签页后清除这些位置。

## 为什么选择 Locapi？

| 维度 | Locapi | 常见云端优先工具（如 Postman / Apifox） | 轻量纯文件 HTTP 客户端 |
| --- | --- | --- | --- |
| **离线与免登录** | 100% 本地优先，无需注册账号 | 往往依赖账号与云同步 | 本地优先 |
| **桌面架构** | NSH 原生界面（Windows / macOS / Linux） | Electron / WebView | Electron 或仅 CLI |
| **多协议覆盖** | HTTP、SSE、GraphQL、gRPC、WebSocket、Socket.IO、TCP/Wire | 视版本而定 | 多以 HTTP / GraphQL 为主 |
| **数据库与内网调试** | 内置 6 种常见库 + SQL Server / Oracle / 达梦 DM8 只读预览 + SSH 隧道 | 付费版或不支持 | 通常不支持 |
| **脚本隔离安全** | QuickJS-Emscripten 沙箱，带堆内存与超时预算 | 宿主 Node VM | 宿主运行环境 |
| **AI 助手集成（MCP）** | 内置项目级分级授权 stdio MCP 服务 | 外部插件或云端 API | 通常无内置 |

## 快速开始

### 环境要求

- **从源码启动**：需要 [Node.js 24+](https://nodejs.org/)。Linux 还需要 GTK 4.14 开发包（`libgtk-4-dev`）和 `libclang`（`libclang-dev`）。
- **构建打包版**：在上述要求之外，还需要 [Rust 1.97+](https://www.rust-lang.org/)。

### 启动原生桌面版

```sh
git clone https://github.com/Hubujiu/locapi.git
cd locapi
npm ci
npm ci --prefix desktop
npm start
```

- **Windows 快捷方式**：可直接双击 `scripts/start.cmd`。
- **默认数据目录**：位于系统应用数据目录的 `local-api-desktop-nsh` 下。设置环境变量 `LOCAL_API_DESKTOP_DATA` 可在独立目录试用，不影响既有项目。
- **热更新开发**：`npm start` 和 `npm run dev` 默认使用 NSH 热更新（`127.0.0.1:8790`）。保存界面源码后，开发窗口会自动刷新（刷新可能重置临时界面状态，重要编辑请先保存）。改动 Node 服务或桌面宿主后，需要退出应用并重新运行开发命令。
- **验证打包版**：仅在验证打包效果时使用 `npm run start:packaged`。
- **启动计时** — 执行 `node --import ./scripts/trace-desktop-startup.mjs desktop/native-start.mjs --packaged`，可查看从启动器开始到服务就绪、项目解码、窗口帧回调和旧历史摘要构建的毫秒数。帧时间来自 NSH 回调，系统实际显示画面的时间可能更晚。要测量 Windows 便携版集中加载启动模块的效果，请在构建后执行 `node --import ./scripts/trace-desktop-startup.mjs dist/LocalAPI/resources/app/desktop/main.mjs`。
- **独立界面预览**：`npm run preview` 在独立窗口预览 `desktop/native-ui/Preview.tsx`（`127.0.0.1:8791`），默认展示使用内存示例数据的变量表。也可以指定相对于 `desktop/native-ui` 的独立入口（预览入口需自行调用 `mount`，无需启动工作台服务）：
  ```sh
  npm run preview -- tests/project-environment-fixture.tsx
  ```

### 便携包下载与进阶文档

运行 `node scripts/delivery-index.mjs` 可查询当前 `main` 的便携包下载链接、到期时间和 SHA-256。当前提交没有通过的构建或产物已过期时，命令会报告原因。

- [便携包校验与启动指南](docs/PORTABLE-QUICKSTART.md)
- [Windows 安装包、签名与回滚恢复](docs/WINDOWS-RELEASE.md)
- [企业数据库连接预览（SQL Server / Oracle / 达梦 DM8）](docs/ENTERPRISE-DATABASE-PREVIEW.md)

## 保存、协作与备份项目

- **Git 团队协作**：在项目中选择「打开位置」可查看磁盘上的项目文件。共享定义时，将项目目录纳入 Git，接收方克隆到数据目录下与项目 ID 同名的空目录即可。定义可能含 URL、凭据或环境变量，提交前请先检查。
- **导入与按需导出**：导入前请先确认目标项目和文件格式。共享部分已保存的定义时，在「导出」中选择资源，检查范围和依赖后确认下载。
- **含本地历史的完整备份**：要保留本地执行历史，在「导出项目」中选择「Locapi」，点击「确定导出」保存完整备份，再通过「导入项目 → Locapi」恢复。
- 相关设计文档：[选择资源导出](docs/ADR-SCOPED-DEFINITION-EXPORT.md) · [原生格式的支持范围](docs/ADR-NATIVE-PROJECT-EXPORT.md)

## 回环 HTTP API 与 MCP 服务

### 回环 HTTP API

`npm run start:server` 可启动无界面的本地回环服务。终端会打印会话地址，调用本地 API 时将地址片段 `#token=` 后面的值作为 `x-local-token` 请求头（例如请求 `GET /api/projects`）。此模式的数据目录默认为 `.local-api/`，可用 `LOCAL_API_DATA` 指定。

### MCP（Model Context Protocol）服务

通过标准输入输出（stdio）将 Locapi 接入 Claude Desktop、Cursor、Windsurf、Antigravity、VS Code 等 AI 编程助手，需显式指定允许访问的项目：

```sh
# 默认只读权限
node src/mcp.mjs --project <project-id>

# 开启项目定义的写入权限
node src/mcp.mjs --project <project-id> --write

# 同时开启已保存测试计划的执行权限
node src/mcp.mjs --project <project-id> --write --execute
```

MCP 客户端配置示例：

```json
{
  "mcpServers": {
    "locapi": {
      "command": "node",
      "args": ["/绝对路径/locapi/src/mcp.mjs", "--project", "<project-id>"]
    }
  }
}
```

## 开发检查与架构验证

服务、原生界面、依赖图和 TLA+ 宿主关停模型的检查说明见 [当前架构边界](docs/ADR-ARCHITECTURE-BOUNDARIES.md)。

```sh
npm run check
npm test
npm run check:architecture
npm ci --prefix desktop
npm run check --prefix desktop
npm test --prefix desktop
```

## 常见问题（FAQ）

**Locapi 需要注册账号或联网同步吗？**
不需要。Locapi 默认完全离线运行，所有项目定义、环境变量、Mock 规则与执行历史都保存在本地目录中，支持直接通过 Git 管理。

**可以从 Postman、Apipost、Apifox、Insomnia 或 Swagger 迁移吗？**
可以。支持 OpenAPI 3 / Swagger 2（文件或 URL）、Postman Collection 与环境、Apipost JSON 与本地目录、Apifox、YApi、Insomnia v4/v5、HAR 1.2、Apidoc、Apizza、Eolink、cURL 和 Markdown，导入前均可预览接口、服务、模型与环境范围。

**前置/后置脚本如何保证安全与稳定？**
所有脚本均在独立的 QuickJS-Emscripten Worker 沙箱中执行，具备堆内存精确记账与执行时间/活动预算限制，不会直接暴露宿主 Node.js 进程。

**AI 助手如何通过 MCP 安全操作工作台？**
`src/mcp.mjs` 强制通过 `--project <project-id>` 隔离项目范围，默认仅允许只读查询；只有显式传入 `--write` 才可修改定义，传入 `--write --execute` 才可执行已保存的测试计划；数据库、WebSocket 与 gRPC 会话均有独立的显式授权机制。

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
