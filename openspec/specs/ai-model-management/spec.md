# ai-model-management Specification

## Purpose

定义管理员以单条模型配置完成连接、消息 Test、保存与选择的行为：每个模型直接拥有协议、Base URL、Model ID 和只写 Key，不要求先创建 Provider 或填写 SDK 能力模板，同时保持权限、凭据、历史和已接受执行的一致性。

## Requirements

### Requirement: 管理独立模型配置

**Identifier:** AIM-001

管理员 SHALL 在一个模型表单中提供 Model ID、接口协议、Base URL 和 API Key，显示名称可选，省略或留空时使用 Model ID。接口 SHALL 仅接受 openai-responses 和 anthropic-messages。一次保存 SHALL 创建完整模型配置，不要求创建/选择 Provider、填写能力模板、Capabilities JSON、上下文窗口或价格。

每条模型 SHALL 有稳定管理 id、当前 modelRef、独立 enabled 状态和时间；同一 Model ID 可用于不同连接配置，列表与选择器须通过显示名和安全标识区分。管理员 SHALL 能直接读取、编辑、启停及受依赖保护删除模型。未知字段、非法协议、无法解析/禁止组成的 URL 或无效 Key 输入 SHALL 原子拒绝并给出可确认的字段；不以网络可达或 SDK 收录为保存前提。

Messages 根地址、末尾 /v1 和尾斜杠 SHALL 自动解析为相同连接，保留非版本前缀，避免重复 /v1；Responses 保留 API base 语义。同一有效地址表示变化不发布无意义新 modelRef。记录 SHALL 正常重启后保持；旧 Provider 子模型须保留映射为独立模型，不重输 Key、不丢失引用，不重复迁移或重启用旧停用项。

Model ID 与新模型显示名称 SHALL 各允许最多 256 个字符，默认名称、显式名称、编辑和读取输出遵守同一限制。合法长 Model ID 不填名称时 SHALL 返回合法完整模型，不能截断其身份或默认名称来规避校验。保留旧兼容接口时，128 字符的名称显示别名只属于兼容投影，不能反向修改新模型原始值、稳定 id、modelRef、Key 或历史。

#### Scenario: 一次添加完整模型
- **WHEN** 管理员只填写必需的四项连接字段并保存
- **THEN** 得到一条以 Model ID 为默认名称的完整模型，无 Provider/能力模板步骤，模型可读取和继续管理

#### Scenario: 相同 Model ID 的多个配置
- **WHEN** 两条模型使用相同 Model ID、不同端点或 Key
- **THEN** 两条配置独立存在并可区分，选择、编辑和凭据不混用

#### Scenario: 旧目录兼容
- **WHEN** 现有 Provider 下有多个模型，升级并多次重启
- **THEN** 已保存模型、Key 可用性、引用和有效启停状态保留为独立配置，不产生重复条目；后续编辑一条不影响其他条目

#### Scenario: 长模型 ID 和默认名称
- **WHEN** 管理员使用 129 或 256 字符 Model ID，不填显示名称，随后读取、编辑或清空名称
- **THEN** 默认名称完整采用 Model ID，创建/读取/编辑结果均通过公开模型 DTO，旧兼容读取也返回合法投影；257 字符输入原子拒绝，Unicode 字符不被按字节截坏

### Requirement: 模型只写凭据与独立轮换

**Identifier:** AIM-002

创建模型 SHALL 要求非空有效 Key；编辑省略 credential 保留，显式新值原子轮换，空值/空字符串拒绝。UI 空 Key 编辑输入表示省略，不回填旧值。Key SHALL 不进入管理读取、浏览器持久存储、公开列表/历史、日志或公开错误，只用于授权管理、secret 存储和当前获准模型私有执行。

轮换 SHALL 只作用于该模型，独立于其他条目，即使旧迁移条目曾共享连接或 secret。新获准 Run 使用当前 Key，无需重启 Work 或 Apply。已接受 Run 保持固定执行/凭据绑定，已发请求不重发；未开始且准入失效时安全失败。未知写入结果先安全读回，不自动重复轮换，旧 secret 不提前清理。

