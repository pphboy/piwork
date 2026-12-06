# Work Access Specification

## Purpose

建立用户、管理员和 Work 运行身份之间的授权边界，确保工作配置、会话内容、容器服务和持久数据只能由获准主体访问，并让跨 Work、过期运行实例和伪造身份的请求得到一致、可验证的拒绝。

## Requirements

### Requirement: Owner-scoped Work access

系统 SHALL 将每个 Work 绑定到稳定的安装所有者。Core 根据部署准入和持久归属列出、查询、配置、启停、删除与连接 Work。未获准、未知或其他归属的 Work、Session、Run、Service、Operation 与卷均不可见；已删除 Work 的留存数据仍按其所有者授权。

#### Scenario: List owned resources
- **WHEN** 客户端查询 Work、已知任务和留存资源，或伪造 owner/Work 参数
- **THEN** 响应只包含当前安装所有者可见对象，伪造值和 operator 身份不能扩大 Work 权限

#### Scenario: Access another user's Work
- **WHEN** 经私有入口的客户端使用不同所有者或不同安装的 ID 请求内容
- **THEN** Core 依据持久所有权拒绝并保持原状态

### Requirement: Work runtime identity is limited and fenced

**Identifier:** WACC-SERVICE-001

daemon 的运行身份 SHALL 绑定 Work 和有效实例代次，只允许报告本实例状态及操作本 Work 服务。系统 MUST NOT 接受通过请求参数覆盖身份归属，MUST NOT 接受旧代次 mutation 或将运行身份用于用户管理。

Core service gRPC SHALL authenticate a cryptographic agent-client identity bound to installation, Work, generation, and instance, and validate that instance is currently authorized on each call. Agent identity MUST NOT be converted into an unrestricted owner/admin credential. Request fields cannot select another Work or a raw Docker target. Service lookups SHALL verify both Work ownership and application-service resource kind; the caller cannot stop, restart, update, or delete agentd itself. Failed, superseded, initialization-only and draining instances MUST NOT submit service mutations. Replacement credentials SHALL invalidate the old instance, even when certificates have not expired.

#### Scenario: Cross-Work service creation

- **WHEN** Work A 的 daemon 使用其身份请求向 Work B 添加服务
- **THEN** 请求被拒绝且 Work B 不产生定义、配额预留或容器

#### Scenario: Replaced daemon sends a late request

- **WHEN** 一个已被替换的 daemon 使用旧代次身份提交服务修改
- **THEN** 系统拒绝该修改，当前服务配置保持不变

#### Scenario: Refuse daemon self-management
- **WHEN** a valid agent passes its own container ID or agentd identity to a service operation
- **THEN** Core returns NOT_FOUND or INVALID_ARGUMENT without invoking Docker

#### Scenario: Reject unauthenticated sibling
- **WHEN** an application container reaches the control listener without an agent-client credential
- **THEN** the transport rejects it before any service data or mutation is returned

#### Scenario: Reject forged ownership metadata
- **WHEN** a valid certificate for Work A is accompanied by metadata claiming Work B or a newer generation
- **THEN** Core rejects the mismatch and changes neither Work

#### Scenario: Initialization cannot deploy
- **WHEN** a candidate daemon is validating a pending Work context
- **THEN** local MCP discovery can complete but Core rejects its lifecycle mutations until activation

### Requirement: Enforce resource and transport isolation

系统 SHALL 在运行时隔离不同 Work 的私有网络和卷；默认拒绝特权容器、宿主网络、Docker socket、任意宿主路径挂载和跨 Work 挂载。daemon 控制与对话入口 SHALL 仅接受受信控制面身份，不允许绕过 Gateway 或使用伪造用户元数据。

#### Scenario: Forbidden mount or runtime privilege

- **WHEN** agent 声明包含其他 Work 卷、宿主 socket 或特权模式的服务
- **THEN** 系统在创建资源前拒绝，并返回可识别的策略错误

#### Scenario: Direct unauthorized daemon access

- **WHEN** 未授权客户端或另一 Work 身份直接调用 daemon，或伪造转发用户标识
- **THEN** daemon 拒绝请求，不执行 Run 或返回会话数据

#### Scenario: Network boundary

- **WHEN** Work A 中的容器尝试访问 Work B 私有服务地址
- **THEN** 请求无法到达 Work B 服务，已授权的模型和 MCP 出站访问仍按策略工作

### Requirement: Authorize service content independently of control metadata

