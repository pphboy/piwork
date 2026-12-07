import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { cn } from '../cn.js';
const RootCloseContext = React.createContext(null);
/** Command menus are non-modal unless explicitly requested. */
export function DropdownMenu({ modal = false, open, defaultOpen, onOpenChange, ...props }) {
    const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen ?? false);
    const setOpen = (next) => { if (open === undefined)
        setUncontrolledOpen(next); onOpenChange?.(next); };
    return _jsx(RootCloseContext.Provider, { value: () => setOpen(false), children: _jsx(Menu.Root, { modal: modal, open: open ?? uncontrolledOpen, onOpenChange: setOpen, ...props }) });
}
export const DropdownMenuTrigger = Menu.Trigger;
export const DropdownMenuGroup = Menu.Group;
export const DropdownMenuLabel = Menu.Label;
export const DropdownMenuRadioGroup = Menu.RadioGroup;
const SubCloseContext = React.createContext(null);
export function DropdownMenuSub({ open, defaultOpen, onOpenChange, ...props }) {
    const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen ?? false);
    const setOpen = (next) => { if (open === undefined)
        setUncontrolledOpen(next); onOpenChange?.(next); };
    return _jsx(SubCloseContext.Provider, { value: () => setOpen(false), children: _jsx(Menu.Sub, { open: open ?? uncontrolledOpen, onOpenChange: setOpen, ...props }) });
}
export const DropdownMenuPortal = Menu.Portal;
// Fullscreen elements occupy the browser top layer; a portal under body is
// otherwise visible to the DOM but cannot receive pointer events there.
function usePortalContainer() {
    return React.useSyncExternalStore((notify) => { document.addEventListener('fullscreenchange', notify); return () => document.removeEventListener('fullscreenchange', notify); }, () => document.fullscreenElement, () => null);
}
const contentClass = 'z-[1004] min-w-40 rounded-control border border-border bg-surface p-1 text-sm text-ink shadow-lg';
const itemClass = 'relative flex cursor-default select-none items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-accent-soft data-[disabled]:pointer-events-none data-[disabled]:opacity-50';
export const DropdownMenuContent = React.forwardRef(function DropdownMenuContent({ className, sideOffset = 4, container: owner, onPointerDownOutside, onFocusOutside, onCloseAutoFocus, ...props }, ref) {
    const content = React.useRef(null);
    const fullscreen = usePortalContainer();
    const container = owner && (!fullscreen || fullscreen.contains(owner)) ? owner : fullscreen;
    const closeRoot = React.useContext(RootCloseContext);
    React.useEffect(() => {
        let outside = false;
        const inside = (event) => {
            const node = document.elementFromPoint(event.clientX, event.clientY);
            return !!node && (!!content.current?.contains(node) || !!node.closest('[role="menu"]') || !!node.closest('[data-state="open"][aria-haspopup="menu"]'));
        };
        const down = (event) => { if (event.button === 0)
            outside = !inside(event); };
        const up = (event) => {
            if (event.button === 0 && outside && inside(event))
                event.stopPropagation();
            if (event.button === 0 && outside && !inside(event)) {
                // A full outside click closes the whole menu, even with a submenu open.
                closeRoot?.();
            }
            outside = false;
        };
        document.addEventListener('pointerdown', down, true);
        document.addEventListener('pointerup', up, true);
        return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointerup', up, true); };
    }, [closeRoot]);
    return _jsx(Menu.Portal, { container: container, children: _jsx(Menu.Content, { ref: node => { content.current = node; if (typeof ref === 'function')
                ref(node);
            else if (ref)
                ref.current = node; }, sideOffset: sideOffset, className: cn(contentClass, className), onCloseAutoFocus: event => {
                onCloseAutoFocus?.(event);
                // FocusScope runs close autofocus asynchronously. An earlier instance must
                // not steal focus from a menu reopened before its cleanup timer fires.
                const closing = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
                const triggerId = closing?.getAttribute('aria-labelledby');
                const trigger = triggerId ? document.getElementById(triggerId) : null;
                const currentId = trigger?.getAttribute('aria-controls');
                const current = currentId && document.getElementById(currentId);
                if (current && current !== closing && current.getAttribute('data-state') === 'open')
                    event.preventDefault();
            }, onPointerDownOutside: event => { onPointerDownOutside?.(event); event.preventDefault(); }, onFocusOutside: event => { onFocusOutside?.(event); event.preventDefault(); }, ...props }) });
});
export const DropdownMenuSubContent = React.forwardRef(function DropdownMenuSubContent({ className, onEscapeKeyDown, ...props }, ref) {
    const container = usePortalContainer();
    const close = React.useContext(SubCloseContext);
    const content = React.useRef(null);
    return _jsx(Menu.Portal, { container: container, children: _jsx(Menu.SubContent, { ref: node => { content.current = node; if (typeof ref === 'function')
                ref(node);
            else if (ref)
                ref.current = node; }, className: cn(contentClass, className), onEscapeKeyDown: event => {
                onEscapeKeyDown?.(event);
                if (event.defaultPrevented || !close)
                    return;
                // Radix closes the root on Escape by default; close only this level instead.
                event.preventDefault();
                const triggerId = content.current?.getAttribute('aria-labelledby');
                close();
                if (triggerId)
                    document.getElementById(triggerId)?.focus();
            }, ...props }) });
});
export const DropdownMenuItem = React.forwardRef(function DropdownMenuItem({ className, ...props }, ref) { return _jsx(Menu.Item, { ref: ref, className: cn(itemClass, className), ...props }); });
export const DropdownMenuSubTrigger = React.forwardRef(function DropdownMenuSubTrigger({ className, ...props }, ref) { return _jsx(Menu.SubTrigger, { ref: ref, className: cn(itemClass, className), ...props }); });
export const DropdownMenuCheckboxItem = React.forwardRef(function DropdownMenuCheckboxItem({ className, children, ...props }, ref) { return _jsxs(Menu.CheckboxItem, { ref: ref, className: cn(itemClass, 'pl-7', className), ...props, children: [_jsx(Menu.ItemIndicator, { className: "absolute left-2", children: "\u2713" }), children] }); });
export const DropdownMenuRadioItem = React.forwardRef(function DropdownMenuRadioItem({ className, children, ...props }, ref) { return _jsxs(Menu.RadioItem, { ref: ref, className: cn(itemClass, 'pl-7', className), ...props, children: [_jsx(Menu.ItemIndicator, { className: "absolute left-2", children: "\u25CF" }), children] }); });
export const DropdownMenuSeparator = React.forwardRef(function DropdownMenuSeparator({ className, ...props }, ref) { return _jsx(Menu.Separator, { ref: ref, className: cn('my-1 h-px bg-border', className), ...props }); });
export function DropdownMenuShortcut({ className, ...props }) { return _jsx("span", { className: cn('ml-auto text-xs text-muted', className), ...props }); }
//# sourceMappingURL=dropdown.js.map