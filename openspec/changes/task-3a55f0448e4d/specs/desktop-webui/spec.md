## MODIFIED Requirements

### Requirement: Service 管理与数据上下文清楚分离

**Identifier:** DWUI-005

Desktop SHALL 实现 DUL-004、006、013：Service 列表/详情包含禁用、失败、非 Web 服务，提供公开域名/端口、Start/Stop/Restart/Retry/Remove 和有界日志刷新，访问行为遵循 `browser-service-access`。Stop 是持久禁用，Start 不启动停止的 Work，Remove 保留共享文件且无法以 Start 撤销。日志 SHALL 显示取得时间、截断及不可用原因，不伪装实时终端。无效动作说明原因，控制完成以原 Operation 为准。

所选 Service SHALL 只提供明确的身份上下文，不自动读取或上传页面 DOM、输入、截图和内存。用户请求分析时 SHALL 通过 Agent 的实际文件/API 能力取得数据，并要求回答说明来源；无来源时说明不可访问，不声称浏览器已同步数据。现有 Service 创建/定义更新仍由 Agent 工作流完成。

Pi 开发且实现交互契约的 Service SHALL 可以主动记录页面路径和业务动作，并向 Agent 提交显式请求；这些事实由 Service 的事件/API 提供，不是 Desktop 对任意网页的监听。Service 详情和 Work 请求检查面板 SHALL 能查询该 Service 的处理记录、事件来源和证据；仅有普通事件不启动自动 Run。未接入契约的外部 Service SHALL 只显示平台已经确认的状态、日志、可访问性以及 Agent 实际读取到的外部信息，不声称掌握其内部用户操作。

打开 Service 详情 SHALL 先呈现该对象已知身份、状态和按真实准入可用的控制，日志作为独立内容加载。日志慢响应或失败 SHALL 仅影响日志区域，提供日志重试及取得时间；不得阻止进入详情或把合法控制一并隐藏。旧 Service/身份的日志晚结果不能覆盖当前对象。对同一检查对象，日志从等待到成功或失败不使浮层的位置、宽度或高度跳动；刷新期间及刷新失败时保留该对象最后确认的快照及取得时间，失败不冒充新的确认。

Starting、Failed、Disabled 和无 Web 入口 SHALL 分别说明真实原因；仅已确认未启用才使用 Disabled 解释。用户 Start/Restart/Retry Service 后 SHALL 保留原 Service 上下文和原 Operation 入口，结果确认后可返回该 Service，并在真实浏览器入口可用时提供 Open Service。详情/处理记录关闭使用 Close，真正取消请求仍使用 Cancel request，不混淆关闭观察与业务取消。

Service 选择器 SHALL 将应用切换和原管理能力纳入同一锚定 Pop，使用确认的名称、observed、enabled、声明 Web 端口及明确管理目标；单端口轻显示，多端口选择归对应详情，非 Web/Removed 对象不伪造应用入口。管理一个 Service 不自动切换当前应用，控制及日志绑定该确切对象。返回、布局和只读刷新保持当前 Service/端口与 Chat，晚准备结果不覆盖新选择。不可用服务仅选择并解释原因，不自动 Start。Service 工具栏保留原图标职责，外部打开只有一个入口，更多菜单不重复打开独立窗口、管理总列表或全 Work 请求；访问链接、详情中的可复制身份和原独立外壳兼容能力保持。

只读打开详情、检查另一 Service、返回、关闭和刷新日志 SHALL 保持原 Work、应用/端口、Session、草稿及阅读位置。在应用仍合法可用时，这些操作不使背景闪白、不添加整页遮罩、不卸载或重新导航现有应用 iframe。显式应用选择、真实准入变化和应用自身导航仍遵循原规则。

#### Scenario: 非 Web 和禁用 Service
- **WHEN** 服务没有可用 Web 端口或被禁用
- **THEN** 仍可查看详情/日志和有效控制动作，不能因为不可预览就隐藏服务

#### Scenario: 移除后文件仍保留
- **WHEN** 用户确认 Remove Service 并观察到成功
- **THEN** 服务消失但共享 workspace 不被 UI 描述为已删除，恢复定义仍需 Agent 操作

#### Scenario: 请求分析 Service 数据
- **WHEN** 用户操作应用后在聊天中请求分析
- **THEN** 明确传递 Service 身份而非页面内容，实际读取文件/API 后说明来源，数据不可达时不编造结果

#### Scenario: 两类 Service 的观测边界
- **WHEN** 同一 Work 包含接入契约的应用和未接入的外部 Service
- **THEN** 前者可显示其提供的页面路径、业务事件与请求回执，后者仅显示已经取得的外部信息，界面不自动采集两者 DOM 或输入内容

#### Scenario: 日志失败仍可管理服务
- **WHEN** 用户打开 Service 详情，日志 GET 挂起或返回 503
- **THEN** 身份与状态立即可读，符合当前准入的控制可用，日志区域有等待/错误及重试；日志重试仅读取日志

#### Scenario: 日志状态变化不挤动详情
- **WHEN** 慢日志加载完成，或刷新已确认的日志快照时返回错误
- **THEN** 浮层不因日志变化而跳动，等待、错误和恢复动作仅在日志区，刷新失败保留旧快照及取得时间，重试成功后才更新取得时间

#### Scenario: 切换服务后旧日志返回
- **WHEN** Service A 日志未返回时用户查看 B
- **THEN** B 的身份、控制和日志不被 A 的晚结果覆盖，旧结果不弹回 A

#### Scenario: 只读检查不打断当前应用与对话
- **WHEN** 用户在已打开的 Service A 上查看 B、刷新 B 的日志、返回列表并关闭
- **THEN** A 的原 iframe 及文档保持、背景不闪白或整页遮罩，原 Work、应用/端口、Session、草稿和阅读位置保持，未提交 Service 控制

#### Scenario: 服务开始运行后可继续使用
- **WHEN** Service 控制达到确认结果且入口可用
- **THEN** 当前详情保留对应对象并提供访问入口；Starting/Failed 无额外错误字段时仍不误称 Disabled

#### Scenario: 关闭请求详情不取消执行
- **WHEN** 用户在活跃 Pi request 详情点击 Close
- **THEN** 只关闭详情，未发送取消请求；只有明确 Cancel request 才改变原请求

#### Scenario: 紧凑选择器保留真实状态与端口
- **WHEN** 多个Service具有长名称、不同状态或多个声明端口，用户快速切换及用键盘关闭选择器
- **THEN** 名称/状态/端口与选中项对齐可读，焦点回触发器，只打开当前合法目标；无自动Start、未声明端口或Chat切换

#### Scenario: 在同一个选择 Pop 管理另一服务
- **WHEN** 当前显示 Service A，用户在选择 Pop 管理 Service B 并读取日志或确认停止
- **THEN** 控制和日志只绑定 B，不因全局选中项误作用于 A；原 A 应用和用户 Chat 保留，关闭观察不取消已经接受的控制
