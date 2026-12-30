<p align="center">
  <img src="desktop/native-ui/icon.png" alt="Locapi Logo" width="84" height="84" />
</p>

<h1 align="center">Locapi</h1>

<p align="center">
  <strong>Local-first, offline-capable native desktop API workbench, multi-protocol client &amp; MCP server.</strong>
</p>

<p align="center">
  <a href="https://github.com/Hubujiu/locapi/actions/workflows/ci.yml"><img src="https://github.com/Hubujiu/locapi/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI Status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D24-339933.svg" alt="Node.js >= 24" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg" alt="Windows | macOS | Linux" />
  <img src="https://img.shields.io/badge/MCP-ready-6f42c1.svg" alt="Model Context Protocol Ready" />
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="llms.txt">llms.txt (For AI &amp; LLMs)</a>
</p>

---

**Locapi** is a local-first API workbench and open-source desktop alternative to Postman, Apipost, Apifox, and Insomnia. Built with a native cross-platform UI (**NSH**, no Electron browser wrapper), an isolated **QuickJS** scripting sandbox, a loopback HTTP API, and a project-scoped **Model Context Protocol (MCP)** server, Locapi keeps all API definitions, environments, mock rules, test plans, and execution history strictly on your machine — with zero mandatory cloud account or vendor lock-in.

## Key Capabilities

| Area | What Locapi Supports |
| --- | --- |
| **Multi-Protocol Client** | **HTTP / HTTPS (REST)**, **SSE (Server-Sent Events)** with multi-provider streaming aggregation, **GraphQL** (schema introspection & variables), **gRPC** (server reflection, `.proto`, unary/streaming/bidirectional live sessions), **WebSocket**, **Socket.IO** (v2 legacy & v4 modern), **Raw Wire / TCP / UDP**, and **ISO 8583 / Protobuf / MessagePack** codecs |
| **Authentication** | Bearer, Basic, API Key, **OAuth 2.0**, **OAuth 1.0**, **AWS Signature v4** (including query presigning), **Digest**, **NTLMv2**, **JWT**, **Hawk**, **Akamai EdgeGrid**, **Atlassian ASAP**, plus folder & project-level inherited auth |
| **Built-in Databases & SSH** | **MySQL**, **PostgreSQL**, **SQLite**, **MongoDB**, **Redis**, **ClickHouse**, plus opt-in read-only **Enterprise Preview** for **SQL Server**, **Oracle (Thin/TCPS)**, and **Dameng DM8** (compiled Rust native helper with TLS/mTLS), with **SSH tunneling** and explicit TLS/CA verification |
| **Sandboxed Scripting & Assertions** | Isolated **QuickJS-Emscripten** worker sandbox with tracked heap accounting and execution budgets; built-in `chai`, `crypto-js`, `lodash`, `moment`, `uuid`, `ajv` (JSON Schema), `xml2json`, `json5`, `faker`, Handlebars response visualizer, and Mock.js-compatible templates; Postman & Apipost script dialect compatibility |
| **API Design, Mock & Docs** | Visual **Data Models / JSON Schema**, **Parameter Description Library**, conditional local **Mock Server**, versioned **Markdown** docs, offline HTML export, standalone share reader, and multi-language request code generation |
| **Test Plans & Load Runs** | Multi-step execution plans across HTTP, gRPC, Socket.IO, Wire/TCP, and Database operations with `if` branches, loops/repeat intervals, CSV/runtime data rows, failure policies, batch case reports, and staged load execution |
| **Universal Migration** | Import **OpenAPI 3 / Swagger 2** (file or HTTP/HTTPS URL), **Postman** (Collection & Environment), **Apipost** (JSON & local project directory), **Apifox**, **YApi**, **Insomnia** (v4/v5), **HAR 1.2**, **Apidoc**, **Apizza**, **Eolink**, **cURL**, **Markdown**, and **Locapi** full project backups; export scoped resources with dependency preview or full JSON backups |
| **AI Agent Ready (MCP)** | Native **stdio MCP server** (`src/mcp.mjs`) with explicit per-project scoping and progressive capability flags: read-only by default, `--write` for edits, `--write --execute` for running saved test plans |
| **Native & Bilingual UX** | Cross-platform native desktop interface (Windows, macOS, Linux) with **English & Simplified Chinese (`zh-CN`)** UI, light/dark themes, and Git-friendly local project directories |

