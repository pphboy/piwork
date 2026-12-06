# Work Snapshots Specification

## Purpose

定义完整 Work 冷快照从所有者导出、流式传输、严格校验到接收者独立导入的端到端行为，保证失败不发布半成品、重试不产生重复 Work，并让停止、锁定和恢复状态可观察。

## Requirements

### Requirement: Export only a verified quiescent Work

**Identifier:** WSNAP-001

已认证所有者 SHALL 能请求 export；源 Work 必须非 deleted，desired/observed 均为 stopped，无 pending/running 控制 Operation，且实际全部所属 agent/service 容器确认不运行、无在途创建或写入者。服务 enabled 可以为 true。源状态不满足 SHALL 返回 HTTP 409 SNAPSHOT_REQUIRES_STOPPED 或 WORK_BUSY；Docker 无法证明停止返回 503 SNAPSHOT_RUNTIME_UNAVAILABLE。导出 SHALL NOT 自动停止、apply、启动或取消 Run。源 Work 的持久预留 SHALL 按 PWORK-001/002 捕获；quota 运行占用计数不是容器停止证明，导出 SHALL NOT 额外要求该计数为零。

接受 export SHALL 原子保存 Operation、snapshotId 和持久独占 Work 快照锁；随后捕获完整持久内容并校验，包全部持久化之后才报告 succeeded。在捕获开始前再次验证实际停止和数据库完整性；发现仍非终态 Run 返回 SNAPSHOT_NOT_QUIESCENT，不修改源历史。检查到任何缺失、读取失败、变化或不支持数据 SHALL 整体失败。锁期以 WLIFE-SNAPSHOT-001 为准。导出计算的单个 blob 哈希、长度和最终 package SHA-256 必须与下载内容一致。

Pi package 非终态 install/update SHALL 纳入控制 Operation 门禁；desired≠active 本身 SHALL 不阻止 export。捕获 SHALL 遍历全部 retained context 的包绑定及完整依赖，禁止为补缺触发下载安装。任一被引用包缺失/损坏 SHALL 整体失败为 PI_PACKAGE_ARTIFACT_MISSING 或完整性错误，不产生可下载部分文件。

#### Scenario: Export a stopped Work
- **WHEN** 所有者导出实际停止、配置和数据完整的 Work
- **THEN** 返回稳定 Work/snapshot/Operation ID，最终生成完整可校验包，源保持 stopped 且内容不变

#### Scenario: Do not stop implicitly
- **WHEN** Work 正在运行或有进行中的 apply
- **THEN** 导出返回前置条件冲突，没有快照任务、隐式停止或部分成功包

#### Scenario: Reject stale stopped metadata
- **WHEN** Core 记录 stopped 但一个 service 仍运行或 Docker 不可达
- **THEN** 导出不得成功，实际运行返回 SNAPSHOT_REQUIRES_STOPPED，不可确认返回 SNAPSHOT_RUNTIME_UNAVAILABLE

#### Scenario: Do not mutate unfinished history
- **WHEN** 磁盘中的 Run 仍为 running，即使容器已停止
- **THEN** export 失败为 SNAPSHOT_NOT_QUIESCENT，保留源记录并提示先通过正常恢复和停止收尾

#### Scenario: Stopped Work with retained budget
- **WHEN** Work 与实际容器均已停止、所有控制 Operation 已终态，但一个 disabled service 仍有非零持久 desired 预留
- **THEN** export 不因该预留或旧运行占用计数增加新的前置校验，并将持久预留完整写入包

#### Scenario: Export a never-initialized stopped Work
- **WHEN** 已停止 Work 的两个受管卷和 desired context 均存在、active=null，且私有卷从未生成 work.sqlite、-wal、-shm
- **THEN** export 将其作为合法空 Session/Run 历史打包，不为导出而启动 agentd 或在源卷生成数据库

#### Scenario: Export unapplied package changes
- **WHEN** stopped Work 无非终态任务但 active=v1、desired=v2
- **THEN** 导出成功并同时保留两份制品和 pendingApply，不隐式 apply

#### Scenario: Fail an incomplete package snapshot
- **WHEN** 历史 context 的 package tree 已缺失，即使当前 active 不使用它
- **THEN** 整个 export failed，不略过历史依赖或临时从 Core 取同名包

