# Serve UI Configuration Specification

## Purpose

提供 Core 状态、全局运行时及默认 Work 配置的浏览器管理流程，明确保存与 readiness 的区别、局部配置提交以及 AGENTS 内容编辑，使管理员能够完成部署后的配置并理解这些默认值对新 Work 的作用。

## Requirements

### Requirement: 展示 Core 的真实管理状态

**Identifier:** SUI-CFG-001

状态页 SHALL 显示 Core 是否可达、健康、readiness 原因和公开 checks，提供手动刷新并在页面可见时每 15 秒刷新。模型或 Runtime 缺失提供同一 Desktop 模型配置和真实 readiness 原因。

Overview SHALL 按当前可确认事实提供一个主要任务动作：缺模型/Runtime时继续设置；已配置但正在准备时查看原准备；当前状态确认Ready时打开工作台。准备失败/未知提供诊断或恢复而不冒充进行中。Quick setup SHALL 保持单一可发现入口，不在已完成安装的状态卡与任务列表重复成为主动作。Core 设置同时承载运行时、模型与诊断，Work 列表以普通入口进入。准备页六项完成契约不得扩大为整个工作台的访问门禁。

#### Scenario: 健康但未配置运行时
- **WHEN** Core 健康且 readiness 为 RUNTIME_NOT_CONFIGURED
- **THEN** 以所选界面语言说明 Core 可达但运行时未配置并提供配置入口，其余可用管理页仍能打开

#### Scenario: 丢失 Core 连接
- **WHEN** 曾显示 ready 的页面刷新失败
- **THEN** 显示当前不可达，旧结果标记为历史状态，恢复后可重新获取

#### Scenario: Ready安装进入日常使用
- **WHEN** 已有安装的当前状态确认Ready，管理员打开Overview
- **THEN** 主要动作是Open workbench，Quick setup作为单一后续配置入口可发现；原配置与诊断仍可达，不重复要求完成首次设置

#### Scenario: 准备中或读取失败的主要方向
- **WHEN** 配置已保存但依赖尚在准备，或已有Ready摘要后新状态读取失败
- **THEN** 前者主要方向是查看当前准备，后者显示最后确认及恢复而不宣称当前Ready；不增加工作台全局访问门禁

### Requirement: 配置全局运行时并区分保存结果

**Identifier:** SUI-CFG-002

运行时页 SHALL 查看完整模型安全描述、modelRef、Key 可用性和更新时间。Agent image SHALL 是服务端随当前版本内嵌的发行固定值，不能成为用户填写或选择的参数；首次配置和后续显式保存均由 Core 取得该引用。Desktop 首设与 Runtime 管理 MUST NOT 提供 Agent 镜像输入框、选择器或高级覆盖，配置表单和默认摘要不常驻发行/已保存镜像长地址或对比；必要镜像信息 SHALL 收入按需只读诊断并可完整读取/复制。模型连接/Key 在 AI models 编辑，不在 Runtime 重复维护。

首次配置和当前管理地址 `/#/core/runtime` SHALL 具有相同的发行默认行为，不因绕过引导而要求手填。保存请求只选择模型，Core 统一解析并核对发行引用；兼容旧 HTTP 镜像字段时仅允许与 Core 内嵌引用相同，不接受自定义不同值。缺少或无法验证内置引用 SHALL 报告发行配置错误并提供只读核对方向，不展示手填镜像作为恢复方式，也不把模型保存事实改为失败。读取已有配置 SHALL 如实保留其已保存镜像，仅启动或读配置不自动改写；用户显式保存时使用当前发行固定值，已有 Work 不被隐式 Update/Apply。

Choose model SHALL 列出已保存、启用且凭据可用的模型，包括自定义 ID；不以 SDK 目录、模板、Thinking 或 Test 结果过滤。停用、无 Key 或真实环境不兼容必须说明原因和恢复方向，不静默消失。空目录提供 Add model 入口；所有项不可用时展示相应原因，不能误称没有模型。已有选择不可用保留描述，不自动替换。进入模型管理再返回 SHALL 保留已确认模型与合法非敏感草稿，存在未保存编辑时先处理；引导和管理的模型字段、校验、Test 与敏感清理使用相同语义。

保存成功 SHALL 以 Core persisted 配置为准。已保存但环境未 ready 用所选界面语言分别说明两个事实及真实状态；校验/保存前失败保留旧配置与非敏感草稿，不自动重复提交。变更只更新后续新 Work 默认，不暗示旧 Work 已切换。当前深链接 SHALL 直接定位所属管理对象，既有持久初始化模型对应关系保留，不要求重新输入 Key；不再从 env 初始化或更新模型。CoreSetup 的统一继续动作按 ONBOARD-002 推进，Admin 保留正常编辑/保存和 readiness 检查，不要求用户重复完成首次引导。

