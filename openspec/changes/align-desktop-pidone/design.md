# Desktop 与 PiDone 展示对齐

沿用 desktop-ui-language 与 desktop-webui 的现行需求。改动限于样式、校验和嵌入资源。原位回执、未知结果、重试、焦点、危险确认、Work 与 Core 设置的保存条件仍由各自模块负责。Service 内容与 Markdown 排版独立。

- apps/ui-shared/tokens.css 统一紧凑文字、辅助文字、控件、阅读正文、标题、间距、圆角、悬浮层级与色彩。沿用 Piwork 浅色薄荷绿和深色角色。目录与侧栏使用 50px 页头、16px 边距，窄屏边距 12px。工作栏和检查器保留 44px 契约，基础按钮、输入与图标保留现有密度和命中区。
- 原生与 React 共用 controls、form-controls 和 theme。正文、标题、尾栏取同一边距。错误、警告与恢复保留所属对象，短反馈不新增布局行。目录行和表头共享网格。各功能只决定自己的内容和布局。
- 后续改动先选已有角色，共性调整改共享层。检查器与浏览器契约一起约束回归。构建从 apps 生成 internal/desktopassets/static，Core 与 CLI 共用。无协议、翻译或部署变化。
