# Design

## Context

唯一体验基线是随任务交接的 `piwork-shared-rail-v2` 的 A1 默认视图（一个 Work 一个入口、Chat 与信息共用右栏）。以 `?cold`、Works、应用、Files、信息和设置状态核对层级与交互；原型中的近期数据、图标插画、示例应用、模拟写入和比较器不进产品。真实能力和准入以有效规格及代码为准。

当前 `apps/desktop-webui/src/app.ts` 同时控制路由、目录、Work 和浮层；托管 `#/core` 先解析成 Works 再挂载设置 Dialog。`adapter.ts` 的 Work 初值里 services 为空、更新时间不是访问时间。`work-navigation.ts` 把 Chat 视为区域，但 `workspace-layout.ts` 已维护按 Work 隔离的分栏。直接把原型的整页重绘或模拟自动保存移入生产会丢失授权中的 iframe、草稿和在途操作归属。

### 生产入口与验收归属

以下按改造前 `f7eeee5` 的生产接线核对，检查入口不代表已经通过。七份增量已对照现行规格；严格校验要求保留被修改需求的既有 Scenario 标题，旧 Grid、Advanced 或全局弹窗名称仅作定位标识，行为按场景正文执行。

| 入口 | 权限、数据与状态所有者 | 验证入口 |
| --- | --- | --- |
| 托管与 CLI：`internal/webapp`、`internal/cli` → `internal/desktopassets` → `src/entry.ts` | 宿主分别校验本机入口与身份；两者使用同版资源。`src/adapter.ts` 持有当前会话、真实读取与能力快照，`src/app.ts` 持有页面路由、离开保护及选择。`internal/webapp/core_settings.go` 仅重定向已支持的管理书签；Core 管理 API 继续单独授权。 | `go test ./internal/webapp ./internal/cli ./internal/desktopassets`；`desktop-navigation`、`onboarding`、`native-auth`；独立数据的生产宿主实测 |
| Works、Work 应用/文件、独立 Service | Actions 和 adapter 保留状态读取、写锁及原 Operation；`work-chrome.ts` 命令投影按行/当前 Work/Service 分层。`file-reference.ts` 校验目标路径，`work-navigation.ts` 决定画布恢复，`workspace-layout.ts` 只持页面布局；不由 iframe 加载或 DOM 可见性推断权限。 | `works-chrome`、`work-navigation`、`workspace-layout`、`workspace-files-v6`；`test/real-core.mjs` 的 Service 入口与生命周期 |
| Work Settings 三类 | `settings-draft.ts` 与 `adapter.saveWorkSettings` 复用 `configuration/editor` 的 desired 差异、版本和文件读回；设置不接管 Apply。Skills 保留 Core 选择、本机目录、Work 副本文件编辑及移除撤销；Pi Packages 保留 Core/npm/Git/目录/ZIP、来源更新和脑包详情/源文件；AGENTS.md 保留导入及离开保护。以 `redesign-work-settings` 的 WCFG-EDIT-001—009 和现行源码核对，不恢复旧 Advanced/JSON/副本替换。 | `settings-draft`、`operations-v6`；`TestNativeWorkSettingsBrowserEditorRoundTrip`、`TestNativeWorkSettingsLocalSkillImportRoundTrip` 和 `TestNativeWorkConfigurationOrderingScopeAndMixedStateRecovery` |
| 获准托管 Core Settings 与独立首设 | `src/core-settings/app.ts` 管理设置路由内的页面、默认值草稿和读写状态；model port/management 保留 Test、写入保护及敏感输入清理，Quick setup 单独持有首设。无 Core 权限不挂载管理，不改变 Core 与新 Work 默认的作用域。 | `onboarding`、`modal-presentation`、`ui-page-matrix.mjs`；宿主嵌入与日常设置／首设双入口 |

## Goals / Non-Goals

**目标**：导航只决定当前对象，面板控制只改变布局，业务数据、提交和恢复仍由原有所有者负责。让用户能直接续用第二个应用，查 ID 后继续输入，并清楚区分保存与生效。

