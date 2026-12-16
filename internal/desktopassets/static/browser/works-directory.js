export function projectWorks(works, query = '', filter = 'all') {
    const visible = works.filter(work => !work.accessRevoked);
    const counts = {};
    for (const work of visible)
        counts[work.status] = (counts[work.status] ?? 0) + 1;
    const needle = query.trim().toLocaleLowerCase();
    const items = visible.filter(work => (filter === 'all' || work.status === filter)
        && (!needle || work.name.toLocaleLowerCase().includes(needle) || work.id.toLocaleLowerCase().includes(needle)))
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return { items, counts, total: visible.length };
}
const recentStorageKey = 'piwork:recent-works:v1';
/** One instance per page identity; record only after entering a confirmed Work. */
export function createRecentWorks(storage) {
    let ids = [];
    let scope;
    const save = () => {
        if (!scope)
            return;
        try {
            storage?.setItem(recentStorageKey, JSON.stringify({ scope, ids }));
        }
        catch { /* memory remains usable */ }
    };
    return {
        /** A confirmed session without a usable scope can only record page-local visits. */
        bind(next) {
            if (next === null) {
                ids = [];
                if (scope === null)
                    return;
                scope = null;
                try {
                    storage?.removeItem(recentStorageKey);
                }
                catch { /* storage is optional */ }
                return;
            }
            if (scope === next)
                return;
            scope = next;
            ids = [];
            if (!scope) {
                try {
                    storage?.removeItem(recentStorageKey);
                }
                catch { /* storage is optional */ }
                return;
            }
            try {
                const raw = storage?.getItem(recentStorageKey);
                const value = raw ? JSON.parse(raw) : null;
                if (value && value.scope === scope && Array.isArray(value.ids)
                    && value.ids.every((id) => typeof id === 'string' && id.length > 0)
                    && new Set(value.ids).size === value.ids.length)
                    ids = value.ids;
                else if (raw)
                    storage?.removeItem(recentStorageKey);
            }
            catch { /* invalid or inaccessible storage falls back to memory */ }
        },
        record(id) {
            if (!id || ids[0] === id)
                return;
            ids = [id, ...ids.filter(value => value !== id)];
            save();
        },
        remove(id) {
            if (!ids.includes(id))
                return;
            ids = ids.filter(value => value !== id);
            save();
        },
        /** Call only with a confirmed complete visible directory, never a partial/failed read. */
        prune(visibleIds) {
            const kept = ids.filter(id => visibleIds.has(id));
            if (kept.length === ids.length)
                return;
            ids = kept;
            save();
        },
        select(works, query = '') {
            if (query.trim())
                return [];
            const byId = new Map(works.filter(work => !work.accessRevoked && work.status === 'Ready').map(work => [work.id, work]));
            return ids.flatMap(id => { const work = byId.get(id); return work ? [work] : []; }).slice(0, 5);
        },
    };
}
/** Keep composed characters and emoji sequences together; do not depend on Service metadata. */
export function workInitial(name, id) {
    const source = name.trim() || id.trim();
    const first = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(source)[Symbol.iterator]().next().value?.segment;
    return first ? first.toLocaleUpperCase() : '';
}
//# sourceMappingURL=works-directory.js.map