# 项目维护选择性导航

先选一个类别，再沿直接消费者扩读；不要默认读取本表全部源文件。需求以当前主 Spec 加未同步的有效 change 为准；`support-bilingual-webui`、`simplify-linux-delivery` 的有效 delta 保留双语及 Linux/统一 HTTP 语义。

## 代码与配置

| 要改什么 / owner | 权威源 / 窄接口 | 直接消费者 / 同步目标 | 最小检查 / Spec |
|---|---|---|---|
| Core 启动与生命周期：`internal/app` | `internal/app/run.go` 的 `parseStartup`、`startupOptions`、`Run`；三参数缺省与校验 | `cmd/piwork-core`；帮助；`scripts/docker-quickstart-content.mjs` 的 `nativeQuickStart`；双语部署 native-quickstart | `go test ./internal/app`，`run_test.go` 默认/显式/重复/旧键/秘密负例；`node scripts/check-docker-quickstart.mjs`；`core-service-startup`、`project-maintainability` delta |
| 构建时镜像默认：distribution | `internal/distribution/defaults.go`；`scripts/native-server-defaults.mjs` 输入身份校验 | `scripts/build-go.sh`、Core 运行依赖；发布候选身份与公开镜像引用 | `go test ./internal/distribution`；`node --test scripts/check-docker-quickstart.test.mjs`；不读取真实环境/凭证、不改已发布 hash |
| Work 配置：coreapp | `internal/coreapp/work_configuration_*.go`、`work_config_validate.go`，Save 与 Apply 分开 | Desktop configuration adapter；Core runtime materialization | `work_config_validate_test.go`；涉及生效范围才运行 `TestNativeWorkConfigurationOrderingScopeAndMixedStateRecovery`（integration，真实 Engine）；`work-configuration` |
| 浏览器/CLI → Core：client | 所属 `internal/client`、`internal/webapp`、`internal/cli` 消费接口 | HTTP/身份边界，不导入 Core 存储实现 | 所属 Go unit；`check-native-boundary.mjs` + `.test.mjs`；真实 Engine 仅相关行为变化时 |
| Core 集成执行与资源 | `scripts/run-core-integration.mjs` 统一入口；`core-integration-plan.mjs` 的实际清单/`parseJobs`/`schedule`；`core-integration-results.mjs` 的事件与完整证据判断；资源声明 `core-integration-resources.json`，未知用例独占；准备和输入身份归 `core-integration-artifacts.mjs` | `make test-integration-go TEST_JOBS=auto\|N` 与已有 PR CI；五包和原 16 项一次执行；`--targets` 只形成 partial；输出只在 dist，不写 OpenSpec。默认准备一次，`--prepared` 按 prepared.json 验证当前源码、有效构建配置（含 go env）、镜像、宿主及 harness hash，再复用宿主并编译本轮测试/夹具，缺失历史 fixture 前置失败 | `node --test scripts/core-integration-*.test.mjs`；`node scripts/run-core-integration.mjs --help`；`core-integration-test-execution` delta；真实完整结果单独核对 |
| 测试后代进程归属 | scripts/core-integration-process.mjs → scripts/integrationprocess 的 Linux subreaper；私有 fd 3 回执，不混入 test2json；wait4/ECHILD 确认全部后代回收 | 仅开发运行器，覆盖 detached/setsid 后代及原退出码；超时/取消或清理未确认不得绿色；不进入宿主发行二进制 | core-integration-process.test.mjs 的真实进程成功/失败/取消、后代 PID 回收与无关哨兵；真实 Core 启动回归 |
| Docker 资源列表观察 | internal/dockerengine/resources.go 的 Runtime.ListContainers；list 是快照，inspect 已确认 404 只表示该 ID 已消失 | Work 恢复/删除、文件与快照 preflight、Package 并发观察；每个存活项继续核对 installation/managed/kind，其他 Engine 错误继续失败 | TestContainerListingRetainsSurvivorsAfterConfirmedRemoval 正/负例、race；真实 Package queue/capacity 场景 |
| 文件取消与 HTTP 连接归属 | coreapp 的 file_http.go / file_execution.go；afterFileCancellation 等待已开始的 I/O 回调完成；fileHTTPWriter.retireCancelledConnection 退役被 deadline 取消的连接 | 文件上传/下载、WebDAV、Stop/Apply/Logout；不复用已取消的连接到其他请求，不更改登录会话或产品期限 | FileCancellation/CancelledConnection 单元与 race；TestNativeCoreWebDAVUploadStopApplyRevocationAndRestart 的真实 Engine/保持连接回归 |
| Core 测试启动夹具 | `scripts/corefixture` 共用真实 `app.RunWithRPCListener`；`coreapp.Options.AgentRPCListener` 由 RPC owner 关闭；`testsupport.LeaseRPCListener` 按数据目录维持逻辑租约，实际 listener 在 Core 内取得 | Go `processFixtureBinary`、Node `buildNativeTestServer`、onboarding；私有 `.fixture.json` 只由 fixture 读取。`PIWORK_TEST_CORE_FIXTURE_BIN` 必须配 SHA256，复用编译结果；产品三参数及默认 7172 不变 | `go test ./internal/app ./internal/testsupport`、Core `TestRPC*`；native-test-server unit、onboarding browser、真实双安装/崩溃接管；Scope ledger 与 `scripts/integrationcleanup` 仅清理本次精确 scope |
| Agent/保留 TS 包 | `apps/agentd/src` 或所属 `packages/{contracts,pi-adapter,pi-package,work-store}` 公共导出 | 按 import 追踪实际调用方，不全读 harness | 所属 workspace build/test:unit；native-boundary；对应 capability |