**不做**：A2 入口、并排双右栏、两套壳或回退开关；不换框架、不另造通用路由/状态平台，不新增存储、接口、图标配置或应用描述；不改用户 Service、首设业务、托管与 CLI 准入、Core 或发布链。

## Decisions

### 1. 单一外壳，按对象组织组件

以下是职责边界，沿用现有 TypeScript、共享控件与事件入口，不要求整站迁到某个框架。路径均相对 `apps/desktop-webui/`，除非另注。

```text
AppShell
+-- Sidebar: Works filters | Work apps / Files / settings | Core sections
+-- MainCanvas
|   +-- WorkspaceDirectory -> DirectoryToolbar + Recent + WorkRow
|   +-- WorkSurface -> WorkBar + ServiceViewport / FilesView / WorkSettings
|   +-- SettingsPage -> Runtime / Model library / Library / Defaults
+-- RightRail: AgentChat OR WorkInspector (row inspection also on Works)
+-- CommandPalette / task-specific dialogs
```

- `src/entry.ts` 继续分流独立首设，`src/app.ts` 负责启动、身份、导航与原业务事件衔接。把壳与视图渲染拆到所属模块；通过 `src/ui/index.ts` 复用按钮、菜单、Dialog、Tooltip、输入控件等，不把授权或写入逻辑复制进组件。按 `desktop-ui-language` 的组件采用说明和 v1.0 组件规范校对角色与计算样式。
- `src/theme.css` 仍是全局入口。展开侧栏以 232px 为基准，工作栏与普通目录行各约 44px；使用现有主题令牌、弱分隔、统一文字层级和技术值等宽字体。主区域用实际剩余宽高；表单内部可为可读性限宽，不能把整个工作台重新居中。每个视图只突出一个主要动作。窄屏收纳次要操作，侧栏和右栏按需进入、可原路退出，长值在所属区域读全。保留系统深色、减少动态效果和中英文。
- `src/work-chrome.ts` 的命令和状态投影继续区分 global-account、work-row、work-header、Service。目录的 Core 诊断、账户、导入、已移除对象的原任务恢复不因原型简略而消失。行链接与复制、Start/Retry、菜单不是嵌套点击目标；键盘和触屏不依赖 hover。悬停提示锚定实际控件，不吞点击。

### 2. 一个导航决策，保持现有外部地址

`src/app.ts` 的解析、导航、载入和 `src/settings-navigation.ts` 使用同一份目的地分类，去掉“Core Settings 即 Works”分支。链接、命令、hash 变化和前进后退共用身份、离开保护及晚到结果校验。选择服务/端口、文件、会话的显式意图优先于默认判断。表中为入口归属，不添加另一套兼容页。

| 地址或意图 | 处理 |
| --- | --- |
| `#/works` | 目录；同页返回恢复筛选、查询、滚动和有效焦点。 |
| `#/work/:id`、已有 `/works/:id` | 直接恢复有效画布；显式应用切换由工作栏和侧栏指向同一选择。`#/work/:id/services` 表示应用上下文，不是必经管理页。 |
| `#/work/:id/files[/:encodedPath]` | `src/file-reference.ts` 处理 `piwork-file:`、Work 相对路径、编码及合法性；显式路径不被记忆覆盖，失效在 Files 提供原恢复。 |
| `#/work/:id/settings/{skills,packages,agents}` | 仅三类；已有无分类入口定位默认分类而非旧页面。Back to Work 与返回 Works 分开，保留对象、Skill 文件与草稿。 |
| `#/app/:workId/:serviceId/:port`、`/works/:workId/services/:serviceId?port=...` | 原独立服务、原地址及身份/端口校验，Back to Work 和关闭不停止；不改托管路径或 CLI 本机代理。 |
| `#/core/{runtime,models,skills,packages,defaults}` 及原对象路径 | 获准托管用户的整页管理。Skills、Packages、已知 Operation 归 Library；保留模型及已有 Provider 映射、About、查询参数和 `defaults` ↔ `/default-work`。沿用仓库 `internal/webapp/core_settings.go` 受支持的重定向，不放宽路径。 |
| `#/core/setup` 与已有首设链接 | 独立 Quick setup，保留准备步骤和已确认状态；与日常管理互转不隐式保存、Test 或重跑引导。 |

