# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop 有独立且可追溯的语言基线

**Identifier:** DUL-001

中文 `desktop-ui-language` SHALL 作为 Desktop 产品、交互与 UI 规则的唯一规范来源。功能变更引用适用的需求编号，以用户任务、对象、入口、结果、异常与返回说明差异。未改变的状态、键盘、窄屏与主题规则直接继承。已选原型只解释所属变更的设计，历史原型和矩阵不产生新交付要求。

新增功能 SHALL 默认沿用当前工作台、相同角色的控件及既有页面模式。已有模式能表达时直接采用，不要求独立原型、全站改版或所有者逐项选样式。只有任务、作用域、风险或交互语义确有差异或已明确授权改变视觉语言时，才在所属变更说明新的规则及适用范围。

#### Scenario: 设计后续功能
- **WHEN** 设计者为 Desktop 增加一个 Work 能力
- **THEN** 可从本 Spec 的需求和场景判定容器、文案、状态、视线顺序及视觉约束，直接复用已有入口与交互模式，偏离理由记录到对应变更

#### Scenario: 查找 Desktop 的规范来源
- **WHEN** 维护者设计或验收 Desktop 的产品、交互与视觉行为
- **THEN** 能在 `desktop-ui-language` Spec 中找到完整硬规则及场景，无需继续维护三份独立 Desktop 语言文档；原型说明与仓库入口指向同一规范能力

#### Scenario: 评审静态原型
- **WHEN** 变更明确采用静态原型或审查历史画面
- **THEN** 原型仅说明所选交互和覆盖范围，互斥画面不要求同时呈现，不要求新功能回填既有矩阵，不以图示代替生产验证

#### Scenario: 新增普通设置字段
- **WHEN** 已有设置页能表达一个新字段及其保存状态
- **THEN** 字段继承表单布局、双语、焦点、校验和等待呈现，只验收新增行为与实际受影响的页面，无需补旧画面编号、旧矩阵位置或另选视觉方案

### Requirement: 产品语言以目标用户和任务场景约束后续功能

**Identifier:** DUL-010

Desktop 产品语言 SHALL 将首要用户定义为围绕具体任务、让 AI 建立并持续维护工具、亲自使用 Service/文件的 Work 所有者，日常流程 SHALL 不要求 Docker、代理或命令行知识。规范 SHALL 覆盖建立工具、持续使用、分析改进、管理资料、调整能力、保留迁移六类场景及完成标准。后续 Desktop 功能 SHALL 明确所属场景、对象、入口、影响、结果依据、失败恢复与返回；日常操作优先，配置和诊断按需展开。平台管理 SHALL 保持 Serve 职责。产品定义、信息顺序和动作语义 SHALL 作为与视觉令牌同等的评审约束，不能只以颜色或截图一致认定符合语言。

六类场景 SHALL 按以下路径与结果覆盖，所有运行操作仍受 Work 准入约束：

| 场景 | 主要路径 | 完成标准 |
| --- | --- | --- |
| 建立工具 | New Work、默认配置、Chat、Agent 部署 Service | Work 就绪后可对话；生成的 Service 可直接使用 |
| 持续使用 | 打开 Work、选择上次可用 Service、Agent 在旁 | 无需重新配置访问，Work/Service/Session 身份明确 |
| 分析改进 | 用户操作 Service、明确提问、读取 workspace 或 API | 回复给出实际来源，执行可观察、取消与恢复 |
| 管理资料 | Files 上传、编辑、移动或下载，再返回原工作区 | 操作结果可确认，失败定位路径，无需配置外部 WebDAV |
| 调整能力 | Settings 编辑与保存、显式安装、Apply | 已保存、已生效与已加载可辨，失败可恢复 |
| 保留迁移 | Stop、Export、Download；Inspect、Import、显式 Start | 操作与包可找回，新 Work 独立且默认停止 |

平台账号管理、模型密钥与全局默认值 SHALL 保持 Serve 职责，不成为普通用户任务前置；首版不通过原型隐含增加团队协同、后台自主任务编排或通用 IDE。

产品用词与反馈 SHALL 遵守 DUL-003，视觉一致性与可达性 SHALL 遵守 DUL-007。静态示例 Service SHALL 不被描述为 Desktop 内置应用。

