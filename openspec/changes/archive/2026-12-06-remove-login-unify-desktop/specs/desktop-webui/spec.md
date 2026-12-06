# Spec Delta

## ADDED Requirements

### Requirement: 独立 Desktop 连接与目标恢复完整闭环

**Identifier:** DWUI-001

独立 Desktop SHALL 免登录连接已获准的 Core，展示当前地址、Core 可达性、Runtime 及分别可用的能力。未连接时提供连接、切换目标、独立默认地址偏好和本地 Inspect。有效默认偏好只影响下一次启动。切换 Core 关停旧观察和内容许可，清理归属旧目标的缓存和草稿，已知 Operation 保持按 Core/所有者隔离。暂时网络失败保留最后确认事实，并支持只读恢复。

#### Scenario: 配置目标并恢复
- **WHEN** 独立 Desktop 尚未连接或 Core 暂时不可达
- **THEN** 用户可修改目标、读取偏好并检查本地 .work。重连后读取真实可用性，未完成的旧响应不改变新目标，不自动提交业务动作

#### Scenario: 已有安装直接打开
- **WHEN** 授权用户打开正常 Desktop 地址且 Core 可用
- **THEN** 在核验当前连接后直接进入 Works，已知原任务仍可查询，不提示输入账号密码

#### Scenario: Core 可达但 Runtime 失败
- **WHEN** 已连接 Core 而 Runtime 或部分能力尚不可用
- **THEN** 分别显示 Core 可达和实际依赖原因。连接偏好和离线检查仍可用

#### Scenario: 偏好保存时当前目标稳定
- **WHEN** 当前连接 A，用户保存合法 HTTP(S) origin B 为默认地址后重启
- **THEN** 当前仍为 A。新启动按既有参数优先级使用 B。损坏偏好给出真实失败，不静默回退

#### Scenario: 协议与目标变化
- **WHEN** 从 HTTPS A 显式切换到同主机和端口的 HTTP 目标，或连接受控远程转发
- **THEN** 重新确认实际 origin 和准入。不复用源内容缓存、派生访问或草稿，来源校验保持

#### Scenario: 写入结果未知
- **WHEN** 保存默认地址的结果丢失
- **THEN** 明确未确认并读取原记录核对，不重发保存、不切换当前 Core

### Requirement: 普通入口自动建立浏览器上下文

**Identifier:** DWUI-014

新浏览器、清 Cookie、刷新、旧启动书签和 Desktop 重启 SHALL 由普通地址自动建立上下文。首读沿用中性启动画面与十秒期限。未确认时提供只读重试；区分本地 Desktop 断开、Core 不可达和准备不足。CSRF 刷新只恢复普通上下文，新操作仍需明确提交。旧早期链接中的 ticket 不产生授权。

#### Scenario: 浏览器上下文恢复
- **WHEN** 浏览器 Cookie 被清除，随后在授权入口刷新
- **THEN** 自动建立独立新上下文，按当前 Core 事实返回 Works、模型配置或连接恢复，旧响应不复用暂存或覆盖新页面

#### Scenario: 普通入口失败与只读恢复
- **WHEN** 初始化超时、Cookie 无法保留或浏览器带旧 ticket
- **THEN** 显示实际读取或 Cookie 问题，旧片段不授予权限，提供可执行恢复

#### Scenario: CSRF 拒绝与旧读取
- **WHEN** 当前 mutation 的 CSRF 无效，且上一目标的读取延迟返回
- **THEN** 新上下文可自动创建，业务操作只在用户再次提交时发生，旧数据也不能覆盖新目标

## MODIFIED Requirements

### Requirement: 完整 Work 包可以本地检查和原子导入

**Identifier:** DWUI-008

用户 SHALL 能选择 `.work` 在本地完整 Inspect，Core 不可达时仍可使用、不执行包内代码；导入弹窗 SHALL 用简洁的文件、状态和私有内容提醒呈现结果，允许检查后直接关闭。上传与检查 SHALL 流式处理并遵守现有 `.work` 格式、完整校验及容量限制，不将整个包放进浏览器/CLI 内存。

Import SHALL 复用检查后的同一包，提交前校验仍一致；名称留空真正省略，显式冲突定位名称字段；目标权限与模型兼容由 Core 校验。上传不虚构 Operation；接受后保留原 ID，发布前/失败时无半成品 Work。成功展示最终名称与 Imported · Not started，关联的新 Work ID 保留于已有对象与任务记录，并提供显式 Start and open 和仅查看/暂不启动入口。不自动运行 Service 或包代码。取消未提交传输可清理本地暂存；取消观察不撤销已接受 Import。

同一本地浏览器上下文从离线检查恢复同一 Core 连接时，SHALL 保留已完整检查且未提交的本地包和传输身份。导入仍须用户显式确认且由目标 Core 重新检查。切换 Core、浏览器上下文失效或取消 Inspect 按原规则释放所属暂存。

用户关闭未提交检查、替换所选包或取消仍在进行的本地检查时，SHALL 中止相应本地传输/观察并请求释放原暂存；晚到的进度和结果不得重新打开旧检查或覆盖新包。删除确认成功或已不存在后才显示清理完成，失败时保留可定位的清理信息与显式重试入口，不能以隐藏弹窗代替清理。为同一 Core 恢复连接而暂离检查不属于放弃该包。Import 提交中、接受响应未知及已接受后 SHALL 保留该次身份及恢复信息，不按未提交检查重新提交、替换或取消远端操作；关闭仅停止本地观察。

Start and open SHALL 只在用户于导入成功后明确选择时提交 Start，并在真实 Work 及能力确认后打开；导入成功、详情关闭、状态查询或查看控制信息都不能自动启动外来包。启动失败/未知保留导入成功事实、原 Start 身份及安全恢复，不重复 Import。

本地 Inspect 结果 SHALL 保留来自已验证包的 `sourceName` 字段，用于适用时的自动改名前后名称说明；该字段不改变包格式、校验或导入执行。

