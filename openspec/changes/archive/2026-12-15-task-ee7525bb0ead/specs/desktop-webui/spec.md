# Spec Delta

## MODIFIED Requirements

### Requirement: 以统一语言组织可操作的 Work 工作区

**Identifier:** DWUI-002

Desktop SHALL 落实 DUL-001—007、DUL-010、DUL-016 的对象、容器、中英文文案及当前主题的语义配色规则。Work List SHALL 独立展示搜索、New Work、Import、账号、按需出现的无可见 Work 任务提示与对齐的状态/动作列；原操作按所属任务查找，不提供全局 Known operations 入口。打开 Work SHALL 直接进入专属面板，无跨 Work 侧栏或强制概览；应用与 Files 为画布内容，Chat 是唯一辅助栏或其放大状态，Work Settings 明确可达。

首次进入且无当前身份的有效上次区域时，可用 Service SHALL 为默认主区域，同一 Session 的 Agent 输入保留在辅助栏；首次进入且无有效上次区域时，确认无可用 Service 且对话准入成功才自动聚焦同一个 Chat。停止状态 SHALL 展示 Start、配置、Export 与历史保留提示，不新读历史。切换区域 SHALL 保留当前 Service/端口、Session 和本页面非敏感草稿；不承诺任意应用内部未保存表单的恢复。所有列表 SHALL 区分加载、真正空集合、错误和带时间的旧内容。

共同颜色/字阶/间距/控件 SHALL 可集中修改；360px 无整页横向溢出，长名称和技术标识可完整读取/复制，危险/编辑弹层按 DUL-007 管理焦点及未保存确认。交付 SHALL 提供当前评审原型和既有生产能力到实际入口、状态及验收记录的对应。已选 A1 `piwork-shared-rail-v2` 确定页面层级与共享右栏，沿用现行控件与主题规范；未演示的现有能力继续可达，原型证据不代替真实生产行为。

同一有效身份的当前页面生命周期内，重新进入 Work SHALL 优先恢复上次仍有效的应用及端口或文件目录与已打开文件，以及仍存在且有权访问的 Session；无有效恢复目标才使用默认规则。设置、聊天和临时检查不覆盖上次画布选择。恢复目标的读取使用该区域稳定外壳，不先强制切往 Services。恢复目标确认失效 SHALL 说明原因并按有效文件位置、可用应用或准入后的对话回退；显式深链失败留在所属目标提供正确恢复，不静默跳转其他内容，不能因后台加载晚到覆盖用户的新选择。离开脏文件/配置仍需既有确认；不将草稿或选择持久化到另一身份。

最后确认可用的 Work/Service 仅遇到状态观察网络错误、超时或暂时服务错误时，Desktop SHALL 保留同一已挂载应用视口与工作区，标记状态未确认及安全重查入口；不能因该读取错误卸载再创建 iframe、清除草稿或抢焦点。保留画面不表示刷新授权或确认 Ready，不扩大新动作准入；已确认停止/删除、停止目标接受、真实资格撤销及身份失效仍按原规则限制能力和撤销访问。

Desktop SHALL 按主流程、对象管理、全局管理分层：Ready Work 优先直接 Open，Stopped 保留 Start；Stop 与 Work information 在所属 Work 更多菜单；About Piwork 在账号下拉，Known operations 不作为账号菜单入口。Files 空选择提示不占独立行，批量动作在已有工具栏；Service/Agent请求入口使用有可访问名称的就近图标，分别保留当前Service与全Work作用域。账号下拉外侧关闭不受背景草稿/任务阻碍，不扩大其他确认窗规则。

Service/Chat 工作区 SHALL 支持 DUL-002 的可拖动与键盘分隔、普通 Chat 折叠、专注返回及窄屏恢复；单纯布局变化不得切换 Session、清空文字/图片草稿、丢失 Desktop 阅读位置或重载同一授权 iframe。显隐控件归当前画布的单行工作栏或专注布局的 Service Header，不再有 Chat Tab 或常驻浮动入口；Chat 自身的导航、窄屏覆盖层关闭和专注返回保持。比例及显隐只在当前身份页面内按 Work 恢复；无有效记录或刷新使用默认布局。外壳 SHALL 使用真实剩余视口高度并按 DUL-007最多保留一条 StatusLine，不修改嵌入 Service 业务内容。Works 目录紧凑动作和账号身份呈现 SHALL 仍提供完整操作目的和已有权限边界。

#### Scenario: 从列表进入并切换区域
- **WHEN** 用户打开有就绪 Service 的 Work，切到 Files、聚焦 Chat，再返回 Service
- **THEN** 始终保留 Work 身份，Service 为原选择，对话使用同一 Session 和草稿，不产生额外 Run

#### Scenario: 错误不是空列表
- **WHEN** Work 查询失败或返回空数组
- **THEN** 分别显示错误恢复入口或 New Work/Import 空态，不用零计数覆盖查询失败

#### Scenario: 列表与窄屏可操作
- **WHEN** 多种状态、长名称 Work 在宽屏及 360px 显示，用户通过键盘操作行按钮
- **THEN** 状态/动作保持可读且布局对齐，按钮不同时触发行导航，焦点与弹层返回位置正确

