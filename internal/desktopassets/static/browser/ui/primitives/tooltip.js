import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from 'react';
/** The child remains the only focus target. Tooltip content must be non-interactive. */
export function Tooltip({ content, children }) {
    const [open, setOpen] = React.useState(false);
    const [dismissed, setDismissed] = React.useState(false);
    const id = React.useId();
    return _jsxs("span", { className: "relative inline-flex", onMouseEnter: () => { setDismissed(false); setOpen(true); }, onMouseLeave: () => setOpen(false), onFocus: () => { setDismissed(false); setOpen(true); }, onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget))
            setOpen(false); }, onKeyDown: (event) => { if (event.key === 'Escape' && open) {
            setDismissed(true);
            setOpen(false);
            event.stopPropagation();
        } }, children: [React.cloneElement(children, { 'aria-describedby': [children.props['aria-describedby'], open && !dismissed ? id : undefined].filter(Boolean).join(' ') || undefined }), open && !dismissed && _jsx("span", { id: id, role: "tooltip", className: "pointer-events-none absolute bottom-full left-1/2 z-[1004] mb-1 w-max max-w-60 -translate-x-1/2 rounded-control border border-border bg-surface px-2 py-1 text-xs text-ink shadow-lg", children: content })] });
}
//# sourceMappingURL=tooltip.js.map