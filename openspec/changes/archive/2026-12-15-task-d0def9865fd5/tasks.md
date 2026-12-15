# Tasks

各组沿用 `apps/desktop-webui/` 和共享 UI 资源，随界面更新中英文、对应测试与生成资源。浏览器用例前运行 `make webui-assets`，用 `npm run test:browser -w @piwork/desktop-webui -- <组或文件基名>` 定向验证。若新增浏览器文件，按实际导航前提登记 `scripts/run-tests.mjs`。使用隔离数据，临时截图与日志放 `dist/`。

## 1. 顶部标签与编辑状态（DUL-CONSISTENCY-004、DWUI-INLINE-SAVE-001）

- [x] 1.1 按 A 更新设置页头、返回、刷新和三个顶部标签，移除分类侧列与整体居中；补浏览器断言宽窄屏从 Work 进入和返回、切换 Pi Packages 详情与 AGENTS.md 编辑时无旧列占位、原入口仍可达。
- [x] 1.2 实现 Skills 搜索、对象与文件选择、右侧编辑及单一空态，覆盖桌面与窄屏；在设置测试区分未读、读错、空集合和无匹配，验证从 Core 或本机目录添加、切换文件和保留未提交内容。
- [x] 1.3 调整普通保存及待应用反馈，按原草稿条件显示必要操作；更新并运行 `a1-work-autosave feedback-settings recovery-settings`，核对未展示字段、跨分类编辑、保存失败和未知结果、刷新/离开保护，确认写入不自动 Apply，只有确认待应用才有入口，显式提交不误报已加载。

## 2. Agent 请求与共享右栏（DUL-002、DWUI-REQUEST-WORKINFO-OVERLAY-001、DWUI-FEEDBACK-001）

- [x] 2.1 从唯一 Chat 更多入口将请求列表和详情接入原右栏，替换旧请求抽屉；更新 `a1-shared-rail`，检查 Service、Files、窄屏和专注下只有一栏、不遮工作栏、可退出，Work 信息及目录行原操作完整。
- [x] 2.2 实现紧凑来源筛选、刷新、状态列表、结果优先的详情及执行和证据展开；更新 `recovery-requests` 等旧模态定位，验证分页、空/错、历史只读、取消竞争、核对、重试与切换 Work/过滤后的迟到结果，不误将 Run 成功当请求完成。
- [x] 2.3 接通证据文件往返、详情回列表和列表回 Chat，处理 Esc 顺序与观察终止。运行 `a1-shared-rail recovery-requests recovery-chat recovery-workspace` 及受影响的文件用例，核对筛选、分页、滚动、焦点、草稿与选区恢复，同一 Service 文档不重载、无新 Session、关闭不发取消或重试。

## 3. 单行 Work 栏（DUL-002、DWUI-005、DWUI-FOCUS-001）

- [x] 3.1 在选择、显隐和专注后并排显示斜箭头与链环，去除多余 Service 菜单及旧绑定；更新 `work-chrome.test.ts` 与浏览器断言，确认仅最右 Work 更多、无夹带请求入口，Files/Settings 无链接按钮，窄屏长名称不挤掉操作。
- [x] 3.2 保持原链接目标解析、可用性和反馈，运行 `feedback-services recovery-services feedback-controls a1-work-canvas` 及关联断言；验证托管/CLI 切换 Service 和端口、管理非当前服务、不可用与剪贴板失败，比较实际复制值及新标签打开目标，验证专注全屏和退出。

## 4. 全局命令搜索（DWUI-COMMAND-001）

- [x] 4.1 更新原命令面板外观、放大镜、焦点线、Esc、图标和 Work/全局分组；补过滤及浏览器用例，确认分组标题不可选、选中项可见、空组不占位、无匹配不执行，未改变可搜索命令集合。
- [x] 4.2 统一过滤后的选择与键盘操作，更新并运行 `a1-command-integration a1-core-authority`；验证放大镜及 Ctrl/⌘K、方向键、Enter 单次执行、输入法保护、Esc 回焦与草稿，确认命令不越权、不绕过忙碌/离开保护，不接管 Service 与聊天斜杠命令。

## 5. 整合与交付验证

- [x] 5.1 运行 Desktop 的 `npm run typecheck -w @piwork/desktop-webui`、`npm run test:unit -w @piwork/desktop-webui`，在稳定候选运行共享导航、设置、服务和受影响的跨模块浏览器回归（含 `browser final-acceptance feedback-export`）；核对未通过、受阻和跳过项，修复本次回归并复验。
- [x] 5.2 执行 `make webui-assets`、`make check-generated-ui`、`make build-go`，核对两端提供同一生产资源；对照 A 的设置、空态、Service、请求、信息与搜索检查桌面和约 390px 窄屏、浅深主题及中英文，记录代表性截图及交互结果。确认无演示工具条、样例数据、模拟反馈和非本次改动。
- [x] 5.3 对最终差异执行 `git diff --check` 和 `openspec validate task-d0def9865fd5 --type change --strict --no-interactive`，核对本次范围与验证证据、真实宿主与夹具边界，说明未测项，不动旧 `redesign-work-settings`。
