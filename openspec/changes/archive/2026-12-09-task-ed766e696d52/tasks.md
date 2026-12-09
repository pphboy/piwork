## 1. Works 顶栏与连接诊断

- [x] 1.1 按 A 第 4 版调整 Works 顶栏与 Core 诊断浮层，复用共享样式、语义图标、锚定与现有只读动作。用构建后的 Chromium 页面检验 44px 基准、Piwork 品牌、纯图标和中英文名称/提示、宽屏与 360px 的浅深主题、长地址与错误无裁切、列表位置不变、外侧点击不拦截原动作、拖选不误关、键盘打开及 Escape 回焦。
- [x] 1.2 在连接定向回归覆盖 Core 可达但部分能力不可用、不可达或状态未确认、延迟检查和失败：核对独立状态、真实合成地址、检查时间和错误；检测重复检查不追加请求、失败不刷新确认时间、检查不写业务数据，既有启动恢复入口仍可用。

## 2. 全局菜单

- [x] 2.1 复用账号菜单实现 Works 的「更多」入口及 Core 地址去重；扩展既有 hosted/standalone、管理员/普通用户及私有模式用例，确认适用的身份与命令、二级语言选择、键盘与 Escape 回焦，以及非 Works/启动恢复菜单行为保持。不触及 Work 行菜单。

## 3. 资源与集成验收

- [x] 3.1 执行 Desktop 构建、类型/Lint 及以上定向 Chromium 回归和邻近的 Work 目录导航用例；用 `make webui-assets`、`make check-generated-ui`、`make build-go` 同步并核对生成物，在隔离的托管和 CLI 入口确认服务相同的新版 Desktop 资源。
- [x] 3.2 执行 `node scripts/check-ui-language.mjs`、`node scripts/check-webui-boundaries.mjs`、严格 change 校验与 `git diff --check`。确认并行 Work List 任务的布局没有被覆盖；在本变更记录实际通过项和未测项，临时输出放 `dist/`。

## 验收记录

- 在含 Work List 提交 `2c17011` 的任务快照上，构建后的 Chromium Works 专项 15/15 通过（含中英文、1440/360 CSS px、浅深色、键盘/悬停、锚定浮层和五种部署/角色组合）；同组相邻与单元回归合计 153/153。账号菜单定向 10/10，另选现有浏览器及反馈回归 15/15，含原生 CLI 的 Work List Grid/List、行菜单、目录导航和启动恢复。Work List 样式源码与 `2c17011` 完全一致。
- `make webui-assets`、`make check-generated-ui`、`make build-go`、Desktop 类型/Lint、UI 语言、WebUI 边界、严格 change 校验及 `git diff --check` 通过。Go 的 `internal/webapp`、`internal/cli` 测试通过；`internal/desktopassets` 无独立测试文件，由生成校验和入口比对覆盖。
- 隔离网络中的原生托管 Core 与 CLI Desktop 实际 HTTP 资源比对通过（运行 `2026-12-09T01-20-12-928Z-2995271`）：两端 UI 输入哈希均为 `7564fd9759f819a40f9953554178cd8568f97b13cdc8f9badcd7e53803766561`；102 条资源路由内容一致，资源树摘要均为 `0b24168306ffc227f52ec938655c67c39b570f1006bd91cbd64f8a35569ccfca`。
- 未运行全量测试、非 Chromium 浏览器、真实 Docker/Work 生命周期及模型/Agent 验收；原生资源比对不等同于上述运行验证。额外调查在未含本变更的基线复现了 `action-hierarchy` 的 9 个 Work 菜单 VM 抽取失败和 `navigation-review-regressions` 的 7 个导航 VM 抽取失败，不计入本次通过项，也未修理无关夹具。临时执行日志在 `dist/works-chrome-native/`。
