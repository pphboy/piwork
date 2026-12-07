# Tasks

## 1. 同基线与生产接入验证

- [x] 1.1 在实施所用的同一基线提交和等价环境重跑 Desktop/Console 类型、静态、浏览器及可运行的现有业务验证，记录命令、结果、环境阻点和复现项。核对托管/CLI 的消费者和样式来源、DOM 所有权、业务写入及确认入口，记录生产与 v1 夹具分别保留的引用。Phase 0 的两项类型检查、边界检查及 11 个边界测试已通过，不作全套基线证据。
- [x] 1.2 接入最小 React/Radix 构建链，验证 Node 24 与仓库 TypeScript 7.0.2 的 TSX 类型、Docker 的 workspace 锁安装和 `--ignore-scripts` 模式、现有 URL 在 CSP 下加载及生成输出可重建；锁定兼容版本。先迁移 Work/Service 的一个真实命令菜单，补充浏览器检查：键盘进出、外侧一次点击原动作、回焦点、Chat 草稿、同一 Service iframe/祖先连接及同一文档不重载。未通过不得扩迁。
  - 基线 `b08f43f` 的 Desktop 全量重跑为 1,752 通过、3 失败、2 跳过（`dist/verification/baseline-browser-final/run.log`）；失败为共享 Pending 容器及其 Shell 子项、设置编辑器编码预算。此前基线 Console 为 291 通过、1 失败，真实 Core 失败，首设入口和维护检查通过。旧基线运行结果不等同于候选结果。
- [x] 1.3 在一个实际编辑或危险确认流程中验证受控 Dialog、焦点循环、Escape/取消、外侧不误关、提交保护与即时释放背景；用请求计数及输入证据验证，快速切换和旧结果不覆盖新弹层。未通过先修正或回退接缝。

## 2. 组件、主题和单一生产构建

- [x] 2.1 完成 `src/ui/index.ts`、`ui/primitives/` 和 `cn.ts`，实现设计中的 Button、Dialog、四向 Sheet、Dropdown Menu、原生优先 Select、Input、Textarea、Checkbox、Switch、Tooltip、Badge、Avatar、Separator。直接导入实际实现验证公开类型，补充浏览器契约覆盖按钮变体/尺寸/图标、加载/禁用（含 Slot）、四方向、菜单子项/复选/单选、键盘和表单语义；无真实方向消费者的覆盖留在测试，不添加产品入口。
- [x] 2.2 生成唯一生产全局 Tailwind CSS 4.x，采用 CSS-first `@theme` 和运行时语义变量，保留浅色与页面局部布局，实现系统深色。在已迁真实控件验证状态、文字对比、焦点和宽窄布局；同时验证 Preflight、作用域 CSS、原生控件及 Service iframe 无全局样式串扰（DUL-007、UIL-011）。
- [x] 2.3 完成统一 workspace 构建入口及静态复制/同步；接齐 CLI 输入 hash、Core 镜像构建、生成校验及构建验证入口。用空 `dist` 重建生产资源，确认启动 shell、watchdog、原路径、同源加载、CSP/样式失败恢复兼容；检查 `make check-generated-ui` 和相关资产/构建脚本测试。v1 Console 独立构建和资源生成不依赖新生产控件。
- [x] 2.4 增加新/迁移 TS/TSX 的 ESLint 命令和构建验证接入，`tsconfig{,.test}.json` 与依赖扫描覆盖 TSX；用合成负例证明 `check-webui-boundaries` 拦截 UI 反向依赖、循环及绕过公开入口（WMB-002、WMB-004）。不排除实际生产实现，也不扩大为全仓 lint 重排。

## 3. 迁移真实页面并逐批验收

- [x] 3.1 Works、账号及 Work 行/头部复用公共控件。验证长名称、搜索、List/Grid、创建、生命周期、导入和导出，原对象作用域、无重复提交、菜单二级语言、确认及关闭焦点保持；Export 非模态且仍可操作背景。
  - 本批仅复用创建/导入/搜索及 Export 的共享呈现；原生 reconciler 和 ExportFlows 保留状态与事件所有权，非模态容器不变。来源为 `app.ts` 的 Works/弹层和 `export-panel.ts`，消费者为 Desktop 及其嵌入资源；执行类型、构建、生成检查及相应浏览器回归。恢复横幅后来改用公共账号菜单，保留独立回焦锚点。
