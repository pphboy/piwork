# Tasks

## 1. 核对实施基线

- [x] 1.1 读两份冻结原型、Logo、当前生产源码与有效 `redesign-work-settings`，用 design 的表核对原型 → 生产路由/控件 → 状态与验证。标出未被原型覆盖但须保留的能力、权限差异及必须用真实 Core/Service 验证的场景；由 TaskLead 核查 DWUI-002、DUL-007 和相关契约均有归属后开始改代码。

## 2. 共享外壳、Workspace 目录与 Logo

- [x] 2.1 在现有 UI 入口统一浅色 Misty Mint、双语字族/字阶、按钮/输入、选择及焦点令牌，保留系统深色和旧夹具局部色板。用实际浏览器计算样式检查浅/深、长标签、字号、层级和按钮的普通/选中/禁用/等待/键盘状态；更新有意被替代的 Desktop 密度断言，旧夹具仍通过。（DUL-007、DUL-PRIMITIVES-001、UIL-004、UIL-011）
- [x] 2.2 迁移独立 Workspace 目录、Work 进入/返回外壳、快捷操作与创建入口。用生产 renderer 浏览器回归验证 List/Grid 和筛选、真正空/无匹配/骨架/读取失败、可用状态和原任务、行内动作不触发打开、原配置选项及无意外写入；360px 与键盘可执行，进入 Work 无跨 Work 侧栏和必经概览。（DWUI-002、DUL-002、DUL-CONSISTENCY-002）
- [x] 2.3 从原附件生成共享 Logo，保留像素造型和颜色；更新现有生成链的嵌入静态文件。核对大小、哈希/来源、双语 README 同源引用，在实际启动/首页/Work/首设/Core 设置品牌位验证浅深主题、深链接、360px、无相邻静态文件时资源仍可加载；检查可访问名称、焦点与品牌链接目的，旧 Console 仅继承共享图。（UIL-010、UIL-V13-CHROME-001）

## 3. Work 服务、对话与文件

- [x] 3.1 迁移 Service／Chat 外壳及 Service Header 的唯一显隐入口，保持分栏、专注、全屏、独立打开、Service 状态/端口/日志/管理。以浏览器回归验证显隐/恢复及短屏下同一 iframe 和 Session／草稿、无额外写入；观察失败保留原视口，真实确认停止/授权撤销按原规则限制能力。（DWUI-002、DWUI-FOCUS-001、DUL-002）
- [x] 3.2 迁移 Chat 头部、输入、消息及请求详情和模型/Thinking/Session 选择。复用原状态 owner，验证搜索值、选中和禁用、键盘及输入法、最内层 Escape 与焦点回退、同一草稿和对象；复跑现有 Session 管理、会话替换、表单消息、图片/发送/停止、请求范围与结果待核实回归，不删除原型未显示的入口。（DUL-OVERLAY-ROLE-001、DUL-COMPOSER-001、DWUI-SESSION-MANAGE-001、DWUI-SESSION-REPLACEMENT-001、DWUI-CHAT-FORM-001）
- [ ] 3.3 迁移 Files 列表、批量动作、预览/编辑与返回，保留现有路径、权限、版本保护、上传/拖放与 WebDAV。验证长路径、原阅读位置和草稿、根目录保护、部分失败与只核对原写入；对比发送请求次数和对象，不以 UI 显示成功替代服务端结果。（DUL-CONSISTENCY-003、WF-001—WF-007）

## 4. 设置、迁移和恢复

- [x] 4.1 将 Work Settings 的 Skills、Pi Packages、AGENTS.md 与 Core 设置/首次模型配置接入相同 UI。沿用 `redesign-work-settings` 的三个 Work Settings 分类，不恢复 Advanced／完整 JSON；Advanced 仍只在 New Work 创建表单。保留原分类、链接、模型/Test、Runtime、权限、草稿归属与反馈。验证 Save 后待应用、显式 Apply、失败/未知原核对、首设保存与准备分别确认、受限入口不可用及中英长文本兼容。（DUL-CONSISTENCY-004、UIL-002、UIL-SETUP-001、ONBOARD-002）
- [x] 4.2 更新 Start/Stop/Delete、Import/Export、诊断/日志/原任务检查容器，保留实际准入、目标及影响、写锁、持续观察和安全恢复。浏览器断言取消和只读核对不写、危险确认有明确目标、背景任务不被关闭取消、部分或未知不冒充成功；导入仍为 stopped，Start 必须独立明确触发。（DUL-007、DUL-OVERLAY-ROLE-001、DUL-009、PWORK-001—PWORK-004）

## 5. 集成核验与交付

- [ ] 5.1 运行 `make build`、`make check-generated-ui`、`make check-maintenance`、`npm run test:browser -w @piwork/desktop-webui`、相关共享 UI 与 Go 嵌入检查。用同一生产候选核验托管和 CLI 的代表性页面（桌面、390×844、360×640、390×450，长内容/键盘、减少动效、系统浅深及中英）；对照 A v3 和 v6 保留可追溯的视图与偏离说明。
- [ ] 5.2 使用隔离数据目录、新端口及本次安装标签，以测试镜像和合成输入运行 `npm run test:real-core -w @piwork/desktop-webui` 及实际 Go 首设场景。覆盖首设、Work 创建与启停删除、Service 真 iframe 与 Chat/Session、文件回路、导出与导入后显式 Start；以真实请求/状态及入口行为为证。故障注入、合成模型数据与真实 Go/Docker 路径分别说明；环境阻塞时记录具体命令、影响和未测，不用合成替代或标为通过。
- [ ] 5.3 提供构建后可访问的生产页面试用入口（注明托管/CLI 和环境范围），实查首页及代表性入口嵌入新 Logo、提交或构建身份与已测/未测。只清理本次测试安装的精确资源，不推送或发布；确认任务材料与实际交付对应。
