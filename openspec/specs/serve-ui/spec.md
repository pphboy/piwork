# Serve UI Specification

## Purpose

提供独立于 Core daemon 的浏览器管理入口，定义同机部署、管理员会话、导航和公共交互行为，使远程管理员能够通过安全连接使用管理能力，并在连接中断、会话失效或面板重启时获得明确结果。

## Requirements

### Requirement: 提供一致的管理员导航和表单状态

**Identifier:** SUI-004

托管 Desktop SHALL 在 Works 首页的全局菜单提供 Settings 命令，打开同一页面上的 Core 设置弹窗。弹窗默认进入 Runtime，按 Runtime、Models、Library 和 New Work defaults 切换现有设置内容。Library 内保留 Skills / Packages 分类。旧管理深链接直接打开对应分类或对象，包括可刷新并返回 Packages 的已知 Operation 详情。Quick setup 继续使用独立首设步骤。单个 Work Settings 仍归 Work，Core 默认仅用于新 Work。

UI 自有文字 SHALL 在简体中文和英文间随用户选择显示；用户内容、资源名称、技术标识和错误码保持原样。管理页面 SHALL 仅显示当前功能所需的公开数据，所有服务器返回文本 SHALL 按纯文本显示。列表 SHALL 区分加载、空集合、成功和失败；错误 SHALL 提供所选界面语言的可执行提示及可复制 correlationId（如有）。表单 SHALL 在提交中禁用重复提交，验证失败保留非敏感草稿并定位字段；成功后显示 Core 确认结果并刷新相关数据。

关闭弹窗、切换分类、浏览器历史导航或覆盖草稿将离开有未提交更改的视图时 SHALL 提示丢弃确认。取消离开 SHALL 保持原视图、草稿和当前有效动作。敏感输入按原视图生命周期清理，已接受的 Core 操作继续按原契约执行。移除资源 SHALL 有含目标名称与实际影响的所选界面语言的确认步骤。未知结果的变更 SHALL 提示先查询当前状态；只有显式重试且具备稳定幂等键的包安装/更新可以重放原提交。控件 SHALL 有所选界面语言的可访问名称、键盘操作及可见焦点；360px 宽屏下表单和主要动作仍可操作，宽表格可横向滚动。未知页面 SHALL 返回 404；不提供任意 URL/路径代理。

管理页面 SHALL 区分首次无数据、同页显式刷新和正常后台回读。首次使用稳定外壳和 UIL-PENDING-001 等待槽；当前身份已有已确认内容时，同页刷新 SHALL 保留正文及最后取得时间，不用整页 skeleton 或清空表单取代。页级读取 SHALL 协调同对象显式/后台请求，不让每个卡片另起刷新；状态局部更新保留输入草稿、安全内存中的 Key、焦点/选区、展开和滚动，身份失效与原提交敏感清理规则仍优先。新读失败保留并标明最后确认数据；晚响应不得替换新路由或编辑，修改确认与关联刷新仍遵守 SUI-006。

#### Scenario: 空列表与加载失败
- **WHEN** 列表尚未完成、返回空集合或请求失败
- **THEN** 分别显示所选界面语言的加载状态、带创建入口的空态或错误重试入口，失败不能显示为没有数据

#### Scenario: 保存失败保留编辑
- **WHEN** 表单提交被 Core 拒绝或响应丢失
- **THEN** 保留非敏感草稿、按原上下文处理敏感输入，并提供所选界面语言的修正或读回入口；明确拒绝后恢复合法提交，不能把未知结果表示为已保存或自动再次提交

#### Scenario: 恶意名称与窄屏操作
- **WHEN** 数据含 HTML 字符，管理员通过键盘或窄屏访问页面
- **THEN** 字符按文本呈现，主要动作可聚焦和执行，不注入脚本或遮挡提交按钮

#### Scenario: 管理员按任务进入工作区
- **WHEN** 获准用户在 Works 首页全局菜单选择 Settings
- **THEN** 原 Works 留在弹窗背后，模型、Runtime、能力库和默认配置均可达。入口不依赖 Work 或默认 Runtime 就绪

#### Scenario: 深链接与移动导航
- **WHEN** 管理员直接打开任意既有管理路由、刷新或使用浏览器前进后退
- **THEN** 弹窗定位相应分类、对象或已知 Operation，照常检查当前会话。窄屏可使用所有分类，已知 Operation 可从原任务入口或书签打开，按原流程返回 Packages

