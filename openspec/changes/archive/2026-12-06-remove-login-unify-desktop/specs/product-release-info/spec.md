# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop 与内嵌管理区的 About 入口

**Identifier:** PREL-002

Desktop SHALL 从全局菜单提供 About Piwork。独立 Desktop 可在未连接或 Core 不可达时读取自身版本和内置变更信息；远端 Core 信息单独表示装载、不可达或可用。托管 About 经同一 Desktop 私有入口提供，旧管理 About 深链接转入对应页。入口支持键盘、可见焦点与 360px。打开、返回不提交业务修改、取消任务、清草稿或重载 Service。

#### Scenario: 本机 About 离线可读
- **WHEN** 独立 Desktop 失去 Core 连接，或获准浏览器打开托管 Desktop 和旧 About 链接
- **THEN** 本地版本可独立阅读，Core 信息以实际读取结果呈现。About 不获得额外的 Work 或 operator 权限

#### Scenario: Core 内嵌管理区 权限保持
- **WHEN** 未获准浏览器请求 Core About 或试图用其查询 Work
- **THEN** 拒绝未授权访问，不授予新的 Core 或 Work 权限

#### Scenario: 查看后返回原工作区
- **WHEN** 用户有未发送 Chat 草稿及 Service 内未保存输入，用键盘打开 About 后返回
- **THEN** 草稿、Session、Service iframe 和执行观察保持，焦点返回合理入口，没有新增 Run 或生命周期请求
