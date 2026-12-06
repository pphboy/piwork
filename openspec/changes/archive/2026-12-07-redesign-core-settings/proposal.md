# Proposal

## Why

Works 首页的 Core 设置已迁入 Desktop 弹窗，仍沿用了部分旧管理页的标题、编辑步骤和动作名称。「更换新 Work 的默认模型」与「保存运行环境」的影响难以从界面分辨，编辑新 Work 默认配置时也需要在摘要、单项编辑和更改回顾之间来回切换。

## What Changes

- 保留已选的 A 布局。打开「设置」直接进入运行环境，宽屏侧栏和窄屏分类导航均可切换到模型库、能力库及新 Work 默认配置。
- 运行环境首屏展示默认模型与 Core 就绪状态。把「更换默认模型」和「保存运行环境」做成独立动作，分别写明对新 Work、Agent 镜像与就绪检查的影响。模型库继续管理模型连接与测试，并清楚标出已确认的新 Work 默认模型。
- 新 Work 默认配置按 Skills、Pi Packages 和工作指令（AGENTS.md）就地编辑，共用草稿和一次显式保存。将实际改动放在保存动作旁供核对，保留字段冲突和离开保护。
- 能力库说明条目是否已用于新 Work。提议从符合条件的条目详情直接定位到默认配置中的对应选项，用户勾选并保存后才更新默认。保留从默认配置前往能力库再带草稿返回的路径。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `serve-ui`：明确同页弹窗的四类导航、能力库与默认配置之间的定向跳转，以及跳转时的草稿和焦点行为。
- `serve-ui-configuration`：明确运行环境的独立模型动作、模型库的默认状态，以及新 Work 默认配置的就地编辑与批量保存。

## Impact

- 以已合入 `main` 的 Desktop Core 设置为实现基线。影响 `apps/desktop-webui/src/core-settings/` 的布局、状态投影与双语目录，以及 Desktop 样式、浏览器测试和 Go 内嵌资源。既有双语部署手册同步新分类名称。
- 复用现有 Runtime 保存、默认字段更新、模型目录和能力库接口。产品范围限于 Works 首页的 Core 设置，Quick setup 和单个 Work 设置继续遵循各自的契约。
