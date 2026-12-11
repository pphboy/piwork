# 验收记录：A 洗底悬停与图标几何统一

- 任务：`T-684215e365b5`
- 基线：`93a684bb21be65306add1938fa792d8894266d3f`
- 变更：`openspec/changes/task-15a32f5ff7de`
- 证据源：`internal/desktopassets/static` 的实际嵌入 Desktop 资源（不是源码目录）；由 `dist/visual-acceptance/server.mjs` 提供合成 `_desktop`/`_web` 数据。所有截图均由 Chromium 实际渲染。
- 浏览器：`/usr/bin/chromium-browser`
- 截图目录：`attachments/visual/`，共 44 张界面截图（浅色/深色 × 1440×900/360×800 × 11 个界面），另有状态对照图与 `measurements.json`。

## 覆盖界面

Works 列表与网格、Work 工作台（Service 工具栏）、Agent 面板、Files、Work Settings、Core 设置、Quick setup、对话框头尾、命令菜单、状态对照页。文件名格式：`<light|dark>-<1440|360>-<view>.png`。

## 实测结果

- **横向溢出**：44 张界面截图中 `document.documentElement.scrollWidth - clientWidth` 全部为 `0`。
- **图标尺寸**：Work 工作台实测只出现 `14×14`、`16×16`；空状态/大图示使用 20 档（由 `sharedIcon` 单测与截图核对）。属性尺寸与渲染尺寸一致，未再出现被 flex 挤压的 13.67px 图形（已修复 `.agent-title svg { flex: none; }`）。
- **图标几何**：采样 SVG 的 `viewBox=0 0 24 24`、`fill=none`、round linecap/linejoin、`aria-hidden=true` 全部符合；异常数为 0。
- **笔画**：14/16 档 computed stroke-width 分别为 `2.48571px`/`2.175px`，换算渲染笔画均为 1.45px；20 档为 `1.74px`（同样 1.45px）。
- **热区**：工作台所有 `button.icon-button` 实测均 ≥28×28，`smallHitAreas=0`；输入区三个控件 `#response-settings-trigger`、`chat-input-options`、`send-message` 均为 `31px` 高、中心同为 `826.625px`；Work tabs 图标/文字中心差为 0（1440）或 0.008px（360）。
- **提示**：工作台纯图标按钮 `pureIconMissingTip=0`，同时带 `title` 的纯图标按钮为 0；共享 `[data-ui-tip]` 可定位。合并当前主分支 `e506732` 后，共享提示器采用触发器锚定：6px 间距、8px 视口内边距、Works 组偏好（工具带下方、行/顶栏左侧、空状态上方），空间不足才翻转并夹取；原 Works 专用偏移已消失。消息提交失败按钮因已有 `data-status-label` 提示而保留 `title` 作为回退。
- **状态色**：浅色 quiet rest/hover/active 边框均为透明，hover `#f2f4f3`、active `#e9ecea`；描边按钮边框三态不变；primary `#3b6252` 边框不变；danger-solid 边框不变；选中 `#e3f0ea` + 强调边框。深色 hover `#303b4a`、active `#3b4757`、选中 `#2d4541` + `#a8d5bd`。
- **过渡**：`transition-property` 恰为 `background-color, border-color, color`，`0.12s`，`cubic-bezier(0.22, 1, 0.36, 1)`；reduced-motion 下 `none` / `0s`。
- **键盘焦点/禁用/选中**：2px 可见轮廓、禁用可读、选中可辨，见 `state-board` 截图。

## 测试与生成物

- `make test`：通过（需 pinned Go 1.25.5 与 `TMPDIR=/tmp`；否则 `internal/dockerengine` 的 Unix socket 临时路径会超长，属环境限制）。
- `npm run test:browser -w @piwork/desktop-webui`：`1825 pass / 0 fail / 2 skipped`（skip 为真实引擎/文件管理器环境要求）。
- `works-chrome.test.ts`（合并 `e506732` 的锚定回归）：`22 pass / 0 fail`，覆盖 1440/360、en/zh-CN、light/dark 的悬停与键盘焦点、展开菜单抑制、滚动/缩放重锚定。
- `node scripts/check-generated.mjs ui http`：通过；嵌入资源与非源生成物一致。
- `node scripts/check-source-style.mjs`、`check-webui-boundaries.mjs`、`openspec validate --strict`：通过。

## 已知例外

1. `CORE_STATUS_MARK_SIZE=10`：Works Core 触发器的状态角标需要覆盖 16px server 图形，保留 10px 角标并在源码注释；不属于 14/16/20 图形档。
2. 提示锚定采用当前主分支 `e506732` 的行为（6px 间距、8px 视口内边距、按组偏好、空间不足翻转），已并入共享实现；原 Works 专用 `--works-tip-*` 规则与偏移例外已移除。
3. 消息提交失败按钮保留 `title`，因为它已有独立的 `data-status-label` 伪元素提示，避免双提示；其余纯图标按钮已统一为 `aria-label + data-ui-tip`。
