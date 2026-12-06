# Spec Delta

## MODIFIED Requirements

### Requirement: 随原生程序提供既有浏览器界面

**Identifier:** NATIVE-003

统一服务端 SHALL 内嵌管理界面、工作台、引导及其全部资源，并携带同版非敏感 Agent/helper 默认引用；Agent 引用 SHALL 与本二进制的发行元数据绑定，是程序默认值，不依赖用户手填、镜像选择或高级覆盖。从任意工作目录运行不要求旁置 WebUI、发行配置文件或源码。复用页面 SHALL 满足既有 desktop-ui-language/ui-language、任务反馈与组件选型约束，不以整合为由裁减 Work、Chat、Files、Service、配置、包和迁移能力。

托管页面 SHALL 使用稳定安装所有者并按普通浏览器上下文隔离暂存和 Service Cookie，托管 Service 的同源路径入口、可信应用边界、服务端响应 Cookie 分区及脚本 Cookie 限制遵守 browser-service-access；完整工作台不代表独立 origin 隔离或任意根路径网页的透明兼容。管理区和工作台共用应用入口，页面关闭不影响 Core。独立 piwork-cli desktop SHALL 继续内嵌自己的资源，普通地址自动建立浏览器会话，通过已获准的 Core 连接使用；遵守 desktop-webui 取消 Access 门禁后的初始化、注销和恢复契约，Service origin 隔离及连接恢复保持。平台凭据不得交给页面或 Service。

#### Scenario: 从任意工作目录打开 Desktop
- **WHEN** 在无源码/静态目录的位置启动统一程序
- **THEN** 同一 Desktop 的首次配置、Core 设置和工作台资源均可加载，无需独立 Console 或前端开发服务器

#### Scenario: Agent 默认值随发行交付
- **WHEN** 原生二进制或统一 Docker 镜像从空安装创建 CoreRuntime
- **THEN** 保存后的 Agent 引用与该制品内嵌的同版发行元数据一致；无旁置引用文件、Agent 启动覆盖参数或网页镜像输入步骤

#### Scenario: CLI 本机模式继续可用
- **WHEN** 用户从任意目录运行原生 piwork-cli desktop
- **THEN** 本机普通地址可直接进入有效连接，资源及已配置 Core 的 Work/Service/Files/Chat/Settings 继续可用，恢复不要求启动授权链接

#### Scenario: Console 独立退出
- **WHEN** 管理员关闭浏览器管理页面
- **THEN** Core、Work 和已接受 Operation 继续，只有显式停止统一进程才执行 Core 关闭流程

#### Scenario: 无代理配置访问 Service
- **WHEN** 用户通过私有入口在桌面 Chrome 或 Edge 中打开 Desktop，预览服务并打开独立应用标签页
- **THEN** 浏览器经已授权的 UI 入口交互，受支持应用的认证、SSE、WebSocket 和受限嵌入回退可用；托管模式按 browser-service-access 明确同源信任、路径前缀和脚本 Cookie 限制，CLI 本机模式保持原行为

### Requirement: 发布产物与运行文档不再依赖旧平台实现

**Identifier:** NATIVE-007

最终发布与默认启动入口 SHALL 只使用 Go 平台程序，默认 Linux 服务端使用 NATIVE-001 的统一程序，并核对单一 Desktop 内嵌资源及发行默认引用；被替换的 TS Core、用户 CLI、Desktop/Console 服务端、Service MCP 服务端、旧文件/快照/包 helper 以及仅供它们使用的生产依赖 SHALL 从当前源码与构建入口移除，不能以包装器、备用后端或静默 fallback 留存。保留的生产 TS SHALL 限于完整 pi-agentd harness 及其可证明必要的依赖、复用浏览器 UI；开发或测试工具可继续使用 TS/JS，但不得作为独立 TS 平台服务交付。

最终构建与发布 SHALL 提供可核对的 TS 保留模块/依赖及其消费者清单，以及统一服务端、独立用户 CLI 和四种镜像内 Go 程序的构建身份。核验 SHALL 同时检查源码 import graph、构建/发布入口、镜像内容/入口及实际进程；不能仅以宿主 PATH 无 Node 判断迁移完成。共享 TS 包 SHALL 裁剪仅供平台准备、上传、归档或旧后端使用的生产代码，同时保留 harness 的 RPC、Session/Run/history 和包加载依赖。

