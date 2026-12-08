# Design

## Context

生产托管与 CLI 使用同一 Desktop 浏览器资产。`entry.ts` 选择 Workbench 或托管 Quick Setup；日常 Core Settings 挂在 Workbench 的原生模态中，并延迟加载 `core-settings.css`。`src/theme.css` 组合 `apps/ui-shared/`、Desktop CSS 和控件覆盖；`src/ui/index.ts` 是 React/Radix 的公共入口。原生模板中的 `btn`、反馈及 Core Settings 表单 helper 已部分复用角色，不能以是否使用 React 判定是否合规。判定依据为当前主规格、[组件采用说明](../../specs/desktop-ui-language/ui-component-adoption.md) 和有效 `redesign-work-settings` delta；归档只作证据线索。

本次调查基线 `4fe693d`：生产资产合成夹具在 360×450 深色测到 New Work、About 的 12px 圆角与 Quick Setup 确认的 9px 不同；另观察了 Work Alert、模型确认和各自遮罩/阴影。`readAvailability()` 失败时的 `availabilityNotice()` 同时投影原位状态与 `NoticeStore` 通知；360px 和 1440px Chromium 复现同因两个出口。基线关闭浮层、从原位恢复的探针只有 GET。独立 CLI 生命周期和独立 Service 标签页有控制通道启动阻塞，不能视为基线通过。

## Goals / Non-Goals

- 表现层共享，同一业务状态仍只有原写入者。模板、React 和原生交互保持按现有职责接线，仅改需要收口的入口。
- 让旧路径可退出、后续变更有明确采用入口和回归证据。无新的前端架构、并行组件库、全量 UX lint、跨模块事件总线、重试调度或兼容开关；不把所有 CSS 或原生控件当作遗留。

## Decisions

### 1. 共享角色和样式，不强制共享渲染方式

`apps/ui-shared/{tokens,controls,form-controls}.css` 及现有反馈 primitive 保存已共享语义；`apps/desktop-webui/src/{theme,desktop-controls}.css` 保存 Desktop 专属默认。原生模板通过共享角色/已有 helper，React 通过 `src/ui/index.ts`；通用角色在两个消费者上只定义一次。共享层不读取完整 app/adapter，也不写业务状态。官方组件采用说明补入实际入口、语义选型、局部例外与验收入口；v1.0 原文不改。

- 继续按任务/作用域/中断性选容器。纯值选用原生或可搜索 Select；含管理的 Service/Session 选择用 Popover；独立命令用 Dropdown。Tooltip 非交互、不提供唯一错误文案。Inspector 和 Export 没有因采用同类头部而新增阻断。
- 居中模态沿当前紧凑 `.desktop-dialog-*` 基础收口：以现有主题表面、边框、12px 圆角和 Workbench 普通居中模态为基准，统一阴影及遮罩规则，复用标题栏、分隔、滚动正文、动作槽和适用的具名关闭控件。由现有 CSS 提供同一来源，原生 `::backdrop` 与 `src/ui/primitives/dialog.tsx` 的 Radix 遮罩接入；注意 Radix Sheet 共享 `ModalOverlay`，保留其既有遮罩与原方向、模态资格。宽度、内容排布由使用者定义。不以添加高优先级覆盖解决 `public/core-settings.css` 的 `dialog`、`.settings-child-dialog`、`.setup-dialog`，或 `public/style.css` 的 `.modal`、`.work-read-alert`、`#core-settings-dialog` 冲突；压缩通用规则到仍有消费者的具体职责。保留 Work 读取 Alert 的诊断正文、Quick Setup 长内容、Core Settings 壳和子窗的嵌套、Stop 的显式安全动作。
- 不重写 `openModal`、`modalMarkup`、`overlayRole`、`syncDialogPresentation` 的业务策略。保留既有 modal/native/Radix 焦点与取消接线；只核对并修复受共享呈现影响的行为。Stop 不补 ×，不新增外点资格。使用 `:modal`、焦点、背后动作与请求断言，不仅凭 `<dialog>`/类名判断角色。

相较于全部改 React 或逐页加 CSS，沿现有入口可以删除旧视觉决定，且不触碰输入节点、iframe、草稿与写锁。

### 2. 连接状态只投影到它的原位，不跨模块抑制通知

