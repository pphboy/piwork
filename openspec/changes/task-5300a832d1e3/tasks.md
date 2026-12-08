# Tasks

## 1. 定位截图链路

- [x] 1.1 以隔离的生产 Desktop 浏览器夹具复现截图的 Stopped Work → Settings/AGENTS.md，记录实际出错读取、HTTP 状态/诊断、是否主动触发、通知 owner/key 与重复投影链。验收：基线可观察目标 `Could not read` 气泡并追溯其请求；未证实则记录阻塞，不用错误码兜底过滤。（DWUI-WORK-READ-ALERT-001）

## 2. 默认 Dialog 与 Core Settings

- [x] 2.1 在现有 Desktop Dialog 原语与主题样式中建立默认紧凑框体，并接入 Core Settings 外层和标题栏，清除此处已被替代的样式。验收：有真实消费者共用同一套样式；共享按钮、正文宽度、分类、延迟加载与关闭策略保持，Sheet 和既有非模态布局不受影响。（DUL-COMPACT-DIALOG-001）
- [x] 2.2 补充共享外观和 hosted Settings 定向浏览器断言：1440 CSS px 单行标头 44 px，360 CSS px 关闭热区至少 44×44 px，长标题不裁切、无横溢；覆盖浅/深和中/英文，验证 ×、Esc、合法回焦和 dirty guard 仍有效。（DUL-COMPACT-DIALOG-001）

## 3. 目标读取失败与回看

- [x] 3.1 只在 1.1 核实的读取 owner 上替换反馈投影，沿原弹层生命周期与当前 Work 更多菜单接入共享 Alert 和双语原因/恢复，技术信息取实际已知值。验收：原夹具目标失败不再生成 toast 或就地反馈；Alert 与菜单回看不触发请求，原只读核对或独立恢复动作仍可达，其他错误不变。（DWUI-WORK-READ-ALERT-001、UIL-NOTICE-001）
- [x] 3.2 用定向浏览器回归验证一次主动读取的多个重复失败只自动弹一次，含关闭后的迟到重复；后台失败、已有其他模态和切换 Work/身份/触发视图后的晚响应均不抢焦点或补弹。验证合法回焦、草稿/已有内容/提交锁保持、匹配的有效读回后撤下已恢复提示，并用不相关错误或未知写入作负例检查过滤范围。Alert 外观对照原型，在 1440/360、浅深主题及中英文检查正文、诊断和动作可达。（DWUI-WORK-READ-ALERT-001、DUL-COMPACT-DIALOG-001）

## 4. 构建与跨入口回归

- [x] 4.1 执行 Desktop 定向测试和语言/边界检查；用 `make webui-assets` 更新 `internal/desktopassets/static`，通过 `make check-generated-ui`、`make build-go`。在同版托管与 CLI 中验证资源来源与适用入口，回归原危险确认、非模态 Export 和其他通知。验收：记录宽窄对照、命令结果及未测项，`git diff --check` 和本 change 的 OpenSpec strict 校验通过。临时日志在 `dist/`，不修改 `redesign-work-settings` 的工作或归档。
