# Proposal

## Why

Works 列表右侧的复制、打开、更多在浅深主题下均与悬停行底色相同。用户能看出指针在哪一行，却看不出即将点到哪个动作。

## What Changes

- 保留整行弱高亮，在指针进入可用操作热区时立即显示可辨的中性底色，切换或离开时跟随指针恢复。中间位置的其他状态快捷动作同样适用。
- 保留提示延时、按下、禁用、键盘焦点、菜单展开及原有操作，不改变图标、布局或热区。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-ui-language`：在 DUL-WORKS-CONTROLS-001 明确行内三个操作与行高亮同时出现、切换和移出的表现。

## Impact

只涉及托管与 CLI 共用的 Works 目录行样式、相关浏览器回归及 Desktop 嵌入资源。无需调整全局按钮、提示组件、业务代码、接口或依赖。
