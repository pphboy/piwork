# Design

## Context

参考提案所附 `work-read-alert-v1`（Alert 变体，预览 `msg-eee9d56fa1e6` revision 2）及两张原截图。原型中的三次重复返回和 Settings 对照仅是模拟。实际截图显示 Stopped Work 的 Settings/AGENTS.md 出现多个 `Could not read · Request failed (503). WORK_UNAVAILABLE`；截图本身没有请求轨迹；以下隔离基线证明一个符合截图属性的具体路径，而非证明原截图一定由该路径产生。

## 读取基线调查与交接

- 在 checked-in `internal/desktopassets/static` 生产基线（HEAD `cdb3bd2c6348111e383bb048e09d7bc98886c538`，`app.js` SHA256 `57e4c2c67998e8d85522299946d37d27f3da6f8c93ea4eccfb9562af7e192d66`）隔离复现：`dist/baseline-work-read/route-probe.ts`，`TMPDIR=/dev/shm PIWORK_TEST_BROWSER_BIN=/usr/bin/chromium-browser node --test dist/baseline-work-read/route-probe.ts` 通过；日志 `route-log.txt`。fixture 初始 Ready、真实选择并读取 session，history capability 返回当前分页协议；外部停止后仅 conversation URI 按 Core 语义返回 503，metadata 返回 stopped，其余读取正常。点击 Work 菜单 Settings 首次产生 1 条；点击 AGENTS.md 无请求、无新通知；hash 返回 Work 再进入 Settings 各多 1 条，共 3 条相同 Work ID、`Could not read`、503 的通知及 Details/Close。每次是独立路由及请求，不是一次信号三次渲染。Details 在 record 已删除后不发请求且无可见详情，Close 不发请求并关闭一条。
- **精确请求**：Ready 时成功 `GET /_desktop/api/works/work-1/history-capabilities` 和 `GET .../sessions/session-1/history?direction=older`；metadata 转为 stopped 时 `adapter.ts` 清除 capability 缓存，因此每次后续实际失败的是 `GET /_desktop/api/works/work-1/history-capabilities`，而非本次 history 分页请求。Core `conversation.go` 在路由确认和授权后、转发 Agent 前对 stopped 等条件返回 `WORK_UNAVAILABLE`；`conversation_test.go` 覆盖 capability 等 conversation 路由（现有测试不是 stopped 实测）。真实 stopped 的 capability 不可能先成功再请求分页；旧版 capability 404/501 才降级 legacy，不能把仅拒绝 legacy history 的夹具称为当前 Core 停止复现。模拟的是 Core 契约，不是真实 Docker 外部停止集成。
- `loadRoute` 的 `actions.begin` 使用 `route:${workId}:${version}`、read、target 为 Work ID；缓存 session 在 stopped 时保留，`loadWork` 后仍调用 `loadSession`，其 `supportsHistory` 失败冒泡到 route catch。`actions.fail` 发布后 finally 删除 record；`actionNotice` owner 为 identity / Work ID / route key / generation:token，事件 key `error:`。隔离副本仅 instrument `feedback-notices.js` 捕获 receipt：分别 `route:work-1:2` / `0:3`、`:3` / `0:4`、`:4` / `0:5`，每个 receipt 出现两次但 notice host 同 owner 合并为一条。request 对应各 route version；不是 AGENTS.md 配置读取失败。
- Core `internal/contracts/errors.go` 定义真实 message 为 `Work is not ready`。Desktop 的 `desktopControlFailure` 对 5xx 将 message 改成 code，`planDesktopHistory` 映射到 `/api/v1/...`；托管 Workbench 的 `HostedDesktop.ServeHTTP` 将这一路径交给同一 `nativeDesktop.ServeHTTP`。因此两个 Desktop 入口都可呈现截图尾码，不代表 Core 返回该尾码。`PROXY_MODE=cli` 同一探针按上述代理源码模拟响应，断言三条 `WORK_UNAVAILABLE` 通过（`cli-log.txt`），不是实测代理网络抓包。
- 负例保留：`probe.ts` 中对 Ready 尚未刷新的 Sessions 列表注入 503，会产生 `Recovery Work · / · Could not read` 和 Chat/Sessions 就地提示，与截图不同，不作为本路径；配置 GET 是持久读取，stopped 不意味着 configuration 失败，不能要求用户启动 Work 才可看 Settings。
- **实现边界**：仅对 route 内明确的会话恢复读取来源建立归属，不按 503、code、所有 route 异常或整个 Work 过滤。route 还等待 metadata、配置及其他资源，须在 session/capability await 处标记具体来源并区分主动进入、后台恢复、已失效 hash/身份与其他模态；导航是主动但附带 session 恢复不等同主动读取 AGENTS.md。若选择跳过 stopped 的非必要 session 恢复，不能伪称已读取成功；若记录失败则保留可取得的 code/status/安全消息、Work/session/身份及实际来源，且只对当前上下文内明确主动读取的失败至多展示一次。匹配读回须是相同 Work/session、身份与读取源的确认成功，而非 configuration 成功或新 route key；回看/关闭不请求、不启动 Work、不重放写入。后台与模态占用不得抢焦点或延迟补弹；合理恢复路径是用户显式 Start 后再进行相应会话读取，而不是阻止 stopped 配置查看。实际截图缺网络与历史，无法排除其他产生相同格式的 route await；实现及测试须限定已证实来源。

