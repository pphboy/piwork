# Tasks

## 1. 生产入口基线与共享呈现

- [x] 1.1 沿 `design.md` 的底表盘点每个生产入口、触发器、状态、容器角色、直接消费者与有效规则；登记待迁移、已合规、待证实的例外。用生产资产矩阵与既有用例交叉核对清单，并让共享 Dialog 计算样式和 Core Settings 重复反馈用例能区别基线与修复，不以夹具 404 或类名匹配当失败证据。
- [x] 1.2 在现有 token/角色与原生、React 公共入口统一必要基础控件；检验同变体按钮 28/24px、图标按钮 28×28px 及语义图标、焦点、禁用、选中、busy、字段关联和固定槽，确认视觉尺寸未缩原热区，加载不重复提交。用 `v6-controls` 和直接 import 的相关契约测试核对原生与 React，不改依赖与业务 API。
- [x] 1.3 统一居中框体、遮罩、标题栏/分隔、滚动正文、动作槽和关闭呈现；迁移 Desktop 居中分支及 Radix Stop，清理已替代基础规则。用 `modal-presentation`、`v6-controls`、`operations-v6` 校验框体实际样式、即时开关、Escape/原外点资格、合法回焦、Stop 无 × 且取消无写入；验证删除、覆盖及未保存仍须原安全决定。
- [x] 1.4 收口共享反馈用法，区分字段错误、原位状态/准入、临时 Notice 与 Work 专属 Alert。以 `work-read-alert` 和 `feedback` 核对匹配 Work 的单次告警、合法回看/回焦、既有正文/草稿保留、后台、其他模态和晚到不补弹；其他事件保留独立归属，关通知不解除未知锁或重放写入。

## 2. Workbench 与独立 Service 外壳逐入口采用

- [x] 2.1 逐入口收口启动、登录/连接、CLI 默认 Core、账号/语言/About、Works 搜索/列表/卡片、创建与生命周期。用 `local-auth`、`preferences`、`about-read-feedback`、`language-switch` 和已有 Works/生命周期用例验证首读/空/失败、身份、只读恢复、原任务、键盘与窄屏，保留脚本/样式未接管时的可用启动回退。
- [x] 2.2 收口导入、非模态 Export/recovery 和日志导出。用 `operations-v6`、`feedback`、相关 `browser` 与导出契约验收包检查、命名/私有提醒、原 ID、显式提交、进度、下载及失败/未知恢复；关闭不取消任务、不重复生成或提交。
- [x] 2.3 收口 Services（含独立外壳）、Chat/Session/Run；用 `workspace-hierarchy`、`browser`、`feedback` 和既有 Chat 测试验证 Service/Session Popover 和纯值选择、键盘/原位错误、同一 Service iframe 及文档、Show/Hide Chat 仅在 Service Header、独立页 Back to Work、同一输入/草稿/输入法和历史保持。
- [x] 2.4 收口 Files 与 Work Settings 各实际入口；用 `operations-v6`、`browser`、`workspace-hierarchy` 和 `work-read-alert` 验证目录/预览/编辑、传输/部分失败、目录和配置读回、Skill/Package/AGENTS.md/Advanced、保存不等于 Apply、打开源文件、危险及未保存确认、原位置返回和未知写不重放。以有效 `redesign-work-settings` delta 校对，无关 change 不修改。
- [x] 2.5 收口 Work 信息、操作与 Run 检查、Pi Requests 和 Package Details 的现有角色。用 `operations-v6`、`workspace-hierarchy` 及定向浏览器对照 899/900px：Work Info 仍锚定，操作记录及 Export 仍非模态，Pi Requests 与包详情保留宽窄屏交互和原定位、来源、分页/阅读及焦点，不改成居中模态。

## 3. 托管 Core Settings 与 Quick Setup

- [x] 3.1 逐入口迁移 Settings 外壳、状态/诊断、Runtime、模型、默认 Work、Library、操作详情与嵌套子窗；Quick Setup 保持全页，选择已有模型、模型测试与离开草稿子窗走同一呈现。删掉已替代的 `core-settings.css` 通用覆盖，保留专用布局与延迟加载回退。扩 `onboarding` 和生产资产矩阵，断言实际框体/遮罩/标题栏/关闭热区、短视口下动作可达、草稿/对象与回焦保持。
- [x] 3.2 Core Settings 可达性故障仅投影原位一次；按实际 API 路由提供合成响应，在 360px 与宽屏验证只有一个说明/重试及事件通告目标、同一故障复查不重复发布、独立读取错误及其他写入未知仍在。用 `onboarding` 或同入口现有夹具验证键盘 Retry 仅发送 GET、匹配确认清除、旧代次/离开视图不影响新视图，不改现有重试预算。

## 4. 遗留退出与后续防回归

- [x] 4.1 对照 1.1 验收各入口及状态，把未覆盖的必要分支补到相应既有用例；核对直接消费者后，删除剩余无消费者的旧 toast、弹窗壳、双重反馈和视觉覆盖。用源/产物检查与浏览器命中证据确认只有一条活动呈现路径；局部布局、启动回退、兼容夹具和非模态有消费者的例外必须写明适用范围，不因文件名清理整份 CSS。
- [x] 4.2 更新既有 `ui-component-adoption.md` 的角色/共享入口、局部例外和回归方式，不改 owner 原文。扩展 `check-ui-language.mjs` 对退出的组件路径及明确的替代外观模式报位置；合成负例须实际失败、合法原生和布局/启动回退正例通过。运行 `node scripts/check-ui-language.mjs`、`node scripts/check-webui-boundaries.mjs`、触达的脚本测试和 `make check-style`，核对依赖方向与新增规则范围。

## 5. 最终产物与跨入口验收

- [ ] 5.1 构建生产 Desktop、同步 Go 嵌入资产、核验 `make check-generated-ui` 无漂移，`make build-go` 生成同版 Core/CLI。运行相关共享/WebUI/Go 测试、Desktop 浏览器套件和 `ui-page-matrix.mjs`，受影响的 Console 夹具另测；区分已知基线失败与新失败，不将静态/合成结果当真实入口通过。
- [ ] 5.2 在隔离安装用最终嵌入资产核验托管与 CLI 正常入口以及独立 Service 外壳。记录 1440/360px、浅深/中英代表性组合、360×320 长内容和 899/900px 分支；以实际样式和行为检验居中框体一致、桌面单行标题栏 44 CSS px、360px 关闭热区 ≥44×44、主要动作可达、无横溢、开关无动画及焦点/业务安全不变量。按功能/状态记录对应证据以及真实 CLI 控制通道是否仍阻塞；失败或未验写明，不绕过安全条件。只使用合成数据，不宣称真实读屏通过。
