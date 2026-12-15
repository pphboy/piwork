# Spec Delta

## MODIFIED Requirements

### Requirement: 新聊天能力可被安全发现并独立降级

**Identifier:** CONV-CHAT-CAPABILITY-001

获准调用者 SHALL 能确认当前 Work 是否支持基础命令、模型 Thinking 能力、完整 Session 设置和结构化工具历史；Core 的可选能力协商不改变已有 Agent 的基础聊天或 Service 准入，Desktop 消费范围遵守 DWUI-CURRENT-001。缺少能力确认 SHALL 明确返回不支持，不能伪造空目录、Off 已保存或成功响应，也不能自动替换固定镜像。

chat contract 5 SHALL 明确提供不依赖 SDK 模型识别的协议兼容选择；目录中的已知模型可同时携带 SDK 档位与后端声明的兼容方式，未知模型保留 unknown、空 SDK 档位与 null 默认。Desktop SHALL 只按 chat contract 5 读写聊天选项；Core 和业务 CLI 的既有协议处理保持。任何调用者不得合成未声明选项、伪报能力或删除 profile 后假装保存成功。未知未来版本 SHALL 不被推断为已支持当前可选功能。

所有新增读取与修改 SHALL 沿用 Work 所有者授权、交互范围、active context、实际运行实例和 Session 归属规则；模型设置修改只对可继续的 Session 有效，历史读取保持原只读资格。旧实例/旧身份的晚响应不能归属新对象。公开目录、能力、设置和历史 SHALL 不返回宿主路径、凭据路径、密钥、内部 context identity 或配置修订。

#### Scenario: 旧 Agent 正常聊天
- **WHEN** Work 的固定 Agent 支持原聊天但未声明新能力
- **THEN** Core 按原有准入处理已支持的调用；Desktop 只提供能按当前契约确认的操作，缺失能力明确不可用，不尝试升级镜像

#### Scenario: 越权及实例变化
- **WHEN** 非所有者读取命令或修改设置，或请求期间 active 实例被替换
- **THEN** 按原授权或实例规则拒绝，不泄露新旧对象私有信息，不接受旧实例返回值为新实例事实

#### Scenario: 新版目录包含已知与未知模型
- **WHEN** Work 声明 chat contract 5，其目录同时包含 SDK 已知、未知和仅 Off 的两种协议模型
- **THEN** 每个合法模型均提供对应的完整兼容方式，SDK 能力字段保持各自真实含义，空覆盖列表但默认有效时仍提供默认模型的兼容选择

#### Scenario: 旧 Agent 的兼容边界
- **WHEN** Desktop 读取到 contract 0–4 或不认识的未来聊天版本
- **THEN** 设置入口说明缺少当前能力，保留已有事实与草稿，不转发旧版写请求，不把未来版本当作已支持，不自动 Apply，不阻塞独立 Service 访问

### Requirement: 原生 Core 与 SDK 会话的协商和冷恢复

**Identifier:** CONV-ADAPTER-001

Core SHALL 负责用户授权、desired/active 与代次、Docker 和路由准入，完整 TS Agent 保持 SDK、Session/Run、模型/工具、MCP 与私有历史。只有当前 ready 代次 mTLS 通过才转发 Session/Run；观察断线只结束观察，明确 cancel 才中止执行。稳定 SDK Session ID 和历史路径 SHALL 可在另一进程恢复，路径存在不能冒充 SDK 已持久化消息。

可选聊天能力 SHALL 独立协商，Core 按实际协商结果处理有效请求，Desktop 按 DWUI-CURRENT-001 限制依赖未确认能力的动作，不自动换镜像。模型、Thinking、资源命令和原键查询按有效 agent-conversation / ai-model-management 契约；非浏览器调用仍按原有契约读取 chat contract 3／4；不依赖 SDK 模型识别的完整协议兼容选择使用 chat contract 5，不以旧文档的 contract 1／4 或 history schema 4 作为当前上限。Run 固定受理设置和来源，执行前核对同一模型与凭据描述，不替换失效模型。

资源命令 SHALL 仅从 validated active 资源发现，text 禁止 slash 展开，command 只执行已确认资源，旧省略行为保持；未知提交只查原键不自动重发。工具历史 SHALL 保持安全顺序块、原 Run 关联和 UTF-8 64 KiB 有界预览，不公开完整参数、原始 Thinking、凭据或私有路径。当前 Agent 的受管历史 SHALL 使用 schema 8 与独立 Memory schema 1，已知 schema 4/5/6/7 按各自定义静态读取和导入，不能把过期十三表描述当成当前数据库定义。升级及回退遵循 CONV-SNAPSHOT-001，不降低原身份、授权或结果未知保护。

#### Scenario: 按现行契约操作与核对
- **WHEN** 用户或维护者使用上述现行入口，并满足对应身份、平台与运行条件
- **THEN** 操作、边界、拒绝及恢复遵循上述契约，不依赖已移除的开发手册；历史版本描述不覆盖当前有效 Spec

### Requirement: 分页历史能力独立协商且保留原始历史

**Identifier:** CONV-HISTORY-COMPAT-001

