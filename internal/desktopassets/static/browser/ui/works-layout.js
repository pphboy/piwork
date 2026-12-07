import { jsx as _jsx } from "react/jsx-runtime";
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Button } from './primitives/button.js';
/** Presentation only; the host owns layout state and delegated actions. */
export function mountWorksLayout(container) {
    const root = createRoot(container);
    return {
        render(props) {
            flushSync(() => root.render(_jsx("div", { className: "works-layout-switch", role: "group", "aria-label": props.label, children: props.options.map(option => _jsx(Button, { variant: "ghost", size: "icon", className: `button icon-button quiet ${props.selected === option.id ? 'active' : ''}`, "data-action": "works-layout", "data-id": option.id, "data-layout": option.id, "aria-label": option.label, "aria-pressed": props.selected === option.id, children: _jsx("span", { dangerouslySetInnerHTML: { __html: option.icon } }) }, option.id)) })));
        },
        dispose() { root.unmount(); },
    };
}
//# sourceMappingURL=works-layout.js.map