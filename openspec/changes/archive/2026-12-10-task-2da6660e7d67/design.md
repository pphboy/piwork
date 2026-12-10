# Design

## Context

见 proposal.md「Why」。当前实现的相关事实：

- `topbar()`（`apps/desktop-webui/src/app.ts`）在 Works 输出 `<header class="topbar topbar-works">`，直接放品牌与 `.topbar-right`；`style.css` 让 `.topbar` 用 `justify-content: space-between` 铺满视口，`workspace-directory.css` 用 `padding-inline: clamp(12px, 3vw, 24px)` 贴边。
- `#app .works-page` 是 `max-width: 1120px; margin-inline: auto; padding: 24px 28px 36px` 的居中列。宽窗口下顶栏贴边、内容居中，两者相差数百像素。
- `worksToolbar()` 输出两段：`.directory-heading`（`h1` + 导入/新建图标）与 `.works-toolbar`（搜索框 + 视图切换挂载点 + 孤儿任务入口 + 刷新），两者都是 `space-between`。
- `works()` 的页脚 `.works-footer` 右侧渲染 `works.count` + 账号名；空集合走 `.works-empty`（已有纯图标新建 + 导入）。
- 既有浏览器测试通过 `.works-toolbar`、`.directory-heading`、`.directory-heading .actions`、`.works-toolbar > .actions`、`.works-footer` 等选择器断言结构与几何。

## Goals / Non-Goals

**Goals:**

- 用一条工具带取代两行头部，列表整体上移，宽窗口下目录页重心集中。
- 顶栏与目录列同轴，同时保持 44 CSS px 单行与既有图标入口不变。
- 在不大改既有选择器和业务委托的前提下完成重排，控制回归面。

**Non-Goals:**

- 不改 Core 诊断浮层的内容、锚定与非模态行为。
- 不改 List/Grid 卡片内容结构、行内动作语义、权限与确认路径。
- 不改非 Works 页面顶栏，不引入新的设计 token 或字号台阶。

## Decisions

### 1. 复用既有 DOM 钩子，只重排结构与几何

工具带仍使用 `works-toolbar` 类，标题组仍使用 `directory-heading` 类，动作组仍使用 `.actions`。新增的只是分组容器 `.works-band-tools` 与标题旁的 `.work-count`。

替代方案是改用新类名（如 `.works-band`）并整体更新测试；放弃原因是既有 5 个测试文件中十余处断言按类名定位，整批改名会把布局改动的回归面扩大到无关断言。复用钩子后只需更新「导入/新建已移出 `.directory-heading`」和「计数位置」两类断言。

### 2. 工具带内部固定三组，使窄屏折行顺序天然正确

```
宽屏（≥721）
┌────────────────────────────────────────────────────────────────────────┐
│ 工作区  2 个 Work            [搜索………………]  ☰ ▦ ⟳  ⤒  ＋新建 Work    │  40px 带
├────────────────────────────────────────────────────────────────────────┤
│ 名称 │ 状态 │ 快捷操作                                                  │
└────────────────────────────────────────────────────────────────────────┘
  └ heading ┘                   └ tools（搜索+视图+刷新）┘ └ actions ┘

窄屏（≤720）
┌──────────────────────────────┐
│ 工作区  2 个 Work   ⤒ ＋新建 │  ← heading + actions
│ [搜索………………]  ☰ ▦ ⟳        │  ← tools
├──────────────────────────────┤
│ ▣ A                   ▷  ⋯  │  ← 名称/ID 与状态堆叠，右侧动作跨两行
│   work-…                     │
│   已停止                     │
└──────────────────────────────┘
```

DOM 顺序即 heading → tools → actions，窄屏只需 `flex-wrap: wrap` 与 `order` 微调即可得到上图两行，不需要复制控件或在断点切换不同标记。若只用一个 `.actions` 组放搜索与全部动作，窄屏会出现第三行头部，挤压首屏内容。

### 3. 顶栏对齐用新增包裹层，且只在 Works 生效

`topbar(directory)` 在 Works 分支输出 `<header class="topbar topbar-works"><div class="topbar-inner">…</div></header>`，`.topbar-inner` 承担 `max-width: 1120px; margin-inline: auto; padding-inline: 28px` 与横向 flex；`.topbar` 在 Works 下退为背景与 44px 高度。

替代方案是给 `.topbar` 直接加 `max-width`；放弃原因是顶栏需要整幅底色与下边框，且非 Works 页面（Core 设置等）容器宽度不同，直接收窄会把它们一起改掉。包裹层让对齐只作用于 Works，且 `.topbar-works` 的可见文本仍是 `Piwork`，符合既有断言。

