# Desktop UI Language Specification

## Purpose

为 CLI 在本机启动的 Desktop WebUI 建立可复核的产品、交互和视觉基线，使 Work 所有者能通过 Service、Agent 对话与共享文件完成实际任务。以基础能力完整、状态与动作正确、界面整洁一致约束 MVP，明确静态规范交付、未来运行体验和现有 CLI 能力的边界，避免基础产品错误与过度设计。

## Requirements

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

### Requirement: Work 打开后直接进入 Service 与 Agent 工作区

**Identifier:** DUL-002

Desktop SHALL 以独立 Work 列表为首层；打开 Work SHALL 进入该 Work 专属面板，常规布局用单行工作栏展示 Work 名称、真实状态、当前对象、Chat 显隐、信息与所属操作；侧栏提供返回 Works、应用、Files、Work 设置，不列其他 Work，折叠后仍可切换和返回。同一有效身份重新进入时 SHALL 优先恢复本页面会话上次明确选择且仍有效的应用/端口或文件位置；首次进入或没有有效区域记录时，若有可访问 Service，默认 SHALL 优先显示上次选中且仍可用的 Service，否则显示一个已就绪的默认 Web 入口；其真实可交互页面为主区域，Agent 当前 Session 对话为可输入的辅助栏。首次进入或无可恢复区域，且已确认没有可访问 Web 入口、Work 对话准入成功时，Agent 对话 SHALL 成为主区域，Chat 不常驻显示 Service 空态或无可访问 Service 的 Alert；Service 状态和原因在所属 Services 上下文可查；Work 停止时 SHALL 显示启动与历史保留提示，不承诺读取 Session/Run。Desktop SHALL 不设置必须先经过的 Work 总览页。多个 Service SHALL 能在 Work 内切换并看到各自状态；聊天可聚焦为主区域，返回后恢复 Service/端口选择、当前 Session 及 Desktop 自己的阅读位置和非敏感草稿；任意 Service 网页内未保存表单、滚动和跨窗口同步 SHALL 不被外壳作通用保证。Service 可弹出独立窗口，Work 对话仍保留。Files 与设置 SHALL 在同一 Work 中打开；应用和文件共用同一可调宽、可折叠、可全屏的 Agent Chat。Work 信息或 Agent 请求各自临时替换 Chat，不并排开第二栏；无独立 Chat 页签、浮动 Agent 入口或第二层模块工具栏。Run、Operation 与日志按所属对象打开详情。

各容器 SHALL 遵守以下职责与返回规则：

| 容器 | 内容与返回 |
| --- | --- |
| Work List | 搜索、创建、导入、账号和状态快捷动作；返回列表不停止 Work 或 Run |
| Service 工具栏与应用视口 | 前者展示服务名、状态、域名、选择器和浏览器访问动作；应用自己的导航、按钮和数据留在独立视口 |
| Agent 辅助栏 / 聚焦 Chat | 同一份当前 Session、回复、执行反馈和输入；Focus chat 不复制会话或产生两个独立输入框 |
| Files | 当前 Work 的路径、文件树/列表、选中项与动作；文件树是局部导航，返回保留 Work 上下文 |
| Settings | Skills、Pi Packages、AGENTS.md 三个分类及保存/Apply；分类、对象与文件选择分层，Back to Work 返回原区域，未保存编辑先处理 |
| 对象详情 | Service、Run、Operation、日志或身份诊断；Close/Back 返回来源，关闭只结束详情展示/观察，明确导出交付的协调观察按 DUL-009 继续；必要时放大为主区域 |
| 输入与确认弹层 | 目标、字段/影响、提交与取消；取消不提交，成功返回来源并刷新，已接受操作不因关闭而取消 |

Session 选择器 SHALL 仅列当前 Work 的 Sessions，并在顶部提供 New session。Chat Header 右上角 SHALL 是选择 Session 的唯一入口；当前 Session 名称可作为非交互身份显示，不再另设名称下拉或在更多菜单重复 Sessions/New session。常规 Service Header 及其工具栏合入单行工作栏，应用也可从侧栏切换。Service Header 的选择 Pop SHALL 同时承接该 Work 的服务切换和管理子视图，不再经过独立的 Manage services 总列表；管理目标与当前应用选择分别表达，返回恢复原 Service/端口选择。既有独立 Service 外壳的 Back to Work 和关闭不停止服务的行为继续保留。

模型选择 SHALL 进入既有 Agent 辅助栏或聚焦 Chat；Service 处理记录与证据 SHALL 进入所属 Work 请求检查面板和对象详情；脑包编辑与候选状态 SHALL 进入 Files / Settings 的 Pi Packages。入口不得新增必须先经过的总览；选中 Services 时常规布局保持 Service 主区域；Chat 作为布局而非导航目的地，保留单一 Session 输入上下文及返回规则。

Service 工具栏 SHALL 提供 Focus 进入当前 Work 的专注布局。专注布局 SHALL 隐藏常规 Work 身份栏、模块导航及全局低频动作，以紧凑工具栏保留当前对象身份、真实状态、Exit focus 和布局切换入口；仅 Chat 时由 Agent 头部承接可见退出动作；默认保留同一当前 Chat，Hide chat 进入仅 Service 视图。此布局是常规导航规则的明确例外，返回 SHALL 恢复原 Work、模块及对象选择。仅改变布局 SHALL 不改变应用 origin、不重载同一 Service/端口的 iframe、不创建 Session、不停止观察或执行；任意应用自身刷新、跨窗口同步和网络故障仍不属于外壳保存保证。Settings、Files 或其他模块导航 SHALL 先恢复常规布局，再沿原返回规则打开。
Focus chat SHALL 从常规或 Service 专注布局放大同一 Session，Chat Header 只显示一个当前上下文适用的 Focus/恢复控件，不在更多菜单重复同一动作。仅 Chat 中由该控件恢复放大前区域或专注布局；恢复目标已是常规布局时不另显示等效 Exit focus。若先进入 Service 专注再放大 Chat，则先恢复原专注布局，再由恢复后可见的 Service Header 退出到最初常规区域。窄屏已占满内容区的 Chat 使用当前层级适用的退出/恢复动作，避免并排重复 Focus。各层始终存在可见退出路径，目标由来源确定，不固定跳往 Services；返回保留专注期间明确作出的对象选择，失效对象给真实原因与可用出口。

当前 Work 的 Agent 请求 SHALL 折叠在 Chat Header 的辅助菜单中，使用唯一的全 Work 请求检查入口；Work 行、Work 更多菜单、Service 工具栏及 Service 更多菜单不再重复提供请求入口。入口不因暂时无记录而制造摘要条、计数或自动弹窗；首次读取未确认、读取失败和已确认空集合分别表达。

Agent 请求 SHALL 复用同一请求检查面板，初始范围为当前 Work，可在其中显式按 Service 来源过滤，不按网页端口拆分。入口不是当前 Session 历史或第四个必经主区域。仅 Service 专注或 Chat 收起时，用户经现有 Show chat 打开同 Work Chat 后访问该菜单，不额外增加另一个请求按钮。打开、刷新、取消后的核对及关闭保持同一 Service iframe、当前用户 Session、草稿和阅读位置；返回及键盘焦点按 DUL-007 恢复，不创建第二个输入上下文。

请求详情读取失败时，Desktop SHALL 在原容器保留同一请求最后确认的回复与执行信息，并叠加读取失败及最后确认时间；首次没有取得内容与已有内容暂时无法刷新 SHALL 分开表达。列表取消中的记录 SHALL 在原列表或对应详情可见时核对真实收尾，更新原记录而不重置分页、过滤或阅读位置；关闭只停止观察，不改变远端取消。

证据分页的晚响应 SHALL 不覆盖同一请求较新的已确认状态、结果或回复关联。已确认终态后补齐证据及返回列表 SHALL 保持该终态、原分页和返回上下文，不重新显示 cancelling，不改变原取消收尾观察标记，也不重发取消。

任务完成后的出口 SHALL 回到用户要使用的对象：Start 成功及能力确认后提供 Open Work；Service 控制保留所属详情/应用入口；Open brain source 经未保存确认后直达 Files 的目标文件。Operation 详情是可恢复的技术入口，不成为这些简单动作完成后唯一出口；普通 Start 不强制跳转，用户明确 Start and open 才衔接导航。

Pi Requests SHALL 区分业务目标、一次 Run 和当前 Session：列表按目标、来源、请求状态和更新时间组织，historical 明确只读；详情先目标/结果/等待或错误，再按需查看关联执行、证据与技术 ID。列表和详情 SHALL 在同一检查面板中切换，返回保持来源过滤、已读分页、阅读位置和焦点。等待结果/Apply 或需处理状态不可被执行成功掩盖；没有关联 Run 的请求不得虚构执行，缺少 runId 的历史消息不得猜测关联。Run Details SHALL 跟随真实对应的一轮消息/Activity 或明确的活动执行状态，不常驻于无对象上下文的输入区；同一 Run 多段消息不重复堆叠诊断卡。其他 Session/Service 占用执行槽仍须明确来源，不误挂到当前消息。

宽屏 Service/Chat SHALL 保持左应用右对话，并提供可拖动及键盘可操作的分隔线、最小可读宽度和重置默认布局入口。普通 Collapse Chat SHALL 只收起辅助栏，保留 Work 导航；Show chat 恢复当前身份页面内该 Work 的比例、Session、草稿和阅读位置。Focus chat、Restore layout、Exit focus 与普通折叠 SHALL 是不同动作。窄屏 SHALL 使用单面板或可关闭覆盖层，隐藏不可用的分隔线；返回宽屏恢复上次比例并按可用宽度限制，不新增跨重启恢复承诺。

Service 选择器 SHALL 以轻量触发器和紧凑 Pop 显示名称、真实状态、固定选中槽及管理动作列，选中项变化不得挤动其他行的列。主 Header 与选择器不展示技术端口，声明端口与合法多入口选择归所属管理详情。无 Web 入口或不可用服务仍可被管理，不伪造应用入口；切换不自动启动、不改变当前 Chat Session、不猜测端口。管理子视图可在该 Pop 内展开，日志和长技术信息在其所属区域滚动，危险确认仍使用原确认容器。常规 Service 视图的单行工作栏 SHALL 按应用选择、Chat 显隐、专注、外部打开、复制链接和 Work 更多组织。斜箭头与链环是相邻、独立且有各自名称和提示的动作，Service 不再另放一个更多按钮。外部打开只保留一个明确动作，不在更多菜单重复独立窗口或管理命令。复制访问链接和独立外壳兼容行为保持，长名称、键盘和窄屏可操作。

Works、Open Work、Services与Chat SHALL 仅在所属内容首次未确认时使用局部结构骨架，可使用低对比渐变，减少动态效果时为静态；已有确认列表、空集合、消息及Service iframe在背景读取时保留，手动刷新等待回到原控件。失败与未知保留原对象恢复入口，不闪现假空列表或欢迎。Service首次信息或合法入口尚未取得时 SHALL 有局部占位；取得入口后直接显示iframe，不以等待导航load遮挡已可交互内容。导航load不等同于业务就绪，不因后续读取重建已显示iframe。Packages及Work/Service属性行 SHALL 保持名称、说明、状态和动作的对齐与分组，长内容与窄屏可换行。

#### Scenario: 缓存刷新与首次读取分开呈现
- **WHEN** 用户刷新确认过的Works列表，或首次打开未读取的Service/Chat
- **THEN** 前者保留列表与搜索、按钮原位busy；后者局部骨架，确认后才展示内容或真实空态，失败提供原位置恢复

#### Scenario: 有可用 Service 的 Work
- **WHEN** 用户首次或没有可恢复区域时，从 Work 列表打开已运行、拥有可访问 Service 的 Work
- **THEN** 直接看到 Service 真实页面和可输入的 Agent 对话；可切换 Service、聚焦聊天或打开文件，其他 Work 不在侧边

#### Scenario: 空 Work 或 Service 不可用
- **WHEN** 用户首次或没有可恢复区域时，打开没有可访问 Service、但 Work 对话准入成功的 Work
- **THEN** 对话成为主区域，Chat 不插入 Service 空态或无可访问 Service 的常驻 Alert；Service 的空、启动中、停止或无默认 Web 入口原因及下一步在所属 Services 上下文可辨，不虚构预览

#### Scenario: 从 Service 聚焦对话再返回
- **WHEN** 用户聚焦当前 Session、继续输入，再返回 Service
- **THEN** Work 身份、Session、Desktop 非敏感草稿与原 Service/端口选择保持可恢复，不声称保存了任意 Service 的页面内存状态

#### Scenario: 查看详情后返回
- **WHEN** 用户从当前 Work 打开 Service、Run 或 Operation 详情再关闭
- **THEN** 回到原工作区及对象选择；关闭不取消执行、不停止服务，不产生另一个 Session 输入上下文

#### Scenario: 从应用查看自动处理依据再返回
- **WHEN** 用户在 Service 主区域打开该 Service 的处理记录和证据，随后关闭详情
- **THEN** 返回原 Service 和当前 Session，应用视口不因查询被刷新，也不产生新的独立聊天输入框

#### Scenario: 专注应用后恢复工作区
- **WHEN** 用户在 Service 中进入 Focus、隐藏 Chat、再次显示 Chat 并返回工作区
- **THEN** 同一应用视口和当前 Session 持续存在，原模块导航恢复，草稿和 Desktop 阅读位置保留，没有生命周期或对话提交副作用

#### Scenario: 专注后聚焦聊天仍可退出
- **WHEN** 用户依次进入 Service Focus、Focus chat、恢复布局，再退出专注
- **THEN** Chat Header 只提供当前适用的一个恢复控件；先回原专注布局，再使用已可见的 Service Header 退出，Session、草稿和 iframe 保持，没有两个等效 Focus/退出入口

#### Scenario: 从 Files 放大 Chat 后恢复
- **WHEN** 用户从 Files 辅助 Chat 进入 Focus chat 并恢复布局
- **THEN** 返回原 Files 和未保存编辑，不强制切换 Services 或创建新 Session

#### Scenario: 有记录才显示 Service 请求入口
- **WHEN** 当前 Service 的记录分别为空、存在待处理或只有已完成/已取消/historical 记录
- **THEN** Service 工具栏均不新增请求按钮；Chat 辅助菜单中的 Work 请求入口保持可发现，打开后按真实读取显示内容、空态或错误

#### Scenario: 从 Service 入口查看再返回
- **WHEN** 用户从 Chat 的 Agent 请求进入同 Work 列表，并筛选当前 Service 后查看详情再关闭
- **THEN** 范围只属于原 Work/Service，保留来源过滤、应用端口、当前 Session、草稿和阅读位置，同一 iframe 不重新加载

#### Scenario: 专注和窄屏中的请求入口
- **WHEN** 用户处于仅 Service、仅 Chat 或 360px 布局，需要查看请求
- **THEN** 经现有 Show chat/Chat 导航进入唯一请求入口，恢复与退出路径可达，没有新增 Service 请求按钮、第二个 Session 或整页横向溢出

#### Scenario: 读取失败不伪造空态
- **WHEN** 已确认有记录后请求读取失败，或首次读取尚未确认
- **THEN** 前者保留按钮并沿既有错误恢复，后者不展示虚构记录或空状态卡，均不将读取失败说明为没有请求

#### Scenario: 回复读取失败后仍可阅读最后确认内容
- **WHEN** 用户已读到原请求的 Agent 回复，再次读取对应 Run 失败
- **THEN** 原回复和实际执行信息仍可读，读取错误与最后确认时间可辨，不伪造没有回复或改变 Main Chat

