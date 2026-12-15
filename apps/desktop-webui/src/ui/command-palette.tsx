import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './primitives/dialog.js';

type PaletteScope = 'work' | 'global';

export interface PaletteCommand {
  id: string;
  label: string;
  context?: string;
  scope?: PaletteScope;
  searchTerms?: readonly string[];
  /** Text or an element supplied by the caller, never interpreted as HTML. */
  icon?: React.ReactNode;
  /** Trusted SVG from the application's shared icon renderer, not user content. */
  iconMarkup?: string;
}
export interface CommandPaletteProps {
  commands: readonly PaletteCommand[];
  title: string;
  searchLabel: string;
  emptyLabel: string;
  closeLabel?: string;
  /** Localized display labels; the Work label includes the current Work name. Never searched. */
  groupLabels?: Readonly<Record<PaletteScope, string>>;
  keyHints?: { navigate: string; run: string };
  /** Trusted SVG from the application's shared icon renderer, not user content. */
  searchIconMarkup?: string;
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

/** Work commands first, then global; preserve the admitted order within each group. */
export function groupPaletteCommands(commands: readonly PaletteCommand[]) {
  const work: PaletteCommand[] = [], global: PaletteCommand[] = [], unscoped: PaletteCommand[] = [];
  for (const command of commands) {
    const group = command.scope === 'work' ? work : command.scope === 'global' ? global : unscoped;
    group.push(command);
  }
  const groups = [{ scope: 'work', commands: work }, { scope: 'global', commands: global }, { scope: undefined, commands: unscoped }] as const;
  return groups.filter(group => group.commands.length);
}

function PaletteIcon({ markup, children }: { markup?: string; children?: React.ReactNode }) {
  if (markup) return <span className="global-palette-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: markup }} />;
  return children ? <span className="global-palette-icon" aria-hidden="true">{children}</span> : null;
}

function CommandPalette({ container, ...props }: CommandPaletteProps & { container: Element }) {
  const [query, setQuery] = React.useState('');
  const [activeId, setActiveId] = React.useState<string>();
  const composing = React.useRef(false);
  const input = React.useRef<HTMLInputElement>(null);
  const listId = React.useId();
  const matches = filterPaletteCommands(props.commands, query);
  const groups = props.groupLabels ? groupPaletteCommands(matches) : [{ scope: undefined, commands: matches }];
  const commands = groups.flatMap(group => group.commands);
  const activeIndex = Math.max(0, commands.findIndex(command => command.id === activeId));
  const active = commands[activeIndex];
  const optionId = (id: string) => `${listId}-option-${encodeURIComponent(id)}`;
  const activeOptionId = active ? optionId(active.id) : undefined;
  React.useEffect(() => {
    if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView({ block: 'nearest' });
  }, [activeOptionId, activeIndex, query]);
  return <Dialog open onOpenChange={open => { if (!open) props.onClose(); }}>
    <DialogContent container={container} className="global-palette"
      onOpenAutoFocus={event => { event.preventDefault(); input.current?.focus(); }}
      onCloseAutoFocus={event => event.preventDefault()}
      onEscapeKeyDown={event => { if (composing.current || event.isComposing || event.keyCode === 229) event.preventDefault(); }}>
      <DialogTitle className="sr-only">{props.title}</DialogTitle>
      <div className="global-palette-search">
        <PaletteIcon markup={props.searchIconMarkup} />
        <input ref={input} value={query} autoComplete="off" spellCheck={false}
          aria-label={props.searchLabel} placeholder={props.searchLabel} role="combobox" aria-expanded="true"
          aria-controls={listId} aria-activedescendant={activeOptionId} aria-autocomplete="list"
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
        <DialogClose className="global-palette-dismiss" aria-label={props.closeLabel ?? 'Esc'}>Esc</DialogClose>
      </div>
      <div className="global-palette-results">
        <div id={listId} role="listbox" aria-label={props.title}>
          {groups.map(group => {
            const options = group.commands.map(command => <button type="button" role="option" id={optionId(command.id)} key={command.id}
              aria-selected={command.id === active?.id} tabIndex={-1} className="global-palette-option"
              onPointerMove={event => { if (event.pointerType === 'mouse') setActiveId(command.id); }}
              onClick={() => { if (!composing.current) props.onSelect(command.id); }}>
              <PaletteIcon markup={command.iconMarkup}>{command.icon}</PaletteIcon>
              <span className="global-palette-option-label">{command.label}</span>
              {!group.scope && command.context && <span className="global-palette-context">{command.context}</span>}
              {props.keyHints && <span className="global-palette-run-key" aria-hidden="true">↵</span>}
            </button>);
            if (!group.scope) return <React.Fragment key="unscoped">{options}</React.Fragment>;
            const heading = `${listId}-${group.scope}`;
            return <div key={group.scope} role="group" aria-labelledby={heading} className="global-palette-group">
              <div id={heading} className="global-palette-group-label">{props.groupLabels?.[group.scope]}</div>
              {options}
            </div>;
          })}
        </div>
        {!commands.length && <p role="status" className="global-palette-empty">{props.emptyLabel}</p>}
      </div>
      {props.keyHints && <DialogDescription asChild>
        <div className="global-palette-hints">
          <span><kbd>↑</kbd> <kbd>↓</kbd> {props.keyHints.navigate}</span>
          <span><kbd>↵</kbd> {props.keyHints.run}</span>
        </div>
      </DialogDescription>}
    </DialogContent>
  </Dialog>;
}

/** Render/update with fresh executable commands; dispose when closed. No focus restoration is implicit. */
export function mountCommandPalette(container: Element) {
  const root = createRoot(container);
  return {
    render(props: CommandPaletteProps) {
      flushSync(() => root.render(<CommandPalette container={container} {...props} />));
    },
    dispose() { root.unmount(); },
  };
}
