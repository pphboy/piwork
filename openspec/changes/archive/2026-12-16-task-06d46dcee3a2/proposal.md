# Proposal

## Why

Work 设置已是 Work 内的常驻区域，页内「返回 Work」却指向默认入口，且重复占用页头。Files 列头与其路径栏背景不一致，「关于 Piwork」则以重复构建信息开场，没有介绍产品。

## What Changes

- 采用已选原型 A：Work 设置去掉页内返回箭头。宽屏侧栏展开时直接显示三个分类标签，窄屏或收起侧栏时显示「Work 设置」标题；保留导航、保存、应用、刷新和草稿保护。
- Files 的「名称 / 大小 / 修改时间」列头与上方路径栏同色，保留次级文字、分隔和文件操作。
- 「关于 Piwork」弹窗增加现有 Logo 和双语简介，Desktop、Core 各自前置真实版本号，构建信息默认折叠，分别保留更新日志，合并「所有版本」链接。保留读取、不可达与无日志的现有语义。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：精简 Work 设置页头并对齐 Files 列头表面色。
- `product-release-info`：明确 Desktop About 弹窗内的产品介绍、组件版本和详情层级。

## Impact

托管与 CLI 共用 Desktop 模板、已有双语资源与样式、关联浏览器测试及 Go 嵌入资源。独立 Core 设置 About 页、工作区其他导航、Core/API、自动保存及显式 Apply 业务、Service 与 Chat 不改；无更新检查、升级或新依赖。