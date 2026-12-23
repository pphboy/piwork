# Design

## Context

按 DUL-TYPOGRAPHY-001 落实 A v1（`piwork-weight-titles-v1`）。用户截图是问题基线，原型仅示意字重，不替换生产页面、字号或数据。沿用 DUL-007、DUL-PRIMITIVES-003、DUL-COMPACT-DIALOG-001 及现行组件规范。

`apps/ui-shared/tokens.css` 当前把控件设为 500、各级标题设为 600。`apps/desktop-webui/public/works-directory.css` 的最近打开项继承普通字重，表格名称却用 600；`style.css` 表头 650、状态 550。`app-shell.ts` 的品牌使用 strong，`core-settings.css` 还有后加载的局部覆盖。只改令牌或单独修工作区都会漏掉实际生效的规则。

## Goals / Non-Goals

- 让不同宿主和渲染方式按同一文字角色显示，保留原有标题语义、交互状态及可读性，不因控件状态切换而改变文字粗细。
- 不引入字体文件、字重开关、运行时扫描或新组件体系；不变更文案、页面结构、业务逻辑、嵌入内容及历史原型。

## Decisions

1. **按用途区分，不按标签一刀切。** 在 `apps/ui-shared/tokens.css` 收敛常规与主标题两种角色，复用 `controls.css`、`form-controls.css`、Desktop `src/theme.css` 及既有标题选择器。页面身份标题（包括启动、连接、工作区、Work 页头、设置页）及真正对话框的主标题为 600。标题旁的状态、计数、按钮和标题栏内其他文字仍为 400。「最近打开」、品牌、空态分区、面板及菜单标题等均为 400。没有主标题的区域不补标题。与方案 B 相比保留页面定位线索。
2. **从来源移除覆盖，不靠全局强制覆盖。** 追踪 `apps/desktop-webui/{public,src}` 和共享资源中有效的 font 简写、字重、工具类、默认加粗标签及继承。核对 `app.ts`、`works-directory-view.ts`、`src/ui/`、`src/core-settings/` 生成的实际元素；按需最小补充角色标记。处理目录、外壳、Chat、Files、Service、命令搜索、操作与检查面板、Work 设置及延迟加载的 Core 设置/首设。原生与 React 弹窗按既有容器职责判断；共用 dialog 标记的 Popover、Inspector 不因此变成主标题。保留原有选中底色、焦点、禁用及错误反馈。
3. **将内容格式与界面区分。** 不对整棵 DOM 使用强制 400。限制对 strong、b、th 和各级标题的调整范围，检查 `chat-markdown.ts` 生成内容与 `style.css` 的内容选择器，保留 Markdown 强调、标题、代码及文件预览原有排版。独立 Service 只涉及外壳，绝不向应用文档注入样式。
4. **验证最终呈现。** 以全量来源核查防遗漏，以实际浏览器计算样式和截图验证代表入口。更新 `test/v6-controls.test.ts` 的普通主按钮 500 旧期望为 400，保留标题 600、输入 400、字号和状态检查；沿用 `test/ui-page-matrix.mjs` 等现有入口，补同一 Work、菜单与对话框区别、设置加载和内容隔离的可观察断言，不以源码正则代替浏览器验证。

## 实施核查

- 字重来源核对共享 `tokens.css`、`controls.css`、`form-controls.css`，Desktop `public/*.css`、`src/*.css`、模板与 React 控件；原生简写维持其字体与行高，未发现 TS/TSX 字重工具类。目录、侧栏、操作面板、检查器、命令面板与延迟加载 `core-settings.css` 移除局部增重，页面、首设及实际模态对话框显式标记主标题；普通浮层与抽屉使用常规字重。静态启动壳只有状态文案，不设虚构标题。
- `#app` 的语义标签修正排除 `.chat-markdown`，保留 Markdown 原始标题、强调与表格及链接格式；文件原文位于文本控件或 pre，Service 文档在独立浏览上下文，不注入样式。Core 设置使用独立页面作用域。资源由 `make webui-assets` 生成，不反向编辑嵌入物。
- 宿主复验夹具使用真正 Core/CLI 和合成 Work API；宿主的固定 Agent RPC 7172 已被占用，使用 `unshare -Urnm` 加私有 `/tmp` 与 loopback 隔离后成功运行 `work-chrome-hosts.mjs --recent-works`，未触碰宿主监听。双宿主目录及 About 计算字重与截图记录在 `dist/weight-evidence/`；目录追加中英文、浅深、宽窄及长名称组合检查。该证据不代替其他入口及正式整合验证。

## Risks / Trade-offs

- 局部规则、浏览器默认样式或延迟加载使字重回退 → 复核最终嵌入资源、不同容器及切换前后文字节点的计算值，不只测父元素。
- 中英文和系统字体实际笔画有差异 → 结合截图检查两种语言、主题、长名、宽窄屏及弹层，核对状态可辨和无新增裁切、重叠，不承诺不同平台逐像素相同。

## Migration Plan

沿现有 `make webui-assets`、`make check-generated-ui` 和 `make build-go` 同步 `internal/desktopassets/static/` 并重建两宿主，不手改产物。无数据迁移；需要回退时一并还原源样式、相关标记、配套测试和嵌入资源。整合后以同一版本的两个实际宿主复验并交付可访问预览、代表截图及计算字重记录，说明合成数据和未测边界。
