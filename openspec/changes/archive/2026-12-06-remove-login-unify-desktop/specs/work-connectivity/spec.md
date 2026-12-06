# Spec Delta

## MODIFIED Requirements

### Requirement: Discover and connect by stable Work identity

Client SHALL 配置受控 Core 入口，通过 discovery 和 Work ID 连接有效 daemon，无需输入容器 IP 或端口。所有路由 SHALL 执行 work-access 授权并远程经部署者授权的受保护转发。

#### Scenario: Connect after instance replacement

- **WHEN** 同一个 Work 的 daemon 地址因替换而改变
- **THEN** Client 使用原 Core 入口和 Work ID 能连接新有效实例，无需人工更新地址

### Requirement: Provide a minimal remote CLI

CLI SHALL 提供Work 创建／列出／查询／启停／重试／删除、Session 对话和 Run 查询／观察／取消。用户在回答期间明确按取消键 SHALL 发起 CancelRun；普通网络丢失仅触发连接恢复提示。

#### Scenario: Login create and chat

- **WHEN** 用户使用 CLI 经受控入口连接、按指定环境创建 Work 并等待就绪
- **THEN** 用户能够进入该 Work 对话并看到流式结果，CLI 不需要本机 Docker
