# 生产 Desktop 共享组件核验

基线：`4fe693d4985b979c8429e77ad41e062732ef5cc2`。下表把产品入口与直接消费者对应到实现决定及测试；「已合规」指保留已有角色和接线，不等于该入口的所有状态都做了真实模型或 Docker 验证。测试使用合成数据。生产资产 + 合成 HTTP 响应、Go 嵌入入口、真实 Core/CLI/Agent/Docker 为不同证据。键盘、可访问名称与 `role=status` 不等于读屏验证。

## 入口与采用边界

| 入口（触发 → 适用状态） | 决定与直接消费者 | 验证接点 |
|---|---|---|
| 初次进入 → 静态启动、登录/连接、Cookie 读回、准入、失败和重试；CLI 偏好 → 默认 Core 读取/未确认写 | **已合规**：`public/index.html`、`entry.ts` 与 `app.ts` 的启动 owner 提供原位入口、字段/等待；不把设置默认地址当立即切换。**例外**：脚本/stylesheet 未接管仍可刷新、返回；私有安装按原准入跳过不适用的登录。 | `local-auth`、`preferences`、`language-switch`、`private-entry.mjs`、CLI `TestDesktopControl` |
| 账号 → 语言或 About；语言切换时有打开的 Work/草稿；About 两端读取可分别失败 | **已合规**：账号命令菜单、语言二级选择和 About 独立读取。**已迁移**：`app.ts` 的 About 使用共享居中边框、阴影与遮罩，原来合法的关闭、回焦和基于当前身份的结果不变。 | `about-read-feedback`、`language-switch`、`onboarding` 跨入口框体 |
| Works → 搜索、List/Grid、首次读取/为空/失败；New Work；卡片和原 Work 菜单 → Start/Open/Stop/Delete | **已合规**：搜索、列表切换、等待和对象命令。**已迁移**：原生 New Work/删除及 React Stop 共用框体，`stop-confirmation.tsx` 保留显式安全决定且无 ×。 | `ui-page-matrix.mjs`、`local-auth`、`browser`、`operations-v6`、`modal-presentation` |
| Import → 文件/包检查/命名/私有提醒/准入/等待/未知；Export/recovery → 原操作、下载；日志 → 导出与部分失败 | **已迁移**：`app.ts` 中普通 Import 和安全确认使用居中角色。**已合规／例外**：`export-panel.ts` 和操作归属维持非模态、原 ID、读回及下载；独立日志下载不因统一遮罩新增中断。 | `operations-v6`、`feedback`、`browser` 及导入导出契约 |
| Services → 选择/管理、端口、详情、控制/日志、Focus、Show/Hide Chat；Header → 独立标签 → Back to Work | **已合规**：`app.ts`、`work-chrome.ts` 的选择管理 Popover、原位读回及 Header 唯一切换。**例外**：独立 shell 不提供 Chat 切换或分栏；Service iframe 是独立文档，不注入 Desktop 外观。 | `workspace-hierarchy`、`feedback`、`real-core.mjs` 的 Service 定向双入口 |
| Chat/Session/Run → 输入、图片预览、Model/Thinking、历史、Session 选择/创建/改名/删除、Run 状态/详情 | **已合规**：值选择和管理 Popover 分离，聊天反馈归原消息或操作，保持输入节点、草稿和未知写。**已迁移**：原有居中确认沿 `app.ts` 共用框体；Run/请求详情保持检查角色。 | `browser`、`feedback`、`workspace-hierarchy`、Chat 契约 |
| Files → 目录、预览/编辑、传输、覆盖、删除、部分失败/WebDAV；Work Settings → Skills、Pi Packages、AGENTS.md、Advanced、读回/保存/Apply/来源/未保存 | **已合规**：原文件工具栏、输入、专用编辑器和配置/Apply 双阶段，按有效 `redesign-work-settings` 保持；**已迁移**：原安全确认和 Work 读取 Alert 共用居中框体，不改告警归属，关闭/回看不重试或解锁。 | `operations-v6`、`browser`、`work-read-alert`、`workspace-hierarchy`、`ui-page-matrix.mjs`、真实 Service 附带的 Compact Files/Settings |
| Work Info、操作记录、Pi Requests、包详情 → 宽窄切换、选中对象、检查与关闭 | **例外**：`overlay-role.ts`、`app.ts` 仍维持锚定 Info、非模态操作记录/Export，Requests 与包详情在 899/900 分支切换，不套居中框体；窄包详情保持全屏。 | `modal-presentation`、`feedback`、`workspace-hierarchy` |
| 托管 Core Settings → 外壳、状态/诊断、Runtime、模型、默认 Work、Library、操作详情、嵌套确认 | **已迁移**：`core-settings/{app,components,model-management}.ts` 的外壳及确认复用框体；可达性故障用 `OwnedFeedback` 只在当前页输出，保留独立错误和写入锁。**例外**：作用域 stylesheet 延迟加载失败的只读恢复及专用布局仍保留。 | `onboarding`、`private-entry.mjs`、Console 共享单元与浏览器夹具 |
| 托管 Quick Setup → 首次准备、模型字段/选已有模型、测试并保存、离开脏草稿 | **已迁移**：`core-settings/quick-setup.ts` 的原生子窗走共享框体；**例外**：Quick Setup 本身仍是单独全页，不添加模态障碍。 | `onboarding`、`private-entry.mjs`、Console Quick Setup 夹具 |

