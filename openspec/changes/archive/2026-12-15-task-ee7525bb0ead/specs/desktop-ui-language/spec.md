# Spec Delta

## MODIFIED Requirements

### Requirement: Work 打开后直接进入 Service 与 Agent 工作区

**Identifier:** DUL-002

Desktop SHALL 以独立 Work 列表为首层；打开 Work SHALL 进入该 Work 专属面板，常规布局用单行工作栏展示 Work 名称、真实状态、当前对象、Chat 显隐、信息与所属操作；侧栏提供返回 Works、应用、Files、Work 设置，不列其他 Work，折叠后仍可切换和返回。同一有效身份重新进入时 SHALL 优先恢复本页面会话上次明确选择且仍有效的应用/端口或文件位置；首次进入或没有有效区域记录时，若有可访问 Service，默认 SHALL 优先显示上次选中且仍可用的 Service，否则显示一个已就绪的默认 Web 入口；其真实可交互页面为主区域，Agent 当前 Session 对话为可输入的辅助栏。首次进入或无可恢复区域，且已确认没有可访问 Web 入口、Work 对话准入成功时，Agent 对话 SHALL 成为主区域，Chat 不常驻显示 Service 空态或无可访问 Service 的 Alert；Service 状态和原因在所属 Services 上下文可查；Work 停止时 SHALL 显示启动与历史保留提示，不承诺读取 Session/Run。Desktop SHALL 不设置必须先经过的 Work 总览页。多个 Service SHALL 能在 Work 内切换并看到各自状态；聊天可聚焦为主区域，返回后恢复 Service/端口选择、当前 Session 及 Desktop 自己的阅读位置和非敏感草稿；任意 Service 网页内未保存表单、滚动和跨窗口同步 SHALL 不被外壳作通用保证。Service 可弹出独立窗口，Work 对话仍保留。Files 与设置 SHALL 在同一 Work 中打开；应用和文件共用同一可调宽、可折叠、可全屏的 Agent Chat。信息临时替换 Chat，不并排开第二栏；无独立 Chat 页签、浮动 Agent 入口或第二层模块工具栏。Run、Operation 与日志按所属对象打开详情。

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

Service 选择器 SHALL 以轻量触发器和紧凑 Pop 显示名称、真实状态、固定选中槽及管理动作列，选中项变化不得挤动其他行的列。主 Header 与选择器不展示技术端口，声明端口与合法多入口选择归所属管理详情。无 Web 入口或不可用服务仍可被管理，不伪造应用入口；切换不自动启动、不改变当前 Chat Session、不猜测端口。管理子视图可在该 Pop 内展开，日志和长技术信息在其所属区域滚动，危险确认仍使用原确认容器。Service 工具栏保留既有布局、Focus、外部打开与更多图标职责，外部打开只保留一个明确动作，不在更多菜单重复独立窗口或管理命令。复制访问链接和独立外壳兼容行为保持，长名称、键盘和窄屏可操作。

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
- **WHEN** 同一请求关联多次 Run，最近 Run succeeded 而请求 waiting_result，用户从全 Work 或当前 Service 入口查看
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

#### Scenario: 切换不可用或多端口服务
- **WHEN** 用户选择 Starting/Failed/Stopped Service 或更换合法声明端口
- **THEN** 选择器保留名称/状态及当前选择，显示真实访问原因，旧响应不替换新对象，不自动 Start，不改变 Chat Session

#### Scenario: 没有 Service 时直接使用 Chat
- **WHEN** Work 已确认没有 Service，或没有可访问的 Service，且对话准入成功
- **THEN** Chat 可直接使用，不在 Session 或消息区插入无 Service 的蓝色 Alert；Services 入口仍能说明真实状态

#### Scenario: Work 控制等待保持工作区位置
- **WHEN** 用户启动或控制 Work，提交及已接受任务仍在等待
- **THEN** 提交反馈在原控件，实际阶段在原对象状态位置；标题、导航、其他交互目标及已打开的应用不因普通等待新增状态块而移位，实际失败和恢复仍可访问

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

图标、当前 Piwork Logo 和紧凑头部 SHALL 遵守 UIL-V13-CHROME-001；通知与固定槽遵守 UIL-NOTICE-001。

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

MVP SHALL 以 DUL-016 能力矩阵的完整路径、正确状态与影响、有效反馈和返回、整洁一致且可操作的界面作为质量门槛。新页面、导航、控件或动效 SHALL 对应具体任务需要；不将主题编辑器、通用设计系统或独立高保真样板阶段设为 MVP 前置交付。基本流程缺失或误操作问题 SHALL 在交付前修复，不能以 MVP 或后续视觉打磨为由省略。

