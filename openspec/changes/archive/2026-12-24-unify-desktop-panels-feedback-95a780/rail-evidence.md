# Desktop 紧凑任务右栏：入口与验证

对应 1.1 的三类入口、2.1 的右栏部分和 3.1–3.3。本文记录基线 `d663cd79307b5d07790a85bf7ada34d229e2a8b1` 上的候选工作区与 Chromium 夹具事实；不作为双宿主或真实 Docker 验收结论。

## 生产入口、原状态和去处

| 入口族 | 主入口与动态入口 | 状态来源、反馈与安全去处 |
| --- | --- | --- |
| Work 操作记录与原任务 | Works 列表行 / Work 页头菜单 → Work 信息 → 操作记录或查找 Work 任务；所属 Work 菜单的当前任务、Work 等待状态的详情/核对入口；Create、Stop、Delete 等受理结果；Service 详情和 Work 设置的相关任务；无可见 Work 的导入、删除、暂未读出的创建任务来自 Works 顶部的待处理任务；启动读取失败通知的详情、查找原任务及集合重试也可到达同一位置。 | `app.ts` 的 `operationListPanel` / `operationDetailPanel` 消费 Desktop Adapter 的 `operationRecords`、已知 Operation、历史终态证据与当前 Work 投影。列表先显示动作、结果、时间；默认全部，当前入口预选当前任务；完整 ID、原始技术细节和复制在详情。核对读原 ID，404/410 只说明无法核实，不改写已知结果；集合读取失败提供重试，不冒充空列表。读回和原任务随身份、路由及 Work 隔离。 |
| Work 导出与旧快照 | Work 行菜单、页头菜单或可导出的 Work 状态页 → 导出；运行中的 Work 须先经原 Stop and export 确认；Work 信息/状态中的原进度入口、Work 信息 → 查找以前的导出、原 Operation → 查看快照、精确快照 ID 查找。 | 原 `ExportFlows`、Adapter 的 Work/Pause/Operation/Snapshot/Download 仍负责准入、进度和原 ID；`export-panel.ts` 渲染敏感包提醒、阶段、核对/暂停/继续、未知、手动下载及旧快照。可以单独发起新导出，不能用旧快照代替当前任务，不能跨 Work 用包。移除 `export-feedback.ts` 浮动投影与旧进度窗；关闭只改变呈现，自动交付以原意图为单位至多一次。 |
| 管理员日志导出 | Desktop 账户菜单 → 导出日志是唯一入口；再次进入先恢复已有意图或归档；同一位置提供原归档核对、同键确认、下载以及明确的新归档动作。普通账户无菜单项，处理动作、恢复和交付还核对管理员身份。 | Adapter 的 `LogExportState` 保留原幂等键/归档 ID、观测态、完整缺口计数、同因合并示例与自动下载状态；`renderLogExportPanel` 在原位置呈现未知、部分结果、过期、失败/中断和可下载状态。保留归档时间、文件名、大小及有效期；归档范围仅采用接受响应或同 ID 的合法详情（是否含 Core 日志、所属 Work 数、范围来源数），不从进度推断；缺失或非法范围不替代最后确认值。处理进度、范围来源数与缺口总数独立，不从示例条数推算总缺口。再次下载走同一归档；已恢复归档不自动交付。移除旧居中模态和专属浮动投影。 |

三类共享 `work-inspector.ts` 的壳与 `app.ts` 的 `TaskInspection`，不是全局任务中心。任务右栏出现时不再叠加 Work 信息、Chat 或另一个检查器；部分已有入口（Import、Service 详情、Works 待处理任务）本身仍用自己的角色和控件，打开原任务时让出显示位置，返回时恢复入口、焦点及阅读位置。Stop、Delete、Import 提交、脏编辑保护和专属 Work 读失败 Alert 不改成右栏；旧快照、导入完成显式 Start、Service 日志恢复不引入自动写入。在 retained Core recovery 下右栏可显示保留状态，失败的受保护业务继续被 Core gate 拦截。本项仅核验两类导出专属投影；全应用浮动宿主与临时避让规则的清理归对应分工。

实现入口：`apps/desktop-webui/src/{app.ts,adapter.ts,export-panel.ts,work-inspector.ts,overlay-role.ts,i18n/app.js}`；样式：`apps/desktop-webui/public/{operation-panels-v6.css,style.css,work-inspector.css}`。

## Chromium 夹具实测

