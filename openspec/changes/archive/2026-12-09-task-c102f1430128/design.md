# Design

## Context

参见 `proposal.md`。采用已选原型 A v2（会话预览 `msg-b09a609020c7`，`work-info-inline-actions-v2` 附件）。它说明布局和信息层级，不覆盖真实状态、已有条件动作、焦点/键盘规则或生产文案。当前 Work 信息的历史和原导出入口位于 `details.work-diagnostics`，原任务入口在底栏；现有操作视图与独立导出恢复已经是右侧非模态检查器。

## Goals / Non-Goals

- 复用现有浮层与主题，把工作限定在 Work 信息及该链路的记录列表、原详情和独立导出恢复显示。无新浮层框架、状态 owner 或依赖。
- 不将后续界面改成居中弹窗或锚定小弹层，不合并查找原任务与历史入口；只移除 Work 信息里的折叠，不动原 Operation 的技术详情 disclosure。

## Decisions

1. **入口集中，内容仍分层。** 在 `apps/desktop-webui/src/app.ts` 的 `work-info` 模板用名称/状态概况、紧凑属性列表和低强调动作条替换折叠。保留具名关闭，条件动作留在现有判断下；窄屏允许按钮和长标识换行，短屏在浮层内部滚动。沿用显式 Work ID、已有 `copy` 及失败时显示原值的反馈。`src/i18n/app.js` 保持中英含义一致；无消费者的旧折叠标签查明后再删。
2. **保留现有导航与数据所有者。** `src/app.ts` 的 `openModal`/关闭回焦、`src/overlay-role.ts` 的角色、记录读取/过滤和 `src/export-panel.ts` 的状态投影仍由现有路径负责。`work-history` 与 Work 信息里的 `find-work-task` 都到 `operations`（全部），现有当前任务入口仍预选当前；`operation` 接收原 ID；`find-previous-export` 到 `export-recovery`，复用原快照查找、下载、进度链接和已有有效退出/恢复动作。条件性 `check-work` 保留原来单条、多条或仅更新状态的处理，不按原型中的单条示例写死。不要为了换样式改变请求处理、观察/重试或上下文失效保护。
3. **局部样式优先。** `public/style.css` 与同层现有操作样式（`public/operation-panels-v6.css`）使用实际面板作用域，复用 `src/theme.css` 和现有控件、图标及状态色；采用短标题栏、平铺记录、正文细分隔和动作主次，不复制预览 CSS，也不扩大通用 `.modal`、`.inspector-drawer` 或 `.export-panel` 的行为。将现有失败/未确认提示与可点击完整原 ID 放在可读位置，错误不靠颜色单独表达。按当前 UI 组件采用说明选型，保持原有独立导出恢复模板的字段/动作分支。

## Risks / Trade-offs

- 样式选择器影响其他检查器或当前导出进度 → 逐面板限定样式，运行原导出进度及浮层角色的邻接回归。现有两项 Works 顶栏/行菜单工作与本变更独立；整合时核对真实菜单挂载与触发器，不覆盖其他改动。
- 长标识、双语或短视口挤出操作 → 验证文字换行、局部滚动和主要动作可达，不靠截断或缩小正文解决。
- 模拟示例被误当成生产契约 → 用生产构建与合成 API 响应验证点击、原对象、反馈和请求副作用；原型证据不替代实现验收。

## Migration Plan

无数据迁移。按既有构建同步 `internal` 下的 Go 嵌入 Desktop 资源，托管与 CLI 同源消费；回退应用改动及对应生成物即可。
