# Tasks

## 1. Work 设置页头

- [x] 1.1 在共用 Desktop 中实现 A，使用现有标签、共享样式、语义标题及原 Work 导航，移除页头返回而不改独立 Service。更新 `feedback-settings` 的浏览器断言：宽屏展开／收起与 360px 的标题位置、无页内返回、三标签键盘操作、状态／刷新／条件 Apply 可达且布局不溢出。
- [x] 1.2 迁移确实依赖旧设置页头的浏览器路径到现有 Service／Files 导航，核对原有保护。用相关 `final-acceptance`、`feedback-controls` 和设置用例检查取消离开保留草稿、正常离开进入所选区域、自动保存与显式 Apply 不混淆；不能用点击消失按钮的测试代替行为验证。

## 2. Files 表面

- [x] 2.1 仅对齐列表列头与路径栏背景，检查样式覆盖。扩展 `ui-page-matrix.mjs` 或相应 Files 浏览器用例，在有文件的实际页面比较浅／深 `background-color`，确认边线、文字层级、列可见性及选中／文件菜单不变；运行相关 Files 回归。

## 3. 关于 Piwork

- [x] 3.1 为现有弹窗添加 Logo 和双语简介，按组件突出版本、折叠构建与平台、保留各自日志及关闭与刷新，合并固定外链。用 `feedback-shell` 或现有对应浏览器用例验证两端版本不同、核心不可达／无匹配日志、长值可读、展开完整构建、键盘关闭回焦及只读刷新；现有管理页与 Service/Chat 上下文断言不删减。

## 4. 交付构建与跨宿主复核

- [x] 4.1 执行 Desktop typecheck、相关 UI 语言检查、`make webui-assets`、`node scripts/check-generated.mjs ui` 和 `make build-go`，确认两宿主同源嵌入及无漂移；核对 change 严格校验和 `git diff --check`。
- [x] 4.2 用隔离的实建 CLI 与托管 Desktop 入口运行浏览器检查，在宽屏及 360px 复核 A 页头、现有导航、列头主题一致及 About 详情。记录实际命令、结果和代表证据，明确哪些来自合成响应及未测项；不用原型代替正式验收。
