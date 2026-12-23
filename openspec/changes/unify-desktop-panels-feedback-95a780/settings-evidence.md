# 托管 Settings / Quick Setup 核对记录

本分工覆盖 1.1/1.2 的管理与首设入口、2.3 的管理与首设子窗及 4.3。生产入口为 Core 托管的安装首设 `/#/core/setup`，及工作台账户菜单 Settings → `/#/core/runtime`；后者共用 Desktop 导航，转到 Models、Library 和 Default Work。独立 CLI 的 Work Settings 是另一入口，不复用下列管理实现。以 `apps/desktop-webui/src/core-settings/`（下表路径相对该目录）及 `apps/desktop-webui/public/core-settings.css` 为核查源，实际浏览器从隔离 Core 的 HTTP 入口加载嵌入资源。

## 生产弹层入口

| 触发路径 | 角色、头尾和关闭条件 | 状态来源 / 验证范围 |
| --- | --- | --- |
| Workbench 账户菜单 → Settings；Quick Setup 菜单、语言 | 导航菜单 / 语言选择，不改居中窗；沿用焦点与关闭 | `app.ts` 的挂载、账户菜单与语言选择，`onboarding.test.ts` 实测键盘进入 Settings、首设菜单在宽窄屏不挤走 Workbench；语言切换未在本分工复测 |
| Settings → Models → Add Model | 原生编辑 Dialog、标题和表单操作（Cancel/Save），保留忙碌与未保存确认，不加同义 X | `model-management.ts`；`a1-model-dialog-browser.test.ts` 在窄屏键盘实测，含输入保护与明确发送边界 |
| Models 中新增/编辑表单 → Test，或查看已有测试 | 原生只读 Dialog，仅具名头部关闭，零底栏；请求结果仍可从表单查看 | `openModelTestDialog`、`ModelManagement` 测试结果；模型单元及浏览器实测晚到结果不跨模型，Settings 版视觉几何未逐屏另测 |
| 模型详情 → Enable/Disable/Delete | `confirmModelAction` 原生确认窗，只保留 Cancel/确认；安全默认焦点，危险目标固定 | hosted browser 实测确认、取消与原模型；非逐条宽窄复验 |
| Library → Skill/Package 对象菜单 → Information | 菜单为锚定 Menu；信息原生只读 Dialog，仅具名头部关闭，零底栏 | `renderLibraryMenus`、`openLibraryInfo`（`app.ts`）；同一模板的 Skill 路径在 1440×900 浅色及 360×420 深色实测，检查菜单键盘、仅打开一个原生 Dialog、短屏无横溢、唯一关闭目标至少 44×44 CSS px；Package 同模板代码核对 |
| Library → 新增/更新 Skill 或 Package | `uploadChooser` 原生表单 Dialog，保留 Cancel/提交、校验、预检及忙碌保护；支持的目录/ZIP 与 Git/npm 来源仍遵循原规则 | `ActionState`、预检和 adapter 保存的原 Package intent；定向 adapter 契约测试，未逐来源做真实上传/安装 |
| Library → 对象菜单 → Enable/Disable/Remove | `catalogActionDialog` 原生确认窗；单一取消入口，删对象时保留名称匹配，当前操作完成前不可关闭 | hosted browser 实测 Disable Skill：驳回后 Cancel、Details 恢复原对象且不重发；再次显式确认才写入。写入确认后模拟列表失败，Retry 仅 GET；Package、Remove 输入及 `DEFAULT_REFERENCE` 分支代码/契约核对 |
| Library → Skill 文件 → 切换/离开/重新载入 | `requestSkillLeave` / `confirmReloadFile` 原生确认窗，按草稿或未知状态保留继续编辑、丢弃、保存或读取核对 | `SkillEditor` 的文件路径、版本和草稿，不由通知宿主管理；单元/adapter 契约，未逐屏实测 |
| Runtime / Default Work / Library 引用旅程 → 放弃草稿、Defaults 冲突检查、AGENTS.md 导入替换 | `confirmDiscard`、`reviewDefaultConflicts` 与 `importAgents` 原生确认/决策窗，保留原真实操作与草稿，不加同义关闭 | 草稿、冲突字段、引用对象状态；hosted Workbench 离开保护及 Core Defaults 保存/导入浏览器测试通过；冲突各分支未逐屏测 |
| Quick Setup → Test / Leave / Choose saved model | `quick-setup.ts`：Test 只读，仅具名关闭；Leave 与 Choose 保留表单决定和安全默认焦点，不合并为同一角色 | hosted browser 测 1440×900 和 360×320、浅/深模式；同一 Dialog 框体与 Desktop 对照，单行宽屏头高 44px。短屏以替换的长中文标题/长正文验证换行/内部滚动；测试关闭、晚响应以及留在编辑时保留密钥草稿，未发送实际模型测试 |