Key 轮换 SHALL 不主动停止或替换正在运行的 Work Agent。Core 重启后，对仍运行且通过当前身份及完整 readiness 核验的 Agent SHALL 接管原实例，不因启动挂载保留旧 Key 而改写材料、重建容器或中断已有 Run；新 Run 仍按当前模型授权和 Key 执行。Work 需要重新启动时 SHALL 使用本次启动解析并固定的模型凭证；与原代次已发布材料不同则按运行及生命周期契约切代，不要求用户重新选择模型、Apply、恢复旧 Key 或重建 Work。该过程 SHALL 保留已有模型执行定义、active/desired 关系及 Session/Run 历史。

#### Scenario: 编辑不重填 Key
- **WHEN** 管理员仅修改名称或其他非秘密字段并省略 credential
- **THEN** 原 Key 保留，公开读取只显示可用性，表单不回显 Key

#### Scenario: 同源模型独立轮换
- **WHEN** 两条模型来自同一旧 Provider，其中一条轮换 Key
- **THEN** 只有该模型的新 Run 使用新 Key，另一条模型及已有请求保持原行为

#### Scenario: 停止后轮换并恢复 Work
- **WHEN** Work 使用 Key A 完成过 Run，停止后管理员轮换为 Key B，用户再次 Start
- **THEN** Work 自动以绑定 Key B 的新运行代次恢复，原 Session 历史可读且后续获准 Run 使用 Key B，无需 Apply 或恢复 Key A

#### Scenario: 运行中轮换后接管
- **WHEN** Key 从 A 轮换为 B，原 Agent 继续运行，随后 Core 异常退出并重启
- **THEN** Core 验证并接管同一 Agent，已有执行不因接管被重放或取消，新获准 Run 使用 Key B，旧挂载不能绕过模型停用

#### Scenario: 启动过程中再次轮换
- **WHEN** 一次启动已持久固定 Key B 的绑定，启动完成前管理员又轮换为 Key C
- **THEN** 同一次启动及其崩溃续行保持原启动绑定，不反复改写或切换代次；激活后的新获准 Run 使用 Key C，执行前仍核验当前准入

### Requirement: 消息 Test 独立于保存和选择

**Identifier:** AIM-003

管理员 SHALL 在新增/编辑模型表单直接 Test 当前完整草稿，或检查已保存模型；名称不是 Test 必填项，无 Provider 前置步骤。保存项省略 Key 使用当前保存值。Test SHALL 向指定 Model ID 发送固定 user 消息 `Reply OK`，通过单次 Go HTTP Responses /responses 或 Messages /v1/messages 请求取得实际 assistant 文本，路径与保存/实际执行规范化一致。 Test SHALL 使用非流式最小消息体，只包含所选模型、一条上述 user 消息及 64 个输出 token 的上限；不附加 system、工具、历史或 Thinking 配置。鉴权、客户端标识和必要的匿名会话信息 SHALL 由传输层处理，用户不需填写额外字段。

Test SHALL 不保存草稿、改默认/启停、创建 Work/Session/Run/Apply 或启动资源，不通过 Agent 执行，不自动重试。Test 成功、失败、未执行均不构成保存、启用或进入 Choose model 的门槛。网络、远端 404、认证、模型或协议失败只影响本次检查；结构错误定位字段，明确此时未外发。

Modal SHALL 展示目标、测试消息、实际回复或安全原因/恢复建议、检查时间/耗时及真实 HTTP 状态。成功须有非空 assistant 正文，不伪造 OK，不把推理/工具内容作为回复；20 秒、64 KiB 原始响应、8 KiB UTF-8 展示上限及明确截断保留。错误区分认证、模型、限流、DNS/TLS/连接、超时、供应商错误、协议不匹配、空回复和大小上限，不透传原始异常、Key、认证头或内部路径。

结果 SHALL 绑定发起草稿/保存项，输入变化或读回后标为过期。关闭、导航或身份变化后晚到结果不重新打开/覆盖新 Modal；查看旧结果不外发，不丢弃非敏感草稿。供应商 Key 错误只影响 Test。Core 准入或当前浏览器上下文失效时清理敏感内存并按当前入口恢复。

