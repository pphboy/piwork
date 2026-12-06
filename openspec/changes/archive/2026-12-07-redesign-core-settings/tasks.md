# Tasks

## 1. 实现基线

- [x] 1.1 在包含 Works 首页 Core 设置弹窗的基线上实施。用 `git merge-base --is-ancestor 7a7adc9d HEAD` 或等效集成证据确认 `apps/desktop-webui/src/core-settings/`、私有入口浏览器测试及同步后的 SUI-004 均已存在。

## 2. 弹窗导航与文案

- [x] 2.1 在现有弹窗应用 A 布局，接入四个分类的双语文案和窄屏导航。更新 `private-entry.mjs` 的入口、桌面与 360px 宽屏断言，检查菜单默认 Runtime、分类切换、深链接定位和 Escape 返回焦点。
- [x] 2.2 同步既有双语部署手册中 Works 菜单入口及四个分类名称。核对中英文动作、顺序和作用域，运行 `node scripts/check-repository-docs.mjs` 和 `node scripts/check-docker-quickstart.mjs`。

## 3. 运行环境和模型库

- [x] 3.1 将已配置 Runtime 的默认模型与就绪状态组织为首屏两行，分别使用默认模型动作和原只读检查。用浏览器请求断言验证更换只发送 `modelRef` PATCH，确认后同一默认在 Runtime、模型库和新 Work 默认配置一致。用既有 Go 模型选择契约核对有效 Runtime 读取。
- [x] 3.2 在运行环境详情保留完整配置保存和镜像说明，首设沿用原表单。验证完整保存仍走 Runtime PUT 并采用当前发行镜像，保存确认与 readiness 结果分开。运行 `go test ./internal/coreapp -run 'TestManagedModelRuntimeSelectionAndDefaultPatchStayIndependent|TestRuntimeHTTPSaveChangesFutureDefaultsNotPersistedWork' -count=1` 核对默认及已有 Work 边界。
- [x] 3.3 模型库依据已确认引用标记默认模型，区分模型保存、测试与设为默认的结果。用浏览器覆盖新增或 Test 后默认保持原值，以及默认切换结果未知时先读回默认、不重发写入。

## 4. 新 Work 默认与能力库

- [x] 4.1 将 Skills、Pi Packages 和 AGENTS.md 接入同页展开及共享草稿，默认模型行提供运行环境入口。用浏览器核对跨行保留、更改摘要、一次仅提交改动字段和保存文案，并覆盖显式清空、现有导入和取消离开时保留草稿。
- [x] 4.2 在能力库对象详情呈现已确认的默认选用状态和定向入口。用浏览器核对已确认可选条目定位后的焦点、初始勾选和写入次数，保存后再核对库内标记。覆盖目标不可选和旧对象深链接。
- [x] 4.3 将入库后返回的入口接回来源视图的离开保护，并恢复原默认编辑区。用浏览器覆盖原草稿保留、有未保存 Skill 编辑时取消返回，以及既有 Package 任务详情返回路径。继续验证安装中的显式加入默认选项保持原提交语义。

## 5. 集成检查

- [x] 5.1 运行 Desktop typecheck 和 workspace build，按生成链同步 Go 内嵌资源。运行 `make check-generated-ui` 与 `make build-go`，核对从源文件到嵌入产物的更新。
- [x] 5.2 在隔离数据目录运行 `node apps/desktop-webui/test/private-entry.mjs` 检查完整的内嵌弹窗路径，运行 `node scripts/check-ui-language.mjs` 和 `node scripts/check-webui-boundaries.mjs`。记录浏览器、Go 契约测试及实际未测范围。

## 6. 核验问题修复

- [x] 6.1 在运行环境和模型库复用原配置写入的未确认保护。用浏览器验证 Runtime PUT 掉响应后，模型库仍拦截默认模型 PATCH，读取失败时可继续核对，成功只读核对后才恢复显式提交。
- [x] 6.2 关闭设置时处理暂存在能力库往返中的默认草稿。用浏览器验证关闭、Escape 和浏览器返回受保护，取消保留草稿，明确放弃后重新打开显示已保存配置。覆盖能力库文件编辑与默认草稿并存。
