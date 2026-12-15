# Spec Delta

## MODIFIED Requirements

### Requirement: 能力采用保持现有运行与访问兼容

**Identifier:** ASVC-008

此能力 SHALL 沿既有 Agent 镜像选择与 Apply 边界采用，不自动升级固定 Work。当前 Desktop 仅按已确认的工具与视图指令契约执行。缺少工具不影响符合准入的基础对话；无法确认的结果只作普通 Activity 展示，不执行视图操作。浏览器 SHALL 沿既有 Service 入口及嵌入授权访问目标，不绕过停止、移除、身份撤销或嵌入拒绝，不自动打开外部窗口。视图请求不改变 Run 幂等身份、历史格式和 Service MCP 生命周期权限。

#### Scenario: 新旧组件分别升级
- **WHEN** 运行组件与 Desktop 版本不一致，当前 Work 缺少工具，或 Desktop 收到不支持的视图指令版本
- **THEN** 符合准入的基础 Chat 和 Service 管理保持，缺失工具或未执行视图操作不被描述为成功，也不触发隐式升级

#### Scenario: 应用不能嵌入或已失去资格
- **WHEN** 目标 Service 拒绝嵌入、已停止、已移除或身份已经失效
- **THEN** 保持既有状态、拒绝和手动回退入口，不强制显示、刷新或自动打开新窗口