#### Scenario: 新增草稿直接 Test
- **WHEN** 管理员未保存模型就填写四项连接字段并 Test
- **THEN** 请求使用该模型草稿，Modal 展示真实结果，目录与默认不改变，名称留空仍可检查

#### Scenario: 失败不拦保存和选择
- **WHEN** Test 返回认证/404/网络错误后，管理员保存结构有效且启用的模型
- **THEN** 模型保存并进入 Choose model，错误事实单独保留，不需要先获得成功 Test

#### Scenario: 原协议与结果边界
- **WHEN** 两种协议分别返回正常文本、空/推理/工具内容、超大回复或安全错误
- **THEN** 按实际协议提取和分类，截断明确，私有材料不回显，不能仅凭 2xx 显示成功

#### Scenario: 最小推理请求
- **WHEN** 管理员在任一模型入口显式发起新的 Test
- **THEN** 系统向指定模型发送一次固定 `Reply OK`，使用当前协议的最小消息体、64 个输出 token 上限及非流式模式，不调用 Agent 或创建业务会话，页面显示同一实际测试消息

### Requirement: 独立模型准入与删除保护

**Identifier:** AIM-004

模型启停 SHALL 独立、幂等，不要求 Provider 状态操作。停用阻止该模型的新默认/覆盖/自动执行，保留 Work 容器、历史和已发请求；已接受未外发的执行仍重验准入。重新启用不改变其他模型。

删除 SHALL 在被 Core 默认或未删除 Work active/desired 引用时返回安全依赖冲突，不自动改默认、级联删除或读取他人 Session。只有历史或 Session 偏好引用不阻止模型退出目录，旧事实可读且旧偏好明确不可用。所有执行版本的引用均受保护，秘密按真实引用保守回收。

#### Scenario: 停用一条配置
- **WHEN** 管理员停用与另一条模型具有相同 Model ID 的配置
- **THEN** 只有被停用条目阻止新执行，其他模型、Work 和历史不被停用动作修改

#### Scenario: 删除存在引用的模型
- **WHEN** 模型被默认或 live Work 配置引用
- **THEN** 删除返回安全依赖类别，指导先切换引用，不引入 Provider 删除步骤或自动重绑定

### Requirement: 保存后直接选择且默认保持独立

**Identifier:** AIM-005

已保存、启用且凭据可用的模型 SHALL 进入 Runtime Choose model；兼容的已运行 Work SHALL 能刷新后在 Chat 选择。不得因 Model ID 不在 SDK 目录、缺少模板、Thinking 未确认或 Test 未成功而隐藏模型。停用、缺凭据或实际环境不兼容项 SHALL 有明确原因及恢复方向，不静默消失。

新增、Test 或编辑模型 SHALL 不自动换 Core 默认。管理员显式选择默认只影响后续新 Work，保留其他最新默认字段；已有 Work 捕获及 Session 不隐式改变。未配置 Agent image/默认时如实显示尚未 ready，但模型添加/Test/保存继续可用。旧 Runtime/operator/env 初始化入口继续产生稳定对应模型，不覆盖独立目录或重启用旧条目。

#### Scenario: 自定义 ID 直接可选
- **WHEN** 管理员保存固定 SDK 未收录的 Model ID，未提供任何能力定义
- **THEN** Runtime Choose model 出现该条目，兼容 Work Chat 也可选并实际发送普通消息，不再要求额外配置模板

#### Scenario: 默认不自动切换
- **WHEN** 新模型添加并 Test 成功或失败
- **THEN** 原默认保持，用户明确选择该模型后新 Work 才继承它，旧 Work 不改绑

### Requirement: Thinking 不阻断基本模型使用

**Identifier:** AIM-006

已知模型 SHALL 自动保留 SDK 已确认的真实 Thinking 档位与映射，不因自定义地址或显示名丢失。未知 Model ID SHALL 自动建立所选协议的普通消息执行定义，不要求管理员配置能力模板/JSON，也不把 Thinking 未确认当作模型不可用。

