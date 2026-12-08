# Design

## Context

默认样式位于 `apps/desktop-webui/src/theme.css` 的 `.desktop-dialog-*`，已有 Core Settings 外框和 Work 读取 Alert 消费。生产仍有 `public/style.css`、`public/operation-panels-v6.css` 中的 Desktop 旧样式、`public/core-settings.css` 中的作用域样式，以及 Stop 的 Radix `legacyLayout`。`app.ts` 的同一个 `<dialog>` 根据角色使用 `show()` 或 `showModal()`；元素名、位置和窄屏模态性都不能单独决定角色。适用规则为 DUL-COMPACT-DIALOG-001、DUL-007、DUL-OVERLAY-ROLE-001 和 DUL-NAVSCOPE-001。

## Decisions

### 1. 只共享展示，关闭、焦点和动作仍由原功能负责

以现有框体、标题、分隔和具名关闭类为基础，补齐共享正文滚动和 footer 规则；复用语义令牌及原按钮角色。Desktop、Core Settings 与 Quick Setup 的表单、正文提示、必要反馈槽和实际内容宽度保留。长标题、长标签和标识在容器内折行；底部动作不被长正文或短视口挤出。同类 footer 统一动作高度、字阶、内边距、图标间距（仅有图标时）和角色顺序，取消在确认之前；不将正文按钮、标题栏关闭、菜单行并入 footer。

Desktop 原生 Dialog 继续由 `openModal`、`closeModal`、`syncDialogPresentation` 和 `control-rules.ts` 负责关闭及准入。`ui/stop-confirmation.tsx` 使用 `ui/primitives/dialog.tsx` 的共享标题及布局，保留静态遮罩、取消与显式危险确认，不为原本无 × 的 Stop 新增关闭入口。Core Settings 子窗继续沿用 `core-settings/app.ts` 的原生模态、保护和回焦；说明内容继续可读，但不挤占单行标题栏。Quick Setup 继续在整页中管理自身子窗。相比重写为单一 React/Radix 容器，展示复用不需要搬迁写锁、栈或焦点策略，也不需要新依赖或通用浮层管理器。

| 生产入口 | 迁移落点与保留事项 |
| --- | --- |
| 新建、导入、停止、删除 Work | 原生输入和生命周期确认；停止及停止后导出分支使用同一现有 Radix Stop；导入、删除保留进度／核对及阻止重复写入 |
| Service 停止、移除；Session 重命名、删除 | 保留原对象和确认；Session 取消回原选择列表和合法来源 |
| 文件新建目录、重命名、移动、复制、删除、上传覆盖；WebDAV | 共享外观，保留当前路径、原字段、批量结果、冲突与关闭准入 |
| Files／Work Settings 未保存、Add Skill、Package 安装／更新／移除 | 保留原草稿、提交时防关闭和未知结果；更新沿用对应安装窗口，不新增窗口 |
| 切换 Core、关于、日志导出、Chat 图片预览 | 共享外观，保留连接与身份校验、预览和文件动作；Work 的非模态 Export 不换壳 |
| 托管 Core Settings | 外框维持基线；`openDialog` 的默认配置冲突、库详情、重读、模型测试、目录启停／删除、上传／安装以及其他现有子窗，连同 `confirmDiscard`、Skill 切换未保存窗，按原生模态呈现 |
| 托管 Quick Setup | 只迁移测试、离开和改选时的放弃确认；离开原有「继续编辑／放弃／保存并离开」不变，首设整体为整页 |
| Work 读取 Alert | 保留现有样式和无补弹、无隐式重试、可回看规则，作为回归基线 |

### 2. 按原角色调整三处参照界面