#### Scenario: 晚到证据页后返回列表仍显示终态
- **WHEN** 用户在取消中的请求详情翻页，状态核对先确认 cancelled，而旧证据页随后返回，用户再返回原列表
- **THEN** 证据正常追加，详情与列表仍显示 cancelled，原分页、过滤、焦点、阅读位置、Main Chat 草稿和同一 Service iframe 保持，不重新请求取消

#### Scenario: 继续上次文件或聊天任务
- **WHEN** 用户在 Files 子目录或第二个应用中使用 Chat 后离开并重进相同 Work
- **THEN** 优先恢复有效区域，不因为有 Ready Service 强制回 Services，读取和资源失效在目标区域解释

#### Scenario: 完成动作有对象出口
- **WHEN** Start 或 Service 控制完成且所属对象真实可用
- **THEN** 直接提供该 Work/Service 的访问或返回，原 Operation 仍可查，不要求用户自行重走菜单

#### Scenario: 请求目标与单次执行分层
- **WHEN** 同一请求关联多次 Run，最近 Run succeeded 而请求 waiting_result，用户从 Chat 打开请求列表并查看全 Work 范围或按 Service 筛选
- **THEN** 来源范围明确，请求仍显示等待及原结果依据，各次执行按需展开；返回保留过滤/分页/阅读位置，不伪造请求完成或新的执行

#### Scenario: 消息执行详情不串对象
- **WHEN** 当前 Session 消息包含不同 runId，另一 Session 或 Service 存在 active Run，部分旧消息没有 runId
- **THEN** 每轮详情绑定原 Run，当前占槽来源单独可辨，无 runId 消息不错误绑定最近执行；关闭详情不取消任何 Run

#### Scenario: 拖动折叠与专注分别恢复
- **WHEN** 用户调整分栏，普通折叠并展开 Chat，再进入 Focus chat 后 Restore layout
- **THEN** 普通折叠不隐藏 Work 导航，各次返回保留合法原比例、Session、草稿及阅读位置，不重载 iframe、不创建 Session 或重启 Run

#### Scenario: 键盘及窄屏恢复分栏
- **WHEN** 用户仅用键盘调整/重置分隔线，将窗口缩至500px或360px后再回到宽屏
- **THEN** 焦点与当前比例可感知，窄屏不挤成双窄列或整页横滚，回宽屏恢复受最小宽度约束的原比例

#### Scenario: 区分应用和 Work 操作
- **WHEN** 用户在常规 Service 工作栏查看、悬停或聚焦图标，并切到文件或设置
- **THEN** Service 的斜箭头与链环分别表示在新标签页打开与复制链接，右端仅一个 Work 更多；文件与设置不显示 Service 链接操作，专注布局仍有全屏和退出路径

#### Scenario: 切换不可用或多端口服务
- **WHEN** 用户选择 Starting/Failed/Stopped Service 或更换合法声明端口
- **THEN** 选择器保留名称/状态及当前选择，显示真实访问原因，旧响应不替换新对象，不自动 Start，不改变 Chat Session

#### Scenario: 没有 Service 时直接使用 Chat
- **WHEN** Work 已确认没有 Service，或没有可访问的 Service，且对话准入成功
- **THEN** Chat 可直接使用，不在 Session 或消息区插入无 Service 的蓝色 Alert；Services 入口仍能说明真实状态

#### Scenario: Work 控制等待保持工作区位置
- **WHEN** 用户启动或控制 Work，提交及已接受任务仍在等待
- **THEN** 提交反馈在原控件，实际阶段在原对象状态位置；标题、导航、其他交互目标及已打开的应用不因普通等待新增状态块而移位，实际失败和恢复仍可访问

### Requirement: 对象和状态按真实能力表达

**Identifier:** DUL-003

Desktop SHALL 稳定使用 `Core`、`Work`、`Session`、`Run`、`Operation`、`Service`、`Workspace files` 等对象名称；UI 自有文案与无障碍名称 SHALL 使用所选界面语言，用户内容和技术标识 SHALL 保留原文。界面 SHALL 区分空、加载、已保存、已接受、执行中、已就绪、降级、停止、失败、被新目标取代和结果未知。未知结果 SHALL 保留对象身份和最后已知时间、提供按原 ID 重新查询，不自动重提或声称完成。禁用动作 SHALL 说明原因和可执行下一步。尚无 CLI 能力的 Work 终端、Work 重命名及全局 Operation 列表 SHALL 不表现为可用入口。

UI SHALL 区分 Work package（`.work`）与 Pi Package、Open Work 与 Start Work、Save changes 与 Apply changes、Save file 与配置保存、Cancel run 与 Stop Work。反馈 SHALL 先说明操作对象、已确认状态及下一步；技术 ID、端口、错误码 SHALL 可查看复制，但不替代上述信息。

对象语义 SHALL 固定：Core 是当前提供身份与 Work 能力的服务；Work 是包含配置、对话、Service 与共享文件的 AI 工作单元；Session 是 Work 内对话；Run 是一次 Agent 执行；Operation 是创建、控制、Apply 或传输等持久异步操作；Service 是 Work 中运行的网络应用；Workspace files 是 Work 共享目录。不得用 Project、Thread、Task 混称这些对象。

界面内容 SHALL 按 Work 身份、当前任务标题、用户内容/操作、辅助说明、按需技术详情的顺序组织。按钮 SHALL 说明动作及作用对象，避免无对象的 Run/Stop/Reset；上下文中的 Copy/Move 等短词 SHALL 有完整无障碍名称。危险确认 SHALL 写目标名称、具体影响及恢复限制，不能只写 Are you sure；普通导航、读取和复制链接 SHALL 不要求确认。日常页面 SHALL 不用教学口号或永久技术警告挤占任务区域。

加载、空集合、读取失败和未知 SHALL 各自表达，保留对象标题和可用返回。未知计数不得写成零，Session 数量只在可靠取得时展示；缓存值 SHALL 标明取得时间。无改动的表单 SHALL 不提交；字段错误贴字段、非字段错误留在当前表单，保留输入；提交中 SHALL 阻止重复动作。已接受、执行与终态分别反馈，危险动作默认不自动触发。

#### Scenario: 保存配置但未应用
- **WHEN** 用户保存 Work desired 配置但尚未 Apply
- **THEN** 界面将 desired 与 active 分开，说明已保存但未生效；Apply 作为独立 Operation，接受后保留稳定 ID 与查询入口

#### Scenario: Operation 观察中断
- **WHEN** 已接受 Operation 的后续观察中断
- **THEN** 展示未知结果与最后已知状态，按原 Operation ID 查询，不自动再次提交

#### Scenario: Work 停止或 Core 不可达
- **WHEN** Work 停止或 Core 失联
- **THEN** 保留可取得的对象身份及最后已知状态；当前页面此前加载的历史标为旧内容，不承诺重新读取；受影响的 Service、文件与对话动作给出所选界面语言的原因和恢复入口

#### Scenario: 读取失败与空列表
- **WHEN** Work、文件或能力列表分别返回空集合、读取错误或旧缓存
- **THEN** 空集合提供首个有效动作，错误提供原因与恢复入口，旧缓存带取得时间；三者不使用同一个零计数或成功提示

#### Scenario: 表单校验与重复提交
- **WHEN** 用户提交的字段校验失败，或已提交请求仍在等待响应
- **THEN** 校验失败保留输入并定位错误；等待期间阻止重复提交，状态留在当前表单；取消普通编辑不产生数据修改

### Requirement: Service 在浏览器内和独立窗口一键可用

**Identifier:** DUL-004

Desktop SHALL 以 Service 工具栏的唯一外部打开动作访问当前同一运行中 Service，不在更多菜单重复 Pop out/打开独立窗口；复制可直接打开链接继续保留。既有独立外壳直达路由及 Back to Work 兼容行为不因入口整理而删除。浏览器内嵌和外部打开 SHALL 继续遵守 browser-service-access、DWUI-HOSTED-001 及所属部署方式的既有 URL、身份、Cookie 和真实 Work/Service 准入；独立 CLI Desktop 仍使用受保护本地浏览器入口和 Core 映射身份，用户无需配置浏览器代理/PAC。域名身份与实际浏览器链接分开，不把托管同源路径改成另一套访问方式。HTTP、SSE、WebSocket、应用导航、跳转、会话及既有隔离边界保持。禁止嵌入时使用同一外部打开动作，不删除安全响应头；没有合法 Web 端口时说明原因，不假装成功。现有外部工具的 CLI forward proxy 继续独立提供。

在提供该域名的独立 CLI 部署中，域名按 Core 的 `service_name.work_network_name.work` 映射展示；Work 网络标识、用户显示名称与完整 Work ID SHALL 分开，复制身份不替代复制可直接打开的链接。Work/Service 变为不可用时，正常独立外壳 SHALL 显示所属对象、不可用原因和 Back to Work，不保留虚假的成功状态。禁止嵌入的应用 SHALL 可直接在独立标签页打开，保留其安全策略与原应用界面；该模式的返回入口保留在原 Work 面板，下一次真正到达本地入口且被拒绝的文档导航 SHALL 返回带 Work 身份和 Back to Work 的不可用页，活动网络连接仍遵守 Core 撤销边界。外壳不承诺实时覆盖任意应用已渲染或离线缓存的画面。

#### Scenario: 打开正在运行的 Service
- **WHEN** 用户在未设置浏览器代理/PAC 的环境中打开 Work Service，并点击工具栏唯一外部打开图标
- **THEN** 内嵌与外部浏览器页面访问同一 Service，访问身份和真实准入不变；更多菜单不再重复独立窗口，原直达外壳和链接仍可使用

#### Scenario: Service 拒绝嵌入
- **WHEN** Service 的响应不允许被 WebUI 嵌入
- **THEN** Work 保留 Service 身份和真实状态，给出直接打开原应用的独立标签页入口并保留原 Work 返回位置，不删除 CSP/X-Frame-Options，不将空白框当作成功预览

#### Scenario: Service 无默认 Web 入口或已停止
- **WHEN** 当前 Service 无可用默认 Web 入口或 Work/Service 已停止
- **THEN** 界面说明原因及可执行下一步，不提供虚假的交互页面

#### Scenario: 禁止嵌入应用在停止后重新访问
- **WHEN** 用户已在独立标签页直接打开禁止嵌入的应用，随后 Work 停止，下一次文档导航到达本地入口
- **THEN** 入口显示所属 Work、不可用原因和 Back to Work；已渲染或离线缓存页面不被承诺自动替换，活动连接按 Core 撤销规则关闭

### Requirement: 文件是 Work 内的可操作主区域

**Identifier:** DUL-005

`Workspace files` SHALL 归属 Work 的共享 `/var/data/workspace`，并在 Work 内作为文件主区域显示。仅 Work 运行且文件准入成功时 SHALL 提供可执行读写动作。浏览器文件操作 SHALL 通过受保护的 CLI 本地入口转接 Core WebDAV，支持列目录、打开/下载、上传/保存、建目录、移动/重命名、复制和删除。浏览器 Files SHALL 无需手工配置代理或独立客户端凭证；外部 WebDAV 连接、文件表单、确认和传输恢复按 DUL-015 执行。Service 停止或移除 SHALL 不被表现为删除共享文件；Work 停止后文件不可访问。

协议映射 SHALL 沿用既有 Core WebDAV：列目录使用 PROPFIND，打开/下载使用 GET，上传/保存使用 PUT，建目录使用 MKCOL，移动/重命名使用 MOVE，复制使用 COPY，删除使用 DELETE。文件动作始终作用于当前 Work，浏览器界面不改变后端权限与准入。

#### Scenario: 浏览器中管理 Work 文件
- **WHEN** 用户在运行中的 Work 打开 Workspace files，上传文件、编辑保存并移动文件
- **THEN** 对应操作经 Core WebDAV 完成，文件区域显示真实结果，用户无需手工配置代理或输入独立客户端的临时 Basic

#### Scenario: 外部 WebDAV 客户端
- **WHEN** 用户选择用独立客户端访问 Work 文件
- **THEN** 可得到使用完整 Work ID 的现有本地 WebDAV URL，并通过单独的临时凭证流程连接；凭证不进入普通 URL 或列表

#### Scenario: Work 停止或部分失败
- **WHEN** Work 已停止，或 WebDAV 批量操作返回部分失败
- **THEN** 停止时文件读取与写入均不可执行；部分失败时指出受影响路径而非声称全部成功

### Requirement: Agent 对 Service 数据的来源清晰

**Identifier:** DUL-006

Desktop SHALL 将选中 Service 仅视为对话身份上下文，SHALL 不自动把浏览器页面 DOM、输入、选中项或内存状态交给 Agent。用户明确请求或 Service 提交有效的显式自动请求后，Agent MAY 读取自身可见的共享 workspace 文件或调用 Service 已提供的 API，并 SHALL 在回答中标明实际来源。Service 只有显式挂载共享 workspace 时才与 Agent 共享该目录；仅在容器内部或进程内存的数据 SHALL 不被描述为 Workspace files，缺少可读文件或 API 时 SHALL 明确说明无法读取。

接入契约的 Service MAY 主动提供页面路径、业务 Event、状态、Action/Job 和请求回执，Agent SHALL 以已取得且归属正确的记录作为证据。普通事件是事实，不等于执行授权；只有显式 agent.requested 请求可以进入自动处理。未接入的外部 Service SHALL 只表述已确认的外部情况。界面 SHALL 清楚区分选中 Service 身份、Service 提供的事实和 Agent 实际读取的状态，不能把所选对象当作已知数据。

#### Scenario: 用户操作 Service 后请求分析
- **WHEN** 用户修改 Service 数据并在聊天中明确请求 Agent 分析
- **THEN** Agent 通过实际可达的 workspace 文件或 Service API 读取，回答标明来源，不声称看到了浏览器当前画面

#### Scenario: Service 数据不可达
- **WHEN** 数据只保存在 Service 内部且没有 Agent 可用的文件或 API
- **THEN** 界面说明无法访问该数据，不根据页面当前内容编造分析

#### Scenario: 显式请求允许自动取得证据
- **WHEN** 已接入 Service 提交有效的 agent.requested 事件
- **THEN** Agent 可自动查询该 Service 并执行已声明的 Action，回复列出真实来源，普通页面访问事件不会单独触发该处理

### Requirement: Desktop 使用 Misty Mint 浅色令牌并保持主次

**Identifier:** DUL-007

托管 Desktop、CLI Desktop 及内嵌 Core 设置和首次配置在浅色偏好或无有效深色偏好时 SHALL 使用下表的 Misty Mint 语义角色。Work 列表 SHALL 占独立页面；Work 内 SHALL 让真实 Service 或当前文件/聚焦对话占主区域，Agent 辅助栏保持可用，Work 身份与 Service 状态在同一稳定工作栏，域名可查。Work 列表行 SHALL 以一个当前状态快捷动作及低频菜单组织生命周期入口，没有可见 Work 的创建、导入和已移除 Work 任务提示 SHALL 在 Works 列表按需出现，不占永久导航。Import 审核与 Export 进度 SHALL 保持步骤、私有包提醒和恢复动作的层级。应用视口与 Desktop 外壳 SHALL 清楚区分，普通消息和列表行 SHALL 以留白、对齐及细分隔组织。窄屏 SHALL 让应用和文件可切换，Chat 和信息使用可退出的单面板或覆盖层，不强挤窄列；360px 宽屏 SHALL 无整页横向滚动。焦点 SHALL 可见，普通文字对比度至少 4.5:1、大字至少 3:1，并尊重减少动态效果设置。

同类控件 SHALL 使用一致的样式与状态规则：共享视觉角色调整后，所有对应 Desktop 使用处 SHALL 一致变化，局部布局及 Service 应用内部样式 SHALL 保持独立。Work 列表 SHALL 以名称摘要、状态、快捷动作、菜单的顺序组织，状态圆点与文字成组，行内垂直居中、跨行同列对齐；动作控件 SHALL 不同时触发行导航。实现 SHALL 用实际字体、长内容、键盘与窄屏核验，静态坐标不得替代验证，已知错位、遮挡和不可读问题 SHALL 在交付前修正。