Import 名称字段 SHALL 在提交前说明：留空使用包内源名称，名称不可用时由 Core 自动添加唯一后缀；显式名称须可用。客户端不得依据列表预测或提前承诺具体后缀。受理后 SHALL 使用现有接受响应的最终 `name` 显示本次导入目标名称；只有未显式指定名称且 Core 最终名称与已确认源名称不同，才能说明自动改名并显示原名称和实际名称。用户显式选择不同名称不应被描述为 Core 因重名自动改名。

显式名称冲突 SHALL 在名称字段旁给出换名或主动留空的所选界面语言的提示，保留名称、已检查包及其他输入；不得自动清空、修改名称或重新发送 Import。修改和后续提交仍遵守既有 transfer 准入、未知结果保护与用户显式提交规则。

实际名称 SHALL 与状态一起准确表达：接受时为已选定的导入名称及准备中，只有 Operation 确认成功才称为导入完成。失败、响应丢失或恢复后尚无名称时不猜测名称或成功；可沿现有接受记录和 Work 读取显示已确认名称，不新增恢复接口或持久状态。

导入弹窗 SHALL 依照已确认原型，在同一操作上下文中依次呈现选择文件、上传和检查、名称输入、显式 Import、真实进度及成功/失败，不增加必经步骤。检查的原始 JSON SHALL 完全从弹窗移除，包括折叠内容；“Find an original Import task” SHALL 从该弹窗移除，不新增必经的 Import List。原 Operation/transfer 身份和既有恢复能力仍按本需求保留。

检查成功后名称输入框首次出现时 SHALL 自动聚焦，后续状态刷新 SHALL 保留用户输入，且不得重复抢占用户已移动的焦点。显示可量化的传输进度时 SHALL 使用易读的 MB/GB 等适当单位，仅在已知且可信的已完成量及总量存在时展示百分比；未知量显示真实阶段及不可量化的等待，不伪造百分比或将传输完成表述为导入成功。成功 SHALL 以 Core Operation 的实际 succeeded 状态为准。

#### Scenario: 离线检查后关闭
- **WHEN** Core 不可达时用户选择合法或损坏的本地包
- **THEN** 本地分别显示简洁的验证结果或具体校验失败，不展示 JSON，不连接 Core 或执行内容，关闭后清理暂存

#### Scenario: 自动名称和显式冲突
- **WHEN** 导入同名包时分别留空名称或显式填入冲突名称
- **THEN** 前者由 Core 选择名称，受理后显示实际名称及适用的自动改名说明；后者保持表单并在名称字段旁提示冲突，均不覆盖旧 Work

#### Scenario: 导入完成或失败
- **WHEN** 已接受 Import 进入终态
- **THEN** 成功才显示 stopped 新 Work，失败保留 Operation 和原因，均不自动 Start

#### Scenario: 留空名称并由 Core 自动改名
- **WHEN** 包内源名称为“笔记”，用户留空名称，Core 因现有占用返回实际名称“笔记-3”
- **THEN** 提交前只说明自动后缀规则；接受后显示“笔记”与“笔记-3”的自动改名事实，不猜测“-2”，不提前宣布导入完成

#### Scenario: 显式名称冲突后保留检查与输入
- **WHEN** 用户显式指定的名称冲突，随后自行选择另一名称或留空
- **THEN** 冲突紧邻名称字段，原检查和输入保留；仅在既有准入允许且用户再次明确提交时执行 Import，不自动改名、重复上传或发送

#### Scenario: Import 请求返回前修改名称
- **WHEN** 用户提交显式名称 A 后在响应返回前改为其他名称或主动留空，随后 Core 返回 A 的名称冲突
- **THEN** 说明原请求使用的 A 被拒绝，保留当前输入与已检查包，不把当前字段标为无效，不自动清空、改名或发送；名称比较与实际提交一样忽略首尾空白

#### Scenario: 显式新名称不误报自动改名
- **WHEN** 用户明确将源名称“笔记”改为可用的“研究笔记”，Core 接受该名称
- **THEN** 显示实际导入目标为“研究笔记”，不声称 Core 因名称冲突自动改名

#### Scenario: 名称与受理失败恢复分开
- **WHEN** Import 已接受但仍在准备、随后失败，或恢复查询尚未取得实际名称
- **THEN** 已确认名称只作为该次目标名称显示，状态保持真实；失败不显示导入完成，未确认名称不从源名称或列表推测，不产生新的 Import 请求

#### Scenario: 匿名检查后登录同一 Core
- **WHEN** 用户在 Core 不可达时完成本地检查，随后原 Core 恢复连接
- **THEN** 可继续检查并显式导入原包，无须重新选择或上传到本地 Desktop

#### Scenario: 登录失败或切换 Core
- **WHEN** 检查后原 Core 仍不可达，或用户切换到新的 Core
- **THEN** 前者保持原检查，后者清理旧目标的派生状态且不自动提交

#### Scenario: 检查期间取消或连续换包
- **WHEN** 检查正在传输时用户取消，或选中另一个包替换旧检查
- **THEN** 原本地传输/观察停止，原暂存被请求删除，旧响应不回填；新检查仅使用自己的 transfer ID 和结果

#### Scenario: 暂存清理失败
- **WHEN** 用户放弃未提交检查，但删除请求失败或响应丢失
- **THEN** 保留旧 transfer ID 的清理提示及显式重试入口，不宣称磁盘已释放，不影响其他 Work 或删除 Core 快照

#### Scenario: 导入接受后关闭观察
- **WHEN** 已提交 Import 的响应未知或已取得 Operation ID，用户关闭检查或操作弹窗
- **THEN** 保留该次导入及恢复身份，只停止本地观察，不调用远端取消、不发第二次 Import，也不以重新选择包替代核对原结果

#### Scenario: 导入后由用户选择启动并打开
- **WHEN** Import 已成功发布 stopped Work，用户先仅查看，随后明确 Start and open
- **THEN** 仅查看不运行任何包代码；显式选择后 Start 一次，确认可用才打开原新 Work，没有第二次 Import

#### Scenario: 名称输入保持原有路径并首次聚焦
- **WHEN** 用户选择文件并完成检查
- **THEN** 同一弹窗显示 WorkName 输入并自动聚焦，用户仍显式点击 Import；进度刷新保留已输入内容并不重复抢占焦点

