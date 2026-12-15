# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop 与内嵌管理区的 About 入口

**Identifier:** PREL-002

Desktop SHALL 从全局菜单提供 About Piwork。独立 Desktop 可在未连接或 Core 不可达时读取自身版本和内置变更信息；远端 Core 信息单独表示装载、不可达或可用。托管 About 经同一 Desktop 私有入口提供，管理页链接使用 `/#/core/about`，旧书签按 SUI-001 退出。入口支持键盘、可见焦点与 360px。打开、返回不提交业务修改、取消任务、清草稿或重载 Service。

#### Scenario: 本机 About 离线可读
- **WHEN** 独立 Desktop 失去 Core 连接，或获准浏览器打开托管 Desktop 的当前 About 链接
- **THEN** 本地版本可独立阅读，Core 信息以实际读取结果呈现。About 不获得额外的 Work 或 operator 权限

#### Scenario: Core 内嵌管理区 权限保持
- **WHEN** 未获准浏览器请求 Core About 或试图用其查询 Work
- **THEN** 拒绝未授权访问，不授予新的 Core 或 Work 权限

#### Scenario: 查看后返回原工作区
- **WHEN** 用户有未发送 Chat 草稿及 Service 内未保存输入，用键盘打开 About 后返回
- **THEN** 草稿、Session、Service iframe 和执行观察保持，焦点返回合理入口，没有新增 Run 或生命周期请求

### Requirement: 版本读取降级与日志交付保持真实可追溯

**Identifier:** PREL-004

远端产品信息不支持、网络失败、读取中、已确认及最后已知缓存 SHALL 分开表示；产品信息查询不受支持不得被解释为注销或破坏现有聊天、Work、Service 和 Files。慢远端读取 SHALL 不阻塞本机版本/日志展示。

切换 Core 或账号 SHALL 清除原归属的远端信息；晚返回不得覆盖当前连接，最后已知内容只有在同一 Core/账号下才能显示且须标明取得时间。版本查询 SHALL 仅只读重试，不更换 Core、镜像或组件。

内置日志 SHALL 纳入实际构建和发行输入身份。正式候选检查 SHALL 核对当前版本日志存在、版本/组件键唯一、正文非空及 Releases 链接与上述固定地址一致；缺失或非法时给出明确失败，不通过联网探测判断链接有效性。普通构建和本地开发打包 SHALL 不自动视为正式候选，允许明确显示未提供；严格候选检查采用显式入口。后续日志维护 SHALL 不改写已发布制品的 commit、dirty 状态、输入 hash 或 digest。

#### Scenario: 新 Desktop 连接旧 Core
- **WHEN** Core 不支持产品信息接口
- **THEN** 本机信息继续可用，Core 区域显示不支持版本查询，已有已授权业务功能保持其原能力

#### Scenario: 远端慢查询与切换
- **WHEN** Core A 的 About 请求被延迟，用户改连 Core B，A 随后返回
- **THEN** 本机信息始终可读，A 的版本/日志不显示为 B 的信息，无跨账号旧缓存

#### Scenario: 发行日志输入与候选核验
- **WHEN** 日志正文被修改，或正式候选缺少其精确版本日志
- **THEN** 前者影响相关构建输入身份，后者不能通过日志交付检查；既有已发布制品记录保持原始事实