### Requirement: Validate complete bounded packages before installation

**Identifier:** WSNAP-002

V1/V2 package SHALL 使用完整性校验，不宣称签名或加密。接收端 SHALL 在加载镜像或写入最终 Work 存储之前验证 framing、严格 schema、全部长度/hash、唯一条目、引用闭包、文件路径和链接、历史 schema 与关系、平台兼容和声明资源限制。用户可离线 inspect 包；inspect SHALL 验证全部字节，仅显示格式/平台/计数/总大小/模型及外部 MCP 凭证依赖概况和敏感数据警告，不打印文件内容、env 值、历史正文或原平台内部身份。

V1/V2 SHALL 分别检查物理包总字节、解码包总量和恢复逻辑量：物理包至多 100 GiB；`16 + manifest字节长度 + sum(blob.size)` 至多 100 GiB（V1 中与物理大小相同）；文件恢复逻辑字节（跨树重复引用重复计数，同树硬链接只计一次）加去重镜像层原始字节至多 100 GiB。V2 的物理大小按 storedSize 累计，另外两种计数使用原始 size，不能因压缩或去重减少必要的恢复计数。manifest 及解码后的每个 JSON metadata blob 各最多 64 MiB，累计 metadata 最多 256 MiB，总文件条目最多 1,000,000，路径最多 4096 字节和 128 层；大小累计须检查溢出，不按文件类型过滤内容。上传/下载 SHALL 流式执行，不能以 Base64 JSON、一次性内存 Buffer 或原有 1 MiB JSON 路由传输；超限返回 413 PACKAGE_LIMIT_EXCEEDED，截断/尾随字节/hash 错误返回 400 PACKAGE_INVALID。中断/未验证包不可用于 import。接收端解包 SHALL 不访问允许根之外的路径、不跟随文件树内链接写入、不创建特殊设备或执行包内程序。

离线 inspect SHALL 完整校验 framing、manifest/树/镜像声明结构、持久卷引用闭包和全部 blob 字节，但不执行包内 SQLite、不代替目标平台兼容性、历史数据库语义、目标模型可用性和 quota 校验；摘要 SHALL 明确 integrityVerified=true、installationValidated=false。服务器 SHALL 在 package 标记可导入前完成隔离历史数据库语义检查，导入发布前再次验证目标相关约束。active=null 且三个受管 Work SQLite 文件全部缺席是合法空私有历史；存在孤立 WAL/SHM，或 active 非 null 却缺主数据库 SHALL 拒绝，不能自动创建一个空数据库冒充来源。

静态验证 SHALL 覆盖 V1/V2 的 Pi package 表、context bindings、manifest name、resourceInventory、完整树/hash 与依赖链接，PKG-003 的单包展开限制与本规格整包总量限制同时生效。复用 blob 不得绕过按 context 引用累计的逻辑恢复量限制。inspect SHALL 增加安全 Pi package name/version 和 uniqueArtifacts/contextBindings/enabledDesired/enabledActive 摘要，保持 integrityVerified=true、installationValidated=false，不执行 npm/Git/extension/SDK 或联系源 registry。

#### Scenario: A package exceeds JSON request size
- **WHEN** 用户传输一个合法 8 MiB 包
- **THEN** 系统通过有背压的流完成验证和传输，不触发 1 MiB JSON 请求上限或将整个包加载进内存

#### Scenario: Duplicate blobs cannot bypass restore limits
- **WHEN** 一个小包通过重复引用同一大文件声明超过 100 GiB 的恢复逻辑数据
- **THEN** 校验返回 PACKAGE_LIMIT_EXCEEDED，不创建目标卷

#### Scenario: Tamper or truncate
- **WHEN** 任一 blob 被改变、重复、缺失或传输提前结束
- **THEN** 校验失败且没有可导入 package 或可见 Work

#### Scenario: A hostile file tree
- **WHEN** 包以 ../、绝对条目路径、重复路径、符号链接父路径或设备节点试图写出暂存根
- **THEN** 导入拒绝整个包且不改变宿主或其他 Work 文件

#### Scenario: Inspect has no execution side effects
- **WHEN** 一个包内含恶意 startup 命令和 AGENTS 指令
- **THEN** inspect 只验证数据和显示安全摘要，不执行这些内容或联系网络