- [x] 3.2 Services 与 Chat 的生产控件迁入同一基础，保留原有值选择 Popover、读写准入与 App shell 布局。回归 iframe 顺序与身份/授权保护、同一 Service Header 唯一 Show/Hide Chat、窄屏恢复、Session、布局后的草稿/选区、IME 与 Enter/Shift+Enter、独立停止/Stop and send、设置与未知提交锁（DUL-COMPOSER-001、DWUI-002）。
- [x] 3.3 Files 迁移按钮、输入、复选与对应弹层样式；回归文件与菜单作用域、触控/键盘命中、预览失败、文件编辑／版本／未知写入保护、脏离开及批量操作不触发行导航或产生额外写入。
- [x] 3.4 Work Settings 迁移各分类真实控件与表单、包详情及确认；用 `redesign-work-settings` 完成项对应的原回归验证跨分类共享草稿、Save 与 Apply 区分、禁止重复写入、快捷键和错误/晚结果下的焦点（DUL-CONSISTENCY-004）。
- [x] 3.5 托管 Core 首设和日常设置迁入生产组件，保留局部布局 CSS、延迟加载与错误重试。用 `apps/desktop-webui/test/private-entry.mjs` 及受影响浏览器回归验证首设/设置直达和返回、360px、表单、样式受阻恢复、草稿、原权限和未知结果锁（UIL-002、UIL-SETUP-001）。

## 4. 删除已替代实现并验收整套候选

- [x] 4.1 核对源码、测试、脚本与生成资源的静态/动态引用；删除已迁且无消费者的生产 helper、重复样式、菜单/模态事件和过渡接缝。清单逐项证实删除或保留的消费者；确认同类控件不再有第二生产实现，仍有消费者的 iframe/Popover/领域守卫、公共资产和 v1 Console 夹具不删。
  - 恢复横幅账号入口复用 `ui/account-menu.tsx`，`app.ts` 继续负责身份、动作与 Core 准入，双挂载按各自节点回焦；后续删除无调用方的旧账号 modal 分支、语言子菜单模板、专属样式及 overlay 分类，同步嵌入资源。账号与语言浏览器回归通过。Agent 命令和 Files 行菜单后来也迁入公共 Dropdown；Requests 返回焦点及 Files 行显式 Work/路径均有定向浏览器回归。上传/进度、值选择和只读 inspector 仍有独立消费者，不因菜单迁移删除。
  - Files 行菜单批次：读取 `app.ts` 的 Files 列表、modal 分支、动作分发、reconciler 和公共 `ui/command-menu.tsx`；行菜单改为公共 Dropdown，显式传 Work、路径和 identity，由原 owner 分发动作并回焦行触发器；上传/进度菜单保留原实现。删除行菜单旧 modal 渲染、分发及 overlay 分类，生成资源由 Desktop 构建同步。浏览器覆盖键盘、禁用目录下载、回焦及四种路径操作；该批仅运行定向测试。其后的 `3630908` 已跑全量，见 4.2。
  - 深色局部批次：读取 `theme.css`、Desktop `public/style.css` 的 Service/Chat 和 `public/core-settings.css` 表单/表格，使用现有语义变量映射其主要表面；Core 样式由 `copy-static.mjs` 保留首设及设置 Dialog 作用域。生成资源通过 Desktop 构建同步。旧账号、值选择及原生弹层仍由 `app.ts` 消费，本批未删除 helper/CSS；未完成全量消费者清点。1440/360 系统颜色切换检查覆盖实际 Service/Chat 的草稿和 iframe 节点/祖先/请求次数，以及真实 Core 首设输入和设置表面；未涵盖全部页面与视觉对比。
