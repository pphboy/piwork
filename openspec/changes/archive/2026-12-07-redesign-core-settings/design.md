# Design

## Context

见 [proposal.md](proposal.md)。本设计依据 `main` 的 `7a7adc9d`。该基线已包含 `7658b24d` 的 Works 设置弹窗及同步后的 SUI-004。规划时的开发分支 `42bf5b2f` 尚未取得这些文件和主规格，实施从包含上述基线的 Desktop 源码开始。

当前全局菜单、`#/core/*` 深链接和弹窗生命周期由 Desktop 持有。弹窗内部已有四类导航、能力库的列表与详情、Runtime 完整保存、模型目录的独立默认动作和默认配置的原子保存。

讨论确认了 A 布局、默认模型独立动作、默认配置就地编辑与统一保存。可点击原型使用合成数据，在桌面和 360px Chromium 中核对了默认模型与镜像分开、能力勾选后仍需保存，以及入库返回时草稿延续。能力库快捷入口是本提案采用的设计建议。两版已核对可操作性，使用者偏好和真实 Core 集成留待评审与实施验收。供本机回放的原型在 `dist/core-settings-prototype/index.html`。

## Goals / Non-Goals

- 让弹窗首屏直接回答默认模型和 Core 就绪状态，让改模型、保存环境、核对并保存新 Work 默认配置分别有清楚的动作。
- 使用现有数据所有者、公开字段、只读诊断、写入锁和恢复入口。产品交付只更新现有 Desktop 设置与嵌入资源。
- 首次引导、单个 Work Settings、CLI、API、存储和默认值生效规则沿用现有契约。

## Decisions

### 1. 四区导航和同一组术语

```text
Works menu > Settings
+-------------------+-----------------------------------+
| Runtime (initial) | Default model   Change model      |
| Model library     | Core readiness  Check readiness   |
| Library           | Runtime details                   |
| New Work defaults |                                   |
+-------------------+-----------------------------------+
```

保留同页弹窗和现有哈希路由。桌面由左栏定位分类，窄屏使用同一组横向入口。首屏使用行与分隔呈现，沿用 Desktop 文本、颜色、控件与局部反馈。只有正常入口默认进入 Runtime，深链接继续定位原分类、对象或已知 Package Operation。模型库保留列表、详情和原表单，能力库保留类型切换和对象详情，标题使用当前分类，细节动作留在所属对象。

### 2. 按写入效果划分 Runtime 动作

| 操作 | 使用现有行为 | 用户可见结果 |
| --- | --- | --- |
| 更换默认模型 | `modelPort.chooseForFutureWork` 发送仅含 `modelRef` 的默认配置 PATCH | 确认后的模型用于新 Work，已保存镜像沿用。 |
| 保存运行环境 | `adapter.saveRuntimeSelection` 提交当前选定模型，Core 采用当前发行版 Agent 镜像 | 配置保存的结果和随后就绪检查的结果分别呈现。 |
| 检查就绪状态 | Runtime 原只读检查 | 展示确认时间或读取失败及已有恢复入口。 |

已配置时「更换默认模型」是模型行的动作。完整配置入口放在运行环境详情，提交前告知发行镜像影响。未配置时沿用原完整配置表单。长镜像标识继续放在可读、可复制的只读诊断。

运行环境与模型库的默认模型动作复用同一窄写入和原提交保护。默认模型按确认的默认配置 `modelRef` 投影，模型库按引用关联条目，运行环境的 readiness 仍由独立检查提供。在结果未知时核对默认配置，目录刷新及同名模型均不足以证明原目标已成为默认。跨视图返回的结果沿用身份和视图归属。切换默认模型引起的现有 Core 准备状态仍据实显示。

### 3. 同页展开、共享草稿与能力库定向返回

默认配置保留分行摘要。展开一项时其他行仍可见，展开或收起只改变呈现。保存旁显示变更项，Skills 和 Pi Packages 用实际增减项，工作指令用「AGENTS.md 已修改」。原单独的通用「查看更改」弹窗和「完成编辑」步骤由页内呈现代替，字段冲突的比较与恢复继续沿用原入口。保存只发送 Skills、Packages 与 AGENTS.md 的实际改动字段。Skills 排序、显式清空、不可用项提示及文件导入继续由既有表单处理。

能力库详情的快捷入口复用现有默认配置路由，携带本次的类型和条目名称，在对应就地编辑区定位。推荐此入口是因为当前从库详情走左栏后还需展开分类并重新找同一条目。目标失效时显示原条目的实际状态。定位是只读导航，库内标记跟随确认后的默认选择。默认配置内的默认模型为同一默认引用的摘要，入口指向运行环境。