新版分页历史与配套轻量响应 SHALL 通过独立能力版本明确协商，不提高基础聊天准入门槛或自动替换固定 Agent 镜像。旧 Agent 未支持时 SHALL 明确不支持新版通道，Core 保留原本可用的基础聊天与非 Desktop 调用者的旧读取。Desktop SHALL 只按 DWUI-HISTORY-RECOVERY-001 通过当前分页通道和配套轻量响应读取，不请求旧整份历史。客户端不得把缺少能力、读取失败或部分结果当作完整空历史，也不得将不断重试旧整份接口作为长会话恢复方案。

新增读取投影 SHALL 不改写 SDK 原文、消息树、既有 history schema、完整包格式、Session context、幂等记录或导入历史执行边界。重启与完整包导入后 SHALL 可重建读取能力并从新快照读取保留历史；不要求恢复旧进程的游标。超限、传输不完整、游标失效与 JSON 格式错误 SHALL 可区分，正常大历史不再因总量被误报为 `MALFORMED_RESPONSE`。

非 Desktop 调用者使用的旧读取返回可靠的 Run、SDK 消息和内容块身份时，客户端 SHALL 将其与受理输入及已验证的实时来源对应，避免普通发送结束后出现重复的一问一答。仅角色相同或文字相同不构成对应证据；原始来源缺少可靠关联时仍不得伪造身份、丢弃已输出部分或新增模型执行。Core 更新和登录原数据 SHALL 不被当成固定 Work Agent 已升级的证明；能力以实际运行 Agent 的协商结果为准。经所有者明确授权的镜像升级 SHALL 走既有受管 Apply、备份与迁移流程，保持原 Session、SDK 历史、Run 和幂等身份，升级失败遵守原恢复约束。

分页能力声明 SHALL 仅证明相应分页通道和基础范围契约可用，不得被当作所有可选实时来源字段均存在的证明。对于支持分页但缺少部分或全部来源坐标的固定 Agent，客户端 SHALL 保留分页读取，并在已有可信事件来源、工具边界和分页范围证据下对应实时输出；不得因字段缺失强制换镜像、退回整份历史轮询、提高聊天准入门槛或重新执行消息。来源坐标可用性 SHALL 按实际返回内容处理，已经提供的坐标及其冲突校验不得被忽略。

#### Scenario: 旧 Agent 和未声明新 profile 的客户端
- **WHEN** Work 仍运行旧 Agent，或旧客户端使用原接口且不声明新 profile
- **THEN** Core 保持原接口能力，Desktop 只使用已确认的当前分页能力，不支持时有明确说明，不自动换镜像、截断历史或发送新的 Run

#### Scenario: 重启与完整包往返
- **WHEN** 含长会话、图片、模型与工具历史的终态 Work 重启，或完成导出导入并由用户显式 Start
- **THEN** 新快照仍能完整读取原公开历史，原始私有内容及包格式不变，导入和只读查看不执行历史模型或工具

#### Scenario: 新 Core 连接旧固定 Agent
- **WHEN** Core 已更新，但 Work 的固定 Agent 仍只支持旧聊天和完整历史读取
- **THEN** Core 按实际协商保留原通道；Desktop 提示分页不可用，保留已知内容，不以读取或发送为由自动更换镜像或重复提交

#### Scenario: 明确升级后沿用原会话
- **WHEN** 所有者通过受管 Apply 将旧 Work 升级到支持分页历史的新 Agent
- **THEN** 原 Session、SDK 历史、Run 与幂等身份保留，新读取能力重新协商；不重新执行旧消息，也不要求新建会话或清空内容以消除重复

#### Scenario: 支持分页的旧固定 Agent 缺少来源坐标
- **WHEN** 新客户端连接仍支持分页协议但缺少可选实时来源坐标的固定 Agent
- **THEN** 保留原分页通道和原 Agent，在可信来源与已读范围能证明对应时只显示一份输出；普通发送、登录和历史读取不自动升级镜像、重建 Session 或新增模型执行

#### Scenario: 同一分页快照中的来源字段混合可用
- **WHEN** 同一快照的一部分内容块带实时来源坐标，另一部分缺少坐标
- **THEN** 分别核验显式坐标及可证明的兼容覆盖，不将整份快照一概当作有坐标或无坐标，不因字段混合忽略范围缺口、字节冲突或未覆盖正文

### Requirement: 会话管理能力和历史格式兼容

**Identifier:** CONV-SESSION-COMPAT-001

系统 SHALL 明确提供标题和删除能力确认；会话管理不可用时，客户端 SHALL 保留满足各自契约的创建、列表和读取，不虚称管理操作成功或自动更换 Agent。Work history 格式升级 SHALL 依现行受控备份、无活跃执行、验证和回滚流程进行；旧格式的静态读取和离线导入保持原格式，显式 Apply 才迁移。新格式 SHALL 防止旧 Agent 忽略删除标志或破坏标题和证据。

#### Scenario: 旧 Agent 未支持管理
- **WHEN** 当前 Work 的 Agent 未声明会话管理能力，Desktop 核对其他独立能力
- **THEN** 符合当前聊天及历史契约的创建、读取与切换仍可用，不回退旧通道，Rename、Auto name、Delete 显示不可用及原因

#### Scenario: 受控升级与导出导入
- **WHEN** 含标题、已删除会话和 Memory 证据的 Work 经升级、导出及导入后重新启动
- **THEN** 标题与删除语义、原 Session/Run 身份、提交键和 Memory 证据一致；失败时恢复原备份
