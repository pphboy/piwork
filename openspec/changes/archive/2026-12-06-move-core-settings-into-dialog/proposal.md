# Proposal

## Why

ServeUI 已并入 Desktop，但日常 Core 设置仍从顶栏进入独立页面，Works 和 Work 页也暴露了重复入口。把日常设置放到 Works 菜单和同页弹窗，用户可以在原工作台上下文中完成配置。

## What Changes

- **BREAKING** 托管 Desktop 的日常 Core 设置统一从 Works 首页右上角的 `··· → Settings` 打开。移除 Works 和 Work 页顶栏的直接 Core 设置入口，单个 Work 的 Settings 继续在 Work 菜单中管理对应对象。
- 采用 A 版弹窗。桌面使用左侧分类和右侧内容，窄屏使用顶部分类。Runtime、Models、Library 和 New Work defaults 沿用现有设置内容及提交行为，Library 保留 Skills 和 Packages。
- 已支持的管理深链接仍定位原分类、对象或已知包任务，改在 Desktop 弹窗内打开。首次模型设置及准备继续使用 `/#/core/setup`，修复配置后可回到原首设步骤。
- 设置关闭、分类切换和浏览器历史导航沿用草稿保护与结果核对。关闭后恢复 Works 上下文和可操作焦点。

## Capabilities

### New Capabilities

复用现有能力目录。

### Modified Capabilities

- `serve-ui`：设置容器、旧入口导航、对象与包任务深链接、现有写入保护。
- `desktop-ui-language`：Works 全局菜单、Core 设置弹窗及单 Work 菜单的作用域。
- `ui-language`：弹窗与首设的布局、键盘、共享控件和双语呈现。
- `web-onboarding`：设置弹窗与首次模型配置及准备步骤之间的衔接。

## Impact

- Desktop 的 `entry.ts`、`app.ts`、`settings-navigation.ts`、`core-settings/`、相关样式与翻译，连同 Go 内嵌 Desktop 资源和导航回归。
- Core 管理 API、私有接入、模型与 Runtime 数据、包任务及 CLI 的既有业务契约继续适用。更新双语部署手册对应的设置入口说明。
- `redesign-admin-capability-library` 的活跃增量也修改 `SUI-004`。本变更以免登录后的主规格为基线，并承接能力库对象、分类和任务回读的兼容约束。
