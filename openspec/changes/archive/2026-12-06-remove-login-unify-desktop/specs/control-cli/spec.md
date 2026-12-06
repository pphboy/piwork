# Spec Delta

## MODIFIED Requirements

### Requirement: Report Core and Work-runtime status

piwork-cli status SHALL 查询用户可见的 Core 健康与 Work runtime 状态并隐藏 secret。Core 初始化和准备状态由网页及既有状态 API 展示，不再提供独立 operator status 命令。

#### Scenario: Report an empty Core

- **WHEN** Core 正在运行但尚未创建管理员
- **THEN** 网页显示 RUNTIME_NOT_CONFIGURED，`piwork-cli status` 仍能显示健康但不得宣称运行环境已就绪

#### Scenario: Report a ready Core

- **WHEN** Core and its Work runtime are ready
- **THEN** `piwork-cli status` reports both as ready and exits with status 0

#### Scenario: Report unavailable Docker

- **WHEN** Core is reachable but its Docker dependency is unavailable
- **THEN** `piwork-cli status` identifies the runtime dependency as unavailable and exits nonzero without a stack trace

### Requirement: Provide stable output and failure behavior

**Identifier:** CLI-OUTPUT-001

piwork-cli SHALL 保留稳定帮助和退出码，区分准入被拒、Core不可用、Skill不可用、Work不可用和Run失败。任何输出不得包含用户登录密码、平台bearer token、operator credential、模型API key、secret path、Skill import path或internal digest。唯一的密码展示例外是统一proxy成功启动时向启动者一次显示本进程随机生成的WebDAV本地临时密码；该值不得进入URL、PAC、普通日志、错误或后续请求输出，不得持久写入平台登录文件或Work。Work配置命令 SHALL 返回稳定Work/Operation身份及active/desired/pending状态，不返回公开revision。

#### Scenario: Reject a command on the wrong CLI
- **WHEN** 用户在`piwork-cli`执行operator Skill mutation或admin users，或用`piwork-core`进行chat
- **THEN** 命令立即以usage错误退出，不联系Core或执行状态变更

#### Scenario: Request JSON output
- **WHEN** 用户对支持JSON的status、Skill、identity、Work、Operation、Session或Run命令添加`--json`
- **THEN** stdout恰输出一个合法JSON值

#### Scenario: Order concurrent configuration writes
- **WHEN** 两个已授权配置更新按顺序提交且没有公开revision条件
- **THEN** 后提交配置成为desired，两次响应均不包含内部revision

#### Scenario: Return revision conflict safely
- **WHEN** 旧客户端提供expectedRevision或带revision的配置请求
- **THEN** CLI/API拒绝已废弃输入，不改变desired context，也不返回当前revision

#### Scenario: Reject obsolete revision options
- **WHEN** 用户向单Work配置命令传入`--expected-revision`
- **THEN** CLI返回说明无revision命令格式的usage错误，不联系Core

#### Scenario: Reject invalid command input
- **WHEN** 缺少必需参数或选项不合法
- **THEN** CLI向stderr打印相关usage并按规定退出，不联系Core

#### Scenario: 只展示本地临时密码
- **WHEN** proxy成功启动并显示WebDAV连接信息
- **THEN** 仅启动输出含本次本地密码，旧平台认证资料和其他平台秘密始终不出现，后续日志不重复记录密码

### Requirement: Expose commands for existing Work services

**Identifier:** CLI-SERVICE-001

`piwork-cli` SHALL expose the following commands for existing services. Global `--core <url>` and `--json` SHALL retain their existing placement before `work` and their existing endpoint selection and private access rules.

| Command after `piwork-cli` | Arguments and options |
| --- | --- |
| `work service list` | `<workId>` |
| `work service show` | `<workId> <serviceId>` |
| `work service start` | `<workId> <serviceId> [--wait] [--idempotency-key <key>]` |
| `work service stop` | `<workId> <serviceId> [--wait] [--idempotency-key <key>]` |
| `work service restart` | `<workId> <serviceId> [--wait] [--idempotency-key <key>]` |
| `work service retry` | `<workId> <serviceId> [--wait] [--idempotency-key <key>]` |
| `work service remove` | `<workId> <serviceId> [--wait] [--idempotency-key <key>]` |
| `work service logs` | `<workId> <serviceId> [--tail <lines>]` |

Identifiers SHALL be treated as opaque, nonempty, non-whitespace-only IDs, MUST NOT begin with `-` or contain NUL, and SHALL NOT be resolved by service name. The serviceId SHALL be scoped to the supplied Work. Command options SHALL follow the positional arguments. Each allowed option SHALL occur at most once. Missing arguments or option values, empty keys, whitespace-only keys, extra positionals, unknown options, unsupported actions, and duplicate options SHALL exit 2, print safe usage information on stderr, leave stdout empty, and send no HTTP request. 有效命令 SHALL 连接选定 Core；明确准入失败返回 exit 3。 Syntax validation SHALL precede connection for this command group.

