import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from './primitives/dropdown.js';

export interface AccountMenuProps {
  label: string;
  avatar: string;
  moreIcon?: string;
  name?: string;
  recovery?: boolean;
  context: string[];
  languageLabel: string;
  languageIcon: string;
  choices: { id: string; label: string; selected: boolean }[];
  items: { action: string; label: string; icon: string; danger?: boolean; separatorBefore?: boolean; pendingLabel?: string }[];
  onAction: (element: HTMLElement) => void;
  onLocale: (locale: string) => void;
}

function AccountMenu(props: AccountMenuProps) {
  return <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className={props.moreIcon ? 'button icon-button quiet works-more-trigger' : props.recovery ? 'small' : 'account-button quiet'} data-action="account" data-ui-tip={props.moreIcon ? props.label : undefined} aria-label={props.label}>
    {props.moreIcon ? <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: props.moreIcon }} /> : props.recovery ? props.name : <><span className="avatar" dangerouslySetInnerHTML={{ __html: props.avatar }} />{props.name && <span className="works-account-name">{props.name}</span>}</>}
  </button></DropdownMenuTrigger>
    <DropdownMenuContent data-menu-scope="global-account" className="account-command-menu">
      {props.context.length > 0 && <div className="account-context">{props.context.map((line, index) => <span key={index}>{line}</span>)}</div>}
      {props.items.filter(item => !item.separatorBefore).map(item => <DropdownMenuItem key={item.action} data-action={item.action} onSelect={event => { if (event.target instanceof HTMLElement) props.onAction(event.target); }}><span dangerouslySetInnerHTML={{ __html: item.icon }} />{item.label}</DropdownMenuItem>)}
      <DropdownMenuSub><DropdownMenuSubTrigger data-action="language" data-language-trigger="menu"><span dangerouslySetInnerHTML={{ __html: props.languageIcon }} />{props.languageLabel}<span className="language-current">{props.choices.find(choice => choice.selected)?.label}</span> ›</DropdownMenuSubTrigger>
        <DropdownMenuSubContent><DropdownMenuRadioGroup value={props.choices.find(choice => choice.selected)?.id} onValueChange={props.onLocale}>{props.choices.map(choice => <DropdownMenuRadioItem key={choice.id} value={choice.id} data-locale={choice.id}>{choice.label}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup></DropdownMenuSubContent>
      </DropdownMenuSub>
      {props.items.some(item => item.separatorBefore) && <DropdownMenuSeparator />}
      {props.items.filter(item => item.separatorBefore).map(item => <DropdownMenuItem key={item.action} data-action={item.action} disabled={!!item.pendingLabel} className={item.danger ? 'danger' : undefined} onSelect={event => { if (item.action === 'sign-out') event.preventDefault(); if (event.target instanceof HTMLElement) props.onAction(event.target); }}><span dangerouslySetInnerHTML={{ __html: item.icon }} />{item.pendingLabel ? <span role="status">{item.pendingLabel}</span> : item.label}</DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function mountAccountMenu(container: Element) {
  const root = createRoot(container);
  return { render(props: AccountMenuProps) { flushSync(() => root.render(<AccountMenu {...props} />)); }, dispose() { root.unmount(); } };
}
