# Design

## Context

两类宿主通过同一套 Desktop 资源显示本变更的三个表面。选定会话预览 `msg-8ba0db022791` 的 A（`work-header-tabs-v1`）为布局依据；原型展示模拟状态，不是业务或真实版本数据的来源。正式文案使用与 README 一致的产品含义，不改 README。

## Goals / Non-Goals

只调整呈现和被选定移除的设置返回入口。业务状态和导航安全沿用各自现有 owner，不引入新的响应式状态、路由、数据字段或互动模式。托管的管理页 `/#/core/about` 不随弹窗重排。

## Decisions

1. **设置页头使用原布局与原导航。** `apps/desktop-webui/src/app.ts` 的 `settingsFrame` 留下语义标题、现有标签与状态区，只去掉页头的 `back-work` 控件；该 action 另有独立 Service 等消费者，不能全局删除。`public/work-settings-v6.css` 配合现有外壳的可见状态、可用宽度、共享令牌呈现原型 A：宽屏展示标签和右侧状态／动作，窄宽度允许重排；视觉隐藏标题不将其移出无障碍树，标签选中和键盘焦点各自可辨。沿用 `tab-Services` / `tab-Files` 的 `guard`，不以替换返回入口为由清草稿或重写历史。`settings-read-feedback.ts`、Adapter 与执行已有读写是状态来源；不删保存／未知／Apply 控件和反馈。相比 B，不在侧栏明确标识设置时重复绘制标题或引入分段控件。
2. **Files 列头同路径栏表面。** `public/workspace-files.css` 中 `.file-head` 与 `.files-toolbar` 共用已有表面令牌；核对 `public/style.css` 的后续通用声明和 `src/theme.css` 的深色覆盖，消除实际挡住局部值的声明，不改同组其他表头、footer 或基础主题令牌。无需改文件 DOM 或新增颜色。实际计算色而非 CSS 文本为验收依据。
3. **About 以简介及真实版本为主，详细信息按需阅读。** 在 `app.ts` 的 `about-piwork` 和 `productInfoMarkup` 中复用现有共享 Dialog、Logo、转义和原生折叠控件；`src/i18n/app.js` 双语。推荐文案：「和 AI 一起构建、运行和改进应用。应用、数据和对话都保存在 Work 里，可以一起迁移或分享。」复用已有组件真实身份与字段，分别提供构建详情和更新日志；底栏只渲染一次固定 Releases 链接。`adapter.ts` 的 `loadAbout` 仍独立加载本机与连接 Core；沿用最后确认时间、404／不可达、无精确日志或未提供事实。刷新保持只读及原等待反馈；不让长 commit 或日志撑破 Dialog，不为折叠引入持久化状态。用既有打开入口，关闭恢复焦点及 Work 上下文。

## Risks / Trade-offs

- 设置页现有测试显式点击旧箭头。只将依赖该页头按钮的用例迁移到当前 Work 的 Service／文件导航；为取消离开、实际离开、保存及显式 Apply 保留行为断言，独立 Service 返回用例不替换。以现行 `DUL-CONSISTENCY-004` 为基线；同名条款曾出现在已有 `redesign-work-settings` 草稿，本任务不修改或归档该其他 change。
- 样式共用与构建嵌入容易造成后加载覆盖或两宿主验证错位。用实际 CLI、托管资源核对主题表面、可访问名、窄屏与长内容；夹具可合成版本读取和状态，不算真实 Docker 或模型验证。

## Migration Plan

无需数据迁移。通过现有资源链同步嵌入，两宿主重建；如回退，应随源码同步回退嵌入资产与相关规格。
