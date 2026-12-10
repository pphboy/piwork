# Tasks

## 1. 顶栏与目录列同轴

- [x] 1.1 在 `apps/desktop-webui/src/app.ts` 的 `topbar()` 中为 Works 分支增加 `.topbar-inner` 包裹层，品牌与 `.topbar-right` 移入其中；核对 Works 分支输出的可见文本仍为 `Piwork`，非 Works 分支标记不变（验证：`npm run typecheck -w @piwork/desktop-webui` 通过，且 `test/works-chrome.test.ts` 的 44px 高度、单行、`.topbar-works` innerText 断言不变）
- [x] 1.2 在 `apps/desktop-webui/public/workspace-directory.css` 与 `public/style.css` 增加 `.topbar-inner` 的 `max-width: 1120px` 居中与 `padding-inline` 规则，并让 Works 顶栏自身 padding 归零（验证：Chromium 在 1440 与 2200 CSS px 下品牌左缘与「工作区」标题左缘水平差 ≤1 CSS px，顶栏高度仍为 44 CSS px）
- [x] 1.3 在 `test/works-chrome.test.ts` 增加同轴断言（品牌与目录标题左缘、顶栏右侧图标从目录右缘向内对齐），并保留原有 360 CSS px 无横向溢出断言（验证：`npm run test:browser -w @piwork/desktop-webui -- --test-name-pattern "Works chrome"` 通过）

## 2. 目录头部合并为一条工具带

- [x] 2.1 重写 `worksToolbar()`：输出 `.works-toolbar` 工具带，内含 `heading`（`h1` + `.work-count`）、`.works-band-tools`（搜索框 + 视图切换挂载点 + 孤儿任务入口 + 刷新）、`.actions`（导入 + 新建）；当集合未确认时计数使用 `works.countUnread` 且不显示数字（验证：`test/compact-work-controls.test.ts` 夹具同步后通过，页面上工具带内标题、计数、搜索与动作同处一条横向带）
- [x] 2.2 新建改为带文字的紧凑主按钮，复用 `works.newWork` 文案，可访问名称与可见文字一致；保留 `data-action="new-work"`、`data-ui-tip` 与唯一主样式条件（验证：`test/browser.test.ts` 与 `test/language-switch.test.ts` 中新建相关断言通过，按钮可见文字与 `aria-label` 相同）
- [x] 2.3 在 `workspace-directory.css` 实现工具带布局：40 CSS px 基线、标题与计数不折行、搜索在剩余空间内伸展（`max-width` 上限）、动作组紧随其后；移除旧的两行间距（验证：1440 CSS px 下工具带高度 ≤44 CSS px，搜索与相邻控件等高对齐，列表首行与工具带间距只有一处）
- [x] 2.4 在 `works()` 中把计数从 `.works-footer` 移到工具带，页脚保留 `works.ownOnly` 与当前 Core 账号名（验证：`test/language-switch.test.ts` 的计数断言改为工具带位置并通过；页脚不再包含计数文案）
- [x] 2.5 更新受影响的既有断言：`test/browser.test.ts` 的 `.directory-heading .actions` 选择器、`test/feedback.test.ts` 的目录几何取样（验证：`npm run test:browser -w @piwork/desktop-webui` 中工作区相关用例全绿）

## 3. 窄屏工具带与列表行

- [x] 3.1 在 `workspace-directory.css` 的窄屏断点实现工具带两行折行：第一行标题 + 计数 + 导入/新建，第二行搜索 + 视图工具；搜索占满宽度且不被截断（验证：390 CSS px 截图与断言中工具带为两行、搜索宽度等于可用宽度、无横向溢出）
- [x] 3.2 窄屏列表行改为名称/标识与状态上下堆叠、右侧快捷动作与行菜单跨两行居中，并为 `.work-name > span:last-child` 补 `min-width: 0`（验证：390 CSS px 下 Work 标识省略号截断且不与右侧图标重叠，行内按钮命中区 ≥32 CSS px）
- [x] 3.3 在 `test/works-chrome.test.ts` 或 `test/browser.test.ts` 增加窄屏断言：工具带两行、行内动作不覆盖文本、行菜单可打开（验证：新增断言在 360 与 390 CSS px 通过）

## 4. 集成核对

- [x] 4.1 重建 Desktop 构建产物与 Go 嵌入资源，核对 `internal/desktopassets/static/` 与源码产物一致（验证：`npm run build -w @piwork/desktop-webui` 通过，同步脚本无差异输出）
- [x] 4.2 运行受影响的浏览器套件与 Go 静态边界检查（验证：`npm run test:browser -w @piwork/desktop-webui` 相关用例通过，`node scripts/check-native-boundary.mjs` 通过）
- [x] 4.3 以生产嵌入资源在隔离预览核对中英文、浅深主题、1440/1024/390 三档与空集合、搜索无匹配、读取失败、Core 浮层打开状态（验证：截图矩阵与交互步骤记录一致，无回归）

## Workflow follow-up

- 同步 `openspec/specs/desktop-ui-language/spec.md` 的两条 Requirement 并归档本变更。
