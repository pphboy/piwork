# Proposal

## Why

Work List 网格的布局仍把「⋯」当作卡片的直接子按钮；生产版共享命令菜单的触发器已位于挂载容器内，导致菜单落在非预期位置。按已选方案 A 固定菜单在标题行右侧，使用户能快速找到所属 Work 的管理入口，并与直接打开、启动等快捷动作区分。

## What Changes

- Grid 使用紧凑两行卡片：上行显示 Work 图标、名称与标识，右侧为固定且对齐的「⋯」槽；三点等距并在按钮内居中，长名称不挤动按钮。下行保留真实状态及独立快捷动作。
- List 保持紧凑密度和状态、快捷动作、末尾菜单的跨行对齐；窄屏仍可操作，入口不互相覆盖、不造成横向溢出。
- 托管与 CLI Desktop 复用现有主题、布局切换和共享命令菜单。保留菜单目标、键盘打开与 Escape 回焦，不改变命令、权限、确认、账号菜单、Work 内页或搜索／新建／导入／刷新。只实施方案 A，不增加底部菜单或新布局选项。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：在 DUL-CONSISTENCY-002 中明确 Work List 两种布局的定位、窄屏和原菜单交互契约；DWUI-002 的现有工作区约束继续适用。

## Impact

生产 `apps/desktop-webui` 的 Work List 布局和定向浏览器回归、`internal/desktopassets/static/` 嵌入产物。无 Core/API、依赖或数据变更。
