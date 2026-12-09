# 单机部署示例

[English](README.md) | **简体中文**

Linux x86-64、rootful Docker Engine 28+、Compose 2.24+。默认只运行统一应用容器，网页完成初始化；无需业务环境变量。客户端使用 Linux 原生 CLI。

使用独立目录 `/var/lib/piwork/examples/single-host/core`。先停止端口冲突的安装，不删除它的数据。

该镜像提供免登录的私有 Desktop 入口。

```sh
docker compose -f docker-compose.yml up --detach --wait --wait-timeout 600 core
```

打开 `http://127.0.0.1:17891`。已有配置直接进入 Works。首次打开时，在 Desktop 填写或选择模型，再点 **保存并继续**。Core 自动绑定 Runtime 并准备依赖。模型 Test 可选，保存不调用模型。从 Works 首页打开 **··· → 设置**，默认进入**运行环境**。其余设置可从**模型库**、**能力库**和**新 Work 默认配置**进入。

UI 默认 `127.0.0.1:17891`，Core 默认 `127.0.0.1:17871`，供单所有者主机或私有 VM 使用。远程访问须经部署者授权的转发。回环地址不能区分同一共享主机的系统用户。浏览器只连接 UI，文件、事件及 `/services/<workId>/<serviceId>/<port>/` 使用同一入口。Core 后端经回环连接，Host、Origin 和 CSRF 在实际入口校验。内部 Agent 使用 7172 mTLS，用户 Service 不发布宿主端口。

托管 Service 与工作台同源，须视为可信应用；其脚本可使用当前用户的 UI 权限。应用须支持动态 Service URL 前缀；旧根路径应用不会自动改写源码、镜像或包。Service 支持响应 Cookie 的服务端登录、Basic/Bearer、HTTP、SSE 和 WebSocket。响应 Cookie 按浏览器会话及 Service 保存在服务器，HTTP 入口不转发 Secure Cookie。依赖 document.cookie/Cookie Store 读写（如脚本读取 CSRF Cookie）的应用不保证透明兼容；脚本写入浏览器 Cookie 也不保证同 IP 跨 Service 隔离，且不会转发上游。不支持硬编码 .work URL、跨站 SSO 或上游 HTTPS 的透明适配。应用 CSP/X-Frame-Options 保留；禁止嵌入时使用新标签页。

可选 Linux 原生客户端连接已有 Core，退出客户端不影响 Core 或 Work：

```sh
piwork-cli --core http://127.0.0.1:17871 desktop --port 17901
```

```sh
docker compose -f docker-compose.yml stop core
docker compose -f docker-compose.yml up --detach --wait --wait-timeout 600 core
```

包含启动准备复用的 Core 构建可在相同 Engine、镜像和规则下复用保存在数据卷的成功校验；首次建记录及失效后仍会完整重验。默认准备未完成时，全局 /readyz 保持未就绪，但已通过当前核验的既有 Work 可独立恢复并访问。首次安装、新镜像及首次建记录不适用重启性能目标。

Core 进程日志保存在数据目录的 `logs/core/`，按 16 MiB 分片，保留上限 256 MiB、7 天。保持数据卷挂载；覆盖范围边界见[安装指南](../../deploy/docker/README.zh-CN.md#terminal-operations)。

管理员可从 Linux CLI 或 Desktop 账户菜单的 **Export logs** 导出 Core 安全平台日志及自己全部 Work 日志，导出不会停止或 Apply Work。CLI：`piwork-cli --core http://SERVER_IP:17871 login --account admin`，`piwork-cli --core http://SERVER_IP:17871 logs export --output ./piwork-logs.zip`；用 `logs show EXPORT_ID` 与 `logs download EXPORT_ID --output FILE` 恢复原任务。结果包自就绪起保留 24 小时；部分结果保持 complete=false，并在 manifest.json 列出缺口。关闭 UI 面板或中断 CLI 不会取消已接受的 Core 任务。GUI 全流程无需运行命令；下载 ZIP 后由用户手工发给可信维护者，本功能不自动上传。

正常关闭保留用户、模型、Work ID、历史及卷。不要使用 down -v 或全局 prune。详见 [安装手册](../../deploy/docker/README.zh-CN.md#terminal-operations)。