## Goals / Non-Goals

**Goals:** 让现有 DOM 和 React 渲染路径共用一个有实际消费者的居中 Dialog 样式；在真正负责截图失败的读取链路上，区分请求事实与提示展示。

**Non-Goals:** 不要求 Core Settings 转框架、不新增通用 Alert 平台、通知队列、错误历史或持久化；不迁移其余弹层或改变写入/重试策略。

## Decisions

1. **沿用两条现有渲染路径，共享同一套视觉契约。** 在现有 Desktop 样式入口定义紧凑模态框体/标头/分隔及关闭控件（复用 `theme.css`、共享 tokens 和 Button 对应角色），由 `src/ui/primitives/dialog.tsx` 经 `src/ui/index.ts` 提供给新建或改动的 React Dialog。`src/core-settings/app.ts` 的 Settings 外层和 `public/style.css` 中的 Settings 专用旧标头样式改用同源契约，保留其作用域布局、宽度、延迟加载和恢复。优先共用样式/标记约定，不为了复用而重挂整个 Settings 或接管原 modal 生命周期。样式仅作用于采用该框体的居中模态，保持 DUL-007 的 footer 动作、视觉角色与焦点行为；不全局覆盖 `.dialog-heading`、历史 `.modal` 或 Sheet。
2. **先定位，再切换该失败的投影。** 在独立测试环境复现 Stopped Work → Work Settings/AGENTS.md 的截图场景，记录请求、发起动作（区分主动与后台）、响应、owner 与 notice key，沿 `src/app.ts` 的 `resourceReadFeedback()` / `syncNotices()`、`src/adapter.ts` 和相关 read feedback owner 追踪。`work-read-feedback.ts`、`settings-read-feedback.ts` 是候选，不预设根因。使用确定性响应夹具证明旧 UI 产生目标通知及新 UI 已消除；若无法证实对应路径，如实记录并转交阻塞，不用全局 `WORK_UNAVAILABLE` 过滤替代定位。
3. **复用读取归属和既有弹层/菜单。** 从已定位的读取 owner 传递身份、Work、动作发起来源及既有请求标识/代次，只增加判定同一主动发起与展示是否已消费所需的局部信息。只停止该失败原有的气泡及重复就地投影；已确认事实和其他错误/未知保持。后台返回、上下文已变化、其他模态占用均不自动打断。工作区原有更多菜单在仍有归属错误时提供查看入口，沿已有 modal owner 打开同一 Alert，不形成聚合历史。若原事实有适用的核对动作，使用已有只读路径；开始 Work 等独立控制仍由用户通过原入口明确执行，不把打开、回看或关闭 Alert 当作执行动作。正文先讲实际对象、原因和下一步，再按需披露已取得的安全诊断值，不直接输出原始响应正文。

## Risks / Trade-offs

- **晚响应或视图刷新造成重复、叠层或抢焦点** → 同一主动发起只消费一次；在开启前确认身份、Work、视图和当前模态，无延迟补弹。回看显式绑定所属 Work，关闭采用已有合法回焦目标；错误退休以匹配的有效读回为准。
- **共用样式误伤历史 Dialog 或 Settings 功能** → 仅替换使用共享外观的外层/标头，不移动 Settings 正文 owner。用现有 hosted/CLI 构建和 Chromium 夹具核对页面，覆盖语言、主题、窄屏及 Settings 草稿保护，并回归危险确认和非模态 Export。
- **将承载信息的 Alert 误作危险确认** → 复用外观及具名 Dialog，但展示失败无需要求用户确认风险；现有危险确认、未保存、外部指针关闭白名单和提交中的限制不变。

## 外观对照

