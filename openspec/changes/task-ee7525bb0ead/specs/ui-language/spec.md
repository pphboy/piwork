# Spec Delta

## MODIFIED Requirements

### Requirement: Serve 管理面板呈现安静的技术工作台

**Identifier:** UIL-002

Desktop 的首次配置与 Core 设置 SHALL 复用 DUL-007 的画布、顶栏、主表面和细边框角色，保持小圆角及紧凑标题层级。Core 设置与 Works 共用外壳和画布，设置页使用当前主题的主表面色；浅色为 Misty Mint 的白色画布、浅灰顶栏和细分隔。品牌交互强调 SHALL 使用当前主题的强调角色，主要出现在当前导航、焦点、链接和主要操作；禁用、错误与警告可使用必要的语义颜色，但颜色不能是状态的唯一信息。默认页面 SHALL 不出现紫蓝渐变、毛玻璃、深蓝大面积顶栏、营销式大卡片或明显投影。

#### Scenario: 登录与主导航
- **WHEN** 用户进入首次模型配置，或在整页 Core 设置中切换分类
- **THEN** 首设和设置页使用同一基础色与层级。设置页的当前分类使用当前主题的选中态，其他分类保持低强调度

#### Scenario: 语义状态与视觉强调
- **WHEN** 页面同时包含主要操作、次要操作、错误和警告
- **THEN** 主要操作及焦点使用当前主题的强调角色；错误和警告仍由文字说明、必要的语义色与明确操作构成，不用品牌色伪装失败或危险动作

### Requirement: 管理内容采用紧凑且统一的页面结构

**Identifier:** UIL-003

状态、Runtime、New Work defaults、Skills、Packages 与 Operation 详情 SHALL 在整页 Core 设置中采用一致的标题、section、内容行、表单字段和操作区域视觉层级。列表条目 SHALL 使用行与分隔线组织，不为每条记录叠加完整 section 卡片。Core 设置在桌面用左侧栏切换分类，右侧呈现内容；窄屏可展开分类并返回。类别切换和打开详情 SHALL 共用画布边界，标题、说明和同级 section 对齐。长表格与技术内容 SHALL 在所属区域换行或滚动，导航和主要动作在视口内可用。桌面管理表单 SHALL 使用统一的标签列和控件列，输入、选择器、文本区、文件选择、字段帮助、校验错误及提交动作 SHALL 对齐到控件列，字段组 SHALL 保持该列的边界。首次配置继续使用最大 1100px 的页面轨道及所属单列任务表单。360px 宽屏 SHALL 将管理表单折为单列，并让上述元素共用同一左边界。标签、帮助文字、输入与操作 SHALL 有可扫描的视觉区别；长 ID、代码、配置文本和表格 SHALL 在对应容器内换行或滚动，不撑破卡片或页面布局。密度 SHALL 支持管理员在常见桌面视口内扫描和操作，不使用大面积装饰性留白或仪表盘式指标卡。

#### Scenario: 列表和编辑区并存
- **WHEN** 管理员查看 Skills 或 Packages 列表及关联的上传或安装表单
- **THEN** 列表与表单表现为左右边界均对齐的一级 section，列表记录使用紧凑行，表单字段保持内部网格，主要动作位置稳定，不出现卡片套卡片的重复边框与阴影

#### Scenario: 同页状态与配置卡片对齐
- **WHEN** 管理员在桌面或 360px 视口查看同一设置分类中连续的状态、说明、列表或编辑区
- **THEN** 同级一级卡片的左右边界一致；长内容局部换行或滚动，不使其中一张卡片变宽或变窄

#### Scenario: 跨管理路由的页面轨道
- **WHEN** 管理员在相同桌面视口切换 Runtime、Models、Library、New Work defaults 或进入已知 Operation 详情
- **THEN** 整页设置不叠在 Works 上，标题、说明及同级 section 左右对齐，分类切换与展开不推移导航

#### Scenario: 登录窄表单与管理页面
- **WHEN** 管理员分别打开首次模型配置和 Core 设置
- **THEN** 首次配置保持所属页面轨道及单列任务表单，日常设置使用全宽主画布；两处共享控件和字段对齐规则

#### Scenario: 长技术内容
- **WHEN** 页面出现长账号、包名、Operation ID、公开配置或较宽的表格
- **THEN** 文本仍可读取或复制，溢出限制在对应区域内，不遮挡导航或主要动作