从默认编辑区去能力库再返回，复用 `setupJourney` 捕获草稿、归并最新基线并恢复原编辑区域。能力库的返回动作也经过来源视图的编辑和未知结果保护。Package 安装表单中既有的显式加入默认选项及任务回执仍按原契约工作。

### 4. 双语文案

| 中文 | English |
| --- | --- |
| 运行环境 / 模型库 / 能力库 / 新 Work 默认配置 | Runtime / Model library / Library / New Work defaults |
| 更换默认模型 / 设为默认模型 | Change default model / Set as default model |
| 新建的 Work 将默认使用此模型。 | New Work will use this model by default. |
| 保存运行环境 | Save runtime |
| 保存后将采用当前发行版的 Agent 镜像，并检查 Core 是否就绪。 | Saving uses this release’s Agent image and checks whether Core is ready. |
| 在新 Work 默认中选择 / 已用于新 Work | Select in New Work defaults / Used for new Work |
| 保存默认配置 / 默认配置已保存，将用于之后新建的 Work。 | Save defaults / Defaults saved for new Work. |

将动作文案放在所属按钮、字段和确认结果中。待确认状态提供原对象的只读检查，正常状态避免重复常驻解释。

### 5. 代码责任和生成链

| 责任 | 主入口及直接消费者 |
| --- | --- |
| Works 菜单、弹窗、旧链接与关闭返回 | `apps/desktop-webui/src/app.ts`、`settings-navigation.ts` 和 Core 设置装配 |
| Runtime、默认配置、能力库导航与草稿 | `apps/desktop-webui/src/core-settings/app.ts`，复用 `adapter.ts` 的确认结果和原写入归属 |
| 模型表单、默认模型写入与列表标记 | `core-settings/model-management.ts`、`model-port.ts` 与现有 Core 只读和写入接口 |
| 样式和双语 | Desktop 的 public CSS、Core 设置 i18n 与共享 tokens/controls。使用 workspace build 生成 `internal/desktopassets/static` 并重建 Go 宿主 |
| 行为验证 | `apps/desktop-webui/test/private-entry.mjs` 的真实内嵌入口，以及现有 Core 模型/Runtime 契约测试 |

## Risks / Trade-offs

- 默认模型与完整 Runtime 共用对象信息。用确认后的引用和各自提交结果投影，避免两个展示数据源产生互相冲突的默认值。
- 定向跳转会跨编辑范围。继续从来源视图检查草稿、未知状态与异步归属，确认后再定位，避免返回时丢编辑。
- 原型只验证导航和反馈的演示效果。正式验收用已有 Core 测试入口验证写入内容、镜像和已存在 Work 的隔离。

## Migration Plan

在包含 `7a7adc9d` 的实现基线上更新源文件和嵌入资源，按现有构建流程交付。设置路由、服务接口和持久数据使用现有格式，回退沿用当前 UI 资源与宿主版本。

## 实施验证

- 开发分支快进至 `7a7adc9d`。Desktop typecheck、workspace build、`make check-generated-ui` 与 `make build-go` 均通过。
- `private-entry.mjs` 通过。浏览器使用 Core 的私有安装夹具与独立 RPC 监听，核对四区导航、旧深链接、Escape 焦点、独立默认模型写入与读回、完整 Runtime 保存、能力库来回导航、默认草稿与文件导入。360px 和桌面均核对通知显示时主要控制可达。
- `internal/coreapp` 的默认模型与 Runtime 隔离测试、`internal/webapp` 的内置镜像及覆盖拒绝测试均通过。WebUI 双语、依赖边界、源文件风格、文档与 Docker Quick Start 检查通过。共享通知单测 22 项、Docker Quick Start 单测 31 项通过。
- 浏览器夹具使用合成模型、镜像引用与包任务响应。实际模型请求、真实包安装及容器就绪未纳入本次验证。
- 核验修复沿用 Runtime 与默认模型原写入记录，两个入口均依据尚未确认的原提交限制模型引用写入。能力库往返仍保留默认草稿，关闭弹窗会检查这份暂存草稿与当前 Skill 编辑。文件写入结果仍由原文件读取核对。
- 修复后的 `private-entry.mjs` 复测通过。模拟 Runtime PUT 已保存但响应丢失，模型库在只读核对失败后仍拦截默认模型 PATCH。核对成功后恢复显式提交。关闭、Escape、浏览器返回、取消和确认放弃均经过浏览器验证。重新构建通过，双语、WebUI 边界与 Go 契约检查通过。
- 归档前复核为 0 项 CRITICAL、1 项 WARNING。能力库同时暂存新 Work 默认草稿时，Skill 保存已通过只读核对。用户随后取消关闭，文件仍显示「结果未知」及旧核对入口。继续编辑后保存按钮可用。按归档指令保留这一已知显示偏差。
