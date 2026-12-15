# Proposal

## Why

Work 设置仍在页面中央挤出分类、对象和文件三层区域，空态重复，常驻的保存按钮与普通编辑自动保存不一致。Agent 请求另开抽屉，Service 和 Work 的两个「⋯」相邻，命令搜索难以分辨当前对象与全局操作。

## What Changes

- 采用已选 `work-settings-tabs-v1`（A · 顶部标签）。设置紧接 Work 栏，三个分类横排；Skills 左选对象、右选文件并编辑，空态只说明一次，Pi Packages 和 AGENTS.md 各用可用宽度。简化正常保存反馈，保留必要的草稿操作及独立应用。
- Chat 菜单中的 Agent 请求列表与详情像 Work 信息一样暂替原 Chat，按层返回，保留当前 Service、会话和草稿。窄屏在工作栏下单面板查看，替代旧贴边模态抽屉。
- 常规 Service 视图用斜箭头和链环分别打开、复制当前链接；仅保留 Work 更多按钮。保留专注、浏览器全屏和退出路径。
- 全局命令搜索统一输入区、图标、当前项和键盘提示，按当前 Work 与全局分组，不改变命令集合和执行条件。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：设置分类和编辑空间、Work 单行顶栏与 Service 操作区分。
- `desktop-webui`：请求与信息共享右栏、Service 链接操作和命令面板的交互契约。

## Impact

- 托管与 CLI Desktop 的 `apps/desktop-webui/src/`、`public/`、双语文案、相关测试及 `internal/desktopassets/static/` 生成资源。共用当前 UI 控件及主题，不新增依赖。
- 不改 Core/API、运行时、访问授权、Service 页面、全局侧栏结构、Work 信息业务或聊天斜杠命令。旧 `redesign-work-settings` 未归档变更保持原状；不交付其他原型方案、试用条或模拟数据。