#### Scenario: 不展示原始 JSON 或原任务查找入口
- **WHEN** 用户检查、提交或观察一次导入
- **THEN** 弹窗不显示原始检查 JSON 或其折叠入口，不显示 Find an original Import task，也不要求进入 Import List

#### Scenario: 真实进度和结果
- **WHEN** 已知传输字节或进入无法量化的检查、转交、恢复阶段
- **THEN** 已知量以易读单位及可验证的百分比呈现，未知量只显示真实阶段；只有 Operation succeeded 才显示导入成功

### Requirement: 统一服务端提供完整远程工作台

**Identifier:** DWUI-HOSTED-001

统一应用 SHALL 提供经私有安装的受控入口可在本机或另一台电脑浏览器使用的完整工作台，不要求该电脑安装 CLI/Docker、设置代理/DNS/hosts 或使用本机启动票据。托管模式 SHALL 复用既有 Work、Service、Files、Chat、模型/Thinking/图片、设置、包、导入导出和原 ID 恢复能力；页面绑定所属 Core，不提供修改服务器实例所属 Core 或读取宿主 CLI 凭证的入口。

托管 Service SHALL 使用当前 ControlPlane origin 的 `/services/<workId>/<serviceId>/<port>/` 路径入口，遵守 browser-service-access 的同源可信应用、动态前缀及服务端响应 Cookie 分区约束。Service 说明 SHALL 明确：应用与工作台同源，脚本可能以当前用户身份访问平台页面/API；任意根路径硬编码、document.cookie/Cookie Store 与服务端 Cookie 同步不在透明兼容保证内。CLI 本机 Service 模式保持自己的独立来源契约，不成为托管回退。

托管请求使用稳定的安装所有者。暂存、缓存、下载交付和 Service 访问与普通浏览器上下文隔离。已知操作按安装和所有者恢复。托管 Inspect 使用当前上下文私有暂存，独立 Desktop 继续支持 Core 不可达时本地检查。

其他 DWUI 业务条款中的“本地/CLI 传输资源”在托管模式 SHALL 对应会话私有服务器资源，并保持原容量、流式进度、条件写入、取消、未知结果与清理语义；不得把上传换成服务器任意路径或绕过 Core。浏览器关闭、导航和断线不改变远端 Work/Run/Operation 生命周期。

托管浏览器的 API、事件流、文件上传/下载、图片、包和 Service SHALL 全部使用 ControlPlane 17891；只有后端连接 Core 17871。Service 的 entryUrl/basePath SHALL 携带完整目标路径，不从 origin 根重建。预览、复制、独立打开、深链接刷新和错误恢复 SHALL 使用同一已授权目标；切换 Work/Service/端口后的晚响应不得覆盖当前入口，单纯布局改变不得重建 iframe。

#### Scenario: 远程完成完整工作流
- **WHEN** 用户使用另一台电脑的浏览器经已授权转发打开托管 Desktop
- **THEN** 可以创建 Work、收到模型回复、访问受支持的路径入口 Service、使用 Files、修改配置并完成 Stop/Export/Inspect/Import/Start，Service 兼容限制明确可见，不出现客户端 localhost 或 desktop open 前置步骤

#### Scenario: 两账号并发使用
- **WHEN** 两个独立浏览器上下文同时使用 Service、Chat、Files 与传输
- **THEN** 托管暂存与 Service Cookie 保持独立，失效、切换及晚响应不影响另一上下文

#### Scenario: 会话失效和未知修改恢复
- **WHEN** 原 Run/Operation 观察中断或普通浏览器上下文失效，随后经同一入口重新连接
- **THEN** 旧内容连接失效，按原身份及 ID 核对，不自动重发 prompt、导入、包安装或文件修改

#### Scenario: 托管与本机客户端并存
- **WHEN** 同一 Core 同时被托管浏览器和原生 piwork-cli desktop 使用
- **THEN** 两种入口分别建立浏览器上下文。服务器网页不读写 CLI 地址偏好、本机 open 状态或本地 Inspect 暂存

#### Scenario: 多 Service 同端口独立寻址
- **WHEN** 同一用户同时打开两个 Work 的 Service，再刷新其中一个深层页面或独立打开
- **THEN** 均只请求 17891，各自路径携带正确目标，平台只读核验当前身份，不依赖最后打开的应用、其他标签页 Cookie 或 Referer 猜测路由

#### Scenario: 只有浏览器端口可达
- **WHEN** 远程浏览器仅获准转发 UI 端口，而 Core 业务及容器端口从浏览器不可达
- **THEN** 托管完整工作流仍可完成，网络记录无浏览器直连 Core、旧池端口或容器 IP

### Requirement: 导出与下载保持显式阶段及原快照恢复

**Identifier:** DWUI-009

Export SHALL 按 DUL-009 清楚呈现停止（需要时）、生成、传输校验与浏览器下载的真实阶段；一次明确的 Export current Work and download 可授权连续执行后续必要步骤，不要求每阶段额外点击。仅 desired/observed 均 stopped 且无已知冲突时可提交，最终准入以 Core 为准；只有用户在明确影响确认中选择 Stop and export 后才可提交 Stop 并继续；普通导出入口或旧快照查看不能隐式 Stop，Export 不暗中 Apply、另行取消 Run 或启动 Work。接受后保留 Operation/snapshot ID，成功且完整校验后可下载。完整 `.work` 使用既有快照格式，包含 workspace 及格式定义的其他持久内容，文件浏览下载不能替代它。

下载 SHALL 复用原 snapshot，流式传输、核验长度/hash，失败不能显示保存完成；过期明确提示用户重新发起 Export，不静默创建快照。SHALL 提供按 snapshot ID 找回下载。浏览器下载动作仅能确认发起时显示 Download started，不宣称实际落盘完成；敏感包提醒在下载前可见。临时空间不足必须可见且不删除 Core 已生成快照。

从 Work 进入导出 SHALL 始终保留显式“导出当前内容”的新尝试入口，不能被已有成功快照遮蔽；新尝试使用自己的提交身份。旧快照下载 SHALL 在所属 Work 的独立恢复上下文与新导出分开标识，显示可靠取得的 ID、状态、大小与过期信息，不将旧快照列表塞回导出进度 Details；无可靠生成时间时不伪造时间，不称为当前最新内容。按 snapshot ID 或某个导出 Operation 打开时 SHALL 精确使用原 snapshot，不能再按 Work 随意选另一份；新导出后续下载只能使用本次 acceptance 对应的 snapshot。