| 参照 | 变更 | 不变 |
| --- | --- | --- |
| Agent 请求／详情 | 右侧检查器复用紧凑标题、分隔、关闭和 footer；正文区内滚动 | `nonmodalDialog()` 的 ≥900 CSS px 非模态规则与窄屏贴边模态；来源、分页、返回与原请求检查、合法焦点；同一 Service iframe/文档、Session、草稿和阅读位置 |
| Work 信息 | 保留所属行或 Work 头部 `⋯` 的锚点，压紧标题和底栏；长 ID 折行、复制和诊断可达 | 无全屏遮罩；菜单项卸载时用同 Work 持久触发器；不拦截已有外侧动作，保留原关闭条件与「查找原任务」 |
| Work 操作记录 | 去掉 `modalMarkup()` 对 `operations` 且 `history` 的居中外观例外，沿用 `overlay-role.ts` 已有 drawer 和 Operation 详情的贴右位置；适配更窄正文的记录行 | 原 `show()`、非模态、Work/身份范围、全部／当前任务／已结束、原 ID/结果/查询与恢复；`work-current-tasks` 仍预选当前。无需新导航、服务端历史或查找 API |

其他任务／Operation／Run／导出恢复保持检查器；Package Detail 保留 ≥900 CSS px 非模态、窄屏原模态侧栏；Service／Session 选择、Skill 详情和 Chat 轻量信息保持原 Popover，只取适用外观。不将纯属性选择、命令菜单及 Tooltip 套入 Dialog 壳。

### 3. 原生浏览器确认改为局部应用确认，不转移写入所有权

- `core-settings/model-management.ts` 在合法操作入口捕获明确动作、原模型 ID、页面／视图和身份；借同一 Settings 作用域的原生确认呈现，不创建第二个写入入口。显式确认前复核 `sameView`、当前目标及原 `reading`／`saving`／`uncertain` 准入；消费确认意图并同步进入原提交锁，再执行当前 `remove` 或 `setEnabled` 路径。初始焦点选安全动作；取消、Escape 或上下文失效只撤销该意图，不写入。`RESULT_UNKNOWN`、服务端依赖冲突和只读核对由原 owner 处理。
- `core-settings/quick-setup.ts` 复用现有原生子窗的关闭和回焦方式，但保留不同用途：按钮「改选已有模型」有脏草稿只询问是否放弃并改选，不把离开流程的保存选项引入。使用现有 mount/page、身份和草稿/视图版本判断，确认时才走原模式切换及 Key 清理；取消不改变草稿，过期的意图不继续。首设测试、保存、离开互不代授权。
- 两处确认使用双语动作及原目标提示，不在对话框内容、日志或证据中展开凭据。语言刷新只恢复仍合法的打开状态和输入，不构造新提交。相比继续使用 `window.confirm()`，应用 Dialog 可统一主题和焦点；相比新建异步确认服务，局部意图更贴近原生命周期，少一层跨页面回调。

## Risks / Trade-offs

- **宽度联动或旧 CSS 覆盖** → 明确为原生 Modal、Radix Modal、Drawer、Popover 使用哪些共享类；保留各对象尺寸和现役选择器。最后仅清理无消费者的规则，核对 `public`、`src` 与生成消费者，不用全局 `dialog` 样式改变角色或行为。
- **遮罩、Escape、回焦或通知回退** → 验证现有层级上最内层允许关闭才关闭；覆盖点击外侧无新关闭资格、合法来源回焦和操作者切换后的安全回退。核对 `syncNotices`、`placeBootStyleWarning`、Desktop 通知定位与 Radix 静态遮罩，通知不在原生顶层后失效，不遮挡动作；不新增独立全局通知层。
- **换壳导致上下文丢失或新异步确认用错目标** → 使用原 view/identity/对象及草稿守卫，不替换 Service iframe/祖先、不重置原列表或草稿、不把晚响应当作新对象状态；验证取消零写入、确认恰一次（合法时），未知只核对。浏览器可控确认之外的系统窗口保持不变。

## Migration Plan

先建立共享展示与代表性测试，再迁移主 Desktop 和三个参照浮层、Core Settings 与 Quick Setup；新增应用确认后再移除对应原生 `confirm()` 调用及无消费者样式。最后通过现有 WebUI 构建更新 Go 嵌入资源，重建托管与 CLI 程序并验真实入口。无需用户数据迁移或发布；回退使用同一代码/生成资产版本，不引入兼容层。
