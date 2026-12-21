# Proposal

## Why

回复下的「⋯」和工作区的菜单按钮长得一样，却直接打开 Run 弹窗。现有通用悬停规则仍被图形尺寸、局部前景色、不同热区和状态覆盖打断，连续操作时同类按钮的反馈不一致。

## What Changes

- 采用已选 A「信息图标直达 Run 详情」v1：回复下用 ⓘ，单击在 Chat 所在位置查看该轮，与 Work 信息、Agent 请求共用右栏；关闭或 Esc 回原处，不取消执行。保留真实数据、历史、错误恢复及显式取消边界。
- 分开普通独立图标的 16px 图形、32px 方形反馈底与实际命中区；不缩小原热区。通过共用角色统一同组按钮的对齐、提示、焦点、悬停、按下、展开、禁用与等待反馈。保留主次、危险、链接和真实开关语义。
- 按两张标注图逐项验收，并在各渲染入口核对最终效果与必要例外，避免只修一页。原型只约束已确认的交互和按钮示例，不复制模拟数据、试用条或简化导航。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：更新 DUL-PRIMITIVES-001 的普通独立图标视觉基准及跨入口同组对照，沿用既有状态与提示契约。
- `desktop-webui`：明确 Chat 的 Run 详情进入共享右栏、退出恢复及观察目标隔离。

## Impact

涉及 `apps/ui-shared/`、`apps/desktop-webui/` 的公共控件、页面样式与动作、Chat 和检查器、双语资源、相关测试及 `internal/desktopassets/static/` 生成资源。覆盖托管和 CLI Desktop、独立 Service 外壳、内嵌 Core 设置和首设。不改用户 Service 文档、页面整体布局、菜单业务、后端接口、权限、Run 运行机制或依赖。
