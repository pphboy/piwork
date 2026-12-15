# Serve UI Packages Specification

## Purpose

定义 Core Pi package 库的浏览器管理及后台操作观察，涵盖 npm、Git、目录和 ZIP 来源以及默认引用，使管理员能够辨别上传、安装接受和最终发布，并在关闭页面后凭 Operation ID 恢复查询。

## Requirements

### Requirement: 查看 Core package 库

**Identifier:** SUI-PKG-001

能力库的 Packages 分类 SHALL 按 name 列出 enabled 和 disabled 的 Core package，左侧显示 name、enabled、isDefault，右侧在选中后显示 version（缺失显示未声明）、sourceKind、资源数量及其他公开详情，支持刷新。详情 SHALL 只使用公共管理元数据及安全 resolvedSource，不提供包内文件编辑。列表 SHALL 有加载、空态和失败状态。页面 SHALL 明确这是 Core 包库，不显示 Work loaded/pendingApply，也不提供 Work packages 或 .work 快照入口。

#### Scenario: 包已安装但未默认选择
- **WHEN** 普通安装已成功，isDefault 为 false
- **THEN** 页面显示已安装且启用、未加入默认，不宣称已被某个 Work 加载

#### Scenario: 空库或对象失效
- **WHEN** 包库为空或详情对象已被移除
- **THEN** 分别显示安装入口或对象不可用提示，查询失败不被转换为空库

### Requirement: 安装和更新四种 package 来源

**Identifier:** SUI-PKG-002

安装与更新表单 SHALL 支持 npm spec、Git spec、本地目录和本地 ZIP 四种互斥来源；npm/Git 以文本输入，目录/ZIP 由浏览器选择并上传内容，不发送客户端路径作为 Core 路径。切换来源 SHALL 清除不适用的选择并在放弃已选文件前确认。安装 SHALL 提供默认关闭且按所选界面语言显示的“Add to Default Work after installation”对应选项；更新 SHALL 显示不可编辑的目标 name、要求显式新来源，保持 enabled 和默认引用，不提供该选项。

包身份 SHALL 由 Core 校验 package.json.name 决定，不能从目录或文件名猜测；目录模式要求根 package.json。ZIP 沿用根 manifest 或唯一外层目录规则，不能把 .work 文件当作 Pi package。目录选择只传浏览器提供的普通文件，不承诺空目录、执行位或符号链接；页面 SHALL 提示需要保留执行权限或链接时使用 ZIP。ZIP 上限 256 MiB、展开内容 1 GiB、单文件 64 MiB、100,000 条目、64 层和 manifest 1 MiB SHALL 按实际来源由客户端预检可知部分，Core 完整重验。不得提供私有源交互登录或把明文凭据拼入 npm/Git URL。

#### Scenario: 四类来源均可安装
- **WHEN** 管理员分别选择有效 npm、Git、本地目录或单根 ZIP
- **THEN** 各流程最终由 Core 返回 manifest name 和 Operation，文件来源不要求 Core 拥有浏览器机器的目录

#### Scenario: 原子安装并加入默认
- **WHEN** 勾选加入默认并提交安装
- **THEN** 成功终态后新包与默认选择同时可见；失败时两者都不新增该包

#### Scenario: 更新错误名称
- **WHEN** 更新 tools 所提供来源的 manifest name 是 other
- **THEN** 显示 PI_PACKAGE_NAME_MISMATCH，原 tools 内容、enabled 和默认引用不变

#### Scenario: ZIP 或目录不可用
- **WHEN** 输入超限、多根 ZIP、非法结构、目录缺 manifest，或浏览器不支持目录选择
- **THEN** 显示对应错误或建议改用 ZIP，不能回退为填写服务器路径

### Requirement: 区分上传、接受和持久 Operation

**Identifier:** SUI-PKG-003

本地来源 SHALL 依次显示浏览器上传进度、服务端校验/传送、提交接受和后台准备；上传成功不等于安装成功。每次新的安装/更新意图 SHALL 生成稳定幂等键；同一次提交在等待响应时禁用重复按钮。得到 acceptance 后 SHALL 显示并可复制 Operation ID，转到可刷新和直接访问的操作详情 URL，串行每 2 秒查询一次，非终态始终沿用同一 ID。显示 state、packagePhase、可用的包名、时间、result 及安全 stage/code/message，不显示原始脚本日志。

观察失败 SHALL 保留 ID 和最后已知状态，标记连接失败并提供恢复查询，不提交新安装。关闭页面、普通浏览器上下文到期或 Desktop 重启 SHALL 不取消 Core 已接受任务。收到明确 failed/superseded 后，用户可返回表单以新幂等键显式重试；重新选择本地内容后才可重新上传。接受响应丢失时 SHALL 提供所选界面语言的“Resume this submission”对应入口，在当前页保存的同一安装所有者、source 和 key 下重放，不能自动换 key。本版不提供取消包任务或伪造整体百分比。

阶段展示 SHALL 根据真实 `packagePhase` 映射并以所选界面语言呈现（以下为英文版本）：`queued` 为 Accepted、`source` 为 Resolving、`prepare` 为 Preparing、`validate` 为 Validating、`publish` 为 Publishing、`succeeded` 为 Published。SHALL 保留可读取的原始阶段值，阶段条明确当前步骤；仅提交接受时可显示 Submission accepted，但不能捏造 Core 尚未报告的 packagePhase。终态以真实 state 为准，失败或被取代不能标记后续发布步骤成功；`cleanup-pending` 显示 Cleanup pending 及安全说明，不视为 Published。未知阶段 SHALL 显示所选界面语言的未识别提示及原值，按真实 state 决定是否继续观察，不猜测完成比例或成功。

