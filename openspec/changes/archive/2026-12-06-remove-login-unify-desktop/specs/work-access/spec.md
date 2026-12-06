# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Owner-scoped Work access

系统 SHALL 将每个 Work 绑定到稳定的安装所有者。Core 根据部署准入和持久归属列出、查询、配置、启停、删除与连接 Work。未获准、未知或其他归属的 Work、Session、Run、Service、Operation 与卷均不可见；已删除 Work 的留存数据仍按其所有者授权。

#### Scenario: List owned resources
- **WHEN** 客户端查询 Work、已知任务和留存资源，或伪造 owner/Work 参数
- **THEN** 响应只包含当前安装所有者可见对象，伪造值和 operator 身份不能扩大 Work 权限

#### Scenario: Access another user's Work
- **WHEN** 经私有入口的客户端使用不同所有者或不同安装的 ID 请求内容
- **THEN** Core 依据持久所有权拒绝并保持原状态

### Requirement: Authorize service content independently of control metadata

**Identifier:** WACC-SERVICE-002

The Work owner and current authorized Work agent SHALL be able to read bounded application logs for that Work service. The operator credential and unrelated Agent identities MUST NOT gain application-log content access through global control permissions. Cross-Work service and Operation IDs SHALL be indistinguishable from absent IDs. Daemon credentials, model secrets, database files and Session history SHALL NOT be mounted into application services.

#### Scenario: Read own application logs
- **WHEN** the valid Work agent requests logs from its own application service
- **THEN** Core returns the bounded content result without extending its authority to another resource

#### Scenario: Admin can repair without content access
- **WHEN** 持 operator 凭证的调用者请求 Service 日志正文
- **THEN** 正文不返回，操作仅按对应 operator 管理契约授权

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

## REMOVED Requirements

### Requirement: Separate administration from conversation access

**Reason**: 私有安装移除跨账号控制，由安装所有者、operator 和 Agent 的固定边界区分。

**Migration**: 遵循「独立管理权限不授予 Work 内容访问」。

### Requirement: 仅任务发起管理员可导出平台与自有 Work 日志

**Identifier:** WACC-LOG-EXPORT-001

**Reason**: 原登录管理员角色退出，保持全部内容归属和传输复核。

**Migration**: 遵循「日志导出按安装所有者隔离」。
