# Spec Delta

## MODIFIED Requirements

### Requirement: Expose distinct health and readiness probes

统一应用 SHALL 在能够响应引导/健康时提供无认证 `GET /healthz`，并在存储初始化及启动恢复完成后通过无认证 `GET /readyz` 报告基础 Work 就绪；关闭时 readiness MUST 失效，runtime/Docker 阻断 Work 操作时 MUST 给出安全原因。未提供 profile 时 SHALL 保持既有 JSON 和基础 readiness 语义，包括 file/snapshot helper 缺失的原有功能降级。

`GET /readyz?profile=docker-delivery` SHALL 复用此入口，仅在基础 ready 且 CORE-DOCKER-STATUS-001 的全部交付组件 ready 时返回 200；其他情况返回 503。此 profile SHALL 保留原 status/reason/state/ready/checks 字段，并附加 preparation；ready/status 是完整交付的布尔值/名称，state/checks 仍反映基础状态，基础 ready 但准备未完成时 reason 为 `DEPENDENCIES_PREPARING` 或 `DEPENDENCY_FAILED`。未知/重复 profile SHALL 返回 400 `INVALID_REQUEST` 和安全 field=`profile`，不原样回显输入。探针不执行模型真实调用，也不保证某用户网络、凭证或具体 Work 已 ready。

#### Scenario: Report a ready installation
- **WHEN** Core 已初始化，Docker 可达且启动恢复已完成
- **THEN** 默认 health/readiness 成功，默认 readiness 报告 Work runtime 可用

#### Scenario: Report a runtime dependency failure
- **WHEN** Core 存活但 Docker 不可达
- **THEN** health 成功，默认 readiness 失败并返回安全依赖状态，不返回内部堆栈或凭据

#### Scenario: Docker 交付全组件准备完成
- **WHEN** 基础 ready 且所有交付组件准备成功
- **THEN** docker-delivery profile 返回 200 和 ready=true，Compose 可以据此完成等待

#### Scenario: helper 降级保持旧探针兼容
- **WHEN** 基础 ready 而 snapshot helper 失败或未配置
- **THEN** 默认探针保持基础可用语义，交付 profile 返回 503 并指出安全组件状态

#### Scenario: 停机与非法 profile
- **WHEN** Core 正在关闭，或请求携带未知/重复 profile
- **THEN** 分别返回非 ready 的 503 或安全的 400，不暴露秘密、不等待镜像准备

#### Scenario: 未初始化安装的容器健康
- **WHEN** 网页可访问但模型或 Runtime 尚未配置
- **THEN** 应用 liveness 成功，Work readiness 按实际缺项失败，默认镜像不把等待用户配置作为应用存活失败

### Requirement: Recover Core and Work state across restart

Core 重启时 SHALL 恢复安装所有者、Work 和每个 Work 的 desired/active 配置版本。恢复 MUST 使用 Work 保存的配置，不得用新的全局默认配置替换已有 Work。正常关闭已经停止的 Work 运行容器 SHALL 按持久运行意图恢复；原本期望 stopped 的 Work SHALL 保持停止。安装所有者、Work、Operation、Session、Run 标识和持久历史 SHALL 保留，恢复不得重新提交历史 Run 或创建重复 Work。

Go 安装 SHALL 使用自身支持的持久格式恢复，不接管旧 TS 安装。异常退出后的恢复 SHALL 先核验残留资源及当前代次；Agent、Service 或文件 helper 尚未完成核验时，内容路由与写入准入保持关闭，不创建第二个有效主 daemon。

已有 Work 的恢复 SHALL 在本安装基础设施和资源归属核验后按各自依赖调度，保持有界并发及同一 Work 控制目标排序。单个 Work 的包/文件/快照/临时资源待清理或恢复退避不得阻止无关 Work 推进；本安装存储或身份整体不可核验时仍安全拒绝。定时恢复 SHALL 不依赖默认环境先进入 ready，也不得因默认配置更新或 Core 重启重置原持久恢复预算。

