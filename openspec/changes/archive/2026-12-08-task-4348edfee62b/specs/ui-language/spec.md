# UI Language Delta

## MODIFIED Requirements

### Requirement: Serve 管理面板呈现安静的技术工作台

**Identifier:** UIL-002

Desktop 的首次配置与 Core 设置 SHALL 复用 DUL-007 的画布、顶栏、主表面和细边框角色，保持小圆角及紧凑标题层级。Core 设置使用 Works 的页面背景和顶栏，弹窗使用当前主题的主表面色；浅色为 Misty Mint 的白色画布、浅灰顶栏和细分隔。品牌交互强调 SHALL 使用当前主题的强调角色，主要出现在当前导航、焦点、链接和主要操作；禁用、错误与警告可使用必要的语义颜色，但颜色不能是状态的唯一信息。默认页面 SHALL 不出现紫蓝渐变、毛玻璃、深蓝大面积顶栏、营销式大卡片或明显投影。

#### Scenario: 登录与主导航
- **WHEN** 用户进入首次模型配置，或在 Core 设置弹窗中切换分类
- **THEN** 首设和弹窗使用同一基础色与层级。弹窗的当前分类使用当前主题的选中态，其他分类保持低强调度

#### Scenario: 语义状态与视觉强调
- **WHEN** 页面同时包含主要操作、次要操作、错误和警告
- **THEN** 主要操作及焦点使用当前主题的强调角色；错误和警告仍由文字说明、必要的语义色与明确操作构成，不用品牌色伪装失败或危险动作

### Requirement: 各交互状态在键盘与窄屏下仍可辨识

**Identifier:** UIL-004

管理面板 SHALL 为正常、加载、空集合、成功、失败、警告、禁用、悬停、选中和键盘焦点提供一致且可辨识的视觉状态。加载、空集合和失败 SHALL 保持不同提示和已有可执行入口；禁用控件 SHALL 仍可读且不被误认为已成功。键盘焦点 SHALL 使用当前主题的可见焦点轮廓，不仅依赖背景色；旧 Console 夹具沿用原配色；普通文字与背景的对比度 SHALL 至少为 4.5:1，大字至少为 3:1。360px 宽屏 SHALL 无整页横向溢出，导航、表单和主要动作仍可使用；宽表格可在自己的区域横向滚动。视觉改动 SHALL 保留既有安全、认证、错误反馈、草稿与上传语义。

#### Scenario: 加载、空态与失败
- **WHEN** 用户或包列表分别处于加载、空集合或请求失败
- **THEN** 三种状态各有清楚的文字和符合场景的等待、创建或重试入口，视觉样式不会把失败表达为空集合

#### Scenario: 键盘与窄屏
- **WHEN** 管理员用键盘在 360px 宽屏操作导航、表单、文件选择及提交按钮
- **THEN** 当前焦点清晰可见，所有主要动作可到达且不被裁切，页面本身无横向滚动，宽表格在自身容器内滚动

### Requirement: Console 与 Desktop 统一项目 Logo 并移除页头产品名文字

**Identifier:** UIL-010

托管与独立 Desktop SHALL 使用仓库当前项目 Logo、Desktop 标签及紧凑 Work Header。Logo 为所有者选定的灰色像素图形与绿色指针；首次配置、Core 设置和现有共享资产消费者使用同源图形，只允许保留图形与配色的裁切和尺寸适配。保留业务标题和内容名称。静态 Logo 从固定地址加载，深链接和窄屏亦可使用。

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
- **THEN** 现行 Logo 从已嵌入的固定地址提供为 PNG，不依赖当前路径

#### Scenario: 窄屏与原功能标题
- **WHEN** 在 360px 访问模型、管理或 Work
- **THEN** 业务标题、返回入口和品牌仍清楚可达

### Requirement: 在 Spec 中保留共享语义颜色基准

**Identifier:** UIL-011

Console 与 Desktop SHALL 共用颜色语义而不强制使用同一色值。旧 Console 夹具保持原浅色基准：页面背景 `#F5F8FC`、顶栏/次级表面 `#F8FBFF`、主表面 `#FFFFFF`、分组边界 `#DCE7F2`、控件边界 `#BAC9D8`、主要文字 `#1B2634`、辅助文字 `#526477`、交互强调 `#0969DA`、强调悬停 `#0759BA`、低强调背景 `#EAF3FF`、危险/错误 `#B42332` 和警告 `#8A5A00`。生产 Desktop 的浅色 Misty Mint 和系统自动深色 SHALL 使用 DUL-007 定义的语义角色。颜色 SHALL 与文字、可见焦点和可操作的反馈共同表达状态，不能成为状态的唯一依据。

#### Scenario: 文档迁移后新增浏览器页面
- **WHEN** 开发者在根 `docs/` 已移除的仓库中新增或调整浏览器页面
- **THEN** 能从本 Spec 得到共享语义颜色及适用范围，并按 UIL-002、UIL-004 与对应能力验证，不依赖被删除的说明文件

#### Scenario: 两端采用相同颜色角色
- **WHEN** Console 与使用浅色的 Desktop 同时呈现主要动作、错误和警告
- **THEN** 各入口使用当前主题的同义角色；Desktop 的换色不改变旧夹具色值，状态仍由文字和必要操作明确表达，Serve 的布局限制不扩散到 Desktop

### Requirement: 图标语义与紧凑头部跨入口一致

**Identifier:** UIL-V13-CHROME-001

各入口 SHALL 沿用共享视觉角色、紧凑头部层级与 UIL-010 的 Logo，使用各自适用的配色。头部不因等待、通知或评审入口增高或新增无用途空白。生产 Desktop 的顶栏、Work 身份及次级工具栏使用 DUL-007 的层级，窄屏只按实际需要换行，不隐藏主要操作；其他未涉及的管理页和夹具继续使用自己的有效布局。首页 Header 的既有 B 控件保持 icon-only，Work 列表/卡片的 Open 使用明确的轻量文字导航，必要的进入图形按同一语义取得，不强制再附图标。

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