#### Scenario: 高风险变更经确认
- **WHEN** 安装所有者移除资源
- **THEN** 确认步骤显示目标及真实影响，取消不发送变更请求

#### Scenario: 同页刷新和轮询保持上下文
- **WHEN** 管理员编辑Runtime/Default Work/模型或展开详情，显式刷新或后台健康读取随后返回
- **THEN** 正文及交互节点保持，不整页闪白或重置选择；只更新有效状态，未保存草稿、焦点、展开和滚动保持，旧数据与新确认可区分

普通临时动作结果 SHALL 使用 UIL-NOTICE-001 的单一浮动通知，不插入推动表单/列表的Alert；字段错误、首次读取失败、连接/准入原因和未知恢复保留所属无框内容与入口。关闭 Core 设置后返回原 Works 上下文。桌面菜单打开的弹窗将焦点还给原菜单触发控件，深链接打开的弹窗关闭后聚焦 Works 中可用的控件。

#### Scenario: 移除查找页面但保留任务详情
- **WHEN** 管理员在桌面或窄屏查看导航、打开旧查找页或已保存的 Operation 详情 URL
- **THEN** 导航不含 Find operation，旧查找页不再展示查询表单；详情 URL 仍执行原授权与状态读取，返回 Packages 的链接可用

#### Scenario: 在能力库和默认配置间切换
- **WHEN** 管理员通过 Core 设置导航在能力库与新 Work 默认间切换
- **THEN** 能力库负责浏览、编辑内容和管理库条目，新 Work 默认负责原默认配置；原 AGENTS.md 编辑入口继续可用，未提交草稿遵守原离开确认，文件保存不提交默认选择

#### Scenario: 从既有对象链接进入双栏
- **WHEN** 打开 `/admin/skills/<name>`、`/admin/packages/<name>` 或由已知 Package Operation 返回 Packages
- **THEN** 在能力库中选中对应分类和有效条目；对象不存在按原不可用规则处理，原 Operation 详情和浏览器历史仍可使用，不跳入默认配置或恢复已移除的任务查找页

#### Scenario: 关闭弹窗时仍有编辑或待确认写入
- **WHEN** 管理员在 Settings 中编辑后点击 Close、按 Escape 或使用浏览器后退，或先前写入的结果仍未知
- **THEN** 有未保存草稿时先遵守原离开确认，取消离开后可继续编辑。重新查看仍未确认的写入时保留结果未知和原提交保护，按原对象只读核对，不自动重发

### Requirement: 管理员手动动作与文件预检有明确等待反馈

**Identifier:** SUI-005

Serve SHALL 沿用 UIL-008/009 及 UIL-PENDING-001，在有效异步动作开始后的首个可绘制机会、结果返回前，在原对象/表单显示所选界面语言的动作和等待状态，提供可访问的状态说明及 busy 语义；只禁用按钮不构成反馈。手动 Refresh status、Verify runtime、Retry connection、Refresh/Resume Operation、Read current runtime/defaults SHALL 均覆盖，重复入口只能有一个在途请求。不同对象的合法导航和操作保持可用，读操作不得与后台轮询叠加成并行查询同一对象。

选择 Skill 目录、Package 目录/ZIP、AGENTS 文件后，浏览器本地读取/预检 SHALL 显示 Checking selected files，未完成不能提交本次未确认选择；取消选择保持原输入，预检失败保留旧选择，替换/关闭后的晚结果不能恢复旧文件。已有保存、上传和 Package Operation 反馈 SHALL 保持真实；上传、验证、接受、后台准备与发布分别表达。

检查成功即使值未改变 SHALL 有新的确认时间或简短已确认说明。十秒以上未取得响应按真实任务类别表达等待；关键初始会话/准入读取到达既有预算则转为未确认与安全恢复，长期已接受任务不被按时长虚构为失败。明确失败、结果未知、旧缓存和成功空数据 SHALL 区分；错误不得使用成功措辞/图标。身份/路由变更后旧请求不覆盖当前页面，密码/key 处理仍遵守既有规则。快速动作不人为延迟，普通导航和复制不要求额外 toast。

