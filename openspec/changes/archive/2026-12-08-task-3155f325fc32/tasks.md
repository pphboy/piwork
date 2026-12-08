# Tasks

## 1. 共享展示与现有基线

- [x] 1.1 以 `theme.css` 的 `.desktop-dialog-*` 统一框体、标题、分隔、具名关闭、可滚正文和同类 footer；限定作用域，保留原按钮角色和宽度意图。沿用 `private-entry.mjs`／`work-read-alert.test.ts` 真实浏览器断言：1440 CSS px 单行 44 CSS px、360 CSS px 的关闭热区 ≥44×44 CSS px、长标题／短视口时无页面横向溢出且动作可达；守住 Work Alert 原触发及恢复语义。随迁移更新受影响的 `modal-presentation.test.ts` 断言，不扩充从入口源码抽取函数的测试。

## 2. Desktop 原生窗口与 Radix Stop

- [x] 2.1 迁移 design 表中的主 Desktop 原生居中窗口；对照表逐一核对实际入口、布局和原关闭方式。在 `browser.test.ts`、`work-settings-v6.test.ts`、`settings-draft.test.ts` 等现有用例补充代表路径：新建／导入、删除、Service 确认、Session 确认取消回列表、文件编辑／覆盖、Add Skill 忙碌拦关闭、Package 安装和未保存分支；验证原表单、提交锁、作用域及取消／未知无重复写入，非模态 Export 不回退。
- [x] 2.2 迁移 `ui/stop-confirmation.tsx` 并保留原 Radix 容器、静态遮罩与既有取消、确认路径。扩充 `operations-v6.test.ts` 和 Stop／停止后导出的实际入口回归：外侧不关闭，取消回合法来源，确认只执行原对象一次，重开无遮挡、无残留遮罩，危险说明和动作在短屏可访问。

## 3. 参考图与相邻非居中浮层

- [x] 3.1 压紧 Agent 请求／详情和 Work 信息边界并保留原角色。在 `feedback.test.ts` 等 Playwright 用例中验证 899／900 CSS px 边界、列表来源／分页及详情返回、原 iframe 节点和文档／Session／草稿／阅读位置不变；验证 Work 信息按正确行或头部锚定、外侧可用动作一次生效、长 ID 与复制及诊断入口可访问，并回归 Service／Session／Skill／Chat Popover、Package Detail 和菜单角色。
- [x] 3.2 将 Work 操作历史列表移到原 Operation 详情一致的右侧非模态检查器。扩充 `feedback.test.ts` 的两种实际入口：全部及预选当前、筛选与原记录详情；1440／360 CSS px 下均无模态遮罩和焦点陷阱，长记录可读，宽屏可操作背景；核对原 Work/身份范围、原 ID／结果、只读查询和恢复不变，切换对象或身份后晚响应不污染新视图，不发出生命周期或 Run 写入。

## 4. 托管 Core Settings 与 Quick Setup

- [x] 4.1 迁移 Core Settings 的普通子窗、测试、未保存与 Skill 切换确认，以及 Quick Setup 测试和离开子窗；以 `onboarding.test.ts` 和既有设置浏览器用例验证短屏、取消／放弃／保存并离开、语言重渲染保留仍有效的草稿／Key、最内层 Escape、合法回焦、在途保护与顶层通知／样式恢复警告仍可见可操作；首设整体仍为整页。
- [x] 4.2 模型启用、停用和删除改用 Settings 应用内确认。浏览器逐类验证对象名和危险语义、取消／Escape 零写入、只提交原目标一次；验证原上下文失效或读写锁阻止旧确认，模拟未知响应保留原只读核对与写保护，不重放；保留服务端依赖拒绝反馈。
- [x] 4.3 Quick Setup 脏草稿改选已有模型用应用内确认。以 `onboarding.test.ts` 验证干净草稿直接切换；脏草稿取消不丢字段／合法 Key，显式放弃才切换和清理 Key，身份／页面或草稿变更后的旧确认无效；各路径均不自动保存或 Test，不改变离开确认的三种选择。

## 5. 生产嵌入与跨入口验证

- [x] 5.1 仅删无消费者的旧 Dialog 样式；核对 `src`／`public` 的使用及导入顺序。运行 Desktop 类型检查、`make check-style`、`make check-maintenance`，`make webui-assets` 同步受管嵌入资产并用 `make check-generated-ui` 确认无漂移。
- [x] 5.2 运行 `npm run test:browser -w @piwork/desktop-webui`；在 Playwright 以代表性的表单、危险确认及嵌套子窗覆盖中英、浅深、1440／360 CSS px 组合并加长内容／短视口，检查动作可达、开关即时、遮罩、通知与回焦。分别记录相邻回归、真实入口和合成响应，不以生成检查代替运行验证。
- [x] 5.3 `make build-go` 重建嵌入同一资源的 Core 与 CLI，运行 `node apps/desktop-webui/test/private-entry.mjs` 和相关 Go 契约测试；用隔离托管 Core 入口和 `dist/go/piwork-cli desktop --no-open`（按现有测试传入独立 Core、端口及凭据路径）实测公共 Dialog 打开／关闭及共享资源字节一致，托管验证设置子窗与首设，CLI 不出现托管设置入口。沿用现有隔离夹具，合成数据与真实 Docker 行为分别标明；临时产物放 `dist/`，必要验收证据随 change，说明未测项。
