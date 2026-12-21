# Design

## Context

截图 `A-9cadaa4f5762` 显示旧行提示向左盖住相邻图标。选定的 `works-hover-delay-v1`（B）定义停留手感与视觉，不是实施范围上限。`apps/desktop-webui/src/ui/primitives/tooltip.tsx` 的 `registerUiTips` 在 `app.ts`、`core-settings/app.ts` 注册，后者装配 Quick Setup；变更前的 `placeUiTip` 按工具栏、行、其他分方向，`apps/ui-shared/form-controls.css` 在 hover/focus-visible 直接显示带 dialog 阴影的伪元素。另有 Chat 独立样式与定位、原生 title、React Tooltip 接口，需要按真实入口核对。

## Goals / Non-Goals

**Goals:** 在已有共享控件层统一控制说明的等待、展示、关闭和位置。业务模块只提供本地化说明、可访问语义和实际展开状态。沿用组件规范 Tooltip 的非交互角色，保留 DUL-PRIMITIVES-001/002/003 与 DUL-OVERLAY-ROLE-001 的热区、洗底和浮层行为。

**Non-Goals:** 不引入提示设置、依赖或通用浮层重构。不改弹窗、菜单、诊断内容、通知、业务状态机或第三方页面；不将原型的演示区、假数据与示例菜单移入产品。

## Decisions

1. **统一触发状态。** 复用 `tooltip.tsx` 的文档级委托与当前目标，管理一次有效等待及可见目标；由显式状态控制展示，取代直接由 `:hover` 显示。以最近的提示控件判定进出，忽略内部 SVG/文字移动。鼠标进入等待 500 ms，换目标取消重计，触屏不制造悬停；可见键盘焦点无需等待。展示前核对连接、目标、当前说明与菜单状态。移出、失焦、Esc、展开关联菜单和失效时清理相应状态，直到新触发才再显示；不抢夺焦点或改变原 Esc 处理。仅 CSS 延迟无法可靠处理 Esc 后仍在原地、节点替换和待显示时展开菜单。500 ms 是判定停留的时间，不是弹层动画或延迟清理。
2. **同一套外观与位置。** 在共享样式按 B 使用紧凑反差底色与文字，无卡片阴影，深色主题反向；沿用可换行、非交互和已有视口边距。优先复用固定定位与实际尺寸测量，取消按区域写死方向：上方居中、下方翻转、剩余边缘避让。沿用滚动、尺寸变化及重新渲染时的定位入口，关闭或更新失效目标。提示须在所属弹窗层内可见，不把所有说明强行挂到弹窗外。保留即时轻反馈与焦点环；不扫描全页寻找空位。A 失去鼠标说明，C 增加常驻文字，均未选用。
3. **按语义迁移，不全局替换 title。** 从 `src/app-shell.ts` 全局命令、`src/app.ts`、`src/ui`、`src/core-settings` 与 `public` 核对实际渲染，包括原生模板和 React 控件。现有 `data-ui-tip` 共用新规则；操作说明型 title 迁移时保留原有名称、禁用原因与状态信息，避免原生提示叠加。名称/路径全文、iframe 标题、Markdown 内容不动。核对 React Tooltip 的生产调用，实际使用的入口复用相同规则并保留描述关系，不新增消费入口。Chat `messageSubmissionMarkup` 的发送中状态与失败/未知按钮接入共享提示，替换 `data-status-label` 的重复展示及 `public/style.css`、`app.ts` 独立偏移逻辑；先核对其他消费者，保留状态语义、详情与恢复路径。

## Risks / Trade-offs

- 上方提示可能短暂遮到上一行 → 这是 B 的已知取舍；保证图示中的「打开」和当前触发器不被覆盖，快速经过不显示。
- 原生禁用、菜单展开、弹窗层级和局部重绘可能令说明消失或滞留 → 用真实按钮、状态及弹窗验证，不能为提示解除禁用、重复命令或新增焦点停靠点。区分菜单实际展开与常驻开关状态。
- `test/works-chrome.test.ts` 已断言行左侧与即时可见 → 改为检验真实停留阈值、锚点、边缘翻转和即时键盘路径，不用单纯加长等待代替负例。用合成业务数据分别验证托管与 CLI 共有路径，托管专属设置和首设只在托管入口验证。

## 实际入口盘点

- 共享 `data-ui-tip` 由 Desktop `app.ts` 与托管设置/首设 `core-settings/app.ts` 的 `registerUiTips` 消费；React `command-menu.tsx`、`account-menu.tsx`、`primitives/dialog.tsx` 以及 Works、Work、Files、Chat 和设置的模板直接产出属性。旧 React `Tooltip` 无消费者，已移除独立实现。
- `app-shell.ts` 全局命令、`chat-markdown.ts` 的内部文件打开、Service 切换和 Chat 模型/思考设置原使用动作型 title；Chat `messageSubmissionMarkup` 另有 sending/failed/unknown 三态及独立 `data-status-label`、CSS 和位置监听。
- 动作型 title：全局命令、Files 内部打开、Work 分隔条、Service 链接/控制、Apply 禁用原因、会话删除禁用原因，以及连接/目录/日志/About 的等待说明迁入 `data-ui-tip`。Desktop 与 Core Settings 的 `action-state.ts` 保存并恢复原说明；设置对话框的 `dialogBusy` 同样恢复原说明。真正主动可见的 `action-slow-status`、恢复提示及状态区域仍保留。禁用按钮不解禁、不增设焦点位。
- 保留名称/路径全文：Works 名称与 ID、Work 标题、会话名称、Service 名称/域名、Core URL、Skill 名称/路径、用户 Markdown 链接标题、iframe 可访问标题；状态摘要及日志错误全文 title 仍是内容全文而非操作提示。第三方 Service iframe 内不注入。
- 原生禁用 Apply 由无额外焦点位的包裹元素承接鼠标；可调整的全高分隔条在上下均放不下时才向侧面避让，握柄与提示分开渲染。提示可见状态由控制器持有：后台重绘清除样式及显示标记时，仅为仍有效的同一控件恢复提示；Esc 和页面切换不会恢复已取消的提示。
- 影响来源是 Desktop 源、公共 CSS；构建链 `make webui-assets` 生成双宿主共用 `internal/desktopassets/static`。不影响协议或部署说明。

## Migration Plan

通过现有 `make webui-assets` 链同步 `internal/desktopassets/static`，检查生成一致性并重建 Core/CLI。无需协议、持久化或部署变更；如需回退，同步回退提示源码、对应测试及嵌入资源。