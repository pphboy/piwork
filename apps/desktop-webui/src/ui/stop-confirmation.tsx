import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Confirmation, ConfirmationCancel, ConfirmationAction, ConfirmationDescription, DialogHeader, ConfirmationTitle } from './primitives/dialog.js';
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
      flushSync(() => root.render(<Confirmation container={container} onCancel={props.onClose}>
          <DialogHeader><ConfirmationTitle className="desktop-dialog-title">{props.title}</ConfirmationTitle></DialogHeader>
          <div className="desktop-dialog-body"><ConfirmationDescription>{props.body}</ConfirmationDescription><p>{props.preserved}</p><div className="impact-box">{props.impact}</div>{props.exportAfter && <p>{props.exportAfter}</p>}</div>
          <div className="desktop-dialog-footer"><ConfirmationCancel asChild><Button variant="outline" className="button" data-action="close-modal">{props.cancel}</Button></ConfirmationCancel><ConfirmationAction asChild><Button variant="destructive" className="button danger-solid" data-action="confirm-stop" data-id={props.workId} data-export-stop={props.exportStop ? 'true' : undefined} onClick={event => { event.preventDefault(); props.onConfirm(event.currentTarget); }}>{props.confirm}</Button></ConfirmationAction></div>
      </Confirmation>));
    },
    dispose() { root.unmount(); },
  };
}