**Identifier:** WACC-SERVICE-002

The Work owner and current authorized Work agent SHALL be able to read bounded application logs for that Work service. The operator credential and unrelated Agent identities MUST NOT gain application-log content access through global control permissions. Cross-Work service and Operation IDs SHALL be indistinguishable from absent IDs. Daemon credentials, model secrets, database files and Session history SHALL NOT be mounted into application services.

#### Scenario: Read own application logs
- **WHEN** the valid Work agent requests logs from its own application service
- **THEN** Core returns the bounded content result without extending its authority to another resource

#### Scenario: Admin can repair without content access
- **WHEN** 持 operator 凭证的调用者请求 Service 日志正文
- **THEN** 正文不返回，操作仅按对应 operator 管理契约授权

### Requirement: Authorize full packages as owner content rather than control metadata

**Identifier:** WACC-SNAPSHOT-001

export、snapshot 内容/详情、upload package、import 及其敏感 provenance SHALL 仅允许相应已认证用户访问自己的内容；非所有者管理员的控制权限不包含导出/下载权限，返回 403；普通非所有者返回 404。operator 或 agent runtime 凭证不能调用这些用户入口。import 的 owner SHALL 由认证主体确定，不能来自包或请求的任意 ownerId。snapshot job 的 Operation 查询 SHALL 校验任务 owner，不能沿用普通管理员可读控制 metadata 的权限扩大内容访问。

包不会成为源 Core 的 credential；接收端导入时 SHALL 新建平台 Work/service/卷身份并按 PWORK-004 自动验证目标模型权限与凭证可用性，显式启动时 SHALL 新建运行网络、代次和 TLS 身份。内置 `work-services` MCP 的目标 Core 地址及服务控制证书 SHALL 由目标安装注入，认证身份只允许操作新 Work，不能因包内文本、源 Work ID 或源控制记录获得源平台权限。导入不能复制源证书或在尚未启动的 Work 中预置可用的运行凭证。普通状态、错误、日志和 CLI stdout 仍脱敏，完整包文件是用户明确请求的内容传输例外，不经过会破坏用户字节的内容脱敏。离线持有者能读取包内容，产品 SHALL 提醒分享者自行确认接收方可信，不宣称包已自动清除秘密。

#### Scenario: Administrator cannot export private content
- **WHEN** 一个管理员能够停止另一用户的 Work 后尝试 export/download
- **THEN** 请求返回 403，不返回包或历史正文

#### Scenario: Forge ownership in the manifest
- **WHEN** 包声称源 ownerId 是管理员或 import 请求试图指定其他 owner
- **THEN** 非法 owner 字段被拒绝，导入不能赋予调用者额外平台权限

#### Scenario: Access a failed unpublished import
- **WHEN** import 失败且 Work 没有发布
- **THEN** 只有发起者可按 Operation ID 读取安全失败诊断，其他用户不能利用缺失 Work 绕过鉴权

#### Scenario: Imported agent controls only its new Work
- **WHEN** 导入 Work 的 pi-agentd 经内置 MCP 调用目标 Core 的 service 工具，并尝试指定源 Work 或其他 Work 的 service ID
- **THEN** 目标 Core 只按新生成的 Work/运行代次/实例身份授权，拒绝跨 Work 操作，不接受包内源身份作为凭证

### Requirement: 将应用内容访问限定为当前 Work 所有者

**Identifier:** WACC-SERVICE-ACCESS-001

Core SHALL 在域名解析、HTTP 请求及 WebSocket Upgrade 时用当前用户会话检查 Work 所有者与当前服务身份。普通非所有者及非所有者管理员 SHALL 不得经该网关读取或写入应用内容；其控制元数据权限不视为应用内容权限。未知域名、跨 Work 请求与非所有者请求 SHALL 返回不可区分的不可见错误。CLI 本地代理不得使用 operator 或 agent 身份回退。已有连接在会话失效、Work 停止或 service 停止/删除后 SHALL 在 2 秒内关闭。

#### Scenario: 管理员不获得应用正文
- **WHEN** 非所有者管理员可以检查、停止某 service，却访问其 HTTP URL
- **THEN** Core 拒绝并不返回应用正文或容器地址

#### Scenario: 伪造其他 Work 域名
- **WHEN** 用户 A 的代理请求用户 B 的 service 域名
- **THEN** 返回与不存在域名相同的不可见结果，不访问 B 的容器