Desktop SHALL 随浏览器的系统配色偏好选择浅色或克制的中性蓝灰深色，不新增主题设置或持久状态。浅色 SHALL 使用下表基线；深色 SHALL 逐角色提供画布、表面、边框、文字、强调、焦点、选中及反馈等价配色，遵守同一对比度和主次规则，不简单反色。除下述 Chat 提交图标例外外，状态色始终配文字。

| 视觉角色 | 基线值 | 用途 |
| --- | --- | --- |
| 画布 / 主表面 / 弹层 / 输入底 | `#FFFFFF` | 内容占主区域 |
| 次级背景 | `#F7F8F8` | 顶栏及低权重导航 |
| 悬停 / 禁用底色 | `#F2F4F3` / `#EDEDEE` | 不以颜色独自表示状态 |
| 细分隔 | `rgba(17,24,21,.09)` | 分组和列表，不代替必要的可见控件边界 |
| 正文 / 次级文字 | `#111815` / `#525D57` | 内容与辅助说明 |
| 强调 / 强调悬停 | `#5B8271` / `#4D7061` | 焦点、强调图形；文字仍须满足对比度 |
| 主按钮 / 悬停 | `#3B6252` / `#315345` | 白字，稳定尺寸 |
| 选中背景 / 文字 | `#E3F0EA` / `#243D33` | 区分选中、悬停和键盘焦点 |
| 危险 / 警告 | `#9B2E37` / `#76561F` | 明确影响或问题，配文字 |

宽屏 Desktop 工作栏以 44px 为基线，Work 身份与当前对象保持单行，Files 和 Chat 的专属操作留在面板内；窄屏收纳次要动作，长名称仍可读取。Agent 辅助栏默认约占 28–34%，保留可调整分隔，不把真实 Service 缩成预览卡。使用统一无衬线字族及中文回退；标题 14–15px/600、控件与菜单 12.5–13px/500、帮助 12px/400、meta 11–12px，长内容可读。仅有语义的文件名/路径、域名、ID、日志、代码与技术数值用等宽，普通计数可仅用等宽数字。列表行不叠四周大卡片；Agent 回复连贯，用户消息可用当前主题的低强调底色。

图标、当前 Piwork Logo 和紧凑头部 SHALL 遵守 UIL-V13-CHROME-001；原位反馈与固定槽遵守 UIL-NOTICE-001。

每个当前任务 SHALL 只突出一个主动作，其余使用次级样式：文件未选择时由紧凑更多命令菜单承接 Upload/New folder，空目录可保留文字引导，已选时就近提供批量动作，停止 Work 时突出 Start Work，快照就绪后突出 Download .work；Pop out 可作为 Service 工具栏主动作。同工具栏的输入和按钮 SHALL 等高、间隔一致，按钮文字居中；当前选择同时由位置、文字与柔和选中态表示，悬停弱于选中。状态、操作 ID、取得时间和恢复动作 SHALL 位于同一上下文，不能用旋转图标代替执行状态或在无关区域显示成功。

键盘焦点 SHALL 有至少 2px 可见轮廓。模态弹层 SHALL 获得并限制焦点，非提交中的普通弹层可用 Escape 关闭，危险确认的 Escape 等于取消，关闭后焦点回到触发控件；未保存编辑离开须先处理 Save/Discard/Keep editing。弹层开关 SHALL 立即到终态，不使用入场/退场动画、快照、展示层或延迟清理；普通与 `prefers-reduced-motion` 设置行为一致，不改变提交保护或业务完成条件。

本变更的交互验收 SHALL 保留基本键盘、焦点与可访问名称，不以真实NVDA/VoiceOver运行或认证作为交付前提；移除该人工实测范围不表示已取得真实读屏通过证据。

V14 Chat 输入区 SHALL 使用当前主题主表面色的紧凑框（浅色为白色），正常最小高度 83px、文本区 42px、附件及发送槽 28px；模型与 Thinking SHALL 各有独立具名入口及 chevron，仍由同一成对自动保存所有者处理，不拆出第二套设置状态。展开仅改变当前草稿的展示，保留真实图片限制、IME、焦点、输入选项、Stop/Send 和未知受理锁，不因原型模拟而伪造模型或重新提交。

Response settings的背景能力更新导致原聚焦控件变为禁用或不可聚焦时，若仍属同一Work/Session、身份和浮层，且用户没有主动移到其他位置，Desktop SHALL 将因该更新丢失的焦点恢复到该浮层现有的合法控件；Thinking不可用时提供恢复动作或Close等可操作回退，不将焦点遗留在BODY。原控件仍可用时保持焦点；用户已移焦、浮层已关闭/更换或对象/身份变化时 SHALL 不恢复旧焦点。该保护不改变Popover的非模态Tab行为、不触发设置保存或Run提交。

窄屏 SHALL 保留 Work 身份、返回、主要动作与 Pop out；文件树可收进可关闭面板，表格和代码只在局部滚动。Import 可全宽滚动，底部动作不能遮住私有包提醒；Export 步骤纵向排列。独立诊断详情先目标与结果，再影响/恢复，最后技术 ID；Export Details 及所有既定仅进度 drawer 不承载技术 ID、旧快照或诊断卡，必要诊断在所属对象独立恢复上下文可达；错误不得通过缩小正文或挤掉名称容纳。

Works 搜索和 Chat 输入 SHALL 保持至少 2px 的可见键盘焦点；使用容器焦点样式时同样能辨认输入位置。Pi Package Remove 等执行危险动作的文本控件 SHALL 使用 danger 语义并在 hover/focus 保持，disabled 仍可辨，不受普通链接色覆盖。仅展开危险区的入口是低强调披露，不执行操作，也不替代有明确影响和取消选项的确认。

只有已明确列入轻量菜单/只读信息白名单、无草稿且非 busy 的弹层 SHALL 支持外部指针关闭；指针按下和抬起均在弹层外才关闭，拖选跨越边界不误关。危险确认、覆盖/丢弃、编辑、Inspect/Import 及提交/未知恢复流程不纳入该白名单；Escape、显式 Close/Cancel、焦点限制和返回规则保持。关闭观察的动作 SHALL 用 Close，Cancel request/run 保留真实执行对象。Files 选择命中区 SHALL 至少 32px 且与文件名的打开动作分离，选择工具栏不推移文件行。

About Piwork SHALL 放在 Admin/账号下拉，不在 Work 顶栏常驻；Known operations 不作为账号菜单或其他全局入口。Stop Work 与 Work information SHALL 放在所属 Work 更多菜单；Ready Work 列表主动作 SHALL 是 Open Work，Stopped 保留 Start。已有 Works 列表底部 SHALL 不重复展示 Create a Work，空列表创建引导仍保留。账号下拉自身无编辑草稿，外侧关闭 SHALL 不因背景草稿或后台任务被阻断；不扩大其他危险确认窗的外侧关闭范围。Files 无选择时 SHALL 不显示 Select files 提示条，选中后的批量动作 SHALL 使用现有工具栏，不推移文件行。全 Work Pi Requests SHALL 依 DUL-002 归 Work 级辅助入口，保持与 Service 请求过滤入口不同的范围；不以常驻主按钮或未读计数抢占使用主流程。

Works 的 Refresh/Import/New SHALL 使用一致的图标动作组，前两者为次级、New 保留主动作角色；tooltip、可访问名称、键盘焦点与空列表文字引导保持。账号菜单 SHALL 只显示一次清楚账号身份，角色如需展示使用明确标签而非重复裸名称，Core 信息和管理动作仍可达。

所有 Modal footer 的同类动作 SHALL 使用一致高度、字阶、padding、图标间距及角色顺序，确认/取消配对尺寸协调；长标签和窄屏可换行而不裁切。主动作、次级、危险及禁用原因 SHALL 保持差异。菜单行、正文小动作和头部关闭控件不得被强制变成 footer。停止影响说明 SHALL 明确非交互，不用像未勾选 Checkbox 的装饰；已有真实确认框和停止/删除确认要求保持。

弹层开关 SHALL 即时完成，不改变请求提交、焦点返回和模态/非模态边界；快速关闭后重开、切换内容或身份时，无旧退场callback，旧异步结果不得移除新弹层或夺走新焦点。关闭后不得遗留不可见遮罩或不可交互背景；Export 保持非模态。

工作区 SHALL 按实际可见头部、导航与必要提示占用剩余视口高度，Service/Chat下方不保留无用途的外壳空白；最多保留一条紧凑 StatusLine。Service页面内部空间不属于该调整；内容和输入区通过所属面板滚动保持可达，不以裁掉错误或输入区实现充满。

完成和警告 SHALL 沿用已有颜色角色、图标与简短可见标签，避免重复标题、长成功说明和多处 toast；不得仅凭颜色或不明确图标传义。必要影响、私有数据风险、错误原因、未知状态与安全下一步仍须可理解，不仅藏在 tooltip 或随成功提示一起消失。

Chat 用户消息的发送中、明确失败和提交未知 SHALL 可用气泡外的状态图标表达，不要求常驻状态文字。此例外只适用于 Chat 消息反馈：图形形状、可访问名称、悬停／聚焦说明及点击后原因和恢复共同表达状态，不以颜色独自区分，也不取消错误与未知保护。其他页面和对象状态的文字规则保持。

#### Scenario: 全局与Work管理分层
- **WHEN** 用户查看Works或使用Work
- **THEN** About在Admin且不显示Known operations，Stop/Work information在当前Work更多菜单；Ready行可直接Open，Stopped可Start；已存在Work时没有底部重复创建CTA

#### Scenario: 头像菜单仅收起展示
- **WHEN** 用户打开Admin后在外侧按下并抬起或按Escape，包含背景存在草稿或任务的情况
- **THEN** 账号菜单关闭且焦点回头像，内部点击不误触外侧关闭，不触发注销/停止/取消，不扩大其他确认窗规则

#### Scenario: 宽屏 Service 与 Agent
- **WHEN** 用户在宽屏打开有可用 Service 的 Work
- **THEN** Service 的实际内容成为视觉主角，聊天输入持续可用，域名和状态可读而不抢占内容，配色遵循当前主题的同一语义角色，浅色使用 Misty Mint 角色

#### Scenario: Work 列表的对齐与独立动作
- **WHEN** 宽屏列表同时显示 Ready、Stopped、Stopping 和 Failed 的 Work
- **THEN** 名称与摘要左对齐，状态圆点紧邻文字；状态、快捷按钮与菜单在各自行内垂直居中且跨行同列对齐，按钮尺寸一致；点击 Start、Retry 或菜单不同时打开行；长名称与窄屏布局不遮挡状态和动作

#### Scenario: 统一调整 Desktop 样式
- **WHEN** 后续实现修改共享颜色、字阶、间距变量或共用按钮样式
- **THEN** 托管 Desktop、CLI Desktop 及内嵌 Core 管理界面使用对应角色的控件同步变化，页面局部排列仍保留其作用范围；Service 应用内部样式不被外壳覆盖

#### Scenario: 窄屏与键盘
- **WHEN** 用户在 360px 宽屏通过键盘或触摸切换 Service、Chat、Files 并返回
- **THEN** Work 身份、主要操作、对话输入、文件动作和返回入口均可达且焦点可辨，整页不横向溢出

#### Scenario: 弹层关闭后的焦点与草稿
- **WHEN** 用户用键盘打开编辑或危险确认弹层并尝试关闭
- **THEN** 焦点保持在弹层内，取消危险确认不执行操作；未保存编辑先明确处理，关闭后焦点返回触发控件

#### Scenario: 主次与长内容
- **WHEN** Work、Service 或文件名称很长，页面同时有主要动作、次要动作和错误
- **THEN** 主动作可辨，同类控件尺寸与对齐稳定，完整名称和技术标识可读取；错误贴近目标且不遮挡按钮或迫使整页横向滚动

#### Scenario: 搜索与输入焦点可见
- **WHEN** 用户仅用 Tab/Shift+Tab 到达 Works 搜索和 Chat 输入
- **THEN** 输入位置有至少 2px 可见轮廓，既有设置摘要/菜单焦点规则保持，不出现无法辨认的焦点

#### Scenario: 危险文本操作颜色正确
- **WHEN** 用户查看 Pi Package Remove 的常态、hover/focus 和 disabled
- **THEN** 危险角色与普通链接区分，状态变化不恢复错误颜色，必要确认仍保留

#### Scenario: 轻量菜单允许安全外部关闭
- **WHEN** 用户对无草稿且非 busy 的白名单信息窗在外部按下并抬起
- **THEN** 关闭并正确回焦点；跨边界拖选不关闭，危险/编辑/传输确认不通过该规则退出或提交

#### Scenario: 选择命中与布局稳定
- **WHEN** 用户点击文件复选框周边留白、文件名或用 Space 切换选择
- **THEN** 独立至少 32px 命中区切换选择，文件名只打开，首次/末次选择不让后续指针目标移动

#### Scenario: 主页图标与账号身份简洁可达
- **WHEN** 用户用鼠标或键盘访问 Works 三个操作及账号菜单，账号名称与角色值相同或不同
- **THEN** 操作目的和主次可辨，创建/导入/刷新仍可用，账号不重复裸列，必要角色与 Core 信息清楚且长内容可读

#### Scenario: 弹层动作统一但不混角色
- **WHEN** 打开请求、包详情、创建、Stop、Delete、Import、Export及菜单型弹层
- **THEN** footer同类动作尺寸与间距一致，危险/禁用语义不变，菜单行不被改成footer；Stop范围没有假Checkbox，真实Delete确认框仍有效

#### Scenario: 弹层退场不影响新视图
- **WHEN** 用户快速关闭并重开弹层，切换对象/身份，或状态刷新在退场时返回
- **THEN** 关闭立即结束原展示，不创建退场状态，焦点仅回合法目标一次，无遗留遮罩；提交不重复，Export背景操作不被阻断

#### Scenario: 减少动态效果立即完成展示切换
- **WHEN** 系统启用减少动态效果后打开或关闭弹层
- **THEN** 无微位移等待，直接进入相应可操作终态，焦点与关闭规则不依赖动画事件

#### Scenario: 工作区底边随真实可用高度贴合
- **WHEN** 常规/专注布局、Chat显隐或窄屏切换，且必要错误/降级提示出现或消失
- **THEN** 无额外底部空白，最多一条StatusLine，输入区和必要提示可达，iframe内部业务布局与同一文档保持

#### Scenario: 短反馈不省略必要信息
- **WHEN** 刷新或保存成功，或出现警告、失败与未知结果
- **THEN** 正常结果用图标和短标签，警告保留理解影响与下一步所需内容；关闭颜色或使用辅助技术仍能分辨，未知锁不因提示收起释放

#### Scenario: 工具栏动作与弹层语义一致
- **WHEN** 用户切换Chat显隐、打开Files更多命令菜单或查看已对齐的配置
- **THEN** Chat使用同一固定工具栏面板按钮；Files更多命令菜单展开锚定非模态动作菜单，New folder才打开输入窗；正常配置不显示只有重复解释的Details，异常与待Apply动作保留；打开设置的入口不得以pressed冒充内部开关，文件移动不得使用返回箭头

#### Scenario: 退场视觉不再拥有逻辑弹层
- **WHEN** 关闭后刷新、快速重开、切换导航或身份
- **THEN** Modal立即释放背景交互，无入场/退场动画、快照、展示层或延迟清理；不关闭新弹层或覆盖新焦点，不残留遮罩