Desktop SHALL 以当前受影响任务的完整路径、正确状态与影响、有效反馈和返回、整洁一致且可操作的界面作为质量门槛。新页面、导航、控件或动效 SHALL 对应具体任务需要；不将主题编辑器、通用设计系统或独立高保真样板阶段设为 MVP 前置交付。基本流程缺失或误操作问题 SHALL 在交付前修复，不能以 MVP 或后续视觉打磨为由省略。

#### Scenario: 评审 MVP 是否可以交付
- **WHEN** 基本操作、状态、错误恢复、返回与界面可读性已通过验收，但尚未增加装饰动效或独立高保真样板
- **THEN** 不因缺少这些装饰或样板阻止 MVP 交付；基础流程缺失、状态误导或动作被遮挡仍须修复

#### Scenario: 增加一个文件分析功能
- **WHEN** 后续变更设计用户上传文件并请 AI 分析
- **THEN** 说明其管理资料/分析改进场景，沿用 Files 与 Agent 的入口和来源规则，提供真实执行与恢复，不要求普通用户先学习 WebDAV

#### Scenario: 新增技术设置
- **WHEN** 功能需要修改 MCP 或资源策略
- **THEN** 沿用现有 CLI/API 的完整配置能力；网页 Settings 仅保留 Skills、Pi Packages、AGENTS.md，不再提供 Advanced/完整 JSON；不在默认 Service 工作区增加技术表单或平台密钥输入

### Requirement: Session 与 Run 的交互完整且不重复执行

**Identifier:** DUL-012

Desktop SHALL 展示当前 Work 的 Session 列表、新建、读取/切换和对话提交，以及 accepted/running/cancelling/succeeded/failed/cancelled/interrupted。Session 标题 SHALL 优先显示已确认持久标题；无标题时使用已加载首消息摘要；没有摘要时按当前列表位置显示 Session 1、Session 2 等编号。一个 Work 的活跃 Run 限制 SHALL 在其他 Session 中有 busy 说明并保留草稿，不能暗示隐藏队列。

Chat 输入区 SHALL 提供独立的 Cancel run 图标动作，不以非空草稿、合法新消息或 Stop and send 能力作为可取消已确认 Run 的前提；新消息发送仍遵守原准入。独立停止与 Stop and send 的图形、提示和可访问名称 SHALL 清楚区分，二者分别绑定取消和原子交接。Cancel run SHALL 是明确请求，取消中保留状态直至终态；切换、关闭或断线不等于取消。观察恢复 SHALL 使用原 Run ID/游标，过期读结果/历史，未知不得自动重发 prompt。旧 context 导致 Session 不可用 SHALL 给原因和 New session，不能自动迁移或承诺仍可继续。stopped Work SHALL 不被承诺可以加载 Session/Run；之前加载的消息可标注为旧内容。

Chat SHALL 表达模型选择只作用于下一次新手动 Run，展示每次 Run 实际模型与用户/Service 来源。自动请求的 pending、等待、验证及终态 SHALL 与 Run 执行状态分开呈现：等待不是模型一直运行，不是手动消息隐藏队列。Cancel run 与 Cancel request SHALL 分别解释取消当前执行及直接取消请求的范围；取消有关联请求的 Run 也终止原未完成请求的后续自动处理。

当前用户 Chat 有可发送的模型输入、且同 Work 存在已确认活跃 Run 时，支持该能力的 Desktop SHALL 在原发送按钮位置提供 Stop and send，目标为用户点击时明确绑定的旧 Run。用户显式提交才请求取消，取消可以针对本 Session、其他 Session 或 Service Run，仍在用户所选 Session 发送新消息。未显式执行该动作、仅切换或输入时 SHALL 保持既有 busy 与草稿规则。取消关联未完成请求后 SHALL 不自动恢复原处理，历史与已产生业务结果保持。

取消等待和提交 SHALL 在所属消息与输入控制处表达，正常受理不重复铺回执；失败或取消等待超过 5 秒时保留待发内容并提供原状态核对，不把请求取消当作已经停止，不在超时后自动发送。普通发送、网页 slash 动作、模型设置、输入法与观察恢复 SHALL 保持原语义；未确认组合动作能力时保留独立 Cancel run 及符合当前准入的普通聊天，不暗中替换运行镜像。

