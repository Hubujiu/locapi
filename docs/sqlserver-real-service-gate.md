# SQL Server 真实服务验收入口

本入口同时覆盖内部准备路径和显式预览 provider 的真实服务门禁，不代表已通过验收或 GUI 已支持。
测试显式启用真实服务后临时开启进程级预览门禁，并通过公共 dispatcher / 会话路径读取同一 fixture。
不安装/下载 SQL Server、不接受厂商条款、不创建服务/账号/数据库，不自动运行 DDL 或清理。
没有合法的隔离服务与配置时保持未验，不能用合成 TDS peer 或跳过替代真实验收。

## 操作员准备

仅在已获授权、许可条件已处理的独立可丢弃 SQL Server 实例上准备。勿指向用户现有业务数据库。

1. 管理员预先创建 `localapi_gate_ro` 与 `localapi_gate_rw` 两个隔离空库。在各库执行
   `tests/fixtures/sqlserver-real-service.sql`，建立同一合成表及四行固定数据，覆盖精确类型、NULL、正负时区偏移和 UTC。脚本遇已有对象会拒绝覆盖。
2. 管理员建立专用 SQL 登录和两个库中对应用户，仅授权该表 SELECT；不要使用 sa、sysadmin、
   db_owner 或业务登录。无需提供管理员凭据给测试。先配置用户权限，再把 ro 库设为 READ_ONLY，
   rw 库保持 READ_WRITE；此状态操作由有权管理员执行，测试不执行 ALTER DATABASE。
   参考官方 [ALTER DATABASE SET](https://learn.microsoft.com/en-us/sql/t-sql/statements/alter-database-transact-sql-set-options)。
3. 服务端配置有效 TLS 证书，连接 host 必须匹配证书身份；提供对应 CA PEM。不允许关闭证书校验、
   trustServerCertificate 或明文回退。使用显式 SQL 用户密码，不使用环境身份或 Azure 自动凭据。
4. 在仓库外创建权限受限 JSON 配置文件，结构如下。字段必须换成该合成实例的实际值；不要提交该文件，
   不把凭据放入命令行或日志。两个连接必须使用相同 host 和端口（省略端口视为 1433），可使用不同受限登录：

   ```json
   {
     "disposable": true,
     "readOnly": {
       "host": "localhost",
       "port": 1433,
       "user": "gate_reader",
       "password": "REPLACE",
       "database": "localapi_gate_ro",
       "ssl": true,
       "ca": "PEM CA CONTENT"
     },
     "readWrite": {
       "host": "localhost",
       "port": 1433,
       "user": "gate_reader",
       "password": "REPLACE",
       "database": "localapi_gate_rw",
       "ssl": true,
       "ca": "PEM CA CONTENT"
     }
   }
   ```

## 显式运行

```sh
LOCALAPI_SQLSERVER_REAL=1 LOCALAPI_SQLSERVER_REAL_CONFIG=/absolute/private/gate.json node --test tests/sqlserver-real-service.test.mjs
```

默认不连接并明确 skip；显式启用但缺路径、文件不可读、配置无效或服务不可用必须失败，不能 skip。
现有连接/查询/进程预算不变，不自动重试。凭据不进入子进程 argv，内部进程路径仍使用原 IPC 合同。
测试错误只含固定阶段标签（config、permissions、read-only-direct/process、read-write），不打印服务器返回的原始错误、配置、密码或查询结果。

门禁先以真实连接核对 SELECT 权限及已列举的高权限/表写权限为零，再执行：

- READ_ONLY：真实内部编译→Tedious→查询，匹配固定列与合成行；另验证原隔离进程准备入口返回一致结果。
- 精确 decimal 参数：通过子进程路径匹配固定的 `decimal(38,18)` 合成值，并确认最后一位相邻值不匹配。旧 fixture 需要由操作员在已批准的隔离环境重新准备；测试不会迁移现有表。
- 公共 preview dispatcher：精确 decimal/temporal/NULL 输出；同一 DatabaseSessions provider 正例、撤销后拒绝，以及 READ_WRITE 拒绝。
- READ_WRITE：真实服务必须返回 READ_WRITE。包裹真实 factory 的只观察记录器确认仅调用一次导出的
  `SQLSERVER_READONLY_PROBE`，不调用提交的 SELECT，且不发布结果、无重连。

负例是**真实适配器调用边界的应用派发证据，不是服务器审计/抓包证明**。权限检查也不是所有可能权限的
全面安全审计，操作员必须实际保持最小权限。使用下方独立门禁验收运行中撤销的服务端终态。
测试使用无 UDF/触发器的固定表，不概括为任意只读查询都没有外部副作用。

SQL Server 2022 CU22 的真实只读门禁曾在主线 `d89cc05ca368a157c169615731c587f40d6bafba` 输出 `SQLSERVER_REAL_READ_GATE_PASS`。此作业验证了受限登录、TLS、精确值及已撤权会话拒绝。运行中撤权另在 Windows 客户端与隔离 Linux CU22 容器上实测通过。[真实服务作业](https://github.com/Hubujiu/local-api-workbench/actions/runs/44284284067/job/134732807105) · [运行中撤权实测](../audit/review/logs/followup-sqlserver-real-revocation.tap)

## 运行中撤权

在获许可的 SQL Server 2022 CU22 隔离实例（`16.0.4225.2`）上，先创建两个基础夹具。在将 `localapi_gate_ro` 设为 `READ_ONLY` 前，从该库执行 `tests/fixtures/sqlserver-real-revocation.sql`。给读取账号授予新增合成表和行级过滤函数的 `SELECT`，并保留两个基础夹具表的 `SELECT`。行级过滤在同一查询中读取可写库的锁夹具。保持跨库所有权链的默认隔离。[CU22 版本号](https://learn.microsoft.com/en-us/troubleshoot/sql/releases/sqlserver-2022/cumulativeupdate22) · [行级过滤权限](https://learn.microsoft.com/en-us/sql/relational-databases/security/row-level-security?view=sql-server-ver16)

在仓库外准备权限受限的 `revocation-control.json`，含 `blocker` 和 `observer` 两个字段。各字段使用上方连接格式和相同的本机 `127.0.0.1` 地址、端口及 CA，证书须覆盖此地址。三个账号互相独立。`blocker` 在 `localapi_gate_rw` 可读取夹具表以持有合成锁。`observer` 连接 `master`，需要 `VIEW SERVER PERFORMANCE STATE` 来读取请求与会话 DMV。[SQL Server DMV 权限](https://learn.microsoft.com/en-us/sql/relational-databases/system-dynamic-management-objects/sys-dm-exec-requests-transact-sql?view=sql-server-ver17)

```sh
LOCALAPI_SQLSERVER_REAL_CONFIG=/absolute/private/gate.json \
LOCALAPI_SQLSERVER_REVOKE_CONTROL=/absolute/private/revocation-control.json \
node --test tests/sqlserver-real-revocation.test.mjs
```

`SQLSERVER_REAL_REVOCATION_PASS` 表示观察连接在撤权前看见指定请求因夹具锁阻塞，且撤权后、正常查询超时前看见该 SQL Server 会话消失。测试同时检查客户端拒绝结果、拒绝再次查询，且原请求没有重连。未设置 `LOCALAPI_SQLSERVER_REVOKE_CONTROL` 时跳过，启用后配置或实测失败只输出固定阶段标签。
