# Piwork Docker 安装与使用

[English](README.md) | **简体中文**

一个 Linux 应用提供 Core、完整网页工作台、管理和首次设置；CLI 为独立可选工具。

本版应用 Service 不设置 Piwork 内存上限或 Service 内存预留；CPU、服务/卷数量及 Agent/helper 内存政策仍有效。旧 Service memoryBytes 仅保留为兼容历史，memoryLimitMode / serviceMemoryPolicy 明确为 unlimited，零不表示零字节额度。正常关闭并启动新版 Core 后，受管恢复替换旧受限 Service 容器并保留 workspace。详见[资源与升级说明](https://github.com/pphboy/piwork/blob/main/openspec/specs/core-service-startup/spec.md)和 [Web base 手册](../images/web-base/README.zh-CN.md)。

## Docker Quick Start

<!-- docker-quickstart:start -->

Linux x86-64、rootful Docker Engine 28+。运行一个容器即可提供工作台、管理和首次设置，无需环境变量或客户端 CLI：

该镜像提供免登录的私有 Desktop 入口。

```sh
docker run --detach --init \
    --name piwork-core-quickstart \
    --network host \
    --restart unless-stopped \
    --stop-timeout 60 \
    --mount type=bind,src=/var/run/docker.sock,dst=/var/run/docker.sock \
    --volume /var/lib/piwork/quickstart/core:/var/lib/piwork/quickstart/core \
    docker.io/pphboy/piwork-core:0.0.21-1e8865b2cc75-503b64e244d9
```

打开 `http://127.0.0.1:17891`。已有配置直接进入 Works。首次打开时，在 Desktop 填写或选择模型，再点 **保存并继续**。Core 自动绑定 Runtime 并准备依赖。模型 Test 可选，保存不调用模型。从 Works 首页打开 **··· → 设置**，默认进入**运行环境**。其余设置可从**模型库**、**能力库**和**新 Work 默认配置**进入。

UI 默认 `127.0.0.1:17891`，Core 默认 `127.0.0.1:17871`，供单所有者主机或私有 VM 使用。远程访问须经部署者授权的转发。回环地址不能区分同一共享主机的系统用户。浏览器只连接 UI，文件、事件及 `/services/<workId>/<serviceId>/<port>/` 使用同一入口。Core 后端经回环连接，Host、Origin 和 CSRF 在实际入口校验。内部 Agent 使用 7172 mTLS，用户 Service 不发布宿主端口。

托管 Service 与工作台同源，须视为可信应用；其脚本可使用当前用户的 UI 权限。应用须支持动态 Service URL 前缀；旧根路径应用不会自动改写源码、镜像或包。Service 支持响应 Cookie 的服务端登录、Basic/Bearer、HTTP、SSE 和 WebSocket。响应 Cookie 按浏览器会话及 Service 保存在服务器，HTTP 入口不转发 Secure Cookie。依赖 document.cookie/Cookie Store 读写（如脚本读取 CSRF Cookie）的应用不保证透明兼容；脚本写入浏览器 Cookie 也不保证同 IP 跨 Service 隔离，且不会转发上游。不支持硬编码 .work URL、跨站 SSO 或上游 HTTPS 的透明适配。应用 CSP/X-Frame-Options 保留；禁止嵌入时使用新标签页。

可选 [Compose](docker-compose.yml)（2.24+）和 [单机示例](../../examples/single-host/README.zh-CN.md) 同样直接进入网页；CLI 是高级可选工具。运行与恢复见 [安装手册](#terminal-operations)。

<!-- docker-quickstart:end -->

## Native Linux application

<!-- native-quickstart:start -->

先按[开发入口](https://github.com/pphboy/piwork/blob/main/AGENTS.md#构建与验证)构建当前源码，再从仓库根运行；发行程序也可离开源码目录使用。原生程序仅支持 Linux x86-64。

```sh
./dist/go/piwork-core
```

Core 自带管理 UI、工作台和首次设置。只接受 `--ui-port`（17891）、`--core-port`（17871）、`--data-dir`（用户配置目录下 piwork/server）三项运行配置；`--help`、`--version` 仅查询信息。端口为 1–65535，必须不同且不能使用内部 RPC 7172。相对数据路径相对当前目录解析。

```sh
./dist/go/piwork-core --ui-port 17991 --core-port 17971 --data-dir /var/lib/piwork/custom/core
```

打开 `http://127.0.0.1:17891`。已有配置直接进入 Works。首次打开时，在 Desktop 填写或选择模型，再点 **保存并继续**。Core 自动绑定 Runtime 并准备依赖。模型 Test 可选，保存不调用模型。从 Works 首页打开 **··· → 设置**，默认进入**运行环境**。其余设置可从**模型库**、**能力库**和**新 Work 默认配置**进入。

UI 默认 `127.0.0.1:17891`，Core 默认 `127.0.0.1:17871`，供单所有者主机或私有 VM 使用。远程访问须经部署者授权的转发。回环地址不能区分同一共享主机的系统用户。浏览器只连接 UI，文件、事件及 `/services/<workId>/<serviceId>/<port>/` 使用同一入口。Core 后端经回环连接，Host、Origin 和 CSRF 在实际入口校验。内部 Agent 使用 7172 mTLS，用户 Service 不发布宿主端口。

远程使用请先经获准的 SSH 账户建立转发；只用浏览器时可省略 Core API 的转发。Ctrl+C 正常关闭会停止本安装的受管 Work，保留数据、历史与运行意图。

```sh
ssh -N -L 17891:127.0.0.1:17891 -L 17871:127.0.0.1:17871 USER@SERVER
```

Linux 原生客户端默认启动 Desktop，连接已有 Core；同机 UI 已占用 17891 时显式使用另一 Desktop 端口。客户端无需 Docker，不启动或停止 Core。

```sh
./dist/go/piwork-cli --core http://127.0.0.1:17871 desktop --port 17901 --no-open
```

在本机浏览器打开 `http://desktop.localhost:17901/`。Desktop 默认 Core 偏好独立于业务命令。业务 CLI 依次使用 --core、PIWORK_CORE_URL、可承接的旧地址与本机默认地址。关闭浏览器或 CLI 不停止 Work。

<!-- native-quickstart:end -->

## Core Compose Demo

<!-- core-compose-demo:start -->

Compose Demo 使用独立数据目录 /var/lib/piwork/core。模型从 Desktop 设置。

```sh
PIWORK_CORE_IMAGE=docker.io/pphboy/piwork-core:0.0.21-1e8865b2cc75-503b64e244d9 \
    docker compose -f compose.core.yaml up --detach --wait --wait-timeout 600 core
```

<!-- core-compose-demo:end -->

## Terminal operations

<!-- terminal-operations:start -->

进程健康与运行环境就绪分别报告。首次配置模型后在 Core 设置查看准备与安全诊断；operator 管理凭据独立。

包含启动准备复用的 Core 构建会在旧安装首次完整校验镜像和所需包环境后，把成功结果保存在本安装数据目录；相同 Engine、镜像和校验规则下，后续重启可复用。更换 Engine 或镜像、规则更新、记录丢失或损坏时会重新校验。保留数据卷；这些记录不包含 Work 内容，也不会导出到 `.work`。首次安装、新镜像和首次建记录不适用重启性能目标。默认环境仍在准备时，全局 /readyz 保持未就绪；已完成当前核验的既有 Work 可独立恢复并访问，创建默认 Work 仍须等待默认准备完成。

```sh
curl --fail http://127.0.0.1:17891/healthz
docker logs --tail 100 piwork-core-quickstart
```

Core 还会在其数据目录的 `logs/core/` 下保存私有进程日志。每次启动新建 `core-<bootId>-<segment>.jsonl` 分片；分片达到 16 MiB 轮转，安装最多保留 256 MiB、7 天，文件约每秒同步，并在轮转、导出边界和正常关闭时额外同步。保持 Core 数据卷挂载即可在容器替换后保留这些分片。文件覆盖从取得安装目录锁后开始，包含受管诊断、性能事件、标准应用日志及启动/关闭记录；`--help`/`--version`、非法启动参数、取得锁之前的错误以及应用日志设施之外的原生运行时崩溃仍只出现在控制台/stderr，不构成完整原始 stderr 捕获。

删除或替换 Agent/Service 实例前，Core 会把该精确实例保留的 stdout/stderr 归档到数据目录的 `logs/works/`。归档保留 7 天，每 Work 至多 512 MiB、每安装至多 2 GiB，优先清理最旧且无引用的归档。本版本之前已替换或删除的容器无法回填；已有容器继续按实际日志驱动读取，仅新建 Agent/Service 使用 16m × 4 的 json-file 有界策略。同样需保留数据卷。

从 Desktop 全局菜单或私有入口的 Linux CLI 导出日志。原任务可按 ID 恢复。

UI 默认 `127.0.0.1:17891`，Core 默认 `127.0.0.1:17871`，供单所有者主机或私有 VM 使用。远程访问须经部署者授权的转发。回环地址不能区分同一共享主机的系统用户。浏览器只连接 UI，文件、事件及 `/services/<workId>/<serviceId>/<port>/` 使用同一入口。Core 后端经回环连接，Host、Origin 和 CSRF 在实际入口校验。内部 Agent 使用 7172 mTLS，用户 Service 不发布宿主端口。

托管 Service 与工作台同源，须视为可信应用；其脚本可使用当前用户的 UI 权限。应用须支持动态 Service URL 前缀；旧根路径应用不会自动改写源码、镜像或包。Service 支持响应 Cookie 的服务端登录、Basic/Bearer、HTTP、SSE 和 WebSocket。响应 Cookie 按浏览器会话及 Service 保存在服务器，HTTP 入口不转发 Secure Cookie。依赖 document.cookie/Cookie Store 读写（如脚本读取 CSRF Cookie）的应用不保证透明兼容；脚本写入浏览器 Cookie 也不保证同 IP 跨 Service 隔离，且不会转发上游。不支持硬编码 .work URL、跨站 SSO 或上游 HTTPS 的透明适配。应用 CSP/X-Frame-Options 保留；禁止嵌入时使用新标签页。



在 Linux 终端使用本机或受控转发的 Core 入口。

```sh
export PIWORK_CORE_URL=http://127.0.0.1:17871
piwork-cli work create --name 'My Work' --wait
piwork-cli chat WORK_ID --message 'Hello, Piwork!'
```

未知修改先读回状态，用原 Operation/Run ID 恢复，不重复创建或发消息。文件和包直接使用客户端本地路径，无交换卷。

```sh
piwork-cli operation show OPERATION_ID
piwork-cli run watch WORK_ID RUN_ID --after SEQUENCE
```

Core 正常关闭会停止本安装受管 Work，保留身份、历史、卷和运行意图。关闭网页或 CLI 不停止 Core 或 Work。

```sh
docker stop --time 60 piwork-core-quickstart
test "$(docker inspect --format '{{.State.ExitCode}}' piwork-core-quickstart)" = 0
docker start piwork-core-quickstart
```

```sh
docker compose -f docker-compose.yml stop core
docker compose -f docker-compose.yml up --detach --wait --wait-timeout 600 core
```

升级前正常停止并备份完整 Core 目录及匹配 Work 卷。旧安装须能确认唯一所有者及全部私有资源归属。回退需使用升级前备份与对应旧版。

<!-- terminal-operations:end -->