#### Scenario: Inspect a Work containing packages
- **WHEN** 离线用户 inspect 包含 extension 和 lifecycle script 的合法 .work
- **THEN** 验证全部 bytes 并显示安全包数量/名称/版本，不运行脚本或将 loaded 标为 true

#### Scenario: Reject a missing package blob
- **WHEN** manifest 包绑定有效但一个依赖树 blob 缺失或摘要错误
- **THEN** 校验返回 PACKAGE_INVALID，无可导入记录或已发布 Work

#### Scenario: 小压缩文件不能绕过解码总量
- **WHEN** 物理包很小，但声明的原始 blob 总量、恢复逻辑量或 metadata 超过对应限制
- **THEN** 返回 PACKAGE_LIMIT_EXCEEDED，不能仅依据 storedSize 接受包，也不建立可见目标 Work

#### Scenario: 限制解码窗口与实际输出
- **WHEN** zstd 声明超过 PWORK-WIRE-002 的窗口，或实际输出超过 blob.size
- **THEN** 分别在资源分配前或读出超额时拒绝，不把整 blob 或镜像层加载到内存后再核对

#### Scenario: 各入口执行同一完整校验
- **WHEN** 同一个合法或损坏 V2 包经过离线 inspect、CLI/Desktop 本地验证、Core 上传、helper 和导入重验
- **THEN** 所有适用入口按同一字节契约接受或拒绝，物理 size/digest 一致，原内容与目标相关校验不因压缩省略

### Requirement: Install atomically as a stopped independent Work

**Identifier:** WSNAP-003

v1 SHALL 限制每个安装同时一个 active export/import job，新任务超额返回 409 SNAPSHOT_CAPACITY_BUSY；全安装同时最多两个 upload/download transfer，超额返回 503 SNAPSHOT_TRANSFER_BUSY。幂等 replay 不占新任务名额，正在清理且仍占资源的 job 不提前释放名额。

导入 SHALL 要求一个已验证、归调用者所有且未过期的 package 与非空 idempotencyKey；name 可省略，bindings 不属于导入请求。未指定名称时 Core SHALL 在接受事务内以包内 sourceName 为候选，若已被同一所有者的现存/已删除 Work 或在途导入占用，则依次尝试 `-2`、`-3` 等后缀，在 128 字符限制内截断基础名，选择首个可用名称并原子保留。显式指定名称被占用 SHALL 返回 409 WORK_NAME_CONFLICT，不覆盖、合并或自动改名。模型及自定义外部 MCP 凭证依赖按 PWORK-004 检查；接收策略/配额 SHALL 按包内 agent 与全部保留 service 的持久 desired 预留原子检查，包含 disabled 或 tombstone 中尚未释放的预算，并计入接收端已有资源占用；预算不足 SHALL 在接受前冲突失败，不降配、不按 enabled 重算。

导入 SHALL 返回预分配 Work ID 与持久 Operation；恢复在不可见暂存中完成，不执行包内代码或模型。只有全部镜像、文件、上下文、历史、服务、预留与引用验证并持久保存后，才原子发布 stopped Work 并使 Operation succeeded。发布时 SHALL 将包内逐项持久预留及卷引用映射到新 Work/service 身份，目标运行占用从零开始；此成功仅表示安装完整，不表示服务 ready。导入阶段 SHALL 不创建 agent/service 容器、Work 网络或 TLS 凭证；新的运行身份只在接收者显式启动时建立。失败 SHALL 不发布 Work 或占住名称；已分配临时卷/context/配额 SHALL 可恢复清理，既有 Work 不受影响。用户 SHALL 能通过返回的 Operation 查询失败，即使目标 Work 从未发布。加载的新内容寻址镜像可以留作共享 cache，不可删除目标已有镜像或覆盖其 tags。

发布条件 SHALL 同时要求每个 context 的 Pi package bytes/dependencies 和 bindings 已完整恢复、身份与兼容验证通过。恢复 SHALL 静态进行，不执行包 script/extension，不访问来源 registry/Git/local/ZIP，不查询或修改接收 Core package catalog/defaults。active/desired 差异、active=null、disabled 和历史版本按 PWORK-001/002 保留。缺失包数据导致的失败 SHALL 同样清理所有暂存/lease/预留，不能发布可见半成品。

