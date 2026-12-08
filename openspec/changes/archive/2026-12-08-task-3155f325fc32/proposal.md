# Proposal

## Why

生产 Desktop 已有紧凑 Dialog 默认样式，但该基线只覆盖新增或调整的窗口，旧业务窗口和浏览器原生确认仍各用一套外观。参考图中的 Agent 请求、Work 信息和操作记录承担三个不同任务；其中操作记录保留了居中弹窗外观，却实际按非模态打开，容易和阻断式确认混淆。

## What Changes

- 将已确认的旧居中模态统一到 Core Settings 外框与 Work 读取 Alert 的紧凑基线。涵盖托管／CLI 共用 Desktop 的输入、确认和辅助窗口，以及托管 Core Settings 子窗与 Quick Setup 的测试、离开窗；首次配置本身不换容器。共享标题、分隔、适用的关闭控件及底部动作；不统一所有宽度，不新增关闭资格或开关动画。
- Agent 请求仍为贴右检查器，保留 ≥900 CSS px 非模态、窄屏模态；Work 信息仍为锚定 Popover。Work 操作记录及从当前任务进入的同一列表采用右侧非模态检查器，与原 Operation 详情一致，不增加全局历史。其余相关浮层只共享适用视觉；不更换菜单、Tooltip、纯属性选择、非模态 Export 或 Package Detail 的既有容器和交互规则。
- 把 Core 设置的模型启用、停用、删除，以及 Quick Setup 放弃未保存草稿以改选已有模型的原生浏览器确认，换为具名的应用内模态确认。取消不写入或丢草稿，确认只处理打开时的合法原目标；不改变写锁、未知结果核对或服务器准入。
- 不调整权限、业务流程、Core/API 或依赖。旧 Console、未挂载的旧 Files 实现、浏览器离页提醒、系统文件选择器及独立 Service 窗口不纳入。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：紧凑居中 Dialog 基线覆盖生产旧入口，不改变各角色的行为。
- `desktop-webui`：约定参考图中检查器与 Work 信息的具体角色；Work 操作记录采用右侧非模态呈现。
- `serve-ui-configuration`：模型启停与删除由应用内确认后按原规则执行。
- `web-onboarding`：Quick Setup 放弃草稿改选已有模型使用应用内确认，保留原草稿与安全清理边界。

## Impact

修改 `apps/desktop-webui` 的生产浮层、主题、双语资源与浏览器测试；复用现有原生 Dialog 和 Radix Stop，按生成链同步 `internal/desktopassets/static`。托管和 CLI 交付同套 Desktop 资源，CLI 不增加托管设置入口。无需协议、存储、镜像或部署配置变更。