一次交付意图 SHALL 绑定发起时有效 Core、用户、本地授权、Work 及原操作/快照/传输，页面内导航或收起面板不取消该意图。同一意图在未被用户手动暂停、snapshot 成功并经 CLI 完整验证且原 transfer ready 后最多自动发起一次浏览器内容下载；重复状态、晚 POST 与只读恢复不得重复触发。浏览器可能拦截或由用户取消保存，界面 SHALL 保留同一已验证 transfer 的显式 Save file / Download again，不重新打包。

未知 Export/下载准备结果 SHALL 先查询原对象，不重放 POST 或生成新意图；无可查原身份时说明恢复限制。停止失败/未知、实际尚未停止、快照失败/过期、完整性校验失败或身份失效均阻止继续交付。切换 Core 或本地上下文失效撤销旧自动交付；重新连接或重载页面只能查询已知原结果并由用户显式继续下载，不恢复未保存的自动交付意图。此行为不构成持久后台队列或跨页面卸载/进程续传。

用户对导出流程明确 Pause 时 SHALL 暂停尚未开始的下一阶段和自动内容交付；已经接受的远端操作不被取消，晚结果可按原身份记录但不推进。Check status/Check transfer SHALL 仅核对原结果，不解除手动 Pause；只有明确 Resume 并核对原结果后，仍有效的意图才可继续尚未提交的下一阶段或单次交付，不重放原未知修改。关闭进度不是 Pause。

本变更交付验证 SHALL 使用真实Docker Engine、Core、Agent及匹配helper完成停止、快照生成、完整校验、真实浏览器下载、本地Inspect、Import为stopped及用户显式Start；以实际字节/hash、原Operation/snapshot/transfer、请求次数、权限撤销和限定安装清理作为证据，不以合成Core响应替代真实链路。

#### Scenario: 真实Docker导出导入闭环
- **WHEN** 在独立真实Core安装中创建合成Work数据并由Desktop完成停止、导出、下载、检查、导入和显式启动
- **THEN** 实际Docker Agent/helper参与执行，下载包与原snapshot的长度/hash一致，Import后未自动启动且显式Start后数据逐字节一致，原ID及单次提交/交付可核验；撤销测试权限后旧访问被真实服务端拒绝，清理仅作用于本次installation ID

#### Scenario: 运行中请求导出
- **WHEN** Work ready 或 stopping 时用户进入 Export
- **THEN** running 状态提供目标和 Run/Service/文件影响明确的 Stop and export 确认；确认前无 Stop/Export，确认后只 Stop 一次并待真实停止再导出。已在 stopping 时说明等待原停止，未确认前无 Export，不重复 Stop

#### Scenario: 状态显示停止但 Core 拒绝
- **WHEN** Core 发现实际写入者或快照锁而拒绝 Export
- **THEN** 显示安全原因和恢复入口，不提供半成品下载

#### Scenario: 下载断开或过期
- **WHEN** 下载失败后用户重试，或快照已过期
- **THEN** 有效快照使用原 ID；过期显示明确原因，需要用户重新 Export，不自动重做

#### Scenario: 停止态一次导出并发起下载
- **WHEN** 用户在已确认 stopped Work 显式导出当前内容，原 Operation/snapshot 成功且 CLI transfer 完整验证 ready
- **THEN** 同一进度上下文衔接生成和校验后发起一次浏览器下载，没有必经 View package/再次 Download；保留实际阶段、隐私提醒和手动保存入口；原 ID 在内部保留并可于所属独立恢复上下文核对，不显示在仅进度 Details

#### Scenario: 停止并导出的失败不越过前置条件
- **WHEN** 用户确认 Stop and export 后停止失败、未知或 Work 尚未确认停止
- **THEN** 保留原停止操作与导出目标，显示对应安全恢复，没有 Export 或半成品下载；只读确认恢复后才允许沿已授权目标继续

#### Scenario: 导出最新内容与下载旧快照分开
- **WHEN** Work 曾导出后又被用户修改并再次停止，且已知两份快照
- **THEN** 显式新导出仍可用且绑定新 snapshot；按旧 ID 打开只下载该旧快照，数组顺序变化不替换目标

#### Scenario: 关闭进度仍完成原交付
- **WHEN** 用户发起导出/下载后关闭面板并在同一有效身份内浏览另一 Work，原 transfer ready
- **THEN** 保留原目标归属且最多一次发起原文件下载，不弹回旧详情、不替换新 Work 内容；可见通知指明原 Work 与下载发起事实

#### Scenario: 准备响应丢失后恢复交付
- **WHEN** 原下载准备 POST 响应丢失，随后 Check transfer 确认原 transfer ready
- **THEN** 只查询原 transfer；仍有效、未手动暂停且未消费的当前页面交付意图发起一次下载，已发起则不重复，没有新 Export/准备 POST

#### Scenario: 切换身份或重载不自动交付
- **WHEN** 下载准备期间注销/切换 Core或账号/失去本地授权，或页面重载
- **THEN** 旧自动交付失效，晚结果不下载也不进入新身份；同身份重新授权后可显式查询/下载原结果，不假称续传或落盘

#### Scenario: 自动下载被浏览器拦截
- **WHEN** 已验证包的自动浏览器下载未被浏览器接纳或用户未保存
- **THEN** 保留明确手动 Save file / Download again 入口及原 transfer，不重新生成或重新准备，不把 Download started 写成保存完成

#### Scenario: 手动暂停门控后续导出交付
- **WHEN** 用户 Pause 原导出观察后原 snapshot/transfer 的晚结果变为 ready，随后先 Check 再 Resume
- **THEN** Pause 和 Check 期间只记录/核对原事实，不发新的阶段 POST/content；明确 Resume 核对后才沿仍有效的原授权意图继续，已提交或已消费阶段不重复

