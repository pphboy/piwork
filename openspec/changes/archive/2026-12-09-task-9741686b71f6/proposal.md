# 生产 Desktop 统一采用共享组件并清理遗留 UI

## Why

生产 Desktop 已有共享组件，但原生模板、React/Radix 与管理页的旧选择器仍能分别决定同一角色的外观。360px 深色下 Quick Setup 确认框与普通居中 Dialog 的圆角不同；Core Settings 的同一次连接失败在正文和浮动通知各出现一次，并各有重试入口。

## What Changes

- 对托管与 CLI 共用 Desktop、独立 Service 外壳、托管 Core Settings 和 Quick Setup 逐入口采用现有基础控件、浮层、Dialog 和反馈规则。包括启动/连接、账号/语言/About、Works 与生命周期、传输/日志、Services、Chat/Session/Run、Files、Work Settings 和对象检查。允许原生与 React/Radix 并存，不要求重写布局或渲染。
- 同类控件共享角色、主题、尺寸、图标和状态；居中模态共用框体、遮罩及紧凑布局。按任务选择 Dialog、Alert、Popover、菜单、Sheet 或 Inspector，保留既有关闭资格、Stop 无 ×、Work 信息锚定、Work 操作记录和 Export 非模态、请求及包详情的 900px 分支。
- Core Settings 连接失败只在所属区域呈现一次同因反馈和只读重试。不移除独立读取失败及原位恢复。字段错误、准入/局部状态、普通通知与阻断 Alert 各归其位；Work 目标读取 Alert 保留既有单次提示、对象回看与上下文隔离。
- 在确认消费者后清除已替代的 toast、弹窗壳、重复反馈与视觉覆盖。把共享入口与例外写入既有组件采用说明；通过现有静态检查和生产资产浏览器用例防止回退。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：明确全生产入口采用同角色默认与共享规则；原生、React/Radix 和 Settings 居中模态共用可验证的主题框体、遮罩及紧凑布局。
- `ui-language`：Core Settings 对同一次连接失败保留原位单一呈现和只读重试，不并列同因浮动通知。

## Impact

- 影响 `apps/desktop-webui/` 生产模板、局部样式、组件、反馈接线、现有测试与 `apps/ui-shared/` 必要的共享规则；按构建链同步 `internal/desktopassets/static/`，以托管与 CLI 实际入口验证。共享源若影响旧 Console 夹具，核对原有消费者，不迁移旧 Console。
- 无新库、主题开关、接口、协议、存储、业务重试或外部发布。保持页面信息架构、Service Header 唯一 Show/Hide Chat、真实 Service iframe、权限及原业务 owner 的目标、草稿、返回、确认和写锁；保留启动资源失败的静态降级。第三方 Service 页面、全量视觉重做和读屏认证不在范围内。
- 以生效的 `redesign-work-settings` delta 约束现行 Work 流程，本变更不修改或归档该 change。