### 4. 目录标题保持 15px/600

密度改善来自「合行 + 同轴」，不来自放大字号。规格的字体基线是标题 14–15px/600，17px 需要额外改基线，收益不足。标题与计数同排，计数用 12px muted 作次级信息。

### 5. 新建用带文字主按钮，空集合保留纯图标对

工具带中的新建是目录唯一主操作，带文字后可访问名称与可见文字一致，减少纯图标猜测。空集合区域内仍按现有规格用纯图标新建 + 导入，因为那里已有文字解释用途。

### 6. 计数只出现一次

计数移到标题旁（确认态用 `works.count`，未确认态用 `works.countUnread`，不显示数字）。页脚保留 `works.ownOnly` 与当前 Core 账号名：账号是身份信息而非计数，移走会让页面失去「这是谁的 Works」的可见提示。

### 7. 窄屏列表行用显式网格定位

`@container` 或宽度断点下把 `.work-row` 改为 `grid-template-columns: minmax(0,1fr) 32px 32px`，四类子元素显式指定 `grid-column` / `grid-row`，并给 `.work-name > span:last-child` 补 `min-width: 0`。原型阶段实测：缺这一条时 Work 标识会溢出并压到右侧动作上。

## 受影响模块

| 文件 | 职责 | 本次改动 |
| --- | --- | --- |
| `apps/desktop-webui/src/app.ts` | Desktop 页面标记与委托事件 | `topbar()` 增加 Works 包裹层；`worksToolbar()` 重排为工具带并把导入/新建移入 actions、加计数；`works()` 页脚去掉计数 |
| `apps/desktop-webui/src/i18n/app.js` | 中英文文案 | 复用 `works.count` / `works.countUnread`；新建按钮文字复用 `works.newWork`，无需新键（如需调整措辞再补） |
| `apps/desktop-webui/public/workspace-directory.css` | 目录页与顶栏几何 | `.topbar-inner` 对齐规则、工具带布局、页脚、窄屏行与工具带折行 |
| `apps/desktop-webui/public/style.css` | 共享基础样式 | `.topbar` 在 Works 场景的 padding 归零；`.works-footer` 调整 |
| `apps/desktop-webui/test/works-chrome.test.ts` | 顶栏与目录 chrome 断言 | 增加同轴断言；`.directory-heading` 几何取样点改为工具带内标题 |
| `apps/desktop-webui/test/browser.test.ts` | 目录动作与清空行为 | `.directory-heading .actions` 选择器改为工具带 actions |
| `apps/desktop-webui/test/language-switch.test.ts` | 计数与语言切换 | 计数断言从 `.works-footer` 移到工具带 |
| `apps/desktop-webui/test/feedback.test.ts` | 目录反馈与几何 | `.works-toolbar > .actions` 与 `.directory-heading` 取样随新结构核对 |
| `apps/desktop-webui/test/compact-work-controls.test.ts` | 紧凑控件夹具 | 夹具模板同步工具带结构 |
| `internal/desktopassets/static/` | Go 嵌入的 Desktop 资源 | 由既有同步入口重建，不手工编辑 |

## Risks / Trade-offs

- **测试选择器耦合** → 保留类名，只更新 4 类断言（导入/新建所在容器、计数位置、行几何、夹具模板）；每个任务内自带对应测试。
- **顶栏包裹层改变 DOM 结构** → `.topbar-works` 可见文本仍为 `Piwork`，品牌与图标仍为其后代；`works-chrome.test.ts` 的 44px、单行、logo 加载、Tab 顺序断言全部保留并应继续通过。
- **窄屏头部变两行** → 与现状基本持平（现状也是标题行 + 工具栏行），但搜索获得整行宽度；以 360/390 截图核对首屏不被过度挤压。
- **计数移出页脚** → 未确认态曾用 `works.countUnread` 表达；带内沿用该文案，未确认时不显示数字，避免首读阶段出现误导性的 0。
- **账号名留在页脚** → 与范围卡措辞「页脚只保留范围说明」略有出入，但不丢失身份信息，且计数仍只出现一次。

## Verification

- `npm run build -w @piwork/desktop-webui`（含 lint、类型、Tailwind 与嵌入资源同步）通过。
- Chromium 矩阵：1440 / 1024 / 390 CSS px × 中英 × 浅深主题，覆盖工具带单行与折行、顶栏同轴、空集合、搜索无匹配、读取失败、Core 浮层打开、Tab 焦点顺序与回焦、无横向溢出。
- 既有 Works 相关浏览器用例通过；`internal/desktopassets/` 重建后与源码产物逐字节一致。
