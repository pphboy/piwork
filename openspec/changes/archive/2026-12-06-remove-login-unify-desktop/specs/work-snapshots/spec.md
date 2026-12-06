# Spec Delta

## MODIFIED Requirements

### Requirement: Scope transfer lifetime and errors explicitly

**Identifier:** WSNAP-005

接口 SHALL 提供导出接受、快照安全详情、快照二进制下载、二进制上传和导入接受入口；新内容接口使用 application/vnd.piwork.work-package，上传必须提供 Content-Length 与 X-Piwork-SHA256，下载返回同名校验字段及 Cache-Control:no-store。非适用 Content-Type 返回415，缺失或错误 header 返回400；不支持 Range，显式 Range 返回416。JSON 元数据请求仍受1MiB上限约束，具体路径/DTO遵循本变更设计的接口表。

上传 SHALL 先认证，再流式落入 owner-only 暂存；完整验证后返回 packageId、digest、size、expiresAt、bindingRequirements；末字段为 V1/V2 共用的只读平台依赖摘要，不得要求客户端据此填写 bindings。已完成 upload 和 export 包 SHALL 从就绪起保留 24 小时；任务或下载持有有效引用时不可回收，其后新请求返回 410 PACKAGE_EXPIRED，不影响已导入 Work 或 Operation 历史。新 transfer SHALL 限定 60 秒无进展超时及 30 分钟总时限；中断上传删除未完成暂存，下载可以从头重试，不承诺 range/resume。上传同 owner/digest 复用现存完整内容，不能允许另一用户仅凭 digest 获得字节。

接口 SHALL 使用 400 表示包/请求不合法或 TARGET_MODEL_UNAVAILABLE/EXTERNAL_MCP_SECRET_UNAVAILABLE，401 表示无准入，403 表示有独立身份但无内容权限，404 表示普通跨所有者或未知资源，409 表示状态/名称/幂等/配额冲突，410 表示本人的已过期包，413 表示限额，503 表示运行依赖或暂存不可用。错误体只包含安全 code/message/field；导入前置条件错误 SHALL 给出具体 code 与可执行处理方向，不得统一映射为 `Work snapshot request cannot be accepted`。接受后的失败通过 Operation 报告，不能在流已开始后插入 JSON。包字节是完整内容通道，不经过普通日志/JSON 脱敏器；控制响应和日志仍禁止输出用户内容和凭证。

V1/V2 上传/下载的 Content-Length、X-Piwork-SHA256、package size/digest、snapshot 回执和下载校验 SHALL 均描述实际存储的完整包字节。系统 SHALL 不在传输或下载重试中转码；已有 V1 包及回执保持原身份，新的 V2 包按自身物理摘要使用现有所属用户去重和幂等规则。

完整 `.work` 传输对象 SHALL 与独立 Pi package upload 分属不同接口/作用域，ID 不得互换。导入后 `.work` 或其 upload 过期 SHALL 不影响 Work 自有 package bytes；export/import 控制诊断不得输出包脚本日志或来源 credential。

#### Scenario: Retry a download
- **WHEN** export 成功后的下载断开，用户在保留期内重新下载
- **THEN** 下载相同包/hash，不再锁定或重新读取源 Work

#### Scenario: Expired content
- **WHEN** 本人请求一个没有活动引用且已超过保留期的包
- **THEN** 返回 PACKAGE_EXPIRED，原 Operation 仍可查询，不重新导出

#### Scenario: Disabled user during observation
- **WHEN** 任务已接受后调用者凭证失效
- **THEN** 后续读取重新鉴权，任务不因观察失败而重提；经同一私有入口恢复后仍按安装所有者访问原结果

#### Scenario: Expire the original Work upload
- **WHEN** 完整 import 成功后原 .work upload 过期
- **THEN** 导入 Work 的 package 仍可 start/apply/export，不从过期上传重新取数据

#### Scenario: V2 传输使用物理大小与摘要
- **WHEN** 一个 800 MiB 原始内容被编码为较小 V2 包并通过上传、下载或重试传输
- **THEN** 所有传输声明与实际物理包字节匹配，恢复量另行按原始 size 计算，不用原始大小冒充 Content-Length

#### Scenario: 压缩器更新不改写就绪快照
- **WHEN** Core 更新后，用户重试下载已就绪快照或重放同一个 export 幂等键
- **THEN** 返回已有包与原摘要，不重新压缩或建立不同身份的同名成功回执
