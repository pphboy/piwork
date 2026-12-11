# Design

## Context

见 `proposal.md - Why`。理解本设计需要三条现状事实：

1. **样式层叠顺序决定谁赢。** `apps/desktop-webui/src/theme.css` 依次导入 `tokens.css`、`controls.css`、`form-controls.css`（`layer(components)`），随后是 `public/style.css` 与无层的 `desktop-controls.css`。无层样式恒胜于 `layer()` 内样式，因此 `desktop-controls.css` 的悬停只覆盖了 `background`，共享层的 `border-color: var(--control-border)` 仍然生效——低强调图标按钮静止时边框透明，悬停时被这条声明补上深边。这是「硬」的结构性原因，而非颜色取值问题。
2. **过渡几乎不存在。** 全仓仅 `core-settings.css` 的 `.task-action` 有 `background 0.12s`；`tokens.css` 已有 `prefers-reduced-motion` 全局关闭过渡的规则，可直接复用。
3. **SVG 由 4 处分别产出。** `apps/ui-shared/feedback-primitives.js`（`sharedIcon`，15 个图形，线宽 1.7/1.75，`refresh` 与 `nav-*` 硬定 18px）、`app.ts` 的 `icon()`（约 40 个图形，线宽 1.65，默认 18px）、`core-settings/components.ts` 的 `icon()`（独立表，线宽 1.65）、`ui/primitives/dialog.tsx` 内联 X（17px，线宽 1.65）。样式契约与实际渲染因此三套并存。

约束：`DUL-007` 规定弹层即时开关、不使用入场/退场动画，`desktop-controls.css` 甚至对 `dialog` 显式设 `transition: none`。本次过渡只加在控件状态上，不得扩散到弹层、说明性浮层与列表插入。

## Goals / Non-Goals

**Goals:**

- 一处改动即可让所有生产入口的按钮悬停同时变为同一手感，且不依赖各界面重复覆写。
- 图形尺寸、笔画、端点风格由单一来源决定；新增图形不可能再带出第 14 种尺寸或第 4 种线宽。
- 图标按钮的热区与提示行为可被逐界面核对，而不是靠散落的 `style` 覆写。

**Non-Goals:**

- 不重画任何图形造型，不引入图标库或图标字体。
- 不重排工具栏、列表与对话框的布局与间距。
- 不把 40px 共享默认热区一并在本次收敛（范围卡已确认暂不处置）。
- 不改变 Service 应用文档内部样式，不改变 `apps/console-webui` 旧夹具。

## Decisions

### 1. 洗底用「删除声明」而不是「覆盖声明」

在 `form-controls.css` 的共享悬停规则中删除 `border-color: var(--control-border)`，让各角色的边框声明成为唯一来源：描边按钮保持 `--border`，低强调按钮保持透明，主按钮与危险按钮各自保持品牌或危险边框。

替代方案是继续加覆写（例如在 `desktop-controls.css` 里补 `border-color: inherit`）。否决理由：同样的特异性竞赛已经造成本次问题，再加一层只是把失败点后移；后续任何新入口仍会踩到。

### 2. 过渡声明在共享层，用显式属性名

`.button/.btn` 的 `transition` 写为 `background-color / border-color / color` 三项加 120ms 与 `cubic-bezier(.22, 1, .36, 1)`。禁止 `transition: all`（会连带过渡 `width/padding/box-shadow`，让布局类改动出现拖尾）。`prefers-reduced-motion` 由 `tokens.css` 既有全局规则关闭，不新增媒体查询。

说明性约束：过渡只属于控件状态，弹层与浮层保持即时到终态（`DUL-007`）。

### 3. 按下态用中性加深，与选中底色分开

`--accent-soft` 现同时承担「选中」与「按下」。新增中性按下值（浅色约 `#E9ECEA`，深色约等价中性加深），选中仍保留 `--accent-soft` 与强调边框。这样按下不再闪出「已选中」语义，也满足规格既有的「悬停弱于选中」。

### 4. 图形几何收敛为单一渲染函数