Core Settings `app.ts` 保留现有 `readAvailability()`、视图/身份/代次守卫、有界重试和 `adapter.connection()` 的 GET。用原位共享状态/重试呈现替代同次故障的双重投影；相同未恢复事件不反复重建或向 live region 重新发布，匹配的可达性确认才清除。保留模型、默认 Work、健康等独立读取错误，以及不同对象/动作的未知或失败。不能按文案全局合并，不能靠 CSS 隐藏一份仍会播报的消息，不能只留下可关闭的通知。测试按真实路由 `core/availability`、`core/admin/models`、`core/admin/default-work` 返回合成事实，避免夹具 404 混成产品错误。

`apps/ui-shared/notices.js` 负责临时展示、去重和定位，不接管准入或恢复。不是为了只剩一个全局 Store 而合并 Workbench 与 Settings；验收当前上下文有效宿主、同一事件输出及遮挡情况。字段错误与必要状态使用已有内联角色，保留错误关联、准入解释和原对象恢复。`DWUI-WORK-READ-ALERT-001` 仍由 Workbench 归属守卫与回看处理；后台、模态占用、晚到、身份切换不补弹，不把所有 `WORK_UNAVAILABLE` 改成阻断 Alert。

### 3. 按生产入口验收，删除和采用同时完成

下面是领取任务后逐入口登记的底表。沿实际动作/页面和适用状态拆分，不按模板文件数量，也不以共用 `<dialog>` 合并验证。每行的待核点以源码、实际渲染和现有断言共同确认；结果在本 change 的 tasks 或所属验收附件记录「迁移／已合规／保留例外」及证据，不为此新设开发资料目录。

| 入口与主 owner | 应核对的分支/行为 | 现有验证接点 |
|---|---|---|
| `public/index.html`、`entry.ts`、Desktop `app.ts`：启动、登录、连接、CLI 默认 Core | 脚本/样式未接管的重载与返回、首读、Cookie/权限、原地址、切换确认和只读恢复。默认地址不覆盖当前连接；状态、输入与进度槽一致。 | `local-auth`、`preferences`、`native-auth`、`private-entry.mjs` |
| `app.ts`、`ui/`：账号、语言、About、Works 与生命周期 | 账号 Dropdown、语言二级选择、与来源独立的 About；搜索/列表和卡片、首读骨架/空/失败、新建和删除、Start/Open、停止确认及无对象的已知任务。 | `ui-page-matrix.mjs`、`language-switch`、`about-read-feedback`、`v6-controls`、`operations-v6` |
| `app.ts`、`export-panel.ts`、`ExportFlows` 与相关 owner：Import、Export、日志导出 | 导入 Inspect/文件和命名/私有提醒、准入/未知与原 Operation；非模态 Export/recovery、原 ID、进度与下载出口；日志进度/部分成功、失败与原记录。关闭不提交也不另建任务。 | `operations-v6`、`feedback`、`browser`、原导出契约 |
| `app.ts`、`work-chrome.ts`：Services、独立 Service 外壳 | Service Header、选择器含管理子视图、端口/详情/控制和日志、Focus/退出、唯一 Show/Hide Chat、独立页 Back to Work。保留同一 Service 文档、权限及其可用性原位恢复；独立页保留原来不适用的 Chat/拆分规则。 | `workspace-hierarchy`、`browser`、`ui-page-matrix.mjs` |
| `app.ts`、Chat 展示模块：Chat、Session、Run | 辅助栏/聚焦/常规共用输入、图片预览、Model/Thinking 纯值、Session Popover 新建/重命名/删除、原位置读取失败与 Run 详情；保留草稿、输入法、历史、未知提交、不重发。 | `feedback`、`workspace-hierarchy`、`browser`、现有 Chat 契约 |
| `app.ts`、Files/配置 feature：Files、Work Settings | 文件工具栏、预览/编辑、目录、上传覆盖/传输/批量删除/WebDAV；Skills、Pi Packages、AGENTS.md/Advanced、来源和安装确认、保存与 Apply、未保存决策和 Work 读取 Alert；保留原返回、草稿/准入与读回。 | `work-read-alert`、`operations-v6`、`browser`、`workspace-hierarchy` |
| `app.ts`、`overlay-role.ts`：对象检查 | Work Info 锚定、Work 操作记录非模态；Pi Requests 列表/详情、包详情 `>=900` 非模态、窄屏按既有模态且不改方向；过滤/分页/已读位置保留。 | `modal-presentation`、`operations-v6`、`workspace-hierarchy` |
| `core-settings/{app,components,quick-setup,model-management}.ts` | Core Settings 状态、About、Runtime、模型、默认 Work、Skill/Package 库与 Operation；外壳、模型测试/选择/启停删除、库操作及子窗/未保存分支。Quick Setup 全页、选择已存模型/模型测试/离开草稿三类子窗；连接失败单一，字段错误内联，独立写结果不被吞。 | `onboarding`、`v6-controls`、`ui-page-matrix.mjs`，补连接只读与居中框体对照 |