## 已取得的对照证据

- 用相同 `onboarding` 用例和两个 Go 嵌入资产比较：基线 Quick Setup 确认为 **9px**，Workbench 为 **12px**，遮罩、边框和阴影也不一致；且同一 `/availability` 失败文本出现两次。候选跨入口比较在 1440×900、360×320 的浅/深主题通过，亮暗分别比较各自实际计算值；短屏中英文长正文可滚动，动作可到达，无横溢，验证了 Escape/关闭、适用的回焦与 Key 草稿保留。`dist/task-9741686b71f6/logs/dialog-cross4.log`。
- 连接复查只用 GET，1s/3s 的失败复查不重建同一提示节点；成功清除，迟到成功/失败不能跨视图，独立读取错误和未知模型写锁仍存在；未知模型写只提交一次。证据为 Go 嵌入入口加定向合成响应，非制造真实断网。`logs/dialog-cross4.log`。
- `ui-page-matrix.mjs` 在 1440/390/360 验证 Works 网格/列表选中、Files primary/编辑器计算色和焦点、Work 菜单开关无动画；390×450 补 Work Settings 中英、浅深长选项和局部滚动。它不测试真实 Service 或托管引导，分别由以下实际入口与 `onboarding` 负责。`logs/matrix-candidate.log`。
- `feedback` 的包详情和 Pi Requests 通过 899/900px 定向 Chromium：用实际 `:modal`、视口几何及圆角区分右侧非模态与窄屏模态，包详情保持全屏和 Escape 回到原入口，Requests 关闭后保留 Chat 草稿。`logs/package-edge-check.log`。
- 中间候选的 Desktop 全量：1808 项中 1790 通过、16 失败、2 跳过；基线 1802 项中 1782 通过、18 失败、2 跳过。候选 16 项与本轮基线同名同因：9 个 Work 菜单/action hierarchy 的抽取测试缺 `currentWorkReadFailure`，7 个导航抽取用例缺 `workReadNavigation` 或 `settingsSectionChoice`。基线多出两个 Pending 断言（含父项），因 `/console/index.html` 夹具返回失败；不把它记为本任务修复。候选 Console Playwright 292/292 通过。见 `baseline-browser.log`、`logs/desktop-full-candidate.log`、`logs/console-browser-candidate.log`。
- 此次构建的 Go 夹具运行 `private-entry.mjs` 与 `PIWORK_TEST_SERVICE_VIEW=only node apps/desktop-webui/test/real-core.mjs` 均退出 0；真实 CLI 与托管两模式均打开无 opener 的独立 Service 页、可返回 Work，Show/Hide Chat 在原页仅见于 Header。1440×900 / 360×760 切换保留同 iframe 节点和文档及两处草稿；同一真实 Service 含两页、重复 select、refresh、foreign Run 隔离，Compact Files/Settings 保存、dirty guard、共享草稿及静态 MIME/CSP 通过。安装清理后容器、网络及卷为 0。`logs/real-candidate2.log`。
- 宿主 `/tmp` 已无空闲 inode，曾使 CLI 控制 socket 初始化报 `no space left on device` / 安全检查失败。测试进程用独立 1777 `/tmp` 挂载，原安全检查不改，`go test -mod=readonly ./internal/cli -run TestDesktopControl -count=1` 通过。真实 Service 测试在 host net 使用已有夹具的精确 RPC lease 和唯一数据目录，不替换占用 7172 的宿主进程。私有入口使用现有 Go fixture 单独安装，不冒充全量真实生命周期验收。
