# Design

## Context

参见 `proposal.md` 的 Why。当前实现（`apps/desktop-webui/src/app.ts`）：

```ts
workspaceTipTarget(event)      // 命中 [data-ui-tip]，排除菜单已展开的目标
placeWorkspaceTip(target)      // 计算 --works-tip-x / --works-tip-y
repositionWorkspaceTip()       // resize / scroll 时重算
```

气泡本体是 `apps/desktop-webui/public/workspace-directory.css` 里的 `[data-ui-tip]::after`：`position: fixed`，坐标取自 `--works-tip-x/y`，可见性由 `:hover, :focus-visible` 与菜单展开态决定，`pointer-events: none`。

`placeWorkspaceTip` 的候选位来自容器：`.works-band-tools` 左缘、`.works-toolbar .actions` 左缘、`.work-row` 内动作组左缘、`.topbar-works .topbar-right` 左缘，再加四个以 trigger 为准的兜底位；每个候选按"是否被夹紧 + 与全页所有 `button, a[href], input, textarea, select` 的重叠面积"打分，取代价最小者。因此越是"别盖住控件"，提示越会被推向容器外侧，最终离触发控件 300ms 以上距离。

约束：

- 工具带由 `app.ts` 的模板字符串生成，行内动作与顶栏入口由 React 组件（`works-layout.tsx`、`command-menu.tsx`、`account-menu.tsx`）渲染，两者都用同一套 `data-ui-tip` + CSS 气泡。
- 同页还有两套独立提示：`.works-connection-check` 自己的上方绝对定位气泡，以及 Chat `.message-submission` 的状态提示，各有各的定位，不在本次范围。
- 现有回归 `apps/desktop-webui/test/works-chrome.test.ts` 断言"提示不与页面上任何可操作控件相邻重叠"，只覆盖行菜单，正是把实现逼向远离定位的断言。

## Goals / Non-Goals

**Goals**

- 用一条可预测、可测的定位规则替换现有打分启发式：提示属于触发控件，位置由控件矩形唯一决定。
- 保持现有触发时机、可见性、可访问名称与 `pointer-events` 语义不变。
- 让定向回归能区分"紧跟控件"和"被推到别处"。

**Non-Goals**

- 不迁移到共享 React Tooltip 或 portal 方案，不改工具带模板结构。
- 不改气泡的尺寸、颜色、边框、层级、最大宽度与换行规则。
- 不统一 Core 诊断浮层气泡与 Chat 状态提示的定位。

## Decisions

### 1. 保留 `data-ui-tip` + CSS 伪元素，只重写定位函数

工具带是模板字符串，行内与顶栏是 React；两者已共享同一套 `data-ui-tip` 与 CSS 气泡。换成组件（portal + 定位库）要同时改模板拼装、React 组件与 CSS，并把可访问名称来源拆成两套，收益只在"更规范"，而缺陷本身是候选位选择。

- 备选：把三处都改成 `ui/primitives/tooltip.tsx`。否决：该组件用 `absolute bottom-full left-1/2` 定位，没有翻转/夹紧能力，先要扩成定位组件；工具带还得从字符串迁成 React，波及面远超本次缺陷。

### 2. 位置由触发控件矩形 + 组别偏好 + 翻转链唯一决定

```
gap = 6px, inset = 8px
preferredSide(target):
  .works-empty          -> top      空集合动作上方，下方无内容
  .works-toolbar        -> bottom   工具带下方（原型已选）
  .work-row             -> left     行内动作贴左侧
  .topbar-works         -> left     顶栏图标贴左侧
  其它                  -> top

flip chain: preferred -> 竖直/水平反向 -> 另一轴 -> 夹紧
  bottom: 下方放不下 -> top    -> 仍然放不下 -> left/right -> clamp
  top:    上方放不下 -> bottom -> 同上
  left:   左侧放不下 -> right  -> 仍然放不下 -> bottom/top -> clamp
  right:  右侧放不下 -> left   -> 同上

坐标：
  bottom/top: x = clamp(cx - w/2, inset, vw - w - inset)   // 水平居中于控件
  left/right: y = clamp(cy - h/2, inset, vh - h - inset)   // 垂直居中于控件
```

水平/垂直方向的坐标都只做"视口边距夹紧"，不再为避让无关控件整体平移：居中后若被夹紧，提示仍贴着控件，只是退化为与该侧视口边对齐。

- 备选：跟随指针位置。否决：键盘 focus 场景没有指针，且提示与控件的关系更弱。
- 备选：只允许"上方"，永不翻转。否决：360 宽、短视口与行内首行会直接把提示推出视口。

### 3. 去掉全页控件扫描

删除 `document.querySelectorAll('button, a[href], input, textarea, select')` 的重叠代价计算。规格改为"紧邻触发控件、必要时翻转"，因此"是否压住无关控件"不再是约束，提示也就无需为它移动。

### 4. 尺寸仍取自伪元素的实际布局

继续用 `getComputedStyle(target, '::after')` 的 `width/height`（已实测可用，长标签换行后的尺寸也随之正确），据此算坐标。若某次测量为 0 则不写坐标、保留 CSS 默认值，避免在未布局时把提示写到 8px/8px。

### 5. 回归改为度量"与触发控件的关系"

`works-chrome.test.ts` 的 `hint()` 改为返回：伪元素矩形、触发控件矩形、四边间隙、中心偏移、是否越界、是否与自身重叠。断言：

```
gap            <= 7px          // 6px 间隙的容差
selfOverlap    === false
withinViewport === true
|centreOffset| <= 1 或该轴已被视口夹紧
```

覆盖工具带（视图切换、刷新、导入、新建）、行内（打开、快捷动作、更多菜单）、顶栏（Core、更多）与空集合动作，在 1440 与 360、中英文、浅深主题下各跑一遍。

## Risks / Trade-offs

- [工具带提示在下方会压住列表列头] → 已按原型评审选定；列头是静态标签，提示为瞬态且不接收指针，代价低于提示远离控件。
- [行内提示贴左侧会压住同行的状态文字] → 同行文字仍是可读的静态内容，且提示与图标相接后关系明确；需要完全避开时用户移开指针即可。
- [长标签在窄屏旁侧放不下] → 翻转链退到另一轴，最后做视口夹紧；夹紧后可能仍与控件重叠，测试用"是否被夹紧"区分，避免把该退化当成缺陷回归。
- [伪元素尺寸测量依赖布局] → 保留现有的"测不到就不写坐标"的早退，行为与当前一致。
- [滚动/缩放重算是既有行为] → 不改接线；仅重算函数换成新规则。

## Migration Plan

1. 重写 `placeWorkspaceTip` 与方向判定，更新 CSS 注释。
2. 更新定向回归并本地跑通。
3. `npm run build -w @piwork/desktop-webui` 重建产物并同步 Go 嵌入资源，比对 `internal/desktopassets/static` 无漂移后构建宿主程序。
4. 回滚：该改动只涉及单个定位函数与注释，回滚即恢复原函数；无数据、协议或存储变化。
