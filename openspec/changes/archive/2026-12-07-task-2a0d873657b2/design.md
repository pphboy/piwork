# Design

## Context

Desktop 的 `src/entry.ts` 根据托管身份与路径装配首设或工作台；日常 Core Settings 在 Works 上方装配，当前通过 `loadSettingsStyles()` 等待作用域样式并提供失败恢复。`src/app.ts` 使用模板与 `reconcileHTML`，同一 Service iframe 及其祖先、活动输入和滚动位置受既有连续性保护。Core 设置有独立表示层，但其状态及管理 API 有明确所有者。沿用 `webui-module-boundaries`、`desktop-ui-language` 及当前完成的 Work Settings 设计，不把旧夹具的 CSS 或测试作为生产所有者。

## Goals / Non-Goals

- 用一个公开基础控件入口和一套常驻主题角色服务真实生产页面；组件只负责呈现与控件交互。按批验证 DOM 所有权及既有行为，再删除被替代实现。
- 不全量重写工作台渲染器，不改业务所有权、数据流、语言状态或页面信息架构。不建全局 React store、兼容控制器、主题编辑器、产品内组件展示页；不迁移 v1 Console 或用户的 Service UI。

## Decisions

### 1. 明确 DOM 所有权，先验证一个真实入口

```text
Hosted / CLI Desktop entry
  ├─ Works / Work（Services、Chat、Files、Work Settings） ─┐
  └─ Hosted Core Setup / Core Settings                   ├─ src/ui/index.ts
       只读展示模型 + 具名操作调用原所有者                │   ├─ primitives/*.tsx
       保留有独立语义的 Popover 与非模态观察              ┘   └─ cn.ts

Tailwind 全局 CSS → dist/public/style.css → Go embed → 同源 URL
Core Settings 局部布局 CSS → 原样式加载及恢复入口
```

业务代码通过 `ui/index.ts` 消费公共类型及控件，原语之间直接使用内部依赖，不反向经公开 barrel 导入自身，也不导入业务功能。窄接缝负责 React 根的创建、更新和清理；现有 reconcile 不写 React 管理的子树，React 不移动计算规则要求保留的 iframe 或祖先。按持久身份更新控件，不因整体渲染而重建活动表单、重置光标或阻断输入法。既有原生监听与 React 事件在每个消费者只有一个动作入口；迁移中的接缝不拥有第二份草稿、权限、写锁或路由。不采用并行 UI 系统或统一接管全部 `#app`：现有状态所有权和 iframe 连续性不需要重写，整树替换会破坏这两者或把回归集中到最后。

先在现有 Work/Service 工作区替换一个真实命令菜单，验证 Tab/Escape、外部目标动作只执行一次、焦点移交、同一 iframe 及其祖先始终连接、相同 iframe 文档/load 次数与 Chat 草稿不变。失败先修正或回退接缝，不扩大到其他页面。下一步在真实编辑或危险确认窗验证 Dialog 的打开、阻挡、取消、异步禁用与关闭；两个验证都需通过后才展开批量改造。

### 2. 基础控件与弹层最小共用

| 组件 | 实施边界 |
| --- | --- |
| Button | CVA 管理 `primary`、`secondary`、`outline`、`ghost`、`destructive`、`link` 与 `sm`、`md`、`lg`、`icon`。类型化 `loading`/`disabled`、前后图标、`className`；保留访问名称和几何。原生提交显式选用 `type="submit"`，其他动作默认非提交；Slot 组合时保留链接/按钮语义，不让禁用或加载链接、键盘及表单隐式提交绕过真正的动作守卫。 |
| Dialog / Sheet | 共用 Radix Dialog 基础、关闭控制及层级；Sheet 提供左、右、上、下四向类型选项。受控开关由现有所有者批准，按所属对象选择模态或非模态，Export/进度观察不得变成阻断确认。优化布局不改变阻断规则。 |
| Dropdown Menu | Radix Dropdown 支持普通项、checkbox、radio、子菜单、分隔、快捷键文本及禁用项。保留命令菜单非模态、翻转/避让和既有二级语言单选；快捷键文本不注册业务按键。明确处理 Radix 默认 focus / pointer 行为与现行契约的差异。 |
| Select / Input / Textarea / Checkbox / Switch | 原生 select 优先、原生表单字段和 label/name/ref 语义保留（包含单选、文件输入，以及受控或非受控值所需的既有行为）；Switch 可用原生复选实现，只有开/关设置使用该语义。独立的 Service、模型、Session 选择仍是原有值选择 Popover，不强塞给命令菜单。 |
| Tooltip / Badge / Avatar / Separator | Tooltip 只作文案解释，支持悬停、键盘焦点及可关闭行为，不新增交互目标；Badge 保留状态文本；Avatar 保留失败回退与账号名称；Separator 区分装饰与需要表达分组的实例。 |

