# A1 生产界面验收证据

以下为开发验收，不是发布验收。截图来自隔离 Core 的合成数据，服务页与聊天中的夹具标识已遮盖。测试源路径相对于仓库根；`dist/` 路径为本任务本机输出，不随仓库交付。

| 场景 | 证据及测量 |
| --- | --- |
| 托管 Work 从目录恢复第二个应用 | [1440×900 托管应用](hosted-app-restored.png)。`apps/desktop-webui/test/service-view-real-core.mjs` 经真实 Core、SDK、浏览器及两类宿主验证了应用续用、原端口、独立窗口、Files 返回和陌生 Run 隔离。纯布局变化保持 iframe，显式刷新改变文档。日志 `dist/a1/service-narrow-entry-race/run5.log`。 |
| 唯一右栏、窄屏与原光标续写 | [360×760 CLI Chat](cli-narrow-chat.png) 为同组真实 Service 验收。`a1-shared-rail.test.ts` 在 Chromium 另用合成 HTTP 验证：信息占同列、iframe 边界和节点/祖先/文档不变、加载次数为 0；复制完整 ID、Esc 回到原输入，Ctrl+V 插回原光标。另验目录菜单回焦、Files 草稿、断线保文档及撤权移除文档。6 项通过，日志 `dist/a1/rail-clipboard-final/run2.log`。 |
| 已保存不等于已应用 | [1440×900 Work 待应用](work-settings-awaiting-apply.png)。`TestNativeWorkSettingsBrowserEditorRoundTrip` 在隔离 Docker 使用包含当时全部 118 个嵌入资源的 Go 1.25.5 测试二进制通过：真实保存、无隐式 Apply、显式 Apply 后 SDK 读到更新、双 Work 隔离、重启持久化、归档导入保持停止且显式启动后可读。日志 `dist/a1/isolated-docker/{dual-current,current-engine}.log`；该套测试使用固定验收镜像，不等同发布镜像。 |
| 主题、语言、视口与输入 | `ui-page-matrix.mjs` 与 `a1-shell.test.ts` 用生产资源和合成 HTTP，覆盖 1440×900、1200×900、390×844、360×640 和 390×450；检查中英文、浅深色、长名、键盘、触控及减少动态效果。侧栏设计值 232px，实测在 220–240px 内；折叠收回画布宽度，窄屏无整页横溢。Work 栏按 44px／窄屏 48px 单行处理，目录行至少 44px。示例中 Work 设置文本对比度为浅色 18.02:1、深色 13.71:1。矩阵与相关定向 11 项通过，日志 `dist/a1/visual-current/run.log`。各用例覆盖的组合不同，并非所有交互在每个组合上重复。 |

最终清理移除了旧目录样式入口、旧嵌套的 Chat→Service 快捷方式，以及无消费者的原型展示样式。相应共享静态测试迁移至实际 A1 单行工作栏和目录样式，42 项通过。重新构建生产及 Go 嵌入资源，生成一致性、维护检查及严格规格校验通过（`dist/a1/final-chrome-build/run.log`）。受影响 Go 宿主包及真实 Core Settings 浏览器回归在重建后通过（`dist/a1/final-chrome-private/run.log`）。

还需区分：浏览器本机触控仿真不代表物理触屏设备全量；未覆盖独立 X11 文件管理器的原生拖拽；未验证发布镜像全链。旧宿主 Docker 第二个 Work 的运行准备失败未给出底层原因，不用隔离环境跑通反推旧失败根因。
