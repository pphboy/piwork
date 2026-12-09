## 1. 目录控件与状态反馈

- [x] 1.1 在目录标题区、已确认空集合和行快捷区用纯图标呈现新建、导入、打开、启动、重试和检查，沿用现有路由、动作和数据属性。扩展目录浏览器用例断言语义图标与具名入口；验证空集与无匹配区分、创建/导入打开原流程、打开 Work 命中原链接且不写入、Start/Retry 只命中原 Work 且不会误导航、检查只读、Work 内页快捷动作不变。
- [x] 1.2 在目录顶栏、标题、搜索/清空、视图切换、刷新、行快捷及菜单触发器统一低强调样式和中英文提示。沿用共享组件、主题令牌、忙碌与焦点规则。在生产 Chromium 用 `works-chrome` 和相关目录用例验证鼠标 Hover 与 Tab 可见提示、提示不遮挡其他动作、焦点轮廓、选中/展开与 Hover 不同、等待保留固定控件槽且不重复触发；回归 Core 锚定诊断、全局/行菜单的目标、原权限和 Escape 回焦。
- [x] 1.3 收敛目录的表头、List/Grid、标题与工具栏局部布局，保持状态、名称、标识和原页脚信息。在 `browser.test.ts` 的 Work List 场景和 `works-chrome.test.ts` 中补充或复用宽屏（1440px）/360px、中英文、浅深主题的组合检查：无整页溢出、长名不挤动作、List 跨行对齐、Grid 固定菜单槽、搜索和切换保持已筛选结果且不触发业务操作。对照评审原型，查看默认、Hover、键盘焦点和窄屏的生产渲染。

## 2. 生产整合检查

- [x] 2.1 通过 `npm run build -w @piwork/desktop-webui` 生成并同步 `internal/desktopassets/static`；运行 `make check-generated-ui`、`make build-go` 及适用的 UI 语言、架构边界和资源装载检查。运行上述生产浏览器定向用例与相关生命周期、共享菜单回归，记录已测、未测及必要证据，不以合成夹具冒充真实 Core/Docker 结果。
- [x] 2.2 复核实现、生产资源和规格增量的对应关系；运行 `openspec validate task-6cb769603bfe --type change --strict --no-interactive` 与 `git diff --check`，确认无其他页面、API、配置或依赖变更。

验证记录：Chromium 使用生产 Desktop 资源和合成 Core 响应，覆盖 1440px／360px × 中英文 × 浅深主题 × List/Grid，并验证目录动作、真实链接、搜索、等待、键盘回焦和诊断菜单。Go 构建、嵌入资源装载和生成一致性检查通过；未运行真实 Core/Docker 生命周期或发行。

## Workflow follow-up

- 验收后按仓库流程同步主规格与归档本变更；按实际观察记录结果，不自动发布。
