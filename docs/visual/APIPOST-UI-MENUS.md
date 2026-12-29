# Locapi 动态菜单顺序

[交接说明](../../HANDOFF.md) · [界面状态编号](APIPOST-UI-STATES.md)

以下是交接时 Locapi 界面树中 151 个展开菜单状态的记录。普通菜单按选项顺序列出，相同内容合并。禁用项沿用界面记录，项目名称和目录等来自样例。核对时先找到状态编号，再按对应入口展开 Apipost 比较。此表只记录本地观察结果，不代表每个选项都做过运行验证。

## 云端补充

[逐项复核记录](https://github.com/Hubujiu/locapi/blob/06a2d07171acb9fa52c26a8fcf495b04b356ad66/docs/visual/APIPOST-UI-CLOUD.md)使用 2.0.1 界面定义和 Locapi 源码。以下为改动后的静态顺序，不计入交接时的 151 个展开状态。

- 858、859 的常用填充在换行符之后追加回车符和回车换行组合。组合占两字节，在定长规则中禁用。
- 1074、1078 的空树新建菜单依次为导入 Proto 文件、服务反射。本地文件菜单依次为查看 Proto、重新导入、服务反射、删除。反射来源菜单依次为检查服务更新、导入 Proto 文件、删除。
- 1090 的 Tag 版本行按编辑、对比、移除排列。仅有更早版本时显示对比。

## 普通菜单

| 状态编号 | 代表入口 | 选项顺序 |
| --- | --- | --- |
| 75 | Postman 解析规则 | 标准模式（推荐） → 相同接口，作为用例解析 |
| 96、956 | 参数类型 | string → number → integer → boolean → object → array → null → any → allOf → anyOf → oneOf |
| 103 | 数据库类型 | MySQL → SQL Server（只读预览） → ClickHouse → 达梦 DM8（只读预览） → PostgreSQL → Oracle（只读预览） → Redis → MongoDB → GoldenDB → SQLite |
| 114、910 | 认证方式 | 继承父级 → 无需认证 → 私密键值对 → Basic auth → Bearer Token → JWT Bearer → Digest auth → OAuth 1.0 → OAuth 2.0 → Hawk authentication → AWS Signature → NTLM Authentication [Beta] → Akamai EdgeGrid → ASAP(Atlassian) |
| 116 | 添加位置 | Header → Query Params |
| 136、1024 | 每页条数 | 10 条/页 → 20 条/页 → 50 条/页 → 100 条/页 |
| 139、804 | 消息格式 | Text → JSON → XML → HTML → Binary |
| 141、794 | 消息类型 | Text → JSON → Binary → 参数数组 |
| 143 | 协议版本 | v2 → v3（禁用） → v4 |
| 147、786、815、818、819 | 选择目录 | 根目录 → 示例接口 |
| 148 | 接收完成条件 | 收到数据即完成 → 包尾含特殊字符（文本报文） → 包尾含特殊字符（二进制报文） → 包头 + 包体（包头存包体字节长度） → 定长报文 → 等待服务端关闭 |
| 150 | 特殊字符 | \\n 换行符 → \\r 回车符 → \\t 制表符 → \\b 退格符 → \\f 换页符 → \\\\ 反斜杠 → \\r\\n 回车换行 |
| 156、851 | raw 报文格式 | JSON → XML → Text → Hex → Base64 |
| 535、848 | JWT 添加位置 | Request Header → Query Param |
| 536、849 | JWT 签名算法 | HS256 → HS384 → HS512 → RS256 → RS384 → RS512 → PS256 → PS384 → PS512 → ES256 → ES384 → ES512 |
| 538 | Digest 签名算法 | MD5 → MD5-sess → SHA-256 → SHA-256-sess → SHA-512-256 → SHA-512-256-sess |
| 539 | OAuth 1.0 添加位置 | Request Headers → Request Body / Request URL |
| 540 | OAuth 1.0 签名方法 | HMAC-SHA1 → HMAC-SHA256 → HMAC-SHA512 → RSA-SHA1 → RSA-SHA256 → RSA-SHA512 → PLAINTEXT |
| 541 | Hawk 签名算法 | sha256 → sha1 |
| 542 | AWS 添加位置 | Request Headers → Request URL |
| 543 | ASAP 签名算法 | HS256（禁用） → HS384（禁用） → HS512（禁用） → RS256 → RS384 → RS512 → PS256 → PS384 → PS512 → ES256 → ES384 → ES512 |
| 544 | OAuth 2.0 添加位置 | Request URL → Request Headers |
| 545 | 授权方式 | Authorization Code → Authorization Code (With PKCE) → Password Credentials → Client Credentials → Refresh Token |
| 546 | 客户端认证 | Send as Basic Auth header → Send client credentials in body |
| 549、551、899 | 令牌请求参数位置 | Request Body → Request URL → Request Headers |
| 573 | SSH 认证方式 | 密码 → 公钥 → 密码与公钥 |
| 774 | PKCE 校验方式 | SHA-256 → Plain（禁用） |
| 782 | 二进制编码 | Base64 → Hexadecimal |
| 785、875、1077 | 状态列表 | 开发中 → 已完成 → 需修改 → 已废弃 → 接口状态管理 |
| 823、1050、1056 | 请求方法 | POST → GET → PUT → PATCH → DELETE → COPY → HEAD → OPTIONS → LINK → UNLINK → PURGE → LOCK → UNLOCK → PROPFIND → VIEW |
| 825、843 | raw 格式 | JSON → XML → JavaScript → Text → HTML |
| 831、846 | 认证类型 · 首段 | 继承父级（禁用） → 无需认证 → 私密键值对 → Basic auth → Bearer Token → JWT Bearer → Digest auth → OAuth 1.0 → OAuth 2.0 → Hawk authentication → AWS Signature → NTLM Authentication [Beta] → Akamai EdgeGrid → ASAP(Atlassian) |
| 838、933、1007 | 期望内容格式 | JSON → XML → HTML → Binary → 纯文本 → 自定义… |
| 839、932、1006、1108、1109、1110 | 期望状态码 | 200 成功 → 201 已创建 → 202 已接受 → 204 无内容 → 301 永久重定向 → 302 临时重定向 → 304 未修改 → 400 错误请求 → 401 需要认证 → 403 禁止访问 → 404 未找到 → 405 方法不允许 → 408 请求超时 → 409 冲突 → 410 已永久删除 → 415 不支持的媒体类型 → 422 无法处理的内容 → 429 请求过多 → 500 内部错误 → 501 未实现 → 502 网关错误 → 503 服务不可用 → 504 网关超时 → 自定义… |
| 856 | 填充方向 | 左填充 → 右填充 |
| 857 | 填充内容 | 自定义 → 常用选择 |
| 859 | 常用填充字符 | 空格 (space) → 零 (0) → 井号 (#) → 加号 (+) → 逗号 (,) → 竖线 (\|) → 分号 (;) → 制表符 (\\t) → 冒号 (:) → 换行符 (\\n) |
| 861 | 单行分隔符 | 请选择 → 逗号 (,) → 竖线 (\|) → 分号 (;) → 制表符 (\\t) → 空格 (space) → 冒号 (:) → 换行符 (\\n) → 回车符 (\\r) → 换行回车组合 (\\r\\n) |
| 862 | 统一分隔符 | 统一设置（禁用） → 逗号 (,) → 竖线 (\|) → 分号 (;) → 制表符 (\\t) → 空格 (space) → 冒号 (:) → 换行符 (\\n) → 回车符 (\\r) → 换行回车组合 (\\r\\n) |
| 866、867 | 报文编码 · 首段 | utf8 → GB2312 → GBK → GB18030 → Windows936 → EUC-CN → ISO-8859-1 → ISO-8859-16 → cesu8 → UTF7 → UTF7-IMAP → UTF-16 → UTF-16BE → utf16le → UTF-32 → UTF-32LE → ascii → binary → base64 → hex → Big5 → Big5-HKSCS → Windows950 → CP932 → CP936 → CP949 → CP950 |
| 868 | 请求处理函数 | 包尾添加特殊字符 → 计算内容长度并添加到包头（文本） |
| 871 | 返回处理函数 | 去除包头（指定包头长度） → 去除行尾换行符 → XML转JSON |
| 881 | 查询辅助操作 | 接口用例 → 一键压测 → Mock |
| 888 | 响应格式菜单 | JSON → XML → HTML → Binary → Text |
| 921 | 目标分组 | 根目录 → 订单查询 → 订单更新 |
| 922 | 报告类型 | 全部 → 手动创建 → 批量运行 → 单条运行 |
| 924 | 条件参数类型 | 请选择 → Header → Query → Body |
| 925 | 条件比较符 | 请选择 → 等于 → 不等于 → 小于 → 小于或等于 → 大于 → 大于或等于 → 包含 → 不包含 → 等于空 → 不等于空 → 存在 → 不存在 → 正则匹配 → 属于集合 → 不属于集合 |
| 935 | 引用及自定义期望 | 引用已定义期望（禁用） → 默认返回期望 → 成功 (200) → 自定义期望（禁用） → 新建响应期望 |
| 943 | 状态过滤 | 全部 → 开发中 → 已完成 → 需修改 → 已废弃 |
| 945 | 有效期 | 7天有效 → 30天有效 → 关闭分享 → 永久有效 |
| 946 | 访问限制 | 公开 → 密码 |
| 961 | 环境认证方式 | 无需认证 → 私密键值对 → Basic auth → Bearer Token → JWT Bearer → Digest auth → OAuth 1.0 → OAuth 2.0 → Hawk authentication → AWS Signature → NTLM Authentication [Beta] → Akamai EdgeGrid → ASAP(Atlassian) |
| 963 | 预执行操作菜单 | 自定义脚本 → 数据库 → 等待 |
| 965 | 后执行操作菜单 | 自定义脚本 → 数据库 → 断言 → 提取变量 → 等待 |
| 979 | 字符串格式 | date → date-time → time → duration → idn-email → email → hostname → idn-hostname → ipv4 → ipv6 → uri → uri-reference → iri → iri-reference → uuid → json-pointer → regex → password → binary → byte → char |
| 990 | 数值格式 | float → double → float32 → float64 |
| 991 | 整数格式 | int32 → int64 → int8 → int16 → uint8 → uint16 → uint32 → uint64 → long → short → byte |
| 992 | 布尔默认值 | true → false → 未设置 |
| 996 | HTTP 标签 | 克隆当前标签 → 关闭当前标签 → 关闭所有标签 → 强制关闭所有标签 → 关闭其他标签（禁用） → 强制关闭其他所有标签（禁用） → 保存所有标签 |
| 997、998、999、1000、1001、1002、1003、1004、1082 | 目录标签 | 克隆当前标签 → 关闭当前标签 → 关闭所有标签 → 强制关闭所有标签 → 关闭其他标签 → 强制关闭其他所有标签 → 保存所有标签 |
| 1016 | 目录右键 | 新建 → 粘贴接口/文本 → 分享 → 移动至 → 复制 → 编辑 → 删除 |
| 1017、1041 | HTTP 接口右键 | 分享 → 复制为cURL → 移动至 → 复制 → 克隆 → 删除 |
| 1040、1042、1043、1046 | 文档右键菜单 | 分享 → 移动至 → 复制 → 克隆 → 删除 |
| 1044 | TCP 客户端右键菜单 | 新建TCP方法 → 分享 → 移动至 → 复制 → 克隆 → 删除 |
| 1045 | TCP 方法右键菜单 | 分享 → 克隆 → 删除 |
| 1049 | 新建或打开接口的默认页 | 设计 → 调试 |
| 1051 | 默认请求方式 | none → multipart/form-data → application/x-www-form-urlencoded → application/json → application/xml → application/javascript → text/plain → text/html |
| 1052 | Cookie 值处理方式 | 编码处理 → 不编码处理 |
| 1053 | 目录点击设置 | 打开标签（建议） → 目录折叠打开 → 展开并打开标签 |
| 1054 | 响应示例保存方式 | 不保存（默认） → 自动保存到成功示例 → 自动保存到失败示例 |
| 1055 | 显示语言 | 简体中文 / CN → English / EN |
| 1097、1102、1107 | TCP 更多菜单 | 查找替换 → 简化 → 编辑响应示例数组 |
| 1129 | 单条查询操作 | 重命名 → 编辑响应示例 |
| 1131 | 多条查询操作 | 重命名 → 删除 → 编辑响应示例 |
| 1137、1177 | 覆盖模式 | 智能合并 → 完全覆盖 |
| 1138、1172 | 命名风格转换 | 保持原样 → 小驼峰 → 大驼峰 → 下划线 |
| 1142 | 注释写入 | 描述 → 不导入 |
| 1144 | 数据库连接列表 | 请选择数据库连接 |
| 1148 | C 类型命名风格 | Pascal Case → Underscore Case → Camel Case → Upper Underscore Case → Pascal Case Upper Acronyms → Camel Case Upper Acronyms |
| 1193、1195、1196 | 更多操作 | 查找替换 → 简化 |

## 长列表

长列表会复用滚动区外的行。生成代码语言按可见行纵向顺序拼接，1146、1166、1167 的三段合并后覆盖全部 27 项。1147 和 1189 只描述各自的可见部分。

| 状态编号 | 首个可见选项 | 末个可见选项 |
| --- | --- | --- |
| 1146 | C (cJSON) | JavaScript |
| 1147 | C (cJSON) | JavaScript |
| 1166 | Flow | Python |
| 1167 | Objective-C | TypeScript Zod |
| 1189 | JSON Schema | TypeScript |

C (cJSON) → C# → C++ → Crystal → Dart → Elixir → Elm → Flow → Go → Haskell → Java → JavaScript → JavaScript PropTypes → JSON Schema → Kotlin → Objective-C → PHP → Pike → Python → Ruby → Rust → Scala3 → Smithy → Swift → TypeScript → TypeScript Effect Schema → TypeScript Zod

Mock 内置变量对应 1027、1112 至 1128 和 1033。代码定义见 [mock-field-presets.js](../../src/shared/mock-field-presets.js)，包含内置变量、本地扩展和 Mock.js 建议。对多段可见行去重后，前 162 个内置变量与参照采集顺序一致。复查时区分仅在迭代场景可用的变量和普通预设。
