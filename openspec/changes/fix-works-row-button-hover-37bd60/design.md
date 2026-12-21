# Design

## Context

`apps/desktop-webui/public/works-directory.css:29–46` 的行悬停、行内焦点背景与控件悬停同用 `--control-hover`。Chromium 实测三个控件与所在行浅色均为 RGB(242,244,243)，深色均为 RGB(48,59,74)。`src/works-directory-view.ts:25–28` 将复制放在 ID 列，另两项放在动作列；`src/app.ts:294–296,2001–2008` 的打开是 `.work-open` 链接，并非 `.work-quick-action` 按钮。

## Goals / Non-Goals

- 在原有紧凑 Works 目录行内辨认当前指针目标；保留布局、图标、文案、点击和所有其他控件状态。
- 不改全局主题令牌、基础按钮、菜单或提示逻辑，不增加事件监听和业务状态。

## Decisions

- 只在 `works-directory.css` 内分开行底与控件底色。优先让行使用更弱的共享表面色，控件保持共享悬停反馈；实际对比不足时，在行内用现有主题令牌调整两层中性底色的对比，保证按下仍比悬停更深。遵守 DUL-PRIMITIVES-002/003，不将展开色当作悬停色，不取消行高亮。
- 覆盖 ID 列复制、动作列打开链接和替代快捷动作、行菜单触发器，不泛选整行链接。保留 `:focus-within` 和可见焦点；悬停不得抢占禁用、按下或菜单打开状态。沿用已有过渡、减少动态效果及 DUL-TOOLTIP-001，反馈无需等待提示计时。

## Risks / Trade-offs

- 只验证按钮从透明变成有色会漏掉与行同色的缺陷 → 在 `apps/desktop-webui/test/works-chrome.test.ts` 或 `a1-directory.test.ts` 中用真实指针，比较稳定后的控件可见背景与所在行，检查前一目标恢复及尺寸位置。浅深色均结合实际画面核对可辨性。
- 高优先级规则可能盖住展开态 → 指针停在更多时打开菜单、移入菜单、Esc 返回并检查焦点。用已有非就绪行覆盖替代快捷动作，不触发真实启停。
- 生产读取嵌入资源 → 从源样式生成并核对 `internal/desktopassets/static`，重建 Core 与 CLI，不手改生成物。

## 实施核对

- 原样式下，新增 Chromium 用例在浅、深色均因复制按钮与行底同色而失败；中间修订的菜单展开色被悬停覆盖时，新增展开断言也在两种主题下失败。最终用 `:where()` 保持悬停守卫零权重并排除菜单已展开，沿用共享焦点、按下和禁用样式。
- 来源版本的 `works-chrome`、`a1-directory` 定向组共 32 个浏览器用例通过，`make check-generated-ui`、Go 1.25.5 下的 `make build-go` 及 `git diff --check` 通过。正式候选与整合后的实测证据由交付记录分别保留。
