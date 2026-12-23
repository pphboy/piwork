# Desktop 弹层与原位反馈核对

对照固定基线 `d663cd79307b5d07790a85bf7ada34d229e2a8b1`，覆盖 Desktop 原生 `app.ts` 的 `openModal`、`modalMarkup`、`openModal(action)`、选择器/来源返回、运行状态触发及异步兜底；React 入口核对 `src/ui/{stop-confirmation,command-palette,command-menu,account-menu}.tsx` 和 `sync*` 挂载点。角色以当前 `overlay-role.ts`、`nonmodalDialog` 和真实模板为准。两类导出、记录、原任务和旧快照的独立验证见 [rail-evidence.md](rail-evidence.md)，托管 Settings／首设见 [settings-evidence.md](settings-evidence.md)；两处早期记录中提及的临时通知避让/旧 Work Settings 断言不再是当前实现。

以下的「实测」指 Chromium 加载 Desktop 构建资产、使用合成 HTTP/Playwright 夹具，未注明尺寸的用例仅执行原视窗；「审计」仅为源码控制流与样式检查。源位置相对 `apps/desktop-webui/`。

## 入口、角色及安全去处

| 生产触发（含动态入口） | 处理、状态所有者与回来路径 | Chromium 范围 |
| --- | --- | --- |
| Work 行／页头 → 信息；无可见 Work → Works 待处理任务；当前 Work 的任务、服务/包/Apply、Import 原任务、操作记录或以前的导出；管理员账户日志 | 信息沿用 `work-inspector.ts`；Works 的待处理为原身份的非模态 Drawer，首读失败、重试和查找原任务取自 `operationRecords`，不另开全局任务中心。记录、原任务、旧快照和两导出迁入共享右栏，历史失败、精确 ID 与只读核对保留；入口从上下层回来。适用状态和自动交付细节见 [rail-evidence.md](rail-evidence.md)。 | 任务、信息及待处理恢复 `feedback-works`；360/1440 长 ID、reduced motion、创建受理、无 Work 与列表失败。双尺寸右栏和真实宿主范围参见独立证据。 |
| Works → 新建（含 Advanced、AGENTS.md 本地读）；Work 行／页头 → 删除；Stop、Stop and export，含运行态与危险操作旁路 | 迁移普通窗头尾到共享 `desktop-dialog-*`。新建/删除保留真实取消和提交；名称冲突只在对应输入，未知保留原意图。React Stop 保留默认取消焦点、不允许遮罩误提交；未受理失败在原可滚动正文，不插入 footer。已受理由 Work 状态和原任务承接。 | `feedback-works` 的 1440/en、360/zh-CN Create 等待控件不动和长拒绝；新 `rejected Stop` 在 360×400 实测几何、唯一错误和取消不重放；`operations-v6` 在 360×320 实测 React Stop 长正文、键盘、遮罩，另测原生同框 1440/360；短屏 Delete 见 `recovery-import`。 |
| Works 或未登录的独立入口 → Import；文件选择、更换、放弃清理、登录后继续；进一步打开原任务、完成后打开或显式启动 | Import 保留原生表单与状态 Dialog，而不是右栏。包格式、隐私/绑定事实与可信传输数字取自 Adapter；清理记录在本 Dialog 显示（背景同一条不再渲染）；名称冲突在字段，已改名则解释被拒绝的原值。提交或未知只看原 transfer/Operation，关闭或身份变化不能复活旧 nonce，详情才打开右栏。 | `recovery-import`：普通视窗 R4/R5、拒绝/空名称再提交、收起恢复、未知锁、晚 XHR 和原请求数；短屏场景 360px；未在此分工执行真实包。 |
| Work Settings → Skills 编辑器、Skill 行菜单 → 已载入/可见信息、新增、Core 候选／本地目录；Packages/Brain 详情、从目录和对象进入 Install/Update、移除；详情中原 Apply／Request/可编辑源码 | Skill 信息是轻 Pop，去仅关闭底栏；新增保留全真表单与提交期间保护。Package 详情宽屏非模态、窄屏模态，只有标题关闭及有效 Refresh。Install 的 Core、npm、Git、目录、ZIP 保留来源选项和风险提示；对应原 Package/Apply/Skill 的准备、写入、读回在 Settings，不重复发布。处于草稿时进入其他对象仍受保护。 | `feedback-settings`：Add Skill 1440/360 浅深色、Package 详情变化、五来源安装和更新等待、已保存后读失败、编辑身份/路径、未知时仅核对原目标。`recovery-settings` 另测源码入口只提交给原路径、原生 beforeunload 取消；全组选跑发现旧测试仍等旧 `#modal`，见下文。 |
| Files → More、新增目录、行/批量重命名移动复制删除、上传重名/拖入、编辑离开；Chat/Request 交付文件跳转（含反向回原消息/Request）；WebDAV 说明 | 保留菜单、危险确认、覆盖同意、继续编辑/丢弃/保存；WebDAV 是仅说明、一个关闭。文件结果按原路径：全成功短收据归工具栏固定槽；混合/未知保留每路径，选择重试只限实际失败项；未知 reread 不重写，读回失败不能抹掉已确认变更。当前文件正文／目录列表保有读错误，不打开全局层。原生文件选择器和浏览器下载 UI 不改。 | `feedback-files`、`recovery-drop`：窄屏 360 等代表尺寸、丢失保存回复、原草稿与一次 PUT、路径/身份过期、键盘菜单、上传部分失败、按目标版本覆盖和禁止重放。`real-core.mjs` 中字段及路径断言已迁移但未执行；WebDAV 呈现只审计。 |
| Chat → 会话列表和行菜单、Rename/Delete/Auto-name；消息状态／提交失败／原 Run、历史、输入选项、模型/思考（含 `/model`、`/thinking`）、图片预览 | 保留会话/App 内选项 Pop、带明确取消的编辑/危险确认、独立 Run 检查器；历史/提交问题回原消息，模型回原会话，图片只读窗只有一个关闭。已经受理的 Run 终态由同身份、Work/Session/Run 的记录承接，不误解为未受理可重发；未知回原提交键，只读恢复。 | `feedback-chat`：鼠标、键盘发送，后台草稿/选区、原 Run、晚回调、360 窄布局与消息 Pop；非逐一复验 Session 管理、命令选择和图片，依源码与原专属用例。 |
| Service 选择器（顶部、Manage、动态单/多服务异常）→ Service 详情，返回选择器；启动、停止/移除确认；日志、清理、端口、独立浏览器预览/受阻回退；PI Requests 列表、详情、来源文件 | Picker 与详情是轻 Pop（自选择器可并栏），不是通用覆盖窗；独立入口详情有返回 Services 的实际动作。危险控制保留专属确认；Service、Log、Cleanup、Preview、Request 状态保留原 Work/Service/端口或 Request 身份和重查。已挂载第三方 iframe 和其文档不由反馈重新加载。 | `feedback-services`：B/C 晚回调、A 同一文档、故障日志重读、窄 Requests、预开窗失败、控制受理分离。`rail-evidence.md` 覆盖右栏打开时同文档。未验各第三方 Service 或不同浏览器弹窗策略。 |
| Works／Work／启动页状态入口 → Connection；独立 CLI Switch Core／默认 Core；登录、退出、断连、Admin Settings 延迟载入 | Connection 保留无幕、无 trap 的状态 Pop；独立地址交换为原生表单，默认值状态在其 section 槽；身份和准入保留 Startup/Core gate、登录原表单和诊断。旧会话回读不能取代新身份。托管 Settings 子应用失败在其独立挂载入口 Retry，详细入口参见 Settings 证据。 | `local-auth`、`works-chrome`、`feedback-shell`：360 长地址/失败、键盘、访问边界、只读检查、同 CSRF/身份晚到路径和重新打开；托管管理本分工未复跑。 |
| 用户主动打开 Work／Settings 时的专属读取失败；无效深链接、集合初读失败、404/501 诊断降级、背景完成 | 保留 `workReadAlertMarkup` 专属 AlertDialog 和 review route；已有确认不让位、后台／地址栏进入不弹，晚到不能跨 Work/身份；当前 Work 和集合错误分别留真实 owner，不造空列表。 | `work-read-alert` 360/1440、两语言、浅深色、短屏长正文、已打开 Delete、晚响应与身份切换；`feedback-works` 深链和空目录原记录失败。 |
| 账户 About（含离线/未登录）、全局命令面板、语言/账户/Work/Agent/Files/Skill/Session 菜单、悬停提示及独立 Service 外壳 | About 是只读 Dialog，原 Refresh 保留，移除冗余关闭；客户端与 Core 版本/失败各由 `adapter.about` 的原读负责。命令面板与 Radix 菜单、原生局部菜单和提示保留正确角色、键盘与贴锚行为；提示位置监听服务于提示而非结果。独立 Service 自有壳及挂载内容不改第三方文档。 | `feedback-shell` 的 About 宽屏与 360 长值、读失败、Work 保留草稿/Service；`works-chrome` 菜单锚点、键盘、提示延迟、360/1440。其它 React 命令面板和菜单接线核对，未在此重跑完整导航/原生入口。 |