进入全局设置记录有效来源，不把分类间切换当成新来源。返回优先同身份的原目录、Work 画布或首设；直接书签无来源时回允许访问的 Works。原文件/配置脏检查、敏感清理和未知写锁先于切换；取消后地址、内容、焦点一致。Chat、信息、命令面板和新增模型是局部状态，不自建历史栈。

### 3. 真实最近记录和入口选择

在 `workSelections` 所属页面内存中按身份及 Work ID 保留最后有效画布和实际访问顺序，和现有身份代次一起清理。仅在真正进入 Work 内容时更新，不因搜索、查看信息、刷新、后台读取或打开对话框更新。与可见目录求交，去重，默认最近至多五个 Ready Work，搜索时隐藏；使用稳定本地标识或首字。不要读取未访问 Work 的服务来装饰首页。

`src/work-navigation.ts`、`src/adapter.ts` 和路由载入按以下顺序分工：

1. 先核对身份、Work、显式目标及真实能力。停止或访问资格撤销按既有规则限制，不读不可用历史，不暗启。操作 accepted 不当作 Ready；暂时观察失败保留已授权画面并标注未确认。
2. 续用仍有效的文件或应用与合法端口。文件失效沿 `restoreFiles` 回到可访问目录；只有确认无法恢复才选其他可用入口。管理目标不写回应用选择。非 Web、已移除、无权限、禁用或没有合法入口的对象不作为启动器，诊断可达；多端口沿原显式选择，不猜地址。
3. 没有有效记录时，按真实读取选已就绪的合法 Web 入口；尚未确认时稳定占位，读取失败局部重查。只有确认没有可用入口且 Agent 准入成功才放大同一 Chat。读取期间的显式选择优先，旧响应不抢焦点。保留 Service 选择 Pop、管理详情、日志、外部打开和不可嵌入的真实原因。

### 4. 布局不改变工作对象

复用 `src/workspace-layout.ts` 的分隔计算、键盘调整、重置和阅读锚点，按扣去侧栏后的可用宽度判断是否容纳双区，不照搬原型固定宽度。`WorkSurface` 保持服务宿主、祖先与 Chat 节点连接，不在调宽、折叠、信息切换、全屏或视口切换时重挂、移动 iframe 或重写 `src`。隐藏的内容不参与焦点遍历。沿用原专注恢复链，区分放大 Chat 和浏览器 Fullscreen；浏览器退出全屏不自动退出专注。

`src/overlay-role.ts` 移除旧信息 Popover 登记。打开信息只记录当前 Work 的显示状态和合法返回源，复用一个右栏；从编辑中进入时恢复输入、选区和阅读位置，从收起或目录进入则回原状态和触发点。目录查看不创建 Chat。Esc 先处理最内层菜单、确认或详情，再退出信息，不穿透到工作区。操作记录、原任务检查和导出找回保持按原 ID 恢复，非模态检查不取消任务；Agent 请求的独立作用域和窄屏规则保留。保留唯一 Session 选择入口、草稿、图片、Run 观察和异常恢复。跨真实应用导航不保证第三方表单、滚动或跨窗口同步。

### 5. 设置共享表现，写入仍分属原对象

`src/core-settings/app.ts` 在主画布挂载整页内容，不再拥有全局 Dialog、背景锁或第二个外壳。保留延迟加载、样式失败恢复、启动提示、通知、页面读取及 Key 清理。`src/core-settings/model-management.ts` 将新增表单放入紧凑 Dialog，重用原校验、可选 Test、显式提交与未知保护，详情链接不丢失。设置行、保存状态、空态和待应用提示共用呈现，不合并 Work、Core 默认值和运行时的数据源。