Core 设置提供 Quick setup，路径与准入遵守 ONBOARD-002/004。完整 Runtime、模型管理和 Quick setup 使用同一持久模型与 Runtime。保留当前 Runtime 与模型对象的页内导航、显式 Test、敏感清理和未知结果读回。

已配置Runtime页面 SHALL 以当前模型安全摘要、配置影响范围、编辑与维护状态组织内容，不常驻 Make this Core ready 或 Configure runtime / Confirm readiness 首次部署轨道。模型名称/ID、协议、地址摘要、Key是否可用、modelRef和更新时间 SHALL 可读取；长技术身份按需披露，不回显Key。Edit runtime、显式状态检查、只读诊断及返回工作台/管理导航 SHALL 保留；未配置安装仍提供真实下一步，不删减 Default Work 的Skills、Packages和AGENTS能力。保存和读取采用统一局部三点与连续性规则，不混淆保存确认与Ready。

已配置时，运行环境首屏 SHALL 显示已确认的默认模型和 Core 就绪状态，并提供独立的「更换默认模型」与「检查就绪状态」。更换默认模型 SHALL 只更新后续新 Work 的默认模型并保留已保存 Agent 镜像。显式「保存运行环境」继续采用当前服务端发行版 Agent 镜像并检查就绪状态，提交前 SHALL 说明此影响。未配置时 SHALL 提供现有的完整配置路径。

#### Scenario: 首次选择自定义模型
- **WHEN** 用户在 AI models 添加 SDK 未收录的模型，回到 Runtime
- **THEN** Choose model 可直接选择，服务端自动使用同版发行 Agent image 保存/准备运行时，页面不出现镜像配置或高级覆盖，不需要其他配置步骤

#### Scenario: 首次配置
- **WHEN** 管理员选择已保存的完整模型并保存，无须提供 Agent image
- **THEN** 显示已保存配置、Key 可用性及真实 readiness，不重复填写 Key、不要求 Provider 或模板

#### Scenario: 从管理页或旧深链接首次配置
- **WHEN** 安装已有可用模型但尚无 runtime，管理员通过设置导航或 `/#/core/runtime` 打开运行环境，或尝试旧 `/admin/runtime` 和 `/runtime` 地址
- **THEN** 旧地址按 SUI-001 返回 404；当前管理入口可直接选择模型并保存，保存结果的 Agent 引用与服务端同版发行元数据一致，不存在必填镜像框、选择器或高级覆盖

#### Scenario: Agent 引用不能由浏览器覆盖
- **WHEN** 浏览器保存 runtime 时省略 Agent 镜像输入，或试图提交与服务端发行引用不同的值
- **THEN** 正常保存使用服务端内嵌引用，不同值被拒绝且不能改变生效镜像；无效或缺失的发行信息显示安全错误，不改为要求用户手填

#### Scenario: Docker 暂时不可用
- **WHEN** Core 已保存配置但环境检查失败
- **THEN** 显示已保存与未 ready 两种事实，刷新仍看到新值，允许稍后检查

#### Scenario: 真实不可用项
- **WHEN** 目录有停用/无 Key 模型，或旧镜像实际不支持所选执行
- **THEN** 显示该项及具体原因/升级方向，保留选择和草稿，不用 SDK 名称未知冒充不可用

#### Scenario: 缺少 credential 或提交失败
- **WHEN** 模型凭据不可用、没有有效选择，或保存 API 返回结构/字段校验错误
- **THEN** 明确说明 Key/模型条件或具体字段，保留原配置与非敏感草稿，不声称成功或自动选择另一模型

#### Scenario: 保留已有入口配置
- **WHEN** 打开旧初始化或 Provider 迁移得到的模型
- **THEN** 完整模型及引用可见、Key 可用性保留，无 Provider 管理或重填秘密步骤

#### Scenario: 镜像只在诊断中按需查看
- **WHEN** 管理员打开或编辑 Runtime，再展开技术诊断
- **THEN** 默认内容突出模型、保存和 readiness，展开后才查看完整已保存/发行镜像身份；诊断无修改入口，读取不改写已有配置

#### Scenario: 快速与完整配置共用事实
- **WHEN** 管理员在 Quick setup 保存后进入 Runtime/AI models，或在完整管理页修改后返回 Quick setup
- **THEN** 读取同一已确认模型与 Runtime，不创建第二套配置、不重复索要 Key；准备结果独立呈现，未保存内容先处理，已有 Work 不被改写

