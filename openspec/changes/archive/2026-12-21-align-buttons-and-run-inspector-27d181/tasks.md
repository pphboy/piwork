# Tasks

## 1. 共享按钮与页面落点（DUL-PRIMITIVES-001/002/003）

- [x] 1.1 核对实际共享控件、原生模板、React、链接和局部样式覆盖。在本变更记录两图对应动作的图形、反馈底、热区、默认色及必要例外基线，用最终计算样式和实际边缘命中验证，不拿最小复现代替页面测量。
- [x] 1.2 在共享令牌和控件角色分离 16px 图形、32px 反馈底与原有热区，收敛文字和图文按钮同组对齐、角色色及交互状态。补共享控件回归，验证普通、主次、低强调、危险、真实选中、禁用、等待、键盘焦点、约 120ms 缓出和减少动态效果，确认无位移、无假选中。
- [x] 1.3 修正 Works 工具栏、行内动作（含打开链接和快捷替代动作）及菜单的图标档位、对齐与局部覆盖。以 `controls`、`works` 定向浏览器用例核对相邻热区横扫、按住松开、行底对比、500ms 提示、Tab、菜单展开与 Esc 回焦、真实链接与目标；刷新、复制覆盖等待及成功/失败，不误报、不重复写入。
- [x] 1.4 收敛 Work 栏、Chat、Files、Service 及独立外壳、设置、首设和弹层同类按钮残留覆盖；补跨作用域对照回归，核对延迟样式加载、窄屏专用热区、角标及禁用和进度语义，逐项说明保留差异。重建并核对该组嵌入资源。

## 2. Run 详情与唯一检查位置（DWUI-RUN-INSPECTOR-001）

- [x] 2.1 将本轮入口改为共享 ⓘ 和中英文名称与提示，用已有检查器框体承接状态、模型、Thinking、来源、时间、技术详情、历史、清理及错误恢复。更新展示和入口测试，核对直接进入对应轮次，更多菜单仍按原作用域工作。
- [x] 2.2 接入 Chat 相关详情、活动执行、历史和反馈路径，替换原 drawer 分支和专属判断。按身份、Work、来源及目标隔离读取结果并保持取消边界。更新角色测试、`browser`、`recovery-*` 和真实 Core 相关断言，验证迟到成功/失败、关闭换对象、不确定和跨 Session 活动对象、显式匹配取消及防重复，不因改容器削弱业务断言。
- [x] 2.3 处理与 Work 信息、Agent 请求互斥及合法返回。扩展 `a1-shared-rail`、Chat 和相邻布局回归，验证 Service 同一 iframe 文档、Files 路径选择、草稿和选区、阅读位置、宽度与焦点恢复，主 Chat、专注和窄屏分层 Esc 及无横向溢出。重建并核对该组嵌入资源。

## 3. 候选集成检查

- [x] 3.1 核对涉及入口和导航前置登记，执行适用类型、双语、UI 规则、`npm run test:unit -w @piwork/desktop-webui` 及稳定候选 `npm run test:browser -w @piwork/desktop-webui`，检查失败、受阻和跳过项，按相同条件复用有效通过记录。
- [x] 3.2 执行 `make webui-assets`、`node scripts/check-generated.mjs ui`、`make build-go`、`git diff --check` 及本变更严格校验；核对 Core/CLI 使用同版资源、无无关生成漂移。准备以两图与 A 为对照的双宿主验证步骤，记录候选结果及已知限制于本变更。

## 来源验证及边界

- 当前工作区：Desktop 类型、双语 UI 规则、WebUI 依赖、源格式、`git diff --check`、OpenSpec 严格校验、共享 UI contract 通过。先构建 `@piwork/contracts`，随后 Desktop 单元 949/949；完整浏览器 792 通过、1 跳过、0 失败，另 6 条导航前置通过。跳过项为依赖隔离 X11 与文件管理器的系统拖放，普通浏览器文件路径已覆盖。
- Desktop 资源生成与字节一致性通过，采用 Go 1.25.5 从同版嵌入输入构建 Core/CLI。实际两宿主交互使用合成 Work/Service/Run 测试数据；按钮基线见 [测量记录](button-measurements.md)，实编预检与交付命令见 [双宿主验证](native-host-verification.md)。候选与合入后按同一复验步骤分别执行，不把此处来源结果当作候选或正式版本证据。
- 真实 Engine 的 `PIWORK_TEST_CHAT_RECOVERY=only` 和 `PIWORK_TEST_CHAT_CONTROLS=only` 均在 Core 就绪前停止，未运行到浏览器。使用同一新版合成模型 Agent 镜像，未改动的 `2ea02f0` 基线也复现 `startup-default-context: IMAGE_INCOMPATIBLE`；独立的 Docker bridge 探针返回默认地址池已分配完毕。Core 日志没有暴露底层详细错误，此处不把探针当成该次请求的直接追踪。未改动共享 Docker 配置；真实 Engine 场景须在有可用 bridge 子网的隔离环境重试。
