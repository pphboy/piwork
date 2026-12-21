# Design

## Context

用户两图分别标注 Chat 每轮的更多图形、Works 刷新和菜单及行内动作；已选 `chat-run-icon-v1`（A），不是常显重复文字的 B。以下基于 `2ea02f0` 的现行实现，交付按实际候选复核。

- `apps/desktop-webui/src/app.ts` 的回复执行摘要用 more 画直达详情，`overlay-role.ts` 把 `run-details` 分为 drawer。已有 `work-inspector.ts` 的 `inspectorPanel` 和 `request-inspector.ts` 共用栏头、正文和关闭行为，没必要再造容器。
- 用嵌入 `style.css` 和对应类名最小复现：刷新和顶部更多均 32×32 但前景色不同；行内复制/打开 40×40，更多 36×36；执行摘要局部宽高 28px 叠加共享最小高度后为 28×40。`workLink` 即使无文字也取 14px。此处是局部测量，不是全页面验收。现行 DUL-PRIMITIVES-002/003 和 DUL-TOOLTIP-001 已规定状态，缺口在图形、热区与最终样式的组合。

## Goals / Non-Goals

**Goals:** 按 A 纠正详情与菜单的动作暗示；让同类按钮的可见反馈可比较、整个命中区可用、业务状态可分辨。复用既有 UI 规范及应用入口，用真实页面而非样式声明验证。

**Non-Goals:** 不重写整套界面、改变业务准入或所有图形，不按原型改菜单项、导航和 Service 内容；不把消息内 Activity、提交状态、操作记录或包详情统一迁到右栏。不新增存储、自动重试、组件库或主题选项。

## Decisions

### 1. 同一右栏只切换内容

```text
Work 主区域（Service / Files） | Chat ⇄ Run 详情（按明确 Run 切换历史）
                               | 同一位置亦供 Work 信息、Agent 请求使用
```

- 在 `app.ts` 现有 inspection 分支接入具名 Run 检查视图，复用 `inspectorPanel`、`public/work-inspector.css` 和既有双语文案；详情展示只消费必要事实与具名动作。沿用 shared-chat / shared-inspector 的隐藏与恢复，检查专注、主 Chat 和窄屏分支，不移除重建聊天和 iframe。关闭与合法回焦复用 Work 信息的选择区、滚动和布局恢复路径。激活时聚焦栏头，Esc 只退最内层；原触发器已失效时回当前合法来源，不复活失效 Session。切换检查对象互斥，明确导航优先，不叠加返回栈。
- 追踪 `app.ts` 的本轮 `run-details`、`active-run`、历史/恢复及反馈详情入口；同一 Chat Run 查看行为走一条路径，移除被替代的模态渲染、角色及专属选择判断，保留真正阻断对话框的原保护。沿用 `runFacts`、模型错误帮助、临时清理信息、技术详情、历史和取消准入；不把其他对象的检查器或既有内联恢复操作改成 Run 查看。
- `adapter.ts` 继续持有 `loadRunDetails`、临时清理读取、活动观察及 `cancelRun`；视图只保留本次查看的来源、显式目标和读取状态。原 `modalChoice` 保护改由当前检查选择及既有身份/路由校验承担，区分来源 Session 与目标所属 Session，已知时核验目标。首读等待、已确认内容与失败按同一目标投影，关闭、换目标或退出后晚响应不能改当前显示。历史选择不能写入活动槽，取消沿用能力分支及已有动作锁，点击时只允许明确匹配的活动 ID，不回退取消其他 Run。无隐式提交或重放。

### 2. 可见反馈不等于按钮外框

- `apps/ui-shared/tokens.css`、`form-controls.css` 定义同角色的图形、前景、反馈底和状态来源；`controls.css`、`feedback-primitives.js` 继续负责等待与图形几何。优先用居中、无指针事件的独立背景层或等效方式，命中、焦点与提示仍锚定真实节点，避开现有提示、角标与进度层。普通入口 16px、约 1.45px 视觉笔画、32px 方形反馈底；更大热区不裁掉，较小的普通入口为反馈留足空间。不能把所有外框强改成 32px，否则会缩小行内、关闭和顶栏的命中范围。
- `src/ui/primitives/button.tsx`、原生模板、`ui/account-menu.tsx`、`ui/command-menu.tsx` 以及按钮形态的链接使用相同角色；修正纯图标误用行内尺寸，保留文本旁 14px。保留 `<a href>` 原生导航与菜单/切换语义，不把链接改成模拟按钮。核对 `public/works-directory.css`、`style.css`、`app-shell.css`、`workspace-*.css`、设置及首设延迟样式、独立外壳与弹层实际覆盖，删除冲突而非叠加页面特例。记录受限槽位（如输入区发送/附件）、状态角标、危险或选中等必要差异和原因，不以页面名作为例外理由。
- 按钮跟随自身热区，即时开始约 120ms 颜色缓出，悬停只洗底，按下再加深，移出/释放恢复；无位移、缩放或面板动画，减少动态效果时直接终态。菜单高亮跟实际展开且不被 hover 覆盖，开关跟真实状态，保留 2px 可见焦点、500ms 悬停及键盘即时提示。核对主、次、低强调及危险文字/图文按钮，特别是 hover 和 active 复用同色的分支。禁用不冒充可用；等待沿用原动作所有者及固定槽，刷新完成原位恢复，复制按真实成功/失败反馈，不用原型定时器推断成功。

## Risks / Trade-offs

- 只比元素矩形会错过真正画出的底色和命中边界 → 在最终 CSS 生效后对照图形、背景层、前景、行高亮、相邻位置和指针边缘；用原生、组件和链接交叉检验。保留 A 的低干扰入口，以准确双语提示补足图形可发现性。
- 旧测试用 `#modal` 间接证明详情正确 → 在 `test/browser.test.ts`、`recovery-*`、`overlay-role.test.ts` 和 `chat-controls-real-core.mjs` 等实际消费者改查栏内目标，保留对模型、状态、原 ID 与业务请求的断言。模拟交错读取时验证新旧对象与回焦，不能仅更换选择器。
- 共享变更影响面大 → 先按 `controls`、`works`、`a1-shared-rail`、`chat` 和其他触达分支定向检查，稳定候选跑适用 Desktop 完整集合。整合后用真实 Core/CLI 与重建资源在 Chromium 核对两图路径、浅深、中英、宽屏与 360px、减少动效、失败和恢复；按风险分配组合，设置和首设按适用宿主检查。证据在本变更内记录页面、状态、例外、未测及合成数据边界，临时输出进 `dist/`。

## Migration Plan

无数据迁移。功能与对应测试和嵌入资源同步，`make webui-assets` → `node scripts/check-generated.mjs ui` → `make build-go`；按仓库约定分开控件与右栏的提交。回退时成组还原对应实现、测试与生成资源，不保留两套 Run 展示路径，不对外发行。