#### Scenario: A complete installation
- **WHEN** 一个无自定义外部 MCP secret 的合法包在目标模型可用且预算足够时只凭 packageId 导入
- **THEN** 发布 stopped 新 Work，保留 active/desired 差异、服务开关、持久预留、卷引用和所有数据，目标运行占用为零，既不创建运行网络/证书或容器，也不执行历史动作

#### Scenario: Reject insufficient recipient capacity
- **WHEN** 包内 disabled service 仍持有非零 desired 预留，使 agent 与全部 service 的总预算超过接收端可用容量
- **THEN** 导入在接受前拒绝，不降低该预留、不发布 Work，也不把 disabled service 当作零预算

#### Scenario: Resume normal use after moving a Work
- **WHEN** 一个使用内置 `work-services`、无自定义外部 MCP secret 的 Work 在兼容安装间完成 stop/export/import/start，接收方模型可用
- **THEN** 用户能运行原开发命令、使用原服务和业务数据、继续匹配 active context 的 Session，无需重新安装依赖、手工重建配置或服务、编辑内部 ID 或编写历史转换脚本

#### Scenario: Fail before publication
- **WHEN** 在还原第二个卷或导入历史时磁盘写入失败
- **THEN** Operation 失败、Work 不可见，暂存资源清理或明确记录 cleanup-pending，用户可以用新 key 重试

#### Scenario: Concurrent automatic names
- **WHEN** 同一用户同时以省略 name 的不同幂等键导入两个同名包
- **THEN** 两个接受事务选择不同名称且均不覆盖已有 Work；相同键重试仍返回首次选定的名称和 Work

#### Scenario: Explicit name conflict
- **WHEN** 导入显式指定一个已由同一所有者的 Work（包括已删除记录）占用的名称
- **THEN** 返回 409 WORK_NAME_CONFLICT，不自动改名或发布 Work

#### Scenario: No privilege bypass through a package
- **WHEN** 包声明 host mount、privileged service 或超过接收方预算
- **THEN** 导入拒绝而不是重放原平台的许可或静默改配置

#### Scenario: Import without source or catalog packages
- **WHEN** 目标模型与平台兼容，源包服务已离线，目标 Core 未安装对应 Pi 包
- **THEN** 只凭 .work 发布完整 stopped Work，显式 start 使用导入 active，目标 catalog 不变

#### Scenario: Fail while restoring package data
- **WHEN** 第二个 context 的包树还原失败
- **THEN** 没有可见新 Work，原有 Work 不变，Operation 可查询，暂存清理或记录 cleanup-pending

### Requirement: Retain durable snapshot operations and idempotency

**Identifier:** WSNAP-004

export/import SHALL 使用持久 Operation，返回 workId、operationId、correlationId、reused；import 额外返回最终选定的 name，export 额外返回 snapshotId。幂等 scope SHALL 包含接收安装的调用者与操作种类，export 还包含源 Work；相同 key 同规范化请求返回原 Operation，不重新捕获或产生另一 Work；相同 key 异内容返回 409 IDEMPOTENCY_CONFLICT。import 比较 package digest 与显式 name（未提供时为 null），不比较事务内自动选出的 name、目标模型选择或可更换的 upload packageId。export replay 在重新检查源生命周期之前解析，已过期包不能被静默重新生成。新 key 表示一次新尝试。

任务 SHALL 在接受后 30 分钟内成功或失败为 SNAPSHOT_DEADLINE_EXCEEDED；网络观察断开不取消任务。Core 启动 SHALL 在普通 Work 恢复前处理 snapshot journal：未发布且无完成标记任务失败为 SNAPSHOT_INTERRUPTED 并清理；已完成发布事务保留 succeeded；已原子落盘且经过完整验证的 export 可以完成原 Operation。任何原任务的迟到 worker 不可重新发布或释放新锁。cleanup 未确认完成前 SHALL 保留相应 gate/资源记录，不得对未知资源做全局清理。

Pi package 恢复 SHALL 纳入同一导入 journal 与成功发布事务，不创建会被重放的 package install 操作。重启清理 SHALL 保留所有有效包引用，不能在处理导入前回收其 staged 制品。