请求的成功、失败及最终清理回调 SHALL 均受发起时的身份与视图归属约束；离开后返回同一路由也属于新的视图。旧请求不得清理新页面的敏感输入、改变新草稿或释放新动作的提交锁。

统一等待 SHALL 覆盖首次引导读取、Quick setup保存与显式Test、准备观察，以及Core 设置列表和详情、模型目录回读、模型添加/保存/启用/停用/删除/设为默认、Runtime/Defaults、Skill/Package动作、Operation与About。独立表单或动作状态不能因未使用通用动作组件而缺失；三点 SHALL 附着实际发起的按钮或对象，启停模型不能仅让无关的Save按钮呈保存中。读取失败、明确结果和未知结果仍按原契约处理。

#### Scenario: 手动检查等待与重复点击
- **WHEN** 用户点击 Verify runtime、Refresh status、Read current configuration 或 Refresh Operation，响应被延迟并再次触发同一入口
- **THEN** 原区域已显示 Checking/Reading，只有一个对应请求；返回相同内容仍可确认本次检查完成，后台轮询不使等待提示提前消失

#### Scenario: 本地大文件预检
- **WHEN** 用户选择 Package ZIP 或较大目录，本地校验尚未结束
- **THEN** 原表单显示文件目标与预检中，不能提交未确认的新选择；失败、换源或关闭后不恢复晚到的旧选择

#### Scenario: 独立模型操作有准确等待对象
- **WHEN** 管理员点击Read current data或Enable/Disable/Delete/Use for future Work且响应延迟
- **THEN** 实际操作处显示Reading或相应状态和三点，重复入口受限；不会只把Save按钮改成Saving，也不隐藏未知结果读回要求

#### Scenario: 同页刷新保留导航展开语义
- **WHEN** 管理员展开全局菜单或窄屏导航，当前身份与路由的后台状态读取返回
- **THEN** SHALL 保持菜单节点、焦点和展开，触发器 aria-expanded 与实际状态一致；离开或身份变化时关闭，不把旧菜单带入新视图

#### Scenario: 注销与身份失效
- **WHEN** 管理状态读取尚在途时浏览器上下文失效
- **THEN** 旧读取不覆盖当前页或释放新动作锁，显示实际恢复方向

### Requirement: 已确认管理修改与关联刷新独立呈现

**Identifier:** SUI-006

Serve SHALL 在收到可靠的Skill 添加/更新、Skill/Package 启用/禁用/移除、Runtime/Defaults 保存确认后，立即保存并显示目标与已确认结果。后续 catalog、defaults、readiness 查询 SHALL 单独显示 Refreshing 和取得时间，不能阻塞成功反馈、撤销原确认或重新执行修改。

刷新失败 SHALL 显示“修改已确认；当前列表/状态未确认”及对应只读 Retry refresh，保留安全的旧数据并标记为最后已知。结果通知 SHALL 由仍有效身份/任务所属的统一宿主呈现，原页面保留状态及只读恢复；不能只写入已关闭弹层，不新增推移布局的结果Alert。响应未知继续使用既有只读核对或稳定 package key 恢复，不能据此显示确定成功。

Runtime 保存后的 API Key 清理 SHALL 仅作用于该次提交的原输入上下文。用户离开 Runtime 后重新进入并输入的新 Key 与非敏感草稿不得被旧保存请求或后续 readiness 查询的晚回调清空；原提交 Key 仍按既有敏感输入规则清理，不从后端回填，不进入动作状态、日志或验收截图。

#### Scenario: 目录修改成功但刷新失败
- **WHEN** Skill 上传或 Skill/Package 状态修改已确认，随后 catalog/defaults 查询失败
- **THEN** 显示原成功和刷新失败，提供只读恢复；不访问已移除弹层、不抛出因其缺失而产生的异常、不再次上传或修改

#### Scenario: 保存结果与 readiness
- **WHEN** Runtime 保存成功后 readiness 查询失败，或 Defaults 保存后的辅助查询失败
- **THEN** 保留保存成功，readiness/辅助信息单独未确认，非敏感新草稿保留，key 不被回填或记录

#### Scenario: Runtime 旧保存不清理重新进入后的输入
- **WHEN** Runtime 保存请求被延迟，用户按脏草稿规则离开页面，再返回编辑并输入新 Key 与新草稿，旧保存或其 readiness 回调随后完成或失败
- **THEN** 新 Key 与新非敏感草稿保持不变，新动作的锁不被旧回调释放；旧反馈不替换新视图，原提交 Key 仍遵守敏感清理规则且不回填、不记录