## 原发送点与当前归属

| 原装配/发送者 | 当前唯一说明与安全下一步 |
| --- | --- |
| `app.ts` 的 `NoticeStore`/`createNoticeHost`、页面/模态 region 定位、`resultFeedback`、`showToast`、`ActionState` 投影、page-read 通知清理 | 删除管理域宿主、声明、发布与避让；不移动到另一浮层。独立启动 CSS 恢复仍属于启动可用性，不是业务结果。慢请求提示归发起控件/同一内容区。管理 DOM 使用 `data-console-action-status`，避免外层 Desktop 在渲染时清理子树记录。 |
| `showError`、page/health read、状态检查和连接回退 | 页面 `PageReadState`、Runtime 状态或可用性反馈拥有错误；相同传输问题只显示一个 Retry，不合并独立请求错误，成功读取不额外播报。Session 变更与迟到响应按现有 guard 退役。 |
| `confirmedMutation`/`refreshConfirmed`、Runtime Save、修改默认模型、库启用/禁用/删除及 Skill 上传后读取 | 持久结果与读回结果分开。失败在目的页说明已确认的变更和未确认的列表/状态，由同身份、同页、同 `ActionRecord` 的 Retry GET 恢复；不会重放写入。普通成功以当前对象/状态为准。 |
| 库表单校验和提交结果、操作轮询、Package 提交接受 | 开窗时原表单承载错误；关窗后在该页 `Details` 找回原确认（不重新提交），未知 Skill 上传只回原对象读取；Package 仅允许按现有明确流程恢复同一 idempotency intent，预检中断不自动重传。已接受的任务与轮询中断留在原 Operation 详情和恢复观察入口。 |
| Defaults 保存、导入失败/完成、冲突与包数量限制 | 成功由草稿/保存状态确认；导入失败与冲突在对应 Defaults 页面；包限制回原选择区。未知写与显式读回仍由原配置对象保有。 |
| Skill 文件保存/读回/切换，以及操作 ID 的 `showToast`/剪贴板异常 | 编辑器显示原文件与核对结果；复制的短反馈和错误回 Copy 控件附近，可显式再复制，不重绘或浮出全局通知。 |
| `ModelManagement` 发布和清理通知：列表/详情读、保存与启停/删除、Test | 模型表单、详情/目录和原测试窗/入口拥有结果。已确认新增仅凭返回的原 ID 读回；未收到确认时同名/同模型不能替代确认。密钥不进入反馈或跨视图结果。 |
| Quick Setup 的阶段 `announce`、目录失败、准备读取/状态更新、模型测试 | 模型表单、目录与准备状态正文承载结果；读回与测试保持原目标，未确认不自动重复写；准备中断只读刷新，原有失败组件仍可单独查看。 |

## 已执行检查和限制

- 基于 `d663cd79307b5d07790a85bf7ada34d229e2a8b1`，在隔离 checkout 复制本分工源码与测试；TypeScript 生产/测试编译、浏览器资源构建、静态资源复制及 Tailwind 编译通过。仅在该 checkout 同步到 Go 嵌入目录并构建 `scripts/corefixture` 托管夹具，未改共享工作树的生成资源。
- `node --test test/core-settings/*.test.mjs dist/test/a1-model-management.test.js`：134/134 通过。`PIWORK_TEST_UNIFIED_BIN=<隔离夹具> node --test dist/test/{a1-model-dialog-browser,onboarding,a1-core-defaults}.test.js`：Chromium 14/14 通过。`check-ui-language.mjs`、`check-webui-boundaries.mjs`、增量 `check-source-style.mjs` 和 `git diff --check` 通过。
- 这是托管验证夹具，不是已集成发布构建。部分 API 由 Playwright 注入响应来验证目标、请求数、可见反馈与迟到处理；不代表真实的远端模型、第三方包、实际安装或生产数据写入验证。无本分工独立前后截图、全量宽窄覆盖或完整双语浏览器验收；CLI、全局通知剥离、三张对照片及正式集成由后续处理。`test/feedback-settings.test.ts` 中仍有 **Work** Settings 的旧通知断言，非本分工范围。
