# Spec Delta

## ADDED Requirements

### Requirement: 生产 Desktop 的居中 Dialog 采用统一紧凑外观

**Identifier:** DUL-COMPACT-DIALOG-001

托管与 CLI 共用的生产 Desktop 中，新增或调整的居中模态 Dialog SHALL 使用统一的主题框体、紧凑标题栏及正文分隔线，适用时使用共享的具名关闭控件；桌面单行标题栏以 44 CSS px 为基准，窄屏保留足够关闭热区，长标题可换行。普通表单、Alert 和危险确认共享外观，不互换交互角色。宽度及正文布局按任务决定，footer 遵守 DUL-007；Sheet、Popover、菜单、Inspector 和非模态 Export 不因此改作居中模态。未调整的旧 Dialog 不要求同步迁移。

#### Scenario: Core Settings 与 Work 读取 Alert 采用同一默认样式
- **WHEN** 合法用户在托管 Desktop 打开 Core Settings，或生产 Desktop 显示当前 Work 的读取失败 Alert
- **THEN** 两者使用相同的框体、标题栏、分隔和关闭控件样式，允许不同的内容宽度；桌面单行标题栏为 44 CSS px；360 CSS px 下关闭按钮热区至少 44×44 CSS px，长标题、可滚动正文与动作可达，不发生整页横向溢出，浅深主题和中英文都可用

#### Scenario: 样式统一不改变关闭语义
- **WHEN** 用户通过显式控件或 Escape 关闭可关闭的居中 Dialog，或当前操作有未保存编辑、危险确认或提交保护
- **THEN** 替换外观不新增绕过路径或外部指针关闭资格；允许关闭时即时回到合法触发目标且不残留遮罩，拒绝或暂缓关闭时保留原业务保护，危险动作仍需显式确认
