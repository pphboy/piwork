# Spec Delta

## MODIFIED Requirements

### Requirement: 全局账号与 Work 菜单具有显式作用域

**Identifier:** DUL-NAVSCOPE-001

托管 Desktop SHALL 在 Works 首页的全局 Desktop 菜单提供 Settings 命令。设置入口以该全局菜单命令呈现。Work 的行菜单和头部菜单仅承载该 Work 的命令。Quick setup 从缺配置入口及获准的设置或恢复流程可达。Work 请求只通过已打开 Work 的 Chat 辅助菜单进入并绑定该 Work，Service 过滤在同一检查器内显式选择。语言从全局菜单二级选择，不出现在 Work 局部菜单。

行菜单与已打开 Work 头部菜单 SHALL 以显式上下文区分，不从全局选择或草稿推测目标；两者的共有命令、名称和顺序保持一致：设置、Work 信息、导出、当前适用的停止命令、删除，危险操作分组。Start/Retry 等原快捷动作及真实状态准入继续保留。Work 菜单不直接列 Operation history、Find a previous export、Requests 或语言，不删除原操作记录、快照恢复、危险确认或业务能力：低频记录与原导出找回从 Work 信息的底部动作条直接进入所属独立上下文，当前未决反馈仍在原对象/任务区域可达。打开/返回无生命周期或 Run 副作用，权限变化或晚回调不把旧命令带到新上下文。

#### Scenario: Work 行菜单
- **WHEN** 用户在 Works 列表打开任一行菜单
- **THEN** 没有 Administration 或 Requests，命令目标绑定该行，不受上次打开Work影响

#### Scenario: 已打开 Work 的请求
- **WHEN** 用户打开有效 Work 后从其内部访问 Requests
- **THEN** 只查询该Work及显式Service过滤，返回保留会话/草稿/阅读位置，账号和行菜单不会出现同入口

#### Scenario: 管理与返回工作台
- **WHEN** 有权用户从 Works 全局菜单选择 Settings，再关闭弹窗
- **THEN** 进入原 Works 之上的设置弹窗，再恢复原列表和菜单触发器焦点。独立 CLI Desktop 不显示托管设置入口，私有接入边界照常校验

#### Scenario: 语言与菜单作用域互不替代
- **WHEN** 用户从全局账户菜单切换语言，或在 Work 列表行与已打开 Work 菜单间切换
- **THEN** Work 两处菜单保持相同共有命令且都没有语言入口，选择的语言仍应用到所有当前界面；管理/请求不被复制到错误层级
