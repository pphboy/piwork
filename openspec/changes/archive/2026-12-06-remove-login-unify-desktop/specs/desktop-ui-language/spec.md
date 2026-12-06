# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop 有独立且可追溯的语言基线

**Identifier:** DUL-001

仓库 SHALL 以中文 `desktop-ui-language` Spec 作为 Desktop 产品、交互和 UI 硬规则的唯一规范来源，集中规定目标用户、场景、对象、容器、视觉、状态与验收行为。变更期间规则由本 change 的 delta spec 表达，同步后由 `openspec/specs/desktop-ui-language/spec.md` 承接。规范 SHALL 自足，不以额外的三份 Desktop docs 作为必须查阅或同步维护的规则来源；重复 Desktop 语言文档 SHALL 在迁移完成后移除。

后续 Desktop 功能变更 SHALL 引用本规范的需求编号，说明所属对象、在 Service/聊天/文件/详情容器中的位置、入口与返回、空/加载/停止/失败/未知状态、键盘和窄屏行为；偏离时 SHALL 记录理由与替代方式。原型与能力矩阵 SHALL 作为规则的图示和覆盖证据，设计理由由 change 的 design 记录。原型 SHALL 区分未来目标与现有 CLI 能力；本变更完成 SHALL 只表示规范与静态原型完成。

#### Scenario: 设计后续功能
- **WHEN** 设计者为 Desktop 增加一个 Work 能力
- **THEN** 可从本 Spec 的需求和场景判定容器、文案、状态、视线顺序及视觉约束，原型用于核对画面，偏离理由记录到对应变更

#### Scenario: 查找 Desktop 的规范来源
- **WHEN** 维护者设计或验收 Desktop 的产品、交互与视觉行为
- **THEN** 能在 `desktop-ui-language` Spec 中找到完整硬规则及场景，无需继续维护三份独立 Desktop 语言文档；原型说明与仓库入口指向同一规范能力

#### Scenario: 评审静态原型
- **WHEN** 评审者按 8 个独立模块查看 36 个编号画面与能力覆盖矩阵
- **THEN** 能定位连接、模型首设、创建、Session/Run、Service 管理、Files、Settings、迁移和恢复的入口与状态；能区分互斥状态研究、静态设计完成与未来运行实现

### Requirement: Work 导入导出是可恢复的分步传输

**Identifier:** DUL-009

Desktop SHALL 将 Export 表达为一次明确目标下连续完成的停止（需要时）、生成快照、传输校验和浏览器下载阶段，技术阶段分别可见但不要求用户逐段重复确认。只有 desired/observed 均 stopped 且无已知冲突控制任务时 SHALL 提交生成快照请求，并以 Core 的实际停止及快照准入结果为准；running/stopping 的导出流程入口仍可进入，分别提供明确停止影响确认或等待原停止；仅明确说明影响并获用户 Stop and export 确认后才可顺序提交停止和导出；普通导出不隐式停止，仍不暗中 Apply、额外取消 Run 或启动 Work。Export 接受后 SHALL 保留 Operation ID 与 snapshotId，快照成功并验证后才提供 `.work` 下载；下载中断 SHALL 在保留期内用原 snapshotId 重试，过期 SHALL 明确提示，不能静默重新 Export。Import SHALL 从 Work 列表进入，对本地包完整校验并展示安全摘要、私有内容提醒及可选名称；名称留空 SHALL 保持省略，使 Core 自动使用包名并处理重名，显式名称冲突 SHALL 指向字段。接受后 SHALL 保留原 Operation ID，完整发布前不显示新 Work；成功后显示 Core 返回的最终名称、新 Work ID、Imported · Not started 状态以及显式 `Start and open` 和仅查看/暂不启动入口，不自动运行包内代码或 Service；失败时不显示半成品 Work。Desktop SHALL 仅本地保存当前 WebUI 已知操作的 Core/用户、类型、Work/Service/Operation/snapshot ID 与时间，页面重载后按 ID 恢复查询，不保存包字节或凭证，也不声称是 Core 全局 Operation 列表；切换身份时不得混入其他用户记录。

用户 SHALL 可仅在本地 Inspect 后关闭，不依赖 Core 可达 或被迫导入；兼容性与权限仍由 Core 在导入时检查。上传未接受前 SHALL 不虚构 Operation，错误 SHALL 区分包损坏、名称、依赖/容量、运行时与未知结果。导入/下载前 SHALL 说明 Work 包可能包含代码、配置、共享数据、Session 与凭证；浏览器只能确认发起下载时，不得宣称文件已完整落盘。界面以 Export current Work and download、Stop and export、Download this snapshot 清楚区分新导出、必要停止确认和旧包下载；进度保留真实阶段，业务协调器保留原 Operation/snapshot/transfer ID，必要诊断在所属 Work 的独立恢复上下文查看，不放入导出进度 Details。