未知 Thinking SHALL 单独显示未确认，不伪造 SDK 已确认档位或已确认“不支持”；支持完整协议兼容契约的 Work SHALL 为所有执行准入有效的 openai-responses／anthropic-messages 模型提供按协议确定的兼容推理方式及档位，无论 SDK 是否收录、SDK 声明哪些等级或是否仅声明 Off；用户 SHALL 能在聊天设置中明确选择，无需管理员补填能力定义、改变 Model ID 或更新 SDK 模型目录。SDK 能力事实与协议映射 SHALL 在内部独立保留；界面合并为单一等级选择，不展示重复来源或模式，不以 SDK 能力限制协议声明等级的选择。等级选择不改变模型目录的能力事实，不显示额外能力认证说明；普通模式表示未请求额外 Thinking，不误报为已确认 Off。已有非空 Thinking 偏好不得静默降档或清除，需用户明确确认兼容设置。设置、初始化和实际请求使用一致定义，管理流程不新增默认 Thinking 档位，Test 不证明 Thinking 全能力。

#### Scenario: 已知模型保留 Thinking
- **WHEN** 用户通过完整模型配置选择 SDK 已知的 reasoning 模型
- **THEN** 原有真实档位与请求映射保持，无模板填写或管理员默认档位步骤

#### Scenario: 未知模型普通消息
- **WHEN** 已配置模型的 Thinking 无法确认，用户新建会话正常发送
- **THEN** 模型可选且消息按原协议/ID/端点执行，Thinking 标为未确认/未请求，不用伪造 Off 换取可执行性

#### Scenario: 旧 Thinking 偏好保留
- **WHEN** 已有非空 Thinking 设置与新选择的未知模型不兼容
- **THEN** 保留原事实并明确提示，由用户显式确认普通模式或其他兼容设置，不静默修改已有 Run

#### Scenario: 新型号无需管理员配置推理
- **WHEN** 用户选择未被 SDK 收录、使用任一现有协议的新型号或网关别名，并在聊天设置中明确选择兼容推理
- **THEN** 可保存设置并在下一次手动 Run 请求对应参数，无需改名为旧型号、配置能力 JSON、重新 Test 或调整管理员默认

#### Scenario: 已收录型号的兼容等级
- **WHEN** SDK 已收录某 Responses 或 Messages 型号，但其内置档位缺少某个现有协议兼容等级
- **THEN** 用户仍可选择该协议声明的兼容方式和等级并用于下一次手动 Run，SDK 档位事实不被修改，不要求升级 SDK

#### Scenario: SDK 仅声明 Off 的兼容连接
- **WHEN** SDK 对一个执行准入有效的模型仅声明 Off，而其连接使用支持的两种协议之一
- **THEN** SDK 内部事实仍如实为 Off，界面提供包含协议等级的唯一列表；真实服务拒绝兼容请求时原 Run 明确失败，不将 SDK 资料当作禁止用户请求兼容等级的依据

#### Scenario: 相同协议不依赖型号识别
- **WHEN** 用户在同一协议的已知型号、未收录型号和网关别名之间查看兼容设置，或 SDK 更新了型号资料
- **THEN** 该协议的版本化兼容方式及等级集合保持一致，已保存设置不被切换、降档或清除，管理员表单不增加能力配置步骤

### Requirement: 标准协议驱动的供应商无关消息 Test

**Identifier:** AIM-007

模型 Test 的协议、连接目标、模型与凭据 SHALL 以用户所选的 `anthropic-messages` 或 `openai-responses` 以及草稿或保存项的 Base URL、Model ID 和 Key 为准，遵循相应官方协议的请求路径、鉴权、请求结构及可见 assistant 文本响应语义。Messages 的根地址、末尾 `/v1` 与尾斜杠形式 SHALL 保留前缀且解析为同一 `/v1/messages`；Responses SHALL 在 API base 后追加 `/responses`。Test、模型保存与实际执行 SHALL 对同一输入使用一致的协议、规范化端点、模型和凭据绑定。

