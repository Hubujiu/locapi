# Locapi

本地优先的 API 工作台，提供原生桌面界面、回环 HTTP API 和 MCP 服务。

## 启动桌面版

从源码启动需要 Node.js 24。Linux 还需要 GTK 4.14 开发包和 libclang。构建打包版还需要 Rust 1.97 或更高版本。

```sh
npm ci
npm ci --prefix desktop
npm start
```

Windows 可双击 `scripts/start.cmd`。默认数据位于应用数据目录的 `local-api-desktop-nsh` 下。设置 `LOCAL_API_DESKTOP_DATA` 可在独立目录试用。

`npm start` 和 `npm run dev` 默认使用 NSH 热更新（127.0.0.1:8790）。保存界面源码后，开发窗口会自动刷新。刷新可能重置临时界面状态，重要编辑请先保存。改动 Node 服务或桌面宿主后，需要退出应用并重新运行开发命令。仅在验证打包效果时使用 `npm run start:packaged`。

`npm run preview` 在独立窗口预览 `desktop/native-ui/Preview.tsx`（127.0.0.1:8791），默认展示使用内存示例数据的变量表。也可以指定相对于 `desktop/native-ui` 的独立入口，例如 `npm run preview -- tests/project-environment-fixture.tsx`。预览入口需要自行调用 `mount`，无需启动工作台服务。

运行 `node scripts/delivery-index.mjs` 可查询当前 main 的便携包下载链接、到期时间和 SHA-256。当前提交没有通过的构建或产物已过期时，命令会报告原因。[便携包校验与启动](docs/PORTABLE-QUICKSTART.md) · [Windows 安装与恢复](docs/WINDOWS-RELEASE.md) · [企业数据库连接](docs/ENTERPRISE-DATABASE-PREVIEW.md)

## 保存与共享项目

在项目中选择「打开位置」可查看项目文件。共享定义时，将项目目录纳入 Git，接收方克隆到数据目录下与项目 ID 同名的空目录。定义可能含 URL、凭据或环境变量，提交前先检查。

导入前先确认目标项目和文件格式。共享部分已保存的定义时，在「导出」中选择资源，检查范围和依赖后确认下载。要保留本地历史，在「导出项目」中选择「Locapi」，点击「确定导出」保存完整备份，再通过「导入项目 → Locapi」恢复。[选择资源导出](docs/ADR-SCOPED-DEFINITION-EXPORT.md) · [原生格式的支持范围](docs/ADR-NATIVE-PROJECT-EXPORT.md)

## HTTP API 与 MCP

`npm run start:server` 启动回环服务。终端会打印会话地址。调用本地 API 时将地址片段 `#token=` 后面的值作为 `x-local-token` 请求头，例如请求 `GET /api/projects`。此模式的数据目录默认为 `.local-api/`，可用 `LOCAL_API_DATA` 指定。

通过标准输入输出连接 MCP 时，显式指定允许访问的项目。默认只读，`--write` 开启写入，`--write --execute` 开启已保存计划的执行权。

```sh
node src/mcp.mjs --project <project-id>
```

## 检查

服务、原生界面和依赖检查的说明见[当前架构边界](docs/ADR-ARCHITECTURE-BOUNDARIES.md)。

```sh
npm run check
npm test
npm ci --prefix desktop
npm run check --prefix desktop
npm test --prefix desktop
```
