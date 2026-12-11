import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from './primitives/dropdown.js';

export interface CommandMenuProps {
  label: string;
  hint?: string;
  icon: string;
  scope: { epoch: string; work: string; service?: string; kind?: 'service' | 'work-row' | 'work-header' | 'file-row' | 'agent' | 'library'; path?: string; libraryKind?: 'skills' | 'packages'; name?: string };
  items: { action: string; label: string; icon: string; pressed?: boolean; separatorBefore?: boolean; danger?: boolean; disabled?: boolean }[];
  onAction: (element: HTMLElement) => void;
  container?: HTMLElement | null;
}
function CommandMenu({ label, hint, icon, scope, items, onAction, container }: CommandMenuProps) {
  const kind = scope.kind || 'service';
  return <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className="button icon-button quiet" data-action={kind === 'service' ? 'service-menu' : kind === 'file-row' ? 'file-menu' : kind === 'agent' ? 'agent-menu' : kind === 'library' ? 'catalog-more' : 'work-menu'} data-kind={scope.libraryKind} data-name={scope.name} data-path={scope.path} data-id={scope.work} data-menu-scope={kind} data-ui-tip={hint ?? label} aria-label={label}><span dangerouslySetInnerHTML={{ __html: icon }} /></button></DropdownMenuTrigger>
    <DropdownMenuContent container={container} onCloseAutoFocus={event => { if (kind === 'library' && document.querySelector('dialog:modal:not(#core-settings-dialog)')) event.preventDefault(); }} data-menu-scope={kind} data-menu-epoch={scope.epoch} data-menu-work={scope.work} data-menu-service={scope.service}>
      {items.map(item => <React.Fragment key={item.action}>{item.separatorBefore && <DropdownMenuSeparator />}<DropdownMenuItem disabled={item.disabled} data-kind={scope.libraryKind} data-name={scope.name} data-path={scope.path} data-action={item.action} data-id={kind === 'service' ? undefined : scope.work} data-menu-scope={kind === 'service' ? undefined : kind} data-menu-epoch={kind === 'service' ? undefined : scope.epoch} className={item.danger ? 'danger' : undefined} aria-label={item.label} aria-pressed={item.pressed} onSelect={event => { if (event.target instanceof HTMLElement) onAction(event.target); }}><span dangerouslySetInnerHTML={{ __html: item.icon }} />{item.label}</DropdownMenuItem></React.Fragment>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
/** The host owns this leaf and must dispose it after detaching the container. */
export function mountCommandMenu(container: Element) {
  const root: Root = createRoot(container);
  return { render(props: CommandMenuProps) { flushSync(() => root.render(<CommandMenu {...props} />)); }, dispose() { root.unmount(); } };
}
