# Core / CLI Desktop 双宿主候选验证

从 `2ea02f0ebcc7e371d6ebab57e5e243674643e7c6` 加当时合流中的未提交改动制作隔离快照 `dist/native-host-candidate/src/`。Linux amd64、Go 1.25.5、Node 24.2.0；`make webui-assets`、`node scripts/check-generated.mjs ui` 和 `make build-go` 通过。第一次使用机器默认 Go 1.25.10 按脚本约束被拒，切换到缓存的 1.25.5 后通过。Playwright Chromium 从真实 Core 和 CLI 二进制加载生产入口、嵌入资源及 About。两宿主 About 的 Desktop/Core 响应皆与同一快照现算输入 Hash `1d46388f8f4851fa942ffe163df515ba4d6df479627b05faa6dc0d23fff81909` 一致，版本 `0.1.0-dev`、`modified: true`；并非发行版本。

| 检查 | 当前实测 |
| --- | --- |
| `--run-acceptance` | **8/8**：每宿主 1440 / 360px 各浅色英文、深色中文；1440 常规动效，360 减少动效。Works 刷新发出一次 GET 且原位恢复；顶栏和行菜单展开、Esc 回焦；真实 Chromium 剪贴板收到 `work-1` 并出现本地化成功回执；`a.work-open` 按实际 `href` 导航。边缘悬停、按住／移出释放、图形 16×16、可见笔画 1.45、32×32 居中反馈底、原热区、颜色及 0.12s／0s 实测。菜单的展开色与普通按下颜色分别测量。 |
| 同一 `--run-acceptance` | Service 旁 ⓘ 一步进对应 Run，提示和名称双语、键盘即时提示及 2px 焦点可见。技术详情核对 Run/Session/游标；1440 转到更早执行、Esc 返回，在英文两宿主切换 Work 信息及 Agent 请求，保持同一栏且不叠加。1440 Service iframe 的 Document、尺寸及文档读取次数不变；360 从 Files 打开 Chat，关闭和第二次 Esc 分层返回，根路径及已选 `note.txt` 保持。各组草稿、反向选区、有效 Session、非零滚动位置及触发器焦点恢复；无模态、横向溢出、提交或取消请求。 |
| `--icon-acceptance` | 保留独立无 Service 夹具，在实编候选 **8/8**：行内、Work 顶栏、Files 菜单高亮与回焦，禁用 Service 专注动作无底、边与阴影反馈。 |
| 默认模式 / `--standalone-service-only` | Work 设置 **4/4**：双宿主宽窄，键盘标签、状态与按钮无重叠、Files 浅深背景及真实 About。独立 Service 外壳 **4/4**：双宿主宽浅、窄深，真实路由与安全策略下可见合成 iframe；专注悬停、进入/退出回焦，不读取 Chat。 |
| 首设 | `--run-acceptance` 内 Core hosted `/#/core/setup` 宽窄、浅深的真实初次模型页：主次操作同高度且顶缘对齐，Workbench 真链接返回 Works。CLI 无此首设入口。没有写设置、保存模型、发送模型测试或运行准备任务。 |

`PIDONE_DELIVERY_OUTPUT_DIR` 接收各轮的 JSON 和 PNG。当前输出位于 `dist/native-host-candidate/`：`combined/run-and-icon-states.json`、`combined.log`；代表截图 `combined/hosted-1440-dark-{works-actions,chat-trigger,run-details}.png`、`combined/cli-360-dark-run-details.png`、`combined/hosted-360-light-quick-setup.png`；另有 `existing/icon-states.json`、`existing/*-{settings,standalone-focus}.png` 和同目录上层对应日志。预览有 `preview-check.log` 与 `preview/preview-chat-restored.png`。

## 重跑与受管预览

从仓库根目录使用同一候选的二进制。`BINS` 可改为正式验证构建的 `dist/go`，`PIDONE_DELIVERY_OUTPUT_DIR` 可由交付环境覆盖。固定的内部 Agent 7172 和 CLI `/tmp` 控制目录用 Linux 用户/网络/挂载命名空间隔离；不要停止已有安装。

