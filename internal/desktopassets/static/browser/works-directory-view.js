import { stateText, t } from './locale.js';
import { workInitial } from './works-directory.js';
const statuses = ['Ready', 'Stopped', 'Failed', 'Degraded', 'Preparing', 'Starting', 'Stopping', 'Unknown', 'Deleted'];
const escape = (value) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const attributes = (work) => `data-action="open-work" data-id="${escape(work.id)}" href="#/work/${encodeURIComponent(work.id)}"`;
export function directoryFilters(current, counts, total) {
    return `<div class="works-filters">${['all', ...statuses].filter(key => key === 'all' || counts[key] || key === current).map(key => {
        const label = key === 'all' ? t('works.filterAll') : stateText(key);
        return `<button type="button" class="works-filter" data-action="filter-works" data-filter="${key}" aria-pressed="${current === key}"><span>${escape(label)}</span><span class="works-filter-count">${key === 'all' ? total : (counts[key] ?? 0)}</span></button>`;
    }).join('')}</div>`;
}
function initial(work) {
    return `<span class="works-initial" aria-hidden="true">${escape(workInitial(work.name, work.id))}</span>`;
}
export function recentWorkLinks(works) {
    if (!works.length)
        return '';
    return `<section class="works-recent" aria-labelledby="works-recent-title"><h2 id="works-recent-title">${escape(t('works.recent'))}</h2><div class="works-recent-items">${works.map(work => `<a class="works-recent-item" ${attributes(work)} title="${escape(work.name)}">${initial(work)}<span>${escape(work.name)}</span></a>`).join('')}</div></section>`;
}
export function directoryRow(work, status, copy, quickAction) {
    const id = escape(work.id);
    return `<div class="work-row" id="work-row-${id}"><a class="work-name" ${attributes(work)} title="${escape(work.name)}">${initial(work)}<span><strong>${escape(work.name)}</strong></span></a><div class="work-status">${status}</div><div class="work-row-id"><code title="${id}">${id}</code>${copy}</div><div class="work-row-actions">${quickAction}<span id="work-command-row-${id}" data-ui-leaf data-work-command="row" data-work-id="${id}"></span></div></div>`;
}
//# sourceMappingURL=works-directory-view.js.map