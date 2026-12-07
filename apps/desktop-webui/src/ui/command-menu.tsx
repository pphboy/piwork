import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from './primitives/dropdown.js';

export interface CommandMenuProps {
  label: string;
  icon: string;
  scope: { epoch: string; work: string; service?: string; kind?: 'service' | 'work-row' | 'work-header' };
  items: { action: string; label: string; icon: string; pressed?: boolean; separatorBefore?: boolean; danger?: boolean }[];
  onAction: (element: HTMLElement) => void;
}
function CommandMenu({ label, icon, scope, items, onAction }: CommandMenuProps) {
  const kind = scope.kind || 'service';
  return <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className="icon-button quiet" data-action={kind === 'service' ? 'service-menu' : 'work-menu'} data-id={scope.work} data-menu-scope={kind} aria-label={label}><span dangerouslySetInnerHTML={{ __html: icon }} /></button></DropdownMenuTrigger>
    <DropdownMenuContent data-menu-scope={kind} data-menu-epoch={scope.epoch} data-menu-work={scope.work} data-menu-service={scope.service}>
      {items.map(item => <React.Fragment key={item.action}>{item.separatorBefore && <DropdownMenuSeparator />}<DropdownMenuItem data-action={item.action} data-id={kind === 'service' ? undefined : scope.work} data-menu-scope={kind === 'service' ? undefined : kind} data-menu-epoch={kind === 'service' ? undefined : scope.epoch} className={item.danger ? 'danger' : undefined} aria-label={item.label} aria-pressed={item.pressed} onSelect={event => { if (event.target instanceof HTMLElement) onAction(event.target); }}><span dangerouslySetInnerHTML={{ __html: item.icon }} />{item.label}</DropdownMenuItem></React.Fragment>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
/** The host owns this leaf and must dispose it after detaching the container. */
export function mountCommandMenu(container: Element) {
  const root: Root = createRoot(container);
  return { render(props: CommandMenuProps) { flushSync(() => root.render(<CommandMenu {...props} />)); }, dispose() { root.unmount(); } };
}