Top-level and Work help SHALL advertise `work service`. `work service --help` and `work service <supported-action> --help` (also `-h`) SHALL show service usage and exit 0 before credential loading or HTTP access. `create`, `update`, `config`, `revisions`, `enable`, `disable`, `delete`, bulk/all operations, `--purge-data`, and `--follow` SHALL NOT be accepted by this group. Creating and updating definitions remains in the pi-agentd workflow; existing HTTP/gRPC capabilities SHALL remain available and unchanged. Existing non-service CLI commands SHALL retain their behavior.

#### Scenario: Discover commands without a login
- **WHEN** a user with no credential requests service help
- **THEN** help lists the eight supported actions, the ID argument order, and supported options, exits 0, and makes no HTTP request

#### Scenario: Reject definition mutations before authentication
- **WHEN** a caller invokes `work service create` or `work service update`, including without a saved credential
- **THEN** the CLI exits 2 without reading a definition file, loading credentials, or contacting Core

#### Scenario: Reject invalid syntax locally
- **WHEN** an invocation omits an ID, supplies an empty ID, adds an extra positional, repeats `--wait` or `--idempotency-key`, or supplies an unsupported option
- **THEN** the CLI emits usage on stderr and exits 2 with no HTTP request or stdout result

#### Scenario: Preserve explicit ID selection
- **WHEN** a caller passes a service name in the serviceId position
- **THEN** the CLI sends that value as an ID without a list/search fallback, and reports Core's missing-resource response if no such ID exists

### Requirement: 原生用户 CLI 的操作和恢复入口

**Identifier:** CLI-USAGE-001

用户 CLI SHALL 与 operator 身份分离；单次 --json 在 stdout 输出一个 JSON 值，诊断/进度在 stderr。无子命令启动 Desktop，显式 help/--help 和空 --json 保持帮助，业务命令与退出码保持。业务 Core 选择为 --core、PIWORK_CORE_URL、可承接的原保存地址、默认 loopback；Desktop 增加独立偏好，合法 HTTP(S) origin 的连接、偏好和恢复记录按目标隔离。

私有客户端状态包含地址偏好和已知任务记录。Work 生命周期和包安装接受后保留 Operation ID；等待中断只结束观察，原 ID 查询恢复，不新键重提。包 verbose 仅安全阶段/代码/心跳，不显示第三方输出；安装/配置 set 只改 desired，显式 apply 才生效，空 skills/packages 必须明确指定。

离线 inspect SHALL 不读凭据、不连接 Core，也不宣称目标兼容。导出先 Stop，导入保持 stopped 后显式 Start；下载中断用原 snapshot ID 从头重取，不重新 Export。手动 Chat、中断取消和 run watch/cancel SHALL 沿用有效 CLI-CHAT 与原 Run 身份。

#### Scenario: 按现行契约操作与核对
- **WHEN** 用户或维护者使用上述现行入口，并满足对应身份、平台与运行条件
- **THEN** 操作、边界、拒绝及恢复遵循上述契约，不依赖已移除的开发手册；历史版本描述不覆盖当前有效 Spec

以下为已有操作/验证入口的示例，使用实际返回 ID 和隔离测试资源；命令存在不表示本次已执行或验收通过。源码构建使用 Go 1.25.5、Node 24，容器/浏览器专项须预备相应依赖。

```sh
piwork-cli --core http://127.0.0.1:17871 status
piwork-cli work create --name 'My Work' --wait
piwork-cli work list
piwork-cli work show <workId>
piwork-cli work stop <workId> --wait
piwork-cli work start <workId> --wait
piwork-cli work retry <workId> --wait
piwork-cli operation show <operationId>
```

```sh
piwork-cli skills list
piwork-cli skills show <skillName>
piwork-cli packages list
piwork-cli packages show <packageName>
piwork-cli work config show <workId>
piwork-cli work config set <workId> --config ./work-config.json
piwork-cli work config skills set <workId> --no-skills
piwork-cli work config packages set <workId> --no-packages
piwork-cli work config agents set <workId> --file ./AGENTS.md
piwork-cli work config apply <workId> --wait
```

```sh
piwork-cli work packages install <workId> npm:example-package@1.0.0 --wait --verbose
piwork-cli work packages install <workId> git+https://example.org/owner/repo.git#main --wait
piwork-cli work packages install <workId> ./local-package --wait
piwork-cli work packages install <workId> ./package.zip --wait
piwork-cli work packages install <workId> --from-core <catalogName> --wait
piwork-cli work packages list <workId>
piwork-cli work packages show <workId> <packageName>
```