#### Scenario: 登出撤销活动连接
- **WHEN** 用户登出后，其代理仍保持一个 WebSocket 连接
- **THEN** Core 在 2 秒内关闭连接，代理不凭缓存的授权继续发送帧

### Requirement: 隔离平台认证与应用认证

**Identifier:** WACC-SERVICE-ACCESS-002

CLI 与 Core 使用的用户 token SHALL 仅用于 Core 鉴权，不得转发给 service。应用原有 `Authorization`、Cookie 及响应 Cookie SHALL 作为应用流量保持；客户端或应用伪造的网关保留头 SHALL 被剔除。Core 只能连接经当前 service ID 与 Docker labels 核验且位于所属 Work 私网的已声明 TCP 端口，不接受请求带来的原始 IP/URL/网络目标。应用响应中的 HTTP 401/403/404 SHALL 不被当作平台鉴权错误改写。

#### Scenario: 应用使用自己的 Bearer
- **WHEN** 浏览器向应用发送自己的 Authorization Bearer 和 Cookie
- **THEN** 应用收到这些头，但收不到 CLI 登录 token、网关保留头或 operator 凭证

#### Scenario: 应用返回 401
- **WHEN** 应用拒绝其自身登录态并返回 401
- **THEN** 用户收到应用原有 401 与正文，CLI 代理保持运行且不会删除平台登录状态

### Requirement: 将 workspace 文件内容限定为当前所有者

**Identifier:** WACC-FILES-001

Core SHALL 在文件请求、helper 调度和写入提交前验证私有安装准入、Work 所有权和有效的当前请求上下文。未知、已删除和其他归属的 Work 返回不可区分的 404；缺失准入返回 401。客户端给出的 owner、宿主路径、容器 ID、平台保留头、operator、Agent 或旧账号 token 均不得替代文件准入。

活动请求 SHALL 至少每两秒复核准入及 Work 栅栏。准入上下文关闭或 Work 资格失效后至多两秒停止传输并开始清理，拒绝新的提交许可。已授予提交许可时按现有结果核对，文件字节原样传输，安全诊断排除宿主路径、凭据和正文。

#### Scenario: 长上传期间撤销会话
- **WHEN** 浏览器上下文失效、独立 Desktop 切换 Core 或目标 Work 停止，文件上传尚未取得提交许可
- **THEN** 原流在约定期限开始中断并清理，既有目标保持完整，同一请求不会自动重放

#### Scenario: 原样传输用户文件
- **WHEN** 已获准的所有者读取包含类似凭据文本的工作文件
- **THEN** 授权响应保持文件字节，日志仅记录安全身份、计数及错误码

#### Scenario: 管理员有控制权限但没有文件权限
- **WHEN** 独立 operator 身份请求读取 Work workspace
- **THEN** 拒绝文件内容，不转换为所有者

#### Scenario: 猜测Work身份或存储目标
- **WHEN** 请求替换 Work ID、卷、容器或 owner 参数
- **THEN** 只核对当前所有者和原 Work 栅栏，目标外资源不可见

### Requirement: 隔离本地 WebDAV 认证与 service 应用认证

**Identifier:** WACC-FILES-002

现有 `piwork-cli proxy` 的外部 WebDAV 文件入口 SHALL 在原生模式仅接受loopback连接，在显式容器模式允许 Docker 端口转发后的对端但要求宿主仅发布 loopback，且两种模式均要求精确本地Host及当前proxy的临时Basic凭据；拒绝跨站Origin和cross-site请求，不提供CORS放行。无效本地凭据只产生本地401，不联系Core。CLI SHALL 移除本地Basic、Cookie、Proxy认证、客户端平台保留头和逐跳头，通过获准的私有 Core HTTP 调用文件接口。Core 内部转发元数据不得交给WebDAV客户端、service或文件helper。

同一外部 proxy 的 service分支 SHALL 保持原有应用Authorization/Cookie和网关认证隔离；若请求的Authorization使用大小写不敏感的Basic认证方案，且解码后的用户名与密码字节恰为当前WebDAV临时凭据，SHALL 拒绝而不转发给应用。合法应用自己的Basic凭据仍按原规则转发。service响应中的401、文件路径404、本地认证401与平台会话失效必须区分，只有确认的Core会话失效结束proxy。公开文件后端 SHALL 不能获得Core/admin/agent凭据、Docker socket、私有卷或另一Work卷。

