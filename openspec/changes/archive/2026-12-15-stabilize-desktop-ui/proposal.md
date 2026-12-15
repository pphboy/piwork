# Proposal

## Why

Piwork 已交付单套 Desktop，但基础控件仍被页面重设，改一次导航会让大量无关的业务测试等待同一个入口。项目尚无存量用户，现阶段可以直接退出旧版 UI，让后续核心功能默认继承现有控件、页面结构和验证方式，减少所有者反复参与视觉决策的成本。

## What Changes

- 固定现行 A1 工作台与紧凑控件语言。统一托管和独立 Desktop、Core 设置及 Quick Setup 的同类控件，清理页面覆盖。保留业务所需的布局、热区、草稿、焦点、错误和恢复行为。
- 让现行规格直接描述产品行为。退出新增功能绑定旧原型画面、矩阵位置与旧配色的义务，保留历史证据原貌。已有模式能表达的功能直接复用，只有新增交互语义或明确改版才重新设计。
- **BREAKING** 移除旧 Console 前端、嵌入资源、专属夹具和构建测试依赖。旧管理与首设书签停止转发，托管管理页面统一使用 `/#/core/…`，普通地址首设继续有效。
- **BREAKING** Desktop 只按当前聊天和分页历史契约工作，退出旧 Agent 专用的选项、整份历史和事件拼接分支。缺少能力时明确显示受影响操作不可用，禁止静默降级、自动升级或重发。保持当前协议内可选能力、模型协议兼容方式和数据完整性。
- 合并重复断言，删除退出行为的测试，分离逻辑契约、定向浏览器和完整验收。先验证共享前提，失败只复测受影响范围。稳定候选完成一次整体回归，按可比数据核实验证成本。

## Capabilities

### New Capabilities

无。使用既有规格承接，不增加独立的设计系统或测试平台。

### Modified Capabilities

- `desktop-ui-language` 统一视觉来源、业务页面边界与原型使用规则。
- `ui-language` 让设置和首设复用 Desktop 控件，移除旧 Console 色板与视觉要求。
- `desktop-webui` 明确当前浏览器入口、聊天能力和历史恢复行为。
- `serve-ui`、`serve-ui-configuration`、`web-onboarding`、`product-release-info` 分别更新管理导航、Runtime、首设和 About 的入口约定。
- `agent-conversation`、`agent-service-view-controls` 限定当前 Desktop 的能力消费边界，撤销 UI 跨版本兜底承诺。
- `webui-module-boundaries` 约束共享控件、页面依赖与可独立验证的功能边界。
- `project-maintainability` 固化按影响选测、去重与失败复测规则。
- `repository-documentation-governance` 更新可执行验证入口和资源归属。

## Impact

涉及 `apps/desktop-webui`、`apps/ui-shared`、`apps/console-webui`、Go 浏览器路由与嵌入资源、相关夹具、工作区清单、构建和检查脚本，以及仓库维护入口。移除旧 UI 的同时保留当前管理 API 和授权边界。此次不调整业务 CLI、Core 存储、Agent 镜像及导入格式的跨版本策略，不迁移或清空 Work 数据，不引入新框架，不对外发布。