#### Scenario: Thinking能力更新禁用原聚焦控件
- **WHEN** 用户聚焦Response settings的Thinking控件，后台能力更新使该控件禁用且焦点因此丢失
- **THEN** 同一有效上下文中焦点恢复到现有恢复动作或Close等合法控件，Tab/Escape仍可用，草稿及选区保持，没有额外设置PATCH或Run提交

#### Scenario: 能力晚结果不覆盖用户后续焦点选择
- **WHEN** 能力读取尚未返回时用户主动移焦、关闭或更换浮层、切换Work/Session或身份
- **THEN** 晚结果不把焦点拉回原Thinking或原浮层；仍可用控件不因普通背景刷新失焦，不新增焦点陷阱、延迟恢复或业务请求

#### Scenario: Chat 图标例外保持可理解
- **WHEN** 用户通过鼠标、触摸、键盘或辅助技术访问消息的失败／未确认图标
- **THEN** 无需依赖颜色即可区分状态并取得原因和有效恢复动作；其他 Work、Service 等对象仍使用原状态表达

#### Scenario: 在工作区内切换系统配色
- **WHEN** 用户在托管或 CLI Desktop 打开工作区，浏览器的系统配色偏好在浅色和深色之间切换
- **THEN** 桌面外壳、表单、当前浮层和状态反馈一致切换，对比度与焦点可见性满足同一规则；当前 Work、Service iframe 文档、Session、草稿和焦点不因切换而重建，应用内部不受外壳样式或配色设置强制覆盖

### Requirement: Work 生命周期在列表和面板中可操作且可追溯

**Identifier:** DUL-008

Desktop SHALL 在 Work 列表行与独立 Work 面板展示 Core 已确认的 observed 状态，并在 desired 目标与 observed 不一致时明确区分。列表行非操作区 SHALL 可进入所属 Work，提供独立完整 ID 复制、一个当前状态快捷动作和低频菜单；ready/degraded 的 Work 可打开并停止，stopped 的 Work 可打开控制信息、配置和 Export 并启动，只有 desired=running 且启动/恢复失败的 Work 才能显示 `Retry Work` 快捷动作。desired=stopped 但停止失败时 SHALL 引导检查原 Stop Operation，不以 Work Retry 将目标改回 running。创建、启动、停止、重试和删除的接受响应 SHALL 显示稳定 Work/Operation ID、阶段与最后确认时间，完成前不得声称 Ready/Stopped/Deleted；被新目标取代的旧 Operation SHALL 显示 superseded。Delete SHALL 经明确确认，说明 Work 将移出列表且 Core 默认保留持久数据、Desktop 不提供撤销保证；即使列表在 Delete 接受后不再返回该 Work，已知 Operation 的进度入口仍 SHALL 可找回。Degraded Work 的 Agent 可用性与各 Service 错误 SHALL 分别表示。

Stop Work SHALL 确认具体 Work 及对当前执行、全部 Service 和文件访问的影响。完整 Work ID 与网络标识 SHALL 可在 Work 信息中查看与复制；名称和状态保留主要视觉位置。

#### Scenario: 列表中的运行与停止 Work
- **WHEN** 用户在 Work 列表看到 ready、stopped、degraded 三种 Work
- **THEN** 行都可打开所属 Work，快捷动作和真实状态各自正确；stopped 显示历史已保留但需 Start 才能加载，当前窗口先前加载的消息只能标为旧内容，聊天与 Service/文件动作不可用；degraded 的 Agent 准入与失败 Service 分别显示

#### Scenario: 启动或停止已接受但尚未完成
- **WHEN** 用户启动或停止 Work 并收到 Operation ID，但 Core 仍在执行
- **THEN** 界面显示 accepted/阶段及原 ID，不预告终态；观察中断时保留最后已知状态并按原 ID 查询，不自动再次提交

#### Scenario: Stop 取代未完成的 Start
- **WHEN** 用户在 Start 未完成时接受 Stop，旧 Start Operation 最终为 superseded
- **THEN** 当前 Work 以新的停止目标和 Stop Operation 为准，旧 Start 不被显示为启动成功

#### Scenario: 停止失败
- **WHEN** Work 的 desired 为 stopped、observed 尚未确认 stopped，Stop Operation 失败或结果未知
- **THEN** Export 不可执行，界面提供原 Stop Operation 与安全处理方向，不显示会把目标改为 running 的 `Retry Work` 快捷动作

#### Scenario: 删除接受后列表不再返回 Work
- **WHEN** 用户确认 Delete，Core 接受并从 Work 列表隐藏该 Work，但资源清理仍在执行
- **THEN** 界面保留已知 Delete Operation 的查询入口，不提前声称清理完成，也不提供虚假的撤销或永久清除保证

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

### Requirement: Work 配置和 Pi Package 有完整保存与应用流程

**Identifier:** DUL-014

Settings SHALL 提供 Skills、Pi Packages、AGENTS.md 三个分类，在统一外壳内保留分类导航、Work 对象列表及搜索、对象编辑区、紧凑工具栏和窄屏对象选择。Skills 标题旁 SHALL 常驻可点击的“添加 Skill”，Work 空态提供同一添加入口；打开选择弹窗，而不是把添加标题或常驻 Core 候选区当作动作。Skills 以 Work 自有副本为编辑对象，按 WCFG-EDIT-001—009 支持 Core 选择、本地目录导入及既有文本编辑；确认添加后立即创建已保存、待应用副本，不保存其他草稿。AGENTS.md 支持导入、编辑、保存与放弃；Package 目录、安装、来源更新、启停选择、移除与既有脑包详情保持。网页移除 Advanced、完整配置 JSON 编辑/导入和 Core Skill 副本替换动作，不新增替代技术分类。镜像、模型、MCP、工具、资源等未展示字段按 Work 最新 desired 保留，不以默认值或 active 替换；CLI/API 的现有完整能力保留。

Settings SHALL 分别表达本地未保存、已保存 desired、待应用、Apply 与 Work/runtime 的实际观测，当前文件与整个 Skill 的保存状态也可不同。普通直接编辑原地自动保存，局部表达保存中、已保存、失败或待核对，不设常驻保存全部栏。独立提交与危险确认仍显式执行；只按 Core 确认的 `pendingApply` 显示紧凑待应用提示，显式 Apply 只采用已保存内容；一个任务不重复铺设等效主动作，普通一致状态仅用轻量文字。必要错误和结果未确认在所属对象可持续读取，不把历史 active、添加或保存成功当作 loaded/modelVisible。Skill 菜单绑定明确 Work/Skill，只提供详情与从此 Work 移除；清空选择可以通过移除所有项完成，不将目录复制来源混成 Work 已安装事实。目录只显示真实可读元数据，不编造说明、版本、评分或加载状态。

Package 来源 SHALL 包含 Core、npm、Git、本地目录和 ZIP，本地使用选择器上传；Update 明确新来源或当前 Core 副本，普通配置选择不得隐式安装/刷新包。所有 Package 改动只影响 desired，移除不得声称当前 active/历史引用立即物理删除。Apply SHALL 独立显示接受、进度、成功/失败/被取代和恢复；Run busy 不暗中取消；失败保留 active，回退失败明确 Work 故障；接受后的新编辑继续待应用，stopped Work 验证后仍保持 stopped。

#### Scenario: 安装后尚未 Apply
- **WHEN** 用户安装 Pi Package 成功
- **THEN** Settings 显示其 Saved/Not applied，当前运行 loaded 不凭安装成功改变，提供独立 Apply

#### Scenario: 编辑配置并离开
- **WHEN** 用户修改 AGENTS 或 Skill 文件尚未保存并尝试返回
- **THEN** 可 Save changes、Discard 或 Keep editing；保存只改变 desired，不暗中 Apply

#### Scenario: Apply 失败和后续编辑
- **WHEN** Apply 正在运行时用户又保存新配置，随后原 Apply 失败或成功
- **THEN** 新 desired 保留；成功只激活原接受候选，失败保留 prior active，真实回退结果可查看

#### Scenario: 能力目录与 Work 配置
- **WHEN** 用户浏览 Core 的 Skills/Packages 并修改当前 Work 的选择
- **THEN** 目录来源、Work 已有副本和当前运行加载分别表达；可显式清空 Skills，AGENTS 可导入/编辑，选择不暗中安装、刷新或 Apply

#### Scenario: 设置 JSON 的镜像边界
- **WHEN** 用户查看网页设置与文件导入方式并保存普通编辑
- **THEN** 网页没有完整配置 JSON 或镜像编辑入口；Work 原 desired 镜像及隐藏字段保留，原 CLI/API 完整配置能力继续有效

#### Scenario: 添加即形成待应用副本
- **WHEN** 用户明确添加一个可用 Skill
- **THEN** 只提交新增项，确认后可直接编辑其 Work 文件；未保存编辑与新增待应用状态同时保留，运行内容不自动改变

#### Scenario: 空态保留真实添加入口
- **WHEN** 当前 Work 没有 Skill，Core 目录也为空
- **THEN** 页面提供可点击的“添加 Skill”并可导入自己的目录，不出现“全部已添加”或仅要求选择不存在 Skill 的死路；不增加抢占正文的说明 Alert

#### Scenario: 原型界面与真实业务边界分别验收
- **WHEN** 检查统一外壳内的正式 Work Settings
- **THEN** 核对导航、对象搜索、添加按钮和弹窗、文件选择、对象菜单及窄屏操作；允许真实元数据、统一等待组件及确认状态差异，不允许以原型使用示例数据为由省略基本入口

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

Files全部成功的非空路径批次 SHALL 在所属控件或文件工具栏原位短暂确认后恢复，不产生浮动通知，不在列表上下重复常驻成功Alert或Transfer results；混合、失败、unknown与回读失败保留必要逐路径证据和恢复。Files SHALL 移除常驻Shared workspace宿主路径说明行，WebDAV功能归现有更多菜单的次级命令，当前路径面包屑保留。

#### Scenario: 文件工具栏压缩且刷新原位反馈
- **WHEN** 用户刷新已有文件列表、打开更多命令菜单上传/新建，或连续多选后清空
- **THEN** 仅一个常规Refresh，等待/成功不增加行或推移文件目标，Upload/New folder和WebDAV仍可达；失败与未知仍有安全下一步

### Requirement: 脑包与反馈沿用现有产品任务语言

**Identifier:** DUL-BRAIN-001

Desktop SHALL 使用现有 Work、Service、Session、Run、Operation、Pi Package 对象和所选界面语言的产品标签，表达模型选择、处理记录、证据、候选 Saved / Not applied / Loaded 以及行为验证结果；实现中用于鉴权、代次、RPC、哈希和凭证的细节 SHALL 不成为普通用户的必经决策。业务证据与经验采纳 SHALL 有清晰结果与来源，Service 状态、包加载、请求完成之间不得互相代替。

目标场景 SHALL 是用户从 Work 模板创建个人工作站并让 Pi 开发和改进服务，例如 Todo、Kanban、日记或个人复盘。默认工作站示例 SHALL 采用 Python + NiceGUI + SQLite 基础环境证明该闭环；此默认选择不成为其他 Service 的平台强制技术栈，也不改变 Desktop 自身的实现框架。保留现有 UI 的 Apply 独立步骤、故障如实呈现与导入导出分步流程；不为示例增加新的顶层产品结构或依赖安装设置页。

#### Scenario: 候选失败能够定位结果
- **WHEN** 脑包已经 Loaded 但实际行为验证失败
- **THEN** 用户看到包加载成功和行为验证失败各自状态、原因与证据，不被告知更新已完成或业务效果已自动撤销

#### Scenario: 工作站技术栈变化
- **WHEN** 用户开发的 Service 使用示例以外的语言或 UI 框架
- **THEN** 相同交互与反馈契约仍可接入，Desktop 不要求选择 NiceGUI 基础镜像或特定技术栈才能创建或使用该服务

### Requirement: 工作区反馈和聊天控制保持任务层级

**Identifier:** DUL-WORKSPACE-001

Desktop SHALL 用所属内容区的骨架、就地状态或控件内等待表达普通读取；对象标题、返回与独立动作始终可见，普通导航不显示通用 Check/Checked/Confirmed 条。显式刷新和恢复核对 SHALL 留在目标附近，背景正常读取静默完成。错误与未知修改 SHALL 按 DUL-003 保留原因、原身份和可执行恢复，不能为减少噪声而隐藏风险事实。

Chat Box SHALL 以文本输入与 Send 为常态的主要内容，在输入框底栏提供一个合并 Model 与 Thinking 的轻量配置摘要入口；两项字段标签和独立选择器 SHALL 只在按需展开的 Response settings 面板内呈现。摘要 SHALL 展示真实模型名称和当前 Thinking，例如 Work model · Medium，按内容占宽且不均分、铺满底栏。摘要、Input options 与 Send 在宽度足够时 SHALL 同行、等高且垂直居中；长名称先在摘要内截断，完整名称可在面板中读取，窄屏必要时允许摘要整组换行，所有必要动作仍可达。摘要 SHALL 不以默认强调色、大块背景、技术 ID 或额外常驻说明争夺输入权重。

Response settings SHALL 在同一面板中相邻呈现 Model 与 Thinking 的当前值，以所选界面语言的文案、轻量按钮、菜单选中态和模态焦点规则完成编辑。打开或关闭面板 SHALL 不提交修改；明确选择不同值才自动保存完整设置对，不增加 Save model 或 Apply 主动作。摘要默认表达已确认设置，未确认的选择 SHALL 有明确的 Saving、Not saved 或 Unconfirmed 状态，尚无 Session 的选择 SHALL 说明用于新 Session，不将草稿设置表达为已保存。必要的失败、未知、Thinking 不可用原因及恢复入口 SHALL 在 Composer 附近持续可见，面板关闭不隐藏这些事实；正常已确认状态不增加永久成功条。

所有可输入的 Chat 容器 SHALL 共用上述层级和同一 Session 草稿。面板 SHALL 可通过键盘打开、选择与关闭，Esc 优先关闭面板并返回来源，不能同时退出 Focus chat；360px 下所有动作、状态、长名称和面板 SHALL 可达，页面无横向溢出。

工具执行 SHALL 以默认折叠的 Activity 表达：单次调用可显示真实工具名和已取得的对象信息，多次调用摘要显示数量；进行中、已结束和失败数量可辨，失败摘要不能被折叠隐藏。主等待动效随正文或所属活动阶段出现一次，不新增 Agent 正在回复等独立文案行，成功不增加常驻 Run succeeded 行。展开内容先显示工具身份、实际状态与可取得结果，原始内容进一步按需查看；缺失参数不伪造、不额外读取私有数据，折叠不隐藏正文回复。用户展开、阅读位置和输入焦点不因过程更新丢失。界面标签与无障碍名称 SHALL 使用所选界面语言并沿用 DUL-007 的视觉令牌，360px 下控件可换行、弹层可达且不产生整页横向滚动。

#### Scenario: 打开已有内容并后台更新
- **WHEN** 用户返回已读取的 Work 模块且后台正在更新
- **THEN** 标题与旧内容仍可阅读，取得时间和局部更新状态可查看；完成后内容更新且没有通用检查条或成功播报

#### Scenario: 输入和执行详情共存
- **WHEN** 用户阅读回复、工具仍在运行并切换下一条消息的模型或 Thinking
- **THEN** 正文和输入保持主要空间，Activity 显示真实进度，设置反馈归属当前 Chat Box，不把临时选择描述为已确认事实

#### Scenario: 窄屏与键盘操作
- **WHEN** 用户在 360px 宽度用键盘打开设置或展开工具详情
- **THEN** 焦点可见且控件完整可达，长工具名和模型名不撑宽页面，动态提示遵守减少动态效果设置

