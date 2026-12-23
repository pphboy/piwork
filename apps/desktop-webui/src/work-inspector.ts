import { t } from './locale.js';

interface WorkInspectorDetails {
  name: string;
  desired: string;
  id: string;
  network: string;
  account: string;
}

/** Markup from the Desktop control layer. It retains authority over the Work,
 * recovery actions and copy feedback; the right rail only presents them. */
interface WorkInspectorControls {
  icon: string;
  close: string;
  status: string;
  copyId: string;
  copyNetwork: string;
  recovery: string;
  actions: string;
}

const escape = (text: string) => text.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]!);

interface InspectorPanel {
  id: string;
  title: string;
  leading: string;
  kind?: string;
  close: string;
  body: string;
  footer?: string;
}

/** Shared right-rail chrome. Panels supply their own navigation and content. */
export function inspectorPanel({ id, title, leading, close, body, footer, kind }: InspectorPanel): string {
  return `<section id="${id}" class="work-inspector ${id}${kind ? ` ${kind}` : ''}" aria-labelledby="${id}-title">
    <header class="work-inspector-header">${leading}<h2 id="${id}-title" tabindex="-1">${escape(title)}</h2>${close}</header>
    <div class="work-inspector-body">${body}</div>${footer ? `<footer class="work-inspector-footer">${footer}</footer>` : ''}
  </section>`;
}

export function workInspector(details: WorkInspectorDetails, controls: WorkInspectorControls): string {
  const text = (key: string) => escape(t(key));
  return inspectorPanel({ id: 'work-inspector', title: t('workMenu.info'), leading: controls.icon, close: controls.close, body: `
      <dl class="work-summary" aria-label="${text('workInfo.summary')}">
        <div><dt class="sr-only">${text('workInfo.name')}</dt><dd class="work-info-name">${escape(details.name)}</dd></div>
        <div><dt class="sr-only">${text('workInfo.status')}</dt><dd class="work-info-state">${controls.status}</dd></div>
      </dl>
      <dl class="work-inspector-properties">
        <dt>${text('workInfo.desired')}</dt><dd>${escape(details.desired)}</dd>
        <dt>${text('workInfo.id')}</dt><dd><code>${escape(details.id)}</code>${controls.copyId}</dd>
        <dt>${text('workInfo.network')}</dt><dd><code>${escape(details.network || t('text.notProvided'))}</code>${details.network ? controls.copyNetwork : ''}</dd>
        <dt>${text('workInfo.owner')}</dt><dd>${escape(details.account)}</dd>
      </dl>
      ${controls.recovery}<div class="work-info-actions" role="group" aria-label="${text('workInfo.actions')}">${controls.actions}</div>` });
}