#### Scenario: 已配置Runtime用于维护
- **WHEN** 管理员在已配置且Ready的安装打开Runtime
- **THEN** 看到当前配置、作用范围和维护动作，而非要求重新完成部署的步骤轨道；可编辑模型引用/读状态，既有Work仍保留原配置

#### Scenario: 待完成步骤不冒充成功
- **WHEN** Overview 仍缺 Runtime 或等待 readiness 确认
- **THEN** SHALL 将未完成项表述为 Save runtime 或 Confirm readiness，不在该项未确认时显示 Runtime saved 或 Readiness confirmed

#### Scenario: 更换默认模型时保留已保存的镜像
- **WHEN** 运行环境已配置、当前发行镜像与已保存镜像有差异，用户选择另一个可用模型并明确设为默认
- **THEN** 模型确认后，运行环境、模型库和新 Work 默认配置显示同一个新默认。已保存镜像和已有 Work 的模型保持原值。

#### Scenario: 显式保存运行环境后确认其结果
- **WHEN** 用户选择「保存运行环境」并提交允许的配置
- **THEN** Core 使用当前发行镜像。页面分别表达配置已保存和后续就绪检查的确认、失败或未确认，并提供适用的只读检查。

### Requirement: 按编辑字段更新默认 Work

**Identifier:** SUI-CFG-003

默认 Work 页 SHALL 查看完整公开 configuration，并为 Skills、packages、AGENTS 内容提供编辑。base image SHALL 遵守 SUI-CFG-002 的发行镜像行为，在按需只读诊断中展示已保存引用，不作为常驻配置行或编辑项；不提供镜像输入框、选择器或高级覆盖，网页保存端 MUST 拒绝通过 baseImage 修改镜像。其他公开字段可以只读展示。Skills SHALL 按名称从启用项中选择并保持用户顺序，支持调整顺序及显式清空；packages SHALL 从启用 Core catalog 中多选、最多 64 个、可显式清空。当前选择若已不可用 SHALL 显示其名称和无效原因，不静默丢弃。Default Skills 没有选择时 SHALL 明确显示空状态，不能仅显示排序标题；选中项 SHALL 在本行提供可读取或可复制的完整名称、选中顺序及其可用状态。名称过长时 SHALL 在本行换行或提供紧邻的完整名称访问方式，不因溢出遮挡排序、移除或保存。重复的排序动作 SHALL 使用简短可见标签，并以包含完整 Skill 名称及方向的无障碍名称区分目标；不可用项的原因 SHALL 紧邻该项，且在用户处理前继续保留在草稿中。

保存 SHALL 只提交相对加载基线实际编辑的字段；服务端原子合并，未编辑字段及并发的无关修改 SHALL 保留，不提交 revision。请求内任一字段无效 SHALL 整体拒绝。无更改时保存不可提交；成功后用返回结果重置基线。未初始化默认配置时 SHALL 引导先配置运行时并禁用保存，不猜测一份配置。页面 SHALL 说明修改只影响后续新 Work，不触发已有 Work apply。

新 Work 默认配置 SHALL 在同页展示当前默认模型及 Skills、Pi Packages、工作指令（AGENTS.md），并在对应行就地展开编辑。默认模型行提供前往运行环境的入口。编辑项共用一份草稿。用户直接编辑默认 Skills、Pi Packages 的选择与顺序或 AGENTS.md 文本后 SHALL 就地自动保存有效修改，在原处表达变更、保存中、已保存或失败。导入草稿、Runtime 保存、更改默认模型、首设和独立库对象写入不随此提交。字段冲突、已保存基线变化与结果未知继续使用各自的核对和恢复流程。

#### Scenario: 仅修改默认 packages
- **WHEN** 管理员编辑 packages，另一管理员同时修改 AGENTS 或模型
- **THEN** 请求只含 packages，成功结果保留对方变更，Skills 等未编辑字段保持不变

#### Scenario: 清空某一默认选择
- **WHEN** 管理员显式清空 Skills 或 packages 并保存
- **THEN** 对应字段提交空数组，其他默认值保留，不禁用或移除 catalog 条目

#### Scenario: 选择在提交前被禁用
- **WHEN** 保存的某个 Skill 或 package 在 Core 已不可用
- **THEN** 显示字段错误并保留草稿，不保存部分默认配置

#### Scenario: 默认 Skills 为空
- **WHEN** 默认 Work 未选择任何 Skill
- **THEN** 页面明确显示没有选中项及选择入口；排序动作不出现，无实际改动不发起保存

