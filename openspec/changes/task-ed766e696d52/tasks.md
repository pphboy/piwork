## 1. Works 顶栏与连接诊断

- [ ] 1.1 按 A 第 4 版调整 Works 顶栏与 Core 诊断浮层，复用共享样式、语义图标、锚定与现有只读动作。用构建后的 Chromium 页面检验 44px 基准、Piwork 品牌、纯图标和中英文名称/提示、宽屏与 360px 的浅深主题、长地址与错误无裁切、列表位置不变、外侧点击不拦截原动作、拖选不误关、键盘打开及 Escape 回焦。
- [ ] 1.2 在连接定向回归覆盖 Core 可达但部分能力不可用、不可达或状态未确认、延迟检查和失败：核对独立状态、真实合成地址、检查时间和错误；检测重复检查不追加请求、失败不刷新确认时间、检查不写业务数据，既有启动恢复入口仍可用。

## 2. 全局菜单

- [ ] 2.1 复用账号菜单实现 Works 的「更多」入口及 Core 地址去重；扩展既有 hosted/standalone、管理员/普通用户及私有模式用例，确认适用的身份与命令、二级语言选择、键盘与 Escape 回焦，以及非 Works/启动恢复菜单行为保持。不触及 Work 行菜单。

## 3. 资源与集成验收

- [ ] 3.1 执行 Desktop 构建、类型/Lint 及以上定向 Chromium 回归和邻近的 Work 目录导航用例；用 `make webui-assets`、`make check-generated-ui`、`make build-go` 同步并核对生成物，在隔离的托管和 CLI 入口确认服务相同的新版 Desktop 资源。
- [ ] 3.2 执行 `node scripts/check-ui-language.mjs`、`node scripts/check-webui-boundaries.mjs`、严格 change 校验与 `git diff --check`。确认并行 Work List 任务的布局没有被覆盖；在本变更记录实际通过项和未测项，临时输出放 `dist/`。