#### Scenario: 进度 Details 不承载技术诊断
- **WHEN** 用户从当前导出打开Details或再次打开已收起进度
- **THEN** 显示同一非模态进度、真实阶段与必要控制，不显示技术ID/旧快照/诊断卡；私有包提醒仍在交付前可见，原身份仍可在独立所属恢复上下文核对

### Requirement: 主流程的异步动作提供即时且归属明确的反馈

**Identifier:** DWUI-011

Desktop SHALL 采用 UIL-PENDING-001 的统一局部三点，并在有效动作开始后的首个可绘制机会、请求结果尚未返回时，在原控件、对象状态位或所属任务详情表达动作、目标对象及正在读取/提交/上传/验证的所选界面语言状态；固定图标槽中的等待 SHALL 提供可访问状态说明，适用时可通过提示或按需详情查看文字，仅禁用按钮或改变颜色不构成等待反馈。按钮、表单、列表行、模块或传输区 SHALL 在原上下文呈现状态，等待区域提供适当的 busy 语义。快速完成不得人为延迟；最终页面、对象状态或成功提示可直接成为完成反馈。普通菜单、搜索、选择、复制及无需读取的导航 SHALL 不被强制添加加载或 toast。

覆盖入口 SHALL 至少包括下表，鼠标、键盘提交、文件选择和深链接遵守同样规则；后台定时读取不能冒充用户刚发起的检查。

| 入口组 | 必须覆盖的动作 |
| --- | --- |
| 连接与身份 | Connect to Core、Switch Core、Check connection/readiness、重试 Works 读取 |
| Work | Create、Start、Stop、Retry、Delete、Open、Check status、进入 Settings/深链接 |
| Work 模块 | Services/Files 读取与刷新、路径导航、Session 列表读取/创建/切换、Run 提交/取消/恢复 |
| Service | Start/Stop/Restart/Retry/Remove、详情及日志读取/刷新；浏览器入口按 BSA-005 |
| Files | 文本读取/保存/重读、上传/覆盖、建目录、Rename/Move/Copy/Delete、下载发起 |
| Settings | Save/Refresh/Apply、Skills 副本刷新、catalog 检查、AGENTS/JSON 文件读取、Pi Package 五种来源安装/更新/移除 |
| Work 包与恢复 | Inspect/Import、Export 准备、Download 准备/验证、原 transfer 查询与清理、所属任务的 Operation/snapshot 查询、已完成任务提示关闭或本地记录移除 |

收到原 Operation acceptance SHALL 在所属原控件或状态位立即表达对象及 Accepted，并使原 ID 在所属任务详情中可按需查看和复制，不能等待后续 Work、列表、日志或配置读取才表达。收到原 Run acceptance SHALL 在对应消息或 Run 的原上下文立即表达对象与受理状态，原 Run ID 在该 Run 的详情可按需查看，不为显示技术 ID 插入挤压聊天输入区的普通反馈块。执行状态 SHALL 依据真实 state/phase；不同动作不统一伪装成 Preparing，缺细阶段时显示该对象操作正在进行且保留原值。观察终态后 SHALL 提供所属对象的结果或返回/刷新入口，不把 succeeded 等同于另一能力已经 Ready、loaded 或浏览器已落盘。

同步修改已确认时 SHALL 立即保留并展示确认事实；需要关联读取时另行显示 Refreshing/Verifying，读取失败只说明当前数据未确认，保留原结果及只读恢复入口。没有可靠确认的修改 SHALL 区分明确拒绝与结果未知，保留输入和已有对象身份，禁止自动重发。手动检查成功且内容未变化时 SHALL 更新检查时间或显示此次已确认，失败不得使用成功图标/措辞。

普通导航和首屏读取 SHALL 立即建立目标页面的稳定外壳，使用稳定内容框架及贴合结构的首读骨架或原控件固定槽三点，并以可访问名称和 busy 语义表达等待，不插入统一检查条或重复的普通 Loading 行。仅有本次授权身份下确认的旧数据才可先显示，并标明取得时间与正在更新；未确认数据不显示为空集合。并行模块读取 SHALL 独立收敛，不因某一模块失败而把整个 Work 退回检查页面。正常背景更新不抢焦点、不滚动或逐次播报。

覆盖 SHALL 同时包括本地/托管初始壳和上下文检查、初次/手动Core连接检查、Session模型与Thinking读取/自动保存、Slash资源目录、图片草稿检查/历史图片、Chat Activity、默认Core偏好和About读取等独立状态。每次真实Core连接检查 SHALL 有可见的检查中及结束/错误状态并对同目标去重；文案为连接或检查Core，不表示Desktop会启动Core。检查失败转为准确恢复提示，不因此新增持续探测或自动进入行为。后台静默读取不逐次闪动，Files/Chat/Service的独立收敛、既有iframe及阅读锚点保持。

#### Scenario: 请求尚未返回的创建与启动
- **WHEN** 用户提交 Create Work 或 Start Work，请求被延迟
- **THEN** 原表单/Work 行在响应前显示提交动作和目标，重复入口不可再次提交，其他合法导航可用；接受后显示原 Operation，不预告 Ready

#### Scenario: 接受后关联读取缓慢
- **WHEN** Start/Stop/Delete/Apply/Package/Import/Export 已返回原 Operation ID，后续读取缓慢或失败
- **THEN** Accepted 已可见且原 ID 可按需查看，读取独立呈现，不隐藏 acceptance、不宣称操作失败、不发第二次修改

#### Scenario: 读取不是空数据
- **WHEN** 用户打开 Work、Files、Settings、Session 或日志且请求尚未返回
- **THEN** 目标与读取状态可见，旧内容标记为最后已知，未确认列表不写成空集合/零计数；成功空集合、404 和读取失败各有不同的下一步

#### Scenario: Run 提交与请求取消
- **WHEN** 用户 Send 或 Cancel run，接受响应被延迟
- **THEN** 对应输入/Run 上显示 Submitting message 或 Requesting cancellation，保留草稿/原 Run；接受后显示真实 Run 状态，取消与成功竞争以真实终态为准