Test SHALL 保持所选协议、鉴权与模型；传输层 SHALL 为预先确认的兼容端点自动提供必要的匿名客户端会话信息，且在首次外发前完成准备。端点匹配 SHALL 使用规范化后的精确主机、协议和路径范围，其他端点不附加该兼容信息；不得从上游任意错误文本动态决定头部或自动重试。用户无需填写供应商、SessionID 或自定义请求头。Test SHALL 保持 AIM-003 的单次消息、独立保存、超时、响应大小与秘密保护约束。Test SHALL 如实呈现单次请求得到的实际非空 assistant 文本或可安全表达的失败类别和真实 HTTP 状态，不把原始上游敏感文本回显，也不把上游通用鉴权错误断言为 Key 一定无效。

Test 成功 SHALL 仅证明当前短消息请求取得协议规定的非空 assistant 文本，MUST NOT 声称流式输出、工具调用或完整聊天已通过；失败 SHALL 不断言实际聊天必然失败。Test 和聊天使用不同执行路径时，其事实与边界 SHALL 可辨。

标准响应携带非空 assistant 文本但标明生成未完成或达到输出 token 限额时，Test SHALL 展示已有文本并标识回复不完整或已截断；上游未完成和显示长度截断 SHALL 不被描述为必然只由显示上限造成。未完成响应没有可见 assistant 文本时仍 SHALL 报告空回复。

#### Scenario: Messages 等价地址和标准请求
- **WHEN** 管理员使用同一自定义路径的 Messages 根地址、末尾 `/v1` 或尾斜杠形式测试相同模型和 Key
- **THEN** 每次仅发送一次标准 Messages 请求到相同的单个 `/v1/messages` 路径，保留自定义前缀和所选模型，展示真实 assistant 文本或实际失败

#### Scenario: Responses 标准请求
- **WHEN** 管理员选择 Responses 并填写 API base、模型和 Key 发起 Test
- **THEN** 系统向该 API base 的 `/responses` 发送一次符合 Responses 协议的消息请求并按协议解析实际回复

#### Scenario: 相同协议不随服务商改变
- **WHEN** 两个不同主机提供同一所选标准协议并收到相同模型测试参数
- **THEN** 两次请求遵守同一协议语义，消息体、鉴权、模型与单次请求语义不随服务商改变；只有命中明确兼容范围的端点附加必要匿名会话头，其他端点不附加

#### Scenario: 真实响应和有限结论
- **WHEN** 端点返回非空 assistant 正文、空正文、工具或推理内容、错误响应或非法协议响应
- **THEN** 仅非空 assistant 正文判定本次 Test 成功，其他情况呈现安全失败事实；结果不宣称完整聊天、工具或流式能力通过

#### Scenario: 上游鉴权失败
- **WHEN** 上游以 HTTP 401 或 403 拒绝 Test
- **THEN** 结果保留实际状态并说明请求的鉴权或权限遭拒，不泄露 Key、原始认证头或任意上游私有内容，不断言 Key 本身必定无效

#### Scenario: 输出限额产生不完整正文
- **WHEN** Responses 返回 `incomplete` 并包含非空 assistant 正文，或 Messages 以 `max_tokens`、`model_context_window_exceeded` 停止且包含非空 assistant 正文
- **THEN** Test 展示实际正文并标记不完整或截断，不误报协议不匹配；没有 assistant 正文时报告空回复

#### Scenario: Test 与实际执行绑定一致
- **WHEN** 测试并保存相同的协议、等价 Base URL、Model ID 和 Key，随后发起获准的普通聊天
- **THEN** Test 与聊天使用各自执行路径中的相同协议、规范化目标、模型和对应凭据；各自结果分别报告

#### Scenario: 无额外输入的匿名请求上下文
- **WHEN** Test 的规范化目标命中需要会话标识的兼容范围
- **THEN** 系统为该次显式 Test 生成新的匿名临时标识并在第一次请求中附加所需会话头，不持久创建业务会话、不复用用户或 Work 身份，不要求管理员补填字段

