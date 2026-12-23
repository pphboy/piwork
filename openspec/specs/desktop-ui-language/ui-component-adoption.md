# UI组件规范采用说明

[Piwork UI Component Specification v1.0](ui-component-spec-v1.0.md) 是项目所有者于2026-10-14直接提供并要求后续UI开发遵循的产品级组件选型依据。原文保持不改；其中Proposed是来源文件原始状态，不代表仍等待采用授权。

采用原则：先判断任务/作用域/中断性，再选择交互模式与容器，最后考虑样式。新增或修改UI按规范审查，优先修复具体的语义误用与真实使用障碍。采用本规范不授权一次性重写全部UI、引入组件库/设计系统、自动化LINT-UX流水线、命令面板或其他新功能。

所有者同时明确“不要过度设计”：无障碍条目用于指导正确组件、基本键盘和焦点行为，不是本次工作的独立最终目标，也不表示已完成WCAG认证、全量触屏或读屏矩阵。按实际影响验证并报告未测；审查清单不等于默认全量承诺。

后续更具体、更新的用户要求优先于一般默认值。例如当前所有Modal开关动画保持移除；常规布局的 Show/Hide Chat 仅归合并后的单行 Work 工作栏；Service 专注布局保留同一意图的唯一入口，不复制到侧栏或 Chat 导航。既有Core/API、安全权限、危险操作确认、异步写锁及草稿连续性不能为了表面组件一致而弱化。

此文件及规范是稳定开发入口；每次具体变更仍在所属OpenSpec change记录范围、例外和实际验证结果，不以采用规范为由自动归档或同步无关delta。

## 日常功能与验收

按 DUL-001、DUL-PRIMITIVES-003 和 PM-007/008，普通功能沿用所属入口和已有控件，无需再出视觉选项、补画历史原型或重跑全站矩阵。设置字段沿用现有表单、草稿和保存状态，页面只安排内容与布局。修改禁用等通用状态时只改共享角色，核对原生、React 及后加载样式的实际入口。只有任务或风险变化需要新的交互语义时才单独设计。

## 角色与共享入口

后续 Desktop 与共享 UI 按下列角色落到现有入口，不新增组件库或第二套样式：

- 基础控件与表单：`apps/ui-shared/controls.css`、`form-controls.css`、`tokens.css` 保存按钮/图标按钮、字段、原位反馈与语言取值选择器等共同语义；`apps/desktop-webui/src/desktop-controls.css` 只放 Desktop 焦点与弹层即时开关。浅深色、字阶、间距和尺寸在 `tokens.css` 定义，`theme.css` 负责组合与主题映射。
- 居中框体：`apps/desktop-webui/src/theme.css` 的 `.desktop-dialog-surface`（12px 圆角、主题表面、边框、`--dialog-shadow`）、`.desktop-dialog-layout`（单列、`max-height: calc(100dvh - 48px)`、正文滚动）与 `.desktop-dialog-backdrop`（Radix 遮罩）是同一来源；原生 `dialog` 经 `dialog.desktop-dialog-surface::backdrop` 取得 `--dialog-backdrop`，不再为单个对话框写遮罩颜色。
- 原生模板（`src/app.ts`、`src/core-settings/app.ts`、`src/core-settings/quick-setup.ts`）从已有 `btn`/`Button`/feedback helper 取用角色；React/Radix 经 `src/ui/index.ts`，`src/ui/primitives/dialog.tsx` 复用同一遮罩与表面类。是否 React 不决定合规，语义与有效计算样式才决定。
- 检查器：按 DUL-CONSISTENCY-001 和 DWUI-SHARED-RAIL-001，`apps/desktop-webui/src/work-inspector.ts` 的 `inspectorPanel` 和 `apps/desktop-webui/public/work-inspector.css` 提供共用框体。操作记录、原任务、旧快照恢复与两类导出替换同一栏的内容，不当作居中模态；已有业务动作或危险确认仍用自己的角色。
- 反馈：当前产品按 UIL-NOTICE-001 在原控件或所属对象表达短结果与恢复，不采用 v1.0 中 Toast 的一般建议。两端复用 `apps/ui-shared/feedback-primitives.js` 的图标与等待外观，各自拥有表单、任务和恢复状态；Desktop 入口用 `src/control-feedback.ts` 处理原控件的短反馈。字段错误留在字段；DWUI-WORK-READ-ALERT-001 指定的读取失败仍用 Work 专属居中 Alert 和所属更多菜单。浮动 Notice/Toast 宿主已退役，不以其他位置、函数名或样式类恢复。

## 局部例外

以下保留是明确的局部职责，不是待清理遗漏；改变前须同时更新直接消费者与验收：

- 边缘角色：锚定菜单/抽屉等 Edge 面板保留 `.modal::backdrop` 自有遮罩；共享语言取值选择器保留 `.language-picker::backdrop { background: transparent }`。
- 即时开关：`dialog, dialog::backdrop { animation: none; transition: none }` 这类只声明动画/过渡的回退规则保留，不能附带背景、`backdrop-filter` 等外观覆盖。
- 启动回退：脚本或样式尚未接管前的静态启动壳与页面布局保留可用。
- 第三方 Service 文档不继承 Desktop 控件样式，验证嵌入时保护既有访问边界。
- 布局专用规则（如 `operation-panels-v6.css`、`workspace-service-chat.css` 的对象布局）不因文件名旧而删除。

## 回归方式

- `node scripts/check-ui-language.mjs`：检查页面覆盖通用控件状态、重复定义共享令牌与旧管理链接，同时报告 Desktop 生产源与共享层中已退出的 `.toast` 规则/标记，以及分对话框或通用 `dialog::backdrop` 的外观覆盖（文件、行号、选择器）；共享遮罩、即时开关回退与上述边缘角色保持通行。
- `node --test scripts/check-ui-language.test.mjs`：可执行的负例须实际失败，合法正例须通行，避免规则退化为只匹配类名。
- `node scripts/check-webui-boundaries.mjs` 保持依赖方向与循环检查。静态检查不能证明 cascade、可见性或可访问名称；居中框体、遮罩、44px 标题栏与关闭热区、短视口滚动和焦点仍由 `v6-controls`、`operations-v6`、`a1-shared-rail`、`feedback-controls`、`onboarding` 等 Playwright 用例按生产计算样式核对。
