# Proposal

## Why

Works 目录页的悬停提示会出现在离触发控件很远的位置。1440px 中文实测：视图切换控件在 x=1015，提示出现在 x=619（相距 332px）；刷新控件相距 399px；行菜单提示与自己图标错开 53px。提示无法说明它对应哪个按钮，纯图标入口的可发现性因此失效。

根因是 `apps/desktop-webui/src/app.ts` 的 `placeWorkspaceTip` 用容器边缘（`.works-band-tools`、`.works-toolbar .actions`、行内动作组）作为候选位，并按"与全页所有可操作控件重叠代价最小"打分挑选，于是提示被整体推开。这条路径同时与 DUL-WORKS-CONTROLS-001 里"不盖住相邻可操作控件"的绝对约束互相拉扯：越要避开控件，越会离开触发控件。

## What Changes

- 悬停提示改为锚定触发控件本身、间隙 6px：工具带入口在控件下方，行内动作与顶栏入口贴控件左侧，空集合图标在控件上方；仅当视口边缘容纳不下时才翻转到另一侧，水平位置只在视口 8px 边距内夹紧。
- 删除"扫描全页可操作控件、按最小遮挡代价选位"的候选位逻辑；不再为避让无关控件平移提示。
- 保留既有触发与生命周期：hover 与键盘 focus-visible 显示、菜单展开时不显示、滚动与缩放重新定位、`pointer-events: none`、`data-ui-tip` 与可访问名称同源。
- 调整 DUL-WORKS-CONTROLS-001「Hover 不掩盖焦点、选中或等待」场景的提示条款：从"不盖住相邻可操作控件"改为"紧邻其触发控件并指向该动作，视口边缘不足时才翻转，提示不接收指针、不改变热区、不替代可访问名称或点击入口"。
- 更新定向浏览器回归：把"不与任何控件相邻重叠"的断言换成"紧邻触发控件、不与自身触发控件重叠、完整在视口内"，并补齐工具带与行内两组图标在 1440/360 的覆盖。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`: DUL-WORKS-CONTROLS-001 的悬停提示定位与遮挡约束改为"锚定触发控件、必要时翻转"，替换原有的"不盖住相邻可操作控件"。

## Impact

- `apps/desktop-webui/src/app.ts`：重写 `placeWorkspaceTip`（约 60 行），`workspaceTipTarget`、`repositionWorkspaceTip` 的事件接线保持不变。
- `apps/desktop-webui/public/workspace-directory.css`：更新气泡定位说明注释，气泡盒、层级与可见性规则不变。
- `apps/desktop-webui/test/works-chrome.test.ts`：更新提示几何断言并补覆盖面。
- 需重建 Desktop 产物与 Go 嵌入资源（`internal/desktopassets/static`），无新增依赖、无 Core/API 协议变化。
- 不影响 Core 诊断浮层内 `.works-connection-check` 自带气泡与 Chat 消息状态提示。
