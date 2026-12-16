# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop 与内嵌管理区的 About 入口

**Identifier:** PREL-002

Desktop SHALL 从全局菜单提供 About Piwork。独立 Desktop 可在未连接或 Core 不可达时读取自身版本和内置变更信息；远端 Core 信息单独表示装载、不可达或可用。托管 About 经同一 Desktop 私有入口提供，管理页链接使用 `/#/core/about`，旧书签按 SUI-001 退出。入口支持键盘、可见焦点与 360px。打开、返回不提交业务修改、取消任务、清草稿或重载 Service。

Desktop 的 About 弹窗 SHALL 先显示现有 Piwork 标志与所选语言的简短产品介绍，再按可用组件分别显示真实版本。每个组件的构建、修改状态及平台在默认折叠的详情中可核对，更新日志按原方式独立查看；同一弹窗只有一个「所有版本」外链。介绍 SHALL 说明如何与 AI 构建、运行和改进应用，以及 Work 可将应用、数据和对话一起迁移或分享。刷新和关闭保持现有只读与回焦语义。

#### Scenario: 本机 About 离线可读
- **WHEN** 独立 Desktop 失去 Core 连接，或获准浏览器打开托管 Desktop 的当前 About 链接
- **THEN** 本地版本可独立阅读，Core 信息以实际读取结果呈现。About 不获得额外的 Work 或 operator 权限

#### Scenario: Core 内嵌管理区 权限保持
- **WHEN** 未获准浏览器请求 Core About 或试图用其查询 Work
- **THEN** 拒绝未授权访问，不授予新的 Core 或 Work 权限

#### Scenario: 查看后返回原工作区
- **WHEN** 用户有未发送 Chat 草稿及 Service 内未保存输入，用键盘打开 About 后返回
- **THEN** 草稿、Session、Service iframe 和执行观察保持，焦点返回合理入口，没有新增 Run 或生命周期请求

#### Scenario: 分开核对组件信息
- **WHEN** 用户打开 Desktop About，连接的 Core 与本机 Desktop 版本不同，且有一端缺少当前版本日志
- **THEN** 简介和各自已知版本直接可读，展开构建详情得到对应组件的完整信息；更新日志按组件显示或注明未提供，不以另一组件的版本或日志填补，仅一个「所有版本」外链
