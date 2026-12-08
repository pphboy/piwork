# Design

## Context

托管 Core 和 `piwork-cli desktop` 交付同一套 Desktop WebUI；差异来自现有 adapter、路由和权限。现有 React 基础控件由 `apps/desktop-webui/src/ui/index.ts` 暴露，和 `app.ts` 的既有工作区渲染共存；Core 设置从 Desktop 延迟加载。原型负责设计验证，不具有生产的状态和访问上下文。

## Goals / Non-Goals

**Goals:** 以同一套视觉角色收束生产页面，按 A v3 更新外壳和操作层级；变更后能验证同一工作上下文、同样的准入与真实结果。  
**Non-Goals:** 不移植原型运行时、示例命令或 mock 数据，不增加组件目录、日志平台、业务功能或新的持久状态，不迁移后端/制品格式，不改变嵌入 Service 自身。

## Decisions

### 1. 产品层级以 A v3 为参考，生产行为以现行契约为准

先以这张表为起点核对实际路由、触发器、状态及测试，实施时在所属 change 保留必要的对应与偏离理由。已完成未归档的 `redesign-work-settings` 中的 Work Settings 分类、保存/应用及返回契约继续有效；不归档、不覆盖其工件或冻结原型。

| A v3 区域／原型入口 | 生产路由／控件及状态 owner | 不可丢失的真实能力与已有回归入口 |
| --- | --- | --- |
| `directory`、`workRows`、`createAdvanced` | `#/works` 的搜索、List/Grid、Work 行与 `new-work`；`app.ts`、`ui/works-layout.tsx`、`work-chrome.ts`、`lifecycle.ts`；目录已确认、行状态和写入结果各有来源 | 原型搜索/开关不代替首次加载、真实空、无匹配、读取失败/带旧列表、就绪 Open 与原任务核对。New Work Advanced 保留默认继承、显式选择/清空和 AGENTS.md，不增加写入字段。用 `compact-work-controls`、`browser`、`final-acceptance`、`recovery` 覆盖。 |
| `workbench`、`servicePanel`、`showServices` | `#/work/:id` 中 Services 及独立 `#/app/:workId/:serviceId/:port` 应用视图；`work-navigation.ts`、`work-chrome.ts`、`app.ts`、`adapter.ts` 绑定 Work/Service/port、分隔和 iframe 资格 | 保留端口、管理、日志、新标签授权、专注/全屏、窄屏覆盖、状态无法确认/拒绝嵌入的独立恢复；模拟文档不是生产 Service。用 `final-acceptance`、`feedback`、`recovery` 验证同一文档、错误不冒充就绪、确认停用/撤权后撤回。 |
| `productChat`、`showSessions`、属性选择、请求 Inspector | 同 Work 的 Chat 区域及 Service 辅助栏；`app.ts`、`adapter.ts` 按 Work/Session 管草稿、模型/Thinking 对和提交，Run/Request 按原 ID，Service 请求从所属入口过滤 | 保留历史分页、会话管理/删除替换、消息表单、图片、Stop/Send、进度及失败/未知核对；不能用示例模型、Run 或 Request 替换。用 `workspace-hierarchy`、`recovery`、`feedback`、`session-management`、`final-acceptance` 覆盖选值、焦点与布局切换。 |
| `productFiles`、`editFilePanel`、传输与结果 | 同 Work 的 Files（也支持文件深链接）；`app.ts`、`file-reference.ts`、`adapter.ts` 绑定 Work、目录/路径、读取缓存、版本与原写入 | 保留文本/图片/仅下载/特殊文件、拖放、WebDAV、目录与批量命令、根保护、部分失败/未知及脏草稿保护。用 `navigation-review-regressions`、`file-admission`、`file-results`、`recovery` 核对目标和副作用。 |
| `workSettings`、分类与 Save/Apply | `#/work/:id/settings`；`app.ts`、`settings-draft.ts`、`settings-read-feedback.ts`、`adapter.ts` 各管字段草稿、已保存、待应用及运行观察 | 沿用 `redesign-work-settings` 的三个分类（Skills、Pi Packages、AGENTS.md）、v5 对象/文件编辑与返回流程；保留本地 Skill 导入、包来源/更新及详情。无 Work Settings Advanced/完整 JSON；原型的 Advanced 属于创建。用 `settings-draft`、`feedback`、`navigation-review-regressions`、`recovery` 核对。 |
| `coreScreen`、模型、Library、Defaults、两步首设 | `/#/core…` 托管设置 Modal、托管 `/setup` 独立首设；`entry.ts`、`settings-navigation.ts`、`core-settings/{app,quick-setup,action-state}.ts` 保持设置权限、深链接、模型 Test/Save 和 Runtime 状态 | 按原权限开放，CLI 不新增托管 Core 管理；实际保存模型不等于 Runtime 准备成功。`onboarding` 用原生 Go 入口，区分真实初始化和故障注入；`language-switch` 检查实际入口同步。 |
| Stop/Delete、Import/Export、Connection/Log、`operationAction` | 所属 Work 菜单、Works 无可见对象任务提示、连接状态及对应检查入口；`lifecycle.ts`、`export-flow.ts`、`export-panel.ts`、`action-state.ts`、`overlay-role.ts` 分管准入、原 ID、观察与展示 | 显式危险确认、关闭不取消后台、未知仅核对原任务不重放、`.work` 导出交付和 stopped 导入后独立 Start；保留真实日志与原因，非模态检查不冒充确认。用 `browser`、`feedback`、`recovery`、`modal-presentation`、`export-presentation` 覆盖。 |