已停止 Work 的显式导出 SHALL 在同一可收起、非遮罩的紧凑进度上下文连续完成；敏感内容提醒在交付前可见，停止确认不能被简化掉。成功快照不遮蔽导出当前内容入口；已有快照只表示其捕获时内容，不能被称为当前最新版。按明确 ID 找回 SHALL 不改选其他快照。

关闭进度 SHALL 只收起展示，同一有效身份下原一次交付意图继续，未被用户手动暂停时，ready/恢复最多自动发起一次；明确 Pause 暂停后续交付推进，Check 仅核对而不解除手动暂停，Resume 核对原结果后才继续原授权目标；提供同一已验证文件的手动保存回退，不把浏览器发起当作落盘完成。账号/Core 切换、注销、本地授权失效撤销该自动交付，重载后只恢复查询和用户显式下载，不增加持久后台队列。

原 Export 入口 SHALL 直接建立明确新导出意图，不先展示另一个必点 Export 按钮。默认进度/结果 SHALL 只展示当前 Work、阶段、错误及必要恢复动作；Details 只展开同一导出的进度、真实阶段/进度值、必要暂停/检查/恢复/下载控制；不放技术 ID、旧快照列表、诊断卡或新导出二次确认。独立的所属 Work 诊断/原快照找回仍可达，长 ID 在那里完整读取/复制。非遮罩面板 SHALL 不限制背景操作和 Tab；背景动作收起展示而不取消交付，切换模态窗口仍按原焦点与风险规则。

#### Scenario: 导出结果不成为第二个主流程
- **WHEN** 用户选择停止态Work的Export，随后查看结果或继续操作工作区
- **THEN** 无第二次导出确认即可生成/校验/发起下载；紧凑进度不遮罩，成功只称Download started并保留同一文件手动下载，Details 仅含原进度与必要控制，技术诊断和旧包找回转到独立所属 Work 恢复上下文

#### Scenario: 运行中的 Work 申请导出
- **WHEN** 用户在 ready 或正在停止的 Work 选择 Export
- **THEN** running 时显示一次必要的 Stop and export 影响确认，确认前不停止；确认后待真实停止才沿原目标生成/校验/发起下载。stopping 时观察原停止且不重复 Stop，停止未确认无 Export/半成品下载

#### Scenario: Stop 完成后 Export 被 Core 拒绝
- **WHEN** 列表显示 stopped，但 Core 在 Export 准入时发现服务/文件写入者仍在运行、快照锁或其他冲突
- **THEN** 界面展示 Core 的安全错误和处理方向，不显示已下载或再次自动 Stop/Export

#### Scenario: 快照完成而下载中断
- **WHEN** Export Operation succeeded，浏览器保存 `.work` 时连接中断
- **THEN** 原 Operation 和 snapshotId 保留，用户在保留期内从同一快照重新下载；包已过期时提示需要新的用户操作

#### Scenario: 省略或显式填写导入名称
- **WHEN** 用户导入一个与现有 Work 同名的合法 `.work`，分别保持名称留空或填写冲突名称
- **THEN** 留空时显示 Core 自动选定的不冲突名称；显式冲突时指出字段错误，不覆盖旧 Work 或擅自改名

#### Scenario: 导入进行中、成功或失败
- **WHEN** Import 已接受且包尚未发布，随后 Operation 成功或失败
- **THEN** 进行中和失败时无新 Work 行且可查询原 Operation；成功时新 Work 行为 stopped，用户显式 Start 后才运行

#### Scenario: 重载后恢复本地已知操作
- **WHEN** 用户在 Import 未发布、Delete 已移出列表或 Export 已成功但未下载时重载 WebUI
- **THEN** 活动区仅用本地已知 ID 向 Core 查询原 Operation 或 snapshot，保持所属 Core/用户边界，不自动重提 mutation，也不把这些记录称为全局历史

#### Scenario: 仅检查包与传输边界
- **WHEN** 用户在 Core 不可达时检查本地 Work 包，或随后上传尚未被 Core 接受
- **THEN** 可完成本地检查后关闭；上传阶段不显示虚构 Operation，接受后才按原 ID 恢复，私有内容提醒在提交与下载前可见

#### Scenario: 一个明确目标完成停止态导出
- **WHEN** 用户对已停止 Work 选择导出当前内容并下载
- **THEN** 生成、校验和发起下载连续完成，用户不必跳 Operation 再点 View package/Download，阶段/错误/原身份仍可查看

#### Scenario: 收起与身份切换有不同结果
- **WHEN** 用户收起下载进度，或在准备时切换账号/Core
- **THEN** 普通收起仍按原有效交付单次发起并标明原 Work；身份切换撤销旧自动交付且无内容泄漏，均不伪称文件落盘

#### Scenario: 只看进度仍保留风险与恢复
- **WHEN** 用户展开导出 Details、收起后再打开或遇到失败/未知
- **THEN** 重开同一非模态进度，不增加任务或遮罩；私有内容提醒在交付前始终可见，原ID内部保留，独立诊断/按ID恢复仍可达

### Requirement: 连接、账号和创建具有完整基本流程

