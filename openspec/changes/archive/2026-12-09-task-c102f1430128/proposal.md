# Proposal

## Why

Work 信息把常用的诊断入口藏在折叠区，查看操作记录或原导出需要额外点击。用户选定了 A 版底部动作条，并要求后续面板也采用偏 Linear 的紧凑样式，便于扫读状态和找到下一步动作。

## What Changes

- Work 信息保留锚定非模态 Popover，以名称和已确认状态为主，属性紧凑排列，三个现有入口在底部动作条直接可见，不再折叠。条件性的「检查原 Work」、完整标识查看与复制保留。
- 操作记录、原 Operation 详情与独立导出恢复使用紧凑标题、细分隔、平铺信息和清楚的动作层级，保留各自的非模态角色与原上下文。参考已选原型 `work-info-inline-actions-v2`，不移植原型数据或模拟逻辑。
- 不重排 Work 命令菜单，不改当前导出进度、导入、Agent 请求或其他检查器。不改业务查询、筛选、写入准入、原对象归属或恢复动作。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-webui`：明确 Work 信息直接可见的操作入口，以及操作记录、原详情和导出恢复的紧凑非模态呈现。
- `desktop-ui-language`：将低频记录和原导出找回固定在 Work 信息的动作区，而非命令菜单或折叠层级。

## Impact

托管与 CLI 共用 Desktop 的局部模板、样式、双语资源、测试与 Go 嵌入 UI 资源；无 API、依赖、存储、安装配置或权限变更。