#### Scenario: 重进同一 Work 恢复上次区域
- **WHEN** 用户切到笔记应用或在 Files 子目录使用 Chat 后返回 Works，再点同一 Work 的最近图标或列表名称
- **THEN** 恢复其有效区域与对象；加载不强制先展示 Services，无额外 Start、Session 创建或 Run，失效路径在 Files 内说明并回到可访问位置

#### Scenario: 一次观察失败不销毁可用视口
- **WHEN** 已挂载 Service 有输入，Work 状态 GET 暂时失败后恢复
- **THEN** 同一 iframe 及祖先保持连接，文档不重载、草稿和焦点保留，显示未确认及恢复；没有绕过服务端授权或将错误当成新的 Ready

#### Scenario: 确认停止或身份撤销不能保留可用假象
- **WHEN** 显示旧应用期间取得 Stop accepted、stopped/deleted 或可信授权失效
- **THEN** 执行原能力限制和撤销，显示对应对象与原因；旧可用快照不开放新的控制、文件或对话提交

#### Scenario: 调整布局不产生执行副作用
- **WHEN** 用户拖动/键盘调整、重置、折叠/展开Chat，经历Focus/Restore/Exit与窄屏往返
- **THEN** 原Work/Service/端口/Session保持合法选择，文字图片草稿、阅读位置及iframe文档不变，无新Session/Run/控制提交；返回不被旧响应覆盖

#### Scenario: 工作区高度不靠固定空白补偿
- **WHEN** 头部、导航、降级提示和Chat显隐改变实际可用空间
- **THEN** 主区域使用剩余高度，无额外外壳底边空白或被裁输入区；StatusLine不叠加，Service页面内部内容保持独立

### Requirement: 配置、能力目录与应用形成独立步骤

**Identifier:** DWUI-007

Work Settings SHALL 按 DUL-014、DUL-CONSISTENCY-004 只提供 Skills、Pi Packages、AGENTS.md 三个分类。分类导航只选择设置类别，分类内列表只选择当前 Work 的对象，Skill 文件在编辑区的独立文件选择器中切换；不把三层身份混成一棵导航树。选择、键盘焦点与菜单目标分别保存，分类与文件切换保留当前 Work 的未保存编辑，窄屏仍能完成同一路径。

Skills SHALL 保留既有 Work 自有副本的编辑交互：分类导航、可搜索的 Work 对象列表、列表标题旁常驻的可点击“添加 Skill”、选择弹窗、编辑区与独立文件选择器均可操作。Core 候选 SHALL 放在添加弹窗，不以常驻候选区或不可点击标题替代添加入口；手机保留对象选择器与添加按钮。Work 尚无 Skill 时，编辑区 SHALL 明确给出“添加 Skill”主动作，而不是要求选择不存在的对象。

同一添加弹窗 SHALL 支持勾选启用 Core Skill，以及按 WCFG-EDIT-009 导入本机 Skill 目录；一次确认只提交所选来源的新增目标。Core 目录为空或读取失败 SHALL 不阻断本地目录入口。选择目录后 SHALL 显示名称、文件数与大小并进行已有规则的预检查；取消选择或弹窗不提交，明确点击确认后才添加。成功后关闭弹窗、选中新副本并打开 `SKILL.md`，只保存新增项为 Work 自有、待应用副本；其他本地草稿保留，不一并保存或隐式 Apply。

Skills SHALL 支持读取并编辑 WCFG-EDIT-001—002 允许的既有文本、保存和移除。失败或结果未确认不伪造副本已存在，也不自动重复添加；保留项不从 Core 隐式刷新。目录为空、非空目录全部已添加、列表搜索无匹配与读取失败 SHALL 分别表达；“所有可用 Skill 都已添加”仅用于已确认非空目录且所有候选确已属于此 Work。目录只显示真实数据，缺少说明或版本时省略，不解析全局 Skill 正文补齐元数据。

Settings SHALL 不提供 Advanced、完整配置 JSON 编辑/导入、“使用当前 Core 副本”或“替换为 Core 内容”动作，也不将这些入口搬到其他网页菜单。原完整 CLI/API 配置及显式重选能力保持；New Work 创建表单的 Advanced 不受此更改影响。

Skill 操作菜单 SHALL 显示目标名称与当前 Work 范围，只包含查看详情和从当前 Work 移除。选择配套文件不把移除解释为删除单个文件；菜单动作显式绑定原 Skill，不临时猜测当前全局选中项。菜单支持鼠标、方向键、Home/End、Enter、Tab 和 Esc，退出恢复合法触发点；AGENTS.md 的文件导入直接呈现为按钮。移除先形成未保存更改并提供本次局部撤销，保存并 Apply 后才改变 active，不扩大为文件创建、删除或重命名。

文件已保存、整个 Skill 仍有未保存编辑、Work 已保存设置待应用及 Work 实际运行状态 SHALL 分别依据所属事实表达；草稿未保存和已有配置待应用可以同时可辨。应用状态以 Core 已确认的 `pendingApply` 为准，不以本地 JSON、名称或文本相等覆盖后端捕获事实。运行 loaded/modelVisible 只依据当前已验证 runtime，不由保存、选择或 active 名称推断；stopped、初始化中、失败与观测不可用如实表达。

Package SHALL 支持 Core/npm/Git/本地目录/ZIP 的安装与显式来源更新、enable/disable/remove；本地目录和 ZIP 使用浏览器选择器与受限上传。选择现有包不暗中安装或刷新。保存和包修改仅更新 desired；Apply 为独立 Operation，不暗中启动 Work 或取消 Run，后续新编辑仍待应用。Apply 失败保留 prior active，回退失败如实展示 Work 故障。离开脏表单 SHALL 处理保存、放弃或继续编辑。

