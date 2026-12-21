# 图标按钮状态核对

基线 `4add367`。附件一的 Files「专注」是 `disabled`、`aria-pressed="false"`，灰底来自通用禁用规则，不是选中。附件二的 Works「复制完整 Work ID」及 Works 行更多分别为普通按钮和菜单基准。共用样式不改变动作、布局或后端状态；下表的条目定位模板与渲染函数，不以标记数作为通过阈值。

| 组 | 静态核对：修正、已一致或保留专属语义 | 代表性 Chromium 实测 |
| --- | --- | --- |
| 外壳 / Works | `app-shell.ts` 的无图标类命令、开合键接入共享反馈。`app.ts` 的目录清空、刷新、导入、连接/检查/关闭、复制 ID、`workOpenLink` 纯图标链接、`quickAction` 启动/重试/检查保留实际角色和尺寸；行/账号更多按实际菜单语义，行菜单底不再单独定义。连接状态与锁、导航选中、品牌文字链接不改。 | `a1-shell`、`works-chrome`：行层次、切换、按下/移出、双语名称、键盘回焦与提示时序、触屏触发。在真实 Core/CLI 检查复制和行菜单。 |
| Work / Service | `app.ts` 的顶栏返回、更多、Chat 显隐和 `serviceToolbar`/`layoutButton` 生成的专注、恢复、退出、全屏、外开、复制链接，沿用原角色；普通不可用状态和图标菜单复用共享规则。窄屏选择及详情返回/域名复制、`work-inspector.ts` 的关闭和 ID/网络复制按原用途；`aria-expanded` 面板不冒充菜单。独立外壳不接入 Chat。 | `recovery-workspace` 含可用 Service 在原工作区布局往返与回焦，`a1-shared-rail` 验证 Work 检查器；真实 Core/CLI 顶栏更多及 `#/app/work-1/service-a/80` 独立外壳、专注与回焦。 |
| Files | 刷新/读失败重试、行更多、更多/上传、批量复制/移动/清除、窄屏返回文件列表依原角色；危险删除、上传进度和读写锁保留。禁用的 Service 专注在顶栏原位，Chat 专注独立。 | `recovery-workspace` 验证无 Service 进入/刷新、无鼠标反馈、Files 更多；`feedback-files` 验证危险角色、上传进度、失败与锁；真实两宿主验证 Files 行菜单和禁用按钮几何、底和边。 |
| Chat / Session / Agent | `app.ts` 与 `request-inspector.ts` 的 Sessions、行菜单、对话专注/恢复、Agent 更多、读失败重试、运行详情、提交异常、历史状态、编辑器、附件、输入选项、独立停止、请求返回/关闭/刷新按实际角色。错误/未知保留 danger/warning；ARIA 禁用的局部消息图标不再获得鼠标反馈。发送/停止并发送不套普通图标规则。 | `recovery-workspace` 验证 Agent 更多移开仍亮且 Esc 回焦，侧栏/Chat/编辑器展开不冒充菜单，真实 Files 导航保持选中；`feedback-chat` / `feedback-controls` 验证发送和停止的等待与防重复、未知锁及消息失败；`recovery-requests` 验证请求面板代表行为。 |
| 设置 / 弹窗 | 配置刷新、Skill `details[open]`、Core 设置账号/状态与库刷新、复制、库条目更多、默认 Skill/Package 排序和移除沿用原角色。Skill summary 移除静息框；关闭键的颜色状态走共享规则，原生与 React、首设测试窗的几何和焦点仍由对话框定义。 | `feedback-settings` 验证 Skill 实际开合及回焦；`v6-controls` 验证 React/原生、两种禁用、焦点、热区、按下、减少动态效果与文字按钮。真实托管 Core 的首设测试窗关闭和 Core Library 更多在两尺寸、两主题实测。 |

## 计算样式与几何对照

使用本地 Chromium 和隔离的 Core/CLI；生产文档、CSS、JS、About 构建标识来自实际二进制。Work、文件、Service API／iframe 和设置样本按用例合成；不访问真实模型、不操作用户安装或验证真实容器业务。候选矩阵为 1440/360 px、浅深色、两宿主，共 8 个视图；独立外壳为每宿主 1440 浅色与 360 深色；托管设置和首设为 1440/390 × 浅深色。

| Core 浅色 1440 px（CSS px） | 基线 | 修复版 |
| --- | --- | --- |
| Files Service 专注静息底 / 边 | `rgb(237, 237, 238)` / `rgb(220, 225, 222)` | 透明 / 透明；悬停和按下同样透明 |
| 按钮位置与热区 | `(1340, 1.5)`，`40 × 40`，1px 边框占位 | 相同 |
| Works 复制：静息 → 悬停 → 按下 | 透明 → `rgb(242, 244, 243)` → `rgb(233, 236, 234)` | 相同，`40 × 40` 无位移 |
| Works 行更多展开 | `rgb(227, 240, 234)` | 相同；Work 顶栏与 Files 行更多复用此展开底，Esc 回焦 |

## 复验入口与边界

- `npm run typecheck -w @piwork/desktop-webui`、`npm run test:unit -w @piwork/desktop-webui`；浏览器定向：`npm run test:browser -w @piwork/desktop-webui -- controls works-chrome a1-shell a1-shared-rail recovery-workspace settings feedback-chat feedback-files recovery-requests`。合成 API 覆盖页面逻辑，不能代替下面的宿主验证。首轮有 1 个 Add Model 键盘用例未关窗，单跑通过；测试改为等待合成结果呈现再执行 Esc。工作区复跑定向组 239 通过、另 6 个导航前置通过，0 失败、0 跳过；单元 948 通过。候选与整合后的正式复验另计。
- 用 Go 1.25.5 执行 `make webui-assets`、`make check-generated-ui`、`make build-go`。以 `unshare -Urnm bash -ec 'mount -t tmpfs -o mode=1777,size=256m tmpfs /tmp; ip link set lo up; ...'` 隔离 7172 与临时配置，分别运行 `node apps/desktop-webui/test/work-chrome-hosts.mjs --icon-acceptance`、相同命令加 `--standalone-service-only`，以及 `node openspec/changes/unify-desktop-icon-button-states-45cce3/host-acceptance/settings.mjs`。`PIDONE_DELIVERY_OUTPUT_DIR` 指向独立输出目录，保存计算值与截图。
- 只读试用：以 `PORT`/`HOST` 运行 `host-acceptance/preview.sh`，打开 Works，选择 Acceptance A，点侧栏 Files。选择合成条目进入而不创建 Work；预览入口不提供真实容器操作。
- 测试是代表性覆盖，不是 47+5 处运行时逐一遍历。未做真实 Service 容器、模型请求、所有主题/视口的全组合、全站/全浏览器、实体触屏和读屏矩阵；危险删除至少验证语义角色与命令保护，未逐态校色。正式候选和整合版本的独立证据以 Task 验收记录为准。
