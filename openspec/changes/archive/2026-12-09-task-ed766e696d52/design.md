## Context

采用会话原型「Piwork 顶栏与 Core 连接 · A 锚定浮层」（`msg-ab2efabc2368` 第 4 版；随任务附带）。样例 Work、状态和命令不作为生产数据或准入依据。现行 `apps/desktop-webui/src/app.ts` 已由 `topbar(true)` 渲染 Works 顶栏，`connection` 已被归类为锚定 Popover，账号菜单已通过共享组件挂载。

## Goals / Non-Goals

以原有状态、命令及浮层所有者交付 A，样式和菜单变体以实际 Works 顶栏为界。无需新增 overlay 框架、连接状态缓存、检查循环、依赖或迁移。登录、启动恢复、Work 页面及列表内容维持原行为；不实现 B 或把原型配色升级为产品主题。

## Decisions

1. **用 Works 呈现变体，不全局替换品牌。** `app.ts` 中的品牌与顶栏、`public/workspace-directory.css` 中的顶栏样式承接布局和密度，复用正式 PNG、主题令牌、共享图标和控件。沿用 `i18n/app.js` 语种体系及当前提示模式，为状态与检查按钮提供中英文名称和键盘可见提示，无须可见常驻文案。保持图标槽尺寸，状态不只靠颜色。
2. **复用现有连接浮层及只读动作。** `app.ts` 的 `connection` 入口、诊断分支与 `overlay-role.ts` 的角色、位置与焦点相关逻辑继续生效。按实际 Works 触发器锚定，采用 A 的紧凑属性区、状态行和检查区；其他恢复入口保留原呈现。沿用 `adapter.ts` 的 `connectionCheck`、分项 `status` 与检查时间以及 `check-connection` 调度和锁；不叠写第二份状态。区分未确认的读取失败与新读到的不可达或未就绪结果。保留已有切换 Core 入口及准入，不将命令移除视为视觉精简。
3. **沿用共享 Dropdown 与权限逻辑。** `app.ts` 的 `syncAccountCommandMenu()` 和 `ui/account-menu.tsx` 使用 Works 变体呈现「更多」，该菜单上下文不重复 Core 地址；有账号身份时仍可辨认，不强制将私人模式和账号模式变成相同语义。非 Works/恢复入口保留原上下文；菜单项、二级语言选择、权限和回焦走原组件。
4. **现有构建链交付。** `make webui-assets` 生成、同步 Desktop 资源，`make check-generated-ui` 核对无漂移，`make build-go` 重建两个宿主程序。验收使用实际构建页面与隔离入口；不需要 Docker 生命周期或真实模型环境。

## Risks / Trade-offs

- 浮层可能覆盖部分 Work 控件，这是选 A 的取舍；验证外侧目标一次点击即生效、拖选不误关、窄屏可重排并滚动，且关闭后列表位置不变。
- 顶栏、诊断和菜单与其他路由共用模板；呈现范围绑定实际触发场景，回归启动恢复及非 Works 菜单，避免误去掉地址或改变原有动作。
- 并行 Work List 菜单任务负责列表/行菜单。即便触及同一 CSS、测试和生成资源，也按顶栏选择器分工，整合时按最终源码重新生成并验证，不覆盖其布局改动。
