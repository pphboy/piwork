# Tasks

## 1. 将管理功能迁到 Desktop

- [x] 1.1 在托管 Desktop 顶栏接入 Core 设置及真实返回 Works 链接。迁入状态、Runtime、模型、新 Work 默认、能力库、包任务和 About 导航，保持 Work Settings 的独立作用域。用 Desktop 浏览器用例核对深链接、刷新、历史、键盘及 360px 导航。
- [x] 1.2 复用 Console 现有管理功能、明确的 Go 适配路由和上传边界，迁入最新 Skill 文件编辑、Packages 顺序、原任务恢复和模型 Test。用迁移后的浏览器测试覆盖有草稿、失败、未知写入和原 ID 续查。用 Go 路由测试核对精确方法、限额和非通用代理。
- [x] 1.3 接入同一 Desktop 的模型首设和合法管理准入。用浏览器及 Core 状态用例核对 Runtime 未就绪仍可配置、已有模型可选、模型已保存但 Runtime 失败可只续绑定，以及六项真实就绪仅控制首次完成出口。

## 2. 建立私有安装准入与持久所有者

- [x] 2.1 在 Go 存储锁与一致快照预检中实现所有者确定和 v1 到 v2 升级。用 corestore 和进程级 WAL 夹具覆盖新库、可确认旧库、原 ID、升级中断与重试、仅一启用账号但有其他私有资源，以及拒绝时主库、WAL、SHM 与受管资源保持。
- [x] 2.2 将 UI 和 Core 默认改为 IPv4 回环监听，统一 Core HTTP 安装准入并同步 Go/TS HTTP 契约及生成物。用 `make generate` 和 `internal/app`、`coreapp`、`webapp` 的契约与实际端口用例覆盖非回环、跨站、合法客户端、探针、精确代理和 operator / Agent 隔离。
- [x] 2.3 把文件任务的授权从旧登录会话迁到当前准入上下文及 Work 栅栏。用真实 helper 集成用例验证数据原样传输、上下文关闭、提交许可、重试、清理与既有持久记录；同批覆盖快照、日志、包和 Run 观察的合法恢复与拒绝。
- [x] 2.4 维持普通浏览器上下文的 CSRF、容量、暂存及服务端 Cookie 分区。用真实 Core 的两个浏览器上下文验证同一 Service 的应用认证、HTTP/SSE/WebSocket、旧流关闭、应用错误分类、独立 Desktop 来源隔离和无平台凭据转发。

## 3. 客户端切换与交付同步

- [x] 3.1 迁移 CLI、独立 Desktop 和 proxy 的连接及原任务恢复。用 `internal/client`、`internal/cli` 测试验证显式与环境优先级、旧地址承接、Desktop 偏好、无 Core 离线 Inspect、切换后旧内容失效、旧密码/token 未发送以及 `desktop open` 的原实例边界。
- [x] 3.2 在新入口联通后退役账号、登录与退出、旧首管理员路由、ADMIN env 和 `ADMIN_REQUIRED`。移除生产构建中的 Console 外壳、专用资源和原工作区依赖。核对 `make build`、`make build-cli`、`make test`、生成资源清单、帮助以及已退役路由，确认两件宿主制品使用配套 Desktop 资源。
- [x] 3.3 同步 AGENTS 当前开发契约、双语 Docker 手册、Core-only Compose、单机示例、网站生成内容、部署模板与打包清单。说明私有环境、远程受控转发、同版 CLI、旧安装备份和回退。运行 `node scripts/check-docker-quickstart.mjs`、`node --test scripts/check-docker-quickstart.test.mjs` 和 `node scripts/check-repository-docs.mjs`。
- [x] 3.4 按现有增量风格检查整理本变更触达的 TS、JS 和 CSS，使用 Desktop 构建入口同步内嵌资源。比较修整前后的编译输出，复验风格检查和免登录浏览器入口。

## 4. 同版制品集成验收

- [x] 4.1 在 Linux 隔离目录用现有专项验收旧单所有者的日志归档升级、归属冲突拒绝、生产帮助和免登录首设。用既有真实 Engine 与同版制品证据覆盖首设到 Work、受控转发、真实模型回执、文件、已知包任务、快照及重启恢复，并记录本次结果和已有全量失败。仓库的全量 CI 门禁保持独立。
- [x] 4.2 从另一 Linux 客户端验证受控 UI 转发及独立 CLI/Core 路径。核对未获准的同网段客户端无法直连或经转发访问两个业务端口，浏览器直连 Core 与跨站写入被拒绝。验收使用合成值并保留实际网络与业务证据。

