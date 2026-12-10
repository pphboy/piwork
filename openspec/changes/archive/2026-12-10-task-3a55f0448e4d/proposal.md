## Why

现有 Service 选择器进入详情后替换列表，检查多个对象需要反复返回。用户报告点击详情时屏幕闪烁；现有 Desktop 的慢日志测试确认详情浮层尺寸变化，但未复现整屏闪烁或 iframe 重载，二者需分别验证。

## What Changes

- 采用已评审的 B · 并排检查 v2：从原工具栏打开紧凑列表；「详情」只检查对应对象，宽屏保留左列表并在右侧显示详情，窄屏在同一浮层内切换并可返回原列表位置。明确区别当前应用与检查目标。
- 复用 Desktop 主题和图标约定，以紧凑行、细分隔、中性色及少量 Linear 风格线性图标组织列表和详情，不改全局样式。
- 将日志等待、保留旧快照、失败及重试约束在日志区。只读检查不使面板随日志反馈跳动，不改变原 Work、Service/端口、Session、对话草稿或阅读位置，不让现有应用闪白或重载。
- 保留端口和访问规则、无 Web 入口服务的管理、诊断和临时清理、控制确认及原 Operation 恢复；不改 Core/API、Service 生命周期或增加依赖。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：约束同一锚定浮层中的宽窄布局、检查对象标记及键盘返回。
- `desktop-webui`：约束只读检查与应用上下文隔离、日志局部反馈与几何稳定。

## Impact

影响托管与 CLI 共用的 `apps/desktop-webui` Service 选择器、详情、双语控件、浏览器回归，以及 `internal/desktopassets/static` 生成资源。使用实际 Desktop 程序与可控测试响应验证，不以原型当作生产证据。无 API、存储、协议或部署材料变更。