piwork-brain SHALL 使用现有 Pi Packages 与 Files 产品流程。Files 中 `.pi/packages/piwork-brain/` 是可编辑源；Settings 中 loaded/modelVisible 对应 active 捕获包，不能因文件已修改就宣称采用。候选详情 SHALL 展示来源摘要、受理基线、验证目标、准备/发布结果及真实 Apply 状态，区分包已加载与实际 SDK 行为已核验。用户显式 Apply 期间仍允许后续配置编辑；晚返回候选不得覆盖无关的新 desired。自动验证只能在有效加载之后运行，不能在 Apply 初始化中调用模型。

候选详情 SHALL 在现有 Package Details 分项展示受理时 active/desired 选择与当前匹配摘要、固定目标及能力、安全输入摘要和必要 checks、准备发布结果、对应 Apply 原 ID/状态，并能按原 ID 打开既有请求/Operation 详情。内部 context identity、制品 digest、凭据和宿主路径 SHALL 不成为展示字段。没有匹配 Apply、观测不可用、加载失败与行为失败 SHALL 分开，不能用 Saved/Loaded 标签或缺字段 JSON 代替这些信息；打开或刷新详情不提交修改，也不重载 Service iframe。

Skills 文件编辑、未提交的移除、已安装包的启停字段与 AGENTS.md SHALL 使用同一份非敏感草稿；按 DWUI-INLINE-SAVE-001 区分自动保存与独立确认，分类切换不扩大写入目标。显式空内容及空选择保留，按本次明确变更原子更新 desired；未展示字段和制品不被默认值或旧表单覆盖。添加 Skill 及现有 Package 安装/更新/移除的独立提交确认后，界面更新已保存基线并保留其他本地草稿，不将原响应覆盖到更晚编辑。Package 来源、Operation 和既有脏表单保护保持，不将安装演示改为新的本地安装队列。保存失败或结果未确认保留全部编辑，不触发 Apply。

Core 目录读取状态 SHALL 与 Core 可达性/readiness 和 Work 草稿独立。刷新时 SHALL 保留已有数据并显示正在检查；部分失败保留成功目录及旧 Work 副本并定位失败目录，不能将失败当成空目录或全局离线。成功取得有效目录响应后 SHALL 清除该目录的不可用状态并按实际数据及动作准入恢复操作；有效空数组表示空目录。刷新 SHALL 不修改已选 Skills、Packages 或其他未保存配置。

Open brain source SHALL 经既有脏配置/文件离开保护后导航到当前 Work 的 Files 并打开明确源文件，成功后关闭原详情且退出 Settings 路由。读取失败 SHALL 在目标上下文显示真实原因与重试，不虚构已经打开；取消离开确认保持原设置与草稿，不丢目标文件身份或擅自保存/Apply。

Settings的Back to Work SHALL 作为左侧内容返回导航，恢复原有效区域/对象，并区别返回目录的 Back to Works；未保存保护保持。仅在没有未保存编辑、进行中或结果未确认动作，且配置读取已确认、Core 返回 pendingApply=false、没有相关真实故障时 SHALL 使用轻量正常状态及按需详情，不占用大型状态卡或无意义的禁用Apply主动作；Unsaved、Not applied、Applying、失败/未知及安全下一步仍直接可辨。省略正常说明不得合并Save/Apply或把Loaded当成验证完成。

网页不提供镜像或完整 JSON 编辑。Settings 编辑接口只提交本次允许的字段与 Skill 文件，保留 Work 当前 desired 中的 agentImage、modelRef、MCP、工具、资源及其他未提交内容；新建与导入 Work 均适用。非法文本、路径、容量或字段错误就地定位，全部草稿保留，不拆成部分成功写入。结果未确认使用原 Work、原提交涉及字段和文件的一致只读视图检查，不仅比较 Skill 名称；确认只更新已保存基线，后续编辑保留，不自动重发。

#### Scenario: Settings 弹层保留焦点和操作出口
- **WHEN** 用户从已滚动的 Settings 打开 Add Skill，或在窄屏打开 Package Details
- **THEN** Add Skill 在视口居中，Package Details 可全屏展示，两者限制背景交互与键盘焦点，长内容在内部滚动，关闭后恢复可用入口；Skill Details 从菜单切换到单独浮层并返回对象操作按钮

#### Scenario: 添加等待与包来源确认
- **WHEN** 已确认提交 Skill，或用户在安装/更新包时切换来源
- **THEN** Skill 弹窗显示等待并防止误关闭和更换来源直至返回结果，失败或结果未确认只在所属来源显示一次；包操作仅在当前来源输入齐备后可提交

#### Scenario: 原型添加入口在真实页面可操作
- **WHEN** 用户在桌面或手机打开 Skills 分类，包括 Work 尚无独立 Skill 的情况
- **THEN** 列表标题旁与空态提供真正可点击的添加入口，可打开同类选择弹窗；搜索只过滤 Work 对象，不把 Core 候选常驻当作对象列表

#### Scenario: 无 Core Skill 时仍可添加自己的目录
- **WHEN** 普通所有者打开添加弹窗，Core 返回空目录，用户选择本机合法 Skill 目录并确认
- **THEN** 显示真实空目录并保留目录导入入口，成功后选中新副本并打开 SKILL.md，显示已保存待应用，其他草稿不丢失

