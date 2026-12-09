# Tasks

## 1. Work 信息 Popover

- [x] 1.1 按 A v2 调整 `work-info` 模板、作用域样式与双语资源：名称与已确认状态优先，完整属性可读，移除内部折叠、直接显示三个底部入口，保留具名关闭与原条件下的「检查原 Work」。在 `browser.test.ts` 与 `feedback.test.ts` 验证 Work 行/详情头部两个来源、显式 Work 绑定、无折叠、长 Work ID/网络标识及完整复制与失败反馈；复验外侧可用动作一次生效、Escape 回合法来源及开关不提交写入。

## 2. 后续检查器

- [x] 2.1 局部调整操作记录和原 Operation 详情的标题、平铺列表、状态以及动作层级，保留原技术详情及动作。用 `feedback.test.ts` 的邻接场景核对两个入口默认全部、当前任务快捷入口仍预选当前、筛选与失败历史从同一 Work 取得、详情保留完整原 ID 和原核对条件；检查打开、筛选、只读核对无生命周期或 Run 写入，条件检查不重发原命令。
- [x] 2.2 调整独立导出恢复的紧凑布局，保留原快照查询、字段、原操作链接和已有下载/恢复分支；用 `export-presentation.test.ts` 和 `feedback.test.ts` 验证匹配快照、错 Work 拒绝、长标识换行、原下载动作可达与查找不创建新 Export，并回归当前导出进度不受影响。更新 `browser.test.ts`、`feedback.test.ts`、`real-core.mjs` 中仍要求展开 Work 信息的路径，保留针对原 Operation 技术详情的折叠断言；确认无旧入口选择器残留。

## 3. 集成验证

- [x] 3.1 在构建后的 Desktop 用 Chromium 验收桌面及窄短视口（覆盖 360 CSS px）、中英文与浅深主题：对照 A v2 检查密度和信息层级，长标识不撑出横向滚动，动作可通过局部滚动到达，三个后续检查器保持贴右、无背景遮罩或焦点陷阱。记录实际覆盖及未运行的真实 Core/Docker 场景，必要截图归入本变更，临时输出置于 `dist/`。
- [x] 3.2 运行 Desktop 构建、受影响的 Chromium 回归、`make check-generated-ui`、`make build` 与 `git diff --check`；确认托管与 CLI 使用同版嵌入资源，当前导出进度及其他检查器未被局部样式影响。核对 OpenSpec 严格校验，无未授权的行为、依赖或配置变更。
