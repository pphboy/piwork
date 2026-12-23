# 5.2 双宿主浏览器与隔离试用

## 运行命令

前置：Linux、Node 24、仓库 npm 依赖、Playwright Chromium、可用的 `unshare -Urnm`、`mount`、`ip`；试用桥接另需 `socat`、`setsid` 和 `/dev/shm`。`PIWORK_TEST_BROWSER_BIN` 可选择已有 Chromium。先在对应版本生成 Desktop 并编译同版 Core/CLI（`make webui-assets && make build-go`；仓库构建需 Go 1.25.5）。默认读取 `dist/go/piwork-{core,cli}`，也可用绝对路径指定 `PIWORK_TEST_NATIVE_CORE` / `PIWORK_TEST_NATIVE_CLI`。若有独立候选的预期构建戳可指定 `PIWORK_TEST_DESKTOP_HASH`；脚本仍比较两端实际返回的嵌入 JS/CSS 代表样本 SHA256。

```sh
export PIDONE_DELIVERY_OUTPUT_DIR="$PWD/dist/panels-host-candidate"
unshare -Urnm bash -ec '
  mount -t tmpfs -o mode=1777,size=256m tmpfs /tmp
  ip link set lo up
  export TMPDIR=/tmp
  exec node apps/desktop-webui/test/work-chrome-hosts.mjs --panels-feedback
'
```

对旧版本用 `--panels-feedback-baseline`、旧版本宿主及独立输出目录。基线模式使用旧表面 DOM 与真实键盘操作（旧浮窗在短窗口可能拦截点击），Chat/Service 连续性通过旧 Run 详情触发；不判定新版的几何、暂停、回看或布局要求。候选模式在三入口使用真实菜单触发，候选核对点是 `#app .work-inspector-header`、具名关闭与对应 `data-action`，不是原型 DOM。脚本截图后断言目录三入口的同一 X/宽度、不叠窗、单行 44px 标题头、360px 热区与无横向溢出；从记录详情返回同筛选及行焦点；原 Work 导出经暂停/核对/继续、查找旧快照与复用原传输；日志归档缺口同因合并、账户回看与再次下载复用原包；另外在 Work canvas 验证 Chat 草稿、选区、阅读位置、栏宽与同一 Service Document（宽屏另实操 Service 输入）。候选重跑若 DOM 契约更名，应按按钮角色与生产入口校准选择器，不放宽业务断言。

受管托管试用入口（遵循环境给出的 HOST/PORT，勿对非试用网络公开）：

```sh
HOST=127.0.0.1 PORT=17891 bash apps/desktop-webui/test/panels-feedback-review.sh
```

从 Works 列表选择带 **Synthetic / 合成** 名称的 Work：第一行更多菜单 → Work 信息 → 操作记录；第二行更多菜单 → 导出 Work，亦可从 Work 信息 → 查找以前的导出并输入 `snapshot-fixture-previous`；管理员账户菜单 → 导出日志。从第一行打开 Work 可进入合成 Chat 与 Notes Service。浏览器系统语言、主题和视口可选；无原型开关。所有 Work、操作、Service、Chat、导出数据均为**合成**。`.work`/`.zip` 响应只用于核对交付路径和同一原对象，并非可导入快照或可解压诊断包。

两宿主的真实 HTML、JS、CSS 和 session/about/core-about 均来自实际编译程序。测试时网关每个浏览器上下文独占，试用为单个托管网关；只有精确匹配的合成操作和只读入口能应答，业务写入不会代理到 Core。CLI 同源资产保留实际宿主 CSP，Service 浏览器夹具只拦截该 CSP 明确允许的 fixture 子域和单一路径。命名空间隔离 Core 7172 和 CLI `/tmp`，宿主使用临时 HOME、XDG 和无 Engine 的私有 socket 路径；试用脚本退出时关闭转发与本次 Core 并删除本次 socket 目录。浏览器矩阵退出关闭上下文、网关与自建宿主，不触碰外部 Core/Docker 或配置目录。

## 已执行：旧版宿主与夹具