#### Scenario: 创建用户成功但刷新缓慢
- **WHEN** 模型创建已确认而关联目录读回缓慢或失败
- **THEN** 立即反馈确认结果，独立展示刷新状态与只读重试

### Requirement: 控制面不暴露通用 Core 代理

**Identifier:** SUI-BOUNDARY-001

ControlPlane SHALL 只公开其页面、明确的浏览器适配 API、受保护内容入口及健康状态；不能把 `/api/v1/*`、`/control/*` 原样通配转发给 Core。安装所有者和 operator API 由 Core 分别授予。浏览器上下文、Core 访问元数据和请求内容不得通过任意 URL/Host 参数转发到其他目标。

#### Scenario: 在 UI 端口调用原生接口
- **WHEN** 调用者向 ControlPlane 17891 请求原始 Core 的 /control/runtime 或 /api/v1/works
- **THEN** 请求不被作为通用 Core 代理执行，也不回退到同源任意转发；现有显式浏览器适配接口继续可用

#### Scenario: Core 请求不能指定任意上游
- **WHEN** 请求伪造 Host、Forwarded 或 URL 参数指向另一个服务器
- **THEN** 后端 Core 连接仍绑定配置的实际 Core，不向伪造目标发送用户或初始化凭据

### Requirement: 管理入口首读有界并保留安全导航

管理入口 SHALL 在静态资源启动及应用接管后的首次普通浏览器上下文尚未确认期间，沿用 UIL-BOOT-001 的中性居中品牌画面，不预先显示用户身份或未授权管理内容。当前私有入口和浏览器上下文确认后 SHALL 立即提供可见的管理外壳；当前页面数据尚未取得时使用所属局部等待，不继续以整页品牌画面阻挡管理导航。首次普通浏览器上下文、可达性及当前页面必需读取的单次等待 SHALL 有十秒上限。超时或失败 SHALL 显示未确认事实并立即提供只读重试和当前身份可合法使用的导航，不因等待结果而长期保留静态 Loading。自动读取恢复 SHALL 有间隔和总次数上限；网络错误不等同于已确认的会话失效。

已进入管理页面后的读取恢复 SHALL 局部更新，保留当前路由、未提交草稿、焦点与已确认修改；切换身份或目标后过期读取不得改变新视图或解锁新操作。写入响应未知时 SHALL 优先只读核对原目标，不能自动重发；确认失败时继续说明结果未知。权限未确认时不得展示尚未授权的管理内容或使导航绕过管理权限。

#### Scenario: 管理会话或可达性首读悬挂
- **WHEN** 用户打开管理入口，首次会话或可达性读取十秒内未完成
- **THEN** 页面显示未确认及可执行只读重试，适用的导航可用；不永久停在静态 Loading，也不推断已就绪。

#### Scenario: 管理页面局部恢复
- **WHEN** 管理员编辑草稿时读取失败、超时或随后成功
- **THEN** 当前草稿、焦点、已确认保存事实和合法导航保持，读取状态单独更新，不重载页面或重新提交修改。

#### Scenario: 身份和路由发生变化
- **WHEN** 旧管理读取在用户切换路由或身份后返回
- **THEN** 旧结果不覆盖新页面或其输入，不释放新动作的锁，也不触发旧页面导航。

#### Scenario: Core 已提交但转发响应丢失
- **WHEN** 管理写入已经由 Core 提交，而转发连接丢失响应并向浏览器返回 `CORE_UNAVAILABLE`
- **THEN** 保守保留原目标的结果未知和提交锁，只读核对原对象后再提供显式处理方向；禁用按钮与表单提交入口均不能重复发送原写入。

#### Scenario: 管理身份确认前后交接
- **WHEN** 管理入口从静态 HTML 交给应用读取首次会话，随后确认安装准入，但当前页面数据仍在读取
- **THEN** 会话确认前保持统一品牌画面，确认后显示真实管理外壳和页面局部占位；正常品牌阶段不显示恢复操作，异常阶段保留对应恢复，未授权数据不因外观交接而可见

### Requirement: 管理可达性检查具有真实服务契约

