# Spec Delta

## MODIFIED Requirements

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
