# product-release-info Specification

## Purpose

为 Piwork 用户和管理员提供可发现、可核对的 Core 与 Desktop 运行版本及应用内更新日志，区分本机客户端与远端 Core 的真实身份，使离线阅读、跨版本连接和发行材料都能准确说明当前安装的变化。

## Requirements

### Requirement: 产品信息来自各组件真实运行身份

**Identifier:** PREL-001

Core SHALL 以 piwork-core 为程序身份提供已认证用户可读的产品信息，包含信息接口版本、程序身份、运行版本、commit、修改状态、操作系统及架构，并与该 Core 可执行程序的版本命令保持一致。此读取 SHALL 独立于 Work runtime 就绪状态，不取得任何 Work 内容或 operator 权限。

Desktop SHALL 从本机承载 Desktop 的 CLI 获取本机版本，并分别查询当前连接的 Core 身份；Core 内嵌管理区 展示的 Core 版本 SHALL 来自其连接的 Core。界面不得以浏览器资源版本、Core 内嵌管理区 版本、发行标签或另一组件的版本推断 Core/Desktop 版本。版本、commit 未提供或处于开发状态时 SHALL 如实显示。

#### Scenario: 两端版本不同
- **WHEN** Desktop 与所连接的 Core 来自不同版本
- **THEN** 界面分别展示两端实际运行版本，不合成一个版本或默认二者相同

#### Scenario: Core 运行依赖尚未就绪
- **WHEN** 已认证用户连接 Core，但 Agent/helper 依赖尚未就绪
- **THEN** 仍可读取 Core 版本和自带更新日志，读取不触发依赖准备、Work 创建或运行

#### Scenario: 身份与版本命令一致
- **WHEN** 用户分别查看 Core/Desktop 的版本命令与 About 信息
- **THEN** 对应组件的版本、commit、修改状态、平台与架构一致，开发构建不被表达成未经确认的正式发行

#### Scenario: 新程序身份一致
- **WHEN** 核对 piwork-core --version、Core About 和本次发布清单
- **THEN** 都使用 piwork-core 身份及相同真实构建字段，不继续标成 piwork-serve；CLI 保持 piwork-cli 身份

### Requirement: 内置更新日志匹配当前组件版本

**Identifier:** PREL-003

Core 与 Desktop SHALL 随程序携带更新日志，并在 `About Piwork` 内通过所选界面语言的 `Release notes` 入口查看。日志 SHALL 标明对应版本及其适用组件，按功能变化、修复和必要的兼容说明面向用户表达，正文安全按文本或受限结构呈现，不执行 HTML/脚本或自动加载外部资源。

当前版本日志 SHALL 按精确运行版本匹配；开发版本、未知版本或没有匹配条目时 SHALL 明确显示当前版本未提供日志，不使用最近条目或最新版替代，不编造日期和变更。Desktop 与 Core 版本不同 SHALL 分别阅读各自日志。

界面 SHALL 提供完整 GitHub Releases 的固定 HTTPS 链接 `https://github.com/pphboy/piwork/releases`，只有用户明确点击才打开外部页面。阅读内置日志 SHALL 不依赖互联网，不进行后台更新检查、联网拉取最新日志或自动升级；Core 自带内容的取得仍需要与 Core 的正常授权连接。

#### Scenario: 无互联网阅读
- **WHEN** 用户无法访问互联网，但本机 Desktop 可用且 Core 可连接
- **THEN** 可以阅读两端随各自程序交付的日志；完整 Releases 链接保留且不阻塞应用内阅读

#### Scenario: 没有精确版本日志
- **WHEN** 运行版本为开发版本或内置目录没有该精确版本
- **THEN** 显示该版本日志未提供，运行版本仍可核对，不自动选取相近版本或生成虚构内容

#### Scenario: 不同组件与恶意正文
- **WHEN** 两端运行不同版本，或内置正文包含 HTML、脚本标记及长文本
- **THEN** 各自显示匹配日志，正文不执行标记、不发起资源请求，窄屏可完整阅读

### Requirement: 版本读取降级与日志交付保持真实可追溯