```sh
piwork-cli session create <workId>
piwork-cli session list <workId>
piwork-cli session show <workId> <sessionId>
piwork-cli chat <workId> --session <sessionId> --message 'Summarize the data'
piwork-cli run show <workId> <runId>
piwork-cli run watch <workId> <runId> --after <sequence>
piwork-cli run cancel <workId> <runId>
piwork-cli work service list <workId>
piwork-cli work service show <workId> <serviceId>
piwork-cli work service logs <workId> <serviceId> --tail 100
piwork-cli work service restart <workId> <serviceId> --wait
piwork-cli proxy
piwork-cli desktop
```

```sh
piwork-cli work stop <workId> --wait
piwork-cli work export <workId> --output ./saved.work
piwork-cli work package inspect ./saved.work
piwork-cli work import ./saved.work --name 'Restored Work' --wait
piwork-cli work start <importedWorkId> --wait
```

### Requirement: 平台私有状态与独立客户端交付

**Identifier:** CLI-PLATFORM-001

客户端 SHALL 支持 Linux 原生入口和任意工作目录，不依赖源码、相邻 WebUI、Go/Node/Python/Docker。Desktop 默认与显式入口按 --core、PIWORK_CORE_URL、独立偏好、可承接的原保存地址、默认地址选择；业务 CLI 不读偏好。偏好保存/清除只影响后续启动，不切换当前连接，响应未知先读回，损坏不静默回退。

客户端私有状态路径 SHALL 按 PIWORK_CONFIG_PATH、显式 XDG_CONFIG_HOME、平台 UserConfigDir 选择；帮助/版本/离线 inspect 不创建状态。偏好为独立 v1 文件和锁，最大 64 KiB。保留 Linux owner/0700/0600/flock，拒绝不安全权限、链接和额外硬链接，不自动放宽权限。并发原子发布只读旧/新完整内容，不承诺所有设备物理断电；缺少变更序号时核对摘要，不以大小/mtime 不变证明同字节。未知容量、身份或进程存活不授权上传/清理。

可信 desktop open SHALL 使用私有实例控制并与 cwd、Core 环境及客户端状态路径无关，不接受 --core；Linux peer UID/Unix socket 隔离保持。端口占用 exit 6，不自动换端口；关闭浏览器不退出，Ctrl+C 有界收尾，强杀不保证回调。

Linux 本地来源与归档安全遵守 CLI-PORT-005；离线 .work 不解压执行。客户端构建 SHALL 固定 Go 1.25.5/Node 24/CGO=0，独立编译 Desktop 和 Linux 目标，真实 build.json 记录 commit/dirty/目标/摘要；候选与 Linux 实际运行通过分别记录。

#### Scenario: 按现行契约操作与核对
- **WHEN** 用户或维护者使用上述现行入口，并满足对应身份、平台与运行条件
- **THEN** 操作、边界、拒绝及恢复遵循上述契约，不依赖已移除的开发手册；历史版本描述不覆盖当前有效 Spec

### Requirement: 启动本地 Desktop WebUI

**Identifier:** CLI-DESKTOP-001

`piwork-cli [--core <url>] desktop [--port <1..65535>] [--no-open]` 及全局参数解析成功、无子命令且没有 `--json` 时的默认 Desktop 入口 SHALL 在 Linux 前台启动仅监听 `127.0.0.1` 的本地 WebUI，默认端口 17891；默认打开系统浏览器，`--no-open` 仅输出本地打开地址。地址 SHALL 使用受验证的 localhost 主机名；本机无需 Docker，本地 WebUI 无需代理/PAC、hosts 编辑或安装本地站点证书。Desktop Core 地址 SHALL 按显式 `--core`、`PIWORK_CORE_URL`、保存的 Desktop 默认地址、可承接的原保存地址、`http://127.0.0.1:17871` 的优先级选择；参数与环境仅覆盖本次调用，普通业务命令仍按原地址优先级且不读取 Desktop 偏好；Core 可以使用合法 HTTP 或 HTTPS origin，不按目标位置限制 HTTP，遵守 CLI-CORE-PROTOCOL-001。普通地址 SHALL 不含浏览器入口 ticket 或其他授权片段；来源合法的浏览器自动建立必要会话，通过选定 Core 的私有接入条件连接；Core 暂不可达时仍可打开连接页面和本地包 Inspect。

启动前 SHALL 校验参数；未知参数、重复或非法端口、显式 Desktop 的 `--json` 返回 exit 2；端口占用返回 exit 6，资源缺失或监听失败返回 exit 5，不自动换端口或遗留半启动监听器。浏览器打开失败 SHALL 保持服务并打印手动打开地址；`--help` 不读取已保存地址或偏好、不启动监听、不访问网络。Ctrl+C SHALL 关闭本地连接、清理本次临时资源并退出 130，不停止 Work、不取消已经接受的 Core Operation/Run。普通上下文失效 SHALL 恢复连接状态而不退出 WebUI。既有 `proxy` 默认 17890、PAC、临时 WebDAV 密码及退出语义 SHALL 不变；Desktop 不要求先启动 proxy。