#### Scenario: Core 勾选沿用原型弹窗
- **WHEN** Core 有尚未添加的 Skill，用户打开添加弹窗并勾选一个或多个候选后确认
- **THEN** 仅所选新增项保存至 Work，候选列表来自真实目录，弹窗关闭并进入新增对象编辑，不自动 Apply

#### Scenario: 空目录与全部已添加不能混淆
- **WHEN** Core 分别为空、非空但全部已添加、读取失败，或 Work 列表搜索无匹配
- **THEN** 分别显示暂无可用 Core Skill、全部已添加、读取失败及重试、无匹配结果；本地导入和已有副本在合法准入下仍可操作

#### Scenario: 上传失败或取消仍保留上下文
- **WHEN** 用户取消目录选择、取消确认，或目录上传被明确拒绝、响应结果未确认
- **THEN** 取消不提交；拒绝定位问题并保留重选入口；结果未确认沿原 Work 和目标提供检查，不自动重传，已有对象与草稿保持

#### Scenario: 安装与 Apply 分开
- **WHEN** 用户从任一支持来源安装包成功但尚未 Apply
- **THEN** 显示 Saved/Not applied，不声称 loaded；用户显式 Apply 后才观察激活结果

#### Scenario: 忙碌与失败回退
- **WHEN** Apply 被 Run busy 拒绝，或已接受 Apply 验证失败
- **THEN** 前者保留配置不取消 Run；后者显示真实回退结果，不能将安装成功当成运行成功

#### Scenario: Apply 期间继续编辑
- **WHEN** Apply 已接受后用户保存新的 AGENTS 或 Skill 文件内容
- **THEN** 原 Operation 只激活其已接受候选，新编辑仍 Not applied

#### Scenario: 已加载但未完成脑包验证
- **WHEN** 候选 Apply 成功且运行时已加载包，但实际 SDK 目标工具输出尚未通过检查
- **THEN** Package 显示真实加载状态，请求继续显示验证阶段，不显示整个更新已完成

#### Scenario: 候选晚返回与用户新编辑
- **WHEN** 候选准备期间用户保存了无关的 Skills 或 AGENTS 修改
- **THEN** 候选发布保留这些新编辑，冲突的脑包基线单独报告，原 Apply 与后来编辑分别呈现

#### Scenario: 候选详情包含原验收项与 Apply
- **WHEN** 用户打开已准备候选详情，包括无关保存后 Apply 加载失败的候选
- **THEN** 可读到原受理基线、固定能力/输入摘要/必要 checks、准备结果和实际对应的 Apply ID/状态；可按原 ID 查请求与回退依据，Service 页面及当前 Session 不被刷新或替换

#### Scenario: Advanced 修改后从其他页签保存
- **WHEN** 用户在 Skills、AGENTS.md 直接编辑，再切到 Pi Packages
- **THEN** 不存在 Advanced 页签，按原编辑目标保存，不夹带待确认操作；原文件及隐藏字段保留，保存只改变 desired

#### Scenario: 添加 Skill 不夹带其他草稿
- **WHEN** 用户编辑 AGENTS 或已有 Skill 文件后，从目录确认添加新 Skill
- **THEN** 新副本确认后显示已保存、待应用并可立即编辑；其他本地编辑继续未保存，添加不保存这些内容、不隐式 Apply

#### Scenario: JSON 非法时尝试转换或保存
- **WHEN** 用户查看 Settings 的输入与导入方式并切换分类保存文本更改
- **THEN** 不提供完整配置 JSON 输入/导入及其解析阻塞；非文本、非法 UTF-8、路径或容量错误在目标文件定位，原字节和全部草稿保留，不冒充保存成功

#### Scenario: 目录失败后恢复
- **WHEN** Skills 或 Packages 曾读取失败，随后用户刷新获得有效目录
- **THEN** 清除对应不可用反馈并恢复合法动作，用户现有选择和草稿保持不变，不覆盖 Core 离线或运行环境未就绪的真实状态

#### Scenario: 目录部分失败及空集合
- **WHEN** Skills 成功而 Packages 失败，随后 Packages 成功返回空数组
- **THEN** 首次只提示 Packages 错误且保留 Skills；后续显示真实空 Packages 目录并清除其错误，保留 Work 已保存副本和未保存选择

#### Scenario: 从脑包详情直接打开源码
- **WHEN** 用户在 Pi Package 详情点击 Open brain source 且文件可读
- **THEN** 进入该 Work Files 的目标 brain.md 编辑器，原详情关闭且路由不再停在 Settings，无需额外找文件

#### Scenario: 脑包导航尊重未保存编辑
- **WHEN** Settings 存在草稿时用户 Open brain source 并取消离开
- **THEN** 仍在原 Settings/详情并保留草稿，没有隐式 Save、Apply 或文件写入；同意离开后才进入目标文件

#### Scenario: 设置正常态简洁而异常仍明确
- **WHEN** 配置分别为一致、未保存、已保存待Apply、Apply中、失败或未知，用户刷新并返回Work
- **THEN** 仅一致状态降为轻提示，其余状态及合法动作明确；返回原区域并执行未保存保护，不因导航额外提交、自动 Apply 或丢失后续草稿

