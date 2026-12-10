# Proposal

## Why

托管与 CLI 共用的 Works 目录在宽窗口下失去重心：顶栏内容贴窗口两边，而目录内容固定在 1120 CSS px 居中列，两者相差数百像素；目录头部又分成「工作区」标题行和搜索／视图工具栏行，两行都是两端对齐，中间必然出现大段空白。目录只有少量 Work 时，页面看起来像几个互不相关的浮块，而不是一个完整的目录页。

## What Changes

- 把 Works 目录头部的「标题行 + 搜索／视图工具栏行」合并为**一条工具带**：左侧「工作区」+ Work 计数，右侧搜索框、List/Grid 切换、刷新、导入、新建 Work；列表紧接其下。
- 顶栏保持 44 CSS px 单行、品牌 + Core 状态图标 + 全局「更多」不变，只把顶栏内容对齐到目录列，使品牌与「工作区」同轴；窄屏退回贴边内边距。非 Works 页面顶栏不变。
- Work 计数只出现一次：从页脚移到工具带标题旁；页脚保留「此处仅显示你自己的 Works」与当前 Core 账号名。
- 新建 Work 从纯图标改为带文字的紧凑主按钮，仍是目录唯一主样式；视图切换、刷新、导入与行菜单仍为纯图标。
- 窄屏（≤720 CSS px）工具带折为「标题 + 计数 + 导入/新建」与「搜索 + 视图工具」两行，列表行改为名称／ID 与状态上下堆叠，右侧快捷动作与行菜单保持可达。
- 空集合、搜索无匹配、读取失败与 Core 诊断浮层的内容和行为不变。

## Capabilities

### New Capabilities

无。本次只调整既有目录页的布局与呈现，不引入新的系统行为边界。

### Modified Capabilities

- `desktop-ui-language`: DUL-WORKS-CHROME-001 补充 Works 顶栏内容与目录列同轴、窄屏贴边的对齐约束；DUL-WORKS-CONTROLS-001 补充单条工具带的组成、计数仅出现一次，以及新建使用带文字的紧凑主按钮（视图切换、刷新、导入、行菜单与空集合引导仍为纯图标）。

## Impact

- 源码：`apps/desktop-webui/src/app.ts`（`topbar()`、`worksToolbar()`、`works()` 的页脚与工具带标记）、`apps/desktop-webui/src/i18n/app.js`（复用 `works.count` / `works.countUnread`，必要时补充文案）、`apps/desktop-webui/public/style.css` 与 `apps/desktop-webui/public/workspace-directory.css`（顶栏对齐、工具带、页脚与窄屏行布局）。
- 生成物：`internal/desktopassets/static/` 的嵌入资源需按既有同步入口重建；无协议、API、Core、CLI 控制通道或依赖变更。
- 测试：`apps/desktop-webui/test/works-chrome.test.ts`、`browser.test.ts`、`language-switch.test.ts`、`feedback.test.ts`、`compact-work-controls.test.ts` 中与目录头部结构与计数位置相关的断言。
