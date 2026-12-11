# Proposal

## Why

Desktop 每个界面的按钮与图标按钮在指针进入时会「长出一圈深边」：低强调图标按钮静止时边框透明，悬停被共享规则改成控件边框色，且全站只有一条 0.12s 过渡，其余都是瞬时跳变；按下态又复用选中底色，点击瞬间闪出「已选中」的语义。同时图标几何失控：156 处调用写了 13 种尺寸（12–32px），线宽固定 1.65 使 12px 上只有 0.82px、32px 上达 2.20px，`sharedIcon()` 还忽略调用方尺寸把 `refresh` 与 `nav-*` 硬定为 18px，同一工具栏里图形大小与笔画粗细都不一致。这既让用户在每次指针移动时感到生硬，也让现有规格 `DUL-PRIMITIVES-001` 要求的「图标按钮 28×28、常规图标 14px」名存实亡。

## What Changes

- **悬停改为洗底**：悬停只改变底色，不再改变边框；移除共享悬停规则里把边框改成控件边框色的声明，让低强调图标按钮的静息无边框保持到悬停与按下。
- **过渡与按下**：为按钮族加入 120ms 缓出过渡，只作用于背景、边框与文字颜色；按下态改用中性加深，不再复用选中底色；减少动态效果时无过渡。
- **图标几何收敛为一套契约**：统一 viewBox、圆头端点、`currentColor` 描边；图文三档尺寸（16 控件 / 14 行内 / 20 大图示）取代 13 种散值；笔画按尺寸反算使渲染粗细恒定，取代固定 1.65 与 1.65/1.7/1.75 三套并存。
- **图形来源去重**：4 处各自产出 SVG 的工厂（共享反馈模块、Desktop 应用、Core 设置组件、对话框关闭图标）收敛到同一图形来源与同一几何契约；不重画图形造型、不新增图标。
- **图标按钮行为对齐**：热区统一为不小于 28×28 且不缩小现有 31/32px 热区；纯图标按钮一律「可访问名称 + 提示」，不再混用 `title`、`aria-label` 与仅局部生效的提示机制。
- **规格同步**：`DUL-PRIMITIVES-001` 的「常规图标 14px」更新为三档阶梯并补充热区与提示约束；新增 `DUL-PRIMITIVES-002` 承载悬停与按下反馈的契约。

非目标：不重画图标造型、不新增图标、不改布局与间距体系、不改字号与圆角、不改 Service 应用内部样式、不改 `apps/console-webui` 旧夹具、不改列表行自身悬停底色。

## Capabilities

### New Capabilities

无。本次只收紧既有 Desktop 控件与图标行为，不引入新的能力边界。

### Modified Capabilities

- `desktop-ui-language`: `DUL-PRIMITIVES-001` 的图标尺寸、笔画与图标按钮热区、提示约束被更新为可验证的三档阶梯与统一几何；新增 `DUL-PRIMITIVES-002` 约束按钮与图标按钮的悬停、按下反馈不再改变边框、尺寸与位置。

## Impact

- 共享样式：`apps/ui-shared/form-controls.css`（悬停、按下、过渡）、`apps/ui-shared/tokens.css`（过渡与偏好）、`apps/ui-shared/controls.css`（菜单行、低强调项）。
- Desktop 样式：`apps/desktop-webui/src/desktop-controls.css`、`src/theme.css`（浅色与深色等价悬停值）、`public/style.css`、`public/workspace-directory.css` 以及其他局部覆写按钮悬停的样式。
- 图形来源：`apps/ui-shared/feedback-primitives.js` 与对应 `.d.ts`、`apps/desktop-webui/src/app.ts`、`apps/desktop-webui/src/core-settings/components.ts`、`apps/desktop-webui/src/ui/primitives/dialog.tsx`。
- 测试：`apps/desktop-webui/test/` 中锁定按钮几何与图标计数的用例、`apps/ui-shared/feedback-primitives.test.mjs`。
- 生成产物：Desktop 资源经同步脚本嵌入宿主程序，需重新构建后核对。
- 不涉及 Core/Docker/CLI 平台边界、HTTP DTO、proto 或存储。