#### Scenario: 普通网页编辑保留 Work 自有镜像
- **WHEN** Work 的 desired 镜像与 Core 当前默认镜像不同，用户在网页修改 AGENTS.md 或其他允许的配置并保存
- **THEN** 编辑器不提供镜像修改，提交保留该 Work 已加载 desired 基线的镜像，其他有效字段正常保存且不隐式 Apply

#### Scenario: JSON 导入不能变成镜像修改入口
- **WHEN** 用户打开 Work Settings、Skill 菜单或文件导入入口
- **THEN** 只有三个设置分类及所属动作，没有完整配置 JSON、镜像编辑或 Core Skill 副本替换入口；AGENTS.md 导入和既有 CLI/API 能力保持，网页保存保留原 desired 镜像

#### Scenario: 已保存文件不掩盖其他文件编辑
- **WHEN** 同一 Skill 的 SKILL.md 与已保存内容一致，而一个配套文件有未保存修改
- **THEN** 当前文件可显示已保存，Skill 和全局仍表示有未保存更改，切换文件不会丢失修改

#### Scenario: 未保存与待应用同时存在
- **WHEN** active 为 A、已保存配置为 B，本地又编辑 C
- **THEN** 未保存和待应用同时可辨；保存采用 C，既有 Apply 仅处理自己的已接受内容，不把 B 当作已经运行

#### Scenario: 普通状态与等待不抢占正文
- **WHEN** 设置一致、读取更新、保存或 Apply 正在进行
- **THEN** 一致状态只留轻量文字，普通等待在原控件或固定状态位置呈现；没有重复成功 Alert、正常大卡片或推动编辑区的通用提示

#### Scenario: 已解决的失败与结果未确认分开
- **WHEN** 用户撤回明确失败的未保存修改，或 Core 已确认 pendingApply=false 且 Work 无相关故障；另一操作仍结果未确认
- **THEN** 只退休与当前事实不再相关的已知失败提示，原 Operation 诊断仍可查；未知操作、未确认读取和运行恢复失败不因编辑撤回、配置相同或关闭提示被清除

#### Scenario: 菜单绑定 Skill 而非文件
- **WHEN** 用户选择 code-review 的配套文件并打开 Skill 操作菜单
- **THEN** 菜单明确以 code-review 为目标；移除改变该 Skill 的 Work 选择而非删除配套文件，取消或退出恢复合法焦点

#### Scenario: 普通表单修改后从 Advanced 保存
- **WHEN** 用户在任一现有分类直接编辑普通配置
- **THEN** 当前编辑区表达真实保存状态，独立提交仍需明确操作，不存在 Advanced 保存入口或替代 JSON 页面；显式空 AGENTS 和未展示配置保持原契约

### Requirement: 主流程的异步动作提供即时且归属明确的反馈

**Identifier:** DWUI-011

Desktop SHALL 采用 UIL-PENDING-001 的统一局部三点，并在有效动作开始后的首个可绘制机会、请求结果尚未返回时，在原控件、对象状态位或所属任务详情表达动作、目标对象及正在读取/提交/上传/验证的所选界面语言状态；固定图标槽中的等待 SHALL 提供可访问状态说明，适用时可通过提示或按需详情查看文字，仅禁用按钮或改变颜色不构成等待反馈。按钮、表单、列表行、模块或传输区 SHALL 在原上下文呈现状态，等待区域提供适当的 busy 语义。快速完成不得人为延迟；最终页面、对象状态或成功提示可直接成为完成反馈。普通菜单、搜索、选择、复制及无需读取的导航 SHALL 不被强制添加加载或 toast。

覆盖入口 SHALL 至少包括下表，鼠标、键盘提交、文件选择和深链接遵守同样规则；后台定时读取不能冒充用户刚发起的检查。

| 入口组 | 必须覆盖的动作 |
| --- | --- |
| 连接与身份 | Sign in、Sign out、Switch Core、Check connection/readiness、重试 Works 读取 |
| Work | Create、Start、Stop、Retry、Delete、Open、Check status、进入 Settings/深链接 |
| Work 模块 | Services/Files 读取与刷新、路径导航、Session 列表读取/创建/切换、Run 提交/取消/恢复 |
| Service | Start/Stop/Restart/Retry/Remove、详情及日志读取/刷新；浏览器入口按 BSA-005 |
| Files | 文本读取/保存/重读、上传/覆盖、建目录、Rename/Move/Copy/Delete、下载发起 |
| Settings | 原地自动保存、独立保存、Refresh/Apply、Work Skill 目录上传/验证与 Core 勾选添加、文件读取/编辑、catalog 检查、AGENTS 文件导入、Pi Package 五种来源安装/更新/移除 |
| Work 包与恢复 | Inspect/Import、Export 准备、Download 准备/验证、原 transfer 查询与清理、所属任务的 Operation/snapshot 查询、已完成任务提示关闭或本地记录移除 |

收到原 Operation acceptance SHALL 在所属原控件或状态位立即表达对象及 Accepted，并使原 ID 在所属任务详情中可按需查看和复制，不能等待后续 Work、列表、日志或配置读取才表达。收到原 Run acceptance SHALL 在对应消息或 Run 的原上下文立即表达对象与受理状态，原 Run ID 在该 Run 的详情可按需查看，不为显示技术 ID 插入挤压聊天输入区的普通反馈块。执行状态 SHALL 依据真实 state/phase；不同动作不统一伪装成 Preparing，缺细阶段时显示该对象操作正在进行且保留原值。观察终态后 SHALL 提供所属对象的结果或返回/刷新入口，不把 succeeded 等同于另一能力已经 Ready、loaded 或浏览器已落盘。