- [x] 4.2 在同一候选按影响运行锁安装、TypeScript、ESLint、`make build`、`make build-cli`、`make check-generated-ui`、`make check-maintenance`、`make test`、Desktop 与 Console 浏览器套件及托管/CLI 嵌入资产与真实 Core 的相关回归，验证 Docker Core 构建兼容。用相同环境/命令分辨候选回归与基线问题；工具链、Docker 或真实用例未能运行时列明实际阻点，不用替代检查冒充。
  - 中间候选 `3630908`：严格 OpenSpec、生成资源、CLI 构建、控件契约和定向 Chromium 通过；同快照隔离 `npm ci --ignore-scripts`、`make test`、Console 浏览器（292 项）和两端真实 Core 通过。Desktop 全量 1,752 通过、2 失败、2 跳过；两项失败分别为语言子菜单逐级 Escape 的旧断言及快速重开后旧回焦夺走 Service 菜单焦点。修正后语言文件 12 项及原焦点场景连续 20 次通过；尚非最终全量证据。
  - 汇合候选 `83a8a7d`：生成校验、CLI 构建、边界维护、控件契约、Stop 真实行为、语言、主题矩阵和 Go 托管首设/日常样式阻断与重试通过（`check-c279ff1a2ca4`）。Desktop 全量 1,755 通过、0 失败、2 跳过（真实 Engine 专项与原生 X11 拖放）。同快照锁安装、`make test`、Console 浏览器 292、Console 真实 Core 9 通过；Desktop 真实 Core 在全屏断言超时，后续场景未运行；同快照 Core 镜像成功构建，未推送或启动候选镜像。
- [x] 4.3 浏览器整体验收在浅/深偏好与 1440px/360px 覆盖实际 Works、Services/Chat、Files、Work Settings、Core 首设/日常设置，包含系统偏好运行中切换、文字/焦点对比、排版和层级、普通/减少动态效果、Tab/Shift+Tab、Escape、方向键/Home/End、子菜单、外侧按下/抬起、快速重开、禁用/加载防重复、合法回焦点、草稿及 iframe 稳定。区分浏览器实测、合成边界与真实 Core 证据。
- [x] 4.4 交付汇报列出实际架构/目录树、直接依赖锁定版本、组件与迁移模块、删除项及保留理由、同基线包体积/请求变化、已通过/失败/跳过与未解决项。实际验收引用归本 OpenSpec 变更，临时输出放忽略的 `dist/`；运行 `openspec validate <change> --type change --strict --no-interactive` 和 `git diff --check`。

### 冻结候选的验收索引（`c9ea3c76267b5e6de0d3567a9bf2bbae5e5ece57`）