| 编辑来源 | 保存边界 |
| --- | --- |
| Work Settings | AGENTS.md 直接输入、允许的 Work Skill 文本、普通已安装包启用字段，按原 `settings-draft.ts` 差异和 `adapter.saveWorkSettings` 提交，仅更新 desired。需确认的动作仍先确认。 |
| New Work defaults | 直接编辑 Skills、Packages 的选择/顺序或 AGENTS.md，沿 `saveDefaults` 仅 PATCH 真实差异，保留冲突、不可用项、清空及顺序语义，仅影响新 Work。 |
| 显式动作 | 本地文件导入草稿及继续编辑、Skill 添加/移除、目录上传、包安装/更新/移除、模型与凭据、Runtime 保存/设默认、首设、Core Library 单文件版本化独立保存、普通 Files 保存与 Apply 保留原确认/提交，不被自动写夹带。待移除 Skill 保留局部撤销及就近显式保存。 |

连续输入短暂合并，组合输入结束并通过现有校验再写。由原动作所有者捕获身份、对象、已编辑字段/路径与提交快照，按现有锁串行；不以对整份草稿模拟点击“保存全部”代替过滤。仅确认原快照，重新对齐基线后保留更新的编辑，成功后仍有新修改再保存最新差异。无差异、读取或导航不产生写请求。明确失败保留草稿、字段原因与用户重试；结果未知暂停相关写入，沿原对象只读核对内容，不自动重放。成功后刷新失败保持已保存事实，另报刷新未确认。切换、离开、放弃或撤权时处理未发编辑，清除已失效的定时回调，不把接受当作可撤销。无需后台队列或持久草稿。

Work 只根据 Core 确认的 `pendingApply` 显示待应用提示，沿用真实资格和 Operation；不以本地相等推断生效，不暗中重载、启动、取消 Run。Apply 受理后的新编辑不并入原候选；失败及回退按真实 active、loaded、modelVisible 呈现。承接 `redesign-work-settings` 的三类导航、目录来源、包与脑包详情等有效差异，本次仅替换其布局和保存触发；不得用旧主规格的 Advanced 或旧保存条覆盖。相关 delta 已合并重叠条款，不改写或归档其他 change。

### 6. 命令复用现有权限和动作

全局快捷键和可见搜索入口打开同一命令面板，用现有导航与可执行动作的投影，显示对象名和作用域，执行时重新核验身份、对象、写锁和确认。复用共享 Dialog 和键盘选择规则，不穿透阻断对话框、不捕获嵌入页事件，不替换输入框 `/`。移动端可直接点选；取消回合法来源。

## Risks / Trade-offs

- 目录不预取所有 Service → 不能在首页展示每个应用，但符合一个 Work 一个入口；只根据真实读取决定续用，验证慢读、失败和撤权。
- 右栏互斥使查询时暂时看不到聊天 → 保存原焦点、光标与宽度，以输入续写和 iframe 文档身份检验，不用第二列补偿。
- 自动保存与显式提交共用草稿 → 按字段来源排除独立提交，用真实请求体、次数与响应顺序验证，不让旧响应清空新输入。
- 旧选择器和构建脚本依赖被移除的容器 → 同步迁移真实消费者和测试，核验生成资源；不删除仍在使用的独立 Service、普通 Dialog、诊断或首设样式。

## Migration Plan

1. 先收敛外壳、路由和身份边界，再迁移目录、工作栏和共享右栏；接着迁移设置与命令，最后统一清理与集成。不交付新旧双实现。
2. 删除 `src/ui/works-layout.tsx` 与导出、旧挂载点、`listLayout`、`syncWorksLayout()`、独立 Chat 导航和旧浮层/弹窗路径。Services 与 Files 的后备入口与工作栏合并，只在侧栏未提供导航时显示，不保留第二行。移除 `public/workspace-directory.css` 及导入；从 `style.css`、`workspace-service-chat.css`、`work-settings-v6.css`、`core-settings.css` 删除被替代选择器和断点。`scripts/copy-static.mjs` 改用实际设置根与首设作用域。保留独立作用域和仍被消费的控件，不靠最后覆盖或 CSS 隐藏旧壳。
3. 用生产构建重建嵌入资源，验证两类宿主、入口及回归，核对实际能力和原型差异，按本变更增量同步规格。无存储或 API 迁移；需要撤销时按依赖逆序回退本次前端、测试和规格改动并从匹配源码重新生成宿主，不回滚用户数据、不新增兼容开关。仅本地交付。