- 在忽略目录的独立 checkout `d663cd79307b5d07790a85bf7ada34d229e2a8b1` 使用 Go 1.25.5 `bash scripts/build-go.sh` 实编两宿主；使用该提交已跟踪的嵌入资源，未重生成基线。stamp `0.1.0-dev` / `modified=true`（本地依赖链接）；两端 UI hash 同为 `19a14793e00a0b4e06a6d8ba55d0963f654272a8023ac055637e793b5dc717cf`。程序 SHA256、真实 about/session、代表性的 HTTP 响应字节和每组请求/几何都在下述 JSON。
- Node 24.2.0／Playwright Chromium：基线模式 8 组通过（双宿主各跑 1440×850 与 360×600，英/亮与简中/暗）；验证三入口、合成原下载交付和原 ID 核对，旧 Run 详情往返后草稿/选区/读位和同一 Service Document 均保持。证据 `dist/panels-host-baseline/evidence/host-results.json` 与 24 张截图（`<host>-<width>-<locale>-<theme>-{history,work-export,log-export}.png`）。旧版 1440px 的记录头 57px、Work 导出头 67px、居中日志头 44px（其关闭仅 32×32）；360px 日志头 45px。三种表面位置不同；旧日志部分结果与浮动通知可见。
- 三张配对使用的完整基线截图（原始 PNG，1440×850、英文浅色、Core 托管、副本与捕获字节一致）：[Work 导出](evidence/baseline/hosted-1440-en-light-work-export.png)、[日志导出](evidence/baseline/hosted-1440-en-light-log-export.png)、[操作记录](evidence/baseline/hosted-1440-en-light-history.png)。改后用正式候选矩阵同名文件比较，不使用原型图片或实施中截图替代。
- 试用桥接以临时端口执行 HTTP smoke：真实托管管理员 session 与 Core about；合成 Works 和日志 POST 202；非许可 Work Start 为 405，设置 API 为 404；SIGTERM 后链接不可达。未保留常驻试用进程。

## 已执行：实施中快照预检

在独立工作区快照执行 `make webui-assets && make build-go`，再运行上述 `--panels-feedback`。Node 24.2.0／Go 1.25.5／Chromium：**8/8** 组通过，Core/CLI 同报嵌入 UI hash `18f6d824cd9bc8b3fd22415da1443b63369c5661838d9cc08e921e92dba28ddc`，抽样 HTTP 资源字节一致。三入口在 1440×850 均为 `x=1081, width=359` 的右栏，在 360×600 均为 `x=0, width=360` 的单视图；所有组实测头高 44 CSS px、具名关闭 44×44 CSS px，配合原任务回看、暂停与只读核对、同一下载 URL、Chat/Service 连续性断言。`dist/candidate-host-smoke/{build.log,matrix.log,matrix/host-results.json,source.sha256}` 保存命令输出、输入快照和逐组结果，`matrix/` 保存 32 张截图。与旧版对照可用同名 `hosted-1440-en-light-{work-export,log-export,history}.png`；其余尺寸与 CLI 同样可按文件名对应。

| 三张参考图对应入口 | 原版标题栏：1440 / 360 | 快照标题栏：1440 / 360 | 360 原版 → 快照关闭区 |
| --- | --- | --- | --- |
| Work 导出 | 67 / 67 | 44 / 44 | 40×40 → 44×44 |
| 管理员日志导出 | 44 / 45 | 44 / 44 | 44×44 → 44×44 |
| Work 操作记录 | 57 / 57 | 44 / 44 | 40×40 → 44×44 |

单位为 CSS px。日志桌面关闭区由 32×32 增至 44×44；原版居中遮罩和并列的结果通知不属于改后布局。

## 真实 Docker 导出预检

两条实际脚本（`real-core.mjs`、`log-export-real-core.mjs`）均以隔离安装执行，先用已有夹具，再用本次重建的 `Dockerfile.agentd --target acceptance` 镜像 `piwork-agentd:panels-95a780-acceptance`（`sha256:1716ca2f7fc86ea01a2812df72212a2a235370fa41d3d5a6272242fcc20e992d`）。镜像和包环境探针通过，但两个安装均在默认运行环境准备时停在 `/readyz` HTTP 503。Docker 事件和独立默认 bridge 探针把原因缩小到 **Engine 的默认可分配地址池耗尽**（`all predefined address pools have been fully subnetted`）；就绪状态中的 `IMAGE_INCOMPATIBLE` 是失败归类，不能据此认定镜像不兼容。两条脚本均未取得真实归档、digest 或可再次下载的包。未改动共享 Engine 配置和已有网络；已清理本次两个安装的容器、网络与卷，外部 7172 保持不变。

共享 Engine 预检本地证据：`dist/real-export-preflight/fixed/{input.log,readyz-live.log,docker-events.log,pool-probe.log,work.log,log.log,cleanup.log}`。后续另用本 Task 私有、无外网的 Engine（`--network none` 的独立命名空间、独立 socket 和安装）运行 `dist/real-export-preflight/run-isolated.sh`，可分配内层 bridge，绕过**环境故障**而不改共享 daemon、现有网络或产品。

