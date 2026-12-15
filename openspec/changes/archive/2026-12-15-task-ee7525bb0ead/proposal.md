# Proposal

## Why

用户想像打开一个应用那样继续使用 Work，而不是先理解服务管理结构、在重复的导航和对话入口间切换。现有居中目录、双层工作栏及覆盖整个工作区的设置弹窗挤占内容空间，也难以看清配置究竟只是保存了，还是已被运行环境采用。

## What Changes

- **BREAKING**：按已选 A1 `piwork-shared-rail-v2` 替换托管和 CLI Desktop 的旧页面体系。采用可折叠的 220–240px 上下文侧栏、全宽画布和单行工作栏；移除 List/Grid、居中壳及旧布局切换，不提供第二套导航。
- Works 只以 Work 为打开单位。真实近期图标与约 44px 全量列表共用打开行为，保留筛选、搜索、刷新、唯一「+ New Work」、复制完整 ID、导入导出、生命周期、恢复和账户操作。直接续用有效应用或文件；无记录时据实选择可访问的 Web 入口，确无入口且对话可用才自动聚焦 Chat。
- **BREAKING**：撤掉独立 Chat 页签和旧 Work 信息浮层。唯一 Agent Chat 可调宽、收起、全屏和恢复；信息暂用同一右栏，返回续写，不因布局改变重载服务。保留服务切换、管理、独立窗口、文件、操作历史与诊断。
- **BREAKING**：获准的 Core Settings 从巨型弹窗改为同壳整页，四类设置可返回原处；Work Settings 保留 Skills、Pi Packages、AGENTS.md。普通配置就地自动保存，区分保存中、确认、失败及未知；移除常驻保存全部栏。配置应用仍须 Core 确认待应用后显式执行。保留独立提交、危险确认及离开保护，模型新增改为轻量对话框。
- 加入仅列当前可执行动作的 ⌘K / Ctrl+K 面板。不接管聊天斜杠命令。清理废弃路由分支、组件、样式、资源与过时断言，迁移受支持的链接及原业务回归。

## Capabilities

### New Capabilities

无。命令面板和共享右栏属于既有 Desktop 交互，不引入新的领域能力。

### Modified Capabilities

- `desktop-ui-language`：统一外壳、目录密度与入口、工作栏、共享右栏及设置的交互和反馈。
- `desktop-webui`：导航和恢复、信息检查器、单一聊天上下文、Work 配置保存以及命令面板的行为。
- `ui-language`：品牌和紧凑控件在新外壳的归属、设置整页布局、返回及保存反馈。
- `serve-ui`：托管设置整页导航、原入口恢复与写入保护。
- `serve-ui-configuration`：新 Work 默认字段的原地保存与新增模型对话框。
- `serve-ui-packages`：默认包顺序及选择随直接编辑保存，不改变包安装或更新。
- `web-onboarding`：首设与整页管理互转，保留独立首设和真实准备条件。

## Impact

范围限于 `apps/desktop-webui/` 生产入口、既有共享控件与构建链、相关浏览器与宿主回归、`internal/desktopassets/` 生成资源和上述规格。承接 `redesign-work-settings` 已落地的 Work 编辑能力，不改它的历史工件。保留权限、身份隔离、草稿与操作恢复、真实生命周期、文件深链、独立服务、首设和管理书签。无 Core API、业务模型、用户 Service 内容、访问边界或发布变化；不增加图标配置、持久访问历史或原型示例应用。