#### Scenario: 同一proxy交替访问service与文件
- **WHEN** 应用使用自己的Bearer和Cookie，同时文件客户端使用临时Basic
- **THEN** 应用收到自己的认证，Core文件入口收到平台认证，双方都收不到不属于自己的凭据

#### Scenario: 错误本地密码
- **WHEN** WebDAV客户端提供错误密码
- **THEN** 本地返回401且Core请求数为零，service代理与已有平台会话保持可用

#### Scenario: 临时密码误投到service
- **WHEN** service请求使用当前proxy生成的WebDAV Basic认证
- **THEN** CLI拒绝请求，service没有收到该密码；合法应用自己的Basic仍按原规则转发

#### Scenario: Basic认证方案大小写变化
- **WHEN** service请求将Basic方案写为`basic`或混合大小写，但凭据解码后仍是当前proxy的WebDAV用户名和临时密码
- **THEN** CLI拒绝请求，service收不到临时密码；不同的应用Basic凭据仍可转发

#### Scenario: 浏览器跨站访问本地文件入口
- **WHEN** 网页用其他Host或跨站Origin访问本地文件路径
- **THEN** 请求被拒绝，不通过本地代理借用已保存的Core凭据

#### Scenario: Docker 转发不改变 WebDAV 认证
- **WHEN** 显式容器模式接收宿主 loopback 发布端口转发的文件请求
- **THEN** 准确本地 Host 和当前临时 Basic 仍为必要条件，跨站 Origin/错误凭据被拒绝，Forwarded/X-Forwarded-* 不赋予授权

### Requirement: Desktop 普通浏览器入口不得泄漏平台凭据

**Identifier:** WACC-DESKTOP-001

Desktop 普通地址 SHALL 自动建立绑定实际 origin 的不透明 HttpOnly 浏览器上下文。托管入口与独立 Desktop 按各自私有回环契约访问。控制、文件、上传及 Inspect 请求继续精确校验 Host、Origin、上下文及变更 CSRF。持久模型 Key、operator 凭证和平台转发标记不能进入普通链接、浏览器持久数据、Service 上游或日志。外部 WebDAV Basic 和 Service 应用凭证各自生效。

切换 Core、当前浏览器上下文失效或入口退出 SHALL 关闭相应 Service、文件与观察流，至多两秒开始中断。重新打开普通地址建立新上下文。可信本机 open 控制通道仍为当前系统用户和目标 Desktop 实例专用，原生离线 Inspect 可在 Core 不可达时使用。

#### Scenario: 两个浏览器访问同一安装
- **WHEN** 两个浏览器分别取得普通上下文并访问同一 Service，其中一个上下文失效
- **THEN** 只撤销对应上下文的派生许可、流及暂存。另一浏览器的 Service Cookie 和活动上下文独立，Core 已接受的业务任务按原生命周期运行

#### Scenario: 任意网站探测本地入口
- **WHEN** 跨站网页探测本地内容入口，或非本机所有者通过替换控制路径调用 open
- **THEN** 在读取内容、创建暂存或打开实例前拒绝。Service 自身的认证不产生 platform 权限

#### Scenario: Service 试图借用平台身份
- **WHEN** 独立 Desktop 的隔离 Service 访问平台控制或模拟保留头
- **THEN** 现有来源与请求边界拒绝，应用侧无法取得平台转发元数据

#### Scenario: 浏览器文件与外部 WebDAV 并存
- **WHEN** 一方使用 Desktop Files，另一方通过本地代理的临时 Basic 使用 WebDAV
- **THEN** 两条入口独立验证，浏览器不需要代理 Basic 或额外授权操作

#### Scenario: Core 会话失效
- **WHEN** 当前 Core 连接切换或关联访问上下文失效
- **THEN** 相应 Service、文件和观察许可关闭，重连从新授权上下文开始

#### Scenario: 外部主体不能清理实例身份
- **WHEN** 其他系统用户或普通网页尝试调用可信本机控制通道
- **THEN** 不取得目标实例操作权限、不修改 Work 数据

#### Scenario: 控制通道资源不可信
- **WHEN** 控制路径被符号链接、其他用户目录或非预期对象替换，或连接的实例代次不匹配
- **THEN** 操作在打开地址或清理身份之前失败，不删除任意文件、不降级到未经实例归属校验的控制通道

#### Scenario: 普通会话恢复与正常注销
- **WHEN** 用户清除普通浏览器 Cookie 后打开受控地址并尝试访问旧注销入口
- **THEN** 普通上下文重新建立，旧注销入口不能执行账号或 Work 动作