#### Scenario: Continue after restart with changed defaults
- **WHEN** Work A 使用 model-a，Core 正常关闭后全局默认改为 model-b，再次启动并恢复 Work A
- **THEN** Work A 使用原保存的 model-a，原 Session 和历史可继续查询，不创建重复 Work

#### Scenario: Continue after Core restart
- **WHEN** Core 正常退出前确认停止全部受管 Work，随后使用原数据目录和匹配 Work 卷重新启动
- **THEN** 原安装所有者和对象标识保持，期望 running 的 Work 及启用的 Service 恢复，期望 stopped 的 Work 不启动，不要求任何 Work 在 Core 退出期间持续运行

#### Scenario: Recover an incomplete create operation
- **WHEN** Core 在 Docker 已创建 Agent 容器、但 create Operation 尚未终结时异常退出，随后重启
- **THEN** 恢复核对并接管或安全收尾已创建资源，继续或明确失败原 Operation，不创建重复 Work 实例

#### Scenario: Recover before reopening access
- **WHEN** 新进程正在核对 Agent 代次、Service 容器或残留文件 helper
- **THEN** 未完成核验的路由与写入入口保持关闭，安全查询可显示恢复中或具体故障

#### Scenario: 受阻 Work 不阻塞无关 Work
- **WHEN** Work A 等待自身文件或快照收尾，而 Work B 的捕获镜像和恢复依赖有效
- **THEN** A 保持未确认及原栅栏，B 可以完成自身核验并开放；未知资源不被删除，两者都不会产生第二个有效主 Agent

#### Scenario: 恢复遇到较新控制目标
- **WHEN** Work 正在恢复时 Stop、Delete 或 Apply 被接受
- **THEN** 旧恢复不能迟到发布 ready 或覆盖新目标，资源继续按原控制版本、清理与恢复预算规则处理

### Requirement: 使用显式容器环境完成首次初始化

**Identifier:** CORE-DOCKER-INIT-001

统一服务端 SHALL 从私有安装建立持久所有者，仅通过已授权的在线入口配置业务模型与 Runtime。旧 ADMIN 环境变量与账号引导同时退役。

服务端 SHALL 忽略 PIWORK_ADMIN_ACCOUNT、PIWORK_ADMIN_PASSWORD，并继续移除 PIWORK_MODEL_PROVIDER、PIWORK_MODEL、PIWORK_MODEL_ID、PIWORK_API_KEY、PIWORK_MODEL_API_KEY、PIWORK_MODEL_BASE_URL 及镜像 env 的业务初始化入口，不读取、解析、校验或采用其值。检测废弃配置只可提示变量名称，不得形成旧初始化兼容分支或泄漏值；已有持久模型/runtime/Key SHALL 保留。标准 Engine/系统环境、独立 CLI 与用户 Service 环境不因此全局删除。

发行默认镜像引用 SHALL 为非敏感、同版可核查配置，随统一程序提供；其中 Agent 引用作为发行默认值由服务端自动使用，统一启动不得提供 `--agent-image` 等手填或高级覆盖入口。端口/数据目录等部署参数通过默认值和显式参数提供，默认使用不需要环境文件。启动不得自动创建 Work，默认上下文仍保持原一次性 seed 规则。网页保存模型的协议/Base URL/secret 校验继续按现有模型契约执行。

#### Scenario: 非敏感默认值不构成用户初始化
- **WHEN** 空安装以默认命令启动
- **THEN** 网页初始化可用，不因模型或镜像 env 缺失退出，不生成默认账号、密码或 Work

#### Scenario: 重建容器时 env 与持久值不同
- **WHEN** 空安装或已配置安装带旧 ADMIN、模型或镜像业务 env 启动
- **THEN** 进程按持久 Core 状态继续。旧 env 不创建账号、覆盖模型或替代发行默认，日志和响应不回显值

#### Scenario: 试图使用宿主 HTTP 模型地址
- **WHEN** 管理员在网页模型表单提供 http://host.docker.internal:8000 为 Base URL
- **THEN** 继续按既有模型 URL 契约安全拒绝，不因托管入口放宽；旧模型 env 不参与配置