同步修改已确认时 SHALL 立即保留并展示确认事实；需要关联读取时另行显示 Refreshing/Verifying，读取失败只说明当前数据未确认，保留原结果及只读恢复入口。没有可靠确认的修改 SHALL 区分明确拒绝与结果未知，保留输入和已有对象身份，禁止自动重发。手动检查成功且内容未变化时 SHALL 更新检查时间或显示此次已确认，失败不得使用成功图标/措辞。

普通导航和首屏读取 SHALL 立即建立目标页面的稳定外壳，使用稳定内容框架及贴合结构的首读骨架或原控件固定槽三点，并以可访问名称和 busy 语义表达等待，不插入统一检查条或重复的普通 Loading 行。仅有本次授权身份下确认的旧数据才可先显示，并标明取得时间与正在更新；未确认数据不显示为空集合。并行模块读取 SHALL 独立收敛，不因某一模块失败而把整个 Work 退回检查页面。正常背景更新不抢焦点、不滚动或逐次播报。

覆盖 SHALL 同时包括本地/托管初始壳和会话检查、初次/手动Core连接检查、Session模型与Thinking读取/自动保存、Slash资源目录、图片草稿检查/历史图片、Chat Activity、默认Core偏好和About读取等独立状态。每次真实Core连接检查 SHALL 有可见的检查中及结束/错误状态并对同目标去重；文案为连接或检查Core，不表示Desktop会启动Core。检查失败转为准确恢复提示，不因此新增持续探测或自动进入行为。后台静默读取不逐次闪动，Files/Chat/Service的独立收敛、既有iframe及阅读锚点保持。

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

### Requirement: Service 专注视图与浏览器全屏有独立且可恢复的状态

**Identifier:** DWUI-FOCUS-001

Desktop SHALL 在可嵌入 Service 的工具栏提供 Focus，进入填满当前浏览器内容区域的 Service + Chat 布局，隐藏常规导航。Hide chat / Show chat 在同一专注布局切换仅 Service 或 Service + Chat，聊天仍为当前 Session。Exit focus SHALL 始终可达并恢复进入前的常规区域、对象选择、草稿、阅读位置和焦点来源。没有可嵌入 Service、尚未取得入口、明确禁止嵌入或入口失败时 SHALL 给出对应等待/原因与既有独立打开入口，不将 Focus 变成绕过嵌入限制的方法；可保留当前视口的未确认预览仍可进入 Focus，并继续显示真实未知状态。

Focus chat SHALL 从常规区域或 Service 专注布局放大同一 Chat；Chat Header 只显示一个当前适用的 Focus/恢复/退出控件，不在更多菜单重复。仅 Chat 中恢复放大前常规区域或专注布局；目标已是常规布局时不另显示等效退出按钮。先进入 Service 专注再放大 Chat 时，先恢复原专注布局，再由已可见的 Service Header 退出到首次常规区域。窄屏已占满内容的 Chat 使用当前层级适用的恢复/退出动作。各层退出路径可见、可通过键盘完成；内部切换不覆盖最初返回目标，普通 Chat 模块不等同于 Focus chat。

仅因侧栏折叠、右栏调宽、查看 Work 信息、Focus chat 及恢复改变布局 SHALL 保持同一 Service iframe/祖先和 Chat 节点连接，隐藏而不卸载、不改 src、不重取入口；正常跨模块导航仍按原规则处理。用户明确切换 Service/端口或 Session 后返回保留该新选择，失效对象给原因且仍可退出。退出与恢复以现有图标按钮和所选界面语言的准确 tooltip/无障碍名表达，不藏在溢出菜单。

Full screen SHALL 是专注工具栏中的额外、明确用户动作，使用当前同一视图。浏览器不支持、拒绝或退出全屏时 SHALL 保留可用的专注布局并给出就地说明。浏览器 Esc 退出全屏只取消全屏状态，不自动退出专注或丢失数据；Exit focus 在本视图全屏时先请求退出，再恢复常规布局。普通专注视图中，外壳取得键盘事件且没有优先菜单/弹层时 Esc 可返回；跨源应用内部键盘事件不能保证传给外壳，始终保留返回按钮。

进入、隐藏 Chat、退出全屏和返回 SHALL 不重建同一 Service/端口视口、不重置 Chat、不中断 Run 观察、不改原访问 origin、不产生 Apply/Start/Stop。仅在明确选择另一 Service/端口或服务真实失去资格时沿原访问规则转换，状态变化不伪造应用成功。专注仅为当前页面临时状态，不写入 Work 配置，不复制为另一个 Session，不影响独立窗口。

窄屏无法同时容纳 Service 与 Chat 时 SHALL 用可关闭的 Chat 覆盖层；Show chat 打开同一会话，关闭恢复 Service，焦点按来源恢复。隐藏 Chat 时 SHALL 以紧凑提示表示当前 Run 进行中、失败或观察未知，不重复自动弹出 Chat。弹层、菜单及覆盖层 SHALL 遵守明确键盘优先级和可见焦点；360px 下返回和显隐动作仍可用。

