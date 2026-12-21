# Tasks

## 1. Works 列表行内反馈（DUL-WORKS-CONTROLS-001）

- [x] 1.1 在现有 Works 浏览器用例补行内悬停回归。用浅、深主题依次移过复制、打开、更多和行内空白，比较实际可见底色、移出恢复和位置尺寸，确认旧版同色会被检出；用已有非就绪行检查替代快捷动作。
- [x] 1.2 在 `apps/desktop-webui/public/works-directory.css` 区分弱行底与当前操作底色，保留原交互状态。运行 `make webui-assets` 和 `npm run test:browser -w @piwork/desktop-webui -- works-chrome a1-directory`，核对上述回归和菜单展开、焦点、提示、按下及禁用表现，确认不改热区与动作。
- [x] 1.3 通过 `make check-generated-ui` 校验源与嵌入资源一致，运行 `make build-go` 确认 Core、CLI 均可重建，并用 `git diff --check` 核对本次差异。