#### Scenario: 显式部署覆盖发行默认值
- **WHEN** 管理员通过既有高级配置提供合法或非法 helper 镜像引用
- **THEN** 合法显式配置只覆盖对应 helper 默认，非法值拒绝且不回退；Agent 仍绑定服务端发行默认，不恢复镜像 env 初始化

#### Scenario: Agent 发行默认值不可手填覆盖
- **WHEN** 安装者启动统一程序或通过引导/管理页保存 runtime
- **THEN** Agent 引用来自服务端同版内嵌元数据，不接受启动参数或网页的自定义 Agent 引用；原高级 helper 显式配置仍按其契约校验，不恢复镜像 env 初始化

#### Scenario: 可选模型地址的省略与空值
- **WHEN** 网页或管理 API 保存模型时省略可选地址或显式提交空值
- **THEN** 按既有模型输入契约区分省略与非法空值，不从旧 env 自动补值

#### Scenario: 空数据首次启动
- **WHEN** 空安装启动且未配置任何业务 env
- **THEN** 私有入口显示自动初始化后的模型配置，健康可用

#### Scenario: 已有安装收到非法输入
- **WHEN** 已有安装收到残留的部分或非法 ADMIN 值
- **THEN** 退役变量无业务校验副作用，持久配置保留，输出不回显变量值

### Requirement: Go Core 的安装、数据与运维边界

**Identifier:** CST-OPS-001

piwork-core SHALL 使用三参数启动和网页业务初始化，遵守 NATIVE-001、CORE-DOCKER-INIT-001 和 web-onboarding；Linux 原生 CLI 独立连接，管理 UI 随 Core 内嵌，不交付独立 Console 或 operator 命令。

Core SHALL 使用本机 Docker Engine Unix API。安装保持 piwork-go-core/schema 2（由受支持的 Go schema 1 可升级）、目录 0700、私有文件 0600、固定 owner、拒绝链接及单实例锁；未知格式、无 marker 的非空目录和身份不一致必须在业务与 Docker 资源创建前拒绝，由 work-access 的显式归属条件限制既有 Go 库的自动升级，未知格式继续拒绝。完整备份须在 Core 停止后保存整个数据目录和受管 Docker 卷，不能仅复制 SQLite 主文件。

Engine 继续按非空 DOCKER_CONTEXT、DOCKER_HOST、Docker config currentContext、默认本机 Unix socket 的顺序选择，只接受本机 Unix endpoint；显式失败不切换 Engine。镜像已存在无需 registry 凭据，拉取使用静态凭据或匿名访问，不调用宿主 Docker CLI/credential helper。镜像身份、协议和能力均须验证，不能回退旧 helper。

health 与 ready SHALL 分离。安装仅以持久配置与实际可用性报告状态。operator 凭证继续按原机制独立生成、存储和校验，与私有安装的使用入口隔离。

全局 Runtime 保存使用目标 Core 的固定发行引用，已有 Runtime/Work 捕获值保持；Work/default-Work 业务配置不因启动参数删除裁减。旧命令、env-file 解析及离线命令回退 SHALL 删除。

Core 正常退出 SHALL 停止本安装受管 Work 容器并保留 desired、数据和历史；重启协调原 journal/epoch/标签，未知创建和清理失败保留占用，不全局 prune。Service memoryBytes 的旧正数只作为历史兼容，应用 Service 不设有效内存限制/预留，投影明确 unlimited；CPU/数量和 Agent/helper 政策仍有效。旧受限 Service 由受管恢复替换并保留身份、固定镜像和 workspace。

#### Scenario: 按现行契约操作与核对
- **WHEN** 用户或维护者使用上述现行入口，并满足对应身份、平台与运行条件
- **THEN** 操作、边界、拒绝及恢复遵循上述契约，不依赖已移除的开发手册；历史版本描述不覆盖当前有效 Spec

### Requirement: 初始化并核验 Go Core 持久存储

**Identifier:** CST-NATIVE-001

Go Core SHALL 为全新安装建立明确标识为 `piwork-go-core`、schemaVersion=2 的存储，并原子初始化所需业务表、安装身份和约束。该版本标识与 TS Core schema 8/9/10 及独立的 Agent history 版本分离。已支持的 Go 存储 SHALL 保留安装所有者、历史身份引用、Work、Operation、网络身份、文件任务及快照/包状态并按现有规则恢复。

