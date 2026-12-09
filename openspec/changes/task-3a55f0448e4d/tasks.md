## 1. 基线与选择器（DUL-013）

- [x] 1.1 以现有 Desktop Chromium 夹具记录基线：保持 A 的已加载应用和 Chat，检查 B 并延迟日志；分别记录浮层边界、应用框架节点/导航和背景画面，注明能否复现用户报告。核对现行规格及 `design.md` 列出的 owner、相邻用例和正在整合的 Desktop 改动。
- [ ] 1.2 实现 B v2 的 Service 锚定浮层、显式详情与独立当前应用标记，接入既有详情和命令。添加/更新 `feedback.test.ts` 回归，覆盖宽屏 A/B/C 连续检查、窄屏返回、视口变窄、长名短屏、无 Web/失败/禁用、键盘与退出回焦；浅深主题与中英文实测状态和动作可辨。显式切换、其他详情入口、端口选择、确认与 Operation 恢复用原接口及相邻测试核对。

## 2. 日志和当前上下文（DWUI-005）

- [ ] 2.1 保持日志区在首读、等待、成功及失败时几何稳定，保留旧快照及时间并在原位提供重试；用 `feedback.test.ts` 或 `browser.test.ts` 延迟/503/重试响应测量同一目标的边界并检查错误只在日志区、重试只有原日志 GET。沿用 `diagnostic-read-deadline` 和读反馈的目标/身份检查，覆盖 A 的晚响应不覆盖 B（包括退出或身份切换），不清除诊断与临时清理信息。
- [ ] 2.2 扩展真实 Desktop Chromium 回归，在应用 iframe 内保留可辨状态，同时记录 iframe 节点/文档、导航或根请求数及 Work/Service/端口、Session、草稿和阅读位置。在宽窄视口检查详情打开、跨对象、返回、刷新与关闭，确认无控制写入、页面背景遮罩或重载；对切换和异步边界采样浏览器画面检查是否闪白，与几何结果分项记录。仅用合成数据，不假定用户报告的原环境已覆盖。

## 3. 构建与集成验证

- [ ] 3.1 从整合后源文件执行 `npm run typecheck -w @piwork/desktop-webui`、`make webui-assets`、`make check-generated-ui`、`make build-go`、`make build-cli`，运行 `node scripts/check-ui-language.mjs`、`node scripts/check-webui-boundaries.mjs` 与 `git diff --check`；检查嵌入资源与最终源一致、无无关资产改动。运行受影响的定向 Chromium 与读取契约回归，使用隔离入口和合成数据核对托管与 CLI 同版选择器可达。
- [ ] 3.2 核对 B v2 与两个规格增量的完成情况，运行 `openspec validate task-3a55f0448e4d --type change --strict --no-interactive`；在本变更记录实际改动边界、画面与 DOM/网络分别验证的结果、失败与未测环境。保留必要证据；临时原始日志和截图放 `dist/`，不把未复现原报告写成根因已证实。

## 验收证据

- **浮层几何**：Linux headless Chromium 140 合成 Work，1280×720 基线首读等待时约 440×625，日志到达后约 440×540；B v2 对照中同一详情从等待到成功、503 和重试均为 700×625（左 12、上 87）。390×420 的 B v2 列表与详情均为 360×281（左 12、上 131），无整页横向滚动。样本包含英文浅色、中文深色、长名称、禁用及无 Web 入口。
- **背景画面**：沿用基线和 B v2 已采集的 CDP 样本。B v2 宽 47 帧、窄 13 帧，整帧近白占比最高分别为 77.89% 和 81.74%，没有样本超过 90%，未观察到整屏闪白。此项与浮层尺寸、iframe DOM/网络分别核对；未覆盖原报告的安装、浏览器与应用，不推断闪白原因或声称已修复。
- **iframe DOM/网络**：B v2 对照保留 A 原节点、window、文档与文档内标记；仅 1 次初始 iframe 根请求和入口导航，0 次主 frame 导航、0 次 Service 控制写入。合成场景保留 Work、应用、对话和草稿选区。原报告的 iframe 重载未复现。原始记录位于忽略目录 `dist/service-picker-baseline/` 与 `dist/service-picker-v2/`。
