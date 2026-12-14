# Spec Delta

## MODIFIED Requirements

### Requirement: 调整并保存默认 Packages 顺序

**Identifier:** SUI-PKG-006

“新 Work 默认” SHALL 对已选 Packages 提供上移、下移并按 SUI-CFG-003 原地自动保存，保留用户顺序；首项不能上移、末项不能下移。新增选择追加至末尾，移除后保持其余项相对顺序。仅改变顺序 SHALL 视为 packages 字段修改，保存沿用现有局部 PATCH，不触发安装、更新、包启停或移除制品。回读、刷新和 Core 重启后 SHALL 保持已确认的保存顺序；新 Work 继承当时的默认数组，已有 Work 不变。原多选限额、可用性校验及资源冲突规则保持，不增加运行时优先级含义。

#### Scenario: 上移下移与边界
- **WHEN** 已选 Packages 为 a、b、c，安装所有者将 c 上移
- **THEN** 草稿变为 a、c、b，a 的上移和 b 的下移不可用；不改变选择成员，确认前不冒充已保存

#### Scenario: 只修改顺序并保存
- **WHEN** 安装所有者仅调整默认 Packages 顺序
- **THEN** 自动 PATCH 只包含按草稿顺序排列的 packages 字段；未编辑的 Skills、AGENTS.md 及其他配置保持；成功回读、刷新及 Core 重启后顺序一致

#### Scenario: 取消及成员变更
- **WHEN** 安装所有者在提交前放弃未发送的改动，或在草稿中新增/移除 Package
- **THEN** 放弃未发送的改动不提交，不能用取消界面操作撤销已受理写入；新增项位于末尾，移除项以外的相对顺序保持，保存失败保留草稿，未知结果先核对

#### Scenario: 新 Work 继承与已有 Work 隔离
- **WHEN** 默认 Packages 排序保存后创建新的 Work
- **THEN** 新 Work 取得当时保存的有序默认 Packages，已有 Work 保留原配置；不据此改变资源重名冲突、覆盖或其他运行时规则