## 固定基线的发送者 → 当前说明

| 基线生产链（`git show d663cd79307b5d07790a85bf7ada34d229e2a8b1:apps/desktop-webui/src/app.ts`） | 当前主要位置与恢复 |
| --- | --- |
| `NoticeStore`／`createNoticeHost`、`syncNotices`、页面/模态 region 搬动、`action-orphan-status`、`positionSlowStatus`、`pruneSlowStatuses` | Desktop 活动入口和 CSS 已去这些装配、调用和定位监听，而非隐藏宿主。`renderActionStates` 用原动作槽/原对象或原 Dialog 正文；没有原控件且无所属专用槽时普通等待不移动其他操作，必要终态仍可进原正文。Dialog DOM 可复用，代次不匹配不接收旧反馈；未知锁不因换层而释放。纯粹显示提示的 tooltip、文件拖放区域定位等保留。旧 helper/类型及静态复制/嵌入完整退役由后继负责，非本文件的完成证明。 |
| `syncExportFeedback`、日志开始/进度/缺口消息、导出异常和浏览器交付 `toast` | 原右栏中的导出阶段、原传输及归档的可再次下载事实；没有“浏览器存盘完成”确认。安全动作和身份同 [rail-evidence.md](rail-evidence.md)。 |
| `resourceReadFeedback` → `WorkReadFeedback`/`BootstrapReadFeedback`、全局启动与 `openWork/loadRoute` 异常回退；`action.workChecked` | Startup/Core gate、Works 列表原错误/重试、Work 页/专属 Alert、状态控件；首读与已查时间不冒充业务受理。原记录失败仍从待处理任务/重试入口可达。 |
| `admission-feedback` 投影：偏好、session、sign-in，及 `signedIn`、`signOutCleanup`/`signedOutUnconfirmed`、`reconnect`/切 Core；`AboutReadFeedback` | 偏好短反馈回原 section；登录结果进入实际会话或在原表单给只读核对；退出未确认留登录区域，清除保存凭据失败保留实际恢复指令。状态与版本读留 Connection/Core gate 或 About 各自 section。 |
| `actionNotice`、`publishOperationFeedback`、`OperationFeedbackRegistry`；创建/生命周期/导出准入及冲突；React/原生委托 action 的异常 | 受理在 Work、任务或 Service 自身，原 Operation 详情/原入口承接观察中断与失败。冲突在原动作或其菜单触发点，原 Dialog 或控制项负责明确拒绝。文件选择额外检查身份、原 view 和选择代次；旧 Import 上传失败不再同时写入表单和既有传输问题。 |
| `fileReadFeedback`、文件读取/保存/目录写入/上传 `toast`、`save.unprotected`、非法交付引用、下载开始、drag/drop 拒绝和提交异常 | Files 预览/目录/选中路径、原编辑状态、批次账本和拖入目录说明；原写入已确认而版本读取失败，显示确认事实和只读核对。下载开始是原控件回执；非法引用仍留原消息/触发上下文。模式允许无版本写入的风险提示在编辑器，无自动另写。 |
| `SettingsReadFeedback`、导入 AGENTS.md 读、原 Save/导入核对、不确认的 Add Skill、Apply/Package、目录检查 | Work Settings 原配置/目录区、原文件/Skill、原 Apply/Package 完整归属。短 Saved 回保存状态；明确确认和失败读回分开，旧证据按原配置读取退休；未提供有效结果不靠同名或旧缓存解除保护。 |
| `ServiceReadFeedback`、日志/预览和 Request 查询的 action 投影及菜单异常 | 归 Service 选择/状态、日志正文、预览或 Request 列表/详情原读。原重查只读、已接受任务跟踪原 ID，独立目标的成功不能覆盖原失败。 |
| Chat Run/提交投影、已删会话恢复警告、通用 action 异常 | 原消息回执、原 Run 检查器、会话列表与错误、原选择器和现有重试；保留新草稿、读取中的选区及已接受的原任务。 |
| 剪贴板 `toast(successMessage/clipboard.unavailable)` | `ControlFeedback` 回原按钮，成功最多 3 秒且不推动列表；拒绝仍给原值和原位置，不发业务写。已不存在的控件和不同身份不继承旧回调。 |

