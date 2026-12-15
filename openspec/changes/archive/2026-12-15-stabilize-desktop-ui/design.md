# Design

## Context

基线为 `304a14d`。A1 任务已有六轮 Desktop 全量 TAP，分别约 39.3、32.8、26.3、20.7、16.6、16.6 分钟。第一轮 38 项都在等同一 Files 定位器，中间三轮的 `feedback` 有相同 52 项失败。最终轮 1,856 项中 1,854 通过、2 跳过，`feedback` 与 `recovery` 顶层用例耗时约 364 秒和 283 秒，合计约占 65%。另一次悬停与图标任务计时约 799 分钟，其中四轮全量累计约 61 分钟。任务还要求逐界面视觉验收。套件累计时间包含与开发并行的运行，无法推算节约的墙钟时间，失败数量也不能当作可删测试数。

目前 `test:browser` 串行跑全部编译后测试，`make test` 单独跑 `private-entry.mjs`，并依赖旧 Console。桌面禁用按钮用 `--control-disabled`，作用域内的 `core-settings.css` 又使用 `--surface-subtle`。只加载基础 CSS 的控件测试看不到第二条规则。现行 DUL-001、DUL-010、DUL-016 仍把历史原型交付和长期行为放在一起。

## Goals / Non-Goals

- 用一次设置字段增补和一次共享状态调整作为验收样例，证明常规功能能直接选用控件，公共修改只在一个来源完成，开发者能明确选测。使用现有功能和临时反例，不为演示新增产品字段。
- 保持当前产品信息架构与交互。涉及新任务入口、风险含义或覆盖关系的产品变化由所属变更决定。无需所有者逐次确认字号、间距、按钮变体或测试组合。
- 不重写渲染框架，不为页面建设配置引擎，不接管第三方 Service 文档，不调整 PiDone 的调度或计费。此次只取消浏览器对旧版本的支持义务。Core 与 CLI 的非 UI 调用、受控格式升级、旧包只读核验及模型供应商兼容能力仍由原契约负责。

## Decisions

### 1. 两种渲染方式共用同一套控件规则

```text
theme.css + shared tokens
             |
             v
shared controls, fields, overlays, layout
             |
             +--> native templates --+
             +--> React / Radix -----+
                                     |
                                     v
                 Desktop / Core Settings / Quick Setup
```

`desktop-ui-language` 决定外观与交互，`ui-language` 复用通用角色。原型只记录所属变化的具体意图。用实际入口、返回、状态和风险代替历史画面编号。历史附件保持原样。现有 `redesign-work-settings` delta 和并行的设置、品牌工作按落地时有效行为合并，不能用旧版截图恢复已退出入口。

| 责任 | 现有位置 | 处理 |
| --- | --- | --- |
| 设计变量 | `apps/ui-shared/tokens.css`、`apps/desktop-webui/src/theme.css` | 每个同义值由一处拥有，浅深主题显式赋值。去掉 Console 默认色及随后为覆盖默认色而写的规则。字体、间距、圆角和状态共用语义变量。 |
| 共享控件 | `form-controls.css`、`controls.css`、`desktop-controls.css`、`src/ui/index.ts` 和现有原生 helper | 按角色合并重复声明。普通、行内、图标、危险、禁用、按下、选中、等待和焦点的默认值及优先关系由控件决定。原生和 React 只绑定相同角色。居中 Dialog、边缘面板、非模态检查器保持各自语义。 |
| 业务页面 | `src/app.ts`、`src/core-settings/{app,quick-setup}.ts`、`public/*.css` | 清理选择器级联、局部颜色、额外描边和尺寸补丁。页面决定位置、列宽、滚动、内容密度和换行。真实特殊热区用具名角色保留，视觉图标大小与可点击区域分开。 |

先从按钮、字段与对话框收敛到菜单、提示、列表及设置行。跨消费者共享结构从现有重复实现提取。单页面的业务编排留在原模块。保留 `copy-static.mjs` 的设置作用域，移除其中重复的控件定义。仅统一变量仍会被页面覆盖，全量迁到 React 又会同时扰动表单、焦点和 iframe。

在 `scripts/check-ui-language.mjs` 扩展已有来源检查，只拦截确定的重复通用状态声明和退役入口，配正反例。布局规则不设整文件白名单。跨入口验证复用 `v6-controls` 与实际设置、首设页面，比较相同条件下的计算样式与可操作性，包含后加载的设置样式。静态匹配不能证明最终层叠。

### 2. 同步切断旧 UI 的消费者

