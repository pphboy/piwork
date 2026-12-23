# Proposal

## Why

同一个 Work 在「最近打开」和表格中的名称粗细不同，侧栏选中项、表头和状态又分别加重。现有共享字重约定没有明确哪些文字可以加粗，单独修工作区会在其他页面和浮层留下同类问题。

## What Changes

- 按用户选定的 A v1，Piwork Desktop 只有页面和弹窗主标题使用 600，其余自有界面文字统一为 400。选中、悬停、按下和展开不再改变字重。
- 覆盖 Core 托管与 CLI Desktop 的启动与连接、工作区、Work 内各视图、服务独立窗口外壳、操作记录、设置和首次配置，包含共享控件、菜单、提示、侧面板及弹窗。
- 只调整字重。保留原有字体、字号、配色、布局、交互以及 Markdown 内容强调、代码、文件原文和 Service 自身样式。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`: 补充 DUL-PRIMITIVES-003 的界面字重角色、状态一致性及内容边界。

## Impact

涉及 `apps/ui-shared/` 共享样式、`apps/desktop-webui/` 生产样式、必要的标题角色标记和测试，以及 `internal/desktopassets/static/` 生成资源。重建 Core 和 CLI 核对相同入口效果，不新增设置、依赖或后端变更。