发布包 SHALL 提供版本、校验摘要、程序及配套镜像的构建标识；文档 SHALL 区分宿主运行依赖、开发构建依赖和镜像内依赖。当前部署、诊断和验收命令 SHALL 使用实际 Go 入口。历史资料可保留，但 SHALL 标明其适用实现，不能作为当前 Go 验收通过的证据。

#### Scenario: 脱离源码运行发布包
- **WHEN** 发布程序被拷贝到没有仓库、npm workspace 和旧 dist 的机器或受控验收环境
- **THEN** 用户可以按当前文档启动并使用平台，版本和校验信息对应本次构建，后台没有旧 TS 平台进程

#### Scenario: 删除旧实现后的完整构建
- **WHEN** 旧平台源码和入口已从当前树移除，从干净检出构建并执行验收
- **THEN** Go 程序、保留的浏览器和 Agent 镜像均可重建，测试不借旧 Core/CLI 作为最终被测系统

#### Scenario: 不自动接管开发安装
- **WHEN** 用户将 Go 程序指向旧 TS 数据目录，或同一 Docker Engine 上仍有旧开发资源
- **THEN** 不支持的目录被明确拒绝；新安装只处理自身身份资源，不删除旧目录、容器或卷

#### Scenario: 源码与镜像内平台程序一致
- **WHEN** 核对最终源码、npm 依赖、所有实际交付的 Go 程序构建身份、Agent/helper 镜像和实际执行进程
- **THEN** 完整 TS harness 及浏览器的依赖与保留清单一致，独立平台程序全部为 Go，没有旧 TS helper/dist/shebang 或未登记 TS 服务端

#### Scenario: 镜像内 Pi 生态继续可用
- **WHEN** 在没有宿主解释器的环境中运行发布平台，并通过真实 harness 执行模型工具、包安装及 Pi 子代理
- **THEN** 宿主只运行 Go 平台程序，镜像内 Node/npm 服务于登记的 harness/Pi 包；Go MCP 与 Go package-helper 仍实际执行，不以生态依赖为理由回退旧 TS 平台程序

### Requirement: 以两个 Linux 原生程序交付平台入口

**Identifier:** NATIVE-001

系统 SHALL 仅为 Linux 交付 `piwork-core` 和 `piwork-cli` 两个宿主程序，当前发行目标沿用 linux/amd64。Core 无子命令启动完整 Core、管理页面、工作台和首次引导；只提供 core-service-startup 规定的三项运行配置及帮助/版本查询。系统 SHALL 删除 piwork-serve、piwork 别名、独立 piwork-console、serve 子命令和旧 Core 管理命令，不提供转发壳或兼容解析。

piwork-cli SHALL 继续提供默认 Desktop、用户命令、proxy、私有连接和既有非登录命令输出/退出契约，可连接本机或远程 Core；不启动、停止或配置 Core 进程。operator 身份、凭证和受保护管理 API SHALL 保留，用户客户端不读取 operator 凭证。浏览器访问不受原生 Linux 平台边界限制，Windows 浏览器仍可访问 Linux Core。

正常运行 SHALL 不依赖宿主 Node、npm、Python、Go、Docker CLI 或 openssl；系统 CA、可写私有数据目录、网络及 Linux 本机 Docker Engine 属于设施。浏览器打开器可选，不可用时输出 HTTP URL 并保持运行。

同一 Core 进程 SHALL 启动独立 UI 与 Core HTTP 服务；浏览器只连接 UI，ControlPlane 后端和原生客户端通过实际 Core HTTP 调用。端口、远程连接和关闭遵守 core-service-startup。

#### Scenario: 两个宿主产物
- **WHEN** 从干净源码执行 make build，或在带旧构建残留的工作区重复执行
- **THEN** 宿主输出目录最终只有 piwork-core、piwork-cli，无旧别名、Console 或 helper

#### Scenario: 无工具宿主启动
- **WHEN** Linux 机器仅有发行程序及必要设施，从任意工作目录启动 piwork-core
- **THEN** 一次启动提供完整网页引导和工作台，无旁置资源或第二宿主进程依赖

#### Scenario: 外部客户端
- **WHEN** Linux CLI 指定远程 Core HTTP 地址，或 Windows 浏览器访问服务器 UI
- **THEN** 分别经受控私有入口连接 Core 或使用 UI，不要求客户端部署 Core/Docker，不宣称 Windows 原生程序受支持

#### Scenario: 旧命令退出支持
- **WHEN** 用户查看新发行清单或给 piwork-core 传入 serve、status、admin、config、skills、packages、operation、login 或 chat
- **THEN** 清单没有旧程序，退役子命令被无副作用拒绝；operator 后端机制仍存在