`DWUI-002` 的入口、身份、状态保留与恢复归现有导航、Adapter 资格和 DOM 协调；`DUL-007` 的视觉与容器归 Desktop 样式入口和 `ui` 控件，DUL-002／DUL-OVERLAY-ROLE-001 分别约束区域和浮层职责。托管由现有浏览器会话、Work 内容资格和管理员设置准入判断；独立入口通过本机 CLI 代理与绑定 Core，保留本机连接/偏好及独立打开规则，不继承托管专用管理权限。使用共同 DOM/CSS 不等于共享授权或持久状态。`test:real-core` 负责真实 Go Core＋Docker 中的 Service iframe、Work 生命周期、Chat/Session、文件及 `.work` 往返（合成模型不是实际外部模型）；实际首设另从真实 Go `/setup` 验证模型保存与准备。失败注入、替换响应及纯样式检查单独标记，不作为真实运行证据。

不逐像素搬运原型。把暂态选择、焦点和呈现留在所属 UI，把 Work、Session、运行、权限和写入锁留在当前 owner；不用新状态同步去连接两个实现。真实入口尚未取得、读取失败、已确认空集合、只读或准入失效不能合成同一种空态。

### 2. 共用语义基元，保持页面层级与业务作用域

复用 `ui/index.ts`、现有 primitives 与 `theme.css` 的构建链；基于 v6 建立 Desktop 作用域的共享角色，覆盖 Work、Core 设置和首设，不把新色板泄露到旧 Console 夹具。浅色颜色、控件几何与类型分层以 delta 为约束，精确参考两份冻结预览；在真实密度和长文本下仍满足现有可读性、命中区和方向键/焦点约束。深色按现有系统偏好及现有角色适配，禁止简单反相或新主题状态。双语由现有 `i18n` 提供，不以译文决定逻辑。减少动效与普通设置下 Modal 都即时切换。

纯值选择在必要处用可搜索 Select（如较长的模型选项），短名单按已有原生控件或单选使用；含 Service 管理和 Session 新建等混合入口保留上下文 Pop。能复用的确认和详情不重复创建。原任务/诊断的持久检查与阻塞确认分别保持非模态和所需的模态语义；影响和取消在真实确认里说明，不把点开危险区当提交。一次 Escape 处理最内层，保持上层和合法焦点；在短视口将滚动留在所属内容区，并保留取消/恢复入口。

### 3. 品牌只从用户附件及已有生成链维护

基线：原型 `workspace-navigation-a-v3`、`piwork-ui-kit-v6` 均为冻结参考；Logo 以任务挂载的 `A-066e0be4965f` 原 PNG 为准（1254×1254 RGB，内容周围有浅色留白，SHA-256 `eb6414e4301ed5ee99df4298d80ef90af75374b2b6b03b99f48ada7bb0327ba0`）。原件不改，仅按实际尺寸裁切留白/缩放，避免压扁、重绘或重配色；在浅深色顶栏、启动/首设及 README 尺寸核对可辨性。共享源为 `apps/ui-shared/assets/piwork-logo.png`，由现有静态复制和 `scripts/sync-desktop-assets.mjs` 同步生产 Go 嵌入产物。双语 README 自然引用新图，旧 Console 构建仅继承资源，既有 URL 与可访问名称不变；不手修生成文件，不新增 Logo 变体系统。

## Risks / Trade-offs

- [外壳 DOM 调整导致 iframe/草稿重建] → 用真实 Service 记录加载次数和同一文档；合成浏览器回归补身份变化、临时观察失败和晚结果，保留当前权限撤销行为。
- [菜单/Select/Modal 嵌套或短屏不可达] → 用键盘、输入法、长内容和 360px/短屏确认边界、最内层 Escape 与焦点恢复；不引入延迟退场。
- [旧数值的硬编码检查、Logo 源与嵌入不同步] → 仅更新被有意改变的 Desktop 断言，以可观察样式、有效焦点与嵌入文件对照为准；保留旧夹具契约。

## 实施对照与分层证据

