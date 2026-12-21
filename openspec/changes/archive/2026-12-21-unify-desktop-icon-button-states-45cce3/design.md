# Design

## Context

基线 `4add367`，附件 `A-c4cb7d5e7d0d` 为问题，`A-d8a2d7e99769` 为对照。Chromium 使用合成数据预览复现：`apps/desktop-webui/src/app.ts:2039,2437–2449` 在 Files 也输出 Service 专注按钮；没有可专注入口时为 `disabled` 且 `aria-pressed=false`。`apps/ui-shared/form-controls.css:149` 的非分层通用禁用样式覆盖组件层的透明底和透明边。浅色计算底/边 `#EDEDEE`/`#DCE1DE` 与图一像素相同，不是选中或焦点残留。图二复制按钮静息透明，浅色悬停 `#F2F4F3`、按下 `#E9ECEA`，行底 `#F7F8F8`。这些值仅作复现证据，实际取主题令牌。

侧栏命令与折叠键实测无颜色过渡、按下仍是悬停底。`public/works-directory.css:45–46` 单独保护行菜单展开；Work 顶栏、Agent 和文件工具栏更多实测展开后移开即透明。其他项是待核对入口，不预判为缺陷。

## Goals / Non-Goals

锁定原有高密度工作区的操作位置、图标、热区、焦点顺序、业务条件和反馈。只统一同角色状态；不把所有入口改成同一尺寸，不改主动作（含发送、停止并发送）、文字、导航、表单或 Service 文档，不新建控件库、配置项或状态管理器。

### 核对清单

以下相对路径以 `apps/desktop-webui/` 为根。基线 TS/TSX 有 47 处 `icon-button` 标记（`src/app.ts` 36、`src/core-settings/{app,components}.ts` 9、`src/ui/{account-menu,command-menu}.tsx` 2），另有 5 处 `desktop-dialog-close`。这是定位线索，不是运行时按钮数或测试阈值。共享函数、多态菜单、无这些类的入口和窄屏形态按实际角色核对。

| 组 | 入口与变体 | 主要来源（除 src/app.ts 外） |
| --- | --- | --- |
| 外壳 / Works | 命令、侧栏开合、账号更多、Core 连接/检查/关闭、清空搜索、刷新、导入、行内复制 ID、打开链接、启动/重试/检查、更多 | src/app-shell.ts、src/ui/account-menu.tsx、src/ui/command-menu.tsx、public/app-shell.css、public/works-directory.css |
| Work / Service | 返回、Work 更多、Chat 显隐、专注/退出/恢复、浏览器全屏与退出、外开、复制链接、窄屏选择器、详情返回与域名复制、Work 信息关闭与复制 ID/网络；含独立窗口 | src/work-inspector.ts、public/style.css、public/work-inspector.css |
| Files | 刷新/失败重试、更多/上传进度、行菜单、批量复制/移动/删除/清空选择、窄屏返回文件列表 | src/ui/command-menu.tsx、public/workspace-files.css、public/style.css |
| Chat / Session / Agent | Sessions、行菜单、专注对话/恢复、Agent 更多、读失败重试、运行详情、提交异常与历史状态、编辑器开合、附件、输入选项、独立停止、请求返回/关闭/刷新 | src/request-inspector.ts、src/ui/command-menu.tsx、public/workspace-service-chat.css、public/style.css |
| 设置 / 弹窗 | 配置刷新、Skill 更多、Core 设置账号/状态与库刷新/复制/库条目更多/默认 Skill 与 Package 上下移和移除、首设测试窗、原生和 React 对话框、检查器的现有关闭键 | src/core-settings/、src/ui/primitives/dialog.tsx、src/theme.css、public/{style,work-settings-v6,core-settings}.css |

## Decisions

1. **共享状态，不强换组件。** 以 `apps/ui-shared/form-controls.css` 和 `tokens.css` 为控件与颜色来源。使轻量图标的禁用规则能覆盖通用按钮禁用填充，但不修改普通按钮规则的效果。让等价入口复用同一反馈，可用明确角色标记或既有选择器接入，不用全局 `button`、有 SVG 或无文字等推断。保持原生链接、summary、React 和弹窗语义，不为一处专注按钮硬编码例外。
2. **按真实状态呈现。** 普通静息透明，热区移入即开始 `--control-hover`，按下 `--control-active`，松开或移出回到相应态；约 120 ms 缓出仅过渡颜色，减少动态效果时无过渡。保持边框占位与热区。`disabled` 和 `aria-disabled=true` 弱化图形但不加底/框，排除可操作反馈。保留 `src/action-state.ts` 和 Core 设置对应模块的锁、读忙、进度与错误处理，不把 `aria-busy` 等同禁用，不靠取消指针事件或强制失焦修复视觉。
3. **菜单只读取现有开合事实。** 以 Works 行菜单的主题展开色为准。区分 Radix 菜单的 `data-state`/`aria-expanded`、原生菜单的真实展开标记及 Skill 的 `details[open]`；仅作用于匹配的菜单触发器。关闭后按指针和 `:focus-visible` 呈现。不能匹配所有 `aria-expanded=true`，因为侧栏、Chat 与编辑器显隐也使用它。真正的 `aria-pressed=true`、导航选中不是菜单。保留 2px 键盘焦点、Esc 回焦和既有双语名称、鼠标 500 ms/键盘即时提示。
4. **去掉冲突，只保留必要布局和语义差异。** 核对 `src/theme.css` 组合后及 Core 设置延迟加载后的最终样式，重点检查 `public/style.css` 与 `work-settings-v6.css` 中 Skill summary 常驻框、独立停止与消息状态局部底色、侧栏及关闭键。保留危险动作、错误色和忙碌图形，以及窄屏关闭键扩大热区。按组在本变更的验收记录标出已一致、已修复或保留专属语义，区分静态核对与实测。

## Risks / Trade-offs

- CSS 分层、页面覆盖或父行着色使同一规则表现不同 → 用渲染后计算样式、可见截图和几何测量对比，覆盖浅深色、宽窄屏和减少动态效果；不以标记出现次数代替验证。
- 统一外观掩盖不可用或误改可执行性 → 对照无可用 Service 和可用入口、原生禁用和可聚焦禁用、等待时仍可访问的进度；检查菜单移出、Esc 和默认展开面板。只用隔离安装与合成数据，不操作用户资源。

## Migration Plan

无需数据迁移。沿用 `make webui-assets` 生成 `internal/desktopassets/static`，同步核对并重建两个宿主。回退时一并撤回本次源码和对应生成资源并重建，不单独覆盖嵌入文件。无需对外发布。
