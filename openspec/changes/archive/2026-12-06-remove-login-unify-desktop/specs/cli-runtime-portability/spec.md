# Spec Delta

## MODIFIED Requirements

### Requirement: 私有持久状态具有等价的用户隔离和并发保证

**Identifier:** CLI-PORT-002

连接地址、Desktop 偏好、已知 Operation 记录、实例状态及含私有内容的临时目录 SHALL 由当前系统用户控制，普通其他用户不能读取或修改。Linux 的现有用户配置路径、连接偏好及私有权限语义 SHALL 保持；未显式指定路径时使用当前 Linux 用户配置目录。`PIWORK_CONFIG_PATH` SHALL 在 Linux 继续覆盖私有状态位置，显式 `XDG_CONFIG_HOME` 的现有覆盖用法 SHALL 保持；Desktop 持久状态跟随该配置位置，不依赖可执行文件位置。默认目录不依赖工作目录；显式相对路径覆盖 SHALL 保持按调用目录解析，并在实例启动时固定为绝对位置。

状态读写 SHALL 拒绝链接/重解析点越界、异常文件类型、不可验证的所有权或权限、私有状态的额外硬链接及目标替换竞态，不以不可靠权限模拟或先破坏旧文件的方式完成。写入 SHALL 使用私有临时文件、排他锁和完整提交，失败不发布半个状态。无法提供这些保证的存储位置 SHALL 安全拒绝，不自动放宽访问控制。

已知操作 SHALL 按 Core 和安装所有者隔离读取。偏好与运行记录沿现有文件锁和原子写入发布，失败不能把已接受任务误报为未接受或自动重提。

#### Scenario: 默认目录和显式覆盖
- **WHEN** Linux 客户端首次保存偏好，或以包含空格/中文的 `PIWORK_CONFIG_PATH` 指定安全位置
- **THEN** 在相应用户配置位置安全保存版本化连接偏好，新进程可以复用；不在程序安装目录创建状态

#### Scenario: 他人可读或链接目标
- **WHEN** 凭证/偏好/私有记录指向普通其他用户可访问、链接、重解析点或额外硬链接目标
- **THEN** 拒绝访问并给安全错误，保留原目标，不输出 token、不修宽权限、不沿越界目标读写

#### Scenario: 登录与退出竞争
- **WHEN** 两个本机进程并发读写自己的 Desktop 默认偏好
- **THEN** 读取只观察旧或新完整状态，旧目标操作记录不会被覆盖为新目标

#### Scenario: 存储失败与已接受操作
- **WHEN** 保存配置失败，或 Core 已接受 Operation 但其本地记录保存失败
- **THEN** 前者明确报告本地失败并保留旧状态；后者保留原 ID 和已接受事实，说明恢复限制，不自动重提业务请求

### Requirement: Linux 本机 Desktop 恢复通道保持可信边界

**Identifier:** CLI-PORT-003

`desktop open` SHALL 在 Linux 上仅连接同一系统用户拥有的指定端口 Desktop 实例，保留 CLI-DESKTOP-002 的普通地址打开、退出码、超时和恢复契约。通道 SHALL 不依赖调用目录、Core 地址、`PIWORK_CONFIG_PATH`，不接受网络远程调用或其他普通系统用户冒用。

启动失败、正常退出及进程被强制结束后 SHALL 不留下能够冒充活跃实例的控制状态；后续恢复须检查实例身份和存活状态，陈旧状态不得冒充活跃实例、删除新实例资源或永久阻止再次启动。浏览器入口 SHALL 保持 Host、Origin、自动建立的普通 Cookie 会话、CSRF、会话容量和 Service origin 隔离，不再要求启动 ticket 或独立浏览器 Access 授权。

#### Scenario: 同用户跨进程恢复
- **WHEN** 同一用户从不同目录及不同环境执行 `desktop open --port ... --no-open`
- **THEN** 返回既有实例不含授权片段的普通地址，实例 PID、Core 和平台身份不变，不访问 Core 或读取凭证

#### Scenario: 不同系统用户和伪造通道
- **WHEN** 另一普通用户连接或预置同名控制通道/元数据
- **THEN** 权限和对端身份校验拒绝，不能调用实例控制命令 或冒充原实例；安全错误遵守现有 exit 3 契约

#### Scenario: 实例退出和崩溃后恢复
- **WHEN** 原 Desktop 已退出或崩溃，再运行 open 或启动同端口新实例
- **THEN** 恢复命令对确实不存在的实例返回 exit 4；陈旧状态不复用旧控制实例身份，安全清理后新实例可正常启动，不清理其他活跃实例

#### Scenario: 本地和平台授权仍相互独立
- **WHEN** 新浏览器打开普通 Desktop 地址，或 Core 连接中断并恢复
- **THEN** 普通浏览器上下文自动建立，Core 连接按实际私有准入读取；浏览器不能访问可信本机 open 控制通道

### Requirement: Linux 原生客户端保留完整用户能力

**Identifier:** CLI-PORT-001

用户客户端 SHALL 仅在 Linux 上支持全部既有 `piwork-cli` 命令族，包括状态、Skill/Package 查询、Work 生命周期与配置、Service、包管理、离线 Inspect、快照导出/下载/导入、Operation、Session、Run、Chat、proxy 和 Desktop 及其本机恢复命令。除登录退役与默认路由按当前契约外，既有参数、JSON/流式输出、stdout/stderr 分工、错误码、超时及等待/取消契约 SHALL 保持，Linux 的命令族不因交付精简而裁减。

客户端 SHALL 连接既有 Core，不要求本机运行 Core、Console、Agent/helper、Docker 或容器镜像；依赖于 Core 的能力 SHALL 根据真实响应报告就绪、缺失、授权失败或不可达。CLI 平台迁移 SHALL 遵守当前 Core API，继续保留包/快照格式、资源身份及远端生命周期。

#### Scenario: Linux 客户端执行业务命令
- **WHEN** Linux 客户端通过同一安装的受控入口执行查询、Work/Service 控制、包、快照及会话命令
- **THEN** 均遵守相同业务准入和输出契约，已接受的 Operation/Run 可通过原 ID 继续查询；不会因 Linux Only 删除业务能力

#### Scenario: AI 和脚本消费结果
- **WHEN** 脚本调用现有 `--json` 业务命令、Run watch 或 Service logs
- **THEN** 获得既有 JSON/事件流及退出码，业务 stdout 不含 GUI 启动信息、平台诊断或敏感凭据

#### Scenario: Core 不可达或能力不足
- **WHEN** 本机没有容器运行环境，Core 网络断开或报告某项能力不可用
- **THEN** 客户端按实际网络和能力状态报告，Desktop 继续提供连接配置和离线 Inspect