#### Scenario: 桌面表单与窄屏折叠
- **WHEN** 管理员分别在 1440px 和 360px 视口查看模型、Runtime、New Work defaults、Skill 上传和 Package 来源表单
- **THEN** 桌面版字段控件、帮助／错误文字与提交动作共享控件列的起点，字段组不偏移；窄屏版折为单列且可完整访问文件选择、文本区、复选框和提交动作

### Requirement: 按操作对象与风险安排按钮

**Identifier:** UIL-007

每个当前视图 SHALL 最多突出一个主要操作。普通配置直接编辑用原位保存状态和就近的失败恢复，不将保存等同于应用。仍需显式提交的保存、创建、上传和安装按钮 SHALL 放在其所提交表单的末尾，并与字段及帮助文字保持同一视觉区域；刷新、复制和返回 SHALL 是次要操作，放在其作用的页面、section 或对象附近。列表行的启用、禁用和重置动作 SHALL 与目标行关联；移除和禁用等危险动作 SHALL 与普通保存动作视觉区分，并在确认时写明对象和实际影响。窄屏换行 SHALL 保持按钮与其对象的关系及可操作性。自动保存范围以各配置契约为准，其他独立提交、草稿保护、确认及防重复限制保持。

#### Scenario: 原位编辑与独立动作
- **WHEN** 用户连续修改普通配置或打开独立的模型编辑、上传、安装表单
- **THEN** 普通编辑在原对象反馈 Saving…、Saved、失败或未知，不移动输入；后者仍由用户明确提交，未确认不显示成功

#### Scenario: 同页有列表和创建表单
- **WHEN** 管理员在用户页查看列表并创建账号
- **THEN** 刷新与列表关联，创建按钮位于创建表单末尾，列表行操作与各自用户关联，页面不出现互相竞争的多个主要按钮

#### Scenario: 危险操作与窄屏
- **WHEN** 管理员在 360px 宽屏禁用用户或移除 Skill/Package
- **THEN** 危险动作可识别且靠近目标，确认说明目标和后果，按钮换行不改变其作用对象或遮挡取消入口

### Requirement: Console 与 Desktop 统一项目 Logo 并移除页头产品名文字

**Identifier:** UIL-010

托管与独立 Desktop SHALL 使用仓库当前项目 Logo 及紧凑 Work Header。Works 展开侧栏的品牌仅显示 Piwork 标志与名称，不显示 Desktop 标签；其他已使用 Desktop 标签的入口维持原状。Logo SHALL 以所有者选定的灰色像素图形和绿色指针为准，保留轮廓、配色和透明负空间，以仅含路径图形的 SVG 交付，不内嵌位图或引用外部资源。启动画面、首次配置、Core 设置和现有共享资产消费者使用同源图形。保持同源品牌、业务标题和内容名称，折叠时可只展示标志。静态 Logo 从固定地址加载，深链接和窄屏亦可使用。

#### Scenario: 管理登录页与已登录管理页
- **WHEN** 用户在桌面或 360px 视口查看 Work、首次配置和 Core 设置
- **THEN** 品牌资源来源相同，Core 设置没有额外 Serve 标题栏，已有 Work 头部和返回入口保持适用

#### Scenario: Desktop 登录与 Work 页面
- **WHEN** 从首次配置或 Works 进入已有 Work
- **THEN** 保持原紧凑 Work Header、项目 Logo 和业务标题

#### Scenario: 品牌返回与无障碍名称
- **WHEN** 用户以键盘聚焦品牌链接或使用屏幕阅读器浏览页头
- **THEN** 品牌链接有可见焦点和所选界面语言的可访问名称，激活后沿原规则返回管理首页或 Work 列表，Logo 本身不产生重复的可访问名称

#### Scenario: 深链接与独立二进制交付
- **WHEN** 在无相邻静态文件的原生目录启动并访问深链接
- **THEN** 现行 Logo 从已嵌入的固定地址以 `image/svg+xml` 提供，不依赖当前路径，SVG 文件不超过 2 KiB

#### Scenario: 窄屏与原功能标题
- **WHEN** 在 360px 访问模型、管理或 Work
- **THEN** 业务标题、返回入口和品牌仍清楚可达