#### Scenario: Composer 常态突出输入
- **WHEN** 用户在 Agent 辅助栏、常规 Chat 或 Focus chat 输入普通消息，模型与 Thinking 已确认
- **THEN** 输入区域与 Send 保持主要层级，底栏只有一个呈现两项当前值的低权重配置摘要，没有两个常驻字段标签、铺满底栏的配置栏目或永久保存成功条

#### Scenario: 按需调整成组配置
- **WHEN** 用户通过摘要打开 Response settings
- **THEN** 同一面板相邻显示 Model 与 Thinking 的当前值，并可进入各自真实选项；使用既有按钮、选中态和焦点规则，打开不保存，关闭返回来源且保留草稿

#### Scenario: 收起面板仍能解释发送限制
- **WHEN** 偏好保存未确认、明确失败或结果未知，用户关闭设置面板
- **THEN** Composer 附近仍显示对应状态、原因与合法恢复入口；发送按真实确认状态受限，输入可编辑，不用无说明的灰色按钮或隐藏详情代替必要反馈

#### Scenario: 摘要在宽屏保持内容宽度
- **WHEN** 用户放大 Chat，当前模型名和 Thinking 都很短
- **THEN** 配置摘要只占其内容需要的宽度，Input options 与 Send 在底栏右侧，输入区不会出现两个随宽度拉开的配置字段

#### Scenario: 工具摘要与正文分工
- **WHEN** 一轮回复从正文生成切换到工具执行，再取得结果并继续回答
- **THEN** 主等待动效跟随所属阶段一次出现，工具默认折叠且可展开；展开后先看实际调用与结果，正常结束不增加独立 Run 状态行

### Requirement: Focus 与新增 Chat 控件沿用现有交互语言

**Identifier:** DUL-WORKSPACE-002

Focus、Restore layout、Exit focus、Chat 显隐和 Full screen SHALL 使用现有 Open/More 的轻量图标按钮角色，尺寸、间距、图标、hover、focus、disabled 与选中状态一致。按钮 SHALL 有所选界面语言的准确 tooltip 与无障碍名称，开关有可访问选中语义；退出和恢复不放入溢出菜单，不以成排文本按钮另建交互语言。

Model/Thinking、slash 菜单、Activity 及状态反馈 SHALL 沿用现有同类组件、视觉令牌、字阶、边框、圆角、键盘与选中规则。默认内容以模型名称、当前设置和简短结果组织；技术 ID、修订和详细执行依据按需查看。低频 Service identity 设置及说明可进入次级入口，资源命令不附加身份的原因仍在相应入口可见；必要错误、未知和禁用原因不能只藏在 tooltip 或折叠详情。

#### Scenario: 图标按钮一致且退出可达
- **WHEN** 用户在常规、Service 专注或仅 Chat 布局使用 Focus、恢复、退出、显隐或全屏
- **THEN** 同类按钮与已有 Open/More 具有一致尺寸与状态，hover/键盘可理解动作，退出无需先打开菜单

#### Scenario: Chat 控件属于同一产品语言
- **WHEN** 用户打开选择器、slash 菜单或 Activity，并遇到保存中、失败或未知
- **THEN** 复用现有视觉和键盘规则，说明当前对象、真实结果和下一步，必要错误持续可见而技术详情按需展开

#### Scenario: 长名称与窄屏
- **WHEN** 模型或 Service 名称很长，或窗口宽度为 360px
- **THEN** 完整名称可读取，必要动作和弹层可达，控件对齐且整页不横向滚动

### Requirement: 浮层按交互职责选择容器

**Identifier:** DUL-OVERLAY-ROLE-001

Desktop SHALL 使用 Dropdown 承载命令，Select／Radio 承载纯属性选择，Popover 承载轻量上下文。既有含管理或新建命令的 Service／Session 选择保留所属 Pop，不改成纯值 Select。持续诊断或原任务检查属于非模态 Inspector／Split View；打开不阻止背景可用交互，也不解除既有操作锁。Modal 只承载必要阻断决策或独立子任务；危险确认有明确影响、取消和显式确认。Drawer／Sheet 的位置不决定是否模态。Service 选择 Pop 内可展开管理与有界日志子视图，不再强制先打开独立管理总列表。Tooltip 只解释元素。Dropdown/Popover 锚定实际触发控件、适配视口、无背景遮罩或焦点陷阱；外侧点击保持原目标动作，Escape 恢复合法触发器，命令菜单支持方向键/Home/End 和 Tab 离开。账户语言是有明确父子关系的二级单选 Pop：先返回父菜单再关闭父层，身份/上下文变化一并清理，不能形成无归属叠层。现有危险确认及写入保护不变，Modal 即时开关，不引入动画。

账号、Work、Agent、Service及文件对象Dropdown的明确命令行 SHALL 使用一致的前置装饰图标与可读文字，包括Agent布局和浏览器全屏分支；属性值列表、提示文字及普通Dialog footer不适用此图标要求。

#### Scenario: 选择Service不打断工作区
- **WHEN** 用户点击Service Header名称选择Service
- **THEN** 在该名称旁打开Popover，保留真实状态和选中项，技术端口归详情；外侧导航一次即可生效，草稿及同一Service iframe保留，不自动启动Service

#### Scenario: 属性选择和原任务详情各有键盘作用域
- **WHEN** 在普通表单或 Modal 使用模型等可搜索属性选择，或从原对象查看待处理任务
- **THEN** 可键盘浏览及选择；合法当前值、焦点、禁用与无匹配分别可辨，中文组合输入的 Enter 不提交；一次 Escape 只关闭最内层，非模态检查不困住焦点或重放原动作，关闭后焦点回原触发器或合法来源

#### Scenario: 更多命令与持续管理使用正确容器
- **WHEN** 用户打开账号/Work/Agent/Service/文件更多操作，或从 Service 选择器进入管理与详情
- **THEN** 命令使用紧凑 Dropdown，轻量服务管理在选择 Pop 的明确子视图中进行，长内容按所属区域滚动；删除/停止仍打开原阻断确认，不继承轻触关闭

#### Scenario: Service Header原位切换Chat
- **WHEN** 用户在宽屏或窄屏切换Show/Hide Chat
- **THEN** 常规工作栏或专注时的 Service Header 只显示一个适用的显隐控件，窄屏可恢复Service且不重建iframe或丢草稿

### Requirement: Chat 以一体式圆角容器表达输入焦点

**Identifier:** DUL-COMPOSER-001

Agent 辅助栏、常规 Chat 与 Focus chat SHALL 将多行输入和底部 Model/Thinking 摘要、图片、Input options 及 Send/Stop and send 组织在同一使用当前主题主表面色的圆角容器中。文本区 SHALL 与容器同底并保持清晰留白；输入聚焦时 SHALL 由外层圆角边界提供至少 2px 的可见轮廓，文本区内部不再叠加直角焦点框。工具栏的文字、图标、主次与等高对齐继续遵守 DUL-WORKSPACE-001，既有多行输入能力与可见高度范围保持。

输入焦点离开文本区后，外层 SHALL 不冒充文本区仍被聚焦；工具栏控件 SHALL 保留各自可见键盘焦点。1440px 与 360px、长模型名及 Stop and send 文案下，输入、必要反馈和操作 SHALL 可达，容器及整页无新增横向溢出，焦点轮廓不被裁切。悬停、普通态及聚焦态使用当前主题对应的共享语义令牌，不改变其他表单控件。

视觉和背景读取 SHALL 保持同一 Work/Session 的输入节点、草稿、选区及用户焦点；布局切换继续沿原规则恢复同一 Session，不新增输入上下文。Enter、Shift+Enter、输入法、图片、slash、Response settings、发送/取消与未知结果保护 SHALL 保持既有语义，呈现变化不产生设置写入或 Run。

#### Scenario: 三种 Chat 容器使用同一输入层级
- **WHEN** 用户在 Agent 辅助栏、常规 Chat 或 Focus chat 输入消息
- **THEN** 文本区和底部工具栏属于同一圆角容器，输入位置的外层焦点可辨；工具栏保留原主要动作和轻量设置摘要，文本区没有第二个直角焦点框

#### Scenario: 键盘从输入移到工具栏
- **WHEN** 用户用 Tab/Shift+Tab 在文本区与图片、设置及发送控件间移动
- **THEN** 文本输入的外层轮廓与当前控件焦点分别正确显示，当前目标可辨，聚焦不触发发送或设置保存

#### Scenario: 宽窄屏与长底栏内容
- **WHEN** 视口为 1440px 或 360px，当前模型名很长且主动作显示 Stop and send
- **THEN** 摘要按原规则收缩或换行，输入和所有必要操作可达，边界与焦点未被裁切，页面无新增横向溢出

#### Scenario: 背景更新和布局切换保留输入
- **WHEN** 用户编辑同一 Session 草稿并选择部分文字，后台状态返回或用户切换 Chat 布局
- **THEN** 背景读取保留当前节点、输入、焦点与选区，布局恢复遵守原草稿规则；没有额外 Run、模型设置写入或会话创建

### Requirement: Service 启动与异常反馈绑定具体服务及安全诊断

**Identifier:** DUL-SERVICE-FEEDBACK-001

Desktop SHALL 根据当前有效的 Service 观测状态、启用事实及读取确认状态呈现反馈，Work 的 Degraded 等汇总标签 SHALL 不替代具体 Service 的启动或异常。仅确认 Starting 时显示所属启动任务；Failed SHALL 以明确的服务失败标题、可理解原因和下一步呈现，不能仅显示笼统的 capabilities 提示或继续声明正在启动。Stopped、Disabled、读取失败与未确认各有准确的静态说明。Ready 服务的访问仍遵守现有入口及权限规则，其他服务失败不将其表示为失败。

Service 的安全诊断在可取得时 SHALL 保留并可查看错误码、失败阶段、退出码、修复建议及关联标识；主要说明先服务名称、已确认失败及下一步，技术字段与有界日志归所属详情。缺少阶段时 SHALL 不猜测启动或运行中失败，缺少字段时不伪造诊断；旧字符串错误、空值或不合法字段 SHALL 使用安全且可理解的回退。应用内部具体异常只按实际取得的日志表达，不从进程退出码推断。诊断与日志作为文本显示，沿原权限、脱敏及有界快照规则提供。

单个已确认服务故障的详情入口 SHALL 直接定位该 Work 的原 Service，并提供其日志读取；多个故障 SHALL 显示准确的对象摘要并复用现有管理列表及各对象详情，无 Web 入口的故障也可诊断。关联标识没有已确认 Operation 归属时仅作为诊断文本，不能猜测或跳转到其他操作。查看摘要、打开/关闭详情及读取日志 SHALL 不提交服务控制、应用修复或 Run。

当前服务目录读取中断时 SHALL 保留并标明最后确认事实，显示当前未确认及所属只读恢复入口，停止未确认的启动动效；不能清除已确认错误、伪造空集合或将旧 Starting 当作当前持续进行。Work/身份/对象变化后的旧响应不得改写新目标、清理草稿或抢焦点。已有应用在允许保留的短暂 Starting 与背景读取期间 SHALL 继续沿现有同一 iframe 保护，不为了展示新启动占位重挂应用。启动占位的四格规则遵守 UIL-PENDING-001 的明确例外。

#### Scenario: 非必需服务失败仍显示明确异常
- **WHEN** Work 汇总为 Degraded，某个非必需 Service 确认为 Failed，而 Agent 或其他服务仍可用
- **THEN** 用户直接看到该服务的失败事实、原因与详情方向，Work 汇总和服务异常分别表达，其他可用入口不因该服务失败被伪装为失败

#### Scenario: 正常启动与失败分别表达
- **WHEN** 首次未显示应用的 Service 当前确认为 Starting，随后转为 Ready 或 Failed
- **THEN** 启动时显示所属任务及四格占位；Ready 沿原入口规则打开应用，Failed 显示明确失败及详情/日志入口，终态不等待动效周期

#### Scenario: 安全诊断可以完整查看
- **WHEN** 原 Service 返回带安全错误码、失败阶段、退出码、修复建议及关联标识的故障
- **THEN** 所属详情保留这些实际字段，主要提示仍以名称、失败和下一步组织，退出码零及其他合法值按原值表达，日志为有界快照且不自动触发服务控制

#### Scenario: 旧错误格式及部分诊断缺失
- **WHEN** Service 只有旧字符串错误、空错误、未知错误码或部分字段不合法
- **THEN** 仍显示已确认的服务状态与安全回退说明，可取得的合法字段不丢失；不输出对象字符串、伪造阶段或猜测应用内部异常，不因缺少诊断隐藏失败

#### Scenario: 多服务与无网页服务的对象入口
- **WHEN** 同 Work 有多个服务、一个以上故障或故障服务没有 Web 端口，用户查看摘要并打开详情
- **THEN** 摘要计数只基于可靠目录，单故障直达原服务、多故障进入现有管理列表，各详情与日志始终绑定正确服务，普通管理和正常服务入口仍可达

#### Scenario: 观察中断保留最后事实
- **WHEN** 已确认 Starting 或 Failed 的服务目录读取失败，随后只读恢复成功
- **THEN** 中断时标记最后状态及当前未确认，未确认的启动动画停止，失败证据保留且无自动控制；恢复后按新确认事实更新，不将读取失败当作空目录或服务已恢复

#### Scenario: 旧对象响应不能串入新对象
- **WHEN** 原服务诊断或日志读取尚未返回，用户切换服务、Work 或身份后旧结果到达
- **THEN** 原结果不替换新对象详情、不错误关联 Operation、不清理或聚焦新 Chat，查看和关闭仍没有服务修改或 Run 请求

#### Scenario: 已打开的应用保留原保护
- **WHEN** 同一应用已挂载，出现符合原保留条件的短暂 Starting 或普通后台读取
- **THEN** 保留原 iframe 文档和应用输入，不为四格占位重挂页面；Service 真正 Failed、Stopped、Disabled 或端口失效时仍按原访问边界处理

### Requirement: 文件交付入口与 Files 查看共用一个工作区路径

**Identifier:** DUL-FILE-DELIVERY-001

Assistant 文件引用 SHALL 作为进入同 Work Files 的导航入口，以文件名或短说明表达目标，按需提供与所选界面语言一致的 Open in Files 可访问说明；不依靠 hover 才能发现主要动作。文件查看 SHALL 在既有 Files 主区域承载，保留路径、文件名、Back to files 和适用的 Download file/Download saved version；不为文件交付新增顶层附件中心、强制弹窗或第二套聊天会话。

图片 SHALL 作为只读预览呈现，文本继续使用既有编辑语义；其他文件的不可预览原因与下载入口 SHALL 明确。PDF 仅复用浏览器现成行为，不能为了文件预览要求用户安装查看器或等待转换。

从常规 Chat、辅助栏、Focus chat 和请求回复进入文件 SHALL 遵守 DUL-002、005、007、015 的容器、离开保护及返回规则；360px 下文件名/路径可读取，预览与下载不遮挡返回和输入，键盘可到达导航及下载入口。读取中在目标区域反馈，失败/缺失持续显示原因和安全下一步；正常读取成功以实际内容反馈，不堆积成功状态条。

#### Scenario: 交付文件并返回会话
- **WHEN** 用户点击回复中的图片或 TXT 文件名，查看后回到 Chat
- **THEN** 在 Files 查看真实文件，原 Session、草稿与阅读位置保留，返回及下载动作可辨，没有额外模型执行

#### Scenario: 窄屏和键盘访问
- **WHEN** 用户在 360px 或仅用键盘打开长中文文件名的入口并返回
- **THEN** 文件目标可读、焦点与返回可用，图片不造成整页横向溢出，主要动作不依赖 hover

#### Scenario: 无法预览仍有明确出口
- **WHEN** 目标是 PDF/其他普通文件、超限图片，或者读取失败
- **THEN** 所属 Files 区域表达原因，分别提供合法 Download、Retry 或返回；不把失败显示为空文件或强制发起下载

