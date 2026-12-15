# Tasks

## 1. 共享栏头和单标切换（UIL-010）

- [x] 1.1 在 `apps/desktop-webui/src/app-shell.ts`、`src/app.ts`、`src/i18n/app.js` 和 `public/app-shell.css` 将文字改为原生图文链接，复用固定地址 SVG。扩展 `a1-shell` / `a1-directory` 验证中英文可访问名称、图片可解码且空替代文本、单一可见键盘焦点、图文同目标；量测 24px 标志、232px 侧栏和 50px 栏头，检查相邻控件可操作且不重叠。
- [ ] 1.2 以原展开状态控制侧栏品牌与 `public/style.css` 中的 Work 标志，限定在共享外壳内。补充 `a1-work-canvas` / `a1-shared-rail` 回归：展开仅见侧栏标志，收起恢复 28px，目录和 Core 设置不另补标；核对窄屏 Escape、开合回焦、收起后跳过品牌、独立窗口未变，并以同一 iframe 文档和无额外入口加载验证切换不重载应用。
- [ ] 1.3 同步修正受影响的测试定位，包括 `work-navigation.ts`、反馈夹具、`browser.test.ts`、`real-core.mjs` 和其他使用整栏目录链接的脚本。检索 `#desktop-sidebar` 下的同目标选择器，按栏头与导航插槽区分，保留对原返回行、独立窗口、资源字节的断言。运行 `make webui-assets` 及 `npm run test:browser -w @piwork/desktop-webui -- navigation works` 验证无定位歧义。

## 2. 目录导航和离开保护（UIL-010）

- [x] 2.1 目录和 Work 复用原目录链接路由。扩展 `browser.test.ts` 等现有导航用例，分别点击图标、名称和在链接上按 Enter；验证目录停留、Work 返回、原「工作区」行可用，未保存文件或配置按原规则确认，取消保留原路由及草稿、不额外写入，允许离开才进入目录。
- [ ] 2.2 在 `src/app.ts` 将已挂载托管 Core 设置的品牌激活交给现有设置退出流程，明确目标是目录，不覆盖原「工作台」的来源。通过现有托管设置浏览器用例验证从 Work 进入设置后两个入口的不同目标、未保存更改取消后内容与来源保留、写入保护不绕过及允许离开后的返回。运行 `make webui-assets` 和 `npm run test:browser -w @piwork/desktop-webui -- settings shell`，涉及私有入口时运行 `node apps/desktop-webui/test/private-entry.mjs`。

## 3. 同版生产资源与跨入口验收

- [ ] 3.1 对最终候选执行 `make webui-assets`、`npm run typecheck -w @piwork/desktop-webui`、`node scripts/check-ui-language.mjs`、`make check-generated-ui` 和 `make build-go`。确认 `internal/desktopassets/static/` 与源码生成物一致，隔离运行 Core 和 CLI，核对双端实际提供的变更脚本、样式及 `/desktop/piwork-logo.svg` 字节，确认 SVG 类型、深链接解码及原图稿、favicon、启动画面未变。
- [ ] 3.2 使用同版实际构建在 Chromium 覆盖托管和 CLI 的目录与 Work、托管 Core 设置，覆盖中英文、浅深色和 1440px / 360px。核对单标位置与尺寸、相邻控件、折叠及键盘返回、取消离开与应用文档保持，记录代表性界面、测量、命令结果和未测项，区分真实入口与合成数据，不用原型代替验收。临时输出放 `dist/`，执行 `git diff --check` 和 `openspec validate task-e7a132a49638 --type change --strict --no-interactive`。