#### Scenario: Lost acceptance response
- **WHEN** import 已接受但客户端未收到响应，并以同 digest/显式 name 或省略 name/key 重试
- **THEN** 返回相同名称、Work 和 Operation，即使重传产生新的 packageId 或目标默认模型变化，也只发布一个 Work

#### Scenario: Core crashes before publication
- **WHEN** 部分暂存数据已经写入后 Core 崩溃
- **THEN** 启动先恢复 journal，原 Operation 明确中断并清理，不能被普通恢复当成待启动 Work

#### Scenario: Core crashes after publication
- **WHEN** Work 发布与 Operation 成功事务已提交但响应未返回
- **THEN** 恢复保留一个 stopped Work，同键返回原成功结果

#### Scenario: Crash after package restore before Work publication
- **WHEN** 包树已恢复但 Work 尚未原子发布时 Core 崩溃
- **THEN** 原 import 按 journal 中断清理，不自动安装、执行 extension 或启动 Work；新 key 可重试

### Requirement: Scope transfer lifetime and errors explicitly

**Identifier:** WSNAP-005

接口 SHALL 提供导出接受、快照安全详情、快照二进制下载、二进制上传和导入接受入口；新内容接口使用 application/vnd.piwork.work-package，上传必须提供 Content-Length 与 X-Piwork-SHA256，下载返回同名校验字段及 Cache-Control:no-store。非适用 Content-Type 返回415，缺失或错误 header 返回400；不支持 Range，显式 Range 返回416。JSON 元数据请求仍受1MiB上限约束，具体路径/DTO遵循本变更设计的接口表。

上传 SHALL 先认证，再流式落入 owner-only 暂存；完整验证后返回 packageId、digest、size、expiresAt、bindingRequirements；末字段为 V1/V2 共用的只读平台依赖摘要，不得要求客户端据此填写 bindings。已完成 upload 和 export 包 SHALL 从就绪起保留 24 小时；任务或下载持有有效引用时不可回收，其后新请求返回 410 PACKAGE_EXPIRED，不影响已导入 Work 或 Operation 历史。新 transfer SHALL 限定 60 秒无进展超时及 30 分钟总时限；中断上传删除未完成暂存，下载可以从头重试，不承诺 range/resume。上传同 owner/digest 复用现存完整内容，不能允许另一用户仅凭 digest 获得字节。

接口 SHALL 使用 400 表示包/请求不合法或 TARGET_MODEL_UNAVAILABLE/EXTERNAL_MCP_SECRET_UNAVAILABLE，401 表示无准入，403 表示有独立身份但无内容权限，404 表示普通跨所有者或未知资源，409 表示状态/名称/幂等/配额冲突，410 表示本人的已过期包，413 表示限额，503 表示运行依赖或暂存不可用。错误体只包含安全 code/message/field；导入前置条件错误 SHALL 给出具体 code 与可执行处理方向，不得统一映射为 `Work snapshot request cannot be accepted`。接受后的失败通过 Operation 报告，不能在流已开始后插入 JSON。包字节是完整内容通道，不经过普通日志/JSON 脱敏器；控制响应和日志仍禁止输出用户内容和凭证。

V1/V2 上传/下载的 Content-Length、X-Piwork-SHA256、package size/digest、snapshot 回执和下载校验 SHALL 均描述实际存储的完整包字节。系统 SHALL 不在传输或下载重试中转码；已有 V1 包及回执保持原身份，新的 V2 包按自身物理摘要使用现有所属用户去重和幂等规则。

完整 `.work` 传输对象 SHALL 与独立 Pi package upload 分属不同接口/作用域，ID 不得互换。导入后 `.work` 或其 upload 过期 SHALL 不影响 Work 自有 package bytes；export/import 控制诊断不得输出包脚本日志或来源 credential。

#### Scenario: Retry a download
- **WHEN** export 成功后的下载断开，用户在保留期内重新下载
- **THEN** 下载相同包/hash，不再锁定或重新读取源 Work

#### Scenario: Expired content
- **WHEN** 本人请求一个没有活动引用且已超过保留期的包
- **THEN** 返回 PACKAGE_EXPIRED，原 Operation 仍可查询，不重新导出

#### Scenario: Disabled user during observation
- **WHEN** 任务已接受后调用者凭证失效
- **THEN** 后续读取重新鉴权，任务不因观察失败而重提；经同一私有入口恢复后仍按安装所有者访问原结果