## 协议与生成

`Makefile generate` 与 `scripts/check-generated.mjs` 中 `generatedChains` 是执行入口和输出清单；不是新的 schema 权威源。`node scripts/check-generated.mjs history|protocol|http|ui` 先快照当前输出，再运行原生成器并比较真实字节；发现陈旧输出以失败退出并保留再生成结果供审阅，**不 reset 用户改动**。`http` 按既有 `make generate` 执行三条链。

| owner / 源 | 消费者 / 输出 | 检查 |
|---|---|---|
| `internal/workhistory/*.sql`（保留 v4/v5/v6 与当前格式） | `packages/work-store/src/*schema*.ts`、Go `*-objects.json` | `node scripts/check-generated.mjs history`；work-store unit 与 `go test ./internal/workhistory` |
| `proto/agent.proto`、`work-services.proto` | `internal/rpc/{agentv1,servicesv1}`、descriptor、contracts generated TS | `node scripts/check-generated.mjs protocol`；`go test ./internal/rpc/...`、contracts wire tests |
| HTTP 冻结基座 `internal/contracts/schemas.json` 加 `packages/contracts/src` 当前公开 schemas | `scripts/generate-http-contracts.mjs` 合并；DTO、schema、golden、history limits、SDK model catalog | `make check-generated`；`go test ./internal/contracts` 与 contracts unit；不能只手修输出；schemas.json 同时含冻结基座/生成追加，不称单一可编辑源 |
| Desktop、Core 设置和 ui-shared | Desktop 的 `scripts/copy-static.mjs` 与 `scripts/sync-desktop-assets.mjs` → `internal/desktopassets/static` | `make check-generated-ui`，重建两个宿主 |

## 文档与部署

只修文案时从目标双语段落和对应命令源读取，不要求全仓、完整模型或 Docker 真实集成。

| owner / 源 | 消费者 | 检查 / Spec |
|---|---|---|
| `scripts/docker-quickstart-content.mjs` 的 `nativeQuickStart` / `quickStart` / `singleHostReadme` | `deploy/docker/README{,.zh-CN}.md`、`examples/single-host`、Compose；外部官网需单独授权 | `node scripts/check-docker-quickstart.mjs` + `.test.mjs`，命令语法/双语/默认值/发行身份；`repository-documentation-governance` 有效 Linux delta |
| 既有 README / 使用说明的真实本地链接 | 中英入口互链、产品随包 Markdown 的所属使用者 | `node scripts/check-repository-docs.mjs` + `.test.mjs`（缺失链接/anchor/冻结字节负例）；README 不回填教程 |

## WebUI（仅 UI 任务展开）

