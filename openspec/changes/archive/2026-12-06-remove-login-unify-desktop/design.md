# Design

## Context

`internal/app/run.go` 启动两个 HTTP listener。`internal/webapp` 在 `/` 托管 Desktop，另挂 `/admin`、登录与引导。`internal/coreapp/http.go` 验证 user bearer，并在管理路由检查角色。浏览器短会话、Core 登录会话与 Work 所有者现在有独立但相互依赖的职责。Work、其配置和日志/快照等以原用户 ID 归属，文件任务另有 `login_sessions` 外键。

## Goals / Non-Goals

在同一浏览器外壳完成业务工作台、模型首次设置和既有的 Core 管理。范围限于单所有者私有部署、现有管理功能以及受支持的 Go 数据升级。独立 Desktop 提供连接、Work 与离线包使用入口。第三方 Service 本身的认证和平台的独立 operator / Agent 边界照各自契约执行。

## Decisions

### 1. 入口关闭默认网络暴露

两个 HTTP listener 绑定 `127.0.0.1`，保留默认端口、启动参数、生命周期和固定回环转发。受支持环境为部署者专用的主机或私有 VM，或者已将非所有者排除在回环入口之外的部署环境。共享主机的其他本机用户也能连接回环 TCP，因此共享且互不信任的环境须在主机或 VM 层落实隔离。远程使用基于部署者已授权的转发，例如 SSH 本地转发，按已验证的回环 authority 生成链接。Core 两个 HTTP 端口的非回环直连不提供该权限。Agent RPC 仍对受管容器提供 7172 mTLS。

```text
Authorized browser -> UI loopback -> Core loopback -> Work
Authorized CLI -------------------> Core loopback
Operator + own credential -------> /control/*
Agent + mTLS ---------------------> RPC 7172
```

`internal/coreapp` 统一建立只来自当前安装的所有者 principal。Core 对非探针业务入口要求合法本地 Host、拒绝浏览器来源和跨源预检，并验证同版 `internal/client` 使用的显式非敏感客户端头。该头用于区分服务器客户端与浏览器请求，私有网络和主机隔离才是授权来源。被代理的浏览器或 Service 传入同名保留头须剥离。Core Gateway 与 WebDAV 的既有特别路由也经过该入口，目标、工作状态和所有权仍分别检查。`/api/v1/admin/*` 归安装所有者，独立 `/control/*` 继续验证 operator，Agent 请求使用自己的实例栅栏。

网页只使用同源 UI。`internal/webapp` 在实际 Host、Origin 和 CSRF 校验之上建立每个浏览器的短期上下文。普通 Cookie 负责分隔草稿暂存、上传进度和 Service 响应 Cookie，不能被转发为 Core 认证。删除账号挑战与密码校验后，用当前上下文失效、切换 Core 或请求取消来终止派生的未提交传输与观察。文件准入以原有 Work/Engine/Core 代次和当前请求上下文做复核，快照、日志、Service 及观察各自保留关闭和回查规则。持久 Operation 的恢复仍按该任务本身的契约执行。

### 2. 先核验归属，再升级存储

在 `internal/corestore` 的安装锁及主库 + WAL 一致快照预检中检查下列情形。

| 输入 | 处理 |
| --- | --- |
| 新库，或受支持且没有账号和任何使用者资源的旧库 | 建立持久内部所有者 |
| 既有 Go 库，唯一启用管理员可确定且私有资源全部归其所有 | 复用原 ID 后原子完成升级 |
| 多所有者、只有已禁用身份、资源与候选不符或不能验证 | 在取得原库业务写入能力、开放 listener 或连接 Docker 前失败，给出可执行方向 |

归属校验覆盖 `works`（含删除留存）、owner 专属 secret metadata、快照包/任务/传输、文件任务、日志导出及 Work 范围派生记录。审计创建者或 operator 的全局 Core 包动作可以保留为历史引用，不能被用来认领另一主体的私有内容。持久所有者 ID 进入已有安装元数据。保留历史 User ID 与引用并退役密码和登录材料。Go 存储版本从 1 升为 2，迁移将文件任务对历史 login_sessions 的授权依赖改为当前请求/代次准入，保留任务及清理记录。旧库中的登录记录失效，重新打开时建立新的普通浏览器上下文。失败、中断和重复启动验证同一迁移结果。

旧日志归档按 `sourceId` 核对同一安装的来源记录及所有者，保留原记录格式。缺来源、来源记录不匹配或归属不同时拒绝迁移。用旧格式存储夹具验证合法归档保留和非法归属拒绝。

### 3. 迁移业务模块到 Desktop