- 目录是独立的 `#/works`；进入 Work 后由 Work 顶栏返回。生产保留读取骨架、缓存与失败，不复刻原型数据。桌面 44px 顶栏；窄屏筛选和动作按内容换行，保留键盘可达性。
- 宽屏 Service 辅助栏实测约 29.75%，工具栏 39px（A v3 参考 38px），composer 的 42px 文本区和 28px 动作槽位不变，整体实测 87px（规格为至少 83px）。短屏将 Chat 作为可关闭覆盖层；已获授权的 iframe、Session、草稿和阅读位置沿用现有身份与状态。使用 `final-acceptance.test.ts` 检查文档身份及请求；真实 iframe 和对话通过 `real-core.mjs`。
- Files 在 390×450 用 80 项复核打开编辑器后回列表：修复前偏移 1896px → 0，修复后实测 1888px → 1888px，3 次 PROPFIND、1 次 GET、零写入。PDF 预览同目录返回亦复原，切换目录回到顶部；部分删除分别提交两个原目标，列表不推移，失败项不隐式重放。根目录保护另由 `internal/filehelper` 的实际 framed namespace 与根路径单测验证，不以缺少按钮代替。
- Work Settings 取 v5 的三分类与对象/文件层级，不沿用原型的任何简化存储。`ui-page-matrix.mjs` 用生产资源与合成 HTTP 读取，覆盖 1440×900、390×844、360×640、390×450；短屏中英文和浅深均验证三类、选中、焦点及 15px/600 标题。`private-entry.mjs` 在真实 Go 托管入口另验 `/setup` 与 `/#/core/models`、模型保存与 Runtime 准备分步、延迟样式恢复；故障注入不代表真实运行故障。
- Import/Stop/Delete 使用必要的模态与明确动作；Export 只留非阻塞进度，诊断与原任务核对仍按所属对象进入。短屏取消、原 ID 核对、服务日志返回与零重放分别由 `recovery.test.ts`、`operations-v6.test.ts`、`export-presentation.test.ts` 验证。
- 新 PNG 是从附件裁切 `(252,252)–(1002,1002)` 的 750×750 原像素，SHA-256 `6f5f481fadcac85dd515f9efe0ab4ac47efce51c25858bc7195f058b401b3b0e`。`brand-embedding.test.ts` 验证真实 Go 启动、首设和深链接；`real-core.mjs` 对 CLI 与托管 Work 小 Logo 验证嵌入字节、浅深、1440/360px 和键盘返回。Core 设置没有独立品牌图，沿用同一托管外壳。旧 Console 只更新品牌二进制；历史迁移证据继续保存其原始旧图字节。

标准真实 Core/Docker 验证使用 `npm run test:real-core -w @piwork/desktop-webui`，合成确定性模型、不连接外部供应商。已通过真实 Work/Service/Chat、配置 Apply、交付文件与受限直连、原 Work Stop/Start/Stop、单次 `.work` 导出与下载、导入重名处理、成功导入为 stopped、显式 Start 的原请求获受理。基线和候选均在导入后等待 Ready 超时，Core 报 `service-storage` 阶段失败；Docker 隔离标签探针证实默认地址池只剩一个可分配 bridge 子网，不能据此断言 Core 历史错误的底层根因。候选日志确认其安装标签下容器、网络、卷均归零。双 Work 并存的标准路径仍未通过。在隔离的真实串行补测中，经 UI 导出后显式删除一次性源 Work，核对原 Delete ID 和 bridge 已释放，再导入为 stopped 并显式 Start。真实 Service、原 Session/Thinking 和交付文件恢复、继续同一会话及原目标 Delete 均成功；源 Core 离线后，第二个隔离 Core 也成功导入、启动并打开原历史中的文件链接。两个测试安装容器、网络、卷均清零。串行日志与可复跑补丁在 `dist/task-4348edfee62b/real-core-serial/`，使用独立构建快照；串行跳过重名断言，不能替代标准双 Work 并存验收。

冻结候选检查：构建、生成同步、维护边界、Go 定向回归、共享组件、生产页矩阵及真实 Go 首设均通过。Desktop 套件 1778 项：1776 通过、0 失败、2 跳过（固定正式发行依赖的 Engine 场景、需独立 X11 文件管理器的本机拖放）；Docker 夹具和浏览器模拟拖放不等同这两个场景。旧 Console 的两套浏览器回归 53 项通过。日志为 `dist/task-4348edfee62b/final-check.log`、`browser-final.log` 与 `brand-console-ui-contract.log` 的 Console 部分。

本地试用使用同一生产 Desktop 嵌入资源、真实 Go 私有入口和独立 CLI，在隔离数据目录内运行固定测试镜像与确定性模型；不写现有 Core 配置，也不代表外部模型可用。Docker Ready 后，托管和 CLI 均用实际浏览器实测 1440×900、390×844、360×640、390×450，覆盖中英、浅深和减少动效。直接读取实际嵌入 PNG 并比较字节；键盘打开 New Work、Escape 返回原按钮，未发出写入且无整页横向溢出。另用真实 Go 首设验证未配置入口，不与 Ready 版混为一谈。试用日志与截图保存在 `dist/task-4348edfee62b/`；启动时报告真实访问地址与构建身份。

## Migration Plan

分为共享外壳与目录、Work 区域、设置与恢复三个批次验证，并生成同源嵌入资产。无数据升级；需要回退时用相应源码和同步生成物的完整对应版本，不单独换某个静态文件。不推送或发布。真实验收使用独立数据目录和确切 installation ID，测试活动结束后只清理本次所有资源；交付入口与临时测试安装分开，记录其运行范围。
