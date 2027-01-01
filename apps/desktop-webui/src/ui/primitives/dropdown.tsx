import * as React from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { cn } from '../cn.js';

const RootCloseContext = React.createContext<(() => void) | null>(null);
/** Command menus are non-modal unless explicitly requested. */
export function DropdownMenu({ modal = false, open, defaultOpen, onOpenChange, ...props }: React.ComponentProps<typeof Menu.Root>) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen ?? false);
  const setOpen = (next: boolean) => { if (open === undefined) setUncontrolledOpen(next); onOpenChange?.(next); };
  return <RootCloseContext.Provider value={() => setOpen(false)}><Menu.Root modal={modal} open={open ?? uncontrolledOpen} onOpenChange={setOpen} {...props} /></RootCloseContext.Provider>;
}
export const DropdownMenuTrigger = Menu.Trigger;
export const DropdownMenuGroup = Menu.Group;
export const DropdownMenuLabel = Menu.Label;
export const DropdownMenuRadioGroup = Menu.RadioGroup;
const SubCloseContext = React.createContext<(() => void) | null>(null);
export function DropdownMenuSub({ open, defaultOpen, onOpenChange, ...props }: React.ComponentProps<typeof Menu.Sub>) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen ?? false);
  const setOpen = (next: boolean) => { if (open === undefined) setUncontrolledOpen(next); onOpenChange?.(next); };
  return <SubCloseContext.Provider value={() => setOpen(false)}><Menu.Sub open={open ?? uncontrolledOpen} onOpenChange={setOpen} {...props} /></SubCloseContext.Provider>;
}
export const DropdownMenuPortal = Menu.Portal;
// Fullscreen elements occupy the browser top layer; a portal under body is
// otherwise visible to the DOM but cannot receive pointer events there.
function usePortalContainer() {
  return React.useSyncExternalStore(
    (notify) => { document.addEventListener('fullscreenchange', notify); return () => document.removeEventListener('fullscreenchange', notify); },
    () => document.fullscreenElement,
    () => null,
  );
}
const contentClass = 'z-[1004] min-w-40 rounded-control border border-border bg-surface p-1 text-sm text-ink shadow-lg';
const itemClass = 'relative flex cursor-default select-none items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-accent-soft data-[disabled]:pointer-events-none data-[disabled]:opacity-50';
export const DropdownMenuContent = React.forwardRef<React.ElementRef<typeof Menu.Content>, React.ComponentPropsWithoutRef<typeof Menu.Content> & { container?: HTMLElement | null }>(function DropdownMenuContent({ className, sideOffset = 4, container: owner, onPointerDownOutside, onFocusOutside, onCloseAutoFocus, ...props }, ref) {
  const content = React.useRef<HTMLDivElement | null>(null);
  const fullscreen = usePortalContainer();
  const container = owner && (!fullscreen || fullscreen.contains(owner)) ? owner : fullscreen;
  const closeRoot = React.useContext(RootCloseContext);
  const outsideFocus = React.useRef<Element | null>(null);
  React.useEffect(() => {
    let outside = false;
    const inside = (event: PointerEvent) => {
      const node = document.elementFromPoint(event.clientX, event.clientY);
      return !!node && (!!content.current?.contains(node) || !!node.closest('[role="menu"]') || !!node.closest('[data-state="open"][aria-haspopup="menu"]'));
    };
    const down = (event: PointerEvent) => { if (event.button === 0) outside = !inside(event); };
    const up = (event: PointerEvent) => {
      if (event.button === 0 && outside && inside(event)) event.stopPropagation();
      if (event.button === 0 && outside && !inside(event)) {
        // Preserve the user's new focus when a complete outside click closes the menu.
        const active = document.activeElement;
        outsideFocus.current = active && active !== document.body && !active.closest('[role="menu"]') ? active : null;
        closeRoot?.();
      }
      outside = false;
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointerup', up, true); };
  }, [closeRoot]);
  return <Menu.Portal container={container}><Menu.Content ref={node => { content.current = node; if (typeof ref === 'function') ref(node); else if (ref) ref.current = node; }} sideOffset={sideOffset} className={cn(contentClass, className)} onCloseAutoFocus={event => {
    onCloseAutoFocus?.(event);
    if (outsideFocus.current && document.activeElement === outsideFocus.current) event.preventDefault();
    outsideFocus.current = null;
    // FocusScope runs close autofocus asynchronously. An earlier instance must
    // not steal focus from a menu reopened before its cleanup timer fires.
    const closing = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    const triggerId = closing?.getAttribute('aria-labelledby');
    const trigger = triggerId ? document.getElementById(triggerId) : null;
    const currentId = trigger?.getAttribute('aria-controls');
    const current = currentId && document.getElementById(currentId);
    if (current && current !== closing && current.getAttribute('data-state') === 'open') event.preventDefault();
  }} onPointerDownOutside={event => { onPointerDownOutside?.(event); event.preventDefault(); }} onFocusOutside={event => { onFocusOutside?.(event); event.preventDefault(); }} {...props} /></Menu.Portal>;
});
export const DropdownMenuSubContent = React.forwardRef<React.ElementRef<typeof Menu.SubContent>, React.ComponentPropsWithoutRef<typeof Menu.SubContent>>(function DropdownMenuSubContent({ className, onEscapeKeyDown, ...props }, ref) {
  const container = usePortalContainer();
  const close = React.useContext(SubCloseContext);
  const content = React.useRef<HTMLDivElement | null>(null);
  return <Menu.Portal container={container}><Menu.SubContent ref={node => { content.current = node; if (typeof ref === 'function') ref(node); else if (ref) ref.current = node; }} className={cn(contentClass, className)} onEscapeKeyDown={event => {
    onEscapeKeyDown?.(event);
    if (event.defaultPrevented || !close) return;
    // Radix closes the root on Escape by default; close only this level instead.
    event.preventDefault();
    const triggerId = content.current?.getAttribute('aria-labelledby');
    close();
    if (triggerId) document.getElementById(triggerId)?.focus();
  }} {...props} /></Menu.Portal>;
});
export const DropdownMenuItem = React.forwardRef<React.ElementRef<typeof Menu.Item>, React.ComponentPropsWithoutRef<typeof Menu.Item>>(function DropdownMenuItem({ className, ...props }, ref) { return <Menu.Item ref={ref} className={cn(itemClass, className)} {...props} />; });
export const DropdownMenuSubTrigger = React.forwardRef<React.ElementRef<typeof Menu.SubTrigger>, React.ComponentPropsWithoutRef<typeof Menu.SubTrigger>>(function DropdownMenuSubTrigger({ className, ...props }, ref) { return <Menu.SubTrigger ref={ref} className={cn(itemClass, className)} {...props} />; });
export const DropdownMenuCheckboxItem = React.forwardRef<React.ElementRef<typeof Menu.CheckboxItem>, React.ComponentPropsWithoutRef<typeof Menu.CheckboxItem>>(function DropdownMenuCheckboxItem({ className, children, ...props }, ref) { return <Menu.CheckboxItem ref={ref} className={cn(itemClass, 'pl-7', className)} {...props}><Menu.ItemIndicator className="absolute left-2">✓</Menu.ItemIndicator>{children}</Menu.CheckboxItem>; });
export const DropdownMenuRadioItem = React.forwardRef<React.ElementRef<typeof Menu.RadioItem>, React.ComponentPropsWithoutRef<typeof Menu.RadioItem>>(function DropdownMenuRadioItem({ className, children, ...props }, ref) { return <Menu.RadioItem ref={ref} className={cn(itemClass, 'pl-7', className)} {...props}><Menu.ItemIndicator className="absolute left-2">●</Menu.ItemIndicator>{children}</Menu.RadioItem>; });
export const DropdownMenuSeparator = React.forwardRef<React.ElementRef<typeof Menu.Separator>, React.ComponentPropsWithoutRef<typeof Menu.Separator>>(function DropdownMenuSeparator({ className, ...props }, ref) { return <Menu.Separator ref={ref} className={cn('my-1 h-px bg-border', className)} {...props} />; });
export function DropdownMenuShortcut({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) { return <span className={cn('ml-auto text-xs text-muted', className)} {...props} />; }