**Identifier:** DUL-011

Desktop SHALL 呈现普通地址直达 Works、未连接时的 Core 选择，以及模型首设。Core 可达和运行环境可用分别表达。切换 Core 及关闭页面清理所属临时上下文，不改变已接受 Work/Run 的执行。

New Work SHALL 默认只要求名称并使用 Core 默认配置。Advanced SHALL 在新的创建表单及整页刷新后默认折叠，用户显式展开后仅提供 Skills、Packages、AGENTS.md 内容/文件。默认继承、显式选择、显式空集合 SHALL 区分；网页不提供镜像、完整配置 JSON、配置合并摘要或手动 Operation ID 查询。表单 SHALL 具有字段错误、取消、提交中、接受后准备、就绪与失败修正/重试路径，已发布的失败 Work SHALL 不要求再次创建。空列表 SHALL 提供 New Work/Import Work。

连接与创建表单 SHALL 以单列主要内容呈现，标签在输入上方，帮助与错误紧随字段；Advanced 收纳低频配置。Skills/Packages SHALL 以 Use defaults、Choose、None 或等价清楚表达区分省略与显式空集合；选择结果通过所属字段表达，不能双重提交。本地入口恢复后先查询真实状态。

New Work SHALL 采用本变更所属紧凑版 A：桌面单列内容宽度约 480px，高度随内容自适应，不保留旧大弹窗的固定高度/空白；标题约 18px，字段输入正文保持约 13px。减少字段间留白，AGENTS.md 初始约三行且可滚动/调整高度，Cancel 与 Create Work 紧凑右对齐。窄屏按可用宽度收缩；字段选择增加、长名称、错误或长指令时允许主体滚动，主要按钮与必要反馈仍可达，不将示例高度作为内容上限。已有连接表单和其他浮层不随之改版。

#### Scenario: 首次创建一个工具
- **WHEN** 获准用户使用默认配置创建命名 Work
- **THEN** 先看到被接受与准备状态，真实就绪后进入空 Work 对话，能从同一面板访问 Files/Settings

#### Scenario: 运行依赖不可用
- **WHEN** Core 可达但 runtime 无法准备 Work
- **THEN** 连接不被误写为全部 Ready，创建失败给安全原因和原 Operation；用户可检查或修正，不出现假成功

#### Scenario: 登录过期后返回
- **WHEN** 观察中断后连接同一 Core
- **THEN** 原已知操作按 ID 查询，未自动重发；另一身份的本地活动不混入

#### Scenario: 紧凑且默认折叠
- **WHEN** 用户在桌面或 360px 窄屏打开 New Work
- **THEN** 高级配置初始折叠；名称和创建/取消动作直接可达；展开后保持单列且无页面横向溢出，长内容通过主体滚动访问

### Requirement: 全局账号与 Work 菜单具有显式作用域

**Identifier:** DUL-NAVSCOPE-001

托管 Desktop 顶栏 SHALL 提供直接 Core 设置导航。Quick setup 属于 Core 设置及缺配置入口。Work 请求只通过已打开 Work 的 Chat 辅助菜单进入并绑定该 Work，Service 过滤在同一检查器内显式选择。语言从全局菜单二级选择，不出现在 Work 局部菜单。

行菜单与已打开 Work 头部菜单 SHALL 以显式上下文区分，不从全局选择或草稿推测目标；两者的共有命令、名称和顺序保持一致：设置、Work 信息、导出、当前适用的停止命令、删除，危险操作分组。Start/Retry 等原快捷动作及真实状态准入继续保留。移除 Operation history、Find a previous export、Requests 和语言的直接 Work 菜单项，不删除原操作记录、快照恢复、危险确认或业务能力：低频记录与原导出找回从 Work 信息的高级诊断进入所属独立上下文，当前未决反馈仍在原对象/任务区域可达。打开/返回无生命周期或 Run 副作用，权限变化或晚回调不把旧命令带到新上下文。

#### Scenario: Work 行菜单
- **WHEN** 用户在 Works 列表打开任一行菜单
- **THEN** 没有 Administration 或 Requests，命令目标绑定该行，不受上次打开Work影响

#### Scenario: 已打开 Work 的请求
- **WHEN** 用户打开有效 Work 后从其内部访问 Requests
- **THEN** 只查询该Work及显式Service过滤，返回保留会话/草稿/阅读位置，账号和行菜单不会出现同入口

#### Scenario: 管理与返回工作台
- **WHEN** 有权用户从 Desktop 全局账号菜单选择 Administration，再查看Admin Header
- **THEN** 前者进入真实管理目标，后者直接提供Workbench链接；普通用户不因菜单改版取得权限

#### Scenario: 语言与菜单作用域互不替代
- **WHEN** 用户从全局账户菜单切换语言，或在 Work 列表行与已打开 Work 菜单间切换
- **THEN** Work 两处菜单保持相同共有命令且都没有语言入口，选择的语言仍应用到所有当前界面；管理/请求不被复制到错误层级
