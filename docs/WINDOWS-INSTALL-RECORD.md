# Windows 安装记录校验

使用只读校验器核对既有安装记录与完整应用载荷。正式 MSI 见[Windows 发行说明](WINDOWS-RELEASE.md)。

## 记录与信任合同

记录字节为确定性 UTF-8 JSON，包含 schema、产品/app 名、Windows x64、payload head/版本、
manifest 文件名和 SHA-256，以及固定 LOCALAPPDATA 子目录、current-user/application-only 范围。
不写入任意绝对删除路径，不包含账户秘密、主机名、profile 路径或运行时自报 SID。
`managedContent` 只描述精确 payload manifest 加记录本身；`userDataManaged` 与
`deletionAuthorized` 均为 false。payload 根层该文件名及其大小写别名/子目录命名空间被保留；
验证器拒绝载荷占用保留名称。

既有构建回执 `build-input.json` 包含 `installRecord`、`installRecordSha256`、`installRecordBytes`。
记录不是 payload 的一部分，因此原 payload manifest 及其摘要不修改；安装器总库存增加一个文件。
验证器只有收到**独立核验构建输入中的**记录摘要才接受此额外文件，同时检查其摘要等于由预期
head/版本/manifest 和固定 schema 重新生成的记录摘要，再验证剩余完整 payload。缺失、改动、
不同产品身份、任意额外文件/目录仍拒绝；不会因为一个 marker 存在就信任或忽略整个目录。

```powershell
python scripts/verify_windows_first_install.py --local-app-data "$env:LOCALAPPDATA" --payload-head <full-head> --version <version> --manifest-sha256 <independently-pinned-manifest-sha256> --install-record-sha256 <independently-pinned-build-input-record-sha256>
if ($LASTEXITCODE -ne 0) { throw 'Installed files or install record did not verify' }
```

## 兼容性

- 历史 #258 无记录安装保持原验收命令与原回执语义；不能自动升级它，也不补写记录。
- 含记录的安装必须显式给 `--install-record-sha256`；省略该参数将按完整 payload 检查拒绝额外记录。
- 新模式的 `filesIncludingManifest` 包含 manifest 与记录；原 `files`/`bytes` 仍描述 payload，
  新增 `totalInstalledBytes` 包括记录，并回显记录摘要、字节数和 `deletionAuthorized: false`。
- 生命周期文件比较工具的 capture 与 installed verify 已显式透传该 pin，并有新格式/历史 #258 格式的组合测试；
  新目标仍需自己的独立 pin，不从基线自动继承。其他消费者也不得“自动忽略元数据”。

## 检查

`python -m unittest discover -s tests -p 'test_portable_*.py' -v`
