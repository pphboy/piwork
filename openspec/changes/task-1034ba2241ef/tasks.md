# Tasks

## 1. 修正 Work List 并补足回归

- [x] 1.1 按方案 A 修正生产 Grid 的标题行菜单槽及下行布局，保留 List 紧凑列并修正窄屏挂载容器定位。用现有 Chromium 夹具加载构建后的真实页面，在桌面多列及 360 CSS px、长短名称及 Ready、Stopped、需要检查等状态下，断言菜单右边距、三点间距与居中、文本截断、列表列对齐、入口不重叠及页面无横向溢出；以浅／深色截图核对方案 A。
- [x] 1.2 使用同一浏览器夹具验证两个布局的共享菜单：至少两个 Work 的菜单作用域和状态相关命令正确，键盘打开与 Escape 回焦，关闭不导航或写入；搜索与 List/Grid 切换保持同一过滤和状态，不发业务写入。使用原组件和命令逻辑，不修改确认或准入。

## 2. 核对交付资源

- [x] 2.1 执行 `make webui-assets`、`make check-generated-ui` 和 `make build-go`，核对更新的 Desktop 资源同步嵌入。使用现有静态资源检查或隔离入口确认托管与 CLI 加载一致的本次页面资源；区分合成浏览器验证和实际入口验证，不要求新增 Docker 或模型环境。
- [x] 2.2 运行本次定向回归与邻近的 Work List/菜单用例，执行严格 change 校验和 `git diff --check`。记录已测宽度、主题、入口及未测范围；临时输出放 `dist/`，仅保留本变更必要的验收证据。

## 验收范围

- 合成 Core + 生产 CLI Desktop：Chromium 覆盖 1440 与 360 CSS px、List/Grid、浅/深色和不同 Work 状态；截图核对标题行与独立下行，交互覆盖 Start、Retry、菜单作用域、键盘回焦与搜索切换不写入。相邻 Work 生命周期与共享菜单测试通过。截图在本地 `dist/work-list-layout/`。
- 实际资源入口：Go 1.25.5 重建 Core/CLI；隔离网络命名空间内的真实托管 Core 和连接合成 Core 的真实 CLI 各通过 104/104 个资源请求比对，包括页面、样式与浏览器脚本；110 个嵌入文件全部与生成输出一致。比对记录在本地 `dist/worklist-entry/last-run/resources.json`。未测试 Docker 容器、模型或非 Chromium 浏览器。
