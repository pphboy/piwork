# Tasks

## 1. 契约与令牌

- [x] 1.1 在 `apps/ui-shared/tokens.css` 增加悬停底色、按下中性底色、过渡时长与缓动四个语义变量，浅色取值对应既有 `#F2F4F3` 与新增中性按下值。验证：`npm run build -w @piwork/desktop-webui` 通过，且 `grep` 确认没有重复或近义变量名。
- [x] 1.2 在 `apps/desktop-webui/src/theme.css` 的深色媒体查询补齐同名变量的深色等价中性值，语义角色与浅色一一对应。验证：浏览器强制深色后逐个变量解析为深色值，浅色值不被覆盖。
- [x] 1.3 在 `apps/ui-shared/feedback-primitives.js` 增加三档尺寸常量与笔画反算函数，并同步 `feedback-primitives.d.ts` 与 `apps/desktop-webui/src/feedback-primitives.d.ts`、`apps/desktop-webui/src/core-settings/feedback-primitives.d.ts`。验证：`node --test apps/ui-shared/feedback-primitives.test.mjs` 覆盖新导出，类型检查通过。

## 2. 悬停与按下

- [x] 2.1 从 `apps/ui-shared/form-controls.css` 的共享悬停规则删除 `border-color: var(--control-border)`，让描边、低强调、主、危险各角色保留自身边框来源。验证：`grep` 确认该声明已移除；描边与低强调图标按钮并排悬停时不再出现原先不存在的边框。
- [x] 2.2 为 `.button/.btn` 增加只作用于背景、边框与文字颜色的 120ms 缓出过渡，不使用全属性过渡，并确认 `prefers-reduced-motion` 下由既有全局规则直接到终态。验证：状态对照中过渡可见；开启减少动态效果后无过渡且终态一致。
- [x] 2.3 把共享按下态从 `--accent-soft` 改为中性加深，选中态仍保留强调底色与强调边框。验证：按下普通与低强调按钮时不再出现选中底色；同一界面选中项与按下项可区分。
- [x] 2.4 核对并调整 `apps/desktop-webui/src/desktop-controls.css`、`public/style.css`、`public/workspace-directory.css`、`public/core-settings.css` 中重复覆写悬停背景的规则，使一处改动能贯通全部入口。验证：临时改共享悬停变量后，Works、Work、Files、Core 设置四处同时变化。

## 3. 图形与图标按钮热区

- [x] 3.1 删除 `sharedIcon()` 中 `refresh` 与 `nav-*` 的尺寸特例及 1.7/1.75 双线宽分支，统一按尺寸反算笔画。验证：`node --test apps/ui-shared/feedback-primitives.test.mjs` 断言请求 13/14/16/20px 时返回对应尺寸，且各尺寸渲染笔画一致。
- [x] 3.2 把 `apps/desktop-webui/src/app.ts` 的本地 `icon()` 改为委托共享函数，逐步并入共享路径表，保留既有图形与水印渲染差异。验证：`npm run typecheck -w @piwork/desktop-webui` 通过；`action-hierarchy` 与 `compact-work-controls` 图标计数断言仍通过。
- [x] 3.3 把 `apps/desktop-webui/src/core-settings/components.ts` 的本地 `icon()` 同样委托共享函数，消除第三套线宽。验证：Core 设置与 Quick setup 界面图形渲染与主界面一致，`npm run build -w @piwork/desktop-webui` 通过。
- [x] 3.4 将 `apps/desktop-webui/src/ui/primitives/dialog.tsx` 的关闭图标改为共享来源的同一几何。验证：`operations-v6` 中锁定关闭键几何的断言按新契约更新并通过。
- [x] 3.5 把 `.icon-button` 热区改为不小于 28×28 的下限，保留输入区 31px 与对话框关闭 32px 的既有尺寸，不下调也不收紧。验证：浏览器断言上述两处热区不小于改动前实测值，其余图标按钮达到 28px 下限。

## 4. 调用点尺寸迁移

- [x] 4.1 将 `app.ts` 中全部图形调用尺寸替换为三档常量（控件 / 行内 / 大图示），不再写字面量像素。验证：`grep` 确认 `icon(...)` 调用不含 12/13/15/17/18/19/22/26/28/32 字面量，类型检查通过。
- [x] 4.2 同样迁移 `core-settings`、`i18n.js`、`workspace-directory` 相关模板中的图形尺寸。验证：同上 `grep` 检查通过，逐界面核对无残留异常尺寸。
- [x] 4.3 统一空状态与对话框首屏的大图示为大图示档，并核对 Work 列表/网格空态、Files 空态、命令菜单行内图形。验证：空态与菜单截图逐张核对，图形不出现「统一后变得过小」的观感。

## 5. 提示行为对齐

- [x] 5.1 把仅覆盖 Works 页的 `[data-ui-tip]` 提示样式与定位逻辑提升到共享层，Works 行为保持不变。验证：Works 顶栏与列表提示位置仍正确，其他界面提示出现在触发控件附近且不遮挡自身。
- [x] 5.2 让所有纯图标按钮统一为「`aria-label` + `data-ui-tip`」，移除混用的 `title=`，逐界面核对既有 `::after` 装饰不与提示冲突。验证：逐个入口用指针与键盘触发，提示可见且可访问名称与动作一致；冲突处保留 `aria-label` 回退并在验收记录标注。
- [x] 5.3 核对同一工具栏内图标与文字的基线、水平起点与等高对齐。验证：Works 工具栏、Work 头、Service 工具栏、输入区工具条四处截图并排比对。

## 6. 跨界面集成验收

- [x] 6.1 在浅色与深色两主题下逐界面截图核对：Works 列表与网格、Work 工作台、Agent 面板、Service 工具栏、Files、Core 设置与 Quick setup、对话框头尾、命令菜单。验证：截图逐张核对无边框突现、无尺寸跳变、无笔画轻重不一。
- [x] 6.2 在 1440px 与 360px 宽度下检查无整页横向溢出，工具栏与对话框动作可达。验证：浏览器实测 `scrollWidth - clientWidth` 为 0，关键动作可点击。
- [x] 6.3 生成状态对照证据，证明悬停弱于选中、按下不复用选中、键盘焦点 2px 可见、禁用可读，并覆盖减少动态效果。验证：对照图与实测值归档到本变更附件。
- [x] 6.4 更新受新契约影响的既有测试断言并运行完整验证：`make test`、`npm run test:browser -w @piwork/desktop-webui`、`node scripts/check-generated.mjs`。验证：全部通过，资源同步后宿主程序嵌入版本实际渲染与源码一致。