#### Scenario: Expire the original Work upload
- **WHEN** 完整 import 成功后原 .work upload 过期
- **THEN** 导入 Work 的 package 仍可 start/apply/export，不从过期上传重新取数据

#### Scenario: V2 传输使用物理大小与摘要
- **WHEN** 一个 800 MiB 原始内容被编码为较小 V2 包并通过上传、下载或重试传输
- **THEN** 所有传输声明与实际物理包字节匹配，恢复量另行按原始 size 计算，不用原始大小冒充 Content-Length

#### Scenario: 压缩器更新不改写就绪快照
- **WHEN** Core 更新后，用户重试下载已就绪快照或重放同一个 export 幂等键
- **THEN** 返回已有包与原摘要，不重新压缩或建立不同身份的同名成功回执

### Requirement: 冷快照核验文件写入者并保留 WebDAV 数据

**Identifier:** WSNAP-FILES-001

在WSNAP-001既有停止、运行实例和操作检查之外，export SHALL 确认该Work无未收尾文件任务、无活动/迟到/孤儿文件helper及无未处理的平台暂存。此检查 SHALL 在接受独占快照锁时与文件准入/提交原子互斥，并在实际采集前复核；持久任务未清理返回409 WORK_BUSY，发现实际运行资源返回409 SNAPSHOT_REQUIRES_STOPPED，无法确认Docker状态返回503 SNAPSHOT_RUNTIME_UNAVAILABLE。不可因为数据库已标stopped或HTTP连接已关闭而绕过检查。

快照锁持有期间 SHALL 拒绝新文件任务与提交；文件清理未完成不允许export成功，不通过删除无法证明归属的内容强行收尾。Core异常恢复 SHALL 先处理旧文件写入者，再进行快照恢复或普通Work恢复。平台内部收尾可在Work停止状态执行，但不能开放用户WebDAV访问。

WebDAV成功提交的普通文件和目录 SHALL 按现有workspace快照契约导出，保留现有完整性与元数据规则；文件helper镜像、本地临时密码、文件执行journal不得进入portable工作配置/历史/镜像集合。无需修改`.work`格式。import仍发布新的stopped Work，用户显式start后通过新workId访问恢复文件；未支持的文件类型仍按既有快照规范整体报错。

#### Scenario: 上传到迁移后的下载
- **WHEN** 用户WebDAV上传根文件、隐藏文件及data子目录文件，停止Work后export/import并启动新Work
- **THEN** 新Work的WebDAV下载字节与原文件一致，使用新workId，原Work及其卷不被覆盖

#### Scenario: 假停止但仍有文件写入者
- **WHEN** 数据库显示stopped但存在活动helper或尚未清理任务
- **THEN** export被拒绝，不生成可下载的成功快照

#### Scenario: export与文件准入竞争
- **WHEN** 冷快照锁取得与文件任务接受/提交并发发生
- **THEN** 只有满足同一门禁的一方获准，不能边写workspace边产生成功冷快照

#### Scenario: 清理身份不确定
- **WHEN** 文件临时项身份无法确认
- **THEN** 保持待清理和快照拒绝，不删除疑似用户文件或静默跳过生成不完整包

#### Scenario: WebDAV限制不改变原导出范围
- **WHEN** workspace包含WebDAV首版不支持读取的symlink但属于既有快照支持类型
- **THEN** export仍按原规范保存链接本身，不跟随、不因DAV访问子集过滤快照内容

### Requirement: SELinux 部署授权与快照升级边界

**Identifier:** WSNAP-OPS-001

Core 与 snapshot helper SHALL 配套包含 SELinux 兼容能力。仅精确名称 security.selinux 从可移植属性中排除，不读取、写入或迁移标签值；目标使用目标宿主策略，其他 xattr、ACL、capability 或枚举失败仍整体拒绝。Docker 正常挂载导致的标签规范化与树处理阶段 SHALL 分别说明，不保证私有 MCS 原值跨挂载不变。

部署 SHALL 保持 Enforcing，对明确的数据目录设置持久 container_file_t 规则，Unix owner/0700/0600 与 SELinux 分别授权；容器包源的 0644 权限不能被不合适的 umask 无意收紧。semanage/restorecon 是部署工具而非 Core 运行依赖，不对其他应用或整个 Docker 存储目录扩大规则。升级/回退 SHALL 等待快照和清理 gate，备份数据、卷及运行配置并切换配套版本；在独立 Work 中验证 stopped 导入、显式 Start 和再次往返。