不支持的格式、未知版本、损坏 marker 或无法识别的非空目录 SHALL 在执行数据库迁移、创建 Docker 资源和开放业务路由前明确失败，不静默重建、清空、降级或猜测转换。首次初始化中断只允许从可证明属于本次 Go 初始化的未完成记录恢复，不能据此接受任意非空目录。存储锁 SHALL 保证单一 Core 所有者，未持锁进程不得修改存储。

存储身份、版本、完整 schema 和完整性核验 SHALL 使用 SQLite 主库及其有效 WAL 共同构成的一致快照，包含其中已经提交的事务。合法 WAL 尚未完全回填主库 SHALL 不构成不支持格式或数据库损坏；Core MUST 能直接启动，无须用户手工 checkpoint、删除 WAL 或复制重建安装。重启仅恢复已提交状态，未提交事务不得变成业务数据。SHM SHALL 作为可重建的索引状态处理，不作为识别已提交数据的唯一依据；缺少或过期的 SHM 不得阻止合法主库与 WAL 的恢复。

Core SHALL 在取得安装锁并核验路径安全后进行存储预检，通过完整快照核验后才取得原库业务写入能力。拒绝预检 SHALL 保持原目录文件集合及 marker、主库、WAL、SHM 的字节不变；不得为使检查通过而 checkpoint、修复、迁移或丢弃原始数据。必要的临时校验数据 SHALL 私有、仅属于本次检查并在成功、失败或取消后清理，不进入日志、发行包或其他安装。路径、所有权、权限、链接和单实例拒绝约束保持。

首次初始化 SHALL 在确认完整数据库已安全发布后才将 marker 标为 ready。发布依赖 WAL 回填时，回填未完成或结果未知 SHALL 中止本次发布，保留可证明属于该初始化的恢复记录，不把尚未完整发布的数据库当作 ready 存储。

Work 与 service 的稳定网络身份 SHALL 在对应创建/导入事务发布时分配并持久化；网关 SHALL 按目标 Work 开放：该 Work 及目标 Service 完成本次 Core/Engine 代次的恢复、资源栅栏与实际容器核验前不得路由。已完成核验的目标不因无关默认准备或其他 Work 等待而被全局 Ready 门槛阻断；全局关闭、Engine 不可用、身份撤销及目标状态变化仍须阻止新准入并撤销原有内容连接。业务重启恢复与 `.work` V1 导入仍为必要能力，不因取消历史安装升级而省略。

#### Scenario: 空目录首次启动
- **WHEN** Core 指向新的空数据目录
- **THEN** 初始化合法 Go 存储并启动健康接口，Runtime 缺配置时可配置模型，Core 已初始化内部所有者并保留空 Work 列表

#### Scenario: 同格式重新启动
- **WHEN** Go Core 重启并读取支持的完整 Go 存储
- **THEN** 使用原安装身份和网络身份恢复，不重新分配 Work 域名、不清空 Operation 或配额

#### Scenario: 拒绝旧开发目录或未知版本
- **WHEN** 目录含旧 TS 数据、未知 Go schemaVersion 或无合法 marker 的非空库
- **THEN** 启动非零退出并说明应使用独立支持的数据目录，原数据及 Docker 资源不被修改

#### Scenario: 初始化中断或第二个所有者
- **WHEN** 初始化事务中断后重试，或另一进程已持有目录锁
- **THEN** 前者仅恢复可证明属于 Go 的未完成初始化，后者拒绝；两种情况均不产生部分可用的业务库或并行写入者

#### Scenario: 部分 Work 已核验但全局未就绪
- **WHEN** Work A 及其 Service 已通过本轮核验，而默认准备或 Work B 仍未完成
- **THEN** 获准用户可经原同源 Service 路径访问 A，B 不因 A 成功而放行，全局探针保持其真实聚合状态

