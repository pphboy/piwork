import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './primitives/dialog.js';
import { Button } from './primitives/button.js';
export function mountStopConfirmation(container) {
    const root = createRoot(container);
    return {
        render(props) {
            flushSync(() => root.render(_jsx(Dialog, { open: true, onOpenChange: open => { if (!open)
                    props.onClose(); }, children: _jsxs(DialogContent, { container: container, staticOverlay: true, id: "modal", "aria-modal": "true", onPointerDownOutside: event => event.preventDefault(), onCloseAutoFocus: event => event.preventDefault(), children: [_jsx("div", { className: "modal-head", children: _jsx(DialogTitle, { children: props.title }) }), _jsxs("div", { className: "modal-body", children: [_jsx(DialogDescription, { children: props.body }), _jsx("p", { children: props.preserved }), _jsx("div", { className: "impact-box", children: props.impact }), props.exportAfter && _jsx("p", { children: props.exportAfter })] }), _jsxs("div", { className: "modal-footer", children: [_jsx(Button, { variant: "outline", className: "button", "data-action": "close-modal", onClick: props.onClose, children: props.cancel }), _jsx(Button, { variant: "destructive", className: "button danger-solid", "data-action": "confirm-stop", "data-id": props.workId, "data-export-stop": props.exportStop ? 'true' : undefined, onClick: event => props.onConfirm(event.currentTarget), children: props.confirm })] })] }) })));
        },
        dispose() { root.unmount(); },
    };
}
//# sourceMappingURL=stop-confirmation.js.map