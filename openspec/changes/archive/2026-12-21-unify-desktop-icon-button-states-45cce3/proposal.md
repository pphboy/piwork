# Proposal

## Why

Files 顶栏的 Service「专注」不可用时出现常驻灰框，让人误以为已经选中。侧栏缺少按下反馈，Work、Agent 和文件工具栏的菜单展开后也不像 Works 行菜单那样能辨认入口。

## What Changes

- 以附件二的 Works 行内「复制完整 Work ID」为普通轻量图标动作基准，统一静息、悬停、按下、松开与移出反馈。保留行与按钮的层次和原有热区。
- 消除附件一及同类禁用图标的灰底、可见边框和可操作反馈。保留图标位置、不可用状态和原因，等待仍显示进度。
- 同类菜单仅在真正展开期间保持触发器高亮，和真实切换、键盘焦点、默认可见的面板区分。复用现有提示和主题规则。
- 按五组入口核对原生、React、链接、披露控件与窄屏等价入口，仅修正偏差，不改变主动作、危险语义、导航、文字按钮、表单、业务行为和布局。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`: 在 DUL-PRIMITIVES-003 补足低强调图标动作跨页面的静息、禁用、等待及菜单展开规则，沿用 DUL-PRIMITIVES-002、DUL-WORKS-CONTROLS-001 与 DUL-TOOLTIP-001。

## Impact

影响 `apps/ui-shared/` 的控件样式、`apps/desktop-webui/` 的共享组件与页面覆盖、相关测试和 `internal/desktopassets/static` 生成资源。重建 Core 与 CLI，验证两个宿主适用入口、独立 Service 外壳以及托管设置与首设。无新依赖，不改后端、权限、Service 内页或发布材料。