### Requirement: 操作进度和问题留在所属任务界面

**Identifier:** DUL-OPREC-001

Desktop SHALL 将 Work、Service、Apply、Package 和导入导出的任务反馈安排在各自的列表行、面板或流程内；主要可见内容依次表达动作与对象、真实状态、必要原因与下一步，Check status 为就近只读动作，原 Operation 详情为次级入口。没有可见 Work 的创建、导入和已移除 Work 的任务 SHALL 在 Works 现有操作区使用固定几何入口和按需展开的所属任务提示，呈现必要状态与对应动作；不在搜索或列表前插入挤压内容的状态行，不新增全局导航或全局操作中心。

任务进行中 SHALL 使用既有局部等待语义，明确失败、观察中断和未知结果 SHALL 停止误导性的进行中动效，显示可理解的原因与安全下一步；当前状态、已接受目标和最后确认事实不得混写。普通成功 SHALL 保持短暂、克制，同一任务的进度或错误不在行、通用条、详情和 toast 同时重复。技术 ID、阶段明细和相关标识 SHALL 在所属对象次级诊断中按需展开；Export Details 及所有既定仅进度 drawer 只含进度和必要控制；技术诊断归独立诊断详情，Export 技术诊断/原快照找回在同 Work 独立恢复上下文、完整读取和复制，不挤占任务名称与主要动作。

多个临时任务 SHALL 各自可识别且可访问，可先显示有限的紧凑摘要并在同一位置展开其余任务；收起详情不丢失未处理状态。Work 搜索、空列表或暂时读取失败不隐藏需要处理的无对象任务。详情与反馈 SHALL 复用现有控件、语义色及非阻断的所属上下文；普通结果按 UIL-NOTICE-001 在原控件或对象内呈现，不显示浮动通知，真实首读错误/空态/准入原因保留所属无框内容和恢复，不因移除Alert而消失；危险操作仍使用已有确认，普通检查不增加确认。

任务反馈更新 SHALL 保持列表和控件可用、焦点及相关草稿，不为展示进度或错误重载既有 Service iframe。360px 宽屏、长名称及长 ID SHALL 换行或在所属区域局部滚动，不导致整页横向溢出、遮挡主要按钮或破坏键盘访问。中英文文案 SHALL 指向当前任务的恢复动作，不再引导用户前往已移除的 Known operations。

#### Scenario: 账号菜单不再出现全局入口
- **WHEN** 普通用户或管理员在托管工作台或独立 Desktop 打开账号菜单
- **THEN** About 和原有适用账号管理动作仍可达，Known operations 不出现；任务状态在对应对象或 Works 临时提示中可查

#### Scenario: Work 行内展示进行和失败
- **WHEN** 用户在列表启动 Work，随后该任务处于进行中或确认失败
- **THEN** 原行以紧凑状态和就近检查呈现结果，失败有原因与下一步；不同时堆叠重复的全局提示，独立诊断详情保留原 ID，不回填进度 drawer

#### Scenario: 未发布或已移除的 Work
- **WHEN** 导入尚未发布、创建尚未出现 Work 行，或删除后 Work 行已经移除
- **THEN** Works 列表按需显示对应任务及检查/详情，搜索和空列表不隐藏任务；无需进入账号菜单或新建操作中心

#### Scenario: Service 与 Apply 的原位恢复
- **WHEN** Service 控制或配置 Apply 失败、观察中断或仍在运行
- **THEN** 分别在对应 Service 管理区域或 Settings 中显示对象、状态、原因及只读检查；查看详情不切换其他 Service、不重载已有应用或丢弃草稿

#### Scenario: 详情显示真实诊断
- **WHEN** 用户展开失败任务详情，后端返回部分安全诊断和一个长 Operation ID
- **THEN** 可读到实际提供的字段、可用下一步及完整 ID；缺失原因被明确说明，未知字段不被猜测或以对象字符串展示

#### Scenario: 多任务与窄屏访问
- **WHEN** Works 存在多个无对象任务，使用 360px 界面、长名称和键盘查看并收起详情
- **THEN** 可识别和展开每个需处理的任务，状态文字及操作可达；长值不覆盖按钮或造成整页横向滚动，收起不取消执行或丢失恢复入口

#### Scenario: 原位反馈不改变列表几何
- **WHEN** Work 或 Service 的原任务从待机进入提交、进行、确认完成或需要检查
- **THEN** 相应对象的原状态位和动作表达事实，列表行、邻近对象与原导航不因普通等待或完成反馈增高、错位或移动；原任务详情与必要恢复仍可达

### Requirement: 全局账号与 Work 菜单具有显式作用域

**Identifier:** DUL-NAVSCOPE-001

托管 Desktop SHALL 在 Works 首页的全局 Desktop 菜单提供 Settings 命令。全局菜单、侧栏和获准的命令面板入口进入同一整页设置。Work 的行菜单和头部菜单仅承载该 Work 的命令。Quick setup 从缺配置入口及获准的设置或恢复流程可达。Work 请求只通过已打开 Work 的 Chat 辅助菜单进入并绑定该 Work，Service 过滤在同一检查器内显式选择。语言从全局菜单二级选择，不出现在 Work 局部菜单。

行菜单与已打开 Work 头部菜单 SHALL 以显式上下文区分，不从全局选择或草稿推测目标；两者的共有命令、名称和顺序保持一致：设置、Work 信息、导出、当前适用的停止命令、删除，危险操作分组。Start/Retry 等原快捷动作及真实状态准入继续保留。Work 菜单不直接列 Operation history、Find a previous export、Requests 或语言，不删除原操作记录、快照恢复、危险确认或业务能力：低频记录与原导出找回从 Work 信息的底部动作条直接进入所属独立上下文，当前未决反馈仍在原对象/任务区域可达。打开/返回无生命周期或 Run 副作用，权限变化或晚回调不把旧命令带到新上下文。

#### Scenario: Work 行菜单
- **WHEN** 用户在 Works 列表打开任一行菜单
- **THEN** 没有 Administration 或 Requests，命令目标绑定该行，不受上次打开Work影响

#### Scenario: 已打开 Work 的请求
- **WHEN** 用户打开有效 Work 后从其内部访问 Requests
- **THEN** 只查询该Work及显式Service过滤，返回保留会话/草稿/阅读位置，账号和行菜单不会出现同入口

#### Scenario: 管理与返回工作台
- **WHEN** 有权用户从 Works 全局菜单选择 Settings，再返回应用
- **THEN** 进入同壳整页设置，再恢复原列表和菜单触发器焦点。独立 CLI Desktop 不显示托管设置入口，私有接入边界照常校验

#### Scenario: 语言与菜单作用域互不替代
- **WHEN** 用户从全局账户菜单切换语言，或在 Work 列表行与已打开 Work 菜单间切换
- **THEN** Work 两处菜单保持相同共有命令且都没有语言入口，选择的语言仍应用到所有当前界面；管理/请求不被复制到错误层级

### Requirement: Session 列表提供紧凑管理入口

**Identifier:** DUL-SESSION-MANAGE-001

Session 选择器 SHALL 在标题右侧提供紧凑 New，并在每行提供独立于选择动作的菜单，包含 Rename、Auto name、Delete。名称、选中、命名等待及目标 Run 状态 SHALL 可区分；长名称可辨且不撑破窗口。Rename 预填当前名称并支持 Enter 保存和 Esc 取消，输入法组合不提交；删除确认 SHALL 表明逻辑移除和保留范围，活跃目标的 Delete 不可用并解释原因。列表滚动、键盘焦点、失败反馈和原目标归属 SHALL 在操作前后保持可理解。

#### Scenario: 操作非当前行
- **WHEN** 用户打开非当前 Session 的菜单并取消 Rename 或 Delete
- **THEN** 不切换当前会话、不提交修改，焦点返回原操作上下文

#### Scenario: 长列表和长标题
- **WHEN** 用户滚动列表至长标题行并通过键盘打开菜单
- **THEN** 列表保留位置、焦点可见，标题和确认说明不溢出视口

#### Scenario: 命名等待与执行中并存
- **WHEN** 同一 Session 正在执行且标题生成中
- **THEN** 两种状态均可辨，Delete 保持不可用且不隐式停止执行

#### Scenario: 无持久标题的稳定回退
- **WHEN** Session 没有持久标题，或列表顺序发生变化
- **THEN** 使用已加载首条用户消息摘要；没有可用摘要时按当前列表位置显示 Session 1、Session 2 等编号；列表变化后允许重排，真实身份不变，也不为标题额外读取历史

### Requirement: 紧凑工作台容器沿用默认样式与明确角色

**Identifier:** DUL-CONSISTENCY-001

Desktop SHALL 使用当前主题的共享语义令牌、字体、Piwork Logo 和控件/图标体系；命令菜单、选择 Pop 和信息 Pop 使用适合其角色的紧凑密度。账户、Work、Files、Service、Chat 的命令行图标、文字起点、行距及焦点规则一致，按任务和风险分组；不把确认窗、编辑器或进度视图强制套成命令菜单。Service 选择的名称、状态、选中槽与管理列保持对齐；大标题和空白不挤占轻量选择，选中、悬停和键盘焦点分别可辨。Core 连接 Pop 使用属性和对齐状态行，保留真实 Core 地址、检查时间及 Core/Runtime/Services/文件的分别判断和检查动作，不能用“Core 可达”冒充能力已就绪。长值完整可访问，中英文、窄屏及必要错误不被裁切。

Desktop 自有弹窗、抽屉、检查器及轻浮层，包括内嵌设置、首次配置及不同渲染入口，SHALL 按角色复用紧凑头尾控件。已有等效头部关闭时不重复提供关闭，无业务动作不显示底栏；动作按内容紧凑排列，不强制宽大或均分。

#### Scenario: 只读与有动作的检查器
- **WHEN** 在常规或 360px 视口打开操作记录，随后检查原任务或查看包详情
- **THEN** 记录无仅用于关闭的底栏；可用的核对、重试等动作就近可达，关闭或 Escape 回合法来源，不改变业务状态
- **AND** 任务检查器统一使用与 Work 信息栏一致的 44 CSS px 单行标题栏；标题用常规字重，长标题可换行，具名关闭不压缩热区，360px 宽时有效热区至少 44×44 CSS px

#### Scenario: 弹层与危险确认的角色不同
- **WHEN** 在窄屏或短视口从会话、技能、连接、Service、导入或管理入口打开弹层，并进入需确认的操作
- **THEN** 标题、正文与有效动作可读可达，长内容局部滚动，不挤出横向页面；轻浮层不用大标题或厚底栏，居中模态遵循既有紧凑 Dialog 与确认规则
- **AND** 必要确认保留后果、取消与明确提交，未保存和忙碌保护不变；取消、继续编辑等有业务含义的选择不当作重复关闭删除

#### Scenario: 命令菜单密度一致
- **WHEN** 用户依次打开账户、Work 行/详情、文件操作、Service 和 Chat 更多菜单
- **THEN** 共有命令使用同一紧凑控件语言，目标身份与危险组可辨；现有确认、未知锁和动作准入保持

#### Scenario: 选择列不随选中变化错位
- **WHEN** 服务名很长、选中项改变，且列表有 Ready/Failed/Disabled/无 Web 入口服务
- **THEN** 每行固定列对齐，真实原因和有效管理动作可访问；点击切换不自动启动服务

#### Scenario: Core 可达不等于能力可用
- **WHEN** Core 可达但 Runtime 未就绪或文件/Service 读取失败
- **THEN** 紧凑 Pop 分别显示实际状态、时间与检查/恢复，不能统一染为成功或伪造可用

### Requirement: Work 列表布局与空态提供同一任务入口

**Identifier:** DUL-CONSISTENCY-002

Works SHALL 采用最近打开图标和单一紧凑全量列表，两处都按 Work 而非 Service 打开。同一 Work 对应同一目的地，无网格切换。默认按名称浏览；支持真实状态筛选、名称或完整 ID 搜索。打开只导航，不暗中 Start。只有已确认整个 Work 集合为空时显示简单的首次创建引导：说明 Work 用途，沿用唯一的新建主动作和次级导入入口，不重复堆叠空态。首次未确认、读取失败、无匹配结果、Core 未准备以及无可见 Work 的未决任务各沿原状态与恢复呈现；不以营销插图、虚构对象或新向导填充空白。

托管及 CLI Desktop 的 Work 身份图标 SHALL 使用本地稳定标识或首字，区别于 Service。全量列表行高约 44 CSS px，状态、快捷动作与末尾菜单各自跨行对齐。长名称不得挤动动作；窄屏可调整排列，不重叠、不遮挡入口、不造成横向溢出。行菜单 SHALL 维持原 Work 目标、命令、准入及确认。

#### Scenario: 切换布局保留同一对象与搜索
- **WHEN** 用户按状态筛选并搜索 Work，切换侧栏展开与收起，再打开某个结果的更多操作
- **THEN** 过滤、真实状态和菜单目标一致，没有新的创建、启动或停止请求

#### Scenario: 真正空集合有下一步
- **WHEN** 有效身份确认 Work 集合为空
- **THEN** 显示简短用途与明确创建/导入动作，仍可看到原有无对象任务、身份与必要恢复

#### Scenario: 无结果和失败不冒充首次使用
- **WHEN** 有 Work 但搜索无匹配，或首次读取尚未确认/失败
- **THEN** 分别保留清空搜索、所属骨架或原错误重试，不显示“创建第一个 Work”来掩盖事实

#### Scenario: 网格菜单稳定在标题行右侧
- **WHEN** 在桌面和 360px 视口查看原先由网格提供的 Work 菜单入口
- **THEN** 网格及切换器已移除，统一由紧凑列表的行末菜单承接，长名称和状态不挤动菜单，目标和权限仍准确

#### Scenario: 最近图标不是应用目录
- **WHEN** 当前页面有已访问的可用 Work 或处于搜索中
- **THEN** 默认仅列最近访问的至多五个 Ready Work；搜索中或无有效记录时不占位，不提供按应用分组或行内应用启动器

#### Scenario: 紧凑列表保留对齐与操作
- **WHEN** 桌面或窄屏 List 显示有不同状态和长短名称的 Work
- **THEN** 同一视口下各行的状态、快捷动作和末尾菜单分别对齐、可见且不重叠；Start、Retry 或打开菜单不会同时触发行导航

#### Scenario: 键盘菜单保留目标与回焦
- **WHEN** 用户在列表用键盘打开某一 Work 的菜单，再按 Escape
- **THEN** 只显示该 Work 的合法命令；Escape 关闭菜单并把焦点还给该触发器，不提交操作或导航

### Requirement: Files 使用单行文件身份与左侧返回

**Identifier:** DUL-CONSISTENCY-003

Files 列表和文件详情 SHALL 采用与 Work 局部工具栏一致的紧凑密度；详情返回文件导航在左侧，文件名/路径和实际保存状态在一条工具栏中表达，不再重复一行相同文件标题。完整路径保持可访问，刷新使用统一图形、原控件和真实读取状态。文件编辑、版本/秒级修改时间保护、保存/放弃、重新读取及其失败/未知恢复保持；来自请求的返回来源继续准确，关闭/返回遇到未保存内容仍执行原保护，不因紧凑布局丢失身份、草稿或操作。文件列表的「名称 / 大小 / 修改时间」列头 SHALL 与上方路径栏使用同一主题表面色，保留分隔线、次级文字与列布局。

#### Scenario: 查看并返回文件
- **WHEN** 用户打开一个文本文件并返回列表
- **THEN** 左侧返回恢复原 Work/路径/阅读上下文，文件身份与保存状态只出现一次，没有隐式保存或刷新其他对象