在 `apps/ui-shared/feedback-primitives.js` 中保留唯一样式化函数，并新增：

- 尺寸常量 `ICON_SIZE = { inline: 14, control: 16, display: 20 }`；
- 笔画反算：`strokeWidth = (1.45 * 24) / size`，使任意尺寸的渲染笔画恒定；
- 统一 `viewBox 24 / fill none / stroke currentColor / linecap round / linejoin round / aria-hidden`；
- 删除 `refresh` 与 `nav-*` 的特例分支——它们正是「调用方要 13px、实际渲染 18px」的来源。

`app.ts` 与 `core-settings/components.ts` 的本地 `icon()` 改为委托该函数，路径表逐步并入共享表；`dialog.tsx` 的关闭图标改用同一来源。选择「扩展既有共享模块」而不是新建包，理由是该模块已被 Desktop、Core 设置与 CLI 打包清单引用，新增入口会带来第二套分发路径。

替代方案：引入现成图标库以获得统一几何。否决理由：会替换全部图形造型，超出已确认范围（不重画图形），且引入新依赖与新包体积。

### 5. 热区用下限而非固定值

`.icon-button` 约束为 `min-width/min-height: 28px`，而不是固定 28px。既有 31px（输入区）与 32px（对话框关闭）保留自身尺寸，40px 共享默认值本次不动。这样「统一」表达为可达性下限，不会因统一而缩小已有热区（`DUL-PRIMITIVES-001` 明确要求视觉尺寸不缩小现有热区）。

### 6. 提示机制提升为共享，`title` 退出

把现仅覆盖 Works 页的 `[data-ui-tip]` 样式与定位逻辑提升到共享层，纯图标按钮统一为「`aria-label` + `data-ui-tip`」，并移除各处的 `title=` 用法。

替代方案：全部改用原生 `title`。否决理由：原生提示延迟长、样式不可控，与应用既有提示语言不一致，且无法对齐位置算法。

风险约束：伪元素提示可能与既有 `::after` 装饰冲突，需逐界面核对；冲突处保留 `aria-label` 并回退为 `title`，在验收记录中标注。

### 7. 深色主题给等价中性值

`theme.css` 的深色媒体查询补悬停与按下中性值，语义角色与浅色一一对应。不新增主题开关或持久偏好。

## Risks / Trade-offs

- **描边按钮悬停反馈变弱** → 悬停底色在描边按钮上使用既有 `--control-hover`，本身已足够可辨；验收时用描边、低强调、主、危险四类按钮并排核对。
- **18px 降到 16px、32px 降到 20px 的图形会明显变小** → 这是本次目标（统一阶梯），但空状态等大图示必须保留 20px 档，验收需逐界面看空状态与对话框首屏，避免「变统一也变小」的观感。
- **共享删边框声明可能影响未预期的角色** → 删除前枚举全部依赖该声明的选择器（描边、低强调、菜单行、页签、danger-text），保留各自边框来源后再验收。
- **全局提示机制可能与既有伪元素冲突** → 逐界面核对 `::after` 用途；冲突处回退为 `title` 并标注，不静默让提示消失。
- **测试锁定了旧几何** → `operations-v6`（17px 关闭键）、`onboarding`（按钮几何）、`action-hierarchy`（图标计数）需同步更新；只更新与新契约冲突的断言，不放宽既有行为断言。
- **过渡在低配设备上可能掉帧** → 只过渡颜色属性，避免 `transform`/`filter`；必要时用 `will-change` 之外的手段（不加提示属性）。

## Migration Plan

纯前端样式与渲染函数调整，无数据、协议或存储迁移。回滚为还原 `apps/ui-shared/*.css`、`apps/desktop-webui/src/*.css`、图形来源文件与相关测试。Desktop 资源需重新构建并同步嵌入宿主程序后核对实际渲染，浏览器内旧缓存不保留图标契约状态。

## Open Questions

- 40px 共享默认热区与 28px 下限并存是否影响后续一致性：可在本次验收记录中留观，不作为本次实施条件。
