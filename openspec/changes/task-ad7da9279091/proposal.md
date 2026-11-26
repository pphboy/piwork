## Why

托管 Work 首屏在默认区域确认前误画 Services 分栏，随后切到 Chat，导致桌面与窄屏布局跳动。

## What Changes

- 等待默认区域时仅保留稳定页头、导航与中性内容占位；确定后直接显示目标区域。
- 保留默认规则、当前页面内的选择恢复、错误恢复及用户选择优先级。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `desktop-webui`：约束 Work 默认主区域确认前的首屏展示。

## Impact

共享 Desktop/托管工作台 WebUI、合成浏览器回归与 Go 嵌入资源；不改 API、鉴权、存储或部署。