Chat 正文 SHALL 不再附加按 Run ID 罗列的 Run History 列表；每次 Run 的实际模型、Thinking、来源及必要执行诊断 SHALL 通过可确认关联的按需详情保持可查。删除该展示不删除历史、不隐藏正在执行、错误或未知结果，不把历史详情的打开变成 Session 切换或新提交。

全 Work 活跃执行的来源与停止目标 SHALL 和当前用户 Session 的执行反馈分开展示。另一 Session 或 Service 占槽时，当前 Chat 原 Run 的失败、观察中断和未知提交反馈 SHALL 继续在所属输入上下文可见；核对和详情 SHALL 绑定该原 Run，Stop and send 仍只针对用户明确看到的全 Work 活跃目标。不得因为显示后台活动而移除用户错误、切换用户 Session 或将原恢复动作改绑到后台 Run。

#### Scenario: 跨 Session 遇到忙碌
- **WHEN** 同一 Work 已有活跃 Run，用户切到另一个 Session 输入
- **THEN** 看见忙碌原因、草稿与已知活动执行入口，不隐式取消原 Run 或排队新 Run

#### Scenario: 观察连接丢失
- **WHEN** 回答中连接中断
- **THEN** 显示观察中断和最后确认时间，Check status/恢复观察针对原 Run，不把执行标为失败或再次提交

#### Scenario: 取消与成功竞争
- **WHEN** 用户请求取消但 Core/agent 已记录成功终态
- **THEN** 显示真实成功，不把它强制改成取消；取消中仅在尚无终态时显示

#### Scenario: 处理记录与模型执行区分
- **WHEN** Service 请求正在等待且没有活跃 Run，用户查看 Chat
- **THEN** 可识别请求等待对象、最近确认时间和各历史 Run 的真实模型，仍可输入新手动消息

#### Scenario: 明确停止旧 Run 后发送
- **WHEN** 用户在当前 Session 输入有效消息，并点击指向同 Work 另一 Session 或 Service Run 的 Stop and send
- **THEN** 输入区显示取消等待，确认旧执行收尾后只提交一次新消息到当前 Session，原历史保留且被取消请求不自动恢复

#### Scenario: 导航与网页命令不取消 Run
- **WHEN** 用户切换 Session、编辑草稿，或执行 /new、/resume、/model、/thinking、/settings
- **THEN** 沿用原导航与设置语义，没有隐式取消或模型提交

#### Scenario: 正文简化且执行依据仍可查
- **WHEN** 用户读取包含多个 Run 的 Session
- **THEN** 正文没有 Run History ID 列表，消息与 Activity 顺序保持，真实实际模型、来源和错误可按需查看，旧关联未知时不猜测归属

#### Scenario: 后台活动不覆盖当前对话错误
- **WHEN** 当前用户 Session 的原 Run 失败或观察中断，同时另一个 Session 或 Service 有活跃 Run
- **THEN** 当前 Chat 保留原错误及原对象核对入口，同时显示后台来源和指向该后台 Run 的 Stop and send，两类动作不混用目标

#### Scenario: 空输入下取消与新提交分离
- **WHEN** 原 Run 可取消但输入为空，或用户已有下一条草稿
- **THEN** 独立停止可用且不发新消息；用户另行明确执行 Stop and send 时才原子交接，取消不消费新草稿或冒称已成功终止

### Requirement: Service 管理保留真实控制语义

**Identifier:** DUL-013

Desktop SHALL 展示未移除 Service 列表、公开详情、Start/Stop/Restart/Retry/Remove、有限日志与端口选择；已禁用/失败/无网页服务仍可管理。Stop SHALL 明示持久禁用，Start SHALL 明示不启动 stopped Work，Restart SHALL 受 enabled 与运行状态约束，Retry 使用原定义，Remove SHALL 确认其保留共享数据且不能通过 Start 撤销。控制结果 SHALL 以原 Operation 确认；无效动作解释原因。日志 SHALL 有取得时间、截断/不可用状态和 Refresh，不绘制实时终端或 follow。定义创建/更新保持 Agent 工作流，不新增用户 Service 编辑器。

Service 详情 SHALL 展示身份、域名、公开端口、期望启用状态、观测状态、最近错误和所属 Operation；Stop 与 Remove 确认 SHALL 显示具体 Service 与影响。服务列表先名称、状态和可访问入口，再按状态给主动作，低频控制留在详情。