#### Scenario: 未保存内容仍受保护
- **WHEN** 用户编辑文件后点击左侧返回或刷新
- **THEN** 原未保存决策和版本保护继续生效，取消离开保留完整草稿，刷新不暗中覆盖或重试未知写入

#### Scenario: 路径长且视口较窄
- **WHEN** 长文件路径或360px视口下查看文本/图片/不可编辑预览
- **THEN** 完整路径及必要动作仍可访问，标题不过度增高，不裁掉失败信息、编辑内容或保存动作

#### Scenario: 文件列头随主题与路径栏同色
- **WHEN** 用户在含文件条目的目录查看列表并切换浅色或深色主题
- **THEN** 列头与路径栏背景同色，仍用分隔线和次级文字区分层级，选择和文件操作保持原样

### Requirement: Settings 的紧凑呈现保留完整配置模型

**Identifier:** DUL-CONSISTENCY-004

Work Settings SHALL 紧接 Work 工作栏，自顶部展开，不垂直居中、不设分类侧列。页头不设「返回 Work」箭头；宽屏且侧栏展开时，页头左侧直接显示 Skills / Pi Packages / AGENTS.md 横向分类标签，仍保留可访问页标题；窄屏或侧栏收起时显示「Work 设置」标题，空间不足时标签换至下一行。标签以单条下划线标识已选项，键盘焦点与实际选择分开。保存与应用状态、条件操作和刷新在同一页头可辨。离开设置继续使用现有 Work 导航和草稿保护。

分类不混入 Skill 文件树；宽屏左侧搜索、添加和选择本 Work 的 Skill，右侧为对象操作、文件选择和编辑。Pi Packages 与 AGENTS.md 各用可用宽度。窄屏保留分类、对象、文件及动作。Skill 操作菜单标明目标，只提供详情和从此 Work 移除；单项 AGENTS 导入直接呈现。全部编辑共享草稿，现有包安装来源、详情、脑包检查和 Files 跳转完整可达；不再保留 Advanced、JSON 编辑/导入或 Core 副本替换入口，底层完整配置和未展示字段仍保留。

状态与文案 SHALL 使用现有双语体系，动作名称与结果保持一致。当前文件保存、共享草稿的整体保存状态、配置应用和 Work/runtime 运行事实分别投影；未保存与待应用可同时存在，active=null 不冒充已应用。普通一致状态只显示轻量结果，常规等待由原控件/固定状态位承接，不重复铺设成功 Alert、说明卡或通用提示。一个当前任务保留明确主动作，必要错误和安全恢复不为紧凑而隐藏；明确解决的旧失败可以退出主要视界，未确认写入、读取失效和真实运行故障不得据此退休。

#### Scenario: 在同一页头切换分类
- **WHEN** 用户切换三个顶部标签、Skill 和配套文件，在窄屏再操作并返回
- **THEN** 分类与所选对象、文件分别可辨；通过原有 Work 导航返回所选区域，未确认编辑受原草稿保护；正常一致时不常驻「放弃更改／保存全部」，必要时仍可处理草稿、核对结果或显式应用

#### Scenario: 侧栏切换不丢失页头控制
- **WHEN** 用户在宽屏展开或收起侧栏，或者在 360px 打开 Work 设置并遇到待应用状态
- **THEN** 页头不出现返回箭头，标题可访问且在窄屏或侧栏收起时可见，分类、状态、刷新及适用的「应用更改」不重叠或被裁切，仍可从现有导航进入 Service 或文件

#### Scenario: 空列表只说明一次
- **WHEN** 已确认此 Work 没有 Skill，或在非空列表中搜索无匹配项
- **THEN** 前者保留标题旁添加入口，正文只出现一次空态说明及添加主动作，两者打开同一 Core 选择或本机导入弹窗；后者显示筛选无匹配而非 Work 为空

#### Scenario: 保存不等于已应用
- **WHEN** 用户修改 Skill 文件、包启停或 AGENTS 并保存
- **THEN** 显示真实已保存待应用，只有明确 Apply 才观察生效；目录、副本、loaded 和行为核验不被合并为成功

#### Scenario: 非法 JSON 与跨分类草稿
- **WHEN** 用户在三个设置分类编辑文本并切换，或保存响应结果未确认
- **THEN** 不存在完整配置 JSON 输入及其解析切换阻塞；实际编辑共享同一草稿，失败或结果未确认保留内容与安全恢复，不自动 Apply 或重发

#### Scenario: 原功能在新布局仍可达
- **WHEN** 用户安装包、查看脑包候选或从设置打开源文件
- **THEN** 原支持来源、详情字段、准入与未保存保护完整，进入同 Work 的原文件并能按原规则返回

#### Scenario: 当前文件与整体状态各自真实
- **WHEN** 当前文件已保存，同一 Skill 的其他文件未保存，另有已保存配置待应用
- **THEN** 三种事实可以同时表达，不用一个全局状态覆盖其他含义，也不为说明差异常驻大型 Alert

#### Scenario: 已解决提示不形成新的恢复系统
- **WHEN** 当前确认读取和必要运行观测已证明某个已知失败不再影响当前任务，应用提示的退休另需 Core 确认 pendingApply=false
- **THEN** 仅退休其呈现，原诊断和必要未知锁保持；复用既有状态核对，不引入自动重放、后台任务或新的持久草稿

### Requirement: 生产基础控件跨入口共享同类状态

**Identifier:** DUL-PRIMITIVES-001

生产 Desktop（含独立 Service 外壳）及内嵌 Core 管理界面 SHALL 复用同一基础控件体系。主要、次要、描边、低强调、危险和链接按钮须可辨，大小、图标、禁用及加载处理一致。标准按钮 28px、行内按钮 24px，圆角约 5px；同组同密度按钮视觉等高、内容居中、间距一致。普通独立图标动作 SHALL 使用居中的 16px 图形、同一默认前景色和 32×32px 方形反馈底；命中区独立且不缩小已有热区，最小 28×28px。图形 SHALL 取自同一来源并按同一几何契约渲染：viewBox 24、圆头端点、`currentColor` 描边，尺寸只有 16（控件）、14（行内文字旁）与 20（空状态大图示）三档，笔画按尺寸反算使不同尺寸的视觉粗细一致。纯图标按钮 SHALL 同时提供可访问名称与可见提示。已有输入、文本区、表单选择、复选（含部分选中）、开关、提示、徽章、头像和分隔 SHALL 使用对应角色；纯值选择按实际需要使用原生或可搜索 Select，不把状态装饰变成操作，也不新增流程来展示组件。

#### Scenario: 基础控件保持可操作语义
- **WHEN** 用户用浏览器和键盘操作普通表单、图标按钮、开关或查看状态提示
- **THEN** 标签、选中、焦点和禁用状态可辨；单纯提示不占用焦点或承载唯一错误原因；加载期间不重复触发提交，现有业务准入与写入锁保持

#### Scenario: 命令菜单可遍历和退出
- **WHEN** 用户用方向键、Home/End、Enter、Tab 或 Escape 使用含选择项、子菜单、分隔、禁用项或快捷键提示的命令菜单
- **THEN** 聚焦、打开子级、返回父级及离开遵循命令菜单语义；禁用项无法触发、提示不注册新快捷键，外侧关闭和焦点移交遵守 DUL-007 与 DUL-OVERLAY-ROLE-001；Service/模型/Session 选择不改作命令菜单

#### Scenario: 居中弹窗与边缘面板即时收放
- **WHEN** 打开 Dialog 或从左、右、上、下配置进入的 Sheet
- **THEN** 边缘面板的入口方向不改变交互角色；模态正确管理焦点与背景，已有非模态面板不阻断背景；可关闭时立即收起且焦点回合法目标，危险、未保存与忙碌保护不被跳过，无额外退出动画

#### Scenario: 同角色默认跨生产入口生效
- **WHEN** 在同一主题、适用视口中，从启动或连接、Works、Work 内各区域或对象详情、独立 Service 外壳、Core Settings 或 Quick Setup 使用同一角色和尺寸的控件
- **THEN** 外观、语义图标及默认、焦点、选中、禁用和等待等适用状态遵守同一规则，不因入口或渲染实现而改变；局部布局及已有专用热区仍有效，启动静态回退保持可用，Service 应用文档不继承 Desktop 样式

#### Scenario: 图标尺寸与笔画跨界面一致
- **WHEN** 用户在同一界面或不同生产入口查看工具栏、菜单行、列表动作、输入区与空状态中的图形
- **THEN** 图形只使用约定的控件、行内与大图示三档尺寸，同一语义的图形在不同入口渲染为相同几何；不同尺寸的笔画视觉粗细一致，不出现大图示笔画明显偏重或小图示笔画明显偏细

#### Scenario: 图标按钮热区与提示一致
- **WHEN** 用户用指针悬停或用键盘聚焦只用图形表达动作的按钮
- **THEN** 该按钮的可访问名称与可见提示同时存在且与动作一致；热区不小于约定下限，且不小于本次改动前该动作的既有热区

#### Scenario: 工具栏、行内和对话的命中与显示分开
- **WHEN** 用户依次在工作区刷新、顶栏更多、行内复制、打开、更多以及 Chat 本轮信息入口的中心和热区边缘悬停、按住、松开并移出
- **THEN** 普通可用动作从进入热区起在图形中心显示相同的 32px 方形淡底，按下加深，松开回到适用状态，移开不残留悬停；不同热区不拉伸底色，不与相邻动作重叠，行高亮不淹没按钮
- **AND** 打开仍是真实链接，只有菜单实际打开才保持菜单高亮；提示、键盘焦点、减少动态效果和禁用遵循 DUL-TOOLTIP-001 与 DUL-PRIMITIVES-002/003

#### Scenario: 文字、图文、异步与紧凑角色
- **WHEN** 用户对比同组新建、普通及危险操作的适用状态，触发刷新或复制，并在窄屏使用紧凑输入区及对话框关闭键
- **THEN** 同组按钮对齐，按下相对悬停进一步加深，主次和危险仍可辨；等待和结果不移动相邻按钮，按真实结果反馈，失败或未确认不报成功，不重复提交
- **AND** 仅因受限空间或专用语义保留紧凑槽位和特殊反馈，沿用相应角色的状态和既有更大热区；长标签可换行，不裁剪焦点或产生整页横向滚动

### Requirement: 生产 Desktop 的居中 Dialog 采用统一紧凑外观

**Identifier:** DUL-COMPACT-DIALOG-001

托管与 CLI 共用的生产 Desktop、内嵌 Core Settings 和 Quick Setup 中的居中模态 Dialog（含既有入口）SHALL 使用统一的主题框体、遮罩、紧凑标题栏及正文分隔线，适用时使用共享具名关闭控件。桌面单行标题栏以 44 CSS px 为基准，360 CSS px 视口中关闭控件热区至少 44×44 CSS px；长标题可换行，正文可滚动且动作可达。宽度和正文布局按任务决定，footer 遵守 DUL-007。普通表单、Alert 和危险确认不互换角色；Sheet、Popover、菜单、Inspector 和非模态 Export 不因此成为居中模态。开关即时，不增加遮罩外关闭资格。

#### Scenario: Core Settings 与 Work 读取 Alert 采用同一默认样式
- **WHEN** 合法用户在托管 Desktop 的整页 Core Settings 打开添加模型对话框，或生产 Desktop 显示当前 Work 的读取失败 Alert
- **THEN** 两者使用相同的框体、遮罩、标题栏、分隔和关闭控件样式，允许不同的内容宽度；桌面单行标题栏为 44 CSS px；360 CSS px 下关闭按钮热区至少 44×44 CSS px，长标题、可滚动正文与动作可达，不发生整页横向溢出，浅深主题和中英文都可用

#### Scenario: 既有的输入、危险确认与测试共用紧凑外观
- **WHEN** 用户打开既有业务 Dialog，或在 Core Settings／Quick Setup 打开设置子窗、测试或未保存决策
- **THEN** 与默认样式共享框体（含边框、圆角、阴影）、遮罩、标题、分隔和适用的关闭控件，不因渲染实现改变；同类底部动作尺寸与角色顺序一致，长标签可以换行，原业务宽度需求、内容和主次、危险、禁用语义完整保留；既有无 × 的 Stop 确认不新增 ×

#### Scenario: 样式统一不改变关闭语义
- **WHEN** 用户通过显式控件或 Escape 关闭可关闭的居中 Dialog，或当前操作有未保存编辑、危险确认或提交保护
- **THEN** 替换外观不新增绕过路径或外部指针关闭资格；允许关闭时即时回到合法触发目标且不残留遮罩，拒绝或暂缓关闭时保留原业务保护，危险动作仍需显式确认

### Requirement: Works 顶栏以紧凑入口区分连接诊断与全局命令

**Identifier:** DUL-WORKS-CHROME-001

托管与 CLI 共用的 Works 目录 SHALL 采用可折叠的 220–240 CSS px 上下文侧栏与全宽主画布。品牌、全局命令、状态筛选、独立 Core 状态与账户菜单归侧栏，折叠或窄屏仍可展开访问。主画布顶栏与目录内容左缘对齐，不再叠加独立的居中品牌栏。Core 入口及检查连接操作以图标为识别线索，并提供中英文悬停和键盘聚焦提示及可访问名称。诊断 SHALL 复用 DUL-OVERLAY-ROLE-001 的锚定非模态 Popover，不推移列表；按 DUL-CONSISTENCY-001 保留真实地址、检查时间、独立能力结果和错误。Works 的「更多」SHALL 不重复显示 Core 地址，并保留现有身份信息、命令及权限边界。

#### Scenario: 从紧凑顶栏查看诊断
- **WHEN** 用户从原顶栏已迁入侧栏的 Core 连接入口用指针或键盘打开诊断
- **THEN** 诊断锚定入口，不移动列表、不添加遮罩或焦点陷阱；外侧点击关闭且原目标动作生效，跨边界拖选不误关，Escape 关闭并回到仍有效的触发器；不显示内联诊断栏

#### Scenario: 检查等待和失败不冒充新确认
- **WHEN** 用户用刷新图标检查连接，结果延迟或本次读取失败
- **THEN** 保持操作位置与既有只读检查、防重复保护；呈现等待或错误，不把旧结果当成新确认，不给失败的读取填写新的确认时间；Core 可达性及 Runtime、Services、文件结果仍分别表达

#### Scenario: 顶栏与目录内容同轴
- **WHEN** 用户在宽窗口或 360 CSS px 下打开 Works 目录
- **THEN** 目录标题与列表同轴，工作栏紧凑；宽屏折叠释放画布空间，窄屏可打开和关闭侧栏，品牌、Core 与账户均可达

#### Scenario: 两种语言和窄屏仍可操作
- **WHEN** 用户在中英文和浅深主题下使用宽屏或 360 CSS px 的 Works 页面
- **THEN** 图标按钮仍可区分，提示与可访问名称准确，长地址和错误可完整访问，检查和关闭可达，页面不产生横向溢出

#### Scenario: 全局菜单只保留所属上下文和获准命令
- **WHEN** 用户在托管或 CLI 的 Works 页打开「更多」或选择语言
- **THEN** 菜单不重复 Core 地址；仅显示原有适用的命令与身份信息，保留 Settings、About、导出日志、语言、切换 Core、退出的既有模式与权限条件以及菜单键盘规则

### Requirement: Works 目录以纯图标和轻反馈组织常驻动作

**Identifier:** DUL-WORKS-CONTROLS-001

