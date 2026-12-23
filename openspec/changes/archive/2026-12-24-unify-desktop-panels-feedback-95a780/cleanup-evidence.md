# 退役通知后的受影响测试（2.3 / 4.2 / 4.4 的测试部分）

仅改 `apps/desktop-webui/test/` 中分配的文件，不修改产品源码、任务勾选、主规格或 Go 嵌入树。测试使用本工作树 `d663cd79307b` 上含未提交改动的 Desktop 源码，在 `dist/cleanup-tests-nWUXjr/apps/desktop-webui/` 单独编译并运行；Node v24.2.0，Playwright Chromium，无真实 Core/Agent 数据。

- `chat-submission-feedback.test.ts`：保留原提交键、Work/Session/Run 归属及完整接受回执检查；验证确认原提交只释放所属锁，切换身份后的晚到核对不能释放同键新锁。
- `operation-feedback.test.ts`：删除无消费者的通知注册表与播报投影断言；保留现用 Import 读回的原任务/Work/身份/代次匹配、已核实终结结果和两个更新读取回执的要求；验证读回只清原刷新失败、重复处理不再清理，晚到旧核对不解锁。
- `service-read-feedback-adapter.test.ts`：直接检查 adapter 的 403 撤销只保留访问错误、503 保留当前入口、相同只读探测去重，原入口经有效探测恢复且无重复创建。`read-feedback.test.ts` 保留上次调整，仅为严格类型检查显式确认测试节点存在。
- `recovery-settings.test.ts`：Brain 包原 Apply 迁至 `#task-inspector`；验证不叠加弹窗、失败原因、披露完整原 ID、原路径每次只发一个 GET、终结结果不出现暂停/继续。保留关闭后回包详情/原入口焦点、原请求和零写断言。
- `private-entry.mjs`：改等 Runtime 默认模型所在原行的已确认值及实际可再操作状态，保留 360px、请求次数、回读和草稿断言。`chat-controls-real-core.mjs` 不再寻找或关闭退役通知，直接点击原 Run 详情。

## 执行结果

- 隔离目录 `tsc -p tsconfig.json`、`node scripts/build-browser.mjs`、`node scripts/copy-static.mjs`、`tailwindcss -i src/theme.css -o dist/public/style.css`、`tsc -p tsconfig.test.json` 通过；未调用 Go 嵌入同步。
- 隔离目录 `node --test dist/test/{chat-submission-feedback,operation-feedback,service-read-feedback-adapter,read-feedback}.test.js`：41/41 通过。
- 隔离目录 `node scripts/run-tests.mjs browser recovery-settings`：Work、Settings 导航前提各通过；该文件 5/6 通过。失败用例在返回前已确认原失败、完整 ID、两次精确 GET（打开、显式核对）及无暂停/继续控件；关闭右栏后原包详情未恢复，停在 `originalApply.toBeFocused()`。因此该用例后半段未执行，不计零写及包请求返回已通过。
- 两个 `.mjs` 的 `node --check`、本次七个测试文件的 `node scripts/check-source-style.mjs`、`git diff --check` 通过。本次测试文件没有旧宿主/关闭器或已删除模块的引用。

## 原 Apply 返回修复（2.3 / 3.1 / 4.2）

`apps/desktop-webui/src/app.ts` 原先未保存 `package-detail` 来源；现在通过现有检查器来源保存包、Work 和正文滚动位置，使用点击的原任务按钮作为回焦目标。显式核对携带同一 Work；关闭时沿用身份代次及路由检查，并确认原 Work 未撤权且包仍在其配置中、原详情入口仍可达。若包已移除则留在设置并回焦当前分类，不重开空弹窗；若 Work 被拒绝，右栏消失且 Escape 不会恢复包详情。没有新增业务请求、锁或状态中心。

- 在独立源码快照 `dist/package-task-return.sHiNGw/apps/desktop-webui/`（`d663cd79307b` 上的未提交候选，Node v24.2.0，真实 Playwright Chromium 配合合成 HTTP 响应）执行 `tsc -p tsconfig.json`、`node scripts/build-browser.mjs`、`node scripts/copy-static.mjs`、`tailwindcss -i src/theme.css -o dist/public/style.css` 与 `tsc -p tsconfig.test.json`，均通过。末次源码/测试改动后重编两个 TypeScript 项目；未写 Go 嵌入资产。
- 在同一快照执行 `node scripts/run-tests.mjs browser recovery-settings a1-shared-rail shared-inspector-geometry feedback-operations recovery-requests`：六个导航前提各通过，五个文件共 55/55（`recovery-settings` 7/7，零跳过）。完整日志 `dist/package-task-return.sHiNGw/final-browser.log`。
- `1440×620` 使用关闭按钮、`360×620` 使用 Escape：右栏打开时原包弹窗已移除，宽屏设置仍可操作、窄屏只看右栏；关闭后回原 Apply 按钮，恢复非零滚动位置。保持原失败、原 ID、两次精确 GET、原 Request 只读进出、零写断言；宽屏在任务打开时通过实际配置刷新移除包，窄屏通过合成 403 确认访问撤销后不重开包详情。403 验收范围仅为原右栏和返回路径；同身份 Settings 底页的既有缓存提示未改动。
- 所属三文件 `git diff --check` 及 `recovery-settings.test.ts` 单文件风格通过。整个 `app.ts` 相对 HEAD 的风格检查仍报告其他并行改动中的 12 处单行多语句，本分工未改这些位置。

## 未测

未运行 `private-entry.mjs` 和 `chat-controls-real-core.mjs` 的真实宿主执行（仅语法检查），未运行全量浏览器、真实导出与最终嵌入/宿主构建；隔离浏览器的合成请求不代表上述结果。