#### Scenario: Works 顶栏的品牌
- **WHEN** 用户在托管或 CLI Desktop 打开 Works 目录
- **THEN** 展开侧栏品牌显示同源 Piwork 标志与名称，不显示 Desktop 标签或遗留分隔符，返回链接语义不变

### Requirement: 图标语义与紧凑头部跨入口一致

**Identifier:** UIL-V13-CHROME-001

各入口 SHALL 沿用共享视觉角色、紧凑头部层级与 UIL-010 的 Logo，使用各自适用的配色。头部不因等待、通知或评审入口增高或新增无用途空白。生产 Desktop 的 Work 身份与当前对象共用 DUL-007 的紧凑单行工作栏，窄屏收纳低频命令，主要操作仍可达；其他未涉及的管理页和夹具继续使用自己的有效布局。首页动作按 DUL-WORKS-CONTROLS-001 呈现，Work 列表的 Open 使用明确的轻量文字导航，必要的进入图形按同一语义取得，不强制再附图标。

Work 的 Open SHALL 明确表示进入工作区，不使用播放或 Service 外链语义；列表/卡片允许只显示明确文字，其他需要图形的完成出口仍用共享进入语义。Start 继续表示生命周期启动，Service 新标签打开使用外链语义。Refresh SHALL 共用循环双箭头图形；生产 Desktop 采用当前控件图形尺寸，其他入口沿用其原尺寸，图形缩放不缩小原可操作热区。两端同语义 Refresh 使用同一来源，发起动作与真实目标由准确文字/无障碍名表达，busy 前后保持固定槽与几何。

局部呈现更新 SHALL 以当前规格和所属冻结原型为准，不从历史画面推导未声明的新行为。Services／Files／Chat 与管理导航使用各入口统一的图形和密度，保留双语可访问名称、真实权限及原导航目标。旧管理入口的 Overview、Users、Setup、Models 继续使用原 18px SVG，Setup 下 Defaults／Skills／Packages 继续使用原 39px 次级导航。Quick setup、Skills 与已知未结束操作 SHALL 继续在所属管理入口可达；Find operation 手动 ID 查询入口 SHALL 移除，其余入口不移动到 Work 行菜单。正常密度 SHALL NOT 裁掉长错误、未知状态或必要恢复控制。

#### Scenario: V14 覆盖历史视觉数值而不覆盖业务
- **WHEN** 在生产 Desktop 应用紧凑头部、Files 局部工具栏和共享图形
- **THEN** 使用真实会话、健康及模型来源，保留首次读取、陈旧与未知状态；宽屏和 360px 对照验收分别记录，不能以历史记录或合成原型模拟宣称真实实现已通过

#### Scenario: Open 与 Start 分开
- **WHEN** Ready Work 显示 Open 而 Stopped Work 显示 Start
- **THEN** 列表/卡片的 Open 是明确的轻量文字导航且仅进入工作区，Start 仍执行启动；必要进入图形不使用 Service 外链或播放语义

#### Scenario: Refresh 大小一致
- **WHEN** 用户比较 Works、Files、Serve 或详情里的常规 Refresh
- **THEN** 循环双箭头来自同一共享图形定义，热区/文字对齐及 busy 前后几何保持，不用相似图形暗中切换身份或重试业务

#### Scenario: 紧凑 Header 与原 PW 标记
- **WHEN** 宽屏或窄屏查看 Works、Work、Service 和 Admin
- **THEN** 按各入口适用的紧凑层级保留必要名称与动作，新 Piwork 图形不变形不重绘，不因普通反馈新增头部行

### Requirement: Core 内嵌管理 UI 延续 Desktop 控件语言

**Identifier:** UIL-SETUP-001

Desktop 首设和 Core 设置 SHALL 沿用项目 Logo、当前主题的共享令牌、控件、字号、焦点、等待与所选界面语言。已有深链接使用链接语义，打开 Settings 和在设置内执行操作使用相应命令控件。Quick setup 使用同一外壳和所属单列任务表单。同类控件继续遵守既有默认、悬停、焦点、禁用和加载规则。Works 全局菜单提供 Settings、About、导出日志和语言，沿用现行命令菜单键盘语义。设置页使用所属标题、返回应用及分类导航，只有独立子窗使用相应关闭控件，日志沿用原任务恢复流程。

