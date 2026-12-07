import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from './primitives/dropdown.js';
function CommandMenu({ label, icon, scope, items, onAction, container }) {
    const kind = scope.kind || 'service';
    return _jsxs(DropdownMenu, { children: [_jsx(DropdownMenuTrigger, { asChild: true, children: _jsx("button", { type: "button", className: "button icon-button quiet", "data-action": kind === 'service' ? 'service-menu' : kind === 'file-row' ? 'file-menu' : kind === 'agent' ? 'agent-menu' : kind === 'library' ? 'catalog-more' : 'work-menu', "data-kind": scope.libraryKind, "data-name": scope.name, "data-path": scope.path, "data-id": scope.work, "data-menu-scope": kind, "aria-label": label, children: _jsx("span", { dangerouslySetInnerHTML: { __html: icon } }) }) }), _jsx(DropdownMenuContent, { container: container, onCloseAutoFocus: event => { if (kind === 'library' && document.querySelector('dialog:modal:not(#core-settings-dialog)'))
                    event.preventDefault(); }, "data-menu-scope": kind, "data-menu-epoch": scope.epoch, "data-menu-work": scope.work, "data-menu-service": scope.service, children: items.map(item => _jsxs(React.Fragment, { children: [item.separatorBefore && _jsx(DropdownMenuSeparator, {}), _jsxs(DropdownMenuItem, { disabled: item.disabled, "data-kind": scope.libraryKind, "data-name": scope.name, "data-path": scope.path, "data-action": item.action, "data-id": kind === 'service' ? undefined : scope.work, "data-menu-scope": kind === 'service' ? undefined : kind, "data-menu-epoch": kind === 'service' ? undefined : scope.epoch, className: item.danger ? 'danger' : undefined, "aria-label": item.label, "aria-pressed": item.pressed, onSelect: event => { if (event.target instanceof HTMLElement)
                                onAction(event.target); }, children: [_jsx("span", { dangerouslySetInnerHTML: { __html: item.icon } }), item.label] })] }, item.action)) })] });
}
/** The host owns this leaf and must dispose it after detaching the container. */
export function mountCommandMenu(container) {
    const root = createRoot(container);
    return { render(props) { flushSync(() => root.render(_jsx(CommandMenu, { ...props }))); }, dispose() { root.unmount(); } };
}
//# sourceMappingURL=command-menu.js.map