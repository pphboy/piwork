import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Dialog, DialogContent, DialogTitle } from './primitives/dialog.js';

export interface PaletteCommand {
  id: string;
  label: string;
  context?: string;
  searchTerms?: readonly string[];
  /** Text or an element supplied by the caller, never interpreted as HTML. */
  icon?: React.ReactNode;
}
export interface CommandPaletteProps {
  commands: readonly PaletteCommand[];
  title: string;
  searchLabel: string;
  emptyLabel: string;
  /** Cancellation only (Escape or outside click). Caller closes and restores focus if its trigger is still valid. */
  onClose: () => void;
  /** Selection only. Caller closes, rechecks availability and handles focus/navigation/action. */
  onSelect: (id: string) => void;
}

export function filterPaletteCommands(commands: readonly PaletteCommand[], query: string): PaletteCommand[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  return commands.filter(command => {
    const text = [command.label, command.context ?? '', ...(command.searchTerms ?? [])].join(' ').toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  });
}

function CommandPalette({ container, ...props }: CommandPaletteProps & { container: Element }) {
  const [query, setQuery] = React.useState('');
  const [activeId, setActiveId] = React.useState<string>();
  const composing = React.useRef(false);
  const input = React.useRef<HTMLInputElement>(null);
  const listId = React.useId();
  const commands = filterPaletteCommands(props.commands, query);
  const activeIndex = Math.max(0, commands.findIndex(command => command.id === activeId));
  const active = commands[activeIndex];
  const optionId = (index: number) => `${listId}-option-${index}`;
  React.useEffect(() => {
    if (active) document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: 'nearest' });
  }, [active?.id, activeIndex, listId]);
  return <Dialog open onOpenChange={open => { if (!open) props.onClose(); }}>
    <DialogContent container={container} aria-describedby={undefined}
      className="!top-[12dvh] !translate-y-0 !w-[min(534px,calc(100vw-2rem))] !max-h-[75dvh] overflow-hidden"
      onOpenAutoFocus={event => { event.preventDefault(); input.current?.focus(); }}
      onCloseAutoFocus={event => event.preventDefault()}
      onEscapeKeyDown={event => { if (composing.current || event.isComposing) event.preventDefault(); }}>
      <DialogTitle className="sr-only">{props.title}</DialogTitle>
      <div className="flex items-center border-b border-border px-4 py-2">
        <input ref={input} className="w-full bg-transparent py-2 text-ink outline-none" value={query}
          aria-label={props.searchLabel} placeholder={props.searchLabel} role="combobox" aria-expanded="true"
          aria-controls={listId} aria-activedescendant={active ? optionId(activeIndex) : undefined} aria-autocomplete="list"
          onChange={event => { setQuery(event.target.value); setActiveId(undefined); }}
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
          onKeyDown={event => {
            if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (commands.length) setActiveId(commands[(activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + commands.length) % commands.length].id);
            } else if (event.key === 'Enter') {
              event.preventDefault();
              if (active) props.onSelect(active.id);
            }
          }} />
      </div>
      <div id={listId} role="listbox" aria-label={props.title} className="max-h-[min(400px,55dvh)] overflow-auto p-1.5">
        {commands.map((command, index) => <button type="button" role="option" id={optionId(index)} key={command.id}
          aria-selected={index === activeIndex} tabIndex={-1}
          className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-sm hover:bg-soft focus-visible:outline focus-visible:outline-2 data-[active=true]:bg-soft"
          data-active={index === activeIndex} onPointerMove={() => setActiveId(command.id)} onClick={() => props.onSelect(command.id)}>
          {command.icon && <span aria-hidden="true">{command.icon}</span>}
          <span className="min-w-0 flex-1 truncate">{command.label}</span>
          {command.context && <span className="truncate text-xs text-muted">{command.context}</span>}
        </button>)}
        {!commands.length && <p role="status" className="px-3 py-4 text-sm text-muted">{props.emptyLabel}</p>}
      </div>
    </DialogContent>
  </Dialog>;
}

/** Render/update with fresh executable commands; dispose when closed. No focus restoration is implicit. */
export function mountCommandPalette(container: Element) {
  const root = createRoot(container);
  return {
    render(props: CommandPaletteProps) { flushSync(() => root.render(<CommandPalette container={container} {...props} />)); },
    dispose() { root.unmount(); },
  };
}
