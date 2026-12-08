import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Dialog, DialogContent, DialogDescription } from './primitives/dialog.js';
import { Title as DialogTitle } from '@radix-ui/react-dialog';
import { Button } from './primitives/button.js';

export interface StopConfirmationProps {
  title: string; body: string; preserved: string; impact: string; exportAfter?: string;
  cancel: string; confirm: string; workId: string; exportStop: boolean;
  onClose: () => void; onConfirm: (element: HTMLElement) => void;
}
export function mountStopConfirmation(container: Element) {
  const root = createRoot(container);
  return {
    render(props: StopConfirmationProps) {
      flushSync(() => root.render(<Dialog open onOpenChange={open => { if (!open) props.onClose(); }}>
        <DialogContent container={container} staticOverlay legacyLayout id="modal" aria-modal="true" onPointerDownOutside={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}>
          <div className="modal-head"><DialogTitle>{props.title}</DialogTitle></div>
          <div className="modal-body"><DialogDescription>{props.body}</DialogDescription><p>{props.preserved}</p><div className="impact-box">{props.impact}</div>{props.exportAfter && <p>{props.exportAfter}</p>}</div>
          <div className="modal-footer"><Button variant="outline" className="button" data-action="close-modal" onClick={props.onClose}>{props.cancel}</Button><Button variant="destructive" className="button danger-solid" data-action="confirm-stop" data-id={props.workId} data-export-stop={props.exportStop ? 'true' : undefined} onClick={event => props.onConfirm(event.currentTarget)}>{props.confirm}</Button></div>
        </DialogContent>
      </Dialog>));
    },
    dispose() { root.unmount(); },
  };
}
