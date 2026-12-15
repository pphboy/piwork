# Spec Delta

## MODIFIED Requirements

### Requirement: 生产 Desktop 与内嵌管理区统一项目 Logo

**Identifier:** UIL-010

托管与独立 Desktop SHALL 使用仓库当前项目 Logo 及紧凑 Work Header。Works、Work 和适用的托管 Core 设置展开共享侧栏时，左上角 SHALL 以 24px 标志和 Piwork 名称组成一个返回工作区目录的链接，不显示 Desktop 标签或遗留分隔符；其他已使用 Desktop 标签的入口维持原状。Work 页面 SHALL 在侧栏与标题栏之间只显示一枚项目 Logo，窄屏抽屉同样适用。收起侧栏不为 Works 或 Core 设置另加标志。

Logo SHALL 以所有者选定的灰色像素图形和绿色指针为准，保留轮廓、配色和透明负空间，以仅含路径图形的 SVG 交付，不内嵌位图或引用外部资源。启动画面、首次配置、Core 设置和现有共享资产消费者使用同源图形。保持同源品牌、业务标题和内容名称。静态 Logo 从固定地址加载，深链接和窄屏亦可使用。

#### Scenario: 管理登录页与已登录管理页
- **WHEN** 用户在桌面或 360px 视口查看 Work、首次配置和 Core 设置
- **THEN** 品牌资源来源相同，Core 设置没有额外 Serve 标题栏，已有 Work 头部和返回入口保持适用

#### Scenario: Desktop 登录与 Work 页面
- **WHEN** 从首次配置或 Works 进入已有 Work
- **THEN** 保持紧凑 Work Header 和业务标题；侧栏展开时只在侧栏显示项目 Logo，收起时只在 Work 标题旁显示原有 28px 标志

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
- **THEN** 展开侧栏品牌显示同源 Piwork 标志与名称，不显示 Desktop 标签或遗留分隔符，返回链接语义不变

#### Scenario: 展开与收起共享侧栏
- **WHEN** 用户在 Works、Work 或托管 Core 设置中展开宽屏侧栏或窄屏抽屉
- **THEN** 保留 232px 侧栏和 50px 单行栏头，品牌与原有账号、命令搜索和折叠控件不重叠，各控件按原布局可操作
- **AND** 收起后品牌链接不可见且不进入键盘焦点顺序；Works 和 Core 设置不在画布补标

#### Scenario: 切换侧栏只改变展示
- **WHEN** 用户在 Work 中反复展开或收起宽屏侧栏或窄屏抽屉
- **THEN** 同一时刻只显示对应位置的标志，不触发返回或重载当前应用；无侧栏的独立窗口维持原有标题与标志

#### Scenario: 共享侧栏品牌与独立返回行
- **WHEN** 用户点击侧栏标志、Piwork 名称或在品牌链接上按 Enter，且允许离开
- **THEN** 进入工作区目录，已在目录时仍留在目录；Work 的「工作区」和 Core 设置的「工作台」仍是独立入口，各自原有的返回规则不变

#### Scenario: 取消品牌导航保留草稿
- **WHEN** Work 或托管 Core 设置有受保护的未保存更改，用户通过品牌链接请求返回并在原离开确认中选择取消
- **THEN** 保留原页面和草稿，不因品牌导航提交或丢弃更改；只有按原规则允许离开后才转到工作区目录
