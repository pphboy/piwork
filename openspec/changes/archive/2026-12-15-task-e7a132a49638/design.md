# Design

## Context

`apps/desktop-webui/src/app-shell.ts` 的 `appShell()` 在导航插槽之外绘制栏头。目前左侧是纯文字，`src/app.ts` 的 `workHeader()` 另有一枚 28px 标志。Work 和独立应用窗口复用标题栏，但只有前者使用共享侧栏。托管 Core 设置使用相同外壳，自己管理导航插槽、写入和离开确认。行为见 `specs/ui-language/spec.md` 的 UIL-010，布局沿用 DUL-WORKS-CHROME-001、DUL-007 及 UIL-V13-CHROME-001。

## Goals / Non-Goals

**目标：** 按 `piwork-logo-switch-v1` 默认 B 视图分配品牌位置，保持熟悉的返回行与控件。用同一外壳状态决定显隐，用当前页面的导航处理保护草稿。

**非目标：** 不引入新的导航状态、存储、路由或品牌配置，不照搬原型的模拟数据、样式包、方案切换器或事件脚本。独立首设、启动和无侧栏窗口的品牌保持原状。

## Decisions

### 1. 品牌是一个链接，不是两个控件

```yaml
component_decision:
  user_intent: "识别 Piwork，返回工作区目录"
  task_scope: "Desktop 共享侧栏栏头"
  interrupt_main_task: false
  persistent_workspace_needed: false
  risk_level: reversible
  chosen_pattern: "原生导航链接，图文同一焦点"
  rejected_patterns:
    - "图标按钮：目标是可寻址的目录，不是本页命令"
    - "合并返回行（C）：改变熟悉的位置和设置返回来源"
  states: [default, hover, focus-visible, collapsed-inert]
  keyboard_contract: "Tab / Shift+Tab 聚焦，Enter 激活；沿用窄屏 Escape 收起"
  dismiss_and_focus: "沿用侧栏切换按钮回焦和既有离开确认的回焦规则"
  error_and_recovery: "写入中沿用现有限制；取消离开保留页面和草稿"
```

在 `.desktop-sidebar-head` 用 `href="#/works"` 的链接包住 `/desktop/piwork-logo.svg`（24×24、`alt=""`）和现有 `Piwork` 文字。通过 `src/i18n/app.js` 和调用方传入转义后的中英文名称，含 Piwork 及返回目标。不要直接套用带 Desktop 标签和 40px 图的旧 `brand()`。`public/app-shell.css` 将原文字的弹性空间交给品牌，保留相邻按钮尺寸、顺序、主题色及可见焦点，不移动账号挂载点或导航插槽。

### 2. 单一展开状态，不搬动应用节点

| 页面 | 侧栏或抽屉展开 | 收起 |
| --- | --- | --- |
| 工作区目录、托管 Core 设置 | 栏头 24px + Piwork | 不另加标志 |
| Work | 栏头 24px + Piwork，标题旁不占位 | 标题旁原 28px |
| 无侧栏独立窗口 | 不适用 | 不受规则影响 |

沿用 `setShellExpanded()`、760px 断点、`.is-expanded`、`inert` 和按钮回焦。`public/style.css` 在已有展开态标题栏规则旁局部隐藏 `.work-brand-logo`。仅折叠时勿依赖宽度为零来判定品牌不可见，确保品牌也随折叠隐藏。对共享外壳内 Work 读取中或不可用时的 `topbar()` 检查有无重复品牌，只在确有重复的展开态处理，不改外壳外页面。无需额外监听、重新渲染画布或移动 iframe。方案 A 会在展开时重复显示标志，故不采用。

### 3. 相同目录目标，不同页面各自负责离开

- 目录与 Work：沿用真实目录链接和 `src/app.ts` 的 `handleRouteNavigation()`，与原「工作区」行相同。未保存文件或配置由 `dirty()`、`view.configDirty` 和 `guard()` 决定是否放行，不再并行触发一次返回命令。已在目录时不附带筛选或重置动作。
- 已挂载托管 Core 设置：栏头不是 `#desktop-sidebar-slot` 的子节点。仅对该品牌链接的普通当前页激活（含 Enter）阻止默认跳转，交给 `src/core-settings/app.ts` 现有 `requestCoreSettingsExit('/#/works')`。`leaveForWorkbench()` 检查写入锁、编辑器与草稿，放行后由 `syncCoreSettings()` 的回调完成导航。未挂载时不吞掉原生链接；不拦截浏览器修饰键开新页。
- 不把品牌标成原「工作台」入口。该入口继续无参请求退出，按 `coreReturn` 和当前身份回到来源或目录。品牌不得提前清空来源或手改历史；取消时两条路径都能继续使用。无需新的确认框或草稿逻辑。

## Risks / Trade-offs

- 同目标链接从一个变为两个 → 原返回行测试限于 `#desktop-sidebar-slot`，品牌限于栏头；检查 `test/work-navigation.ts`、共享夹具、浏览器及真实入口脚本，避免用 `.first()` 掩盖歧义。`test/real-core.mjs` 按实际开合检查可见位置，保留字节和键盘断言。
- 232px 栏头中的可用空间有限 → 在账号实际出现的 Work 上测量图文和按钮边界，检查 360px 抽屉与宽屏两种状态。折叠检查焦点和真实可见性，不以图片节点数量代替可见数量。
- 原型不能证明草稿保护或嵌入交付 → 用生产构建验证两种离开路径、同一个 Service 文档以及双端实际提供的资源；区分合成数据和真实入口证据。

## Migration Plan

无数据迁移。由现有 `make webui-assets` 同步 `internal/desktopassets/static/`，再用 `make build-go` 构建同版 Core 和 CLI。回退时将相关源代码、测试和对应嵌入资源一起恢复并重建；不涉及外部发布。

## 验收事实

- 360px 窄屏实测发现全局图片最大宽度将收起态 Work Logo 压到 24×28px；仅在共享侧栏的 Work 标题内解除该限制。定向复测 9/9，`navigation works settings shell` 379/379（另有 6 个前置导航探针通过），私有入口通过，未修改独立窗口。
- Linux amd64、Go 1.25.5、Chromium 140 上用生产 Core 与 CLI 运行 16 个组合（双入口 × 中英文 × 浅深色 × 1440/360px），共验证 40 个目录、Work 与适用的托管设置页面。实测 232×50px 栏头、展开 24×24px 与收起 28×28px，分别验证品牌、原返回行、键盘焦点、草稿保护及同一真实 Service 文档。设置在途场景使用真实 PATCH，只延迟浏览器收到响应。双端响应的 JS/CSS/SVG 嵌入字节一致，SVG 与共享源一致且固定地址可解码。
- 真实 Chromium 诊断中，候选与变更前基线都能复现抽屉刚展开、尚未绘制时指针点击落入 Service iframe 的竞争；未在本变更修改。验收先确认抽屉已绘制，再单次真实点击，断言原返回行收到可信事件并返回目录；CLI 窄屏定向复测 20/20，串行矩阵完整通过。
- 原生验收仅使用隔离安装和合成 Work、Service 及模型配置，未向模型发请求。未覆盖其他浏览器、实际移动设备或外部发布；未断言 Work 首次异步加载期间的原返回行。临时脚本、测量日志和截图位于被忽略的 `dist/brand-acceptance/`。