**Identifier:** SUI-AVAILABILITY-001

Core 设置 SHALL 提供同源 `GET /_desktop/api/core/availability` 只读可达性检查，经普通浏览器上下文与 Host/Origin 校验后，通过固定后端读取所属 Core 健康状态。健康 HTTP 200 对应 JSON `reachable: true`，连接失败、超时或非 200 对应 `reachable: false`。授权错误保持独立。界面继续提供有界读取和显式只读重试。

#### Scenario: Core 可达但业务环境尚未就绪
- **WHEN** 已获准的浏览器检查可达性，Core 健康而未配置模型
- **THEN** 返回已连接，显示 Runtime 缺配置，读取不改变持久或准备状态

#### Scenario: 可达性响应无法验证
- **WHEN** 响应缺少布尔值、Core 暂时不可达或请求是未获准的变更
- **THEN** 分别显示未确认、不可达或拒绝，不能宣称已连接、泄露上游内容或发送修改

#### Scenario: 真实管理员管理页正常加载
- **WHEN** 获准浏览器打开实际托管 Core 设置
- **THEN** 当健康读取成功时得到 HTTP 200 和布尔 reachable=true

#### Scenario: 健康读取失败后显式恢复
- **WHEN** 读回超时或返回非 200，随后用户重试且实际探针成功
- **THEN** 第一次报告 reachable=false，新的成功结果清除连接告警

#### Scenario: 继续遵守会话和权限边界
- **WHEN** 请求未取得 Desktop 普通上下文或当前私有入口校验失败
- **THEN** 返回授权错误，不改成 reachable 状态或转发修改

#### Scenario: 会话验证期间 Core 暂时不可达
- **WHEN** 首次启动中 Core 暂不可达
- **THEN** 显示真实连接问题，普通浏览器上下文不会被当成账号失效

#### Scenario: 外层验证成功但内层验证连接失败
- **WHEN** Browser 入口验证成功后，固定 Core 上游健康读取失败
- **THEN** 报告 Core 不可达，保留当前上下文及可重试入口

#### Scenario: 离开后返回同一路由的旧结果
- **WHEN** 可达性读取或其重试等待中，用户通过普通导航或浏览器历史离开后返回相同路由，旧读取随后成功或失败
- **THEN** 旧结果和旧重试定时器不改变新视图的连接反馈、草稿或焦点；新视图通过自身的只读检查收敛，旧成功不能清除新失败，旧失败不能重新显示已被新检查清除的告警。

#### Scenario: 可达性接口收到非读取请求
- **WHEN** 发送非 GET 请求至同源可达性接口
- **THEN** 接口拒绝，既有持久值、任务及准备状态无副作用

### Requirement: Serve 全部对象与独立表单保持真实状态语义

**Identifier:** SUI-V13-STATE-001

迁入 Core 设置的状态、Runtime、模型、能力库、新 Work 默认、已知包任务和首次配置 SHALL 覆盖实际首读、确认空、失败、旧数据刷新与未知写入。读取协调、草稿和敏感 Key 生命周期均按当前视图和归属执行。

保存确认、显式Test、准备与readiness SHALL 相互独立。模型Test不保存/启停资源，其未运行/成功/失败不成为Save、Enable或选择模型的通用前置门槛；编辑后旧测试结果标为过期。Runtime/Defaults保存返回配置/确认而非通用Operation，不为其捏造Package任务。Quick setup的Ready仍要求当前status与preparation均ready、全部六组件ready且无当前读取错误；未知/失败停止误导动效。Package未知受理只在既有同actor/source/稳定key协议允许时显式Resume，Check/普通通知不自动重放。

#### Scenario: 模型测试与保存分离
- **WHEN** 管理员未测试、测试失败或测试请求尚在途而保存合法模型配置
- **THEN** 不因测试结果自动禁止保存；测试不触发保存，编辑后旧测试不回写新输入或重新打开已关闭窗口

#### Scenario: Runtime 保存而readiness失败
- **WHEN** Runtime保存已确认，随后readiness读取失败
- **THEN** 保留保存结果，另示未确认状态和只读恢复，不制造Operation或重复保存，也不清理用户后来输入的新Key