- 先把仍保护当前行为的 Console 用例迁到现行 Desktop 或 Go 契约测试。移除 `apps/console-webui`、`internal/consoleassets`、旧同步脚本及专属预览。联动清理 npm workspace 和锁文件、Makefile、生成物校验、语言/边界检查、相关工作流与打包资产清单。仅从默认测试跳过会留下第二套维护来源。
- `scripts/corefixture` 仍被 Core 集成和本机测试使用。解开它与 `internal/app/run.go` 的 `LegacyAssets` 注入，保留所需监听器与实际 API 夹具，移除纯旧页资源供应。保留 `internal/webapp/core_settings.go` 的 `serveCoreSettings` 和 `internal/consoleapp` 仍被当前管理链使用的处理逻辑。不可按目录名或 `/admin/` 子串整删。
- `internal/webapp/private.go` 退出旧书签跳转，旧页面 GET/HEAD 走未找到路径。规范链接由 `settings-navigation.ts` 产生，`entry.ts` 分派首设。浏览器片段由前端验证。保留根地址、当前 Work 路由、合法对象名编码、返回与前进，以及 `/_desktop/api/core/`、`/_web/api/onboarding` 的实际权限。区分内部表单路径与外部书签。
- `src/adapter.ts` 按 `packages/contracts/src/chat-controls.ts` 的当前聊天契约 5 和独立 `session-history-v1` 能力处理。移除旧模型目录、旧设置写法、`legacy-history-projection.ts` 和整份历史回退，同步 `app.ts`、`thinking-options.ts` 及相关夹具。目录响应自己的版本字段不能当作聊天能力版本。保留当前 `history-v1` 轻量响应、实时来源合并、独立图片、会话管理、取消与发送能力及显式 Thinking profile。未支持、网络错误、权限失败与 Work 暂不可用分别处理，失败只影响依赖该能力的动作。拒绝缺少必要上下文的新提交，保留已有草稿、历史及在途操作身份。

### 3. 让测试证明不同的问题

| 入口（拟定） | 选择与责任 |
| --- | --- |
| `npm run test:unit -w @piwork/desktop-webui` | Node 直接导入状态、投影和 adapter，验证准入、时序、身份、错误、去重与请求。纳入基础测试。 |
| `npm run test:browser -w @piwork/desktop-webui -- settings` | 按实际功能文件选择，可同时给出多个范围。共享控件、导航与业务用例可独立运行。未知选择或零匹配报错，输出真实选择。 |
| `npm run test:browser -w @piwork/desktop-webui` | 无参数运行全部 Desktop 浏览器用例。稳定候选结合基础测试、私有入口和对应真实 Core 专项完成整体验收。各入口明确已覆盖部分，避免套件嵌套再跑。 |

沿用 Node Test、TypeScript 和 Playwright。按文件职责组织测试，用小型显式文件选择或目录规则，核对源清单无遗漏、无重复、无陈旧编译文件。保留独立真实 Core 入口。无需持久缓存、自动依赖分析或通用调度器。

- `feedback`、`recovery` 按业务拆出可定向的组。与 `final-acceptance` 共用实际打开 Works、Files、Chat、Settings 的操作。导航自身用例验证真实用户路径，其他场景按合法入口直接准备目标状态。公共前提失败时停止重复等待，明确标出受阻组，不能把未执行项算通过。
- 对每项准备删除的测试核对其独有失败信号。退役行为删除，同一风险的重复断言并入一处，状态排列下沉，真实浏览器保留几何、键盘、焦点、输入法、离开保护及实际请求接线。用可控响应或时钟替代固定睡眠，保留真实超时边界。直接测试真实模块，退出正则截取 `app.js` 与 VM 注入。
- 局部改动只测模块与直接消费者。共享控件变更覆盖实际宿主和差异状态。导航变化先跑入口，再跑受影响路径。纯 Core 内部改动无 UI 契约影响时不派生浏览器任务。修复后先复测失败与受阻路径，输入未变不重复已有通过的全量。任何新增失败保留原记录。
- 以相同环境、同等覆盖口径对照基线。分别记录构建、逻辑、浏览器、真实集成耗时，测试总数、失败、超时与跳过。拆分前后比较逻辑加浏览器总耗时和同一局部操作的耗时，避免靠挪动文件获得提速。局部浏览器 2 分钟、全套 Desktop 5 分钟仅用于本轮评估。未达时说明热点及真实差距，不以删保护或反复抽样达标。

## Risks / Trade-offs

- 旧页面曾承载有效的权限和首设测试 → 用当前入口先证明同一风险，保留拒绝越权和危险操作确认，再删除旧页。
- 旧固定 Agent 上部分操作会不可用 → 受影响操作说明缺失能力，保留安全退出及只读核对路径。不得用重发、升级或清空数据来恢复。
- 集中测试遗漏页面特例 → 同一角色用共享用例，保留真实作用域、窄屏与不同渲染路径的代表性用例。语言、主题、视口及动效只在存在交互风险时交叉。
- 并行任务更改同一资源 → apply 开始时核对当前 delta 和嵌入输入，按职责整合。验收只认最终候选的资源和宿主。

## Migration Plan

按任务清单先固定验证范围，再切断旧 UI、拆分回归、统一控件、接入日常检查，最后验证稳定候选。每个可回退批次同步对应测试、锁文件与嵌入资源。必要时整体回退相应源码和同版生成物，重建 Core/CLI。无双轨开关、数据迁移或外部部署。
