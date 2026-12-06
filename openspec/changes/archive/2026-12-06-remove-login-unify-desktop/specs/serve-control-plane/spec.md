# Spec Delta

## MODIFIED Requirements

### Requirement: 保留独立 operator 管理 API 与身份边界

**Identifier:** SERVE-CTRL-001

Core SHALL 保留独立 operator 控制面及受保护 /control/* API，用于 Core Skills/packages、Runtime、默认 Work 和 Core package Operation 管理。operator 身份、凭证生成/校验和用户权限隔离保持；系统不再提供 piwork-serve 或其他 operator 管理命令适配层。默认日常管理入口是 Core 内嵌 UI，安装所有者使用独立 /api/v1/admin/* API，共享管理领域能力。

operator 和管理员 SHALL NOT 读取他人 Work 会话正文、Run 输出、模型 secret 明文或非公开 Skill 文件；Core Operation 查询只限 Core package，不接受 Work Operation ID 绕过授权。默认 Skills/packages 使用公开名称，列表替换、显式空集合及省略保持原有语义，字段更新原子合并未指定项，不修改既有 Work 副本。

operator API SHALL 通过受控的 Core HTTP 端口访问。Desktop 管理使用已授权安装所有者身份。UI 不读取 operator credential 或代理 /control 路由。

#### Scenario: 移除命令后 operator API 仍有效
- **WHEN** 有效 operator credential 调用受保护管理 API
- **THEN** 请求按原权限执行并返回安全结果，安装所有者不因此获得 operator 权限

#### Scenario: 管理默认配置
- **WHEN** operator 或管理员通过各自管理 API 修改默认 Skills/packages 或其他字段
- **THEN** 原子合并，省略项保留，仅后续 Work 使用新默认值，已有 Work 副本不变

#### Scenario: 查询 Core Operation
- **WHEN** operator 查询 Core package Operation 或试图查询 Work scope Operation
- **THEN** 前者返回安全阶段/结果，后者不能泄露用户 Work 数据

#### Scenario: UI 与身份边界
- **WHEN** 浏览器保存 Core 配置
- **THEN** 以获准安装所有者提交，通过限定的管理路由校验，不取得 operator 权限

### Requirement: 初始化前保持 Core 和网页可达

**Identifier:** SERVE-START-001

piwork-core SHALL 在缺少默认运行时时提供健康 HTTP 与网页引导。Readiness 如实报告 RUNTIME_NOT_CONFIGURED、RUNTIME_UNAVAILABLE 及需要的默认 Work 配置状态；业务请求返回可操作错误，不使进程退出或创建默认 Work。

默认 packages=[] SHALL 是有效初始值。运行环境缺失时 preparation 明确失败，库查询/健康仍可用；默认引用缺失、禁用、重复或超过 64 个须原子拒绝，不覆盖旧配置。默认 Skills、AGENTS 和 base image 继续执行原字段校验，省略保留、显式清空只影响目标字段。

#### Scenario: 空安装在线初始化
- **WHEN** 启动 piwork-core 后首次打开 Desktop 配置模型并保存 Runtime
- **THEN** 无需命令初始化或重启；健康持续可用，实际依赖就绪后更新 readiness

#### Scenario: 无效默认值
- **WHEN** operator 或管理员 API 提交缺失、禁用、重复或不可用 Skill/package 及非法配置
- **THEN** 返回字段错误并保留旧默认值，Core 继续服务

#### Scenario: 独立清空与准备失败
- **WHEN** 管理 API 显式清空默认 packages/Skills，或在运行依赖缺失时安装包
- **THEN** 清空仅修改目标集合，不改已有 Work；安装安全报告运行依赖错误，不在 Core 执行第三方脚本

### Requirement: 保持 operator 与用户凭证隔离

Core SHALL 为 operator 控制面保留受保护的独立凭证、存储、核验和生命周期。该凭证仅当前系统用户可读，不能授权 Work 对话内容。

Core SHALL 将部署准入建立的安装所有者权限和普通浏览器上下文与 operator 凭证隔离。

#### Scenario: 使用 operator 凭证调用管理 API

- **WHEN** 调用者通过 operator 管理 API 连接 Core
- **THEN** Core 接受有效 operator credential，并拒绝缺失、无效或属于其他身份的凭证

#### Scenario: Reject unsafe operator credential storage

- **WHEN** operator credential 路径是符号链接或可被其他用户读取
- **THEN** Core 拒绝使用该凭证并报告安全错误

### Requirement: 当前平台独立使用 Go 交付并禁止旧 TS Core 依赖

**Identifier:** GO-DELIVERY-001

当前 Core、用户 CLI、托管 Desktop 后端、Service MCP 及平台 package/file/snapshot helper SHALL 使用 master 的 Go 平台实现。活动源码、依赖、构建/启动清单、测试/fixture 和当前操作文档 SHALL 不要求旧 TS Core/CLI/helper、旧平台 Node workspace、运行代理或备用路径。已废弃执行入口 SHALL 被删除或替换，不以未调用为由保留可维护旧实现。

PiSDK/Agent、脑包 extension、浏览器和开发机验证驱动可以继续使用目标架构中的 TS/Node；它们不得加载旧 TS 平台。旧 OpenSpec 归档只保留历史事实，不参与构建、运行和验收。源码边界检查 SHALL 覆盖活动 scripts 与构建清单，不能仅检查应用目录；边界检查器自身的禁止清单和历史归档不作为运行依赖误报。

#### Scenario: 旧依赖藏在验收脚本
- **WHEN** 活动脚本尝试导入 TS Core worker、启动旧 TS CLI 或读取旧 Core 资源目录
- **THEN** 边界 gate 失败，不能声明迁入完成

#### Scenario: 正常的 Agent 与 Go 平台
- **WHEN** Go 平台运行完整 PiSDK/Agent 和脑包，浏览器使用编译后的界面
- **THEN** 全部功能可用且不加载旧 TS Core，合法 TS Agent 和历史归档不会被误判为旧平台依赖