#### Scenario: 长名称与重复排序动作
- **WHEN** 多个已选 Skill 的名称较长或相近，且管理员要改变顺序
- **THEN** 每行均可读取或复制完整名称并辨认顺序；可见排序按钮保持简短，无障碍名称准确包含该行完整名称和移动方向，360px 宽屏下不遮挡其他行操作

#### Scenario: 已选 Skill 不再可用
- **WHEN** 默认配置中的已选 Skill 被禁用或移除
- **THEN** 页面在对应项旁说明不可用及原因，仍保留其完整名称与顺序供管理员处理，不静默丢弃该项，也不将不可用状态误作保存成功

#### Scenario: 默认镜像只读且不可通过网页覆盖
- **WHEN** 管理员打开默认 Work 页面或其诊断，或浏览器试图提交 baseImage 修改
- **THEN** 默认页面不出现镜像配置行，诊断可只读查看完整已保存镜像，覆盖请求被拒绝且持久配置保持；Skills、packages 和 AGENTS.md 仍按各自编辑与保存规则工作

#### Scenario: 多项编辑后在同页保存
- **WHEN** 用户展开一行修改 Skills，再展开另一行修改 AGENTS.md
- **THEN** 按真实修改自动提交，受原写锁保护，原响应只确认对应快照，不清除后续修改。保留所编辑的两项最终内容，说明新设定只用于之后新建的 Work。

#### Scenario: 默认值保存失败或结果未确认
- **WHEN** 当前修改被拒绝、内容冲突或写入后连接中断
- **THEN** 原处保留草稿、原因及修正或核对入口；未知时阻止重复写入，只读核对原字段，不由下一次输入、导航或重新连接自动重发，不用旧结果覆盖更晚编辑

### Requirement: 从文件或编辑器保存 AGENTS 内容

**Identifier:** SUI-CFG-004

AGENTS 编辑区 SHALL 允许选择本地 UTF-8 文本文件或直接编辑现有内容，字段及帮助文案统一使用 `AGENTS.md`。选择文件 SHALL 只在浏览器读取并填入编辑器，不要求服务器路径、不立即保存；来自导入的草稿即使继续编辑也须明确提交，其他字段自动保存不得夹带；已有未保存内容被替换前 SHALL 确认。文件选择取消、读取失败、非法 UTF-8 或超过 256 KiB SHALL 保留原草稿。直接编辑也 SHALL 按 UTF-8 字节数执行 256 KiB 限制；空文本表示显式清空。保存 SHALL 提交文本原文，不提交文件路径或自动解析 Markdown 指令。

#### Scenario: 选择后继续编辑
- **WHEN** 管理员选择合法文件，再编辑其中一行并保存
- **THEN** Core 保存编辑器中的最终文本，后续读取一致，原文件路径不进入 Core

#### Scenario: 文件超限或无效
- **WHEN** 选中文件超过限制或无法按 UTF-8 解码
- **THEN** 显示具体错误，已有编辑内容和服务端配置不变

#### Scenario: 临界大小与清空
- **WHEN** 文本编码后恰为 256 KiB，或管理员清空内容
- **THEN** 两者可提交；大于 256 KiB 时阻止提交并提示超限

### Requirement: 在 Serve UI 直接管理模型

**Identifier:** SUI-MODEL-001

Desktop 的 Core 设置 SHALL 提供可发现的「模型库」导航、平铺模型列表及新增/编辑模型表单。Add Model SHALL 打开紧凑对话框，不常驻列表底部；独立首设表单不变。主流程为“添加模型 → Test（可选）→ 保存 → Choose model”，不出现 Provider 创建/详情/分组或能力模板/Capabilities JSON 配置步骤。

新增表单 SHALL 只要求 Model ID、API type（Responses/Messages）、Base URL、API Key；显示名称可选，留空使用 Model ID。新模型 Model ID 与显示名称的输入上限均为 256 个字符，与创建、编辑及读取契约一致；长名称可编辑，不因旧 Provider 的 128 字符限制被截断或误拒绝。模型保存成功直接成为完整条目，不需要再添加子模型。Key 编辑不回填，留空保留；其他字段预填。每条模型独立管理连接、启停、Key 和删除依赖。

Messages 根地址与末尾 /v1 写法均可直接 Test/保存，提示随协议一致；普通地址表示不被当作错误。模型显示已保存、启停和 Key 可用性，SDK 未收录/Thinking 未确认不应显示为模型未配置或要求补模板。

Test SHALL 在模型表单直接检查草稿，名称不是必填项；Modal 展示目标、测试消息、进行中、实际回复或安全原因/恢复、HTTP 状态（如有）、时间/耗时及截断/过期。页面保留摘要和查看入口，查看不外发。关闭、导航、身份失效及晚到结果的隔离、焦点恢复、纯文本转义和窄屏滚动沿用既有 dialog 约定。

