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
/** One instance per page identity; record only after entering a confirmed Work. */
export function createRecentWorks() {
    let ids = [];
    return {
        record(id) {
            if (id)
                ids = [id, ...ids.filter(value => value !== id)];
        },
        remove(id) { ids = ids.filter(value => value !== id); },
        clear() { ids = []; },
        /** Call only with a confirmed complete visible directory, never a partial/failed read. */
        prune(visibleIds) { ids = ids.filter(id => visibleIds.has(id)); },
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