# Design

## Context

以本提案关联的 A · 顶部标签 `work-settings-tabs-v1` 为外观和流程基准。默认画面及 `?state=empty|packages|agents|service|requests|info|search` 分别用于对照；用户截图说明改造前的问题。原型中内存数据、模拟权限与结果不代表生产行为。现行 DUL-002、DUL-CONSISTENCY-004、DWUI-005、DWUI-REQUEST-WORKINFO-OVERLAY-001、DWUI-COMMAND-001 的变化见本次增量；DWUI-INLINE-SAVE-001、DWUI-FEEDBACK-001、DWUI-SHARED-RAIL-001、DWUI-FOCUS-001 和访问契约继续约束真实操作。

## Goals / Non-Goals

- 在一套 Desktop 生产入口中使用 A1 的侧栏、单行 Work 栏、工作区与右栏。布局根据实际可用空间收缩，不重新定义全局断点、Logo 或外壳导航。
- 只调整展示与交互衔接。`apps/desktop-webui/src/app.ts` 沿用现有操作派发和所有权判断，适配器仍负责读写与访问链接。不增加路由、持久化、轮询、重放策略或 UI 库，不把原型 JS/CSS 复制为另一套实现。

## Decisions

### 设置：分类与编辑解耦

`settingsPage()` 与 `skillsSettings()` 配合 `public/work-settings-v6.css`、`public/style.css`，消除旧居中规则和分类侧列占位。页头与内容顶对齐，内部列表及编辑区各自可滚动。采用 A 而非子导航往返或多组目录，让用户切换 Skill 时仍看得到当前文件。空集合使用通栏单一说明，标题和正文的添加动作共用原弹窗；搜索只筛 Work 已有 Skill，不能把未读、读错或无匹配误画成空 Work。窄屏允许标签另起一行，用紧凑选择切换对象和文件，不依赖横向拖动画布。Pi Packages 保留安装、详情和来源，AGENTS.md 保留原导入及编辑。

页头读取现有配置、共享草稿与保存回执，文件状态留在文件旁。普通修改仍按原规则自动保存；无事可做时不占用空间展示禁用的放弃和保存全部。需要显式保存、放弃、离开保护、错误恢复或核对时沿用原动作。只对当前 Core 已确认 `pendingApply` 显示「应用更改」，能否执行仍检查读取有效性、草稿和锁；保存、应用请求被受理、运行时实际加载不可相互推断。切换分类、刷新和晚响应不能覆盖较新的编辑或误自动应用。

### 请求：共用位置，不共用业务状态

```
原 Chat ⋯ → 请求列表 ⇄ 请求详情 → 已有执行 / 证据 / 文件入口
    ↑          │                   │
    └──关闭列表┘          按原来源返回详情
```

按 `src/work-inspector.ts`、`public/work-inspector.css` 和 `inspectorMarkup()` 的右栏布局呈现请求，不给 `#modal` 换一层皮。复用同一个右栏位置、标题与可滚动正文，Work 信息仍用原目标和动作。请求列表紧凑展示筛选、刷新、目标摘要和状态；详情先结果再执行和证据，与原始请求 ID 绑定。关闭详情含 Esc 先回列表；真正的确认弹窗或菜单优先处理自身退出。窄屏在 Work 栏下只见当前面板，标题和出口始终可达。专注或仅 Chat 时回原布局；不以新会话或重挂 Service 实现切换。

`app.ts` 现以 `view.modal` 表示 `pi-requests` / `pi-request-detail`。把这两种展示与模态遮罩、焦点限制分开，复用 `requestNavigation`、`readRequestPage()`、`backToRequests()` 和原观察/动作状态；一处判断当前可见检查对象，避免两份导航事实。同步核对 Esc、Chat 显隐、文件证据 `fileSourceReturn`、原回焦点与滚动保存、通知区域、命令准入等对旧模态的依赖。检查器关闭、身份或 Work 切换后不能被迟到响应拉回；过滤、游标、请求身份、刷新与核对结果按原所有者收敛。关闭停止对应可见观察，不取消业务；保留历史只读、取消竞争、重试新请求及未知结果不重放。原 Chat 输入上下文在隐藏期间不接收误操作，返回恢复草稿、选区及阅读锚点；不改变 Work 信息的目录行入口。

### Service：入口前移，不改目标

`src/work-chrome.ts` 提供目标及可用性，`workHeader()`、`serviceHeaderControls()`、`focusControls()`、`workspaceChatToggle()` 按 A 排列。长名称先收缩，动作不挤到第二行。移除仅为复制存在的 Service 更多触发器及 `syncServiceCommandMenu()` 对应挂载和键盘引用，保留选择器内管理和 Work 菜单。链环沿用 `copy-local`、`adapter.localLink(workId, serviceId, port)`、托管/本机文案与复制失败反馈，不手拼 URL、不用管理对象替代当前选择；斜箭头沿用 `open-app`，不合并这两种动作。保留专注模式的全屏与恢复。文件和设置不渲染这组链接。

### 搜索：按作用域呈现原命令

保留 `paletteAvailable()`、`paletteControls()`、执行前重新取得原目标及锁检查。在 `src/ui/command-palette.tsx` 的现有面板中增加图标与分组，按原命令作用域而非本地化文本分类。过滤后只显示非空组，方向键、滚动、活动项和 Enter 使用相同的可选序列；组名不参与匹配和执行。输入区使用单一焦点线、放大镜和 Esc，不以移除所有焦点样式来消除粗绿框。无匹配、输入法组合、关闭回焦、权限变化以及 Service 内快捷键隔离遵循原契约。

样式以局部选择器消费 `apps/ui-shared` 的 tokens、控件和图标，沿用 `src/theme.css`、`src/desktop-controls.css` 与 `src/i18n/app.js`。缺失图标按现有机制补充；仅为命令搜索调整输入外观，避免影响其它表单和弹窗。遵循 `desktop-ui-language` 的组件采用说明，不另建全套控件。

## Risks / Trade-offs

- 旧请求测试依赖 `#modal` 和底栏 → 换成真实检查器定位，保留对原请求、焦点、分页、锁、文件往返和 iframe 文档连续性的行为断言，不用仅截图替代。
- 紧凑布局可能挤掉英文按钮、窄屏退出或错误 → 按 A 在宽屏与约 390 px 窄屏对照，并检查折叠侧栏、长名称、浅深色及中英文；按原业务状态而非原型定时器判定结果。
- 共用资源可能只在开发态更新 → 从源码构建生成资源，检查生成一致性并重建两个宿主。旧未归档变更不重写；后续归档时留意同名 Requirement 的先后顺序。

## Migration Plan

无需迁移配置或会话数据。按功能边界连同相关测试和对应嵌入产物交付；如需回退，回退相应展示改动与配套测试，重新生成并构建两端，不回滚用户配置或业务请求。
