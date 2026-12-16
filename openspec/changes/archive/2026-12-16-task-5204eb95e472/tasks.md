## 1. 近期访问记录与身份接线

- [x] 1.1 在 `works-directory.ts` 的近期列表所有者接入标签页会话存储，只存有序 Work ID 与隔离标识。扩展 `works-directory.test.ts`，直接验证记录跨实例读回、去重顺序、最多展示五个就绪项、修剪生效、作用域不匹配和无效／不可用存储退回页内行为。
- [x] 1.2 在共用 `app.ts` 接入 `adapter.ts` 的已确认身份和目录事实，沿用真实进入判据、撤权、已确认删除和完整目录读回，保留加载／失败时的记录。沿用 `a1-directory.test.ts` 及现有导航夹具添加或扩展 Playwright 用例：两个 Ready Work 实际进入、返回、整页刷新、顺序与链接目标；失败后重试、已确认删除／撤权后不复现旧入口、Core／身份切换隔离（用相同合成 Work ID 排除仅靠列表不重合的假通过）。继续验证不新增 Start 或目录 Service 预取，不改变筛选搜索。验收采用 `npm run test:browser -w @piwork/desktop-webui -- a1-directory a1-work-canvas`，覆盖托管及 CLI 模式的实际浏览器渲染与交互。

## 2. 共用资源与集成交付

- [x] 2.1 运行 `make webui-assets` 同步 `internal/desktopassets/static`，重建两个宿主（`make build-go`），核对 `make check-generated-ui`、Desktop `typecheck`／`test:unit`、`node scripts/check-webui-boundaries.mjs` 与 `git diff --check`。确认无不相关生成物或布局变化。
- [x] 2.2 用候选生产资源在隔离托管与 CLI 入口核验「打开 A → 打开 B → 返回 → 同标签整页刷新 → B、A 并重新打开对应 Work」。允许使用合成 Work 响应以隔离运行时；记录实际入口、浏览器交互及通过／未测范围，不将夹具结果宣称为生产 Docker 或账号验证。对变更执行 `openspec validate <change> --type change --strict --no-interactive`。

## 验证记录

- Desktop typecheck、单元测试（948 项）、`a1-directory a1-work-canvas`（10 项及两个导航探针）、WebUI 边界、增量源码风格、资源一致性及 `git diff --check` 通过。`make webui-assets` 只更新 `adapter.js`、`app.js`、`works-directory.js`，无样式改动；`make build-go` 用 Go 1.25.5 重建 Core 与 CLI。
- `apps/desktop-webui/test/work-chrome-hosts.mjs --recent-works` 在独立网络、`/tmp` 和数据目录下使用已重建的宿主：托管从 `127.0.0.1` 的 Core UI 端口进入，CLI 从 `desktop.localhost` 的 CLI Desktop 端口进入。Chromium 在各自同一页面实际进入 A、B 的 Files，回目录后执行整页刷新，验证 B、A 及两条链接重新进入对应 Work；目录未预读 Service，未发出 Start。
- 两入口的嵌入资源和本地会话由实建宿主提供，Work、运行状态及 WebDAV 用合成响应。未测生产账号、Docker Work 运行或跨浏览器恢复；不承诺关闭标签页重开或跨标签页、设备同步。

## Workflow follow-up

- 按 Task 交付流程同步 `desktop-webui` 主规格并归档本变更，核对合入版资源与定向验收；不发布或部署。
