# Proposal

## Why

Desktop 已有共享 Dialog 原语，但 Core Settings 的大标题栏与其他弹窗外框缺乏一致默认值。用户确认采用紧凑原型，并要求把截图所示的 Work 读取失败从右下角气泡改成居中 Alert，不插入就地反馈、不因后台重复失败打断操作。

## What Changes

- 将已确认的紧凑样式作为生产 Desktop 新增和改动的居中模态 Dialog 的默认外观：共享框体、标题栏、分隔线和适用的关闭控件，普通、提示、危险三类保留各自业务动作与关闭规则。
- 本次落地到托管 Core Settings 及目标 Work 读取失败。先复现截图确认请求及通知归属；仅同一次用户主动读取失败可自动弹一次，后台失败、已在其他模态中等情况从当前 Work 既有菜单查看错误与安全恢复，不堆气泡、不插入重复反馈。
- 保留现有身份、草稿、提交锁、危险确认及焦点管理。不开通 CLI 的托管设置入口，不批量翻修旧 Dialog，不改变 Sheet、Popover、菜单、Inspector 或非模态 Export 的角色。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：加入紧凑居中 Dialog 默认视觉与适用边界。
- `desktop-webui`：定义目标 Work 读取失败的 Alert、去重和对象恢复投影。
- `ui-language`：为上述 Desktop 读取场景记录浮动通知规则的有限例外，保留其他入口的既有规则。

## Impact

涉及 `apps/desktop-webui` 的共享 Dialog 样式及组件、托管 Core Settings 渲染、Work 读取反馈与现有菜单、双语资源和定向浏览器回归；同步 Go 嵌入的 Desktop 资源。无 Core/API、存储、权限或新增组件库变更。