网页 SHALL 不提供输入 Operation ID 的查找页或辅助表单。已知任务入口及受理后取得的详情 URL SHALL 转入 Desktop 能力库对应原任务并继续可用，详情提供原任务的刷新/观察恢复和返回 Packages；只有一个 ID 而没有已保存详情 URL 或已知任务入口时，网页不承诺找回。不得为替代已移除查找页而新增全局历史、跨设备发现或新的任务存储。原 Operation 查询 API 和权限边界保持。

#### Scenario: 响应丢失后恢复接受
- **WHEN** Core 已接受但浏览器未收到 acceptance，当前页面仍保留原提交信息
- **THEN** 用户显式恢复提交使用同一 key 和语义来源，取得原 Operation 且不再次安装

#### Scenario: 停止观察
- **WHEN** 已取得 ID 后关闭页面或网络中断
- **THEN** Core 继续任务，管理员通过已保存的详情 URL 或现有已知任务入口恢复同一任务的持久状态，不重新提交安装

#### Scenario: 准备失败后显式重试
- **WHEN** Operation failed，管理员返回表单并重新提交
- **THEN** 新意图使用新 key，旧失败记录保持可查，不将旧 key 的 failed 重放误报为新的尝试

#### Scenario: 真实包阶段顺序推进
- **WHEN** Core 依次报告 queued、source、prepare、validate、publish 和 succeeded
- **THEN** 当前步骤按真实值依次推进，只有确认成功才显示 Published，详情继续显示原始 packagePhase；始终查询同一 Operation

#### Scenario: 失败及清理待完成
- **WHEN** Core 报告 failed、superseded 或 cleanup-pending
- **THEN** 界面展示实际状态与安全诊断，不点亮尚未完成的发布步骤，不提交重试或取消原操作

#### Scenario: 接受后尚无阶段或返回未知阶段
- **WHEN** 仅收到 acceptance，或后续查询返回 UI 尚未识别的阶段
- **THEN** 前者只确认提交已接受，后者保留原值并说明未识别；均不伪造发布成功，非终态仍按原 Operation ID 观察

### Requirement: 控制 Core package 状态与默认关联

**Identifier:** SUI-PKG-005

每个 Package SHALL 在左侧对应行菜单提供信息、更新来源、enable、disable 和 remove；菜单、确认和请求均显式绑定被触发行的 Package 名称，不从当前选中项推测。默认集合通过“新 Work 默认”视图管理，引用保护反馈提供该视图的导航；页头不保留通用更多菜单，右侧详情不混入其他对象或默认集合的修改命令。disable/remove 遇到 `PI_PACKAGE_IN_DEFAULTS` SHALL 提示先移出默认，不能隐式编辑默认列表；移除前 SHALL 确认目标名称。遇到 `PI_PACKAGE_BUSY` SHALL 提示 Core 包任务正在进行，原动作未执行，等待后可显式重试。开关和移除为同步动作，不创建虚假的等待 Operation。所有成功或失败 SHALL 保持已有 Work 副本不受面板动作影响。

#### Scenario: 移除默认包
- **WHEN** 对仍是默认的包确认移除
- **THEN** 显示默认引用保护，包不被移除，提供修改默认集合的入口

#### Scenario: Core 正在安装其他包
- **WHEN** Core catalog 有非终态任务时提交包状态变更
- **THEN** 显示 busy，既有任务继续，界面不提前切换 enabled 状态

#### Scenario: 操作未选中的 Package
- **WHEN** 右侧打开包 A，而安装所有者从包 B 行菜单更新来源、启停或移除 B
- **THEN** 确认、请求和反馈只属于 B；取消或失败不更改 A 的选择、状态或任何文件草稿

### Requirement: 调整并保存默认 Packages 顺序

**Identifier:** SUI-PKG-006

“新 Work 默认” SHALL 对已选 Packages 提供上移、下移并按 SUI-CFG-003 原地自动保存，保留用户顺序；首项不能上移、末项不能下移。新增选择追加至末尾，移除后保持其余项相对顺序。仅改变顺序 SHALL 视为 packages 字段修改，保存沿用现有局部 PATCH，不触发安装、更新、包启停或移除制品。回读、刷新和 Core 重启后 SHALL 保持已确认的保存顺序；新 Work 继承当时的默认数组，已有 Work 不变。原多选限额、可用性校验及资源冲突规则保持，不增加运行时优先级含义。

#### Scenario: 上移下移与边界
- **WHEN** 已选 Packages 为 a、b、c，安装所有者将 c 上移
- **THEN** 草稿变为 a、c、b，a 的上移和 b 的下移不可用；不改变选择成员，确认前不冒充已保存

#### Scenario: 只修改顺序并保存
- **WHEN** 安装所有者仅调整默认 Packages 顺序
- **THEN** 自动 PATCH 只包含按草稿顺序排列的 packages 字段；未编辑的 Skills、AGENTS.md 及其他配置保持；成功回读、刷新及 Core 重启后顺序一致

#### Scenario: 取消及成员变更
- **WHEN** 安装所有者在提交前放弃未发送的改动，或在草稿中新增/移除 Package
- **THEN** 放弃未发送的改动不提交，不能用取消界面操作撤销已受理写入；新增项位于末尾，移除项以外的相对顺序保持，保存失败保留草稿，未知结果先核对

#### Scenario: 新 Work 继承与已有 Work 隔离
- **WHEN** 默认 Packages 排序保存后创建新的 Work
- **THEN** 新 Work 取得当时保存的有序默认 Packages，已有 Work 保留原配置；不据此改变资源重名冲突、覆盖或其他运行时规则
