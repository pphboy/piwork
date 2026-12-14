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

export function workInspector(details: WorkInspectorDetails, controls: WorkInspectorControls): string {
  const text = (key: string) => escape(t(key));
  return `<section class="work-inspector" aria-labelledby="work-inspector-title">
    <header class="work-inspector-header">${controls.icon}<h2 id="work-inspector-title" tabindex="-1">${text('workMenu.info')}</h2>${controls.close}</header>
    <div class="work-inspector-body">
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
      ${controls.recovery}<div class="work-info-actions" role="group" aria-label="${text('workInfo.actions')}">${controls.actions}</div>
    </div>
  </section>`;
}