#### Scenario: 同一应用和对话切换布局
- **WHEN** Service 页面已填写未保存内容，Chat 有草稿，用户进入 Focus、隐藏并显示 Chat、返回
- **THEN** 同一 iframe 没有再次文档加载，应用输入保留，Session、草稿、展开选择和阅读位置保持，没有新提交或停止请求

#### Scenario: 浏览器全屏失败与 Esc
- **WHEN** 用户请求全屏被拒绝，或成功后按浏览器 Esc
- **THEN** 前者解释无法全屏且专注仍可用，后者回到专注；Exit focus 始终能恢复常规布局

#### Scenario: 服务不可预览或执行仍进行
- **WHEN** Service 无入口/禁止嵌入/真实停止，或 Chat 隐藏期间 Run 仍在执行
- **THEN** 显示真实访问原因和回退，隐藏聊天不改变 Run；进行中、失败和未知可从紧凑提示辨认

#### Scenario: 窄屏及弹层键盘
- **WHEN** 用户在窄屏显示 Chat 并打开命令菜单，再按 Esc
- **THEN** Esc 先关闭菜单，再关闭 Chat 覆盖层，返回按钮仍可达；浏览器全屏退出与布局返回不混为同一动作

#### Scenario: 从专注进入其他模块
- **WHEN** 用户在专注中的 Chat 执行 /settings，或选择打开 Files
- **THEN** 先恢复常规布局再打开目标，按原返回位置回到 Work；恢复专注本身不重载视口，模块导航继续遵守原容器规则

#### Scenario: Focus 与 Focus chat 完整往返
- **WHEN** Service 有未保存表单且 Chat 有草稿，用户依次进入 Focus、Focus chat、Restore layout、Exit focus
- **THEN** 每一步有可见出口，恢复回原专注布局，退出恢复常规导航，同一 iframe/Session、表单、草稿、阅读位置及 Activity 展开保持，无重复文档加载或业务请求

#### Scenario: 仅 Chat 直接退出
- **WHEN** 用户从 Service 专注放大 Chat，再使用头部唯一恢复控件
- **THEN** 先恢复真实来源的 Service 专注布局，继续从该布局可见的退出动作回最初常规区域；没有两个等效 Focus 按钮，不固定跳往 Services

#### Scenario: 返回目标随来源确定
- **WHEN** 用户从 Files、应用旁的辅助栏或仅 Service 专注进入 Focus chat 并恢复
- **THEN** 分别恢复原常规区域或仅 Service 专注布局，当前 Session 与未保存内容保持，重复放大不丢返回目标

#### Scenario: 仅 Chat 的全屏与异常出口
- **WHEN** 仅 Chat 中菜单打开、浏览器全屏，或 Work/Service 失去资格
- **THEN** 菜单、浏览器全屏与布局遵守逐层键盘返回；当前恢复/退出控件持续可见，真实异常可读且退出不发业务修改

### Requirement: Agent 请求与 Work 信息保留各自的浮层角色

**Identifier:** DWUI-REQUEST-WORKINFO-OVERLAY-001

Agent 请求的列表和详情 SHALL 使用具有紧凑标题栏及底栏的右侧检查器；≥900 CSS px 为非模态，更窄时仍贴边但为模态。Work 信息 SHALL 使用同一右侧检查器位置，在 Work 内暂替 Chat 而非新增一列，目录行查看时绑定该行且不进入 Work，以名称和已确认状态为主，属性紧凑对齐；底部直接呈现「操作记录」「查找以前的导出」「查找原任务」，无需展开，并仅在原条件成立时提供「检查原 Work」。两者保留原范围、入口及恢复规则，不因共享外观而互换交互。

#### Scenario: 请求列表与详情在宽窄屏返回原上下文
- **WHEN** 用户从当前 Work 的 Chat 打开 Agent 请求，过滤来源并查看详情后返回或关闭
- **THEN** 适用视口的模态规则正确，过滤、分页、阅读位置与合法焦点沿原规则恢复；不重挂同一 Service iframe，不改变 Session 或草稿，也不取消请求

#### Scenario: 从 Work 菜单打开所属信息
- **WHEN** 用户从 Work 行或头部菜单查看信息，包括窄屏下阅读较长的 Work ID 或网络标识
- **THEN** 右侧信息区绑定原 Work，宽屏不加遮罩、窄屏可显式退出，三个操作入口直接可达；完整标识可读可复制，复制失败保留现有反馈；窄时可换行、短视口可滚动，外侧可用动作一次生效，Escape 返回合法来源

### Requirement: Work 默认区域未确认时保持首屏稳定

直接打开或刷新 Work，且需要自动决定默认区域时，Work SHALL 保持单行工作栏和上下文导航，在默认区域未确认时不高亮任何区域，并在内容区显示中性静态占位，不渲染临时区域或分栏。确认后 SHALL 直接显示按既有规则选中的区域，局部读取在该区域内加载，不退回中性占位。适用本次身份和页面生命周期的恢复选择及用户新作出的选择 SHALL 优先于自动判断。真实失败 SHALL 沿用现有错误与恢复入口，不呈现为已确认的空集合。

#### Scenario: 首次展示 Chat 或 Services

- **WHEN** 用户直接打开或刷新 Work，默认区域须等待实际读取确认
- **THEN** 页头与导航保持稳定，等待时不高亮区域，也不画临时 Services 分栏或聊天框。已经确认可访问的 Work 仍能从工作栏打开本 Work 的信息、原任务与导出找回，不用等 Service 读取；这不构成应用或 Chat 准入。按已核实的可用入口直接显示应用；确无入口且对话可用才自动聚焦共享 Chat，不先展示管理页

