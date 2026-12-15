import { t } from './locale.js';
import { inspectorPanel } from './work-inspector.js';
const escape = (text) => text.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
export function requestListInspector(input, controls) {
    const { workName, serviceName, rows } = input;
    const options = [...new Set([...input.sources, ...(serviceName ? [serviceName] : [])])];
    return inspectorPanel({ id: 'request-inspector', title: t('pi.title'), leading: controls.icon, close: controls.close, body: `
    <div class="request-work-name"><strong>${escape(workName)}</strong><span>${escape(serviceName || t('pi.allRequests'))}</span></div>
    <div class="request-filter"><label for="pi-service-filter">${t('pi.source')}</label>
      <select id="pi-service-filter"><option value="">${t('pi.allSources')}</option>${options.map(name => `<option value="${escape(name)}" ${name === serviceName ? 'selected' : ''}>${escape(name)}</option>`).join('')}</select>${input.filterAction}
    </div>${input.feedback}
    <div class="request-list">${rows.map(row => `<article class="request-row" data-message-key="request:${escape(row.id)}">
      <button type="button" class="button quiet request-row-button" data-action="pi-request-detail" data-id="${escape(row.id)}">
        <strong>${escape(row.goal)}</strong>${input.forwardIcon}
        <small>${escape(row.source)} · ${escape(row.updated)}</small>${row.status}
        ${row.historical ? `<small class="request-historical">${t('pi.historical')}</small>` : ''}
      </button>${row.feedback}</article>`).join('') || input.emptyOrLoading}</div>
    ${input.more ? `<div class="request-more">${input.more}</div>` : ''}` });
}
export function requestDetailInspector(input, controls) {
    return inspectorPanel({ id: 'request-inspector', title: t('pi.request'), leading: controls.back || controls.icon, close: controls.close,
        body: `<div data-message-key="detail:${escape(input.requestId)}">${input.body}</div>`, footer: input.actions });
}
//# sourceMappingURL=request-inspector.js.map