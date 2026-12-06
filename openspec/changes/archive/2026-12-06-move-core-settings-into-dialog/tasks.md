# Tasks

## 1. Works 设置入口与容器

- [x] 1.1 将现有 Core 设置内容挂载到 A 版弹窗，复用 Runtime、Models、Library 和 New Work defaults。用托管 Desktop 浏览器测试覆盖桌面左栏、360px 顶部分类、Skills / Packages 切换，以及 Works 后台刷新不重建当前表单。
- [x] 1.2 在 Works 的 `···` 菜单加入双语 Settings 命令并移除 Works、Work 顶栏的直接入口。更新双语部署手册及其生成文案。用相关导航测试核对托管入口、独立 Desktop、单 Work Settings、菜单关闭及焦点移交，运行 `node scripts/check-docker-quickstart.mjs` 与其对应测试。

## 2. 路由、离开保护与首设

- [x] 2.1 让已支持的管理 hash 和旧 HTTP 地址在 Works 上打开相应弹窗内容。用 `apps/desktop-webui/test/private-entry.mjs` 覆盖模型、库对象、已有包任务和默认配置的定位，核对刷新、浏览器前进后退、从深链接关闭及普通关闭时保留原 Works 上下文。
- [x] 2.2 将关闭、Escape、分类切换与历史导航接到现有草稿和写入保护。复用现有设置回归验证取消离开可继续编辑，提交中防重，未知写入重新进入后仍可只读核对，层级关闭后正确恢复背景交互和焦点。
- [x] 2.3 保持 `/#/core/setup` 的模型首设及准备步骤，接通设置修复后的返回。用现有首设入口测试覆盖空安装、已配置安装、旧首设链接及准备失败时的修复往返，核对首设退出仍由真实就绪条件决定。

## 3. 构建与集成验证

- [x] 3.1 重新生成 Desktop 内嵌资源并构建 Linux Core，运行 `make check-generated-ui`、`make check-style`、`make check-maintenance` 与 Desktop typecheck。使用独立数据目录运行 `node apps/desktop-webui/test/private-entry.mjs`，记录真实宿主入口下的弹窗、首设和既有链接结果。

## 4. 核验修复

- [x] 4.1 包安装或更新回包丢失时，复用包适配器已准备的提交意图及来源。在当前设置会话内关闭再打开后，恢复原提交入口，由用户显式沿用同一幂等键。以合成回包丢失验证重开只读操作和同键恢复。
- [x] 4.2 受理包任务以及创建、更新或移除库对象后的导航，与弹窗分类切换共用地址和历史更新逻辑。验证安装进入任务详情后，浏览器后退与前进都正确切换内容。
- [x] 4.3 关闭和浏览器历史共用单层丢弃确认，清理时结束该确认。验证关闭触发确认后按后退、取消及恢复原草稿。
- [x] 4.4 Settings 动作反馈限定在设置及其子弹层。验证设置刷新保留 Works 背景反馈，重建 Linux Core 与内嵌资源，复跑浏览器和维护检查。

## 本地验证

- Linux Core 构建、Desktop typecheck、内嵌资源再生成比对、代码风格与维护检查、OpenSpec 严格校验通过。
- 独立网络与数据目录中的 Core 浏览器用例通过。覆盖 Works 菜单、360px 布局、后台刷新、深链接、首设往返和 Runtime / Skill 未确认写入核对。包任务详情与就绪切换使用合成响应，模型 Key 为测试值。
- 桌面菜单、首次配置与运行失败入口的 11 项定向回归通过，Docker Quick Start 的 31 项测试通过。
- 核验修复后复跑独立 Core 浏览器用例。以合成包受理响应验证丢包后重开不提交、显式恢复沿用原请求主体和键、受理后前进后退定位一致，并验证丢弃确认单层与 Works 反馈隔离。重新通过 Linux 构建、Desktop typecheck、生成物比对和维护检查。
- 最终复跑的 15 项定向回归通过，覆盖首设菜单因视口变窄而关闭时的焦点恢复。OpenSpec 严格校验通过。
