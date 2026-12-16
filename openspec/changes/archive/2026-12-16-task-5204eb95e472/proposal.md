## Why

工作区「最近打开」目前只保存在页面内存，整页刷新后快捷入口消失，但 Work 本身仍在。用户需要在同一标签页刷新后继续从最近进入的 Work 返回工作。

## What Changes

- 托管与 CLI Desktop 在同一标签页整页刷新后恢复最近顺序：依次打开 A、B 并回到「全部 Work」，刷新后仍按 B、A 显示，链接仍打开同一 Work。
- 只记录实际进入过的 Work，按 Work 去重并保留当前显示上限与搜索、筛选规则。恢复依赖当前身份与已确认目录，不保留已确认删除、撤权的入口，不因临时读失败误清记录。
- 仅在标签页会话内存储有序 Work ID（隔离所需的非机密作用域除外）。存储不可用退回页内记录；不承诺关页重开或跨标签页、设备同步。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-webui`：修订 DWUI-WORK-LAUNCH-001，定义近期 Work 在同标签页刷新后的恢复、身份隔离及目录校验。

## Impact

- 共用 Desktop 的近期列表、身份接线、定向测试及 Go 嵌入资源；不改布局、文案、Core/API、权限或 Work 生命周期。
- 用户参考截图 A-ca297825ee16；关联原 Works 目录任务 T-d93f72e40755。无需新原型。