#### Scenario: 跨入口的同类按钮
- **WHEN** 用户从 Works 进入设置或首次配置，并使用键盘和 360px 视口操作
- **THEN** 同一 Desktop 外壳保留返回 Works 与各设置导航。窄屏下分类导航、主动作、错误和等待均可达，模型草稿按所属上下文处理

#### Scenario: 新增导航入口取得完整样式
- **WHEN** 用户在托管 Desktop 的 Works 全局菜单操作 Settings
- **THEN** Settings 命令可聚焦和键盘激活，菜单关闭后焦点进入整页设置；已有对象链接可用于浏览器原生导航

#### Scenario: 账户菜单的管理链接与其他命令对齐
- **WHEN** 查看 Works 全局菜单
- **THEN** Settings、About、导出日志与语言采用一致的命令行交互，Settings 位于菜单首项

#### Scenario: 用键盘访问账户菜单中的链接
- **WHEN** 用方向键、Home/End 和 Enter 访问全局菜单里的 About
- **THEN** 链接和按钮都可遍历和激活，关闭继续使用既有焦点返回

#### Scenario: 账户菜单的角色与窄屏
- **WHEN** 在 360px 中查看托管和独立 Desktop 全局菜单
- **THEN** 仅呈现该入口支持的操作，地址与名称可读，不撑宽布局

#### Scenario: Admin 与 Desktop 的账户菜单一致
- **WHEN** 从 Works 打开全局菜单，选择 Settings 后返回应用
- **THEN** 设置页显示自己的标题与分类，Works 全局菜单仍承载 About、语言、日志导出和真实连接信息

#### Scenario: Admin 菜单的键盘和外侧关闭
- **WHEN** 以键盘、Tab/Escape 或外侧指针使用全局菜单
- **THEN** 遵守现行遍历、关闭和焦点移交规则，无焦点陷阱

#### Scenario: Workbench 属于顶栏导航
- **WHEN** 在设置中返回应用或使用浏览器后退
- **THEN** 遵守草稿离开保护；离开后恢复有效来源及焦点，整页无模态焦点限制。Escape 优先处理最内层子窗，不将整个页面当作弹窗关闭

#### Scenario: 快速配置使用管理区容器
- **WHEN** 从 Core 设置进入 Quick setup 后返回 Runtime
- **THEN** 模型配置在原首设页面沿用单列表单，返回 Runtime 后进入同壳整页设置

#### Scenario: 字段、错误与主动作对齐
- **WHEN** 模型校验失败或提交等待
- **THEN** 局部反馈归属原表单字段或动作，主操作仍可读

#### Scenario: 键盘、悬停与禁用
- **WHEN** 用户以鼠标或键盘操作普通、悬停、聚焦、禁用和等待中的同类按钮
- **THEN** 每种状态可辨，焦点可见，禁用有具体原因或下一步，等待不重复提交，选中状态不与焦点混用

#### Scenario: 原有工作区和 Core 内嵌管理区
- **WHEN** 共享控件样式更新后打开既有 Desktop 工作区或 Core 内嵌管理区
- **THEN** 同角色控件一致，Service 应用内部样式、管理导航、危险确认和各自布局保持既有职责，没有全局 CSS 串扰或旧构建资源残留

Work 列表行及其菜单 SHALL 不提供 Administration 或 Requests；打开 Work 后的 Requests 沿 DUL-NAVSCOPE-001 处理。语言集中在全局账户的二级 Pop，Work 行/详情菜单和 Settings 不保留重复语言项；这不删除 Work 信息、危险确认或所属诊断恢复。

#### Scenario: 窄屏与长内容
- **WHEN** 在 360px 显示长模型名、诊断及错误
- **THEN** 输入、导航、Works 与全局菜单可达，长值只在所属容器内换行或滚动

#### Scenario: 全局 Quick Setup 快捷入口
- **WHEN** 打开缺配置的托管 Desktop 或已配置的 Core 设置
- **THEN** 已有合法入口直达同一 Quick setup。离开保护与恢复可用，独立 Desktop 不出现托管专用管理入口

#### Scenario: 首设和日常设置跟随系统配色
- **WHEN** 用户分别进入托管 Core 的首次配置或日常设置，使用浅色或深色偏好
- **THEN** 首设、Works 与整页设置的控件、选中态、焦点及错误反馈采用同主题对应角色；配色不改变回退、设置样式失败后的恢复或模型草稿保护