从根目录按 AGENTS.md 的 Desktop 命令运行。`test:unit` 选择直接契约，`test:browser -- <范围>` 可选 settings、navigation、controls、works、files、chat、services、transfers、shell 或某个浏览器测试文件的基名。反馈与恢复按功能拆在 `test/feedback-*.test.ts`、`test/recovery-*.test.ts`，导航准备复用 `test/work-navigation.ts`。按用例的主要风险归组，新增依赖 Work 入口的文件同步登记 `scripts/run-tests.mjs` 的实际导航前提。基础 Work 失败仅拦截其消费者。整文件前提登记在 `routes`；同文件的跨功能前提登记在 `mixed`，仅在用到该入口的测试声明上指定 `requiresNavigation`。受阻项随入口失败报告，独立用例继续。选择 `work-entry` 可核对全部入口。当前源文件决定清单，移除测试时同步清理组名。

Desktop 聊天选项由 `adapter.ts` 核验契约 5，分页历史与轻量响应独立确认，`history-projection.ts` 负责快照和实时来源合并。缺少能力不回退整份历史。优先跑 `test:unit` 中的 history、paged-message、compatible-thinking 与会话直接测试，实际发送、恢复和命令面板按影响选 `test:browser -- chat` 或文件名。


| 要改什么 / 状态 owner | 接口与共享源 | 直接消费者 / 测试 |
|---|---|---|
| 托管入口与管理授权 | `internal/webapp/private.go`、`core_settings.go`、`internal/cli/user_desktop.go`、Desktop 的 `settings-navigation.ts` 和 `entry.ts` | `internal/webapp`、`private-entry.mjs`、onboarding 与授权测试 |
| 提交态风格与PR验证 | `scripts/check-source-style.mjs --base <commit-ref>`；`.github/workflows/pr4-webui-verification.yml`仅PR4公开同仓分支 | clean Git提交负例在`check-source-style.test.mjs`；显式base同时决定文件与旧内容，默认dirty保留；CI运行完整既有suite，实际runner结果/skip归所属Change，不把配置当执行证据 |
| 生成清单与模板执行依赖 | `check-generated.mjs` 的protocol精确expectedFiles；`check-ui-language.mjs` 的scanSourceTokens供boundary/style消费 | overwrite-only及真实generator负例证明旧文件被拒绝且不删除；template表达式递归令literal边/循环可见，data不当代码、保留offset；nonliteral import不解析，变更生成根/固定输入须同步声明 |
| 原位反馈；业务状态仍属发起 feature | `apps/ui-shared/feedback-primitives.js` 与 `controls.css` 提供共用图标、等待与控件外观；Desktop `src/control-feedback.ts` 的 `ControlFeedback` 提供原控件反馈，`action-state.ts` 与 `core-settings/action-state.ts` 各自记录动作状态，Core 设置的 `feedback-policy.ts` 区分需保留的恢复 | 两端 app 装配，设置与首设保留原表单/步骤恢复；`feedback-controls.test.ts`、`test/core-settings/feedback-policy.test.mjs` 与 settings/onboarding 浏览器组；UIL-NOTICE-001；不恢复浮动 Notice/Toast，收起或短提示结束不解锁、不重放 |
| Desktop 会话/默认 Core 偏好反馈 | `src/app.ts` 的 `startupSessionVisible`、`defaultCorePreferences` 与相应表单/控件；原读取与写锁在 adapter | `local-auth.test.ts`、`preferences.test.ts`；真实会话契约见 `session-adapter.test.ts`（未知登录不重放、畸形会话不当作已退出）；不把会话恢复当登录重放 |
| Desktop 默认Core偏好读取与写锁 | adapter `preferenceRevision` / `preferenceConfirmedRevision` / `sessionReadRevision` 只读代次；`loadPreferences` 用共享 readWithDeadline 包住GET；private preferenceRequest及savePreferences仍唯一拥有真实读取/写入 | `preferences-adapter.test.ts` 直接真实adapter测试有界读取、保留已确认默认、身份取消不清新读取、未知写不重放；区别于既有Playwright `preferences.test.ts`。不将该功能误当CoreRuntime配置 |
| 图标/等待外观；不合并业务 ActionState | `apps/ui-shared/feedback-primitives.js`、`controls.css`、`tokens.css` | 两端 `pending.ts` 及 copy-static；各自 action-state tests、browser几何；UIL-PENDING-001 / UIL-V13-CHROME-001 |
| 导出业务推进：ExportFlows | Desktop `src/export-flow.ts` / `export-admission.ts`，`ExportPort` | adapter 窄端口；`export-flow.test.ts` / `export-admission.test.ts`；DUL-009 / DWUI-009；真实导入导出不能由单测代替 |
| 共用右栏与导出布局（无业务写入） | `src/work-inspector.ts` 的 `inspectorPanel`、`public/work-inspector.css` 与 `src/overlay-role.ts` 的 `isTaskInspector`；`src/export-panel.ts` 的只读模型和 `renderExportPanel` / `renderExportRecoveryPanel` / `renderLogExportPanel` | app 装配工作信息、操作记录、原任务与两类导出；`export-presentation.test.ts`、`a1-shared-rail.test.ts`、`feedback-export.test.ts`、`feedback-log-export.test.ts`；不在展示层协调提交、观察或下载 |
| 导出手动保存控制 | Desktop `src/export-panel-controls.ts` 的 `ExportFilePort` / `saveExportFile`，6个具名成员 | app原 snapshot/transfer recheck；`export-panel-controls.test.ts` 直接测试相同对象/过期/原ID/identity epoch；不新增全adapter依赖 |
| Work Header / Service Toolbar / scope | Desktop `src/work-chrome.ts` 的 `MenuContext` → `menuCommands`，`WorkHeaderInput` → `workHeaderModel`，显式work/service事实 → `serviceToolbarModel`；原control/operation只读事实 → `workHeaderStatusPresentation`（0 import，不修改任务或锁） | app装配、workspace-layout；`work-chrome.test.ts` 直接测试及 browser；DUL-NAVSCOPE-001 / WMB-003 |
| Chat 输入框展示 | Desktop `src/composer-layout.ts` 的 `composerEditorGeometry` 返回高度/overflow；`composerMatchesConsumedDraft` 仅比较原 draftKey/文本与只读编辑器快照；0 import，不持草稿 | app按当前draftKey持本地展开状态；原命令所有者只在确认后同步仍匹配的编辑器，既有提交/图片/模型/未知锁所有者不变；`composer-layout.test.ts` 直接测试，feedback/recovery浏览器保留新草稿、Escape、未知不重放与窄屏几何 |
| Import 已确认但发布读回失败 | `src/operation-feedback.ts` 的 `ImportReadbackOwner` / `importReadbackRecovered`，按原身份、代次、Operation、Work 与 kind 核对 | app 用原 Operation、Work 和 Works 的新确认判断能否清除关联刷新失败；无请求或写锁，不扫描历史，不把 succeeded 当 Work ready |
| Chat Run展示及原观察证据 | `src/chat-run-feedback.ts` 中 `ChatRunFeedback` / `ChatRunTarget` / `RunFeedbackFacts` / `RunFeedbackObservations`，仅依赖 Run 类型 | app 只登记明确 UI acceptance，并在所属会话展示问题；adapter 拥有真实观察，`getRunFeedback` / `forgetRunFeedback` 查询/退役投影，经过原 Work/Session/Run 验证后才记录确认 revision；`chat-run-feedback.test.ts` / `chat-run-observation-adapter.test.ts` 直接测试，重连清 error 不算确认、历史不广播、unknown 不重发 prompt |
| 原 Chat submission 确认后的展示移交 | `src/chat-submission-feedback.ts` 的只读 `OriginalChatSubmission` / `acceptedChatSubmissionOwns`；0运行依赖，仅ActionRecord类型依赖 | app在current identity/record guard后用原key/work/session与accepted receipt精确移交；`chat-submission-feedback.test.ts`直接验证错误key/session、其他unknown不变；不是重发prompt或解锁其他操作 |
| 首读与后台读取异常：状态、Works、Service、About | adapter 持有请求、截止时间与来源；`src/app.ts` 按连接控件、Works/Work、Service 及 About 各自的资源状态表达错误与恢复 | `feedback-shell.test.ts`、`feedback-works.test.ts`、`feedback-services.test.ts`；不将旧缓存当作新确认，不重挂 iframe，也不创建全局任务中心 |
| Work 配置读取与 Save 读回 | `src/settings-read-feedback.ts` 的 `SettingsSaveReadback` / `configurationReadAllowsApply` / `settingsStatus` / `settingsApplyFailureResolved` | `read-feedback.test.ts` 验证原 Save 匹配 GET 才清除刷新失败、配置读取失败阻止 Apply；app `catalogFeedback` 保留现有目录读取的所属恢复，不改变 Save/Apply/安装协议 |
| 目录 / 文件预览读取反馈 | app 的目录和预览状态；`src/file-read-feedback.ts` 的 `fileReadContextCurrent` 校验原身份、视图、选择及路径 | `file-read-feedback.test.ts` 核对视图归属，`file-directory-deadline.test.ts` 验证 adapter 读取预算；逐路径结果及原位短反馈走 `feedback-files.test.ts`；不以展示状态替代文件写锁 |
| 文件动作目标与当前表格选择 | `src/file-results.ts` 的纯 `fileActionResource` / `confirmedDirectorySelection`，分别由app actionIntent/Files table消费 | `file-results.test.ts`验证Save/dirty-save仅取原editorPath、其他动作沿旧fallback；当前表格只有成功确认且非loading/error的目录才按可见行收敛选择，原结果ledger/未知锁独立保留；不更改PUT路径；adapter.saveFile的frontend-only versionReadback由真实version/匹配GET确认，app不得以本地化message判定，file-preview-adapter直接EN/ZH回归 |
| Works 失败原始归属 / Work 专属 Alert | Desktop adapter `listWorks` 的局部捕获与 `readFailureResource` 保留错误来源；app 的 `currentWorkReadFailure` / `workReadAlertMarkup` 承接专属局部例外 | `read-failure-origin.test.ts` 核对真实读取来源和身份；`work-read-alert.test.ts` 核对 DWUI-WORK-READ-ALERT-001 居中 Alert、所属 Work 的更多菜单及安全恢复，不按错误码全局拦截 |
| Logs / Run和Service cleanup有界读取 | Desktop adapter `readLogs` / `loadTemporaryCleanups` 原GET路由与共享deadline | `diagnostic-read-deadline.test.ts` 直接真实adapter验证headers/body预算、旧诊断保留、显式GET重试；不创建后台业务操作或改变cleanup协议 |
| 原导出任务与手动回看 | Work 的 `src/export-flow.ts` / `ExportFlows` 与管理员日志的 adapter 状态分别持有原任务；app 打开同一检查器中的所属视图 | `feedback-export.test.ts` / `feedback-log-export.test.ts` 核对同一原任务回看、身份保护及原文件下载；`confirmDelivery` 只按原 flow/snapshot/transfer/identity 的浏览器交付回执清展示失败，不证明物理落盘 |
| Desktop Requests / 图像草稿 | adapter.ts 的 `requestPageReads` / `loadRequests` 按 Work+Service 去重；`images.ts` 的窄 decoder / identity 草稿接口 | `request-list-adapter.test.ts` / `image-drafts.test.ts` 直接测试；Requests 读回与消息结果独立，晚图像结果不 consume 新草稿；DWUI-V13-STATE-001 |
| 首设和模型管理 | `src/core-settings/quick-setup.ts`、`quick-setup-port.ts`、`model-management.ts`、`model-port.ts` | `test/core-settings/`、`onboarding.test.ts` 与 `private-entry.mjs` 核对未知锁、Key 清理、显式 Test 和真实保存 |
| Core 设置的状态与恢复 | `src/core-settings/` 下的 `action-state.ts`、`page-read-state.ts`、`dialog-recovery.ts`、`view-scope.ts`、`feedback-policy.ts` 与 `adapter.ts` | 同名模块契约和设置浏览器组，核对身份、原对象与晚结果 |

共享 JS 在构建时复制为原生 flat browser module；声明文件不是第二份实现。`check-webui-boundaries.mjs` 复用 ui-language 轻量词法扫描构建真实 import/export/字面量 dynamic import 图，检查共享→feature、feature→入口、跨应用与循环（包括 flat shared 映射）；不能证明动态非字面量加载、跨 owner 写入或接口内聚，后者必须结合类型/人工审查。单元须直接 import，不使用入口源码抽取/VM。

## 选择执行入口与风格

- `make check-maintenance` 聚合现有 native、WebUI依赖、docs、quickstart、i18n；纯文档可只选两项 docs，不默认运行全部。
- `make check-style` 只检查相对 HEAD 触达的 Go/TS/JS/CSS；Go 用 gofmt，TS/JS/CSS 使用空格缩进、无尾空格、末尾换行，新增 TS/JS 独立语句不压在同一行。保留未改的历史格式，不强制全仓重排；模板文字不是语句。可显式传文件给 `node scripts/check-source-style.mjs`。风格不是模块质量的替代。
- 规则负例由 `node --test scripts/*.test.mjs` 接入既有 `make test`。检查存在不等于执行；报告通过/失败/未执行，真实 Docker/Core 需求单列。
