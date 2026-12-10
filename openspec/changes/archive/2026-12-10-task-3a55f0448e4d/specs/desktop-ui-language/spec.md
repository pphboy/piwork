## MODIFIED Requirements

### Requirement: Service 管理保留真实控制语义

**Identifier:** DUL-013

原型 SHALL 展示未移除 Service 列表、公开详情、Start/Stop/Restart/Retry/Remove、有限日志与端口选择；已禁用/失败/无网页服务仍可管理。Stop SHALL 明示持久禁用，Start SHALL 明示不启动 stopped Work，Restart SHALL 受 enabled 与运行状态约束，Retry 使用原定义，Remove SHALL 确认其保留共享数据且不能通过 Start 撤销。控制结果 SHALL 以原 Operation 确认；无效动作解释原因。日志 SHALL 有取得时间、截断/不可用状态和 Refresh，不绘制实时终端或 follow。定义创建/更新保持 Agent 工作流，不新增用户 Service 编辑器。

Service 详情 SHALL 展示身份、域名、公开端口、期望启用状态、观测状态、最近错误和所属 Operation；Stop 与 Remove 确认 SHALL 显示具体 Service 与影响。服务列表先名称、状态和可访问入口，再按状态给主动作，低频控制留在详情。

从 Service 工具栏打开的锚定 Pop SHALL 默认显示紧凑列表；行内「详情」是与应用选择分开的具名动作。空间足够时 SHALL 保留左侧列表，在右侧检查对应对象；宽度不足时在同一浮层内切换到详情，并可返回原列表位置。当前应用和所查对象 SHALL 有不同标记；按 Desktop 主题以紧凑行、细分隔和少量线性图标辅助识别，保留状态文字和键盘可见焦点。浮层本身保持非模态；原危险确认规则不变。

#### Scenario: 并排连续检查
- **WHEN** 用户在宽屏从列表打开 Service B 的详情，并从仍可操作的左侧列表改看 C
- **THEN** 右侧标题、属性与操作目标更新为 C，当前应用标记不随之改变，列表位置和对齐保留；可返回仅列表或关闭浮层

#### Scenario: 窄屏键盘返回与关闭
- **WHEN** 用户在窄屏以键盘打开详情，再返回列表或关闭浮层
- **THEN** 同一浮层不强挤两列、不引起整页横向滚动；返回保留列表位置并把焦点还给发起行的详情动作，关闭或 Escape 将焦点还给工具栏触发器（仍可用时）

#### Scenario: 停止后重启 Work
- **WHEN** 用户 Stop Service 后再停止并启动 Work
- **THEN** UI 仍把该 Service 表示为 Disabled，提供显式 Start Service，不暗示它会随 Work 自动恢复

#### Scenario: 运行中的非 Web Service
- **WHEN** Service 存在 TCP/UDP 端口但没有可浏览入口
- **THEN** 可查看/控制该 Service，不能仅根据端口存在展示假网页；端口选择只能针对声明的适用入口

#### Scenario: 移除服务
- **WHEN** 用户确认 Remove Service
- **THEN** 说明共享文件保留、移除不可通过 Start 撤销，接受后保留 Operation 恢复入口
