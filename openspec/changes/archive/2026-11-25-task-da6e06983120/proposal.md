## Why

让 Desktop Chat 在回复中清楚区分独立停止和发送，采用已确认附件 A-97db71db56ab 的无底色线性样式。

## What Changes

- 独立停止显示灰蓝色细线圆角方块；空草稿时禁用的发送显示浅灰底上的上箭头。
- 仅真实可执行组合动作时保留组合图标，不改变输入布局或业务流程。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-webui`：细化 Chat 停止及发送的图标呈现契约。

## Impact

Desktop Chat 现有按钮渲染、样式、浏览器回归与嵌入资源；无 Core/API 或依赖变化。
