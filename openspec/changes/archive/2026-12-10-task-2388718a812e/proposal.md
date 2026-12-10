# Proposal

## Why

所有者已提供新的 Piwork 品牌图（附件 `A-9f2ace9627c7`）。原图为 2048×2048 的透明 PNG，约 4 MB，不宜直接加载或嵌入应用；现有共享页内 Logo PNG 亦有 287,818 字节。

## What Changes

- 以附件为准保留灰色像素轮廓、绿色指针和透明负空间，重新描成纯路径 SVG，另从同一图形导出 32×32 透明 PNG favicon。两份资源分别不超过 2 KiB，不把原图打包进应用。
- 托管与 CLI Desktop 的启动画面、Works/Work、Core 设置及首设使用新图，浏览器标签使用专用 favicon；双语 README 与既有 Console／首设夹具同步共享资源。保持页面上的显示尺寸、品牌位置、可访问名称及入口行为。
- 现有页面标记改用新资源地址；同源静态交付、Go 内嵌、深链接及现有 Host、权限、CSP 边界保持。旧 PNG 不作为页内 Logo 或兼容别名继续交付。不改第三方 Service 的图标、冻结原型、历史制品、外部官网或 MicroVM，不对外发布。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `ui-language`：更新 UIL-010 的共享品牌及原生嵌入格式，保留布局和品牌导航契约。
- `desktop-webui`：既有 Desktop 标签页改用和共享 SVG 同源的轻量 PNG favicon，保留原 Service 入口约定。

## Impact

`apps/ui-shared/assets/`、Desktop 入口及品牌视图、旧 Console／首设静态消费者、两份根 README、对应静态路由和两套 Go 嵌入输出。同步直接引用资源的构建输入与定向测试，不新增运行时依赖或构建框架。