- 私有 Engine 的日志预检通过：真实 Core 托管页面通过同一键恢复原任务、只读重试详情，首次浏览器交付与再次下载各一次。两个 ZIP 均 11073 bytes，SHA-256 同为 `dc6c2540156faf8fc88149f4c03404c9a83349eab01dbc3b47171d405d14d548`。打开归档核对 `manifest.json`：原 ID `log-export-15f72d86837a5cb5607b1611f8caeba7`、Core 日志已纳入、1 个所有 Work、3 个来源、1 个故障缺口、`complete=false`；不是合成矩阵的 34/34 与 17 缺口。故障来自合成 Service 的真实退出 17 及夹具移除归档元数据；未向外发送包。证据 `dist/real-export-preflight/isolated.NziDUj/data/log.QN45Oj/{input.sha256,runner.log,log-export/}`，属于实施中构建。
- 私有 Engine 的 Work 预检先遇隔离夹具品牌资源缺失，再遇旧 `Back to Work` 按钮定位错误。两次试跑 `work.{lnn8bC,zkZheK}` 在 Service iframe 就绪前超时，未到导出；保留失败日志及截图，不当作通过。后续 `work.x9A9gT` 的脚本 SHA-256 与当前脚本相同，该轮完整链路通过：真实停止→一次 Export POST→一次原快照传输准备 POST→一次 Chromium 下载（153658174 bytes，在脚本内核对 `PIWORK2` 魔数、快照/操作/传输身份、长度与 SHA-256）；Inspect/Import 后仍停机、显式 Start、接续原会话；另验原 Core 下线后第二个 Core 导入。两个精确安装的容器、网络、卷收尾均为 0。本地证据 `dist/real-export-preflight/isolated.NziDUj/data/work.x9A9gT/{input.sha256,runner.log,screens/}`。该轮仍为实施中构建；同一私有 Engine 上需用最终冻结源码和同版嵌入重验两条链路。

## 集成前静态与共享回归

在本工作树用标准 `tsc -p apps/desktop-webui/tsconfig.test.json --noEmit` 验证全量测试类型无错误；`make check-maintenance` 五项（原生边界、WebUI 边界、文档归属、Docker Quick Start、UI 语言）通过。共享控件及 `build-cli`、`build-docker-release`、`check-cli-platform`、`check-webui-boundaries`、`ui-language-inputs`、`check-repository-docs` 的脚本测试 **58/58**；合法共享依赖和跨层、循环负例均用仍随生产拷贝的反馈原语验证。输出在 `dist/panels-integration/{maintenance.log,shared-script.tap}`。正式候选仍需重建内嵌并核对生成资源。

## 第一轮冻结实测（正式候选准备前）

- Go 1.25.5 执行 `make webui-assets`、`make check-generated-ui`、`make build-go`；Desktop 生产和测试类型通过，`git diff --check`、change 严格校验与维护检查通过；共享、UI 语言（含退役 `.notice-host` 正反例）、生成、双语与边界脚本合计 **112/112**。源码和 Go 嵌入目录均无退役浮动宿主、投影或导出浮窗钩子。当时 OpenSpec 校验提示提前同步主规格会让归档重复添加 `UIL-NOTICE-001`，已安排在隔离副本核对、改由受管归档单次同步。输出：`dist/panels-frozen/`。
- 同版发布入口二进制的矩阵 **8/8**，嵌入 UI hash 均为 `c325ad925e1913f40d68033071198e48fb71410e4991c1e562716a9ce99ab897`；两端抽样 JS/CSS 字节一致；三表面实测几何与上表的快照值相同。保存 32 张截图与 `matrix/host-results.json`，该输入尚不是受管隔离候选。
- 同一嵌入 UI hash 的真实 Core 夹具与本轮 CLI 在私有 Engine 通过真实 `log-export-real-core.mjs`（`log.WnhZe3`）：原 ID `log-export-5c9f659b03237aa06222add74e69130b`、同键恢复、只读详情复查。两个 ZIP 各 11170 bytes，SHA-256 同为 `7bcbe1d15643eb98278152fd0a94374fd69092388768556c7ba07b4980dce48d`；清单为 Core 日志、1 个 Work、3 个来源、1 处缺口，`complete=false`。真实 `real-core.mjs`（`work.3k3n74`）通过停机、一次导出 POST／一次传输准备 POST／一次 Chromium 下载（153658225 bytes，脚本检查魔数、身份、长度和 SHA-256）、Inspect/Import 停机、显式启动、原会话接续和第二 Core 离线导入，两个安装均清至 0 容器／网络／卷。仅保留在本机私有目录，不对外发送包。
- 本轮全量 Desktop 单元 852/853；浏览器 793 通过、9 失败、1 跳过（原生文件管理器拖拽需独立 X11 环境）。托管 `private-entry.mjs` 首轮验到首设、深浅色与加载恢复，之后在子窗旧 footer 选择器失败；同一夹具二进制校准到唯一具名关闭、无底栏并复跑完整脚本通过（`private-entry-final.log`）。真实 `chat-controls-real-core.mjs` 由 `real-core.mjs` 的定向入口调用，已通过原键恢复、原失败 Run 的只读游标恢复、取消隔离、导出导入往返，清理后的资源均为 0（`chat.qKU4ca/runner.log`）。本轮的矩阵或真实出包通过不代替后续全量回归。

