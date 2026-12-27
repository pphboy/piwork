import { renderChatMarkdown } from './chat-markdown.js';
import { t } from './locale.js';

type Mode = 'edit' | 'split' | 'preview';
type Format = 'heading' | 'bold' | 'italic' | 'strike' | 'code' | 'list' | 'quote' | 'link';
const modes = new Map<string, Mode>();
const tools: Record<Format | Mode, string> = {
  heading: '<path d="M5 5v14M19 5v14M5 12h14"/>',
  bold: '<path d="M6 4h7a4 4 0 010 8H6zM6 12h9a4 4 0 010 8H6z"/>',
  italic: '<path d="M11 4h9M4 20h9M15.5 4l-7 16"/>',
  strike: '<path d="M17 6c-1-3-10-4-10 1 0 1 1 2 3 3M4 12h16M8 18c3 3 10 2 9-2"/>',
  code: '<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.3M3 12h.3M3 18h.3"/>',
  quote: '<path d="M5 6h5v7l-4 5M5 6v7h5M14 6h5v7l-4 5M14 6v7h5"/>',
  link: '<path d="M10 14l4-4M12 7l2-2a4 4 0 016 6l-3 3M12 17l-2 2a4 4 0 01-6-6l3-3"/>',
  edit: '<path d="M4 20l1-5L16 4l4 4L9 19zM13 7l4 4"/>',
  split: '<path d="M3 4h18v16H3zM12 4v16"/>',
  preview: '<path d="M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 11-6 0 3 3 0 016 0"/>',
};
const isMode = (key: string): key is Mode => ['edit', 'split', 'preview'].includes(key);

const metrics = (value: string) => t('md.lines', {
  count: value.split('\n').length,
  bytes: new TextEncoder().encode(value).length,
});

export function editorSaveMode(mode: 'auto' | 'manual') {
  return `<span data-save-mode="${mode}">${t(mode === 'auto' ? 'md.autoSave' : 'md.manualSave')}</span>`;
}

/** Keep the authoritative textarea, including its input, import and IME handlers.
 * Only the view preference survives unmount. Never persist draft text here. */
export function markdownField(id: string, original: string, value: string, enabled = true, fileState = ''): string {
  if (!enabled) return original;
  const mode = modes.get(id) ?? (id === 'create-agents' ? 'edit' : 'split');
  const buttons = Object.entries(tools).map(([key, path]) => {
    const label = t('md.' + key);
    const state = isMode(key) ? `aria-pressed="${mode === key}"` : 'class="md-format"';
    return `<button type="button" data-mark="${key}" ${state} title="${label}" aria-label="${label}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${path}</svg></button>`;
  });
  return `<div class="md-field" data-document="${id}" data-display="${mode}">
    <div class="md-bar" role="group" aria-label="${t('md.tools')}"><div class="md-tools">${buttons.slice(0, -3).join('')}</div><div class="md-mode">${buttons.slice(-3).join('')}</div></div>
    <div class="md-panes"><div class="md-source">${original}</div>
    <div class="md-render chat-markdown" tabindex="0" role="region" aria-label="${t('md.preview')}">${mode === 'edit' ? '' : renderChatMarkdown(value)}</div></div>
    ${fileState ? `<div class="md-status"><span>Markdown · <span data-md-metrics>${metrics(value)}</span></span>${fileState}</div>` : ''}
  </div>`;
}

export function markdownChange(source: string, start: number, end: number, format: Format) {
  const prefix = { heading: '## ', quote: '> ', list: '- ' }[format as 'heading' | 'quote' | 'list'];
  const from = prefix ? source.slice(0, start).lastIndexOf('\n') + 1 : start;
  const selected = source.slice(from, end);
  if (prefix) {
    const lines = selected.split('\n');
    const remove = lines.every(line => line.startsWith(prefix));
    const text = lines.map(line => remove ? line.slice(prefix.length) : prefix + line).join('\n');
    return { from, text, start: from + text.length, end: from + text.length };
  }
  const mark = format === 'bold' ? '**' : format === 'italic' ? '*' : format === 'strike' ? '~~' : format === 'link' ? '[' : '`';
  const suffix = format === 'link' ? '](https://)' : mark;
  return { from, text: mark + selected + suffix, start: start + mark.length, end: end + mark.length };
}

export function installMarkdownFields(doc: Document) {
  function refresh(area: HTMLTextAreaElement) {
    const wrapper = area.closest<HTMLElement>('.md-field');
    const summary = wrapper?.querySelector<HTMLElement>('[data-md-metrics]');
    if (summary) summary.textContent = metrics(area.value);
    const output = wrapper?.querySelector<HTMLElement>('.md-render');
    if (!output || wrapper?.dataset.display === 'edit') return;
    const top = output.scrollTop;
    output.innerHTML = renderChatMarkdown(area.value);
    output.scrollTop = top;
  }
  function format(area: HTMLTextAreaElement, key: Format) {
    if (area.readOnly || area.disabled) return;
    const change = markdownChange(area.value, area.selectionStart, area.selectionEnd, key);
    area.focus({ preventScroll: true });
    area.setSelectionRange(change.from, area.selectionEnd);
    // The native insert transaction keeps undo in the same history as typing.
    if (!doc.execCommand?.('insertText', false, change.text)) {
      area.setRangeText(change.text);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
    area.setSelectionRange(change.start, change.end);
  }
  doc.addEventListener('input', event => {
    if (event.target instanceof HTMLTextAreaElement && event.target.closest('.md-field')) refresh(event.target);
  });
  doc.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.isComposing || event.altKey || event.shiftKey) return;
    const area = event.target;
    if (!(area instanceof HTMLTextAreaElement) || !area.closest('.md-field')) return;
    const key = event.key.toLowerCase();
    if (key === 'b' || key === 'i') {
      event.preventDefault();
      format(area, key === 'b' ? 'bold' : 'italic');
    }
  });
  doc.addEventListener('click', event => {
    const button = event.target instanceof Element && event.target.closest<HTMLButtonElement>('button[data-mark]');
    if (!button) return;
    const parent = button.closest<HTMLElement>('.md-field');
    const area = parent?.querySelector('textarea');
    const key = button.dataset.mark!;
    if (!area || !parent || !Object.hasOwn(tools, key)) return;
    if (!isMode(key)) return format(area, key as Format);
    modes.set(parent.dataset.document!, key);
    parent.dataset.display = key;
    for (const option of parent.querySelectorAll<HTMLElement>('.md-mode button')) {
      option.setAttribute('aria-pressed', String(option.dataset.mark === key));
    }
    refresh(area);
    if (key === 'edit') area.focus({ preventScroll: true });
  });
}