#### Scenario: 按现行契约操作与核对
- **WHEN** 用户或维护者使用上述现行入口，并满足对应身份、平台与运行条件
- **THEN** 操作、边界、拒绝及恢复遵循上述契约，不依赖已移除的开发手册；历史版本描述不覆盖当前有效 Spec

以下为已有操作/验证入口的示例，使用实际返回 ID 和隔离测试资源；命令存在不表示本次已执行或验收通过。源码构建使用 Go 1.25.5、Node 24，容器/浏览器专项须预备相应依赖。

```bash
export PIWORK_DATA_DIR=/var/lib/piwork/core
getenforce
sudo semanage fcontext -a -t container_file_t "${PIWORK_DATA_DIR}(/.*)?"
sudo restorecon -RFv "$PIWORK_DATA_DIR"
ls -Zd "$PIWORK_DATA_DIR"
```

### Requirement: 冷快照的操作与失败恢复入口

**Identifier:** WSNAP-USAGE-001

导出 SHALL 只接受已核验 stopped 的 Work，确认 Agent/Service/file/package 写入者退出，并保留完整包/Operation 身份；下载只在完整核验后发布为不覆盖目标的本地文件，中断从原 snapshot ID 从头重下，不自动新 Export。离线 inspect 不需要登录且不判断目标环境。

导入 SHALL 先流式验证完整有界包和目标资源，原子发布新的 stopped Work；源安装可以离线，目标配置自己的模型/Key。显式 Start 后才恢复执行，导入历史不创建请求或包候选。未知目标模型/多匹配 Session 偏好/旧 nullable reader 不兼容分别明确失败或保留 unavailable，不能把 Normal/null 改为 Off 或静默替换镜像。导出/import/package 任务保持原幂等 resource ID，未知清理保留 lease/占用并按精确 installation 身份恢复。

#### Scenario: 按现行契约操作与核对
- **WHEN** 用户或维护者使用上述现行入口，并满足对应身份、平台与运行条件
- **THEN** 操作、边界、拒绝及恢复遵循上述契约，不依赖已移除的开发手册；历史版本描述不覆盖当前有效 Spec

以下为已有操作/验证入口的示例，使用实际返回 ID 和隔离测试资源；命令存在不表示本次已执行或验收通过。源码构建使用 Go 1.25.5、Node 24，容器/浏览器专项须预备相应依赖。

```sh
piwork-cli work stop <workId> --wait
piwork-cli work export <workId>
```

```sh
piwork-cli operation show <operationId>
piwork-cli work snapshot download <snapshotId> --output demo.work
```

```sh
piwork-cli work package inspect <exported-file>.work
```

```sh
piwork-cli work import <exported-file>.work --wait
piwork-cli work start <newWorkId> --wait
```

```sh
bash scripts/build-go.sh
TMPDIR="$HOME/.cache/piwork-native-tests" \
PIWORK_TEST_NATIVE_AGENT_IMAGE=piwork-agentd:go-migration-acceptance \
PIWORK_TEST_NATIVE_FILE_HELPER_IMAGE=piwork-file-helper:go-migration-acceptance \
PIWORK_TEST_NATIVE_SNAPSHOT_HELPER_IMAGE=piwork-snapshot-helper:go-migration-acceptance \
CGO_ENABLED=0 go test -mod=readonly -tags=integration ./internal/coreapp \
  -run 'TestNativeSnapshotMovesServicesContextsAndPackagesBetweenOfflineInstallations|TestNativeCoreSnapshotJobsRecoverAcrossActualProcessCrashes' \
  -count=1 -v -timeout=20m
```

### Requirement: 导出文件默认按 Work 名称命名

**Identifier:** WSNAP-FILENAME-001

Core 快照下载、托管浏览器工作台、独立 Desktop 和 CLI 默认导出 SHALL 使用安全处理后的源 Work 名称直接追加 `.work`，不默认使用 Work ID、snapshot ID 或固定的 `snapshot.work`。名称已有 `.work` 结尾时 SHALL 仍直接追加，不去重扩展名，不自动增加时间戳或编号。