#### Scenario: 保存确认与读回分离
- **WHEN** 文件 PUT 或配置保存已被可靠确认，随后版本/配置读取失败
- **THEN** 已确认写入事实保留，界面明确版本/当前配置未确认，草稿和新编辑不丢失；不重复写入、不以旧时间授权下一次覆盖、不暗中 Apply

#### Scenario: 未变化的检查与快速完成
- **WHEN** 手动查询成功但返回相同状态，或请求立即完成
- **THEN** 查询确认时间/简短结果可辨，快速完成不增加人为等待；菜单与复制继续使用既有即时结果

#### Scenario: 自动Core检查有可辨结果
- **WHEN** 页面已完成浏览器会话检查，正在首次查询Core而请求尚未完成
- **THEN** Core连接区显示正在检查及三点，不能提前显示确定Connected；成功/错误后结束该等待，离线和Runtime未就绪分别说明，检查动作不声称由 Desktop 启动 Core；确认 Core 正在恢复时按实际状态显示启动中

#### Scenario: 通用动作之外的等待不遗漏
- **WHEN** 响应设置自动保存、图片读取、Activity执行、默认Core偏好或About请求尚未确认
- **THEN** 各自原对象显示统一三点及真实阶段，完成/失败后停止；现有内容、iframe、草稿和阅读位置保持，不为此改写业务状态或重复发请求

#### Scenario: Works 首次读取使用稳定骨架
- **WHEN** 目标已确认为 Works、当前身份下的列表尚未确认，初次 Core 检查或 Works 读取正在进行
- **THEN** SHALL 立即显示对应列表结构的骨架及可访问加载状态，可用低对比渐变且减少动态效果时为静态，不呈现空白框或已确认零条；保留所属 Core 检查三点。成功空集合及实际错误后骨架结束，有旧列表刷新时不替换旧正文，减少动态效果下保持可辨

#### Scenario: Works 初次错误不重复提示
- **WHEN** 未确认列表的初次读取失败，随后用户重试
- **THEN** SHALL 仅在中间错误态显示纯文本原因和 Retry loading，不再重复顶部黄色刷新警告；重试在原刷新槽显示局部三点并防重，终态停止。已有确认列表（包括确认空集合）的刷新失败仍保留对应错误反馈，不抹掉正文或恢复方向

#### Scenario: 导出明细长身份仍可读
- **WHEN** Starting export 的 Details 展开且 Stop/Export Operation、Snapshot 身份较长，用户处于宽屏或360px窄屏
- **THEN** SHALL 保留完整身份、原链接和状态，值列宽度与行高随内容适配，长token安全换行且不互相重叠或遮盖后续行；默认按需披露及停止/导出/暂停/Hide/Pending语义不变

#### Scenario: Session选择器紧凑且选中状态独立
- **WHEN** 用户在当前Work打开Sessions，列表包含短名称、长token或正在运行的已选Session
- **THEN** SHALL 使用局部Popover呈现，顶部New session与列表有明确间隔且不抢占选择层级；行高可随完整名称增长，状态不挤压名称、选中勾不被Run徽标替代，宽/360px及短视口不发生横向溢出或焦点遮挡

#### Scenario: Session样式调整保留原交互与恢复
- **WHEN** 用户用鼠标或键盘切换Session、创建新Session、关闭选择器，或会话列表加载/失败/空集合
- **THEN** SHALL 保留当前Work作用域、原只读/创建请求及等待/unknown防重、Run不因切换停止；Arrow/Home/End只移焦点、Enter执行原选择、Escape恢复可用原触发点，读取锁暂不可用时沿用安全焦点回退；打开时优先聚焦并显示当前选中项；头部关闭保留而不重复footer Close，空/加载/失败保持区分与原恢复入口

#### Scenario: 原动作等待与旁边控件不位移
- **WHEN** 用户提交创建、保存、刷新或操作所属对象，请求被延迟并随后完成
- **THEN** 普通等待只在原按钮或原对象状态位呈现，触发器、邻近按钮、行和导航在前、中、后保持位置与大小；接受、真实结果和可恢复状态不被误报

#### Scenario: 提交与对象阶段各自原位
- **WHEN** 用户提交 Work 或 Service 控制且接受响应及后续状态分别延迟
- **THEN** 先在原触发控件表达提交，再在原对象状态表达已确认阶段；原 Operation ID 和详情可查，未确认状态不冒充成功，等待不新增挤压工作区的状态行

### Requirement: 生命周期观察与对象刷新独立收敛

**Identifier:** DWUI-017

Desktop SHALL 将原 Operation 状态查询、Work 元数据确认及必要的列表同步作为可分别成功或失败的只读步骤。自动观察、Check status、Operation 详情检查和恢复查询 SHALL 使用相同的结果处理规则；进行中的当前身份已知生命周期操作 SHALL 在列表与面板持续取得 Work 状态，而不是只在 Operation 终态后刷新。

Operation 达到 succeeded/failed/superseded 后，Desktop SHALL 继续完成所属 Work 的确认及必要列表同步；后续读取失败 SHALL 保留操作终态，显示 Work status not confirmed 或列表未确认及 Check status，不把读取失败改成操作失败，不丢失同步义务。读恢复成功后 SHALL 同时收敛状态和按钮；不得依赖用户整页刷新。手动查询先发现终态也 SHALL 触发同样同步。确认 deleted 的 Work 可经当前列表和既有对象读取缺失收敛，不把合法移除写成创建失败。

用户清空本地已完成操作历史时，Desktop SHALL 独立保留尚用于 Work/列表同步的原 Operation ID、已确认终态及其接受代次。移除历史展示 SHALL 不使已确认的原操作重新成为未决，不使 Work 永久停在 accepted 或保持错误的能力禁用。同步确认后 SHALL 依据匹配的终态解除对应接受意图并释放协调记录；旧代次的历史清理 SHALL 不解除新的控制目标或未知修改保护。

读取暂时失败 SHALL 有有界只读重试，耗尽后有显式恢复入口；鉴权失败显示当前连接或准入恢复，明确 404/410 停止该 ID 的无限观察并保留可读原因。一个对象查询缓慢 SHALL 不阻止其他对象更新。隐藏页面停止周期读取，返回可见页面时确认当前事实；关闭详情或离开 Work 不取消远端操作，Works 列表仍观察所属已知操作。暂停原 Operation 观察不得取消远端执行或暗中重提请求。