#### Scenario: Quick setup部分就绪
- **WHEN** 保存已完成但六个准备组件中仍有pending/failed/unknown或当前读取错误
- **THEN** 不宣称整体Ready或自动开放完成主动作；确认条件全部满足后才沿既有有效意图完成

#### Scenario: 登录与包恢复边界
- **WHEN** 包操作受理响应丢失
- **THEN** 只读核对或让用户显式按原合法 actor、source 和幂等键恢复

### Requirement: 随 Core 启动内嵌 HTTP 管理面板

**Identifier:** SUI-001

统一 Go Core SHALL 内嵌同一 Desktop 资源提供工作台、首次配置和 Core 设置。浏览器只连接私有 UI 端口，后端依固定 Core 回环地址操作。旧管理深链接按导航契约转入 Desktop；独立 ServeUI 运行入口退役。Runtime/Docker 不可用时，健康与合法管理导航仍可使用。

#### Scenario: 单进程内嵌管理 UI
- **WHEN** 用户从授权本机或受保护转发访问 Core 的普通 UI 入口
- **THEN** 通过同一 Desktop 切换 Work、Core 设置和合法 Service，不出现第二套管理应用或浏览器直连 Core

#### Scenario: Core 暂时不可达
- **WHEN** Runtime 缺失或固定回环 Core 暂时不可达
- **THEN** 管理导航和安全连接恢复可见，健康不冒充 Work Ready

#### Scenario: 浏览器关闭和程序退出
- **WHEN** 用户关闭管理页或显式停止统一程序
- **THEN** 前者不影响运行；后者按 Core 有界关闭流程处理全部受管 Work并保留数据与意图

#### Scenario: 面板崩溃后重启
- **WHEN** 托管入口重启
- **THEN** 旧 Cookie 与未提交暂存安全失效，已接受任务仍可按原 ID 查询

#### Scenario: 拒绝不完整或跨机配置
- **WHEN** 端口、路径或固定后端 Core 地址不满足私有启动契约
- **THEN** 安全拒绝并释放部分启动资源，不建立跨机通用上游

#### Scenario: 浏览器请求只走控制面
- **WHEN** 完成首次模型配置、文件和事件观察以及同源 Service 访问
- **THEN** 浏览器始终通过同一受控 Desktop UI，Core 的实际 HTTP 调用只由后端发起

### Requirement: 从受控入口自动建立普通管理上下文

**Identifier:** SUI-002

托管 Desktop SHALL 先核验私有入口及合法来源，再自动建立不透明的普通浏览器上下文。以安装所有者身份访问 Core 设置。上下文 Cookie 使用 HttpOnly、SameSite=Strict、Path=/ 和仅当前 Host，保留有界容量与过期回收。每次变更校验 Host、Origin 和 CSRF，Core 独立校验已授权主体和作用域。

#### Scenario: 普通地址直接进入
- **WHEN** 已获准的浏览器在 Runtime 完成或尚未配置时打开普通地址
- **THEN** 自动建立普通浏览器上下文，分别进入 Works 或模型配置。浏览器响应不包括 Core 内部凭据或模型 Key

#### Scenario: 会话容量满时有界拒绝
- **WHEN** 已有普通上下文达到原现行容量，另一个浏览器创建上下文
- **THEN** 返回安全资源限制结果，不驱逐有效上下文

#### Scenario: 伪造管理请求
- **WHEN** 网页缺少适用的 Origin、合法 Host 或有效 CSRF
- **THEN** 在发出 Core 修改前拒绝

### Requirement: 普通管理上下文失效后按事实恢复

**Identifier:** SUI-003

普通浏览器上下文失效 SHALL 停止其轮询、释放归属该上下文的临时文件引用和派生内容许可。经私有入口重新打开自动恢复到真实状态。临时 Core 连接失败保持最后确认数据和只读重试。已接受的包任务按原 ID 继续，从合法入口恢复查询。

#### Scenario: 管理页断开后恢复原任务
- **WHEN** 获准浏览器关闭、过期、断线或重开已知包任务详情
- **THEN** 旧上下文与敏感编辑材料失效，已接受的原任务按原 ID 查询。结果未知时只读核对或按原稳定幂等键显式恢复

#### Scenario: 当前失效不影响另一浏览器
- **WHEN** 两个浏览器同时管理，一个连接中断或上下文过期
- **THEN** 另一浏览器的上下文和 Service Cookie 保持独立
