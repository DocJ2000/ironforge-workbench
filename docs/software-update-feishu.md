# 铁炉堡工作台软件更新使用文档（飞书版）

适用版本：0.1.29 及以上。0.1.28 及更早版本仍从 GitHub Releases 检查更新，需要先手动安装一次 0.1.29 安装包，之后就会改用飞书检查更新。

## 1. 更新方式有哪些变化

| 项目 | 旧方式（0.1.28 及更早） | 新方式（0.1.29 起） |
| --- | --- | --- |
| 更新信息存放位置 | GitHub Releases 和 `latest.yml` | 飞书云文档 · 多维表格「软件更新登记表」 |
| 打开软件后 | 自动向 GitHub 查询 | 自动读取飞书登记表（需要先连接飞书） |
| 下载安装包 | 从 GitHub 下载 | 通过飞书附件下载到本机 |
| 完整性校验 | GitHub 发布的 `sha512` | 登记表里的 `SHA256`，不一致会删除下载文件 |
| 是否自动安装 | 否 | 否，仍由用户点击后才安装 |

以下功能不依赖飞书，未连接飞书时照常使用：GitLab 项目列表、上传/下载、合并审核、历史记录、铁炉堡入口等。只有「软件更新」需要先连接飞书。

更新登记表地址（在软件中点击「飞书更新登记表」也会打开）：

<https://tinyphoton.feishu.cn/base/XLuFbEVyBaJbsKsnFdMcXh40n1A?table=tblDdMmlP2JiP0aK&view=vew3AUt2SA>

## 2. 普通用户：怎么更新

1. 打开铁炉堡工作台，点击左下角 **账户与连接**。
2. 在页面下方找到 **软件更新**，点击 **检查新版本**。
3. 如果还没连接飞书，会提示需要连接飞书，按钮变为 **连接飞书**：
   - 点击后出现二维码，并同时在浏览器打开飞书授权页面（二选一）；
   - 用手机飞书扫码，或在浏览器里确认登录；
   - 登录成功后软件会自动重新检查一次更新。
   - 在本机已经用飞书 CLI 登录过、且授权仍有效时，会跳过这一步直接检查。
   - 登录授权只需要做一次；之后如果失效，软件会提示「飞书登录已失效」，再点一次 **连接飞书** 即可。
4. 发现新版本后，页面显示新版本号和「这次更新了什么」。
5. 点击 **下载新版本**，可以继续使用其他页面，下载完成后软件会弹出提醒。下载的文件先放在本机临时目录，校验不通过会被删除。
6. 点击 **重启并安装**，软件会先备份本软件的设置和加密凭据，然后退出并启动安装程序；安装完成后重新打开软件即可。

说明：

- 软件不会在后台静默安装新版本，检查、下载、安装都需要用户点击。
- 打开软件约 30 秒后会自动检查一次，之后每 6 小时检查一次；只有当前没有更新任务、也没有等待登录时才会自动检查。
- 升级只替换软件本身，不会修改或删除用户选择的工程项目文件夹。
- 如果安装包校验失败，页面会提示「安装包校验失败（SHA256 不匹配），已删除下载文件，请重试。」

## 3. 更新登记表里每列的含义

表：`tblDdMmlP2JiP0aK`（软件更新登记表），字段如下：

| 列名 | 必填 | 说明 |
| --- | --- | --- |
| 程序名 | 是 | 写 `ironforge-workbench`。软件只会取「程序名」中包含 `ironforge-workbench` 的记录 |
| 版本号 | 是 | 如 `0.1.29` 或 `v0.1.29`，开头带不带 `v` 都可以。软件按数字逐段比较版本号，取**版本号最高**的一条，不按行的先后 |
| 作用简述 | 建议 | 显示在「这次更新了什么」里。每行一条，开头写 `- ` 会被自动去掉；可以写多行 |
| EXE | 是 | 上传要分发的安装包文件（`ironforge-workbench-Setup.exe`），软件取附件里的第一个文件下载 |
| SHA256 | 是 | 安装包的 64 位十六进制 SHA-256 小写值。不填或格式不对时软件会拒绝下载 |
| 设计文档 | 否 | 相关说明文档链接，仅作登记备查，软件更新时不读取这一列 |

## 4. 维护者：发布一个新版本

### 4.1 准备代码与版本号

1. 修改 `package.json` 的 `version`（例：`0.1.29`），在 `CHANGELOG.md` 顶部补充本版本说明。
2. 确认没有把账号、访问码、私钥等敏感信息写入代码或安装包。

### 4.2 生成 Windows 安装包

在能运行 `node`、`npm`、Git（`git` 命令需要在 PATH 中能找到）的 Windows 电脑上执行：

```powershell
npm.cmd install
npm.cmd test -- --run
npm.cmd run lint
npm.cmd run audit:public-release
npm.cmd run package:win
```

`package:win` 会依次：构建网页与主进程代码、把便携版 Git 放进 `dist-runtime/git`、把飞书 CLI 运行时（`node.exe` 和 `@larksuite/cli`）放进 `dist-runtime/lark`、执行公开包审计，最后生成 `release/ironforge-workbench-Setup.exe`。