文件名转换 SHALL 保留中文、正常空格和其他可用字符，将 `< > : " / \ | ? *` 及控制字符逐个替换为 `_`，去除名称尾部的点与空格；遇到 Windows 保留设备名 SHALL 在名称前加 `_`；处理后为空 SHALL 以 `work` 为基础名。此转换只作用于导出文件名，不修改 Work 名称或包内 `sourceName`。

HTTP 下载响应 SHALL 提供能正确表示中文等 Unicode 名称的附件文件名；名称中的路径分隔符、引号和换行不得成为路径、额外响应头或错误的响应头参数。浏览器 SHALL 使用响应提供的建议名称，最终路径与重名处理由浏览器下载设置决定。显式指定本地输出路径时 SHALL 使用用户指定值，继续遵守现有路径校验、完整包校验与无覆盖发布要求。

同一快照重试下载 SHALL 继续使用该源 Work 名称派生的建议文件名，保持原包内容、digest 与 snapshot 身份；保留期内源 Work 已删除的快照仍 SHALL 按原所有权与有效期规则可下载。

#### Scenario: 各入口使用可识别的名称
- **WHEN** 用户通过 Core、托管浏览器工作台、独立 Desktop 或未指定 `--output` 的 CLI 导出名为 `我的项目 Demo` 的 Work
- **THEN** 建议或默认文件名为 `我的项目 Demo.work`，不使用内部 ID

#### Scenario: 转换文件名特殊字符
- **WHEN** Work 名称为 `研发/实验:1`
- **THEN** 默认文件名为 `研发_实验_1.work`，原 Work 名称与包内源名称保持原值

#### Scenario: 处理尾部点空格与保留名
- **WHEN** Work 名称分别为 `项目. `、`CON` 或 `...`
- **THEN** 默认文件名分别为 `项目.work`、`_CON.work` 或 `work.work`

#### Scenario: 直接追加扩展名
- **WHEN** Work 名称为 `demo.work`
- **THEN** 默认文件名为 `demo.work.work`

#### Scenario: 下载名称不破坏响应头
- **WHEN** Work 名称包含中文、引号或换行
- **THEN** 下载响应仍是合法的附件响应，中文保留，非法字符安全转换，不产生额外响应头或路径

#### Scenario: 重新下载原快照
- **WHEN** 用户在保留期内重新下载原快照，包括源 Work 已删除的情况
- **THEN** 建议名称保持一致，返回原快照字节和 digest，不重新 Export

### Requirement: 压缩导出沿用快照事务和恢复边界

**Identifier:** WSNAP-COMPRESSION-001

新导出 SHALL 在既有已停止与独占快照条件下捕获完整内容，为 V2 确定实际存储编码和长度，完整生成并重验包后才发布 succeeded。原始与压缩暂存及最终包 SHALL 属于同一个已有导出任务和所属安装，沿用既有期限、锁、发布、幂等与清理规则；不能在包未完成时宣称可下载。

压缩/解码的取消、I/O 错误、磁盘不足或完整性失败 SHALL 经现有 Operation 明确失败；未发布资源只按确切归属清理，未知清理继续占用原 gate。重启恢复 SHALL 验证完整已落盘 V1/V2 文件，或将未完成任务中断清理，不通过重新压缩重放旧任务。新格式导入仍静态还原原始内容并原子发布 stopped Work；显式 Start 才恢复执行。

#### Scenario: 压缩或封装中断
- **WHEN** 在压缩候选或最终包写入期间取消、磁盘失败或 Core 崩溃
- **THEN** 不出现成功半包，源 Work 内容不变；原任务失败或按既有 journal 恢复，并清理确切所属暂存或保留可查询的 cleanup-pending

#### Scenario: 发布后响应丢失
- **WHEN** V2 包已经完整验证并持久发布，但响应未到达调用方
- **THEN** 同键查询返回同一 snapshot/Operation/包字节，下载不重新采集或压缩

#### Scenario: 压缩包离线搬迁
- **WHEN** V2 在来源镜像和包 registry 不可达、目标平台与模型要求满足的隔离安装间导入
- **THEN** 完整恢复固定镜像、两个卷、配置与包闭包和保留历史，发布 stopped Work；显式 Start 后按原行为使用，再次导出仍有完整闭包