```sh
BINS="$PWD/dist/native-host-candidate/src/dist/go"
export PIWORK_TEST_NATIVE_CORE="$BINS/piwork-core" PIWORK_TEST_NATIVE_CLI="$BINS/piwork-cli"
export PIDONE_DELIVERY_OUTPUT_DIR="${PIDONE_DELIVERY_OUTPUT_DIR:-$PWD/dist/native-host-candidate/recheck}"
export PIWORK_TEST_DESKTOP_HASH=$(node --input-type=module -e \
  "import { desktopInputHash } from './scripts/build-cli.mjs'; console.log(desktopInputHash())")
unshare -Urnm bash -ec 'mount -t tmpfs -o mode=1777,size=256m tmpfs /tmp; ip link set lo up; exec node apps/desktop-webui/test/work-chrome-hosts.mjs "$@"' check --run-acceptance
```

将最后的模式换成 `--icon-acceptance`、`--standalone-service-only` 或移除它可重跑其余三组。无 7172 或控制目录冲突时，受管入口可直接 `node apps/desktop-webui/test/work-chrome-hosts.mjs --preview-run`，读取受管平台传入的 `HOST`/`PORT`。本次实测采用隔离入口 + Unix socket 桥接，受管启动命令可用以下 Bash 片段（继承上面的 Core 路径；短 socket 路径且不放入将被私有挂载覆盖的 `/tmp`）：

```bash
set -e
: "${HOST:?需要 HOST}" "${PORT:?需要 PORT}"
socket_dir=$(mktemp -d /dev/shm/piwork-review.XXXXXXXX)
export PIWORK_PREVIEW_SOCKET="$socket_dir/gateway.sock"
worker=
bridge=
cleanup() {
  if [ -n "$bridge" ]; then kill "$bridge" 2>/dev/null || true; wait "$bridge" || true; fi
  if [ -n "$worker" ]; then kill "$worker" 2>/dev/null || true; wait "$worker" || true; fi
  rm -rf "$socket_dir"
}
trap cleanup EXIT
trap 'exit 0' INT TERM
unshare -Urnm bash -ec 'mount -t tmpfs -o mode=1777,size=256m tmpfs /tmp; ip link set lo up; exec node apps/desktop-webui/test/work-chrome-hosts.mjs --preview-run' &
worker=$!
for ((i = 0; i < 150; i++)); do
  if [ -S "$PIWORK_PREVIEW_SOCKET" ]; then break; fi
  kill -0 "$worker"
  sleep .1
done
test -S "$PIWORK_PREVIEW_SOCKET"
socat "TCP-LISTEN:$PORT,bind=$HOST,reuseaddr,fork" "UNIX-CONNECT:$PIWORK_PREVIEW_SOCKET" &
bridge=$!
wait "$bridge"
```

打开入口根路径：Works → `#work-row-work-1 a.work-open`（Recovery Work）→ 如 Chat 未显示，点可见的 `[data-action="toggle-workspace-chat"]` → 最新回复 `[data-action="run-details"][data-run-id="run-native-review-current"]` → `#workspace-chat #run-inspector` → `[data-action="close-run-inspector"]` 或 Esc，返回同一回复。可对仍运行的入口执行 `PIWORK_PREVIEW_URL=http://127.0.0.1:$PORT node apps/desktop-webui/test/work-chrome-hosts.mjs --check-preview-run`。该步骤在无 Playwright 数据路由替换的浏览器内验证上述路径、Enter、关闭和 Esc，核对 Core About，测试取消写入在网关被拒绝。验收临时进程已关闭；此记录不声称已注册持续运行的正式预览。

## 边界

生产 Desktop 文档、嵌入、路由、CSP、会话和 About 未伪造；覆写只用于合成 Work/状态/配置、DAV、Service entry 与示例文档、Chat 历史及 Run 数据。Service 夹具无需真实容器，在 CLI 使用正常受 CSP 允许的子域；预览只读，合成 Service entry POST 是读取例外，不转发产品写入。本项未验证真实 Engine / Agent / 模型、真实发送或取消、非根 Files 路径、专注 Chat、主 Chat、运行中或失败/迟到 Run；后几项行为由对应 Desktop 浏览器回归覆盖，真实 Engine 的环境阻塞另见 `tasks.md`。按范围没有重跑完整 Desktop 浏览器组；本项只修改 native 宿主检查器和此记录，未改生产源或同步公共生成物。
