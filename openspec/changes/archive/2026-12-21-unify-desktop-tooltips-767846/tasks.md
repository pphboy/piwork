# Tasks

## 1. 共享触发与定位

- [x] 1.1 按 DUL-TOOLTIP-001 对照 `src`、`public`、`apps/ui-shared` 的自绘提示、原生 title、Chat 状态与 React 入口；在本变更内记录实际消费者与保留项，按入口核对包含托管设置、首设和弹窗，不把内容全文当成动作说明。
- [x] 1.2 在共享提示层实现连续停留 500 ms、键盘即时显示和触发失效清理；随改动增加定向时序测试，验证未满不显示、满时显示、跨控件重新计时、图标子节点不重置、Esc 取消等待及已显示提示、菜单展开和目标移除后不复现。
- [x] 1.3 统一浅深反差、无阴影和上方优先定位；同步 `works-chrome.test.ts` 的 hover/focus 辅助与 DUL-WORKS-CONTROLS-001 用例，定向运行 `npm run test:browser -w @piwork/desktop-webui -- works-chrome`，验证顶端翻转、行「更多」与「打开」无交叠、滚动和缩放重定位、非交互与热区稳定。

## 2. 合并同类说明入口

- [x] 2.1 接入外壳全局命令及盘点出的操作型 title 和其他在用提示，保留内容标题和原有名称；补跑相应 shell、controls、Files、Work 设置和托管管理界面定向用例，检查菜单与弹窗层级、禁用原因、键盘焦点、双语及无双重提示。
- [x] 2.2 将 Chat 提交状态归入共享规则，核对并移除已无消费者的重复 title、独立样式和偏移定位；补充并运行 Chat 定向回归，分别验证发送中、明确失败、提交未知的单一说明和原有详情、恢复及防重复操作行为。

## 3. 候选集成检查

- [x] 3.1 用 `make webui-assets` 同步 Go 嵌入资源，执行 `make check-generated-ui` 与 `make build-go`，确认两个宿主重建成功、生成物与源一致且没有手改生成文件。
- [x] 3.2 对稳定候选执行 Desktop 类型检查、`npm run test:unit -w @piwork/desktop-webui` 和共享改动适用的浏览器回归，核对中英文、浅深色、1440/360 CSS px、触屏直达与无新增溢出。用 `openspec validate unify-desktop-tooltips-767846 --type change --strict --no-interactive` 及 `git diff --check` 检查工件和差异，记录真实通过、失败、未测范围，临时输出放 `dist/`。

覆盖说明：Desktop 单元 948/948；全量浏览器首轮暴露 8 处旧 `title`/即时提示断言，更新后涉及的 98 项浏览器定向回归及导航前置均通过。无 X11 文件管理器，原生拖放用例按既有条件跳过；Playwright 已覆盖触屏直达、滚动和 CSS 视口调整，不代表实机触摸或所有浏览器的缩放。合成 Work、配置、WebDAV 与首设模型测试限验证界面；不连接真实模型提供方。正式候选与整合版本分别验证，不复用本地结果充当交付证据。