**Identifier:** PREL-004

远端产品信息不支持、网络失败、读取中、已确认及最后已知缓存 SHALL 分开表示；产品信息查询不受支持不得被解释为注销或破坏现有聊天、Work、Service 和 Files。慢远端读取 SHALL 不阻塞本机版本/日志展示。

切换 Core 或账号 SHALL 清除原归属的远端信息；晚返回不得覆盖当前连接，最后已知内容只有在同一 Core/账号下才能显示且须标明取得时间。版本查询 SHALL 仅只读重试，不更换 Core、镜像或组件。

内置日志 SHALL 纳入实际构建和发行输入身份。正式候选检查 SHALL 核对当前版本日志存在、版本/组件键唯一、正文非空及 Releases 链接与上述固定地址一致；缺失或非法时给出明确失败，不通过联网探测判断链接有效性。普通构建和本地开发打包 SHALL 不自动视为正式候选，允许明确显示未提供；严格候选检查采用显式入口。后续日志维护 SHALL 不改写已发布制品的 commit、dirty 状态、输入 hash 或 digest。

#### Scenario: 新 Desktop 连接旧 Core
- **WHEN** Core 不支持产品信息接口
- **THEN** 本机信息继续可用，Core 区域显示不支持版本查询，已有已授权业务功能保持其原能力

#### Scenario: 远端慢查询与切换
- **WHEN** Core A 的 About 请求被延迟，用户改连 Core B，A 随后返回
- **THEN** 本机信息始终可读，A 的版本/日志不显示为 B 的信息，无跨账号旧缓存

#### Scenario: 发行日志输入与候选核验
- **WHEN** 日志正文被修改，或正式候选缺少其精确版本日志
- **THEN** 前者影响相关构建输入身份，后者不能通过日志交付检查；既有已发布制品记录保持原始事实

### Requirement: Desktop 与内嵌管理区的 About 入口

**Identifier:** PREL-002

Desktop SHALL 从全局菜单提供 About Piwork。独立 Desktop 可在未连接或 Core 不可达时读取自身版本和内置变更信息；远端 Core 信息单独表示装载、不可达或可用。托管 About 经同一 Desktop 私有入口提供，管理页链接使用 `/#/core/about`，旧书签按 SUI-001 退出。入口支持键盘、可见焦点与 360px。打开、返回不提交业务修改、取消任务、清草稿或重载 Service。

Desktop 的 About 弹窗 SHALL 先显示现有 Piwork 标志与所选语言的简短产品介绍，再按可用组件分别显示真实版本。每个组件的构建、修改状态及平台在默认折叠的详情中可核对，更新日志按原方式独立查看；同一弹窗只有一个「所有版本」外链。介绍 SHALL 说明如何与 AI 构建、运行和改进应用，以及 Work 可将应用、数据和对话一起迁移或分享。刷新和关闭保持现有只读与回焦语义。

#### Scenario: 本机 About 离线可读
- **WHEN** 独立 Desktop 失去 Core 连接，或获准浏览器打开托管 Desktop 的当前 About 链接
- **THEN** 本地版本可独立阅读，Core 信息以实际读取结果呈现。About 不获得额外的 Work 或 operator 权限

#### Scenario: Core 内嵌管理区 权限保持
- **WHEN** 未获准浏览器请求 Core About 或试图用其查询 Work
- **THEN** 拒绝未授权访问，不授予新的 Core 或 Work 权限

#### Scenario: 查看后返回原工作区
- **WHEN** 用户有未发送 Chat 草稿及 Service 内未保存输入，用键盘打开 About 后返回
- **THEN** 草稿、Session、Service iframe 和执行观察保持，焦点返回合理入口，没有新增 Run 或生命周期请求

#### Scenario: 分开核对组件信息
- **WHEN** 用户打开 Desktop About，连接的 Core 与本机 Desktop 版本不同，且有一端缺少当前版本日志
- **THEN** 简介和各自已知版本直接可读，展开构建详情得到对应组件的完整信息；更新日志按组件显示或注明未提供，不以另一组件的版本或日志填补，仅一个「所有版本」外链