## 最终源码快照复核（受管交付前）

- `dist/panels-final/` 的 `source.sha256` 和 `binaries.sha256` 在复测后重新核对。Go 1.25.5 重建 Core／CLI；生成物检查、Desktop 生产和测试类型、增量风格、维护、UI 语言、边界与严格 change 校验通过。两端同一嵌入 UI hash `6f66581ef5afff9b1474933c20b023fc76ca714defb6ee29a556b57e93b6ca7c`，三组代表 HTTP 资源同字节。隔离预归档通过，四份主 spec 与提前同步稿的要求等同，未写原归档。
- Desktop 单元 **853/853**。浏览器首轮 799 通过、3 失败、1 跳过；3 个失败均在原生 Import 文件检查，其中两例明确报告临时存储已满。相同源和二进制仅把隔离 `/tmp` 从 384 MiB 调为 4 GiB，定向浏览器／真实 CLI 回归 **12/12**（包含三例），未改断言。按用例合计 802 通过、1 跳过；不是一次全量零失败。原 Run 历史 410→503 保留执行失败、同 ID 只读恢复和 Chat/Service 连续性；Service A 重开仍 `aria-busy=true`、单一等待且一次原 POST，B 保持独立，相关 Chromium **182/182**（`dist/original-run-readback/final-browser.tap`）。真实托管 `private-entry.mjs` 全脚本通过，包括首设、设置和唯一具名关闭的子窗。
- Core 托管／CLI 矩阵 **8/8**；两宿主 × 1440×850／360×600 × 英语浅色／简中深色。24 个主表面测量均为标题 **44px**、关闭 **44×44px**；宽屏同一右栏 `x=1081, width=359`，窄屏 `x=0, width=360`。同一 Service Document、Chat 草稿／选区／读位、从历史详情返回筛选和行焦点、暂停与核对、旧快照、相同传输及归档重下通过。32 张图和逐组请求／测量在 `dist/panels-final/matrix/`；逐入口及非通测边界见 [Desktop 反馈清单](desktop-feedback-evidence.md)、[右栏](rail-evidence.md)、[设置和首设](settings-evidence.md) 及 [清理复核](cleanup-evidence.md)。

| 对照（真实托管 UI，1440×850，英语／浅色，合成业务夹具） | 改前 | 改后 |
|---|---|---|
| Work 导出 | [早期宿主](evidence/baseline/hosted-1440-en-light-work-export.png) | [共用紧凑右栏](evidence/after/hosted-1440-en-light-work-export.png) |
| 管理员日志导出 | [早期宿主](evidence/baseline/hosted-1440-en-light-log-export.png) | [右栏部分结果与归档详情](evidence/after/hosted-1440-en-light-log-export.png) |
| 操作记录 | [早期宿主](evidence/baseline/hosted-1440-en-light-history.png) | [可筛选的紧凑右栏](evidence/after/hosted-1440-en-light-history.png) |

私有 Engine 使用同一嵌入资源的真实 Core 验收夹具和同版 CLI。`log.YNq61M`：原键与只读详情恢复，原归档两次 Chromium 下载各 **11,125 字节**，同一 SHA-256 `19b70df28b94d0851c1da6e945417598289e56ce944b0addcb3fe969e526f9e5`，清单为 Core 日志＋1 Work、3 来源、1 缺口、`complete=false`。故障由合成 Service 初始化退出与夹具归档元数据丢失触发。`work.Bt6GKk`：Stop 后一次导出 POST、一次原传输准备 POST、一次 Chromium 下载 **153,658,164 字节**（验证格式、原 ID、长度和摘要），导入保持停机、手动启动接续原会话、第二 Core 在源 Core 离线后成功导入；两个安装资源清理为 0。`chat.2VhKIP`：真实 Core／Agentd 取消隔离、被拒目标不重提、失联按原键找回、失败事实不被读回改写、历史随包往返，安装资源清理为 0。运行脚本、输入摘要、状态及截图保留在 `dist/real-export-preflight/` 的任务私有目录，不交付日志包内容。

## 未测与交接

隔离试用可从受管运行证据打开。矩阵业务与下载内容是合成夹具；**34/34 和 17 处缺口**在该矩阵展示，不是实际 ZIP 的数值。实际取得下载字节不等于用户已保存文件。原生文件管理器拖拽需另备独立 X11，未执行；未测外部模型／包源、非 Chromium 浏览器、独立容器化 Core 部署或穷尽所有日志故障组合。
