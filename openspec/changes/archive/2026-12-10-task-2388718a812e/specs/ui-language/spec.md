# Spec Delta

## MODIFIED Requirements

### Requirement: Console 与 Desktop 统一项目 Logo 并移除页头产品名文字

**Identifier:** UIL-010

托管与独立 Desktop SHALL 使用仓库当前项目 Logo 及紧凑 Work Header。Works 顶栏品牌仅显示 Piwork 标志与名称，不显示 Desktop 标签；其他已使用 Desktop 标签的入口维持原状。Logo SHALL 以所有者选定的灰色像素图形和绿色指针为准，保留轮廓、配色和透明负空间，以仅含路径图形的 SVG 交付，不内嵌位图或引用外部资源。启动画面、首次配置、Core 设置和现有共享资产消费者使用同源图形。保持现有品牌显示尺寸、布局、业务标题和内容名称。静态 Logo 从固定地址加载，深链接和窄屏亦可使用。

#### Scenario: 管理登录页与已登录管理页
- **WHEN** 用户在桌面或 360px 视口查看 Work、首次配置和 Core 设置
- **THEN** 品牌资源来源相同，Core 设置没有额外 Serve 标题栏，已有 Work 头部和返回入口保持适用

#### Scenario: Desktop 登录与 Work 页面
- **WHEN** 从首次配置或 Works 进入已有 Work
- **THEN** 保持原紧凑 Work Header、项目 Logo 和业务标题

#### Scenario: 品牌返回与无障碍名称
- **WHEN** 用户以键盘聚焦品牌链接或使用屏幕阅读器浏览页头
- **THEN** 品牌链接有可见焦点和所选界面语言的可访问名称，激活后沿原规则返回管理首页或 Work 列表，Logo 本身不产生重复的可访问名称

#### Scenario: 深链接与独立二进制交付
- **WHEN** 在无相邻静态文件的原生目录启动并访问深链接
- **THEN** 现行 Logo 从已嵌入的固定地址以 `image/svg+xml` 提供，不依赖当前路径，SVG 文件不超过 2 KiB

#### Scenario: 窄屏与原功能标题
- **WHEN** 在 360px 访问模型、管理或 Work
- **THEN** 业务标题、返回入口和品牌仍清楚可达

#### Scenario: Works 顶栏的品牌
- **WHEN** 用户在托管或 CLI Desktop 打开 Works 目录
- **THEN** 顶栏品牌显示同源 Piwork 标志与名称，不显示 Desktop 标签或遗留分隔符，返回链接语义不变
