# ui-language 规格增量

## MODIFIED Requirements

### Requirement: Serve 管理面板呈现安静的技术工作台

**Identifier:** UIL-002

Desktop 的首次配置与 Core 设置 SHALL 复用 DUL-007 的画布、顶栏、主表面和细边框角色，保持小圆角及紧凑标题层级。Core 设置使用 Works 的页面背景和顶栏，弹窗使用当前主题的主表面色；浅色时保留浅蓝灰背景、冷白淡蓝顶栏、白色内容区及淡蓝灰细边框。品牌交互强调 SHALL 使用当前主题的蓝色强调角色，主要出现在当前导航、焦点、链接和主要操作；禁用、错误与警告可使用必要的语义颜色，但颜色不能是状态的唯一信息。默认页面 SHALL 不出现紫蓝渐变、毛玻璃、深蓝大面积顶栏、营销式大卡片或明显投影。

#### Scenario: 登录与主导航
- **WHEN** 用户进入首次模型配置，或在 Core 设置弹窗中切换分类
- **THEN** 首设和弹窗使用同一基础色与层级。弹窗的当前分类使用当前主题中的蓝色选中态，其他分类保持低强调度

#### Scenario: 语义状态与视觉强调
- **WHEN** 页面同时包含主要操作、次要操作、错误和警告
- **THEN** 主要操作及焦点使用当前主题的强调角色；错误和警告仍由文字说明、必要的语义色与明确操作构成，不用品牌蓝伪装失败或危险动作

### Requirement: 在 Spec 中保留共享语义颜色基准

**Identifier:** UIL-011

Console 与 Desktop SHALL 沿用同一组浅色语义基准：页面背景 `#F5F8FC`、顶栏/次级表面 `#F8FBFF`、主表面 `#FFFFFF`、分组边界 `#DCE7F2`、控件边界 `#BAC9D8`、主要文字 `#1B2634`、辅助文字 `#526477`、交互强调 `#0969DA`、强调悬停 `#0759BA`、低强调背景 `#EAF3FF`、危险/错误 `#B42332` 和警告 `#8A5A00`。这些数值 SHALL 作为共享浅色基准保留。生产 Desktop 的深色使用 DUL-007 定义的等价语义角色；v1 Console 夹具保持原浅色行为。颜色 SHALL 与文字、可见焦点和可操作的反馈共同表达状态，不能成为状态的唯一依据。

#### Scenario: 文档迁移后新增浏览器页面
- **WHEN** 开发者在根 `docs/` 已移除的仓库中新增或调整浏览器页面
- **THEN** 能从本 Spec 得到共享语义颜色及适用范围，并按 UIL-002、UIL-004 与对应能力验证，不依赖被删除的说明文件

#### Scenario: 两端采用相同颜色角色
- **WHEN** Console 与使用浅色的 Desktop 同时呈现主要动作、错误和警告
- **THEN** 相同语义使用相同基准，状态仍由文字和必要操作明确表达，Serve 的布局限制不扩散到 Desktop

### Requirement: 图标语义与紧凑头部跨入口一致

**Identifier:** UIL-V13-CHROME-001

Desktop/Serve SHALL 沿用共享视觉角色、紧凑头部层级与原 PW 资源，各入口使用其适用的配色。头部不因等待、通知或增加评审入口增高或新增无用途空白。宽屏 Desktop 首页与 Admin Header SHALL 等高为52px，并共享水平对齐基线；Work 身份 Header 同为 52px，Service Toolbar 保持 39px 的次级密度。首页 Header 的既有 B 控件保持 icon-only，Work 列表/卡片的 Open 使用明确的轻量文字导航，必要的进入图形按同一语义取得，不强制再附图标。窄屏按必要布局折行为88px双行而不隐藏主要操作；其他本次未涉及的管理页面与表单继续使用自己的有效布局。

Work 的 Open SHALL 明确表示进入工作区，不使用播放或 Service 外链语义；列表/卡片允许只显示明确文字，其他需要图形的完成出口仍用共享进入语义。Start 继续表示生命周期启动，Service 新标签打开使用外链语义。Refresh SHALL 共用本变更确定的循环双箭头路径，常规图形为18×18 CSS px，不因小尺寸上下文缩成16px；图形尺寸不缩小原可操作热区。两端同语义 Refresh 使用同一来源，发起动作与真实目标由准确文字/无障碍名表达，busy 前后保持固定槽与几何。

