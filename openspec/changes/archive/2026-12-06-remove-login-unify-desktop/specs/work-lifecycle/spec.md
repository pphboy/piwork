# Spec Delta

## MODIFIED Requirements

### Requirement: Durable asynchronous Work operations

系统 SHALL 通过 CLI 和受保护 API 接受 Work 创建、启动、停止、重试与删除，提供 Desktop 状态和控制入口。接受的 mutation SHALL 返回稳定 Work ID 和可查询 Operation，持久保留期望状态、步骤结果和失败原因；资源完成前 MUST NOT 报告就绪。

#### Scenario: Create and observe

- **WHEN** 已准入的安装所有者提交有效 Work 创建配置
- **THEN** 系统返回 Work ID 和 Operation ID，用户能观察准备、启动以及成功或具体失败结果
