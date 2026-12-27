# Desktop 与 PiDone 展示对齐

沿用 desktop-ui-language 与 desktop-webui 的现行需求。改动覆盖界面布局、组件、Markdown 编辑、校验和嵌入资源。原位回执、未知结果、重试、焦点、危险确认、Work 与 Core 设置的保存条件仍由各自模块负责。Service 内容与 Markdown 排版独立。

- apps/ui-shared/tokens.css 统一紧凑文字、辅助文字、控件、阅读正文、标题、间距、圆角、悬浮层级与色彩。沿用 Piwork 浅色薄荷绿和深色角色。目录与侧栏使用 50px 页头、16px 边距。工作栏和检查器保留 44px 契约，基础按钮高 34px，表单输入高 36px，紧凑操作和触控目标独立。
- 原生与 React 共用 controls、form-controls 和 theme。正文、标题、尾栏取同一边距。错误、警告与恢复保留所属对象，短反馈不新增布局行。目录行和表头共享网格。各功能只决定自己的内容和布局。
- 后续改动先选已有角色，共性调整改共享层。检查器与浏览器契约一起约束回归。构建从 apps 生成 internal/desktopassets/static，Core 与 CLI 共用。新增中英文编辑器和模型搜索词条，接口与部署方式保持不变。

## Linear 风格与设计变量

以 PiWork Design Tokens 标准档为基线，apps/ui-shared/tokens.css 是项目内的值来源。面板的页面边距映射到 page-inset，保留紧凑工具栏的 workspace-inset。React 与原生表单、模态层和独立首设共用这些角色。字号、间距和语义色沿用明暗主题，页面只决定排列与宽度。同步生成 Core 内嵌静态资源。无部署与协议变化。

变更涉及 Desktop 的 app.ts、Core Settings、UI barrel、构建脚本及静态资源。设置、模型、目录和编辑器保留现有请求、草稿、导入和确认所有权。反馈展示经 Mantine Alert 适配，React 危险操作用 Radix AlertDialog，原生模态继续使用浏览器顶层并共用布局。验证组件状态、键盘、主题、桌面文件树、Markdown 预览安全性和导入后的显式保存边界。

### 组件落点

| 场景 | 共用实现 | 页面负责 |
| --- | --- | --- |
| 目录、侧栏、设置、聊天与检查器 | tokens.css、controls.css、form-controls.css、theme.css | 内容、列、换行及紧凑布局 |
| 校验、故障、恢复、测试结果 | 构建时用 Mantine Alert 生成结构，运行时经 alertMarkup 填充 | 数据转义、字段关联、就地重试与清除条件 |
| 停止与其他危险确认 | React 使用 Radix AlertDialog，原生表单使用 native-dialog 与 alertdialog 语义 | 确认对象、取消焦点、业务操作与返回位置 |
| 能力库及 Work 设置的 Skills 文件目录 | skill-tree 统一根目录、层级线、展开、选中、禁用与完整路径 | 两处沿用各自的读取、未保存确认、草稿与保存流程。折叠仅改变显示 |
| AGENTS.md 与 Skill 的 Markdown 文件 | markdown-field 与既有 Markdown 渲染器 | 原 textarea 的值、输入法、文件导入、草稿与保存 |

模型库搜索只筛选已读取的条目，不改变服务端模型列表。各类弹窗共用标题、滚动区、操作栏和遮罩。普通宽度 460px，长标题换行，内容密集型对话框允许独立宽度。命令菜单、抽屉保留各自的交互方式。

### 验证范围

- 标准档数值、禁止覆盖共享变量、禁止手写 Alert 和绕过统一弹窗入口的检查放在 scripts/check-ui-language.mjs 及其测试中。修改标准档时同步审阅基准和界面。
- 本次通过 853 项 Desktop 单测、72 项规范和共享组件测试。桌面目录调整后重跑 40 项定向浏览器用例，覆盖 Skills 文件树、长路径、取消切换、草稿、Markdown、明暗主题、工作区目录与文件操作。测试使用合成数据或本地 Go 测试服务。
- WebUI 构建、生成资源一致性、Go 构建、模块边界和增量风格检查通过。当前环境不允许创建 Unix 套接字，7 项依赖原生 CLI 控制通道的浏览器用例未能进入业务流程。本次未完成全量端到端回归。

本次界面维护与截图验收以桌面双栏为准，移除窄屏专项布局、选择器与预览。使用合成多层目录，在两处检查排序、键盘展开、长路径、二进制文件和切换草稿。通过 Desktop 构建同步嵌入资源，无新增接口、安装步骤或协议变更。