从 Service 工具栏打开的锚定 Pop SHALL 默认显示紧凑列表；行内「详情」是与应用选择分开的具名动作。空间足够时 SHALL 保留左侧列表，在右侧检查对应对象；宽度不足时在同一浮层内切换到详情，并可返回原列表位置。当前应用和所查对象 SHALL 有不同标记；按 Desktop 主题以紧凑行、细分隔和少量线性图标辅助识别，保留状态文字和键盘可见焦点。浮层本身保持非模态；原危险确认规则不变。

#### Scenario: 并排连续检查
- **WHEN** 用户在宽屏从列表打开 Service B 的详情，并从仍可操作的左侧列表改看 C
- **THEN** 右侧标题、属性与操作目标更新为 C，当前应用标记不随之改变，列表位置和对齐保留；可返回仅列表或关闭浮层

#### Scenario: 窄屏键盘返回与关闭
- **WHEN** 用户在窄屏以键盘打开详情，再返回列表或关闭浮层
- **THEN** 同一浮层不强挤两列、不引起整页横向滚动；返回保留列表位置并把焦点还给发起行的详情动作，关闭或 Escape 将焦点还给工具栏触发器（仍可用时）

#### Scenario: 停止后重启 Work
- **WHEN** 用户 Stop Service 后再停止并启动 Work
- **THEN** UI 仍把该 Service 表示为 Disabled，提供显式 Start Service，不暗示它会随 Work 自动恢复

#### Scenario: 运行中的非 Web Service
- **WHEN** Service 存在 TCP/UDP 端口但没有可浏览入口
- **THEN** 可查看/控制该 Service，不能仅根据端口存在展示假网页；端口选择只能针对声明的适用入口

#### Scenario: 移除服务
- **WHEN** 用户确认 Remove Service
- **THEN** 说明共享文件保留、移除不可通过 Start 撤销，接受后保留 Operation 恢复入口

### Requirement: 文件表单、传输和外部客户端连接可完成任务

**Identifier:** DUL-015

在 DUL-005 基础上，Desktop SHALL 展示 New folder、Rename、同 Work Move/Copy 目的地、文本 Save/Discard、上传逐文件结果、Download、覆盖和递归删除确认、`207 Multi-Status` 部分失败路径与未知写入重读。二进制/超出编辑限额文本 SHALL 提供下载替代，特殊项 SHALL 按真实类型说明限制，workspace 根 SHALL 受保护；无锁/ETag 时不得承诺自动合并，不暗示目录 ZIP 下载或跨 Work 修改。超出当前编辑限额 SHALL 显示实际拒绝原因。

文件主区域 SHALL 先展示 Work 归属和当前位置，以紧凑更多命令菜单提供 Upload/New folder，再按名称、类型、大小与状态组织列表；常规工具栏只保留一个 Refresh，选中项动作紧邻目标。目录操作的成功与失败路径 SHALL 分别呈现；符号链接/特殊项不得作为普通文件直接编辑，根目录不得删除、移动或重命名。文本离开确认提供 Save file、Discard、Keep editing，取消不写入；外部客户端连接放在辅助区域。

Connect with WebDAV SHALL 是独立客户端的可选辅助流程，使用现有 CLI proxy、完整 Work ID URL 和临时 Basic，展示启动方式、用户名、端口和临时密码获取/有效期说明。密码从启动终端一次获取，SHALL 不进入普通文件页面、URL、页面脚本或持久记录；浏览器 Files SHALL 无需执行此手工连接流程。文件能力缺失 SHALL 局部反馈，不把仍可用 Service 一并禁用。

New folder/Rename SHALL 可直接在名称字段输入并用普通 Enter 提交合法非 busy 动作；输入法组合不提交，Rename 预填原名并保留扩展名，取消不修改。上述快捷键不扩展到危险/覆盖确认。文本编辑工具栏 SHALL 可直接下载已保存版本，不自动保存草稿。文件失败/未知/部分成功结果 SHALL 在当前操作弹层内显示到具体路径并给出安全下一步，不能只提示查看被弹层遮挡的结果；成功项不盲目重复，未知先核对。

Files 的 Upload/New folder SHALL 收入可键盘访问的更多命令菜单，常规 Refresh 不在更多菜单重复；已有 WebDAV 与空文件夹引导保持可达。刷新等待 SHALL 融入原图标控件、成功恢复普通图标并保持工具栏、文件行几何稳定，不新增成功状态行或重复toast。刷新失败/未知 SHALL 保留所属对象可理解的原因与恢复，不删除必要错误或自动重放写入。

