# Proposal

## Why

Piwork 已在 Core 托管入口提供 Desktop 工作台，但首次使用还要创建管理员、登录并切到独立 ServeUI。将 Core 管理并入 Desktop 后，首次使用只需配置模型，日常管理和 Work 可从同一界面进入。

## What Changes

- **BREAKING** 以单所有者的私有安装交付。移除 Piwork 的账号密码、用户管理、首管理员初始化、登录与注销。Core 内部保留稳定的所有者身份，按实际数据归属安全接收旧安装。
- **BREAKING** UI 与 Core 默认通过回环 HTTP 供私有主机或 VM 使用。远程浏览器和 CLI 经部署者控制的受保护转发访问。现有服务器 IP 的匿名直连退出支持范围。
- Core 托管的 Desktop 在顶栏提供「Core 设置」，承接状态与运行时、AI 模型、Skills / Packages 能力库和新 Work 默认。直接打开已配置的安装进入 Works，缺配置时进入同一外壳中的模型配置。旧管理对象和已知包任务深链接进入对应页面。
- 独立 `piwork-cli desktop` 与 CLI 一同免登录连接 Core。保留选择目标、业务命令、Work 代理和离线 `.work` 检查。完整 Core 设置随托管 Desktop 交付。
- 迁移并保留原管理业务、Work 所有权、已接受任务和诊断语义。继续以独立 operator 凭证访问受保护管理 API，以 mTLS 维持 Agent 回连，以普通浏览器上下文分区 Service Cookie 和暂存。

## Capabilities

### New Capabilities

本变更复用现有能力目录。

### Modified Capabilities

- `core-service-startup`、`work-access`、`core-admin-api`、`serve-control-plane`：私有接入、安装所有者、升级与 HTTP 授权。
- `user-authentication`、`user-administration`、`serve-ui-users`：退役账号密码和用户管理。
- `desktop-webui`、`web-onboarding`、`serve-ui`、`serve-ui-configuration`、`serve-ui-packages`：免登录 Desktop、模型首设及迁入的管理流程。
- `control-cli`、`cli-runtime-portability`、`browser-service-access`、`work-connectivity`、`service-network-access`：原生连接、浏览器会话与 Service 授权。
- `pi-package-management`、`work-lifecycle`、`work-snapshots`、`ai-model-management`：移除依赖账号登录的受理、观察和恢复条件。
- `native-runtime-distribution`、`docker-delivery`、`product-release-info`、`desktop-ui-language`、`ui-language`：单一网页外壳、交付及入口规则。

## Impact

- Go `internal/app`、`webapp`、`coreapp`、`corestore`、`identity`、`workaccess`、`client` 和 `cli`。重点核对所有者持久化、Core 请求入口及文件、包、日志、快照、Service 与会话观察的二次授权。
- `apps/desktop-webui` 接收有效管理模块与测试，`apps/console-webui`、独立 Shell 和内嵌资源退出构建。HTTP 契约、npm 工作区和 Go 嵌入资源与双语部署材料同步。
- 两项范围采用探索阶段的推荐选项，即单所有者私有入口与托管 Desktop 承载完整 Core 设置。当前互动原型仅用于审查导航和首设，其模拟行为不作为接入、升级或运行证据。