#### Scenario: 无登录的一键启动
- **WHEN** 原生用户首次运行默认入口或显式 desktop 且没有已选 Core
- **THEN** 浏览器可通过普通地址进入已连接的 Works，或在未连接时选择 Core、配置默认偏好和本地 Inspect

#### Scenario: 打开浏览器失败
- **WHEN** 本地监听已成功但系统没有可用的打开浏览器命令
- **THEN** 命令持续运行并显示手动地址，不谎报启动失败或自动关闭

#### Scenario: 非法端口与端口占用
- **WHEN** 用户指定非法端口或已被占用的合法端口
- **THEN** 分别返回 exit 2 或 6，不自动监听其他端口，不启动后台副本

#### Scenario: 关闭窗口和退出 CLI
- **WHEN** 用户关闭浏览器窗口，随后终止 Desktop 进程
- **THEN** 关闭浏览器不停止监听；进程退出只终止本地入口，Core 上已接受的工作继续，可在下次连接后按原 ID 查询

#### Scenario: 两种访问命令并存
- **WHEN** 用户同时运行默认 Desktop 与 proxy
- **THEN** 二者使用独立端口与本地凭据，WebUI 的启动和浏览器 Files 不依赖 proxy

#### Scenario: 使用远程 HTTP 启动及恢复
- **WHEN** 用户默认启动或显式 desktop 指定合法远程 HTTP Core，随后执行同用户 desktop open
- **THEN** Desktop 正常监听并输出/打开本地页面，页面报告实际 Core 状态；open 只恢复原实例，不改地址或创建第二实例

### Requirement: 启动有界的 CLI 本地服务代理

**Identifier:** CLI-SERVICE-PROXY-001

`piwork-cli [--core <url>] proxy [--port <1..65535>]` SHALL 在 Linux 前台监听`127.0.0.1`，默认17890；启动前核验语法、选定 Core 的私有准入和Core service网关能力，并探测独立文件能力。Core URL SHALL 接受合法 HTTP 或 HTTPS origin，遵守 CLI-CORE-PROTOCOL-001，不因远程 HTTP 拒绝启动。启动成功 SHALL 输出代理地址、`/proxy.pac` URL及CLI-FILES-001规定的WebDAV信息；PAC SHALL 仅让符合默认Work域名形状的http/ws目标使用代理，其他目标DIRECT。

service分支 SHALL 拒绝其他域名、HTTPS/wss、未登记域名和未声明端口，不修改系统代理、hosts或公网DNS。WebDAV SHALL 仅通过CLI-FILES-001定义的本地origin-form路径进入独立分支，不扩大service网关可转发目标。帮助无需凭证和网络；`--json`、非法或重复端口为usage错误exit 2，明确准入失败exit 3，必需Core service网关不可用exit 5，端口占用exit 6；启动失败不留监听进程。文件能力缺失按CLI-FILES-002降级。Ctrl+C SHALL 关闭两类连接并退出130，不停止Work。应用4xx/5xx及非会话文件错误不结束proxy。

#### Scenario: curl 使用默认域名
- **WHEN** 安装所有者已获准连接，启动`piwork-cli proxy`并执行`curl --proxy http://127.0.0.1:17890 http://notes.w-a1b2c3d4.work/`
- **THEN** 返回目标应用HTTP响应，CLI无需本机Docker权限

#### Scenario: 浏览器使用 PAC 和 WebSocket
- **WHEN** 浏览器配置CLI输出的PAC URL，打开服务网页并建立ws连接
- **THEN** HTTP与WebSocket均经过代理和Core，其他网站按PAC返回DIRECT

#### Scenario: 无法启动代理
- **WHEN** 准入不成立、端口已占用或传入非数字端口
- **THEN** CLI返回对应退出码和安全错误，不打印平台token，不改听其他地址或端口

#### Scenario: 拒绝开放 CONNECT
- **WHEN** 浏览器为WebSocket发送CONNECT后传入非HTTP Upgrade字节或不匹配Host
- **THEN** 代理关闭连接，不建立任意TCP通道；合法WebSocket升级仍可完成

#### Scenario: 同一监听器服务两种访问
- **WHEN** service客户端使用HTTP代理，文件客户端直连本地Work文件URL
- **THEN** 两者共享一个proxy进程和端口，分别进入Core service网关和文件入口

#### Scenario: HTTP Core 支持原代理网络路径
- **WHEN** 客户端经私有入口连接 HTTP Core，service 网关能力可用，并启动 proxy
- **THEN** 原 HTTP、WebSocket、PAC 与可用 WebDAV 路径均可通过同一代理访问；仍拒绝非许可 Service 目标和开放 CONNECT，监听及本地临时凭证契约不变

#### Scenario: HTTP 不能绕过鉴权及能力检查
- **WHEN** HTTP Core 拒绝当前私有准入或必需 service 网关不可用
- **THEN** 分别按原 auth/网络失败契约退出，不留下半启动代理；文件能力缺失仍仅降级文件分支