#### Scenario: 明确选择优先于晚到结果

- **WHEN** 同一页面重进 Work 已有恢复选择，或用户在等待自动判断时主动选择区域
- **THEN** 直接显示明确选择，并在该区域内继续局部加载；晚到的自动判断不得覆盖选择

#### Scenario: 不可访问不等于没有应用
- **WHEN** 入口还在读取、读取失败、Work 已停止或只有非 Web 服务
- **THEN** 分别提供等待、只读重查、显式启动与历史保留说明、无 Web 入口的可用下一步；不隐式启动、不猜端口、不以空数组代替确认

## ADDED Requirements

### Requirement: 近期 Work 来源与打开目标一致

**Identifier:** DWUI-WORK-LAUNCH-001

Desktop SHALL 仅使用当前身份及当前页面会话内真正进入过的 Work 更新最近顺序，按 Work 去重并与当前可见性及状态核对。图标使用本地稳定标识或首字，不依赖新增数据。不得用更新时间、悬停或后台读取推断访问，不为首页遍历 Work 的 Service。最近入口和列表链接使用同一恢复规则，独立 Service 与有效文件深链保留原目标和访问校验。

#### Scenario: 新会话、身份切换与访问失效
- **WHEN** 页面初开，或访问两个 Work 后刷新页面、切换 Core/账号、删除 Work 或失去访问资格
- **THEN** 不展示示例或跨身份记录，旧目标、晚响应与草稿不进入新身份；无可用近期对象不占位，全量目录仍反映真实列表

#### Scenario: 同一 Work 的打开与行操作分离
- **WHEN** 按完整 ID 搜索后用键盘或触屏复制 ID，再打开该 Work 并选择另一个应用，返回目录
- **THEN** 复制得到完整值且不导航；最近只更新一次该 Work 的位置，两个入口均恢复新选择，管理其他 Service 不切换该应用

### Requirement: 关闭 Work 信息恢复唯一聊天上下文

**Identifier:** DWUI-SHARED-RAIL-001

信息检查 SHALL 复用右栏位置，关闭或 Escape 恢复进入前合法的显示状态、宽度、Session、文字与图片草稿、选区、阅读位置和焦点。窄屏面板可退出；从已折叠状态进入后仍回折叠。嵌套视图先处理最内层；不得创建新 Session、重载同一服务或停止观察。

#### Scenario: 查 ID 继续写
- **WHEN** 在 Chat 输入半句话并移动光标，打开信息、复制完整 Work ID，按 Escape
- **THEN** 可直接在原光标处粘贴续写，展开的右栏不因查看信息再次挤压应用，服务文档未重载

#### Scenario: 记录与来源
- **WHEN** 从目录行或已收起 Chat 的工作栏进入信息、查看操作记录和原导出，再逐层退出
- **THEN** 保持 Work 与原操作身份，最终回原行或工作栏的合法触发点，不展开隐藏的 Chat，不发起新导出

### Requirement: 普通 Work 配置自动保存但不自动应用

**Identifier:** DWUI-INLINE-SAVE-001

Work Settings 中 AGENTS.md 直接输入、可编辑 Skill 文本和已有包的普通启用选择 SHALL 在有效修改后原地自动保存到 desired；未通过校验不提交。沿用原有确认的操作不得绕过确认。导入、添加、安装、更新、移除、危险操作和 Apply 不随普通编辑提交。当前版本显示保存中、已确认、失败或结果未确认，保留未确认草稿与离开保护。仅在 Core 确认 `pendingApply=true` 时提示待应用，按真实准入显式 Apply，不自动重载。

#### Scenario: 保存期间继续编辑
- **WHEN** 用户保存 A 期间又输入 B，随后 A 成功
- **THEN** 只确认 A，B 不被覆盖或提前标成 Saved；按原写锁处理 B。显示已保存的版本不冒充 active 或 loaded，独立操作及后续编辑不并入已受理 Apply

#### Scenario: 失败、未知与撤销
- **WHEN** 明确拒绝、响应丢失或用户只想撤销尚未确认的移除
- **THEN** 拒绝保留内容及修正或显式重试；未知锁住相关写入，按原对象和提交内容只读核对、不自动重放；未确认移除可局部撤销，不被其他编辑保存

### Requirement: 全局命令面板沿用原动作准入

**Identifier:** DWUI-COMMAND-001

工作台 SHALL 支持 ⌘K / Ctrl+K 和可见入口打开命令面板，按当前身份、对象与锁列出可用导航及动作，执行前重查。不得替代聊天斜杠命令、绕过模态确认、离开保护或权限。不接管用户 Service 文档内部快捷键。

#### Scenario: 查找和退出
- **WHEN** 在工作台搜索命令，用方向键与 Enter 选择，或按 Escape 取消
- **THEN** 无匹配时不误执行；输入法组合中 Enter 不提交；有效选择只执行一次原动作，取消恢复来源焦点及草稿

#### Scenario: 身份和目标变化
- **WHEN** CLI 用户或权限不足者搜索托管管理，或面板打开后目标已失效或进入忙碌
- **THEN** 不显示越权命令，不执行失效动作，不重复写入或把命令转给另一个 Work
