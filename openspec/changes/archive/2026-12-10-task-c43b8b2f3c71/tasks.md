# Tasks

## 1. 提示定位规则

- [x] 1.1 重写 `apps/desktop-webui/src/app.ts` 的 `placeWorkspaceTip`：按触发控件所在组判定首选方向（`.works-toolbar` 下方、`.work-row` 与 `.topbar-works` 旁侧、`.works-empty` 上方、其余上方），间隙 6px、视口边距 8px，按翻转链 bottom↔top / left↔right / 另一轴 / 夹紧，删除 `document.querySelectorAll('button, a[href], input, textarea, select')` 的重叠代价扫描。验证：`npm run typecheck -w @piwork/desktop-webui` 与 `npm run lint -w @piwork/desktop-webui` 通过，并用临时 Chromium 脚本（输出留在被忽略的 `dist/`）在 1440 实测工具带四个入口、行内三个动作、顶栏两个入口的提示与触发控件间隙均 ≤7px、不与控件重叠、不越出视口。
- [x] 1.2 更新 `apps/desktop-webui/public/workspace-directory.css` 中气泡定位的说明注释为新规则。验证：`git diff apps/desktop-webui/public/workspace-directory.css` 只包含注释改动，气泡的 `position`、尺寸、边界与可见性声明逐条未变。

## 2. 定向回归

- [x] 2.1 改写 `apps/desktop-webui/test/works-chrome.test.ts` 的 `hint()`：改为返回伪元素矩形、触发控件矩形、四边间隙、中心偏移、是否越界、是否与触发控件自身重叠，断言 `gap ≤ 7px`、不与自身触发控件重叠、完整在视口内，中心偏移 ≤1px 或该轴被视口夹紧。验证：`npm run test:browser -w @piwork/desktop-webui -- --test-name-pattern` 运行该文件，原「不与任何可操作控件相邻重叠」的断言不再存在且新断言通过。
- [x] 2.2 在同一文件补齐覆盖面：工具带（视图切换、刷新、导入、新建）、行内（打开、快捷动作、更多菜单）、顶栏（Core、更多）与空集合新建／导入，在 1440 与 360、中英文、浅深主题下逐个悬停与键盘 Tab 聚焦，并保留菜单展开后不显示、Escape 后不残留、滚动重定位与原「提示可见」断言。验证：该文件定向运行全绿，并确认 360 下无横向溢出断言仍通过。

## 3. 产物与规格

- [x] 3.1 重建 Desktop 产物并同步 Go 嵌入资源。验证：`npm run clean -w @piwork/desktop-webui && npm run build -w @piwork/desktop-webui` 成功，`node scripts/check-generated.mjs` 报告 `internal/desktopassets/static` 与源一致。
- [x] 3.2 构建宿主程序。验证：`make build-go` 退出码为 0，产物出现在 `dist/go/`。
- [x] 3.3 核对规格工件。验证：本变更的 `specs/desktop-ui-language/spec.md` 中 MODIFIED 块与主规格 DUL-WORKS-CONTROLS-001 标题逐字一致、`## Purpose` 未误加，`openspec validate "task-c43b8b2f3c71" --type change --strict --no-interactive` 通过。

## Workflow follow-up

- 归档前同步 `openspec/specs/desktop-ui-language/spec.md` 的 DUL-WORKS-CONTROLS-001，并归档本 change。
- 归档后按主规格常规校验复核，确认未新增篇幅告警。
- 交付说明中记录：原型 `works-tip-below-v1` 为依据，实测间隙与偏移数值，以及未运行全量套件、未接真实 Docker/Agent 链、未发布的边界。
