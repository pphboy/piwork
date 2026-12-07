# Proposal

## Why

生产 Desktop 和内嵌 Core 设置各自实现按钮、表单和弹层，改一个角色的样式或状态需追踪多处实现，且目前只有浅色。建立唯一的类型化 UI 基础并迁移现有用户路径，既降低重复维护，也让生产界面在深浅两种偏好下保持原有任务层级。

## What Changes

- 建立生产 Desktop 唯一公开的 React/TypeScript 基础组件入口及全局 Tailwind CSS 4.x 入口；共享深浅运行时令牌、控件变体及弹层行为，浅色保留现有基准，深色跟随系统偏好。
- 将 Works、Services、Chat、Files、Work 设置、Core 首设及日常设置的真实控件迁入同一生产系统。保留原生表单语义、非模态选择、模态提交保护、已有快捷键及 Service iframe 连续性。
- 统一浏览器资源生成与主机嵌入链路，补充 TS/TSX lint 和生产回归；确认引用后删除被替代且无消费者的生产 helper、控件 CSS 和叠层逻辑。
- 不改 Go/API、路由、权限、数据、业务状态或用户 Service 的内部样式。不新增主题配置、产品入口、全家桶或宿主运行依赖；旧 `apps/console-webui` 是 v1 测试夹具，不改写或删除。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：为 Desktop 增加跟随系统的深色语义角色，保留浅色基准、紧凑体系与即时弹层；规定生产基础控件的行为及复用要求。
- `desktop-webui`：工作区及 Chat 使用当前主题对应的语义角色，不改变工作区、Chat 或业务交互。
- `ui-language`：共享浅色基准保持不变；Desktop（含 Core 首设及日常设置）应用一致的当前主题，v1 Console 不扩展主题行为。

## Impact

- `apps/desktop-webui` 的入口装配、实际页面、原生表单及层叠边界；`apps/ui-shared` 的活跃共享样式与夹具消费边界；`package-lock.json` 和 Desktop 构建、lint、契约与 Playwright 回归。
- `scripts/sync-desktop-assets.mjs`、`scripts/check-generated.mjs`、`scripts/build-cli.mjs`、`Dockerfile.core` 及其相关检查；Core 和 CLI 继续从 `internal/desktopassets/static` 提供同源资源，启动 shell、watchdog、CSP 和现有资产 URL 保持。
- 完成标准包括生产消费者/删除清单、直接依赖的锁定版本及实际通过、失败、跳过证据；不发布外部制品。