进入 Works 列表、从 Work 返回列表以及列表重新可见时 SHALL 主动执行一次去重的后台列表确认，不依赖本页是否已知生命周期 Operation。SHALL 提供轻量 Refresh Works 与最后可靠确认信息；刷新保留已有行和当前搜索，成功空集合与读取失败分开。后台刷新不产生成功流水、不触发业务控制，保持既有并发、排序、身份隔离和失败恢复边界，不承诺跨窗口实时推送或高频全量轮询。

#### Scenario: 列表看到执行中的状态变化
- **WHEN** 用户关闭 Create/Stop 的详情并留在 Works，原 Operation 仍在执行
- **THEN** 对应行持续取得 Work 状态，Preparing/Starting/停止目标及快捷动作可更新，没有只有详情才生效的补偿路径

#### Scenario: 终态确认后 Work 查询暂时失败
- **WHEN** 原 Stop 已查询为 succeeded，而 Work 或列表读回暂时返回网络错误/503
- **THEN** 保留 Stop 的成功事实，Work 显示最后确认状态与未确认提示，继续有界 GET 恢复；恢复成功后更新为确认停止，Stop POST 总数仍为一

#### Scenario: 手动检查先于自动轮询取得终态
- **WHEN** 用户 Check status/检查 Operation 先读到 succeeded，随后自动观察运行
- **THEN** Work 和必要列表同步仍执行，不能因操作已经终态跳过确认，按钮无需整页重载即可更新

#### Scenario: 清空历史后待同步的 Work 自动恢复
- **WHEN** 原 Start 已确认 succeeded，Work 或列表读回暂时失败，用户 Clear local records，随后读取确认 Work 为 Ready 且 desired=running
- **THEN** 历史展示可移除，但原 ID 和终态协调依据保留；Work 和必要列表确认后自动解除该次接受意图，状态及使用入口恢复，不继续显示 Start accepted，不要求重载或重提 Start，原 Start POST 总数仍为一；新的 Stop 意图及未知修改锁不受旧记录清理影响

#### Scenario: 独立失败、慢查询和重试耗尽
- **WHEN** Work A 的 Operation 查询成功但 Work 读取失败，或查询持续超时，Work B 可正常查询
- **THEN** A 的操作与对象确认分别表示；A 的查询仍在途时，资源允许的 B 按两秒活跃观察频率跨多个周期查询并发布最新状态，不等待 A 返回、超时或整轮完成，不能只证明首轮并发读取成功；同 ID 在途不重复派发、元数据最多四并发，A 的自动读取有界停止且 Check status 可继续查询原 ID，没有生命周期 POST 重试

#### Scenario: 隐藏、返回列表和暂停观察
- **WHEN** 用户隐藏页面、重新显示、关闭详情返回列表，或暂停后恢复原 Operation 观察
- **THEN** 可见后从原身份及 ID 确认事实，列表中仍可找回活动操作；暂停/关闭/恢复本身不重放业务修改或发送远端取消；已明确授权的导出意图可在用户 Resume、核对原结果并满足前置条件后，按 DWUI-009 继续尚未提交的下一阶段，不把它当成原未知 POST 的重试

#### Scenario: 缺失对象、读取失败与空列表
- **WHEN** 列表读取成功为空、列表读取失败，或原 Delete 操作仍可查而 Work 不再存在
- **THEN** 分别显示真实空态、保留旧列表及读取恢复、或原 Delete 进度；不得以读取失败制造零 Work 或丢失 Delete 身份

#### Scenario: 外部变更后返回列表
- **WHEN** 另一授权客户端新增/删除/停止 Work，而本页没有对应已知 Operation，用户返回 Works 或重新使列表可见
- **THEN** 发起一次合并列表查询并更新真实结果，保留搜索和可读旧内容；没有整页重载或生命周期 POST

#### Scenario: 列表刷新失败后重试
- **WHEN** 返回 Works 的列表读取失败后用户点击 Refresh Works
- **THEN** 旧列表与最后确认信息保留，局部错误可恢复；成功才更新行/空态，没有后台成功提示堆积

### Requirement: 在连接配置中管理下次启动使用的默认 Core

**Identifier:** DWUI-DEFAULT-CORE-001

本需求中的 CLI 实例、Switch Core 及默认 Core 偏好条款适用于独立 piwork-cli desktop 模式。两种模式均自动建立普通浏览器上下文；托管工作台使用 DWUI-HOSTED-001 的固定所属 Core。两种模式遵守共同的业务反馈、恢复和连接隔离约束。

Desktop SHALL 在连接页面和切换 Core 的配置入口提供默认 Core 的读取、保存及恢复自动选择操作；普通地址初始化后即可使用，不要求本地浏览器授权或 Core 可达。界面 SHALL 区分当前连接的 Core、编辑中的地址和已保存的默认 Core，并说明参数/环境覆盖及保存仅影响之后的启动。

用户显式保存 SHALL 校验 HTTP(S) origin，拒绝 userinfo、非根路径、query、fragment；合法 HTTP 与 HTTPS origin 均可保存，协议准入遵守 `allow-http-core-connections` 的 CLI-CORE-PROTOCOL-001，按现有 Core origin 规范保存。偏好 SHALL 不包含密码、token、账号身份或一次性票据。恢复自动选择 SHALL 清除该偏好，使下次启动按参数、环境、可安全承接的旧地址和默认回环地址选择。正常退出、当前连接失效和切换 Core SHALL 保留已保存的偏好。

保存或清除偏好 SHALL 保留当前 Core、内容和 Inspect 状态，操作仅写本地偏好。已有 Core 选择需要由用户显式切换，切换不自动保存偏好。同一 Core 恢复连接时 SHALL 保留本地 Inspect 的结果。既有 `desktop open` SHALL 继续打开运行中的实例及其当前连接。

#### Scenario: 首次离线配置
- **WHEN** 用户首次直接打开 Desktop 普通地址，Core 不可达且默认配置不存在
- **THEN** 展示当前地址、未设置默认值及可用的保存入口；保存合法地址后不要求先登录，下一次无覆盖启动使用该地址

