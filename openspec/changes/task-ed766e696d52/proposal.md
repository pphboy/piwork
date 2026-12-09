# 按原型 A 改版 Piwork Works 顶栏

## Why

Works 顶栏的 Core 入口长期占用文字空间，当前 Core 地址又同时出现在诊断浮层和全局菜单。采用已确认的 A 版，让顶栏保持紧凑，连接详情集中到可随时查看的锚定浮层，不挪动 Work 列表。

## What Changes

- 托管与 CLI 共用的 Works 目录沿用约 44 CSS px 的单行顶栏。左侧只显示 Piwork 标志与名称，不显示「/ Desktop」；右侧以独立的 Core 状态图标和全局「更多」入口排列。
- Core 入口与检查动作为纯图标按钮，提供中英文工具提示和可访问名称。非模态诊断浮层保留真实地址、检查时间、Core 可达性及 Runtime、Services、文件的独立状态和错误，复用已有只读检查。
- Works 的全局菜单不再重复显示 Core 地址，保留必要的身份和既有命令、权限与部署模式差异。只实施原型 A，不增加 B 的内联诊断栏。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：补充 Works 顶栏单行布局、纯图标连接动作、锚定诊断及全局菜单去重的呈现契约。
- `ui-language`：在现有 Logo 契约中限定 Works 顶栏只显示 Piwork 标志与名称，其他品牌入口保持原状。

## Impact

范围为 `apps/desktop-webui` 的 Works 顶栏、Core 浮层在 Works 中的呈现、全局菜单触发器及上下文、双语词条和定向 Chromium 测试，并同步托管 Core 与 CLI 使用的 Desktop 嵌入资源。不改 Work 列表与行菜单、Work 内页、登录和启动恢复、Core API 或业务行为，不新增全局主题或依赖。
