import type { Work, WorkStatus } from './models.js';

/** Only confirmed directory data belongs here; loading and read failures remain with the caller. */
export type DirectoryWork = Pick<Work, 'id' | 'name' | 'status' | 'accessRevoked'>;
export type DirectoryFilter = 'all' | WorkStatus;

export function projectWorks<T extends DirectoryWork>(works: readonly T[], query = '', filter: DirectoryFilter = 'all') {
  const visible = works.filter(work => !work.accessRevoked);
  const counts: Partial<Record<WorkStatus, number>> = {};
  for (const work of visible) counts[work.status] = (counts[work.status] ?? 0) + 1;
  const needle = query.trim().toLocaleLowerCase();
  const items = visible.filter(work => (filter === 'all' || work.status === filter)
    && (!needle || work.name.toLocaleLowerCase().includes(needle) || work.id.toLocaleLowerCase().includes(needle)))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { items, counts, total: visible.length };
}

/** One instance per page identity; record only after entering a confirmed Work. */
export function createRecentWorks() {
  let ids: string[] = [];
  return {
    record(id: string) {
      if (id) ids = [id, ...ids.filter(value => value !== id)];
    },
    remove(id: string) { ids = ids.filter(value => value !== id); },
    clear() { ids = []; },
    /** Call only with a confirmed complete visible directory, never a partial/failed read. */
    prune(visibleIds: ReadonlySet<string>) { ids = ids.filter(id => visibleIds.has(id)); },
    select<T extends DirectoryWork>(works: readonly T[], query = ''): T[] {
      if (query.trim()) return [];
      const byId = new Map(works.filter(work => !work.accessRevoked && work.status === 'Ready').map(work => [work.id, work]));
      return ids.flatMap(id => { const work = byId.get(id); return work ? [work] : []; }).slice(0, 5);
    },
  };
}

/** Keep composed characters and emoji sequences together; do not depend on Service metadata. */
export function workInitial(name: string, id: string): string {
  const source = name.trim() || id.trim();
  const first = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(source)[Symbol.iterator]().next().value?.segment;
  return first ? first.toLocaleUpperCase() : '';
}