### Requirement: 可信本机命令打开既有 Desktop 普通地址

**Identifier:** CLI-DESKTOP-002

`piwork-cli desktop open [--port <1..65535>] [--no-open]` SHALL 连接同一系统用户拥有的既有 Desktop，默认端口 17891，不新建监听实例、不连接 Core、不读取平台凭证、不改变该实例当前 Core。成功输出当前实例准确本机 origin 的普通地址，不含 ticket、证明或账号秘密；原生模式默认打开浏览器，`--no-open` 只打印地址。调用不依赖工作目录、`PIWORK_CONFIG_PATH` 或 Core 环境配置。该形式不接受全局 `--core` 或 `--json`、未知 flag、重复 flag、额外参数及非法端口；语法错误 exit 2，help exit 0 均先于文件/网络操作。

open SHALL 只是可选的地址发现/浏览器打开操作，不签发、轮换或兑换浏览器入口授权；任何来源合法的新浏览器均可直接打开该普通地址。多次 open 不改变现有浏览器会话或平台身份。成功 exit 0，浏览器打开失败仍输出手动地址并 exit 0；实例不存在或已退出 exit 4，本机通道权限/安全校验拒绝 exit 3，协议不兼容或超时 exit 5。错误 stdout 为空，stderr 提供安全原因与下一步，不输出秘密、堆栈或任意路径；没有实例时不自动启动另一实例。Ctrl+C 结束 open 的本地等待不终止服务实例；原 `desktop` 的端口占用 exit 6 保持。

浏览器普通会话 SHALL 自动建立，最多 128 个且绝对期限十二小时；注册前回收过期项，容量满返回 503 LOCAL_SESSION_CAPACITY，不驱逐有效会话。容量错误 SHALL 作为普通连接资源限制提供重试说明，不要求取得新 ticket、重置浏览器访问或重新授权。普通浏览器会话到期不延长 Core 账号会话，下一次合法页面初始化自动建立普通会话并按真实账号状态继续。

#### Scenario: 运行中的实例重新打开
- **WHEN** 当前 Desktop 已运行，用户执行 open 并打开输出地址
- **THEN** 原 PID、端口、Core 和平台身份保持，普通地址进入当前可用的连接页或 Works，已有浏览器可继续访问，不需要平台凭据才能执行命令

#### Scenario: 自定义端口且环境配置不同
- **WHEN** 从不同目录及不同凭证/Core 环境执行 open --port 指向既有实例
- **THEN** 只重新打开该端口的同用户实例，不读取损坏凭证、不切换 Core、不尝试新的 TCP 监听

#### Scenario: 多次打开与旧票据链接
- **WHEN** 连续执行两次 open，或浏览器打开含历史 ticket 的旧链接
- **THEN** open 均返回同一普通地址，旧片段被忽略或移除，没有一次性校验、已有会话撤销或 Access 恢复页面

#### Scenario: 未运行、错误参数或打开浏览器失败
- **WHEN** 实例不存在、参数非法或系统浏览器无法启动
- **THEN** 分别返回 exit 4、exit 2 或带手动地址的 exit 0；均不创建后台副本、停止 Work 或泄漏平台 token

#### Scenario: 浏览器会话容量边界
- **WHEN** 有效普通会话达到 128 个，或注册时存在已过期会话
- **THEN** 分别拒绝新增并保留有效会话，或先回收过期项再自动建立；资源限制不要求重置浏览器访问，不泄漏账号秘密

### Requirement: 无子命令时默认启动 Desktop 并保留显式命令契约

**Identifier:** CLI-DEFAULT-001

`piwork-cli` SHALL 在全局参数解析成功、没有子命令且没有 `--json` 时执行默认 `desktop` 启动；无参数和仅提供 `--core <url>` 均适用。该入口 SHALL 使用显式 `desktop` 的监听、授权、浏览器打开、失败和前台退出契约，不根据操作系统、终端是否存在或启动手势选择另一套流程。

所有显式业务命令、`desktop`、`desktop open`、`proxy` 的参数语法、输出、退出码和等待/取消语义 SHALL 保持；默认路由不得吞掉未知命令或参数，不得自动启动后台进程、复用其他实例或自动换端口。自定义端口和禁止打开浏览器 SHALL 继续通过 `desktop --port ... --no-open` 设置，根级别不新增这些 flag。

`help`、`--help`、`-h` 和既有子命令帮助 SHALL 输出帮助并退出 0，`version`、`--version` SHALL 保持版本输出；均不读取凭证或 Desktop 配置、不访问 Core、不创建监听。无子命令的 `--json` 或 `--core <url> --json` SHALL 保持帮助输出和 exit 0，不进入 Desktop。显式 `--json desktop` 和 `--json proxy` SHALL 仍返回 exit 2。参数或命令语法错误 SHALL 在本地状态和网络访问前返回 exit 2。