#### Scenario: 容器入口直接打开
- **WHEN** 浏览器通过宿主受控回环入口访问，另一容器无访问授权
- **THEN** 合法浏览器直接进入工作区或连接恢复，另一容器不能复用上下文或控制实例

### Requirement: 私有安装的业务准入由部署边界控制

Core SHALL 只向私有安装边界内已获准的后端或原生客户端授予安装所有者权限。该边界由回环监听以及仅允许所有者或其委托主体使用的主机、VM 或受保护转发组成。默认直连非回环地址不可用。Core SHALL 拒绝浏览器直接访问业务 API，并独立核验资源归属。浏览器经 Desktop 的同源路由和普通会话访问，原生客户端经受控的 Core HTTP 入口访问。

#### Scenario: 非授权网络访问
- **WHEN** 其他网络主机探测两个端口，或网页跨站尝试调用 UI 或 Core 业务路由
- **THEN** 无法读取受保护内容或提交写入。旧 Cookie、bearer、Forwarded 或请求自称的所有者不能取得权限

#### Scenario: 受控本机与远程访问
- **WHEN** 授权浏览器或 CLI 经部署者控制的私有入口访问
- **THEN** 使用同一安装所有者访问其 Work 及全局配置，无需账号密码。operator 和 Agent 凭证仍只授予原独立权限

### Requirement: 私有安装原子建立或接收稳定所有者

Core SHALL 在存储锁下建立稳定的安装所有者。支持的旧 Go 安装只有在唯一启用管理员与全部现存私有资源归属一致时才能沿用该 ID。旧未创建账号且无使用者资源的 Go 安装可建立内部所有者。多归属或不可证明归属的安装在取得原库写入能力、开放业务或恢复 Work 前拒绝自动切换。历史引用继续有效，旧账号密码和登录 token 退役。

#### Scenario: 旧单所有者安装升级
- **WHEN** 校验完整存储快照后，确认已有所有者及其全部私有资源归属
- **THEN** 保留原 User ID、Work、Session、Run、Operation、快照、历史、模型和运行配置，同一目录重启得到同一安装所有者，旧登录材料不再授予访问

#### Scenario: 禁用账号仍有数据
- **WHEN** 安装仅剩一个启用管理员，但另一账号仍拥有 Work、快照、保留归档或其他私有资源
- **THEN** 拒绝启动业务并提示按原账号处理或备份后迁移。数据目录和受管资源不变，账号停用不被推断为数据转让

### Requirement: 独立管理权限不授予 Work 内容访问

安装所有者 SHALL 能管理本安装全局配置和自有 Work。operator 控制权限、Agent 实例身份与其他安装的身份不能取得 Work 会话正文、Run 输出、文件、快照或交互权限。既有对象范围、错误投影及安全诊断仍按所属路由判定。

#### Scenario: operator 访问 Work 内容
- **WHEN** 持有效 operator 凭证的调用者请求 Work 正文或发送 Agent 消息
- **THEN** Core 不提供内容或交互，允许的全局管理操作仍通过受保护 operator API 执行

### Requirement: 日志导出按安装所有者隔离

**Identifier:** WACC-LOG-EXPORT-001

Core SHALL 只为已获准的安装所有者接受日志导出及访问原任务，范围由持久归属推导为安全平台日志与该所有者 Work 的保留归档。operator、Agent、旧凭证、猜测的 ZIP 名或客户端指定 owner 不授予访问。执行、发布、完整性核验和下载 SHALL 复核必要准入与任务归属，下载期间至少每两秒复核，失效后至多两秒开始中断。到期、GC 和阻塞 I/O 不延长许可。

#### Scenario: 重连后恢复原日志导出
- **WHEN** 安装所有者断线后经同一私有安装入口重新查询原导出 ID
- **THEN** 能查询仍保留的同一任务。已删除 Work 的留存归档仍依原所有者判定，跨归属任务和无准入下载均被拒绝

#### Scenario: 校验期间访问上下文失效
- **WHEN** ZIP 完整性核验或下载过程中相应准入上下文终止
- **THEN** 按约定期限开始中断，释放槽位和引用，不把原包变为可公开访问的链接

#### Scenario: 其他权限和归属不能借用任务
- **WHEN** operator、Agent 或非归属调用者提交已知/未知日志导出 ID
- **THEN** 不返回来源或包内容，未授权调用也不分配临时资源
