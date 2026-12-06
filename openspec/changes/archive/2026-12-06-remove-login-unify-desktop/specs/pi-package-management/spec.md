# Spec Delta

## MODIFIED Requirements

### Requirement: Validate and scope package input transfers

**Identifier:** PKG-003

本地目录与 ZIP 上传 SHALL 先鉴权、后流式读取，绑定 actor 和 Core/Work scope，并验证声明长度和 SHA-256。完成上传 SHALL 返回 uploadId/expiresAt，保留 24 小时；accepted Operation 的有效引用 SHALL 阻止过期回收。上传 SHALL 限制 60 秒无进展、30 分钟总时限；中断或不完整内容不得用于安装。

输入 SHALL 限制压缩体 256 MiB、展开制品 1 GiB、单文件 64 MiB、100,000 条目、64 层、路径 4096 UTF-8 字节、manifest 1 MiB。系统 SHALL 拒绝加密 ZIP、重复/绝对/越界路径、反斜线、特殊设备和循环/越界链接；只允许制品内部相对符号链接并保留执行位，不保留 setuid/setgid。超限 SHALL 返回 `PI_PACKAGE_LIMIT_EXCEEDED`，不安全结构 SHALL 返回 `PI_PACKAGE_UNSAFE_ARCHIVE`。同一限制 SHALL 适用于 npm/Git/local/ZIP 来源解包及准备结果；远端来源在依赖安装前 SHALL 检查已落盘的来源树，不能只在最终制品捕获时检查。

准备 helper 的临时工作卷 SHALL 监测总用量，并以每个 helper 4 GiB 为终止阈值，计入下载缓存、Git checkout、依赖安装及 staging 副本；检测到超限 SHALL 终止准备，以 `PI_PACKAGE_LIMIT_EXCEEDED` 使 Operation 失败并清理临时资源，不发布制品或改变原 catalog/desired/active。该运行期监测不宣称为 Docker volume 的硬磁盘配额；来源树和最终制品的上述静态限额仍须独立验证。

Core scope 的 actor SHALL 为 operator 或已获准的安装所有者。Work scope 沿用 Work 所有权。上传受理和引用同时校验准入、actor 与 scope。失效时拒绝发布或重新授权消费，合法同 actor 的未过期已完成上传沿用既有恢复。

#### Scenario: Use another scope's upload
- **WHEN** 调用者将另一 actor 或另一 Work 的 uploadId 用于安装
- **THEN** Core 拒绝访问且不泄露上传名称、内容或所属人

#### Scenario: Preserve a valid dependency link
- **WHEN** 包含 node_modules/.bin 的相对链接且完整链始终位于包根内
- **THEN** 安装保留该链接及执行位，后续 SDK 和依赖可读取对应文件

#### Scenario: Reject a ZIP bomb or escaping link
- **WHEN** ZIP 展开超限、条目重复、包含 ../ 越界或链接最终指向包根外
- **THEN** 输入整体失败，既有包及宿主文件不变，不出现可用于 install 的完成上传

#### Scenario: Retain a leased upload
- **WHEN** 上传达到 24 小时但已接受任务仍持有有效引用
- **THEN** 系统保留任务需要的内容，任务结束解除引用后才允许过期回收

#### Scenario: A remote source or install script exceeds preparation space
- **WHEN** npm/Git 来源树、依赖缓存或 lifecycle script 持续写入，使来源树超过 1 GiB 或临时工作卷的监测用量超过 4 GiB
- **THEN** 准备阶段以 `PI_PACKAGE_LIMIT_EXCEEDED` 失败并停止 helper，原 catalog/desired/active 不变，临时 volume 与来源引用在确认 helper 退出后清理

#### Scenario: Core 上传隔离管理员
- **WHEN** 管理员尝试安装由其他管理员、operator 或 Work scope 上传的内容
- **THEN** 返回统一不可用错误，不泄露上传内容或所有者，也不产生 Operation