#### Scenario: 无参数启动
- **WHEN** 用户直接执行 `piwork-cli`，默认端口可用
- **THEN** 前台启动默认 Desktop 并尝试打开浏览器，行为等同显式 `desktop`，不只输出帮助

#### Scenario: 仅参数选择 Core
- **WHEN** 用户执行 `piwork-cli --core https://core.example`
- **THEN** 启动 Desktop 并使用该 Core；不修改默认配置或运行业务命令

#### Scenario: 显式命令和机器调用
- **WHEN** 调用 `--json work list`、`chat`、`proxy`、`desktop --port 17901 --no-open` 或 `desktop open`
- **THEN** 分别执行原命令，不额外启动默认 Desktop、不添加浏览器启动日志到业务 stdout

#### Scenario: 帮助、版本和空机器调用
- **WHEN** 调用帮助、版本，或只提供 `--json`，且本地配置损坏、Core 不可达
- **THEN** 仍按原有成功契约结束，不读取配置、不监听、不打开浏览器；无子命令的 `--json` 输出帮助

#### Scenario: 无效调用不能进入界面
- **WHEN** 用户输入未知命令、重复全局参数、缺失参数值，或根级别的 `--port`、`--no-open`
- **THEN** 返回 exit 2 和安全用法提示，不打开浏览器、不创建本地状态；显式 Desktop/proxy 的 `--json` 同样拒绝

#### Scenario: 已有实例不改变默认启动语义
- **WHEN** 默认 Desktop 端口已经被现有实例或其他程序占用，再执行无子命令入口
- **THEN** 返回 exit 6，不复用、不切换既有 Core、不新建其他端口实例；用户可显式执行 `desktop open` 恢复自己的实例

### Requirement: 原生用户客户端一致选择 Core 地址

业务 CLI SHALL 依次使用 `--core`、`PIWORK_CORE_URL`、可安全承接的旧保存地址及 `http://127.0.0.1:17871`。独立 Desktop 在环境变量与旧地址之间使用自己的默认 Core 偏好；参数和 env 只影响本次进程。旧凭据仅可用于承接合法非敏感地址。CLI 不发送或续用旧登录材料，业务 CLI 不读取 Desktop 偏好。无效优先项显式报错，无法访问时给出重连或指定已授权地址的方向。

#### Scenario: Desktop 默认地址和旧凭证并存
- **WHEN** Desktop 默认设置 Core B，旧保存地址为 Core A，用户还可显式指定 Core C
- **THEN** 无覆盖时业务 CLI 可承接 A，Desktop 选择 B。显式值始终优先，原 token 不进入请求。跨 Core 切换清理旧内容和观察，已知操作按目标和所有者隔离

#### Scenario: 已保存旧端口
- **WHEN** 已保存的服务器直连地址在升级后不可达
- **THEN** CLI 报告选定目标不可达，用户可显式配置受控转发 origin。不会静默探测或使用另一处 Core

#### Scenario: Use the user client endpoint
- **WHEN** 业务 CLI 未显式指定 --core
- **THEN** 按环境、可承接的原地址与回环优先级连接，不读取 Desktop 偏好

#### Scenario: Override the Core URL explicitly
- **WHEN** 显式 --core 与环境或保存配置不同
- **THEN** 仅本次使用显式目标，不写入其他入口配置

#### Scenario: Reuse the saved endpoint
- **WHEN** 没有更优先的配置，但旧私有记录存在合法 Core origin
- **THEN** 可沿用该地址，不发送密码或旧 token

#### Scenario: 退出登录后保留 Desktop 默认配置
- **WHEN** 用户关闭后重新打开 Desktop，旧凭证文件被移除
- **THEN** 独立默认地址保持优先，启动不要求旧凭证文件

#### Scenario: 缺失、损坏和被覆盖的配置
- **WHEN** Desktop 偏好文件缺失、损坏，或已有显式有效地址
- **THEN** 分别回退缺省、报告错误或使用显式值，未读取的旧配置不会改变选定目标

#### Scenario: 无效高优先级地址
- **WHEN** 最高优先级地址不是合法 Core origin
- **THEN** 明确报错，不接入其他 Core 或读取不同目标的任务

#### Scenario: 无历史配置直接使用新 Core
- **WHEN** 没有任何显式、环境或可用客户端记录
- **THEN** 直接选择同版受控回环 Core，不依赖浏览器 UI 监听

### Requirement: Retain CLI authentication and conversation access across Core restart
客户端通过同一受控 Core 入口重连后 SHALL 可查询原 Work、继续原 Session，并访问已有的运行结果。新 Run 仅由明确用户发送触发。

#### Scenario: Continue after Core restart without logging in again
- **WHEN** 客户端在 Core 重启后重新连接同一私有安装并查询已有 Session 或 Run
- **THEN** 按原所有者校验并保留原 ID 和历史。只有用户显式发送才创建新 Run

### Requirement: Create and continue persistent conversations

**Identifier:** CLI-CHAT-001

