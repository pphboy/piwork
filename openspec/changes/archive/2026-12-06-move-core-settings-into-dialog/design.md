# Design

## Context

当前 [Desktop 入口](../../../../apps/desktop-webui/src/entry.ts) 遇到 `/#/core/...` 时切换样式并启动另一套页面挂载，跨设置与 Works 边界会整页重载。[配置模块](../../../../apps/desktop-webui/src/core-settings/app.ts) 已经拥有相应分类、对象详情、表单、观察和离开检查。[路由解析](../../../../apps/desktop-webui/src/settings-navigation.ts) 负责识别设置目标，[Web 入口](../../../../internal/webapp/core_settings.go) 负责旧地址映射及 Core API 转接。

## Goals / Non-Goals

让 Works 保持为日常管理的背景和返回位置。弹窗与首设共享现有设置数据、权限检查和写入语义。本变更触及托管 Desktop 的设置入口、显示容器、导航及其文档。单 Work Settings 及本机 CLI Desktop 由各自现行入口管理。

## Decisions

**1. 由 Desktop 挂载稳定的 A 版弹窗。** Works 全局菜单在确认具备现有管理准入时提供 Settings 命令，开启前关闭原菜单。弹窗从现有 Desktop 入口装配，在 Workspace 渲染更新时保留自己的挂载、滚动和焦点。现有 Core 设置模块提供可挂载的内容与明确的会话生命周期，复用 Runtime、Models、Skills、Packages 与新 Work 默认视图。按弹窗容器约束 CSS，作用域与首设和 Works 分开。桌面固定左栏，窄屏将同一分类列表放到顶部，内容独立滚动。

**2. 保留地址合同。** 继续使用现有目标映射解析管理 hash。`/#/core/setup` 及其准备步骤由首次设置页面承载，其余已支持的管理目标由 Works 上的设置弹窗承载。旧 HTTP 地址继续经过现有的受限重定向，弹窗沿用模型、Skill、Package 和 Operation 的对象定位、404 与不可用语义。详情放在所属分类中，既有诊断及 About 内容各自可由原目标到达，一级分类仍为四项。

```text
Works menu > Settings -----------------------+
Known settings link > current target --------+--> Works + Settings Dialog
Legacy /admin/... > existing target mapping -+     Runtime / Models / Library / Defaults

Missing configuration or /#/core/setup --------> Quick setup / Prepare
```

浏览器地址仍可分享和重载。前进、后退和弹窗内的导航都解析同一个设置目标。常规打开与关闭保留当前 Works 搜索、列表模式和滚动；从深链接直接进入时，关闭显示 Works，不依赖浏览器上一条记录属于本站。首设修复入口通过已有导航到达对应弹窗目标，返回时从已确认的首设状态恢复。显式管理目标优先于普通首页的首设自动进入条件。

**3. 一个离开判断承接现有保护。** 设置关闭按钮、Escape、分类切换和浏览器后退都交给现有草稿与待确认写入逻辑。取消离开时历史地址与当前内容一致，真正离开时结束所属读观察并清理敏感输入。已接受任务由 Core 继续，未知写入继续按原目标读回和防重提交处理。确认提示和编辑子流程遵守现有模态层级，关闭弹窗后焦点回到 Works 菜单按钮，脱离原触发场景时回到 Works 的合法控件。

## Risks / Trade-offs

- 当前设置模块拥有全页初始化、历史监听和页面样式。移入弹窗时限定这些职责的作用域，避免页面更新覆盖表单，或重复挂载产生两个轮询和提交入口。
- 准备失败或 Runtime 缺失时，配置修复仍需可达。沿用现有访问控制、健康事实和合法返回地址，保留首设的局部错误及重试。
- [能力库的活跃增量](../../redesign-admin-capability-library/specs/serve-ui/spec.md) 也编辑 `SUI-004`，其旧顶层导航仍提及 `User access`。同步重叠条款时以当前免登录主规格和本次确认的入口为准，同时保留能力库分类、对象定位和操作回读语义。

## Migration Plan

随同一宿主版本构建并内嵌 Desktop 资源。旧公开地址通过既有映射进入新容器。回退通过恢复上一版 Core 程序及其内嵌资源完成，本次调整只涉及浏览器导航和呈现。
