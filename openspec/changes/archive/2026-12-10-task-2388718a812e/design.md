# Design

## Context

页内品牌共用 `apps/ui-shared/assets/piwork-logo.png`，Desktop 标签页也使用同一张 PNG。Desktop 和旧 Console 分别构建静态资源再同步进 Go；托管生产与 CLI Desktop 共用 Desktop 输出，旧 Console／首设使用另一套输出。静态路径是现有入口路由的一部分，不靠浏览器根据当前页面路径猜测。

## Goals / Non-Goals

只替换品牌资源和指向它们的交付链。规格增量限定于 UIL-010 与 DWUI-019 的品牌条目。没有 UI 组件选型、样式系统、Service 路由、CSP、权限、运行配置或数据迁移的变化。

## Decisions

1. 在 `apps/ui-shared/assets/` 提交 `piwork-logo.svg` 和 `piwork-favicon.png`。从附件描出灰色像素轮廓、绿色指针和透明负空间，去掉背景纹理和光晕，避免用数千条路径追踪噪点或把原图包进 SVG。采用自足的 `viewBox` 和纯路径，不加载外部资源。favicon 用同一 SVG 一次性栅格化到 32×32 后压缩；构建期只复制两份定稿，不追加图形转换依赖。保留现有 `<img>` 宽高和链接语义，人工检查 16/32 px 成像，不为了压缩另画第二套图形。
2. 修改现有位置下的固定文件名。Desktop HTML 显式链接 `/desktop/piwork-favicon.png`，页内 Logo 用 `/desktop/piwork-logo.svg`。旧 Console 和首设沿用各自资源前缀（Console 基础路径以及既有 `/admin/` 改写、首设 `/setup/`）。在现有静态分支对新资源做精确匹配，响应 `image/svg+xml` 或 `image/png`。维持 Host、权限、方法及 CSP 规则，不引入全局 `/favicon.ico`、通配路径或旧 Logo 别名。
3. `apps/ui-shared/prepare-boot.mjs`、入口 HTML、Desktop/Console/首设模板、双语 README 直接替换引用，用原有 `copy-static.mjs` 和 `sync-*-assets.mjs` 随构建同步 `internal/{desktopassets,consoleassets}/static/`。同时更新 `build-cli.mjs`、`build-docker-release.mjs` 等明确列出资产的输入清单，以及仍引用共享 Logo 的文档检查和未来打包材料清单。不重打包历史发行或修改已发布材料；本次不执行发布入口。

## Risks / Trade-offs

- 小尺寸栅格化可能让负空间或指针消失 → 比较原图语义与浅、深背景下的 16/32 px 实际渲染；优先调整路径边界、对齐和留白，不引入多尺寸资源。
- 构建成功仍可能漏掉静态路径、旧夹具、`/admin/` 前缀或 MIME 更新 → 用现有生产 Go 首设浏览器夹具及 CLI/旧 Console 静态检查核对实际 HTTP 字节、MIME、深链接和原访问边界，同时检查资产清单并从清理后的构建目录重新同步。

## Migration Plan

静态资源、路径与调用方随同一候选部署，不涉及用户数据；回退时一起回退源码、引用及对应嵌入资源。历史二进制继续使用自己内嵌的旧图。