本地校验说明字段及修改方向，明确请求未外发；实际请求失败与结果未确认分别表达，不只显示通用错误/category。返回表单可定位字段，修正或新检查清除已不适用错误。保留非敏感草稿，Key 不进入持久存储；供应商认证失败只影响 Test，真正准入失效清理敏感内存并恢复普通入口。Test 失败不禁用保存/启用，未知写入仍先读回，不自动重提。

Read current data 与 Configure runtime SHALL 仍位于统一标题栏操作区；模型详情使用 All models 返回导航。移除旧 All providers/Provider connection 操作。加载、空列表、失败和真实不可用状态分开，360px 可访问完整目标、操作与恢复入口。

模型库 SHALL 根据已确认的新 Work 默认模型标记对应条目。新增、编辑和测试模型与设为默认使用区分的动作与反馈；目录读取成功本身不得作为默认模型已变更的依据。

#### Scenario: 打开与取消新增
- **WHEN** 用户从模型库打开新增、输入字段或显式 Test 后按 Escape
- **THEN** 焦点进入可操作的对话框，窄屏可滚动到提交与取消；先处理最内层及未保存保护，允许关闭后回到原触发点。输入或关闭不自动测试、保存、启用或切换默认；敏感输入按原规则清理

#### Scenario: 一个表单完成添加
- **WHEN** 管理员填写四项连接字段、可选 Test 后保存
- **THEN** 新模型出现在平铺列表，无 Provider、子模型或能力 JSON 步骤，随后可进入 Runtime 选择

#### Scenario: 自定义 ID 不被隐藏
- **WHEN** 用户保存 SDK 未收录的合法 Model ID
- **THEN** 模型列表正常展示，Choose model 可见且可选，不要求手工处理能力信息

#### Scenario: Test 失败后保存
- **WHEN** Test 因认证、404 或网络失败，用户关闭 Modal 保存有效配置
- **THEN** 保存可完成，失败检查与保存事实独立保留，模型仍可选择，Key 不回显

#### Scenario: 草稿与结果恢复
- **WHEN** Test 未返回时关闭/换页，或读回后查看旧结果
- **THEN** 结果不重新打开或覆盖其他目标，旧检查明确过期，查看不重发且非敏感草稿保留

#### Scenario: 字段与登录错误
- **WHEN** 输入字段无效、目标拒绝 Key，或 Desktop 准入失效
- **THEN** 分别定位字段、显示对应请求恢复或入口提示，供应商错误不改变 Core 授权，也不能泄露原始错误/Key

#### Scenario: 平铺页面与窄屏
- **WHEN** 用户在桌面或 360px 打开列表/详情
- **THEN** 操作在统一标题栏，返回导航为 All models，无 Provider 管理残留或横向遮挡

#### Scenario: 长名称模型可管理
- **WHEN** 管理员在新增/编辑表单填写 129 或 256 字符名称，或读取由长 Model ID 生成的默认名称
- **THEN** 表单与 API 使用一致上限，完整值可保存、回读和继续编辑，360px 下可访问完整值与操作，超过 256 的值不能提交为成功

#### Scenario: 保存模型与设为默认的反馈不同
- **WHEN** 用户保存或测试模型 B，而已确认默认模型为 A
- **THEN** 模型库保留 A 的默认标记。用户显式指定 B 并取得确认后，才标记 B 为新 Work 默认模型。

### Requirement: 模型启停与删除在应用内确认

**Identifier:** SUI-MODEL-CONFIRM-001

Core Settings 中的模型启用、停用和删除 SHALL 使用紧凑的应用内模态 Dialog，清楚说明动作和原模型，区分取消、确认与删除的危险语义，不使用浏览器原生确认。只有显式确认且身份、页面、原模型和操作仍有效、原读写及未知结果保护允许时，才可启动一次原操作。取消或过期不写入，不修改其他模型，合法时恢复原焦点；原权限、删除依赖与未知结果核对继续生效。

#### Scenario: 取消或上下文失效不提交
- **WHEN** 分别打开启用、停用或删除确认后取消、按 Escape，或在确认前切换身份、页面或原目标失效
- **THEN** 不发送模型修改，过期窗口不能继续提交，不把焦点或反馈移到新页面的无关目标

#### Scenario: 确认一次并保留原保护
- **WHEN** 确认一个仍合法的模型操作，连续触发确认，或本次写入响应丢失
- **THEN** 只向原模型提交一次；服务端拒绝仍按原规则反馈，未知结果保持原只读核对入口，不自动重发或解除写保护