#### Scenario: 旧状态不能授权与持续连接撤销
- **WHEN** 存储保留上次 Ready 但当前核验尚未完成，或已开放目标随后 Stop、Apply、撤销身份或遇到 Engine 故障
- **THEN** 前者不允许 HTTP/SSE/WebSocket 路由，后者按原栅栏撤销相关准入与连接，不能依赖镜像记录或旧 Ready 继续访问

#### Scenario: 有效 WAL 尚未完全回填主库
- **WHEN** 受支持的 Go 存储具有有效已提交 WAL，主库单独检查失败而包含 WAL 的完整快照通过核验
- **THEN** Core 直接打开并恢复最新已提交数据，保留安装身份和业务记录，不误报存储格式不支持，也不要求手工修复

#### Scenario: 缺少或过期 SHM
- **WHEN** 合法主库和有效 WAL 保留，但 SHM 缺失或不再反映该 WAL
- **THEN** Core 根据完整快照核验并恢复，允许重建索引状态，不丢弃 WAL 内的已提交事务

#### Scenario: 已提交与未提交事务并存后进程中断
- **WHEN** 独立 Core 进程提交数据后又在后续未提交事务期间被强制终止
- **THEN** 下一进程保留并恢复已提交数据，未提交数据不可见，不重新创建安装。已接受所有者升级的重启复用原迁移结果

#### Scenario: WAL 中的身份或 schema 不受支持
- **WHEN** marker 和主库单独看似受支持，但包含 WAL 的完整快照具有身份不匹配、未知版本或不受支持的 schema
- **THEN** Core 在取得原库业务写入能力前拒绝，不开放业务或创建 Docker 资源，原目录和全部数据库伴随文件保持不变

#### Scenario: 完整快照损坏或预检无法完成
- **WHEN** 完整快照未通过完整性检查，或读取、临时校验、取消导致预检无法确认
- **THEN** Core 安全失败并清理本次临时资源，不改写原目录，不退回忽略 WAL 的检查，不把未知结果当作成功

#### Scenario: 首次初始化的 WAL 回填未确认
- **WHEN** 首次初始化在发布数据库前无法确认必要的 WAL 回填完成
- **THEN** 本次启动失败且不发布 ready marker；后续仅按原初始化归属规则重试，不接受任意非空数据目录

### Requirement: 通过独立 Core HTTP 完成网页初始化与授权

**Identifier:** CST-HTTP-BOUNDARY-001

ControlPlane SHALL 通过固定回环 HTTP 调用 Core 读取、配置与交互。Core 独立执行安装准入、Work 所有权、operator 权限和持久提交校验。UI 保持精确的浏览器适配 API。健康和准备状态来自真实探针或对应已授权状态 API。`/control/status` 与 readiness 不再返回旧 `hasUsers` 或首管理员相关检查；缺模型或 Runtime 使用既有实际准备状态。旧 bootstrap、登录、注销和浏览器 Cookie 不能成为 Core 请求的凭据。

#### Scenario: 独立网络故障与权限拒绝
- **WHEN** ControlPlane 到 Core 的 HTTP 中断，或请求缺少受支持的私有入口条件
- **THEN** 分别报告连接故障或拒绝访问。网页状态、旧会话和客户端指定的上游不能替代 Core 判定，未知写入沿用只读核对

#### Scenario: 浏览器创建与 operator 并发
- **WHEN** 浏览器与 operator 均试图通过旧首管理员入口创建账号
- **THEN** 相关路由退役，持久内部所有者由启动事务唯一确定

#### Scenario: 初始化委托不可扩权
- **WHEN** 旧 Setup 证明、Cookie 或 bearer 被提交给私有管理入口
- **THEN** 不因旧凭据取得任何所有者或 operator 权限

#### Scenario: 禁用管理员不重开首次创建
- **WHEN** 遗留安装因管理员禁用而没有合格升级主体
- **THEN** 按归属规则拒绝启动，原安装不会重新出现账号创建入口

### Requirement: 以三项配置启动持久 Core 应用