托管与 CLI 共用的 Works 目录 SHALL 使用一致的语义图标、对齐和轻量反馈。目录头部 SHALL 是一条工具带，包含当前目录标题、搜索、刷新与目录动作，下面依次为有记录时的最近图标和结果列表；状态筛选显示所属计数，结果数跟随列表，未确认不报零。新建使用加号语义并作为目录唯一的主样式；目录工具带中的新建 SHALL 使用带文字的紧凑主按钮，其可访问名称与可见文字一致，刷新、导入、搜索框清空、行菜单使用图标。空集合解释用途并复用同一组入口。每行按真实状态提供低强调快捷动作，悬停、键盘聚焦或触屏都可用，打开、启动及重试可带简短文字，图标区分打开、启动、重试与检查。每个纯图标入口 SHALL 有当前界面语言的可访问名称与符合 DUL-TOOLTIP-001 的悬停、键盘聚焦提示。只改变目录呈现，继续遵守 DUL-007、DUL-CONSISTENCY-002、DUL-PRIMITIVES-001 与 DUL-WORKS-CHROME-001。

#### Scenario: 常驻动作不与目录信息争抢注意力
- **WHEN** 用户浏览宽屏或 360 CSS px 的 Works 目录、真正空集合或搜索结果
- **THEN** 除工具带的新建主按钮外，操作保持低强调；空集合不重复创建按钮；搜索依旧是有占位、筛选和现有清空行为的具名输入框，输入和相邻控件等高对齐
- **AND** 列表状态、快捷动作与更多菜单列对齐；名称、标识和状态文字可读，长名称不挤压动作，页面不横向溢出
- **AND** 文字菜单、确认、空态引导和必要恢复说明保持文字，不被常驻图标规则替换

#### Scenario: 单条工具带承载标题、搜索与目录动作
- **WHEN** 用户在宽屏打开已有若干 Work 的 Works 目录
- **THEN** 目录标题、搜索、刷新、导入与新建处在同一条横向带内，相邻控件基线对齐，带高保持在目录页紧凑层级；标题不折行，搜索在可用空间内伸展但不挤压缩小相邻动作
- **AND** 没有近期记录时直接呈现结果，身份和范围可从侧栏及账户入口查阅

#### Scenario: 窄屏工具带与列表行仍完整可操作
- **WHEN** 用户在 360 CSS px 宽度浏览 Works 目录
- **THEN** 工具带保留单行关键动作，搜索可展开，收纳的次要动作和过滤仍可达；列表行允许局部调整排列，右侧快捷动作与行菜单保持可达且不覆盖名称、标识或状态文字，页面不横向溢出

#### Scenario: Hover 不掩盖焦点、选中或等待
- **WHEN** 用户在中英文与浅深主题下悬停或使用 Tab 聚焦图标入口，切换状态筛选、打开菜单，或等待已有操作完成
- **THEN** 次要动作默认低强调；按钮 Hover 仅以淡底和必要的图标颜色反馈，行背景变化更弱，搜索 Hover 仅轻变边线；没有放大、抬升或布局跳动
- **AND** 选中、已打开、不可用、等待与键盘焦点仍可辨；提示紧邻其触发控件，不替代可访问名称或点击入口；同一操作从普通态到等待态不推移相邻动作

#### Scenario: 行内悬停背景跟随当前操作
- **WHEN** 用户在浅色或深色主题下，从行内空白依次移入可用的复制完整 Work ID、打开或该位置的其他快捷动作、更多，再移回行内空白
- **THEN** 整行保持轻微高亮，指针进入操作热区时该操作 SHALL 立即开始显示明显区别于行底色的中性背景，不等待文字提示
- **AND** 切换时上一个操作的悬停背景恢复，回到空白时只保留行高亮；图标、热区和相邻控件均不位移
- **AND** 悬停不覆盖按下、禁用、键盘焦点或菜单展开态，文字提示仍遵循 DUL-TOOLTIP-001

#### Scenario: 悬停提示锚定所属控件
- **WHEN** 用户悬停或键盘聚焦 Works 目录与侧栏的纯图标入口，包括刷新、导入、搜索清空、已移除 Work 任务入口、行内复制和菜单，以及折叠后的侧栏图标
- **THEN** 提示按 DUL-TOOLTIP-001 紧贴实际触发控件并保持固定间隙，优先在上方居中，顶端空间不足则向下翻转，不以整组工具带、行内动作组或顶栏作为定位基准
- **AND** 只按视口可用空间调整，不远离触发控件；行菜单「更多选项」不横向覆盖同一行的「打开」
- **AND** 提示完整处于视口内，不覆盖自己的触发控件，不接收指针也不改变控件热区；滚动、缩放与菜单展开后提示的位置和可见性随之更新，不残留

#### Scenario: 改为图标后仍只执行原意图
- **WHEN** 用户用鼠标或键盘操作行快捷动作、搜索后折叠侧栏，或打开／退出 Core 诊断与全局或行菜单
- **THEN** 打开 Work 仍为指向该 Work 的真实链接，不启动 Work；启动、重试、只读检查与菜单继续按原状态、权限、目标、确认、防重复与回焦规则工作，不同时触发导航
- **AND** 折叠侧栏保留查询和过滤结果、不提交业务命令；Core 诊断继续是锚定的非模态浮层，真实状态、权限与原菜单行为不变

### Requirement: 控件的悬停与按下反馈不改变几何

**Identifier:** DUL-PRIMITIVES-002

按钮、图标按钮与低强调命令行 SHALL 在悬停时只改变底色，不改变边框颜色、边框宽度、尺寸、位置或文字粗细。过渡 SHALL 为 120ms 量级的缓出，只作用于背景、边框与文字颜色，不使用全属性过渡。按下 SHALL 使用中性加深，不复用选中底色。悬停反馈 SHALL 弱于选中态与键盘焦点。系统要求减少动态效果时 SHALL 立即到终态且无过渡。深色主题 SHALL 提供等价中性值，不新增主题设置或持久状态。

#### Scenario: 悬停不改变边框与几何
- **WHEN** 用户把指针移入或移出静息时无可见边框的低强调图标按钮
- **THEN** 悬停期间不出现原先不存在的边框，按钮的尺寸、位置与内部图形位置保持不变，只出现柔和底色变化

#### Scenario: 悬停弱于选中
- **WHEN** 同一界面同时存在被选中的控件与处于悬停的同类控件
- **THEN** 选中态仍由较强底色与选中边框表达，悬停态不与之混淆，也不因悬停让未选中项看起来已被选中

#### Scenario: 按下不复用选中语义
- **WHEN** 用户按下普通、低强调或主按钮
- **THEN** 按下反馈使用该角色自身的中性加深，不出现选中底色所表达的含义，松开后回到悬停或静息态

#### Scenario: 减少动态效果与深色主题
- **WHEN** 系统要求减少动态效果，或浏览器选择深色主题后用户悬停与按下控件
- **THEN** 减少动态效果时直接到终态且无过渡；深色主题下悬停与按下使用该主题的等价中性值，状态可辨且悬停仍弱于选中

### Requirement: 同一控件角色在业务页面继承统一呈现

**Identifier:** DUL-PRIMITIVES-003

托管与独立 Desktop、Core 设置和 Quick Setup SHALL 共享语义颜色、字号、字重、间距、圆角、图标和控件状态。相同主题、尺寸及状态的同类控件 SHALL 在页面样式全部生效后保持一致，遵守 DUL-007、DUL-PRIMITIVES-001/002 和 DUL-COMPACT-DIALOG-001。页面可以决定内容、排列、宽度、换行与滚动，保留必要的特殊热区及交互角色，不得用页面专属外观覆盖基础控件状态。

普通低强调纯图标动作（含等价链接、菜单入口、关闭键及窄屏纯图标形态）SHALL 在静息和禁用时透明且无可见边框，禁用以弱化图形区分。可用时悬停和按下遵循 DUL-PRIMITIVES-002，同类图标菜单 SHALL 仅在菜单实际展开期间保持展开高亮。等待、真实选中、焦点和危险语义不得被悬停取代，提示遵循 DUL-TOOLTIP-001。

#### Scenario: 设置页样式加载后按钮一致
- **WHEN** 用户从 Works 进入 Core 设置或首设，在同一主题查看同角色的禁用、等待和普通按钮
- **THEN** 相同状态的背景、文字、边框、圆角及焦点规则一致，等待可辨，操作不会重复提交，切换主题后仍一致

#### Scenario: 改动共享控件
- **WHEN** 调整所有标准按钮的按下反馈
- **THEN** 原生模板与组件渲染的同角色按钮共同生效，无需逐页补样式，选中状态仍可区分，按钮和邻近内容不跳动

#### Scenario: 业务布局保留差异
- **WHEN** 窄屏对话框关闭键需要更大热区，或设置行容纳长标签
- **THEN** 热区和换行按所属角色生效，图形、危险语义、键盘焦点和可达性保持，不改变其他控件或嵌入的 Service 页面

#### Scenario: 不可用的专注不冒充选中
- **WHEN** 用户在没有可专注 Service 的 Work 进入或刷新 Files，移入并按下顶栏的「专注」
- **THEN** 该图标保留原位置且明显弱化，无常驻灰框、悬停底或按下反馈，不能触发专注；Chat 的「专注对话」仍按自身条件可用
- **AND** 有可专注 Service 时入口按原条件可用，进入专注与恢复布局的行为不变

#### Scenario: 可用图标的反馈只跟随当前操作
- **WHEN** 用户在工具栏、侧栏、行内、弹窗或检查器移入相邻普通图标动作，按下、松开再移到空白
- **THEN** 进入热区即开始与 Works 复制完整 Work ID 一致的淡中性底反馈，不等待文字提示；按下再加深，松开后回到适用状态，移走或切换后旧悬停底消失
- **AND** 行高亮比对应按钮悬停更弱，图形、热区、相邻内容不位移，原有热区不缩小

#### Scenario: 菜单展开与面板可见不是同一状态
- **WHEN** 用户打开 Works 行、Work 顶栏、Files、Agent 或设置中同类图标菜单，将指针移入菜单，再按 Esc 关闭
- **THEN** 只有实际打开的菜单入口保持区别于悬停的展开高亮，关闭后消除展开高亮，按当前指针和键盘焦点呈现并按原规则回焦
- **AND** 侧栏或 Chat 默认可见、编辑器展开不使显隐入口冒充打开的菜单；真正的切换选中保持可辨

#### Scenario: 保留禁用、等待和键盘反馈
- **WHEN** 用户遇到原生禁用或仍可聚焦但不可执行的普通图标动作，或操作进入等待和返回结果
- **THEN** 两种禁用均不出现可点击的悬停或按下反馈，原焦点规则、原因提示和防重复保护保留；进度和结果仍可辨，等待本身不额外禁用原本可用的入口
- **AND** 可键盘访问的入口保留当前语言的可访问名称、清晰焦点和即时键盘提示，鼠标连续停留 500 ms 才显示已有文字提示；主动作、错误和危险反馈保留各自语义

### Requirement: Desktop 的控件说明统一延时悬停与即时键盘提示

**Identifier:** DUL-TOOLTIP-001

Core 托管与 CLI Desktop 的自绘悬停文字提示、Chat 消息提交状态提示及原本仅靠原生标题解释操作的控件 SHALL 采用同一提示规则。范围包含目录、工具栏、侧栏、Work 与应用外壳、Files、Chat、Work 设置、Core 设置、首次配置及弹窗内控件。鼠标连续停留在同一控件 500 ms 才显示说明，键盘可见焦点立即显示，控件本身的轻反馈不等待。提示 SHALL 保留当前语言、状态含义、独立可访问名称和焦点指示，不重复显示原生及自绘提示，不改变热区、布局、业务动作或触屏使用方式。

#### Scenario: 快速扫过和跨控件停留
- **WHEN** 鼠标在多个有提示的控件间快速扫过，最后停在其中一个上
- **THEN** 每次换控件重新计时，不满 500 ms 不弹出说明，满 500 ms 显示当前控件的唯一提示；同一控件内跨图标和文字不重新计时
- **AND** 不会延后弹出已离开的控件说明，触屏可直接执行原操作

#### Scenario: 键盘访问和关闭
- **WHEN** 用户用 Tab 聚焦有提示的控件，或在提示待显示或已显示时按 Esc、移走对应指针、移出对应焦点、展开所属菜单或切换页面
- **THEN** 键盘可见焦点立即获得说明且焦点环可辨；对应触发结束、被取消或失效时立即结束等待或收起提示，Esc 后不会因旧计时或同一次停留重新弹出
- **AND** 菜单展开期间不叠加触发器提示；不改变既有菜单和对话框的关闭、回焦与操作规则

#### Scenario: 主题、方位与视口
- **WHEN** 用户在中英文、浅深主题或窄屏下查看提示，包括顶栏和弹窗边缘，或在提示显示时滚动、缩放
- **THEN** 提示紧凑、无阴影，浅色主题深底浅字，深色主题浅底深字；紧邻触发控件上方居中，空间不足优先翻到下方，再按可用空间避让边缘，长文案可换行
- **AND** 提示在视口内可读，不遮住自身控件，不接收指针，不改变布局；随目标更新位置或在目标失效时收起，无错位残留

#### Scenario: 特殊提示与内容标题分离
- **WHEN** 用户查看全局命令、Chat 发送中、失败或提交未知图标的说明，或查看被截断的名称、路径和用户提供的内容
- **THEN** 操作与提交状态仅显示一份统一提示，保留状态区分、点击详情及既有恢复保护；内容全文的原生标题、用户内容与第三方 Service 内部行为不变，不给无提示的普通文字新增提示

### Requirement: Desktop 仅加重页面和弹窗主标题

**Identifier:** DUL-TYPOGRAPHY-001

Core 托管和 CLI Desktop 的自有界面 SHALL 仅将页面主标题及对话框主标题显示为字重 600，其他界面文字统一为 400。此规则补充 DUL-PRIMITIVES-003，覆盖启动与连接、工作区、Work 各视图、独立 Service 窗口外壳、设置和首次配置。交互状态 SHALL 不改变字重，仍按原有方式区分状态。保留字体家族、字号、配色、布局与交互；聊天内容的 Markdown 语义、代码和文件原文格式及 Service 自身样式 SHALL 不受界面字重规则影响。

#### Scenario: 同一 Work 在不同位置保持常规字重
- **WHEN** 用户查看同时出现于「最近打开」和工作区表格的同一 Work，切换侧栏筛选并打开更多菜单
- **THEN** 「工作区」主标题为 600；品牌文字、侧栏、计数、分区标题、首字母、两处名称、表头、状态、ID、搜索、按钮、菜单及提示均为 400
- **AND** 悬停、聚焦、按下、选中和展开时文字不增重，仍能辨别当前选择和操作反馈，无新增遮挡或错位

#### Scenario: 弹窗与非弹窗容器按用途区分
- **WHEN** 用户查看「关于 Piwork」或确认弹窗，再查看命令菜单、信息浮层、操作记录或侧面板
- **THEN** 对话框主标题为 600，框内品牌文字、分区标题、表单、说明及操作为 400；菜单、浮层和侧面板自身标题与内容为 400，不因使用弹层承载而加粗

#### Scenario: 页面和控件跨入口保持一致
- **WHEN** 用户查看启动和连接页、Work 设置，或进入托管 Core 设置与首次配置，页面样式全部生效后切换页签并打开子对话框
- **THEN** 页面及子对话框各自主标题为 600，页签、字段标签、输入值、列表、辅助说明、错误提示与按钮均为 400；中英文、浅深色与窄屏均保持规则，长文本沿用原有换行或省略策略且无新增裁切

#### Scenario: 工作内容与界面文字分开呈现
- **WHEN** 用户在 Work 中阅读带强调和代码的聊天回复、查看文件、管理服务或在独立窗口打开服务
- **THEN** 聊天工具、文件列表和服务管理控件等自有界面文字使用 400，只有相应页面或对话框的主标题使用 600
- **AND** 回复中的强调与代码、文件原文和应用自己的页面维持原有格式，独立窗口仅改变 Piwork 外壳的界面字重
