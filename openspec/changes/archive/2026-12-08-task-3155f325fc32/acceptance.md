# 验收证据

| 检查 | 结果及范围 |
| --- | --- |
| Desktop 类型、维护检查、Go 嵌入资源 | Desktop typecheck、`make check-style check-maintenance legacy-webui-fixtures webui-assets check-generated-ui build-go` 通过；生成无漂移。`go test -mod=readonly ./internal/{desktopassets,cli,webapp,app}` 通过（`desktopassets` 无测试文件）。 |
| 完整 Desktop 套件 | `npm run test:browser -w @piwork/desktop-webui` 共 1802 项：1784 通过、16 失败、2 跳过。16 项均在未修改基线 `0a3711e` 复现：`action-hierarchy` 的 9 项 Work 菜单源码抽取夹具缺少 `currentWorkReadFailure`；`navigation-review-regressions` 的 7 项路由源码抽取夹具缺少 `workReadNavigation` 或 `settingsSectionChoice`。未屏蔽或修改这两组故障。跳过的是实际 Engine 与 X11 原生拖放。 |
| 生产 UI 浏览器回归 | 代表路径覆盖新建／导入、删除、Radix Stop／停止后导出、Service／Session、文件覆盖与未保存、Add Skill／Package、未知结果与只读核对；Work 读取 Alert、原操作历史双入口、Agent 请求 899／900 断点、Work 信息长 ID／复制和外点一次、最内层 Escape 与合法回焦均通过。Agent 分页、详情返回后，同页 Service iframe 节点及文档、Session、草稿、阅读位置保持。模拟旧 Work 操作读晚到不会替换新 Work 面板，也无写入；同时回归已有 Service、Session、身份过期路径。 |
| 托管设置与首设 | `private-entry.mjs` 通过，包含阻断作用域样式时最内层 Settings 子窗可关闭、原恢复警告可操作并回迁。`onboarding` 验证模型启停删取消或过期不写入、原对象合法单次提交、依赖拒绝及未知只读核对；首设保留草稿、语言重渲染的合法回焦、旧 Test 不覆盖新视图及改选不自动 Save/Test。使用开发入口和合成模型、API 响应。 |
| 隔离实际入口 | 运行生产 `dist/go/piwork-core` 与 `dist/go/piwork-cli desktop --no-open`；两端的共享 `/style.css`、主 Desktop、Settings 和入口 JS 与 Go 嵌入文件逐字节一致。1440×900 英文浅色、360×340 中文深色验证 About、Escape 和回焦；仅托管可进入 Settings。以合成忙碌响应验证模型测试子窗关闭时保留外层草稿及回焦，首设离开保留继续编辑／放弃／保存三种动作。未运行真实 Docker、Engine 或模型服务，不包含系统文件选择器与原生浏览器离页提示验收。 |