- `feedback-controls`：记录列表、原任务、旧快照与 Work 导出，在 1440×900 和 360×450、中英文、浅/深色矩阵核对右缘、标题区单行 **44 CSS px**，唯一具名关闭/返回，360 px 点击区 **44×44 CSS px**，正文局部滚动、长值不横向溢出，无仅关闭或空底栏。候选截图由测试输出至 `dist/a1/feedback-last-two-final/shots/`。`feedback-log-export` 对日志单独测量 44 px 和 44×44 px、宽屏主目录可见、360×450 单视图、无对应模态和浮动通知。
- `a1-shared-rail`、`feedback-operations`、`feedback-works`、`feedback-lifecycle`、`operations-v6`：宽屏同一 Service iframe 元素及文档、同一栏宽，返回恢复 Chat 草稿与选区；记录筛选/详情、焦点恢复、窄屏搜索让位、长 ID、旧状态重查与 410；切换到 Work B 时晚到的 Work A 响应不打开详情。上述历史复查用例为指定原 ID **两次显式 GET（一次成功、一次 410），0 次写入**，410 前后失败结果保留；跨 Work 的延迟响应测试亦为 0 次写入。暂停只能由原控制动作改变，关闭后暂停仍保留。
- `feedback-export`、`export-presentation`：运行 Work 确认前 **0 次** Export POST；保留敏感提示、Stop 失败不推进、旧快照与当前导出不串包。原导出场景只产生 **1 次** Export POST；隐藏/回看不再创建，原传输 **1 次自动交付**，手动回退仍用原传输。精确旧快照迟到夹具只对原 ID **1 次 GET、0 次写入**；未知准备状态恢复保持 **1 次原有 POST**。`recovery-import` 额外核对原 Import 弹窗的暂停职责和原任务右栏返回：保留 **1 次**原 Import POST，**0 次**错误清理 DELETE。
- `feedback-log-export`：未知受理隐藏/重开仍为 **1 次** POST，仅点显式同键核对后累积 **2 次**，键相同；详情/状态其余请求为 GET。可继续核对已受理任务；34/34 来源、17 缺口、同因合并、暂无样本的计数清晰。只发生 **1 次自动交付 + 1 次手动下载**，URL 相同；复载已过期原归档无额外 POST、无第三次下载。普通身份 **0 次**归档请求。

- 3.3 补验：归档详情中的范围来源数（夹具为 35）与已处理 34/34、17 处缺口分别展示，直接渲染中英文通过；适配器验证先保留受理 scope、同 ID 合法详情可更新（含零值）、缺失/非法 scope 不补值、不同 ID 不能覆盖。失败后关闭并回看时仍显示失败及原归档 ID（**新增 0 次 POST**）；显式核对针对原 ID 发出 GET，显式新导出仅 **新增 1 次 POST**、使用新键。旧 GET 在新 ID 出现后才返回 ready，不覆盖新任务状态、范围或文件，也不会交付旧文件（适配器断言）。

## 执行与边界

- 3.3 补验使用 Node 24.2.0，在 `dist/log-scope-isolated.HQ1Iaz/apps/desktop-webui` 重新编译生产 TS，执行 `build-browser.mjs`、`copy-static.mjs` 与 Tailwind，未同步 Go 嵌入。`node --test dist/test/log-export-adapter.test.js` **7/7**；`node --test --test-concurrency=1 dist/test/export-presentation.test.js dist/test/feedback-log-export.test.js` **14/14**（含 Chromium 1440px／360px、失败回看与延迟回执）。独立目录的定向 TS 配置再次编译三份测试及其依赖后，三文件合跑 **21/21**；增量源代码样式和 `git diff --check` 通过。当时完整测试 TS 编译另有 `test/read-feedback.test.ts(71,18)` 的 TS2532，故未以完整测试构建为通过依据。

- Node 24.2.0，使用工作区本地依赖与 `dist/browser` / `dist/public` 编译资产；`npm run lint -w @piwork/desktop-webui`、`npm run typecheck -w @piwork/desktop-webui`、测试 TypeScript 编译及 `git diff --check` 通过。`node --test dist/test/log-export-adapter.test.js dist/test/export-flow.test.js`（Desktop 目录）**91/91**。先构建契约依赖 `npm run build -w @piwork/contracts` 后，`npm run test:unit -w @piwork/desktop-webui` **925/925**（`/tmp/rail-desktop-unit-clean.log`）。
- Desktop 目录 `node scripts/run-tests.mjs browser a1-shared-rail operations-v6 feedback-export feedback-operations export-presentation feedback-controls feedback-log-export recovery-import feedback-lifecycle feedback-works`：六个导航探针通过，**128/129**；唯一失败为并行时窄屏 Service 日志刷新定位超时。相同候选单独跑 `node scripts/run-tests.mjs browser feedback-controls` 四例与六个探针全通过（日志在本机 `/tmp/rail-browser-pass.log`、`/tmp/rail-controls-final.log`）；新增 410 断言用 `node --test --test-name-pattern='A v2 Work history' dist/test/feedback-works.test.js` 单例通过（`/tmp/rail-missing.log`）。
- 以上是合成 Desktop HTTP/Playwright 结果。`test/browser.test.ts` 的原生入口断言和 `test/{real-core,log-export-real-core}.mjs` 随右栏更新，未执行原生/真实 Core 套件；还需重建 Go 嵌入的 Core/CLI 并在两宿主复验。Standalone、受限 Core 恢复组合、下载实际落盘/真实 Docker 打包、日志归档各后端失败方式、屏幕阅读器和其它浏览器，均不由此证明。`host-validation.md` 的原版截图与双宿主基线不算候选结果；设置/首设及全应用通知清理的验收证据另归对应分工。