逐项核对 active markup、构建输入、选择器命中及直接消费者：无消费者的 `.toast`/`.toast.visible`、旧壳和旧视觉规则删除；若仍供非模态布局、启动回退、作用域布局或兼容夹具使用，移除本次替代部分且注明保留原因。`public/operation-panels-v6.css`、`public/workspace-service-chat.css` 里的对象布局不因名称旧而删除。不得修改生成文件来掩盖源残留。共享文件同时有 Console 夹具消费者时保持原职责并运行受影响的夹具回归；不顺带改旧 Console。

### 4. 小范围静态检查配合真实渲染

扩展 `scripts/check-ui-language.mjs` 的生产源检查，针对本批退出的组件路径和业务局部重新定义角色默认的明确模式，输出位置；以正/负合成夹具证明可判定的规则，保留合法页面布局、原生控件和启动回退，不建通用 CSS/UX 规则引擎。保持 `check-webui-boundaries.mjs` 的依赖方向和循环检查，新增窄入口按真实依赖处理。静态规则不能证明 CSS cascade、视图归属或可访问名称，由已有 Playwright 补计算样式、可见性/可达性和行为断言。采用说明记录角色、入口、例外依据及对应检查，新增或修改入口随改动试相应状态。

## Risks / Trade-offs

- [重复样式或作用域串扰] → 核对胜出的具体规则及最终资产。比较同一主题下的实测框体、遮罩、控件和动作；业务允许不同宽度或内部布局。测试 Bootstrap 降级、托管首设、独立 Service 外壳，以及第三方 iframe 不重挂、样式不串入。
- [新样式改变焦点/紧凑时动作不可达] → 基准 1440 和 360 CSS px，浅深、中英代表性组合；加 360×320 短视口、长中英文和 899/900 边界。验证适用的 44px 单行标题栏及 44×44px 关闭热区、可滚动正文/动作、无横溢、即时开关、Escape、原外点资格、合法回焦。模态嵌套、停止/删除/覆盖、脏草稿和未知锁分别查关键路径。浏览器可访问名称、live region 和焦点测试不等于真实读屏认证。
- [夹具/环境与生产问题混淆] → 在同版 Core/CLI 冒烟核对最终嵌入资产和真实入口；合成业务状态和真实宿主分别标记。CLI 控制通道阻塞复测，若仍失败保留实际报错和未验项，不降级安全检查、不修改产品启动配置或清理其他安装资源。不以合成入口替代真实入口通过。

## Migration Plan

1. 确认上述生产入口覆盖和已有回归基线；建立同角色计算样式和连接反馈的可复现检查。
2. 先落共享角色、Dialog 和反馈，逐批迁移启动/Works、Work 各区域、Core Settings/Quick Setup。每批迁移、删除被替代规则与对应测试一起完成；可独立审阅，不单独发布或混用两份活动实现。
3. 补采用说明与既有静态/浏览器门槛。用 `npm run build -w @piwork/desktop-webui` 经 copy-static/Tailwind/同步链产生 `internal/desktopassets/static/`，用 `make check-generated-ui` 查漂移，`make build-go` 重建 Core/CLI；在最终版本核验托管、CLI 与适用入口。
4. 源、相关测试及嵌入产物作为一致版本交付；要回退按批次同时回退其消费者和生成物。没有数据迁移、开关、外部发行；本次不处理其他 OpenSpec change 的同步/归档。