`apps/desktop-webui` 在已授权的托管顶栏提供直接「Core 设置」链接，子路由为 `/#/core/runtime`、`/#/core/models`、`/#/core/skills`、`/#/core/packages`、`/#/core/defaults`。在 Core 设置与 Works 的缺配置状态提供 `/#/core/setup`。同一 Shell 承载设置与 Work，Workbench 通过实际导航链接返回。空安装从模型表单开始，已配置从 Works 开始。需要设置时可穿过工作台自己的 Runtime 就绪门槛。模型保存、绑定与准备分别使用已确认事实，只有本次有效首设意图和全组件当前 Ready 才自动进入 Works。

复用 `apps/console-webui` 的模型表单、Quick setup、能力库、Default Work 和包任务状态，按各功能模块迁入，沿用局部等待、非敏感草稿、读回与双语。复用 `internal/consoleapp` 的精确路由、上传和响应边界服务 Desktop 的 Core 设置，删除独立入口装配。旧 `/admin/runtime`、`/admin/default-work`、`/admin/models/...`、`/admin/skills/...`、`/admin/packages/...`、`/admin/operations/<id>` 及已支持的管理别名集中映射。旧 `/setup` 和 `/admin/setup` 进入模型设置，旧 About 路由进入 Desktop About。账号路由和任务 ID 查找页退役。保留最近已完成的能力库 Skill 内容及 Packages 排序行为和单个 Work Settings 的独立 Apply 语义。相关 OpenSpec delta 整合先以两项已完成但未归档变更的有效条款为基线。

导出日志保留在 Works 的现有全局菜单，Core 设置的菜单提供 About 和语言。首设资源从现有 Desktop 入口加载，`/login` 保持 404。沿用浏览器回归验证这些入口。

### 4. CLI 连接与交付

`internal/cli` 和 `internal/client` 从登录凭据中拆出连接选择。业务顺序为 `--core`、`PIWORK_CORE_URL`、可安全承接的原已保存地址、回环默认；独立 Desktop 额外在环境变量与旧保存地址之间使用自己保存的默认偏好。只承接合法非敏感地址，旧秘密不用于请求。Core 升级后使用同版 CLI。已知操作按 Core 目标及安装所有者隔离，原 ID 保持可查；换转发地址时保留原记录归属，用已知 ID 从新受控入口查同一任务。切换后旧草稿/流不得流入新 Core。独立 Desktop 在无 Core 时仍可 Inspect 本地 `.work` 并修改连接。

生成入口使用 `make generate` 和现有浏览器 build/嵌入脚本。与失效账号 API 和 Console 构建依赖一起审查剩余 caller。Docker、示例、双语材料、官网生成内容和运行检查更新到实际访问模式，平台宿主入口仍为两件 Go 原生制品。

Core 帮助以生产入口的回环监听和模型首设行为为准，使用现有帮助测试核对。4.1 的本地验收聚焦本次修正的升级及入口，交付、真实模型回执、文件、包、快照和远程边界引用既有适用的 Linux 证据。全量 CI 检查仍按仓库规则独立执行。

## Risks / Trade-offs

- 原直接服务器 IP、旧 CLI 的登录命令和预先提供 ADMIN env 的自动化需要改用新入口。受保护远程转发使用实测通过的 authority。本变更验收 Linux Core、Linux 浏览器和原生 CLI 的受控访问。Windows 客户端和 MicroVM 宿主转发归各自交付验收。
- `login_sessions` 同时参与文件任务准入。若只移除登录路由，确认为可用的浏览器也无法写文件。迁移、接收前复核、提交栅栏和旧清理记录一同验收。托管 Service 与 UI 同源，需要按既有受信应用模型看待其对所有者 UI 能力的访问。
- 仍在运行的已完成变更有规格覆盖关系。同步时确保本变更取代其中旧入口措辞，并保留最新内容编辑、库顺序和 Work 作用域要求。

## Migration Plan

1. 同版迁移 Desktop 功能与所依赖的 Go 适配器。验证待配置、已配置、依赖失败三种页面入口和原任务续查。
2. 在隔离数据上先验证安全拒绝与有归属迁移，再将两端的网络入口、owner 校验、Core 观察及文件授权一并切换。升级前正常关闭旧 Core，按既有部署方式备份整套数据目录与受管卷。
3. 实际部署按同版 Core/CLI 替换。回退使用配套的旧程序和升级前完整备份。跨所有者迁移使用原账号在旧版本分别处置和显式 `.work` 流程。

## Repository References

- 启动与浏览器边界。[Core 入口](../../../internal/app/run.go) [Web 路由](../../../internal/webapp/server.go) [Core HTTP](../../../internal/coreapp/http.go)
- 权限与存储。[归属校验](../../../internal/workaccess/policy.go) [SQLite schema](../../../internal/corestore/schema.sql) [文件执行](../../../internal/coreapp/file_execution.go) [Service 网关](../../../internal/coreapp/service_gateway.go)
- 界面与最近生效的行为。[Desktop 装配](../../../apps/desktop-webui/src/app.ts) [能力库变更](../redesign-admin-capability-library/proposal.md) [Work 设置变更](../redesign-work-settings/proposal.md)