#### Scenario: 保存不同于当前连接的地址
- **WHEN** 当前连接 Core A，用户输入 B 并保存为默认值
- **THEN** 默认值更新为 B，当前仍连接 A，页面草稿、Service 和已完成 Inspect 保持；需显式切换才连接 B

#### Scenario: 临时覆盖和退出登录
- **WHEN** 通过 `--core A` 覆盖默认 B 启动，当前连接失效或用户正常退出 Desktop
- **THEN** 默认 B 不被自动覆盖或删除，页面如实区分本次连接与下次启动配置

#### Scenario: 清除默认值
- **WHEN** 用户选择恢复自动选择并成功清除偏好
- **THEN** 显示未设置默认值，当前连接不变；下一次启动使用既有参数、环境、可安全承接的旧地址和默认回环地址规则

#### Scenario: 登录和 Inspect 不受保存动作干扰
- **WHEN** 用户离线完成本地 Inspect，保存默认地址后恢复同一 Core 的连接
- **THEN** 既有 Inspect 结果继续可用，偏好文件仅保存地址配置

### Requirement: 默认 Core 配置读写有明确反馈和本地安全边界

**Identifier:** DWUI-DEFAULT-CORE-002

本需求中的 CLI 实例、Switch Core 及默认 Core 偏好条款适用于独立 piwork-cli desktop 模式。两种模式均自动建立普通浏览器上下文；托管工作台使用 DWUI-HOSTED-001 的固定所属 Core。两种模式遵守共同的业务反馈、恢复和连接隔离约束。

默认配置 SHALL 作为当前系统用户的独立、受保护、版本化本地状态保存；相同配置位置的多个 Desktop 实例共享该偏好，不同系统用户相互隔离。完整提交 SHALL 原子发布，并发修改 SHALL 序列化，最终值为最后成功提交的值；读取不得观察到半个文件。配置大小上限 SHALL 为 64 KiB，未知版本、额外或重复字段、错误类型、非法地址及不安全目标 SHALL 被拒绝，原文件保持可供恢复。

配置入口 SHALL 首次加载时显示读取中，成功缺失才显示未设置，失败保留最后确认值和读取恢复入口，不把失败解释为空配置。保存/清除等待 SHALL 在所属配置控件内显示，阻止重复修改，不阻塞连接、Inspect 或业务读取；慢响应持续显示尚未确认。成功只在确认完整提交后显示；普通成功反馈遵守既有短提示规则，晚返回不得覆盖更新的输入或其他页面。

非法输入 SHALL 就地提示并保留输入；锁冲突、权限、存储损坏或写入失败 SHALL 提供安全原因及可执行下一步，不覆盖旧配置或声称成功。写入响应丢失、或完整提交后的持久化确认失败 SHALL 显示结果未确认，暂时阻止再次修改并提供只读重新读取；读取确认实际值后解除保护，不自动重发修改。多个实例的后续读取 SHALL 获取已提交的新值，不承诺其他窗口即时推送更新。

读取和写入 SHALL 遵守原有精确 Host/Origin、自动建立的普通浏览器会话和写入 CSRF 校验，不要求 Core 连接或额外浏览器 Access 授权。来源不匹配、未持有效普通会话的配置请求或 CSRF 不匹配的修改 SHALL 在读写本地配置前被拒绝；普通页面会话缺失/过期时自动更新提交上下文，错误只显示连接、会话或 CSRF 恢复，不要求特殊链接或 Reset browser access。仅配置格式损坏时，显式恢复自动选择可安全清除该配置；权限或目标安全校验失败不得强行删除。

#### Scenario: 加载、空态和读取失败
- **WHEN** 初次读取尚未结束、成功发现配置缺失，或已确认默认值后读取失败
- **THEN** 分别呈现读取中、未设置默认值、或最后确认值和重查入口，不以读取失败制造空态

#### Scenario: 校验和提交前失败
- **WHEN** 输入非法地址，或写入遇到锁冲突、权限失败、磁盘不足
- **THEN** 保留编辑值，显示所属配置错误，原值和凭证保持；未产生成功提示，明确拒绝后可由用户重试

#### Scenario: 修改结果未确认
- **WHEN** 保存或清除响应丢失，或提交后持久化确认失败
- **THEN** 显示未确认与重新读取入口，禁止自动重复写入；读取确认实际默认值或确实缺失后恢复编辑，输入未被晚响应覆盖

#### Scenario: 并发实例和半写入
- **WHEN** 同一系统用户的两个实例并发保存 A、B，或写入过程被打断
- **THEN** 成功提交按序形成完整值，读回为最后提交值；中断只留下原完整值或新完整值，不留下被当成合法配置的部分 JSON

#### Scenario: 无授权或跨源读写
- **WHEN** Service origin、其他本机主机名、缺失普通会话的配置请求或缺失 CSRF 的修改访问配置
- **THEN** 拒绝对应请求，不泄漏默认地址、不触碰磁盘、不改变当前身份；合法普通页面可自动建立会话后使用配置，不出现 Access 门禁

#### Scenario: 损坏配置的显式恢复
- **WHEN** 用户用参数覆盖格式损坏的偏好启动，读取显示损坏后选择恢复自动选择
- **THEN** 在目标安全校验通过后只清除偏好，再读确认为未设置；凭证、当前 Core 和 Inspect 保持，不能删除不安全目标

## REMOVED Requirements

### Requirement: 正常注销平台身份并保留直接登录入口

**Identifier:** DWUI-015

**Reason**: 账号身份和应用登录退出退役。

**Migration**: 普通浏览器上下文自动建立；切换 Core 和关闭入口通过现行连接与资源释放规则处理。

### Requirement: 连接与用户会话在本地入口内完整闭环

**Identifier:** DWUI-001

**Reason**: 共享账号登录和凭据被受控的安装连接替代。

**Migration**: 遵循「独立 Desktop 连接与目标恢复完整闭环」。

### Requirement: 普通入口初始化与登录恢复形成闭环

**Identifier:** DWUI-014

**Reason**: 账号登录、过期和退出不再是入口步骤。

**Migration**: 遵循「普通入口自动建立浏览器上下文」。