- 生产结构：`apps/desktop-webui/src/theme.css` → `public/style.css` 生成；`src/ui/{index.ts,cn.ts,account-menu.tsx,command-menu.tsx,stop-confirmation.tsx,works-layout.tsx,primitives/{button,controls,dialog,dropdown,tooltip}.tsx}` → `browser/ui/index.js`，两处生成物由 `internal/desktopassets` 嵌入。`controls.tsx` 含原生 Select/Input/Textarea/Checkbox/Switch 及 Badge/Avatar/Separator；`dialog.tsx` 含 Dialog/Sheet。业务模板继续使用共享控件配方或窄挂载，不接管领域状态。
- `package-lock.json` 直接锁版本：React / React DOM 19.2.4；Radix Dialog 1.3.3、Dropdown Menu 2.2.3、Slot 1.5.2；CVA 0.7.1、clsx 2.1.1、tailwind-merge 3.7.3、marked 18.0.11；Tailwind 及 CLI 4.3.5、esbuild 0.28.2、React 类型 19.3.3 / DOM 类型 19.3.0、ESLint 9.39.4、Babel ESLint parser 7.29.17、JSX syntax plugin 7.29.17、TS syntax plugin 7.29.17、Playwright test 1.55.1；contracts 为 workspace 0.1.0。
- 删除的生产片段：Work 行/Header、Service、Agent、Files 行及账号旧命令菜单渲染/事件/无效 overlay 类型，Core Library 旧菜单 DOM/键盘分发及专属 CSS，`.work-menu-task` 孤儿样式与 Core 通用字段的重复外观。动作 ID、对象身份、焦点锚点继续有动态消费者。保留 Work Settings 原生 Skill 子菜单、值选择 Popover、上传/进度、inspector、非模态 Export、Delete Work/Files 与包详情的原生 dialog 和领域确认；Stop Work 使用共享 Radix Dialog。Core 专属 CSS 保留页面布局、上传 file、复选框和代码编辑器几何；普通字段均用共享配方。Console 仅为拼接共享资源及验证实际产物调整接线。
- `check-9428a83efe4c`：OpenSpec、生成一致性、边界、CLI、TypeScript/ESLint、构建脚本、公共控件 Chromium 契约、页面矩阵和语言/Export 20 项通过。生产资产＋合成 API 的浅深、1440/360、即时切色检查覆盖 Works List/Grid/长名搜索、Files 合法焦点及编辑器对比、Work Settings 选择与草稿；真实浏览器还验证 Service/Chat 草稿和原 iframe/祖先/文档不重载，外壳深色不覆盖 Service 应用。Stop 点按/拖动、快速重开及旧结果、账号/语言菜单和键盘回焦使用 `recovery.test.ts`、`language-switch.test.ts` 与共享控件契约的独立用例，不称为每页每操作全笛卡尔积。
- 同一候选真实 Go `private-entry.mjs`：首设、Core Settings 直达和返回、模型/Library 共享原生字段（两主题 14px）、全局 CSS watchdog 与作用域样式延迟/故障/键盘 Retry 恢复，通过且保持同源 CSP。Work Settings 浏览器证据包括 `feedback.test.ts` 的 D22 方向键/Home/End/Escape、D14/D16 保存/应用与移除风险入口、草稿/未知结果/晚结果与延迟焦点；未对另属 Core Library 的 Ctrl/Meta+S 增加专项按键测试。
- 构建与指标：`dist/verification/final-c9ea/{build-regression,docker-metrics}`。同 SHA `npm ci --ignore-scripts`、`make test`（含构建）、生成校验、Console 浏览器 292/292、Console 真实 Core 9/9 和 Docker Core 构建全部通过。镜像 ID `sha256:cf525bf6a06944fc48a7a2ab7208a818ce2b658e7068459bad95c981daaf4f48`，未运行或推送；构建 npm 审计报告 1 项 critical，未以本次变更调查或修复。
- 与 `b08f43fb995f3a554403e850d287b9f14ed7542e` 同口径：Works 72 → 73 请求、2,324,351 → 2,696,495 B 原始、1,042,618 → 1,152,818 B 逐文件 gzip（+110,200 B）；随后 Settings 29 → 29、624,128 → 623,758 B、152,323 → 152,509 B。新增 `browser/ui/index.js` 340,870 B 原始／108,047 B gzip。计重复/缓存命中，不计 API，不是网络实传，Settings 非独立冷启动。
- Desktop 全量（`dist/verification/final-c9ea/desktop/final.log`，退出 0）：备齐 `contracts` 和 Console 静态输出，隔离 Chromium 和同 SHA CLI，`node --test --test-reporter=tap --test-timeout=120000 --test-concurrency=3 dist/test/*.test.js`，1,755 通过、0 失败、2 跳过（真实 Engine 专项未显式启用、无隔离 X11/文件管理器）。首次同 SHA 全量 1,752 通过、3 失败（含缺 Console 资产的父/子项及 Service 场景）、2 跳过；三项均在完整重跑通过，不掩盖首轮结果。真实 Core 单列。
- 真实 Docker（`dist/verification/final-c9ea/real-core/run.log`，退出 1）：全屏、文件交付、停止/启动、单次浏览器导出和导入后的显式 Start/202 已执行；`test/real-core.mjs:948` 等导入 Work Ready 超时，Core `service-storage` 报错。后续恢复 Service/Session/文件链接、继续会话、响应式/删除、第二 Core 离线导入未执行。`b08f43f` 与 `b0525bd` 也在同阶段失败；仅 `b0525bd` 的独立诊断把该轮 `NetworkCreate` 失败精确关联到 Docker 默认地址池耗尽，不代替本轮底层证据。专项只清理自己的安装，容器、网络、卷均为零，无 daemon 配置变化。