`piwork-cli` SHALL independently provide Session, Run, Work configuration, and chat commands; `piwork-core` MUST NOT provide user conversation commands. The client uses the admitted installation owner and does not read the operator credential file. A chat request SHALL use the Work's active copied context, including active Skills, AGENTS content, base image, model, and tool policy, and SHALL report `pendingApply` rather than applying desired changes implicitly or exposing a configuration revision.

#### Scenario: Continue a Work conversation
- **WHEN** 用户使用 `piwork-cli chat <workId>` 发送消息
- **THEN** CLI 使用用户会话访问其拥有的 Work，并返回持久化 Run 结果

#### Scenario: Send one scripted message
- **WHEN** a user invokes `piwork-cli chat <workId> --message <text>` for a ready Work
- **THEN** the CLI creates or selects a Session, submits exactly one Run, displays the assistant reply, and exits according to the Run terminal state

#### Scenario: Continue an existing Session
- **WHEN** a user invokes chat with a previously returned Session identifier after Core or agentd has restarted
- **THEN** the prompt is added to the same restored Pi SDK history and the reply is associated with that Session

#### Scenario: Chat while configuration is pending
- **WHEN** a Work has a desired context different from its active context and a user sends a prompt
- **THEN** the CLI uses the active context, reports `pendingApply: true`, and does not change the running context as a side effect of chat

#### Scenario: Interrupt an active chat explicitly
- **WHEN** the user presses the documented cancellation key while observing an active Run
- **THEN** the CLI requests Run cancellation, waits for or reports its durable state, and does not treat a mere transport disconnect as cancellation

### Requirement: Preserve service authorization and error compatibility

**Identifier:** CLI-SERVICE-006

Service commands SHALL use the selected Core endpoint, private installation admission, and ownership checks. The admitted installation owner SHALL be able to read service metadata and control services; only the Work owner SHALL read application logs. Ordinary nonowners and mismatched Work/service ID combinations SHALL remain indistinguishable from missing resources as enforced by Core. The CLI MUST NOT fall back to operator credentials, direct Docker access, agent conversation, or another Work.

Before acceptance, denied private admission or HTTP 401/403 SHALL exit 3, HTTP 404 SHALL exit 4, network failures and HTTP 502/503/504 SHALL exit 5, HTTP 409 SHALL exit 6, and other errors SHALL retain the existing fallback exit 1. Locally rejected syntax SHALL exit 2. These failures SHALL leave stdout empty, write safe errors on stderr even with --json, and never print a stack trace or credential. Observation failures after acceptance SHALL follow CLI-SERVICE-004 instead. Existing Core redaction of application logs SHALL be preserved; CLI metadata SHALL follow CLI-SERVICE-002 rather than print full definitions.

#### Scenario: Administrator controls a service but cannot read its logs
- **WHEN** a logged-in administrator targets another user's Work
- **THEN** authorized metadata and control commands succeed, while logs reports HTTP 403 as exit 3 without printing log content

#### Scenario: Conceal another owner's service
- **WHEN** an ordinary nonowner attempts show or control for another user's service, or an owner supplies a service ID under the wrong Work
- **THEN** Core's not-found response is reported with exit 4 and no metadata, acceptance, or log content

#### Scenario: No fallback after rejection
- **WHEN** Core rejects a control request or the request loses connectivity before acceptance is received
- **THEN** the CLI reports the mapped error without a second mutation, operator request, Docker invocation, or agent Run

### Requirement: Transfer complete Work packages from the user CLI

**Identifier:** CLI-SNAPSHOT-001

piwork-cli SHALL 提供以下命令，沿用全局 --core/--json 放在 work 前的约定：
- `work export <workId> [--output <file>] [--idempotency-key <key>]`
- `work snapshot download <snapshotId> --output <file>`
- `work package inspect <file>`
- `work import <file> [--name <name>] [--wait] [--idempotency-key <key>]`

--idempotency-key 缺省由 UUID 补齐；export SHALL 先按 ResourceId 规则验证 workId，未指定 `--output` 时取得该 Work 名称，按 WSNAP-FILENAME-001 生成当前目录的默认输出文件名，并在提交 export 前校验输出目标；不得把未验证的输入或未经文件名转换的 Work 名称拼成路径。名称查询失败 SHALL 按现有错误语义返回，不回退 ID 命名或提交导出。import 缺省使用包内源名称并由 Core 原子处理冲突。`--output` 与 `--name` 可显式覆盖默认值，显式输出路径 SHALL 原样使用，不额外追加 `.work` 或按 Work 名称改写；file/workId 仍必填，snapshot download 继续要求显式 `--output`；`--bindings` 不再接受。禁止空白值、NUL、重复选项、额外位置参数、未知 flag、stdout 目标 "-"、覆盖已有输出、过滤/排除/自动停止/自动启动选项。各级 -h/--help SHALL 在凭证或文件读取前成功返回。syntax 错误 exit 2；inspect 不依赖 Core，其他命令通过受控连接检查当前所有者权限。CLI SHALL 完整校验本地输入包后再上传，服务器独立重验。

