import * as React from 'react';
import * as AlertPrimitive from '@radix-ui/react-alert-dialog';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '../cn.js';

type SharedIconRenderer = (name: string, size?: number) => string | undefined;
let renderSharedIcon: SharedIconRenderer | undefined;
/** The host supplies the one shared icon renderer; UI modules never import feature code. */
export function provideDialogIcons(renderer: SharedIconRenderer) {
  renderSharedIcon = renderer;
}

const ModalContext = React.createContext(true);
function ModalRoot({ modal = true, ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <ModalContext.Provider value={modal}><DialogPrimitive.Root modal={modal} {...props} /></ModalContext.Provider>;
}
export const Dialog = ModalRoot;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = React.forwardRef<React.ElementRef<typeof DialogPrimitive.Title>, React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>>(function DialogTitle({ className, ...props }, ref) {
  return <DialogPrimitive.Title ref={ref} className={cn('desktop-dialog-title', className)} {...props} />;
});
export function DialogHeader({ className, ...props }: React.ComponentPropsWithoutRef<'header'>) {
  return <header className={cn('desktop-dialog-header', className)} {...props} />;
}
export function DialogHeaderClose({ label }: { label: string }) {
  return <DialogPrimitive.Close className="desktop-dialog-close" aria-label={label} data-ui-tip={label} dangerouslySetInnerHTML={{ __html: renderSharedIcon?.('close') ?? '' }} />;
}
export const DialogDescription = DialogPrimitive.Description;
export const DialogPortal = DialogPrimitive.Portal;

function ModalOverlay({ className }: { className?: string }) {
  const modal = React.useContext(ModalContext);
  return modal ? <div data-piwork-modal-overlay="" aria-hidden="true" className={cn('pointer-events-auto fixed inset-0 z-[1002] bg-black/40', className)} /> : null;
}

export const DialogContent = React.forwardRef<React.ElementRef<typeof DialogPrimitive.Content>, React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { container?: Element | DocumentFragment | null }>(function DialogContent({ className, children, container, ...props }, ref) {
  const positioned = 'fixed left-1/2 top-1/2 z-[1003] w-[min(var(--dialog-width),calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2';
  return <DialogPrimitive.Portal container={container}><ModalOverlay className="desktop-dialog-backdrop" /><DialogPrimitive.Content ref={ref} className={cn(positioned, 'desktop-dialog-surface desktop-dialog-layout', className)} {...props}>{children}</DialogPrimitive.Content></DialogPrimitive.Portal>;
});

export interface SheetContentProps extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> { side?: 'left' | 'right' | 'top' | 'bottom' }
const sides = {
  left: 'inset-y-0 left-0 h-full w-[min(24rem,90vw)]', right: 'inset-y-0 right-0 h-full w-[min(24rem,90vw)]',
  top: 'inset-x-0 top-0 w-full max-h-[90vh]', bottom: 'inset-x-0 bottom-0 w-full max-h-[90vh]',
};
export const Sheet = ModalRoot;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetTitle = DialogPrimitive.Title;
export const SheetDescription = DialogPrimitive.Description;
export const SheetContent = React.forwardRef<React.ElementRef<typeof DialogPrimitive.Content>, SheetContentProps>(function SheetContent({ side = 'right', className, children, ...props }, ref) {
  return <DialogPrimitive.Portal><ModalOverlay /><DialogPrimitive.Content ref={ref} className={cn('fixed z-[1003] overflow-auto border border-border bg-surface p-5 text-ink shadow-xl', sides[side], className)} {...props}>{children}</DialogPrimitive.Content></DialogPrimitive.Portal>;
});

/** Keep focus on Cancel when the destructive dialog opens. No runtime style injection. */
export function Confirmation({ container, onCancel, children }: React.PropsWithChildren<{ container: Element; onCancel: () => void }>) {
  return <AlertPrimitive.Root open onOpenChange={open => { if (!open) onCancel(); }}>
    <AlertPrimitive.Portal container={container}>
      <ModalOverlay className="desktop-dialog-backdrop" />
      <AlertPrimitive.Content id="modal" aria-modal="true" className="desktop-dialog-surface desktop-dialog-layout desktop-confirmation"
        onCloseAutoFocus={event => event.preventDefault()}>{children}</AlertPrimitive.Content>
    </AlertPrimitive.Portal>
  </AlertPrimitive.Root>;
}
export const ConfirmationTitle = AlertPrimitive.Title;
export const ConfirmationDescription = AlertPrimitive.Description;
export const ConfirmationCancel = AlertPrimitive.Cancel;
export const ConfirmationAction = AlertPrimitive.Action;
