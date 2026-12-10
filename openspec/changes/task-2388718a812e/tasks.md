# Tasks

## 1. 定稿共享品牌资源

- [x] 1.1 按附件 `A-9f2ace9627c7` 描成纯路径 `apps/ui-shared/assets/piwork-logo.svg`，从它导出 32×32 的透明 `piwork-favicon.png`。核对实际字节数（各 ≤ 2048 B）、PNG 尺寸及透明像素、SVG 无位图或外链，并在浅深底色上按 16/32 px 对照灰色轮廓、绿色指针和透明留白。原附件不进仓库；不加运行时或构建转换依赖。

## 2. 替换入口并同步相关消费者

- [x] 2.1 替换生产 Desktop 的静态和动态启动、Works、Work、Core 设置与首次配置中的 Logo；HTML 显式声明专用 favicon。保留宽高、可访问名称、品牌返回与 watchdog。更新现有 `brand-embedding.test.ts`、相关 Desktop 静态夹具及既有真实 Core/CLI 冒烟中的引用；用该浏览器用例核对启动、首设、深链接、图像可解码及标签图标 URL。
- [x] 2.2 更新旧 Console 及首设／登录模板、`/admin/` 前缀改写，以及 Desktop、Console 和 Setup 的现有固定静态路由，各按 SVG/PNG 正确类型返回。复用 `internal/cli`、`internal/webapp`、`internal/consoleapp` 相关测试及旧 Console 的 Quick Setup/Boot Recovery 浏览器夹具；核对新文件地址和 HTML 声明、原 Host 约束与未授权边界，旧地址不返回品牌资源。不修改 Service 路由或图标。
- [x] 2.3 更新双语 README、两套 `copy-static`、CLI/发行构建输入与直接引用旧 Logo 的校验、打包材料和夹具。用对应 `node --test` 检查输入变化仍被计入、双语 README 路径均有效；不运行对外发布或重写历史材料。

## 3. 集成验证

- [x] 3.1 先按现有 workspace 清理并重建 Desktop 与旧 Console（`make webui-assets`、清理 Console 后 `make legacy-webui-fixtures`），再 `make build-go` 与 `make check-generated-ui`。确认两套 Go 嵌入资源由构建产生、源与嵌入字节一致、不再携带旧 Logo；跑受影响的 Go 静态及浏览器用例，在托管、CLI、旧首设入口确认 MIME、深链接、Logo 与 favicon 加载。只用隔离入口和合成数据，记录结果和未测范围；`git diff --check` 与变更严格校验通过。

## 验证记录

- 共享 SVG 为 514 B，透明 32×32 RGBA favicon 为 273 B。PNG 与同一 SVG 的 32 px 栅格化逐像素一致；浅／深底色 16/32 px 下均能辨认灰色轮廓、绿色指针和透明留白。
- Desktop 与旧 Console 均从干净的 workspace 重建；`make build-go`、`make build-cli`、`make check-generated-ui` 通过。两套嵌入中的 Logo 与 favicon 均与共享源逐字节一致，不包含旧 PNG Logo。CLI／发行构建输入、两端漂移检查和双语文档做定向检查，未构建或发布发行镜像。
- `go test ./internal/{cli,webapp,consoleapp}` 通过，覆盖精确静态路由、字节与 MIME、原 Host／鉴权边界与启动 watchdog CSP；旧地址不返回品牌文件。真实 Go 私装首设品牌浏览器用例通过，覆盖深链接启动、SVG/PNG 解码、透明像素及 favicon 声明；额外核对 `/#/core/setup`。CLI 原生冒烟通过；真实 Core 浏览器用例的托管及 CLI Work 品牌段通过（浅／深、1440/360 px、嵌入字节和键盘返回）。旧 Console 相关六组 Playwright 规格 202 项通过。
- 完整真实 Core 浏览器流程在后续第二个 Work 的容器存储准备阶段失败，不计为全量通过。Desktop 其余定向夹具有一项标题断言在基线同样失败，另有一项既有 X11 跳过；未跑全量 `make test`、生产模型/Docker 全链或跨浏览器矩阵。未改冻结原型、历史制品、官网及 MicroVM。

## Workflow follow-up

- 交付时按项目流程同步两处主规格并归档，仅归档本变更。实现、双语 README 和规格归档按仓库约定分别组织提交。不开启正式发布流程。