## 执行、剩余项和边界

- 前序 Chromium 输出在忽略的 `dist/desktop-feedback/{first,second,third,fourth}.tap`。第四轮三条导航探针通过，主选 185 项中 183 通过，2 个计数仅是同一 Pending 子项及父项失败；不把旧轮次反例当本候选未修。前述尺寸矩阵是这些前序用例或独立右栏/Settings 证据所覆盖，而不是每个入口的双尺寸视觉验收。
- 本次在隔离快照 `dist/desktop-feedback-check.uelszK/` 用 Node 24.2.0，生产 TS、浏览器模块、静态/CSS 编译成功，不写共享 Go 嵌入资源。定向 `node --test --test-reporter=tap --test-timeout=120000 --test-name-pattern='shared Pending browser contract|rejected Stop|D02/D03 stop|Stop confirmation|native centered dialog|short-screen Import and Delete|confirmed name conflict|delayed Import conflict|late XHR completion|positive control cancels|own new file path|Save unknown HTTP receipt|dirty file guard|late.*callback|D15 |duplicate submission is blocked|long Core addresses|A slow or failed check' dist/test/{pending-dots,operations-v6,recovery-import,recovery-settings,feedback-works,feedback-files,feedback-chat,feedback-services,feedback-settings,works-chrome}.test.js` **32/32**（`targeted.tap`），含 Pending 原反例在 1440/360×450 的动作几何、焦点、真实 failure hit-test 和原锁；实际 React Stop 拒绝在 360×400 只出现一次、取消时总共 1 次 POST。`npm run lint -w @piwork/desktop-webui`、`node scripts/check-ui-language.mjs`、`node --check apps/desktop-webui/test/real-core.mjs`、`git diff --check` 通过。
- 仅对上面的隔离快照临时移开未归本项的 `test/chat-run-feedback.test.ts`，其 `../src/chat-run-feedback.js` 类型导入导致完整 `tsc -p tsconfig.test.json` 报 TS6059/TS6307；其余测试编译通过，随即恢复快照内原文件，未变更共享配置或此单元。由后继在原文件/既有测试编译入口修复并跑完整测试。
- 较宽的一次 `node scripts/run-tests.mjs browser pending-dots operations-v6 recovery-import recovery-settings` 三条入口探针通过、47/48。唯一未过 `recovery-settings.test.ts` 的 Brain 详情点原 Apply 后仍等待 `#modal`；当前原任务入口用 `#task-inspector`。该测试不在本项可写路径，请后继校准原 ID、结果、GET／零写入和返回 Package Details 的现有断言后复跑。后续定向运行没有把此用例计为通过。
- 未执行 `real-core.mjs`、真实后端写入、Go Core/CLI 双宿主、私有入口、完整浏览器回归及辅助技术读屏；实际嵌入、前后三张对照、试用入口和清理旧 helper/静态资产归集成与后继。这里的合成 Chromium 用例不能替代这些验收。