使用一个 `cn(...inputs)` 实现 `twMerge(clsx(inputs))`。保留单个操作的既有准入及重复提交保护，不将 Radix 回调或 Button loading 视作业务锁。模态 Tab/Shift+Tab 循环，Escape 按现行保护处理；关闭焦点只返合法目标。非模态菜单/选择无陷阱，外部指针按下、抬起均在外侧才允许白名单关闭，拖选不触发关闭且点击原目标无需第二次。显式关闭、身份变化、快速重开使用现有当前对象归属，避免延迟旧清理抢焦点。关闭立即释放获准释放的背景，无入场/退场动画、定时退场或隐藏遮罩；不以自制通用弹层框架替代原语。

### 3. CSS 与资源链路

- 一份生产全局 CSS 入口使用 `@import "tailwindcss"`、CSS-first `@theme`（映射运行时值按需用 `@theme inline`）并明确层顺序。现有浅色基线迁入唯一生产来源；用 `prefers-color-scheme` 提供深色覆盖，无 React 主题状态、存储或 JS 主题脚本。画布、表面、分隔、边框、前景、强调、焦点、选中、反馈统一语义角色，字阶以约 14px 为基准；间距、圆角、阴影、图层复用。控制 Preflight 与迁移期布局样式的影响；不向 iframe 施加外壳 `color-scheme` 或样式。保持品牌壳样式失败仍可恢复；核心设置 CSS 继续只负责 `body[data-core-setup]` / `#core-settings-dialog` 作用域内的页面布局和原加载恢复，不再定义另一套控件。
- 生产依赖在构建期解析，浏览器只加载 Go 嵌入的自有 ESM/CSS，不访问 CDN、安装 npm 包或运行 Node。以当前应用 workspace 构建为单一入口，把 TS/TSX 类型检查和浏览器依赖打包分开。优先验证用构建期 esbuild 打包 UI 运行时及 JSX 依赖为本地 ESM，保留无需打包的现有领域模块和直接测试路径；Tailwind CSS 由 4.x 构建工具编译。继续使用现有复制、boot/watchdog 生成和嵌入流程。输出仍保留现有 `/style.css`、`/desktop/core-settings.css`、`/desktop/browser/...` URL；入口、延迟模块及必要共享模块命名符合 `internal/localweb` 允许的路径格式。若打包拆块，所有路径同源且可确定重建，不扩大资产路由或 CSP。测试需能直接导入共享 TS/TSX 实际实现，不为兼容旧源码正则保留并行生产代码。
- 在 `scripts/build-cli.mjs` 让 CLI 复用同一 workspace 资产入口（当前手动编排 tsc/复制/同步），并核对 Desktop 源文件、配置、脚本、锁文件及实际共享输入的 hash 范围。`scripts/check-generated.mjs`、`scripts/sync-desktop-assets.mjs`、`Makefile`、`Dockerfile.core` 和活跃验证入口按影响同步，保留 Docker 当前 workspace `npm ci --ignore-scripts` 路径和最终 Go-only 镜像。验证从空构建目录生成一致输出，不留下已删除模块。
- 锁定直接依赖、类型包和实际构建/lint 工具版本。先验证 Node 24、TypeScript 7.0.2、Docker 锁安装路径下的兼容性（尤其 JSX 类型和 ESLint TS/TSX 解析器）；没有证据不替换整个 TS 工具链。新增限定新/迁移 TS/TSX 的 ESLint 入口，现有边界检查纳入 TSX 并以非法依赖夹具验证。测试开发工具不打入浏览器或宿主运行时。

## Risks / Trade-offs

- iframe 节点对象即使相同，脱离文档/重新挂载也可能重载 → 真实浏览器同时断言祖先连接、文档标识、load 事件与内容连续性，覆盖后台刷新、布局、浮层和系统配色变化。
- Radix 默认的焦点恢复、外侧关闭和滚动锁不等同于现有约定 → 用当前 CSP 的同源入口验证（无新增 CSP violation，不加 `unsafe-inline`），在受控接缝保留必要策略；打开后立即切换或关闭不遗留遮罩、阻断背景或夺走新焦点。
- Tailwind 层序、动态 class 扫描和暗色状态容易在打包后才失效 → 使用可扫描的显式变体和可复现 CSS；以生成资源检查真实按钮、原生表单、层级和对比度，不靠独立样板通过。比较同一环境的包体积/请求变化，记录新增依赖代价，不设无来源阈值。
- 同仓发布路径和旧夹具有共享输入 → 按实际生产/夹具引用验查；保留仍由 Console/夹具使用的代码与资源。不要为资源装载或断言改动放宽原有 CSP 和安全边界。

## Migration Plan

1. 从同一基线记下消费者、状态所有者、锁版本与能运行的检查；先贯通一个实际菜单和一个实际 Dialog 的边界验证。
2. 完成全局样式、构建、公共原语及直接契约验证。迁移 Works/账号及 Work 基础外壳，然后按 Services/Chat/Files、Work Settings、Core 首设/日常设置分批迁移；每批运行对应回归并避免留下双事件处理。
3. 在所有生产消费者迁入之后删除已被替代的生产 helper、规则、叠层逻辑及过渡接缝。核对静态和动态引用、生成目录以及旧夹具；不用删除行数或文件数代替生产复用证据。
4. 最终使用同一候选验证主机和浏览器。回退按验证边界随源码提交、锁文件和生成资源一起回退；无数据迁移、运行时开关或跨版本双栈。
