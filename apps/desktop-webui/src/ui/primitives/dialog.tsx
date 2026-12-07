import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '../cn.js';

const ModalContext = React.createContext(true);
function ModalRoot({ modal = true, ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <ModalContext.Provider value={modal}><DialogPrimitive.Root modal={modal} {...props} /></ModalContext.Provider>;
}
export const Dialog = ModalRoot;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;
export const DialogPortal = DialogPrimitive.Portal;

function ModalOverlay() {
  const modal = React.useContext(ModalContext);
  return modal ? <div data-piwork-modal-overlay="" aria-hidden="true" className="pointer-events-auto fixed inset-0 z-[1002] bg-black/40" /> : null;
}

export const DialogContent = React.forwardRef<React.ElementRef<typeof DialogPrimitive.Content>, React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { container?: Element | DocumentFragment | null; staticOverlay?: boolean }>(function DialogContent({ className, children, container, staticOverlay: _staticOverlay, ...props }, ref) {
  return <DialogPrimitive.Portal container={container}><ModalOverlay /><DialogPrimitive.Content ref={ref} className={cn('fixed left-1/2 top-1/2 z-[1003] max-h-[90vh] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-control border border-border bg-surface p-5 text-ink shadow-xl', className)} {...props}>{children}</DialogPrimitive.Content></DialogPrimitive.Portal>;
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
