# Proposal

## Why

用户截图中，鼠标经过 C 行的「更多」即弹出带大阴影的白块，向左遮住「打开」。同类提示分散在共享控件、Chat 状态和浏览器原生提示里，仅改目录不能解决其他入口的不一致。

## What Changes

- 按选定的 B「停留后在上方提示」v1，整个 Piwork Desktop 的同类提示改为鼠标在同一控件停留 500 ms 后显示，键盘可见焦点立即显示。控件本身仍即时反馈；触屏不依赖悬停。
- 采用无阴影、高对比的紧凑短提示，浅色主题深底浅字、深色主题反向。优先上方，空间不足向下翻转，必要时避让视口边缘。换目标、退出、打开菜单或切换页面不残留或重叠。
- 统一现有自绘提示、Chat 提交状态与仅由原生 title 解释操作的控件；保留本地化、可访问名称、焦点、热区和状态语义。不改全文标题、路径、用户内容、第三方应用内部、点击浮层或业务逻辑，不给普通文字新增提示。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`: 规定 Desktop 通用悬停提示行为，修订 Works 按入口分方向的旧定位场景。

## Impact

涉及 `apps/desktop-webui` 的共享提示、外壳及各入口调用、`apps/ui-shared` 样式、受影响的浏览器测试和 `internal/desktopassets/static` 生成物。Core 托管和 CLI 共用，含托管的 Core 设置与首次配置。无需新增依赖、API、用户配置或数据迁移。