`piwork-core` SHALL 无子命令启动一个持久 Core 与独立 ControlPlane HTTP 服务，只接受 --ui-port、--core-port、--data-dir 三项运行配置；--help/-h 和 --version 是无数据/网络副作用的信息查询。UI/Core 默认端口为 17891/17871，默认目录为 Linux 用户配置目录下 piwork/server，显式相对路径按启动工作目录解析。端口必须为 1..65535 十进制整数，不能相同或等于内部 RPC 7172。重复、未知、空值、非法参数及额外位置参数 SHALL 在副作用前以 usage exit 2 拒绝，不回显秘密。

UI 和 Core SHALL 分别使用 `127.0.0.1` 上选定的端口提供 HTTP。浏览器访问 UI，托管 Desktop 后端通过固定的回环 Core 地址访问 Core。CLI 与 operator 入口可从私有主机或经部署者已授权的受保护转发访问 Core。Agent RPC 仍使用可从受管容器到达的 7172 mTLS。三项参数覆盖原端口和目录设置。

系统 SHALL 在私有主机或 VM 支持 `127.0.0.1`、`localhost` 及同一回环端口的已授权转发。UI SHALL 校验有效 Host、同源 Origin 与变更 CSRF，会话绑定其 origin。Service、下载和事件链接沿用实际已验证入口。客户端 Forwarded 不能决定访问权限、浏览器 origin 或 Core 上游。输出实际地址，启动不依赖可用的浏览器打开器。

空安装和 runtime/Docker 不可用 SHALL 仍提供健康和初始化页面，不创建默认 Work、不伪造 ready。已配置安装完成验证及恢复后报告真实 readiness。UI/Core/RPC listener、存储锁及后台恢复 SHALL 有统一生命周期；冲突、部分启动失败或必需监听异常结束触发有界清理，非零退出且无半启动服务，不换端口或接管其他实例。正常退出遵守本安装 Work 停止及持久意图保留规则。

#### Scenario: 默认与自定义启动
- **WHEN** Linux 用户直接启动 piwork-core，或提供三项合法配置
- **THEN** 同一进程在对应端口提供 UI/Core HTTP，空安装可进入网页引导，默认无需业务 env 或 CLI 初始化

#### Scenario: 无效和旧参数
- **WHEN** 传入 serve、login、admin、--listen、--core-listen、TLS、public-origin、helper/RPC 参数、重复参数或非法端口
- **THEN** exit 2 且不创建目录、监听、凭证或 Docker 资源，不静默忽略或转发

#### Scenario: 多网卡与外部 CLI
- **WHEN** Core 在多网卡主机启动，远程客户端分别直接使用服务器接口地址及已授权的回环转发
- **THEN** 两个 HTTP 端口均未向服务器非回环网卡提供业务。受控转发成功进入同一 Desktop 或 Core API，无需 Piwork 账号。Agent 仍可经专用 mTLS 回连

#### Scenario: 伪造来源
- **WHEN** 请求包含未知 Host、错误端口、跨站 Origin 或伪造 Forwarded 上游
- **THEN** 来源校验拒绝，不能建立授权会话或修改状态，后端 Core 目标不变

#### Scenario: 端口或目录冲突
- **WHEN** 任一 HTTP/RPC 端口被占用，或另一实例持有相同数据目录
- **THEN** 本次进程非零退出并释放已取得资源，原占用者和安装不变，无可写半实例

#### Scenario: 帮助与版本
- **WHEN** 在不存在的数据目录和无 Docker 环境请求帮助或版本
- **THEN** 返回正确帮助或 piwork-core 真实构建身份，不创建状态、不打开浏览器、不联网

#### Scenario: 恢复与正常关闭
- **WHEN** 配置完整安装启动，随后正常终止
- **THEN** 按原日志和所有权恢复 Work，退出停止本安装受管容器并保留持久意图、配置、历史与数据

## REMOVED Requirements

### Requirement: Authenticate HTTP clients with durable sessions

**Reason**: 部署边界替代平台账号认证。

**Migration**: 同版客户端通过私有 Core 入口连接。

### Requirement: 通过网页和受保护 API 初始化首管理员

**Reason**: 持久安装所有者随安全存储初始化。

**Migration**: 首次打开 Desktop 配置模型。