## Why Locapi?

| Capability | Locapi | Typical Cloud-First Clients (e.g., Postman / Apifox) | Minimal File-Only HTTP Clients |
| --- | --- | --- | --- |
| **Offline & Account-Free** | 100% local-first, no sign-in required | Cloud sync / account increasingly required | Local-first |
| **Desktop Architecture** | Native UI via NSH (Windows / macOS / Linux) | Electron / WebView | Electron or CLI-only |
| **Protocols Beyond REST** | HTTP, SSE, GraphQL, gRPC, WebSocket, Socket.IO, TCP/Wire | Varies by tier | Mostly HTTP / GraphQL |
| **Database & SSH Tooling** | Built-in MySQL, Postgres, SQLite, MongoDB, Redis, ClickHouse + SQL Server/Oracle/DM8 preview | Paid tier or unavailable | Unavailable |
| **Script Isolation** | Tracked QuickJS-Emscripten sandbox with heap & time budgets | Node VM / host runtime | Host Node runtime |
| **AI Coding Agent MCP** | Built-in stdio MCP server with scoped read / write / execute grants | External plugin or cloud API | Usually unavailable |

## Quick Start

### Prerequisites

- **Running from source**: [Node.js 24+](https://nodejs.org/). On **Linux**, GTK 4.14 development libraries (`libgtk-4-dev`) and `libclang` (`libclang-dev`) are also required.
- **Building packaged binaries**: [Rust 1.97+](https://www.rust-lang.org/) in addition to the above.

### Run the Native Desktop Workbench

```sh
git clone https://github.com/Hubujiu/locapi.git
cd locapi
npm ci
npm ci --prefix desktop
npm start
```

- **Windows shortcut**: Double-click `scripts/start.cmd`.
- **Data directory**: Defaults to `local-api-desktop-nsh` inside your OS application data directory. Set `LOCAL_API_DESKTOP_DATA` to run in an isolated trial directory without touching existing projects.
- **Hot reload**: `npm start` and `npm run dev` enable NSH hot reload (`127.0.0.1:8790`). Saving UI source files automatically refreshes the development window (save important edits first, as refreshes may reset unsaved temporary UI state). Restart the app after modifying Node backend or desktop host code.
- **Packaged verification**: Use `npm run start:packaged` when verifying packaged output.
- **Startup timing** — Run `node --import ./scripts/trace-desktop-startup.mjs desktop/native-start.mjs --packaged` to log elapsed milliseconds from the launcher's entry point to service readiness, project decoding, the first window frames and any legacy history rebuild. Frame timestamps come from NSH callbacks. The OS may present pixels later. To measure the Windows portable build with its bundled startup modules, use `node --import ./scripts/trace-desktop-startup.mjs dist/LocalAPI/resources/app/desktop/main.mjs` after building.
- **Standalone UI preview**: `npm run preview` opens `desktop/native-ui/Preview.tsx` (`127.0.0.1:8791`) with in-memory fixture data without starting the workbench server. You can also pass a custom entry relative to `desktop/native-ui`, e.g.:
  ```sh
  npm run preview -- tests/project-environment-fixture.tsx
  ```

### Portable Builds & Enterprise Guides

Run `node scripts/delivery-index.mjs` to query the latest verified `main` portable download URLs, expiration timestamps, and SHA-256 digests across Windows, macOS, and Linux (reports the reason if no passing build exists or artifacts have expired).

- [Portable Package Verification & Quickstart](docs/PORTABLE-QUICKSTART.md)
- [Windows Installer, Signing & Recovery](docs/WINDOWS-RELEASE.md)
- [Enterprise Database Read-Only Preview (SQL Server / Oracle / Dameng DM8)](docs/ENTERPRISE-DATABASE-PREVIEW.md)

## Saving, Sharing & Backing Up Projects

- **Git Collaboration**: Choose **Open Location** inside a project to view its files on disk. Put the project directory under Git to share API definitions; teammates clone it into an empty directory named after the project ID under their data directory. Review URLs, credentials, and environment variables before committing.
- **Import & Scoped Export**: Confirm the target project and format before importing. To share a subset of saved definitions, open **Export**, pick resources, review the scope and resolved dependencies, and download.
- **Full Backup with History**: To preserve local execution history, choose **Locapi** under **Export Project** to save a complete backup JSON, and restore via **Import Project → Locapi**.
- Reference docs: [Scoped Definition Export](docs/ADR-SCOPED-DEFINITION-EXPORT.md) · [Native Project Export Scope](docs/ADR-NATIVE-PROJECT-EXPORT.md)

## Loopback HTTP API & MCP Server (For AI Agents)

### Loopback HTTP Server

Start the headless loopback API server:

```sh
npm run start:server
```

The terminal prints the local session URL. Pass the fragment value after `#token=` in the `x-local-token` HTTP header (for example, when calling `GET /api/projects`). Data is stored in `.local-api/` by default and can be overridden with `LOCAL_API_DATA`.

### Model Context Protocol (MCP) Server

Connect AI coding assistants (Claude Desktop, Cursor, Windsurf, Antigravity, VS Code, etc.) to Locapi over stdio with explicit project-level access control:

```sh
# Read-only access (default)
node src/mcp.mjs --project <project-id>

# Enable creating/updating project definitions
node src/mcp.mjs --project <project-id> --write

# Enable executing saved test plans
node src/mcp.mjs --project <project-id> --write --execute
```

Example MCP client configuration:

```json
{
  "mcpServers": {
    "locapi": {
      "command": "node",
      "args": ["/absolute/path/to/locapi/src/mcp.mjs", "--project", "<project-id>"]
    }
  }
}
```

## Development, Testing & Architecture Checks

See [Architecture Boundaries](docs/ADR-ARCHITECTURE-BOUNDARIES.md) for the service, native UI, dependency graph, and TLA+ host shutdown verification details.

```sh
npm run check
npm test
npm run check:architecture
npm ci --prefix desktop
npm run check --prefix desktop
npm test --prefix desktop
```

## Frequently Asked Questions (FAQ)

**Does Locapi require an account, telemetry, or cloud sync?**
No. Locapi runs completely offline by default and stores project definitions and execution history locally on disk.

**Can I migrate existing collections from Postman, Apipost, Apifox, Insomnia, or Swagger/OpenAPI?**
Yes. Locapi supports importing OpenAPI 3 / Swagger 2 (local JSON/YAML or URL), Postman Collections & Environments, Apipost JSON & local project directories, Apifox, YApi, Insomnia v4/v5, HAR 1.2, Apidoc, Apizza, Eolink, cURL, and Markdown — with pre-import previews of endpoints, servers, models, and environments.

**How does Locapi isolate pre-request and post-response scripts?**
Scripts execute inside an isolated QuickJS-Emscripten worker sandbox with explicit heap accounting and time/activity budgets rather than running directly in your host Node.js process.

**How do AI agents safely interact with Locapi via MCP?**
`src/mcp.mjs` enforces explicit `--project <project-id>` scoping and defaults to read-only mode. Writing definitions requires `--write`, and running saved execution plans requires `--write --execute`. Database, WebSocket, and gRPC sessions use dedicated opt-in grants.

**Why does Locapi use NSH instead of Electron?**
NSH renders a native desktop interface directly across Windows, macOS, and Linux, avoiding bundled Chromium overhead while keeping fast startup, low idle memory, and deterministic lifecycle shutdown.

## License

[MIT](LICENSE) © Local API Workbench / Locapi contributors.
