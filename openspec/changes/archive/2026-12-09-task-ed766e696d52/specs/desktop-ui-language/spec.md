## ADDED Requirements

### Requirement: Works 顶栏以紧凑入口区分连接诊断与全局命令

**Identifier:** DUL-WORKS-CHROME-001

托管与 CLI 共用的 Works 目录 SHALL 以约 44 CSS px 的单行紧凑顶栏呈现品牌、独立 Core 状态图标及全局「更多」。Core 入口与浮层内的检查连接操作只显示图标，并提供中英文悬停和键盘聚焦提示及可访问名称。诊断 SHALL 复用 DUL-OVERLAY-ROLE-001 的锚定非模态 Popover，不推移列表；按 DUL-CONSISTENCY-001 保留真实地址、检查时间、独立能力结果和错误。Works 的「更多」SHALL 不重复显示 Core 地址，并保留现有身份信息、命令及权限边界。

#### Scenario: 从紧凑顶栏查看诊断
- **WHEN** 用户在 Works 用指针或键盘打开 Core 连接
- **THEN** 诊断锚定入口，不移动列表、不添加遮罩或焦点陷阱；外侧点击关闭且原目标动作生效，跨边界拖选不误关，Escape 关闭并回到仍有效的触发器；不显示内联诊断栏

#### Scenario: 检查等待和失败不冒充新确认
- **WHEN** 用户用刷新图标检查连接，结果延迟或本次读取失败
- **THEN** 保持操作位置与既有只读检查、防重复保护；呈现等待或错误，不把旧结果当成新确认，不给失败的读取填写新的确认时间；Core 可达性及 Runtime、Services、文件结果仍分别表达

#### Scenario: 两种语言和窄屏仍可操作
- **WHEN** 用户在中英文和浅深主题下使用宽屏或 360 CSS px 的 Works 页面
- **THEN** 图标按钮仍可区分，提示与可访问名称准确，长地址和错误可完整访问，检查和关闭可达，页面不产生横向溢出

#### Scenario: 全局菜单只保留所属上下文和获准命令
- **WHEN** 用户在托管或 CLI 的 Works 页打开「更多」或选择语言
- **THEN** 菜单不重复 Core 地址；仅显示原有适用的命令与身份信息，保留 Settings、About、导出日志、语言、切换 Core、退出的既有模式与权限条件以及菜单键盘规则
