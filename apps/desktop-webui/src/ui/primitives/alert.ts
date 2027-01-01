/** Compiled from Mantine Alert by scripts/alert-template.mjs. */
declare const __PIWORK_ALERT__: string;

type Slots = { classes?: string; icon?: string; id?: string; urgent?: boolean };
/** Content and icons are escaped by their owner, just like the enclosing template.
 * Never substitute a user message as a class, attribute, or replacement pattern. */
export function alertMarkup(tone: string, html: string, slots: Slots = {}): string {
  const level = ['success', 'error', 'warning', 'unknown', 'info', 'danger'].includes(tone) ? tone : 'info';
  const values: Record<string, string> = {
    PW_CLASSES: [slots.classes, level].filter(Boolean).join(' ').replace(/[^a-z0-9 _-]/gi, ''),
    PW_ROLE: (slots.urgent ?? (level === 'error' || level === 'danger')) ? 'alert' : 'status',
    PW_ID: slots.id ? 'id="' + slots.id.replace(/[^a-z0-9_-]/gi, '') + '"' : '',
    PW_MESSAGE: html,
    PW_ICON: slots.icon || '',
  };
  return __PIWORK_ALERT__.replace(/PW_(?:CLASSES|ROLE|ID|MESSAGE|ICON)/g, key => values[key]);
}
