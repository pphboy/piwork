# Tasks

## 1. 共享图标状态与禁用回归

- [x] 1.1 对照 design.md 五组入口复核模板、共享渲染函数、状态来源和样式覆盖，在本变更内逐组标明已一致、需修正或保留专属语义；核对图一为禁用而非选中、图二为可用行内基准，覆盖未带图标类的等价入口。
- [x] 1.2 在共享控件层统一低强调图标的静息、悬停、按下与两种禁用反馈。补充共享控件定向测试，验证原生与 React 的透明底和边、图形弱化、按下加深、热区不缩、过渡及减少动态效果，普通文字和主按钮禁用样式不变。
- [x] 1.3 补 Files 顶栏回归：无可用 Service 时进入并刷新，专注仍不可用且无常驻框或可点击反馈，专注对话不受影响；复用或补充 recovery-workspace 的可用 Service 进入、恢复与回焦断言。

## 2. 等价入口与菜单状态

- [x] 2.1 接入外壳命令、折叠键及其余有差异的链接、工具栏和关闭键，收敛页面覆盖；通过定向外壳和 works-chrome 用例核对移入、按下、松开、切换、移回空白、行底层次、焦点与提示时序。
- [x] 2.2 依据真实菜单开合统一原生、React 与 Skill summary 触发器，清除静息常驻框。补充定向回归，对照 Works 行菜单，验证 Work 顶栏、Agent、Files、设置菜单移开仍高亮、Esc 消除并回焦；默认展开侧栏、Chat 和编辑器不套菜单底，真实切换态保留。
- [x] 2.3 按清单检查并只修正剩余差异，覆盖独立 Service 外壳、请求面板、Chat、设置、首设与窄屏入口；用相应页面定向测试检查原热区、可聚焦禁用、等待进度、操作锁及错误/危险反馈，更新清单注明修复结果、实测和仅静态核对项。

## 3. 候选集成检查

- [x] 3.1 运行 `make webui-assets`、`make check-generated-ui`、`make build-go`，核对 `internal/desktopassets/static` 源生成一致且两个宿主构建成功；相关源码变化后重新生成。
- [x] 3.2 运行 Desktop 的 typecheck、test:unit 和定向回归（`npm run test:browser -w @piwork/desktop-webui -- controls works-chrome a1-shell a1-shared-rail recovery-workspace settings`，按实际覆盖补相关文件）；核对执行、失败、跳过及导航前提，准备双宿主两图对照与菜单交互验收步骤。执行 `git diff --check` 和本变更严格校验，确保不混入无关改动。
