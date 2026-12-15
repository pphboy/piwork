# Proposal

## Why

新版 Desktop 共享侧栏左上角只有 Piwork 文字，缺少 UIL-010 要求的标志和返回链接。Work 标题旁已有 Logo，直接补图会让展开的 Work 页面同时显示两枚相同标志。

## What Changes

- 采用用户选定的 B「单标切换」v1。托管与 CLI Desktop 的 Works、Work 和适用的托管 Core 设置共用一个侧栏品牌入口。展开时在 Piwork 名称前显示现有 24px Logo，图文一同链接到工作区目录。
- Work 在侧栏展开时隐藏标题旁标志，收起后恢复原有 28px 标志。窄屏抽屉同样处理；Works 和 Core 设置收起时不补标，无侧栏的独立窗口不变。
- 保留 Work 的「工作区」和 Core 设置的「工作台」独立入口及其原有行为。品牌链接支持点击和键盘返回，沿用草稿保护与离开确认。
- 保持现有侧栏宽度、50px 栏头和相邻控件布局，切换不重载当前应用。不更换图稿、启动画面和 favicon，不新增品牌配置或修改 Work、Service 自身的图标。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `ui-language`：细化 UIL-010，明确共享侧栏品牌的返回目标及其与紧凑 Work 标题栏之间的互斥显示规则。

## Impact

限于 `apps/desktop-webui/` 共享外壳、局部样式、双语可访问名称、现有导航接入和相关浏览器检查，按现有构建链同步 `internal/desktopassets/static/`，重建 Core 与 CLI。复用 `apps/ui-shared/assets/piwork-logo.svg`，不改后端 API、路由契约、数据、依赖或发布材料。
