# Spec Delta

## MODIFIED Requirements

### Requirement: Serve 管理面板呈现安静的技术工作台

**Identifier:** UIL-002

Desktop 的首次配置与 Core 设置 SHALL 复用浅蓝灰背景、冷白淡蓝顶栏、白色内容区、淡蓝灰细边框、小圆角及紧凑标题层级。Core 设置使用 Works 的页面背景和顶栏，弹窗呈现白色内容区。品牌交互强调 SHALL 使用同一亮蓝色系，主要出现在当前导航、焦点、链接和主要操作；禁用、错误与警告可使用必要的语义颜色，但颜色不能是状态的唯一信息。默认页面 SHALL 不出现紫蓝渐变、毛玻璃、深蓝大面积顶栏、营销式大卡片或明显投影。

#### Scenario: 登录与主导航
- **WHEN** 用户进入首次模型配置，或在 Core 设置弹窗中切换分类
- **THEN** 首设和弹窗使用同一基础色与层级。弹窗的当前分类有明确亮蓝选中态，其他分类保持低强调度

#### Scenario: 语义状态与视觉强调
- **WHEN** 页面同时包含主要操作、次要操作、错误和警告
- **THEN** 主要操作及焦点使用统一亮蓝；错误和警告仍由文字说明、必要的语义色与明确操作构成，不用品牌蓝伪装失败或危险动作

### Requirement: 管理内容采用紧凑且统一的页面结构

**Identifier:** UIL-003

状态、Runtime、New Work defaults、Skills、Packages 与 Operation 详情 SHALL 在 Core 设置弹窗中采用一致的标题、section、内容行、表单字段和操作区域视觉层级。列表条目 SHALL 使用行与分隔线组织，不为每条记录叠加完整 section 卡片。Core 设置弹窗在桌面使用左侧分类和右侧内容，窄屏使用顶部分类和下方内容。类别切换和打开详情 SHALL 共用弹窗的尺寸及内容边界，标题、说明和同级 section 对齐。长表格与技术内容 SHALL 在所属区域换行或滚动，导航和主要动作在视口内可用。桌面管理表单 SHALL 使用统一的标签列和控件列，输入、选择器、文本区、文件选择、字段帮助、校验错误及提交动作 SHALL 对齐到控件列，字段组 SHALL 保持该列的边界。首次配置继续使用最大 1100px 的页面轨道及所属单列任务表单。360px 宽屏 SHALL 将管理表单折为单列，并让上述元素共用同一左边界。标签、帮助文字、输入与操作 SHALL 有可扫描的视觉区别；长 ID、代码、配置文本和表格 SHALL 在对应容器内换行或滚动，不撑破卡片或页面布局。密度 SHALL 支持管理员在常见桌面视口内扫描和操作，不使用大面积装饰性留白或仪表盘式指标卡。

#### Scenario: 列表和编辑区并存
- **WHEN** 管理员查看 Skills 或 Packages 列表及关联的上传或安装表单
- **THEN** 列表与表单表现为左右边界均对齐的一级 section，列表记录使用紧凑行，表单字段保持内部网格，主要动作位置稳定，不出现卡片套卡片的重复边框与阴影

#### Scenario: 同页状态与配置卡片对齐
- **WHEN** 管理员在桌面或 360px 视口查看同一设置分类中连续的状态、说明、列表或编辑区
- **THEN** 同级一级卡片的左右边界一致；长内容局部换行或滚动，不使其中一张卡片变宽或变窄

#### Scenario: 跨管理路由的页面轨道
- **WHEN** 管理员在相同桌面视口切换 Runtime、Models、Library、New Work defaults 或进入已知 Operation 详情
- **THEN** 弹窗保持同一宽度，右侧内容的标题、说明及同级 section 左右对齐，分类切换与表单展开不推移 Works

#### Scenario: 登录窄表单与管理页面
- **WHEN** 管理员分别打开首次模型配置和 Core 设置
- **THEN** 首次配置保持所属页面轨道及单列任务表单，设置内容按弹窗边界呈现；两处共享控件和字段对齐规则

#### Scenario: 长技术内容
- **WHEN** 页面出现长账号、包名、Operation ID、公开配置或较宽的表格
- **THEN** 文本仍可读取或复制，溢出限制在对应区域内，不遮挡导航或主要动作

#### Scenario: 桌面表单与窄屏折叠
- **WHEN** 管理员分别在 1440px 和 360px 视口查看模型、Runtime、New Work defaults、Skill 上传和 Package 来源表单
- **THEN** 桌面版字段控件、帮助／错误文字与提交动作共享控件列的起点，字段组不偏移；窄屏版折为单列且可完整访问文件选择、文本区、复选框和提交动作

### Requirement: Core 内嵌管理 UI 延续 Desktop 控件语言

**Identifier:** UIL-SETUP-001

Desktop 首设和 Core 设置 SHALL 沿用项目 Logo、共享浅色令牌、控件、字号、焦点、等待与所选界面语言。已有深链接使用链接语义，打开 Settings 和在弹窗内执行操作使用相应命令控件。Quick setup 使用同一外壳和所属单列任务表单。同类控件继续遵守既有默认、悬停、焦点、禁用和加载规则。Works 全局菜单提供 Settings、About、导出日志和语言，沿用现行命令菜单键盘语义。弹窗使用所属标题、关闭按钮和分类导航，日志沿用原任务恢复流程。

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