export SHALL 提交一次请求并等待最多 120 秒（含每次 poll），串行每 250ms 观察，完成后下载并验证到新文件；超时/观察失败返回 waiting 与 Work/snapshot/Operation ID、恢复命令，exit 5，不取消服务端任务或自动重提。download 对未就绪 snapshot 返回冲突，不隐式新建快照。import 默认上传并提交后输出 acceptance，--wait 使用同样观察期限，只观察导入而不启动 Work。

本地输出 SHALL 使用安全新建、同目录临时文件、0600 权限及校验后的无覆盖发布；已有目标、symlink 目标/父路径或读取错误 exit 2，不改原文件。默认名称同样 SHALL 拒绝覆盖，不自动编号；已知默认目标存在时 SHALL 在提交 export 前失败，提示可用 `--output` 指定其他路径。失败只清理本次临时文件，不留名为最终目标的半包。transfer 超时按 WSNAP-005；包永不写 stdout。export/import 前 stderr SHALL 明确提示原样携带敏感内容和不自动执行包，非交互模式不额外要求输入确认。

work export/import SHALL 无条件携带完整 Pi package 闭包；不新增 skip-packages 或“导入时重新安装”模式。既有单数 work package inspect SHALL 报 WSNAP-002 的安全包摘要，与复数 work packages 管理命令区分。导入成功保持 stopped，不暗中 apply pending desired 或加载 extension。

#### Scenario: Export and share
- **WHEN** 所有者导出已停止 Work 到不存在的 demo.work
- **THEN** 命令返回完整校验后的 0600 文件和一条结果，不打印包内配置/历史，不自动启动或停止 Work

#### Scenario: Do not overwrite a destination
- **WHEN** output 已存在或在下载期间被其他进程创建
- **THEN** 原文件不变，命令失败并清理其临时文件

#### Scenario: Inspect without login
- **WHEN** 未登录用户检查一个合法包
- **THEN** 完整校验并显示安全摘要及平台依赖概况，exit 0，不发网络请求或执行包

#### Scenario: Import an ordinary Work with only its file
- **WHEN** 接收端已有匹配模型，用户运行 `work import ./first.work --wait`，不提供名称或 bindings
- **THEN** CLI 上传并提交导入，目标 Work 获得不冲突名称，Operation 成功且 Work 保持 stopped

#### Scenario: Export without an output option
- **WHEN** 用户运行 `work export work-abc`，该 Work 名为 `我的项目`，且当前目录不存在 `我的项目.work`
- **THEN** 导出经完整校验后无覆盖地发布为当前目录的 `我的项目.work`

#### Scenario: Explicit output overrides the default name
- **WHEN** 名为 `我的项目` 的 Work 通过 `work export work-abc --output ./saved.backup` 导出
- **THEN** 完整校验后的文件发布为 `./saved.backup`，不改成 Work 名称或追加扩展名

#### Scenario: Default output already exists
- **WHEN** 名为 `我的项目` 的 Work 默认导出时当前目录已有 `我的项目.work`
- **THEN** CLI exit 2，保留已有文件并提示使用 `--output`，不提交 export 或自动选择编号文件名

#### Scenario: Work name lookup fails
- **WHEN** 未指定 `--output`，且 Core 无法返回目标 Work 的有效名称
- **THEN** CLI 返回对应失败，不提交 export，不创建最终输出文件，也不回退为 `<workId>.work`

#### Scenario: Recover after wait timeout
- **WHEN** export 超过 CLI 观察期限但服务端仍在工作
- **THEN** CLI exit 5 保留 snapshotId，用户可以 operation show 后 snapshot download 而无需再 export

#### Scenario: Inspect packages without executing them
- **WHEN** 用户执行 work package inspect demo.work，文件包含 Pi extension/lifecycle scripts
- **THEN** 本地完整验证后显示包数量/安全名称版本，不执行内容、不连接 Core，标明尚未运行验证

#### Scenario: Keep packages in the standard export command
- **WHEN** 用户运行原有 work export/import 命令而没有新增 package 选项
- **THEN** 所有 retained context 的包与依赖自动完整搬迁

## REMOVED Requirements

### Requirement: Log in and persist credentials safely

**Reason**: 账号登录退役。

**Migration**: 直接连接受控 Core，原保存地址可安全承接。

### Requirement: Show identity and perform server-side logout

**Reason**: CLI 账号身份与应用级退出退役。

**Migration**: 使用 status 查看当前 Core，关闭 CLI 停止当前本地访问。

### Requirement: 可信本机命令清理 Desktop 当前平台登录

**Identifier:** CLI-DESKTOP-003

**Reason**: Desktop 没有账号登录状态。

**Migration**: 保留可信本机 open，连接切换释放旧目标派生许可。
