# Proposal

## Why

Piwork 已有可用的生产工作台和共享控件，但当前外壳、控件密度和品牌仍是旧基线。以已评审方案 A v3 和组件库 v6 更新同一产品，不以原型替代生产行为。

## What Changes

- 托管和 CLI Desktop 采用同一紧凑外壳：独立 Workspace 目录，直接进入 Work 的 Service、Files、Chat 或 Settings；保留返回目录、同一 Service 视口、Session、草稿和原有回退，不增加跨 Work 侧栏或概览。
- 让目录、工作区、Core 设置、首设以及既有生命周期、导入导出、诊断和任务核对呈现 v6 的浅色、字阶和控件。保持系统自动深色、中英双语、真实数据来源和角色权限。按任务区分值选择、命令、只读检查和阻塞确认。
- 以所有者提供的灰色像素图形与绿色指针替换旧共享 Logo；复用同一静态资源路径，保留形态、颜色、品牌返回和可访问名称。
- 保留原型未演示的现有入口和生产功能。无后端、API、数据/历史/`.work` 格式、运行控制或发布变更；不重写 UI、不改真实 Service 应用内容、不改外部官网、MicroVM 或发布制品。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：用 A v3 / v6 更新旧浅色与密度基线、组件选择和既有区域的主次；保持现有工作上下文与反馈保护。
- `ui-language`：替换旧 PW 品牌基线；协调 Desktop 外壳与旧头部/图标密度规格，保留未在范围内的旧夹具布局。
- `desktop-webui`：以当前评审原型和现有生产能力共同作为可追溯交付基线；固定 Chat 显隐控件的归属，不改变 Chat 导航或布局恢复。

## Impact

- 主入口：`apps/desktop-webui` 现有共享 UI、外壳、Work 工作区、首设及内嵌 Core 设置；沿现有 Adapter、ActionState、业务 owner 和 i18n 接线。Desktop 专用视觉角色不改变其他消费者的布局和色板。
- Logo：`apps/ui-shared/assets/piwork-logo.png`、现有 copy/sync 生成的 Go 嵌入文件、通过该共享路径引用的双语 README 和旧 Console 夹具品牌；不变更后者页面或交互。
- 交接材料：「PiWork · 方案 A 整产品原型 v3」「PiWork · 全局组件库 v6」、Logo 附件 `A-066e0be4965f`。
- 通过原型到生产入口的回归对应、构建与生成检查、浏览器矩阵和隔离真实 Core/Docker 核验交付；真实测试与合成测试证据分别记录。