#### Scenario: 相似地址不获得兼容信息
- **WHEN** 目标为相似主机名、不受支持的路径或协议
- **THEN** 系统继续按所选协议处理或按现有 URL 校验拒绝，不误加另一端点的兼容会话头，也不携凭据跟随重定向

#### Scenario: 用户端点真实最小推理成功
- **WHEN** 用户提供的 `https://opencode.ai/inference/go/anthropic`、`deepseek-v4.1-flash` 与有效 Key 已在对照请求中成功，管理员在新构建页面显式点击 Test
- **THEN** Piwork 实际发送一次 `Reply OK` 请求，获得真实 HTTP 200 和可见 `OK` 回复，保存配置与已有 Work 不受影响；curl 或合成服务成功不能替代该页面验收

### Requirement: 独立模型的管理员 API 与兼容迁移

**Identifier:** AIM-API-001

管理员 API SHALL 在 /api/v1/admin 提供 POST/GET models、GET/PATCH models/:id、POST models/:id/enable、POST models/:id/disable、DELETE models/:id 和 POST model-tests；公共 DTO 不包含 Provider、能力 JSON 或秘密。Model ID 与可选显示名最大 256 字符，相同 ID 允许独立连接。普通用户只选择获准模型，不能调用管理 API。

创建输入 SHALL 为 `{model, api, baseUrl, credential, name?}`；读取的平铺模型字段为 `id/name/model/api/baseUrl/modelRef/enabled/credentialAvailable/createdAt/updatedAt`。PATCH 至少提供 model/api/baseUrl/credential/name 中一项，省略 Key 保留、显式空 Key 拒绝、空 name 恢复完整 Model ID。Test 接受完整 `{api,baseUrl,model,credential}` 草稿，或 `{modelId,api?,baseUrl?,model?,credential?}` 的保存项覆盖，省略字段采用已保存值而不泄漏 Key。

Responses SHALL 在 API base 后追加 /responses；Messages 根地址和等价末尾 /v1 规范化为一个 /v1/messages 并保留网关前缀。除 loopback HTTP 外要求 HTTPS，拒绝完整请求路径、内嵌凭据、query/fragment。型号/协议/实际端点改变发布新的执行引用，等价 Messages 地址、改名、Test 与 Key 轮换不改已捕获引用。

模型 Test SHALL 使用表单覆盖和当前/已有 Key 发一次 `Reply OK` 请求，不自动重试或携凭据跟随重定向；20 秒、响应 64 KiB、安全助手文本 8 KiB，非空助手文本即可，空/reasoning/工具结果不算成功。Test 不保存草稿、不改变默认、不启动 Work，也不是保存/启用门槛；供应商认证失败不注销管理员，弹窗晚到响应不重开，旧结果可查看并标明陈旧。

旧 Provider 子模型 SHALL 事务且幂等迁移为独立连接，保留有效启用、Key、引用、Work 捕获和显式定义，无子模型不猜测。升级前停止并备份配套数据/卷，旧二进制不直接打开新 registry。未显式选择兼容推理的未知 Thinking 使用 Normal/null，旧缺省 Off 和自动 Run 的普通模式不混同；chat contract 3 的 reader 与快照完整保留 null，导入使用目标唯一匹配模型及其 Key，源授权不迁移。

新 Test 结果的 `testMessage` SHALL 为 `Reply OK`；配套 reader SHALL 同时接受已有 `Reply with OK.` 结果并按原值展示，新请求不得继续发送旧提示词。此兼容读取不改变保存项、Key、modelRef 或历史内容。

#### Scenario: 新旧测试消息读取兼容
- **WHEN** 新 reader 分别收到新 `Reply OK` 结果与已有 `Reply with OK.` 结果
- **THEN** 两者均按真实返回内容展示，旧结果保留原测试消息，下一次显式 Test 只发送 `Reply OK`

#### Scenario: 按现行契约操作与核对
- **WHEN** 用户或维护者使用上述现行入口，并满足对应身份、平台与运行条件
- **THEN** 操作、边界、拒绝及恢复遵循上述契约，不依赖已移除的开发手册；历史版本描述不覆盖当前有效 Spec