#### Scenario: 评审 MVP 是否可以交付
- **WHEN** 基本操作、状态、错误恢复、返回与界面可读性已通过验收，但尚未增加装饰动效或独立高保真样板
- **THEN** 不因缺少这些装饰或样板阻止 MVP 交付；基础流程缺失、状态误导或动作被遮挡仍须修复

#### Scenario: 增加一个文件分析功能
- **WHEN** 后续变更设计用户上传文件并请 AI 分析
- **THEN** 说明其管理资料/分析改进场景，沿用 Files 与 Agent 的入口和来源规则，提供真实执行与恢复，不要求普通用户先学习 WebDAV

#### Scenario: 新增技术设置
- **WHEN** 功能需要修改 MCP 或资源策略
- **THEN** 沿用现有 CLI/API 的完整配置能力；网页 Settings 仅保留 Skills、Pi Packages、AGENTS.md，不再提供 Advanced/完整 JSON；不在默认 Service 工作区增加技术表单或平台密钥输入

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

### Requirement: Settings 的紧凑呈现保留完整配置模型

**Identifier:** DUL-CONSISTENCY-004

Work Settings SHALL 以分类导航、分类内对象选择和编辑区组织 Skills、Pi Packages、AGENTS.md；分类导航不混入 Skill 文件树，文件在所属编辑区选择。宽屏使用明确分栏，窄屏保持分类、对象、文件及动作可达，键盘焦点与实际选择分开。Skill 操作菜单标明目标，只提供详情和从此 Work 移除；单项 AGENTS 导入直接呈现。全部编辑共享草稿，现有包安装来源、详情、脑包检查和 Files 跳转完整可达；不再保留 Advanced、JSON 编辑/导入或 Core 副本替换入口，底层完整配置和未展示字段仍保留。

状态与文案 SHALL 使用现有双语体系，动作名称与结果保持一致。当前文件保存、共享草稿的整体保存状态、配置应用和 Work/runtime 运行事实分别投影；未保存与待应用可同时存在，active=null 不冒充已应用。普通一致状态只显示轻量结果，常规等待由原控件/固定状态位承接，不重复铺设成功 Alert、说明卡或通用提示。一个当前任务保留明确主动作，必要错误和安全恢复不为紧凑而隐藏；明确解决的旧失败可以退出主要视界，未确认写入、读取失效和真实运行故障不得据此退休。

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

托管与 CLI 共用的 Works 目录 SHALL 使用一致的语义图标、对齐和轻量反馈。目录头部 SHALL 是一条工具带，包含当前目录标题、搜索、刷新与目录动作，下面依次为有记录时的最近图标和结果列表；状态筛选显示所属计数，结果数跟随列表，未确认不报零。新建使用加号语义并作为目录唯一的主样式；目录工具带中的新建 SHALL 使用带文字的紧凑主按钮，其可访问名称与可见文字一致，刷新、导入、搜索框清空、行菜单使用图标。空集合解释用途并复用同一组入口。每行按真实状态提供低强调快捷动作，悬停、键盘聚焦或触屏都可用，打开、启动及重试可带简短文字，图标区分打开、启动、重试与检查。每个纯图标入口 SHALL 有当前界面语言的可访问名称与悬停、键盘聚焦提示。只改变目录呈现，继续遵守 DUL-007、DUL-CONSISTENCY-002、DUL-PRIMITIVES-001 与 DUL-WORKS-CHROME-001。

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

#### Scenario: 悬停提示锚定所属控件
- **WHEN** 用户悬停或键盘聚焦 Works 目录与侧栏的纯图标入口，包括刷新、导入、搜索清空、已移除 Work 任务入口、行内复制和菜单，以及折叠后的侧栏图标
- **THEN** 提示出现在该控件自身旁侧并保持固定间隙：工具带入口在控件下方，行内动作与侧栏入口紧贴所属控件的旁侧或上方，不以整组工具带、行内动作组或顶栏作为定位基准
- **AND** 提示与所属控件中心对齐或按所选旁侧自然对齐，偏移只用于避让视口边缘；仅当所选方向在视口内放不下时翻转到相反方向，不为了避让无关控件把提示移到远离触发控件的位置
- **AND** 提示完整处于视口内，不覆盖自己的触发控件，不接收指针也不改变控件热区；滚动、缩放与菜单展开后提示的位置和可见性随之更新，不残留

#### Scenario: 改为图标后仍只执行原意图
- **WHEN** 用户用鼠标或键盘操作行快捷动作、搜索后折叠侧栏，或打开／退出 Core 诊断与全局或行菜单
- **THEN** 打开 Work 仍为指向该 Work 的真实链接，不启动 Work；启动、重试、只读检查与菜单继续按原状态、权限、目标、确认、防重复与回焦规则工作，不同时触发导航
- **AND** 折叠侧栏保留查询和过滤结果、不提交业务命令；Core 诊断继续是锚定的非模态浮层，真实状态、权限与原菜单行为不变