- `dist/compact-dialog/` 的 `product-settings-1440.png`、`product-settings-360.png` 来自隔离运行的生产 Core；`reference-settings-1440.png`、`reference-settings-360.png` 来自获准原型。实测单行标头分别为 44 px 和 48 px，窄屏保留 44×44 px 关闭目标。对照核对外框、分隔、标题及右侧关闭位置，并保留实际导航和焦点轮廓。生产截图为未配置 Runtime，正文不是原型模拟的 Ready 内容；本次不替换 Runtime 正文。
- `test/ui-contract.mjs` 验证共享 Dialog 原语，`test/private-entry.mjs` 的隔离开发夹具验证真实中英文菜单及标题、浅深主题、宽窄与长标题，以及 Settings 的 ×／Esc、焦点返回、未保存保护和延迟加载失败后的键盘重试。上述夹具结果独立于生产进程的外观截图。

- 候选的隔离生产 Core 截图复跑：`dist/compact-dialog/final-comparison.log` 再次测得 1440 浅色标头 44 px、360 深色标头 48 px。
- Alert 对照 `dist/compact-dialog/reference-alert-1440.png` 与 `dist/work-read-regressions/alert-{1440-en-light,360-zh-CN-dark}.png`：宽屏 520 px 框体，保留标题行、警示图标、分隔、折叠诊断和底部关闭；窄屏内容可换行，关闭热区不少于 44×44 px。生产正文根据实际 Work 状态给出下一步，不沿用原型的模拟读数或虚构诊断；底部关闭的焦点轮廓来自真实键盘可达控件。

## 验证记录

- `make webui-assets check-generated-ui build-go`（Go 1.25.5）、`make check-maintenance`、`git diff --check` 与本变更 `openspec validate task-5300a832d1e3 --strict --no-interactive` 均通过。相关日志位于 `dist/work-read-latest-*.log`、`dist/work-read-private-latest.log`。
- `ui-contract.mjs`、`private-entry.mjs` 与 Chromium `work-read-alert.test.ts` 使用构建后 Desktop 资源，Work 请求使用合成响应。配置写入未知用例中，仅一次合成 PATCH；回看和关闭零请求，草稿保留、保存和放弃仍禁用，可核对已保存内容。该配置请求没有幂等键；另以原 Session rename/Chat 的浏览器测试核对原有幂等键与禁止重放语义。相邻测试六项通过，包括文件预览错误与成功重试、停止确认及非模态 Export。`internal/{webapp,cli,coreapp}` 的对应入口、资源及 conversation 准入定向测试也通过。
- 单次主动 Settings 回归（`dist/work-read-single-attempt/test.log`）：记录 1 次目标 capability GET、1 个实际响应、1 次 Alert 打开；关闭后通过真实的 Settings 分区操作反复重绘，再放行同一进入过程已发出的只读 Skills 请求。无补弹、气泡或就地提示，已确认的 AGENTS.md 内容仍显示，且没有第二次 capability GET。原型的三次模拟失败不是生产拓扑；未伪造同一 HTTP 请求的多份响应。另有夹具验证删除确认占用、后台读取、离开视图/切换 Work/身份后的迟到响应，及成功的匹配 capability 读回撤下回看入口（404/501 降级不撤下）。
- 配置延迟探针（`dist/route-ownership-fix/project/dist/final-probe.log`）：同时进入 Settings 的两条配置读取在 adapter 合并；挂起期间只有一个实际 configuration 请求，目标 capability 尚未发起。释放后出现 Alert，关闭后显示新确认配置。未观察到「先弹 Alert、随后释放该次共享配置」的时序，不人为修改顺序以制造该场景。
- 同次构建的实际 `dist/go/piwork-core` 和 `dist/go/piwork-cli` 在隔离 user/mount/network namespace 核验（`dist/cross-entry/product-latest.log`）：Desktop 构建输入 hash `4d8723ac40cad51b9f7545358b92b0295f7beca558c929fb6065e4e038bb7277` 一致；实际服务的 `/style.css` 和 `/desktop/browser/app.js` 字节分别一致。托管入口可打开 Settings；CLI 菜单有 Switch Core、没有托管 Settings。CLI 原始状态为 `RUNTIME_NOT_CONFIGURED`；为检查菜单才在浏览器合成就绪读取，未证明 CLI 运行时就绪。真实 Core 走私有安装，`/_web/api/session` 为 404；身份代次回归走 CLI 合成服务的登出/再登录，不是托管登录。未做真实 Docker 外部停止或捕获原截图的网络流量；没有更改宿主 Core、Docker 或已安装数据。

## Migration Plan

先落地共享样式与 Core Settings，再替换已定位的读取投影并同步 Go 嵌入资源。无数据迁移、配置或 API 变化；如需回退，前端源和对应嵌入资源成套回退。
