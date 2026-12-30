# Piwork CLI Privacy Policy

[简体中文](#简体中文)

This policy covers Piwork CLI (`pphboy.Piwork.CLI`), including Windows version 0.0.5 and its Desktop interface. Piwork CLI connects to the Piwork Core server you configure. That server can run on your computer or on a remote host.

## Telemetry and personal data

Piwork CLI does not collect usage telemetry or send automatic crash reports. The Piwork project does not receive your credentials, account details, conversations, files or logs through normal use of the CLI.

The CLI sends the data needed for your commands to your chosen Core. This can include personal information in your account, messages, attachments and uploaded files. Core stores Work files and conversation history on its host and keeps operational logs for troubleshooting. When you run a model, the configured provider receives the request, which can include conversation history, images and tool results.

## Credentials

- **Sign-in.** In version 0.0.5, the CLI sends your account name and password to your chosen Core to sign in. The CLI does not save your password. Core stores the account record and hashes of the password and session token. Current single-owner installations use local access without a Piwork sign-in.
- **Session token.** Version 0.0.5 saves the token, expiry time, Core address, account name, user ID and role in a local JSON file. To authenticate requests, the CLI sends the token only to the Core origin that issued it. A successful `piwork-cli logout` revokes the session and removes the saved credential. Desktop uses a separate browser cookie for local access.
- **Local storage.** The default Windows path is `%APPDATA%\piwork\client.json`. On Linux it is `~/.config/piwork/client.json`. You can override the location with `PIWORK_CONFIG_PATH` or `XDG_CONFIG_HOME`. Piwork relies on file permissions and does not encrypt the JSON file. On Windows, the CLI checks that access is restricted to the current user and the SYSTEM account.
- **Model API keys.** Core saves keys in private files under `secrets/` in its data directory. The CLI does not put them in `client.json`. When you test or use a model, Piwork sends the key to the endpoint you configured to authenticate the request. The provider's privacy policy applies to data it receives.

For remote connections, use HTTPS or an encrypted tunnel. Plain HTTP does not encrypt credentials or Work data in transit. Services, extensions and external tools you choose to run can have their own data practices.

## 简体中文

本隐私政策适用于 Piwork CLI（`pphboy.Piwork.CLI`），包括 Windows 版 0.0.5 及其 Desktop 界面。Piwork CLI 连接你配置的 Piwork Core 服务器。Core 可以运行在你的电脑上，也可以运行在远程主机上。

### 遥测与个人信息

Piwork CLI 不收集使用遥测数据，也不自动发送崩溃报告。正常使用 CLI 时，Piwork 项目方不会收到你的凭证、账号信息、对话、文件或日志。

CLI 将执行命令所需的数据发送给你选择的 Core，其中可能包含账号、消息、附件和上传文件中的个人信息。Core 在其所在主机上保存 Work 文件和对话历史，并保留运行日志用于排查问题。调用模型时，你配置的模型服务商会收到请求，内容可能包括对话历史、图片和工具执行结果。

### 凭证

- **登录。** 在 0.0.5 版中，CLI 将账号名和密码发送给你选择的 Core 进行登录。CLI 不保存密码。Core 保存账号记录以及密码和会话令牌的哈希值。当前的单所有者安装通过本机入口访问，无需登录 Piwork。
- **会话令牌。** 0.0.5 版将令牌、到期时间、Core 地址、账号名、用户 ID 和角色保存在本地 JSON 文件中。CLI 仅向签发该令牌的 Core 地址发送令牌，用于验证请求。成功执行 `piwork-cli logout` 会撤销会话并删除已保存的凭证。Desktop 使用单独的浏览器 Cookie 管理本机访问。
- **本地存储。** Windows 默认路径为 `%APPDATA%\piwork\client.json`，Linux 默认为 `~/.config/piwork/client.json`。可通过 `PIWORK_CONFIG_PATH` 或 `XDG_CONFIG_HOME` 更改位置。Piwork 通过文件权限保护该 JSON 文件，文件本身未加密。Windows 版 CLI 会检查访问权限是否仅限当前用户和 SYSTEM 账号。
- **模型 API Key。** Core 将密钥保存在其数据目录下的 `secrets/` 私有文件中。CLI 不会将密钥写入 `client.json`。测试或调用模型时，系统会向你配置的模型端点发送密钥进行身份验证。服务商收到的数据适用其隐私政策。

远程连接请使用 HTTPS 或加密隧道。普通 HTTP 在传输时不会加密凭证或 Work 数据。你选择运行的 Service、扩展和外部工具可能有各自的数据处理方式。