说明：

- 不再需要设置 `GH_OWNER`、`GH_REPO` 等 GitHub 发布变量。
- 飞书 CLI 运行时默认从本机 `%APPDATA%\npm\node_modules\@larksuite\cli` 或 Muradin 便携版运行时里查找；也可以设置环境变量 `LARK_CLI_SOURCE` 指定 CLI 目录、设置 `LARK_NODE_EXE` 指定 `node.exe`。
- 构建机器不需要登录飞书；只需要能拿到上面的 CLI 文件。

### 4.3 计算安装包 SHA-256

```powershell
(Get-FileHash release\ironforge-workbench-Setup.exe -Algorithm SHA256).Hash.ToLower()
```

把输出记下来，填到登记表的 `SHA256` 列。

### 4.4 在飞书登记表新增一行

可以用飞书网页手动操作，也可以在本机已登录飞书 CLI 的情况下用命令。以下命令都在仓库根目录运行；Windows PowerShell 直接把 JSON 传给 `--json` 容易丢失引号，建议先写成 UTF-8 文件再引用：

```powershell
$fields = @{
  程序名 = 'ironforge-workbench'
  版本号 = '0.1.29'
  作用简述 = "- 软件更新改用飞书登记表`n- 修复示例问题"
} | ConvertTo-Json -Compress
[IO.File]::WriteAllText("$PWD\fields.json", $fields, [Text.UTF8Encoding]::new($false))

lark-cli base +record-upsert `
  --base-token XLuFbEVyBaJbsKsnFdMcXh40n1A `
  --table-id tblDdMmlP2JiP0aK `
  --as user `
  --json '@fields.json'
```

命令会返回新记录的 `record_id`。然后在同一行上传 `EXE` 附件（`--file` 只能使用当前目录下的文件，请保持在工作区根目录运行）：

```powershell
lark-cli base +record-upload-attachment `
  --base-token XLuFbEVyBaJbsKsnFdMcXh40n1A `
  --table-id tblDdMmlP2JiP0aK `
  --record-id <上一步返回的 record_id> `
  --field-id EXE `
  --file release\ironforge-workbench-Setup.exe `
  --as user
```

最后把第 4.3 步算出的 SHA-256 填进同一行的 `SHA256` 列：

```powershell
$sha = (Get-FileHash release\ironforge-workbench-Setup.exe -Algorithm SHA256).Hash.ToLower()
$fields = @{ SHA256 = $sha } | ConvertTo-Json -Compress
[IO.File]::WriteAllText("$PWD\fields.json", $fields, [Text.UTF8Encoding]::new($false))
lark-cli base +record-upsert `
  --base-token XLuFbEVyBaJbsKsnFdMcXh40n1A `
  --table-id tblDdMmlP2JiP0aK `
  --record-id <record_id> `
  --as user `
  --json '@fields.json'
```

（在网页里直接新建记录、上传附件、填写 SHA256 也可以，效果相同。）

### 4.5 发布后检查（建议做一遍）

1. 在登记表里确认新行的 `程序名`、`版本号`、`EXE`、`SHA256` 都已保存。
2. 在任意一台电脑上打开铁炉堡工作台 → 账户与连接 → 软件更新 → 检查新版本，应能看到新版本和更新说明。
3. 点击下载，完成后确认提示「校验通过」且能正常重启并安装。

## 5. 常见问题

**提示「需要连接飞书后才能检查更新」或「飞书登录已失效」**
点「连接飞书」重新扫码，或在浏览器里打开登录页面确认授权。铁炉堡工作台的其他功能不受影响。

**提示「飞书更新登记表里还没有铁炉堡工作台的更新记录」**
检查登记表里是否有 `程序名` 包含 `ironforge-workbench` 且 `版本号` 非空的行；注意「程序名」写错（例如大小写之外多了前缀）也可能匹配不到，但大小写不敏感。

**提示「安装包校验失败（SHA256 不匹配）」**
说明登记表里的 SHA256 和附件文件不一致，通常是填错了行或附件被替换过。重新上传安装包并更新 SHA256。

**提示「更新记录里没有提供 SHA256 校验值」**
软件要求必须有 SHA256 才允许下载，请在登记表补全 64 位小写十六进制值。

**扫码后页面没有反应**
可以让二维码下方的「在浏览器中打开」链接，在电脑浏览器里完成登录。

**低版本（0.1.28 及更早）怎么办**
这些版本仍只认 GitHub Releases，需要先手动下载并安装 0.1.29 安装包，之后才会使用飞书更新。

## 6. 权限与安全说明

- 登录使用本机 `lark-cli` 的飞书授权（扫码或浏览器确认），只申请读取多维表格和下载附件所需的权限；软件不保存、不上传公司的访问码或工程文件。
- 登录状态保存在本机当前用户的 `lark-cli` 配置目录中，升级时随软件设置一起备份。
- 安装包尚未进行 Windows 代码签名，第一次安装时系统可能提示安全确认；请确认下载来源是飞书登记表的官方记录。
- 软件只会在用户点击 **重启并安装** 后启动安装包，安装前自动备份设置与加密凭据。