本次局部呈现更新 SHALL 以当前规格和所属冻结原型为准，不从历史画面推导未声明的新行为；Service 与 Chat 次级工具栏保持39px；Files 列表/详情工具栏使用本变更明确的 44px 局部密度。Administration 的 Overview、Users、Setup、Models 四个短主导航与 Services/Files/Chat 导航 SHALL 使用对应批准的 18px SVG，保留双语可访问名称、真实权限及原导航目标；Setup 下 Defaults/Skills/Packages 次级导航 SHALL 保持 39px。Quick setup、Skills 与已知未结束操作 SHALL 继续在所属管理入口可达；Find operation 手动 ID 查询入口 SHALL 移除，其余入口不移动到 Work 行菜单。正常密度 SHALL NOT 裁掉长错误、未知状态或必要恢复控制。

#### Scenario: V14 覆盖历史视觉数值而不覆盖业务
- **WHEN** 实施者将52px/88px头部、Files的44px局部密度及共享图形应用到产品
- **THEN** 使用真实会话、健康及模型来源，保留首次读取、陈旧与未知状态；宽屏和 360px 对照验收分别记录，不能以历史记录或合成原型模拟宣称真实实现已通过

#### Scenario: Open 与 Start 分开
- **WHEN** Ready Work 显示 Open 而 Stopped Work 显示 Start
- **THEN** 列表/卡片的 Open 是明确的轻量文字导航且仅进入工作区，Start 仍执行启动；必要进入图形不使用 Service 外链或播放语义

#### Scenario: Refresh 大小一致
- **WHEN** 用户比较 Works、Files、Serve 或详情里的常规 Refresh
- **THEN** 18px循环双箭头来自同一共享定义，热区/文字对齐及 busy 前后几何保持，不用相似图形暗中切换身份或重试业务

#### Scenario: 紧凑 Header 与原 PW 标记
- **WHEN** 宽屏或窄屏查看 Works、Work、Service 和 Admin
- **THEN** 沿 V12/V13 的紧凑层级保留必要名称与动作，PW 图形不变形不重绘，不因普通反馈新增头部行

### Requirement: Core 内嵌管理 UI 延续 Desktop 控件语言

**Identifier:** UIL-SETUP-001

Desktop 首设和 Core 设置 SHALL 沿用项目 Logo、当前主题的共享令牌、控件、字号、焦点、等待与所选界面语言。已有深链接使用链接语义，打开 Settings 和在弹窗内执行操作使用相应命令控件。Quick setup 使用同一外壳和所属单列任务表单。同类控件继续遵守既有默认、悬停、焦点、禁用和加载规则。Works 全局菜单提供 Settings、About、导出日志和语言，沿用现行命令菜单键盘语义。弹窗使用所属标题、关闭按钮和分类导航，日志沿用原任务恢复流程。

#### Scenario: 跨入口的同类按钮
- **WHEN** 用户从 Works 进入设置或首次配置，并使用键盘和 360px 视口操作
- **THEN** 同一 Desktop 外壳保留返回 Works 与各设置导航。窄屏下顶部分类、主动作、错误和等待均可达，模型草稿按所属上下文处理

#### Scenario: 新增导航入口取得完整样式
- **WHEN** 用户在托管 Desktop 的 Works 全局菜单操作 Settings
- **THEN** Settings 命令可聚焦和键盘激活，菜单关闭后焦点进入弹窗；已有对象链接可用于浏览器原生导航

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
- **WHEN** 从 Works 打开全局菜单，选择 Settings 后再关闭弹窗
- **THEN** 弹窗显示自己的标题与分类，Works 全局菜单仍承载 About、语言、日志导出和真实连接信息

#### Scenario: Admin 菜单的键盘和外侧关闭
- **WHEN** 以键盘、Tab/Escape 或外侧指针使用全局菜单
- **THEN** 遵守现行遍历、关闭和焦点移交规则，无焦点陷阱

#### Scenario: Workbench 属于顶栏导航
- **WHEN** 在 Settings 弹窗中点击关闭或按 Escape
- **THEN** 遵守草稿离开保护；已关闭时恢复 Works 原列表及有效焦点，背景交互恢复

#### Scenario: 快速配置使用管理区容器
- **WHEN** 从 Core 设置进入 Quick setup 后返回 Runtime
- **THEN** 模型配置在原首设页面沿用单列表单，返回 Runtime 后进入 Works 上方的 Settings 弹窗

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
- **THEN** 首设、Works 与设置弹窗的控件、选中态、焦点及错误反馈采用同主题对应角色；配色不改变回退、设置样式失败后的恢复或模型草稿保护