## 已执行的专项验证

- Core v1/2 存储专项覆盖原所有者、历史文件任务、提交后中断、已提交 WAL 与其他归属安全拒绝。
- 同一隔离数据目录由真实 Core v1 写入后切换到 v2，验证原所有者、Runtime、Work、Session 和文件内容保留，旧令牌无法访问。含另一主体 Work 的安装在两个监听口启用前即拒绝，数据库文件和该安装的 Docker 资源保持原样。v1 Console 仅供迁移和回归夹具使用，两件宿主制品均只嵌入 Desktop 资源。
- 构建制品经 Chromium 验证普通地址、Core 设置、360px 导航、Skill 响应丢失后只读核对，以及保存模型后仅恢复 Runtime 绑定。
- 更新后的 Desktop 浏览器套件 1743 项通过、2 项按既有条件跳过。`make test`、OpenSpec 严格校验、双语 Docker 材料检查和仓库文档边界检查通过。
- Desktop 的 `test:real-core` 完整执行通过。真实浏览器路径覆盖原 Run 与 Operation 恢复、Agent 生成的图片、文件编辑和 Work 设置 Apply、Service 启停、快照导出导入，以及源 Core 停止后在第二个 Core 恢复原会话和文件链接。
- Linux 隔离安装在真实 Engine 上验证 Work 创建、CLI 和独立 Desktop、文件 helper、Core 包任务续查、日志和 `.work` 下载。两个浏览器通过同一 Service 验证独立 Cookie、SSE 和 WebSocket。Core 显式模型 Test 和实际 Agent SDK 流式 Run 分别通过合成模型端点验证。免登录 CLI 的 Work/Chat、导出检查导入、Service 和 WebDAV 代理专项用例通过。
- 同一 Linux 候选 `0.0.20-42bf5b2f1833-2a536362c171-dirty` 已完成 `make release` 本地打包。在真实隔离 Docker 28.5.2 中分别验证 Docker run 与 Core-only Compose，在网页保存模型、收到实际 Agent SDK 的合成端点流式回复、读取并保存 Work 文件，随后重启 Core 验证原 Work 和文件。分开运行打包二进制的宿主机验收也通过 SDK/MCP、Service Cookie、SSE/WebSocket、文件和快照导出导入、关闭重启。构建修复涉及 Desktop 的编译期契约依赖和 npm 锁文件，浏览器修复涉及 Run 事件、历史图片及文件代理的私有安装请求头。
- 独立 Linux 容器网络中，获准的客户端经受控转发访问 Desktop UI 和原生 CLI。未获准客户端对 UI/Core 两个端口的直连及转发请求均被拒绝。带浏览器请求头的 Core 直连和 UI/Core 跨站写入返回 HTTP 403，Work 列表保持原样。
- `make test-integration` 在主机与隔离 Engine 分别复跑。隔离 Engine 已通过上一轮失败的图片归档迁移、CLI/WebDAV 和 Core 重启恢复。两个 Brain 工作站和两个凭据崩溃恢复用例在原始提交上也失败，另外仍有夹具环境及模型、迁移用例失败。隔离全量运行清单共 528 项，停止前 199 项通过，保留完整验收待办。
- 复验修正了四处测试夹具。旧 Console 显式加载兼容资源并跟随 Desktop 入口，Unix socket 使用短路径，合成模型网关识别独立的会话标题请求，压缩快照按现行格式重新编码。Console 浏览器 292 项和真实 Core 浏览器 9 项通过。真实 Engine 专项通过 Core 崩溃后凭据轮换、模型地址与错误恢复、免登录安装的模型 Test 和实际 Run，以及合法快照的导入恢复和损坏快照的拒绝。长临时目录下的 socket 回归通过。
- 缩短隔离环境的临时路径后，两个真实 Brain 工作站和凭据切换的三个崩溃点均通过。历史升级在原始提交和修复前均报 `AGENT_EXITED`。同步 Core 的迁移授权版本范围后，以相同代码在真实 Engine 验证三项旧历史升至 schema 8、失败回滚和降级拦截，原会话与 Memory 保留。
- 大历史验收已切到私有安装。实际 CLI 读取 1460 条消息、1006 个 Run、7 MiB 结果和图片描述，缺少私有准入或带旧令牌的历史请求被拒绝。压缩包导入和 Core 重启后保留完整结果，原始历史摘要保持一致。独立 Desktop 的真实 CDP 会话创建和删除回归通过。
- `PIWORK_TEST_MODEL_BROWSER=1` 已通过。从托管 Desktop 的 Core 设置创建四个模型，在独立及托管 Desktop 使用真实 SDK 验证 Responses、Messages、同名模型切换及 Thinking，随后完成跨安装冷包往返。当前源码的真实 Desktop 浏览器验收与旧 Console 的 9 项真实 Core 回归也通过。
- Work Settings 的 Core Skill 副本编辑和本地 Skill 目录导入已在私有安装中复跑。实际浏览器保留无关草稿，Apply 后 SDK 读取编辑文件，重启和归档导入后保留内容，本地导入未发布 Core 能力库条目。Service 退出回归按恢复流程等待 Work 汇总状态刷新，连续三次验证 Work 降级及移除后恢复。
- 上一轮 Linux 隔离全量已执行 528 项，其中 516 项通过，6 项按既有条件跳过。其余 6 项已逐项复验通过，覆盖大历史、Service 退出、独立 Desktop CDP、启动采样及两个 Work Settings 浏览器用例。启动采样使用安装了 Python 的验收容器复验。
- 最新 Linux 候选 `0.0.20-42bf5b2f1833-8239fb942125-dirty` 已在隔离工作目录完成本地打包。Docker run、Core-only Compose 和打包宿主程序均在真实 Docker 28.5.2 中复验通过，覆盖免登录模型首设、实际 SDK 回复、文件和重启恢复。打包宿主验收也验证了独立 CLI/Desktop、Service 前缀与 Cookie、SSE/WebSocket、快照和受控转发。
- 真实 npm `pi-subagents` 用例完成安装、复制和 Apply 后，曾在最后等待 Work Stop 时耗尽与夹具初始化共用的 5 分钟期限。用例使用独立总期限复验通过，保留真实注册表、前台与后台 SDK 子任务以及 Stop 回收断言。
- 上一次 Linux 隔离集成清单执行了 528 项，521 项通过，6 项按既有条件跳过。唯一失败是旧版包任务夹具在 SIGKILL 后重启 Core 时一次返回 `RUNTIME_UNAVAILABLE`，导致全量命令失败。当时的变更源码与原始提交各定向复跑三次均通过。该全量结果保留在 `dist/remove-login-apply-fix/final-linux-integration-result.json`。
- 使用已安装 Chromium 复跑当前源码的浏览器套件，Desktop 1743 项通过、2 项按既有条件跳过，旧 Console 292 项通过。
- 本轮按收窄后的 4.1 完成本地验收。Corestore、App 和 Webapp 的 Go 测试通过，覆盖同一所有者的旧日志归档升级及缺来源、不同所有者拒绝。重新构建的 Core/CLI 通过生产帮助核对；Chromium 验证免登录首设、`/login` 返回 404、Works 菜单保留导出日志以及 Core 设置菜单可用。真实 Engine 中的模型回执专项通过。交付及其他既有路径沿用上方已经取得的 Linux 证据。
- 静态维护检查、OpenSpec 严格校验和本轮五个源码文件的增量风格检查通过。全量 CI 门禁继续独立执行，本轮本地验收只执行上述专项。
- 3.4 修整了 Core 设置、Desktop 适配器及相关测试夹具中报出的 13 个 TS、JS 和 CSS 源文件，并用现有构建入口同步 Desktop 内嵌资源。修整前后 152 个编译后的 JS 和声明文件标记一致，621 条 CSS 规则与注释经解析比较一致。`make check-style`、`make check-maintenance`、`make check-generated-ui`、原生构建和免登录首设检查通过。Desktop 相关回归 134 项通过，1 项按既有 Engine 开关跳过。全量集成仍由独立 CI 门禁验收。

## Workflow follow-up

- 后续规格同步或归档前，对照 `redesign-admin-capability-library` 和 `redesign-work-settings` 的有效 delta，确保最新的能力库与 Work 设置行为完整，同时应用本变更对独立 ServeUI 与账号入口的替换。按项目约定处理规格同步和归档。