#### Scenario: 编辑与覆盖
- **WHEN** 用户编辑文件、选择离开或覆盖已有目的文件
- **THEN** 对应确认显示准确目标，取消不写入；无锁/ETag 的并发限制不被自动保存文案掩盖

#### Scenario: 目录操作部分失败
- **WHEN** COPY/MOVE/DELETE 返回逐路径部分失败
- **THEN** UI 呈现已完成和失败项，刷新核对实际目录，不声称整体回滚或全部成功

#### Scenario: 使用外部文件工具
- **WHEN** 用户选择 Connect with WebDAV
- **THEN** 知道如何使用现有 proxy 输出及临时凭证，重启密码失效有说明；回到 Files 可继续使用浏览器内操作

#### Scenario: 文件改名只需修改已有名称
- **WHEN** 用户打开文件 Rename，编辑原名后按普通 Enter，或处于中文输入法组合
- **THEN** 分别提交一次合法名称，或仅确认候选不提交；原后缀可保留，错误后输入仍在，危险确认没有通用 Enter 提交

#### Scenario: 打开文本后直接下载已保存版本
- **WHEN** 用户在文本编辑器中有未保存草稿并选择下载
- **THEN** 下载服务器已保存版本，草稿不变且不产生 Save file 请求

#### Scenario: 当前弹层说明逐路径结果
- **WHEN** 文件操作明确失败、部分成功或未知而弹层仍打开
- **THEN** 结果与具体原因就在弹层内可读，恢复指向原路径，不要求先关闭才能找错误且不自动重复成功项

Files全部成功的非空路径批次 SHALL 使用短暂自动消退Toast，不在列表上下重复常驻成功Alert或Transfer results；混合、失败、unknown与回读失败保留必要逐路径证据和恢复。Files SHALL 移除常驻Shared workspace宿主路径说明行，WebDAV功能归现有更多菜单的次级命令，当前路径面包屑保留。

#### Scenario: 文件工具栏压缩且刷新原位反馈
- **WHEN** 用户刷新已有文件列表、打开更多命令菜单上传/新建，或连续多选后清空
- **THEN** 仅一个常规Refresh，等待/成功不增加行或推移文件目标，Upload/New folder和WebDAV仍可达；失败与未知仍有安全下一步

## ADDED Requirements

### Requirement: 同一控件角色在业务页面继承统一呈现

**Identifier:** DUL-PRIMITIVES-003

托管与独立 Desktop、Core 设置和 Quick Setup SHALL 共享语义颜色、字号、字重、间距、圆角、图标和控件状态。相同主题、尺寸及状态的同类控件 SHALL 在页面样式全部生效后保持一致，遵守 DUL-007、DUL-PRIMITIVES-001/002 和 DUL-COMPACT-DIALOG-001。页面可以决定内容、排列、宽度、换行与滚动，保留必要的特殊热区及交互角色，不得用页面专属外观覆盖基础控件状态。

#### Scenario: 设置页样式加载后按钮一致
- **WHEN** 用户从 Works 进入 Core 设置或首设，在同一主题查看同角色的禁用、等待和普通按钮
- **THEN** 相同状态的背景、文字、边框、圆角及焦点规则一致，等待可辨，操作不会重复提交，切换主题后仍一致

#### Scenario: 改动共享控件
- **WHEN** 调整所有标准按钮的按下反馈
- **THEN** 原生模板与组件渲染的同角色按钮共同生效，无需逐页补样式，选中状态仍可区分，按钮和邻近内容不跳动

#### Scenario: 业务布局保留差异
- **WHEN** 窄屏对话框关闭键需要更大热区，或设置行容纳长标签
- **THEN** 热区和换行按所属角色生效，图形、危险语义、键盘焦点和可达性保持，不改变其他控件或嵌入的 Service 页面

## REMOVED Requirements

### Requirement: 静态原型必须具有可追溯的基础能力覆盖

**Identifier:** DUL-016

**Reason**: DUL-016 的画面、分区与矩阵属于特定原型交付，继续绑定后续功能会重复维护旧布局。
**Migration**: 历史证据留在原归档。新功能按 DUL-001、DUL-010 及实际业务 Requirement 验收入口、结果、风险和返回路径。
