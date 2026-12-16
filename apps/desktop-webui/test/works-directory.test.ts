import assert from 'node:assert/strict';
import test from 'node:test';
const { createRecentWorks, projectWorks, workInitial } = await import(new URL('../browser/works-directory.js', import.meta.url).href);
type DirectoryWork = { id: string; name: string; status: string; accessRevoked?: boolean };

const works: DirectoryWork[] = [
  { id: 'work-b-full-id', name: 'Beta', status: 'Stopped' },
  { id: 'work-a-full-id', name: 'Alpha', status: 'Ready' },
  { id: 'work-c-full-id', name: 'Gamma', status: 'Failed' },
  { id: 'revoked', name: 'Hidden', status: 'Ready', accessRevoked: true },
];

test('directory sorts, searches full ID or name, and counts real visible statuses', () => {
  const all = projectWorks(works);
  assert.deepEqual(all.items.map((w: DirectoryWork) => w.name), ['Alpha', 'Beta', 'Gamma']);
  assert.deepEqual(all.counts, { Stopped: 1, Ready: 1, Failed: 1 });
  assert.equal(all.total, 3);
  assert.deepEqual(projectWorks(works, 'WORK-A-FULL-ID').items.map((w: DirectoryWork) => w.name), ['Alpha']);
  assert.deepEqual(projectWorks(works, 'et', 'Stopped').items.map((w: DirectoryWork) => w.name), ['Beta']);
  assert.deepEqual(projectWorks(works, '', 'Ready').items.map((w: DirectoryWork) => w.name), ['Alpha']);
  assert.deepEqual(projectWorks([], '').items, []);
  assert.deepEqual(projectWorks(works, 'missing').items, []);
});

test('recent reflects only recorded visits, intersections, removal and identity clear', () => {
  const recent = createRecentWorks();
  assert.deepEqual(recent.select(works), []);
  recent.record('work-a-full-id');
  recent.record('work-b-full-id');
  recent.record('work-a-full-id');
  recent.record('missing');
  assert.deepEqual(recent.select(works).map((w: DirectoryWork) => w.id), ['work-a-full-id']);
  assert.deepEqual(recent.select([], ''), []); // incomplete list never invents entries or prunes
  assert.deepEqual(recent.select(works, 'a'), []);
  assert.deepEqual(recent.select(works).map((w: DirectoryWork) => w.id), ['work-a-full-id']);
  recent.remove('work-a-full-id');
  assert.deepEqual(recent.select(works), []);
  recent.record('work-a-full-id');
  recent.prune(new Set(['work-b-full-id']));
  assert.deepEqual(recent.select(works), []);
  recent.record('work-a-full-id');
  recent.bind(null);
  assert.deepEqual(recent.select(works), []);
});

test('recent is most-recent-first and limited to five actual ready visits', () => {
  const recent = createRecentWorks();
  const ready: DirectoryWork[] = Array.from({ length: 7 }, (_, i) => ({ id: String(i), name: String(i), status: 'Ready' }));
  ready.forEach(w => recent.record(w.id));
  recent.record('2');
  assert.deepEqual(recent.select(ready).map((w: DirectoryWork) => w.id), ['2', '6', '5', '4', '3']);
});

test('session visits restore only for the confirmed scope and persist removals', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } };
  const first = createRecentWorks(storage);
  first.bind('core-a:user-a');
  first.record('work-a-full-id');
  first.record('work-b-full-id');
  first.record('work-a-full-id');
  const restored = createRecentWorks(storage);
  restored.bind('core-a:user-a');
  const ready = works.map(w => ({ ...w, status: 'Ready' }));
  assert.deepEqual(restored.select(ready).map((w: DirectoryWork) => w.id), ['work-a-full-id', 'work-b-full-id']);
  restored.prune(new Set(['work-b-full-id']));
  const afterPrune = createRecentWorks(storage);
  afterPrune.bind('core-a:user-a');
  assert.deepEqual(afterPrune.select(ready).map((w: DirectoryWork) => w.id), ['work-b-full-id']);
  afterPrune.remove('work-b-full-id');
  const removed = createRecentWorks(storage);
  removed.bind('core-a:user-a');
  assert.deepEqual(removed.select(ready), []);
  first.record('work-a-full-id');
  const other = createRecentWorks(storage);
  other.bind('core-b:user-a');
  assert.deepEqual(other.select(ready), []);
  const switchedBack = createRecentWorks(storage);
  switchedBack.bind('core-a:user-a');
  assert.deepEqual(switchedBack.select(ready), []);
  first.record('work-a-full-id');
  first.bind(null);
  const signedOut = createRecentWorks(storage);
  signedOut.bind('core-a:user-a');
  assert.deepEqual(signedOut.select(ready), []);
});

test('a confirmed session without a scope keeps only page-local visits', () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  const recent = createRecentWorks(storage);
  recent.bind('confirmed-scope');
  recent.record('work-a-full-id');
  recent.bind('');
  assert.deepEqual(recent.select(works), []);
  recent.record('work-a-full-id');
  recent.bind('');
  assert.equal(recent.select(works)[0].id, 'work-a-full-id');
  assert.equal(data.size, 0);
  recent.bind(null);
  assert.deepEqual(recent.select(works), []);
});

test('invalid or inaccessible session storage never blocks in-page visits', () => {
  for (const raw of ['not json', JSON.stringify({ scope: 's', ids: ['x', 'x'] }), JSON.stringify({ scope: 's', ids: [42] })]) {
    const recent = createRecentWorks({ getItem: () => raw, setItem: () => {}, removeItem: () => {} });
    recent.bind('s');
    assert.deepEqual(recent.select(works), []);
    recent.record('work-a-full-id');
    assert.equal(recent.select(works)[0].id, 'work-a-full-id');
  }
  const unavailable = createRecentWorks({ getItem: () => { throw Error(); }, setItem: () => { throw Error(); }, removeItem: () => { throw Error(); } });
  unavailable.bind('s');
  unavailable.record('work-a-full-id');
  assert.equal(unavailable.select(works)[0].id, 'work-a-full-id');
  unavailable.bind(null);
});

test('initial preserves Unicode graphemes and falls back to ID', () => {
  assert.equal(workInitial('  中文', 'id'), '中');
  assert.equal(workInitial('e\u0301clair', 'id'), 'E\u0301');
  assert.equal(workInitial('👩‍💻 tools', 'id'), '👩‍💻');
  assert.equal(workInitial(' ', 'abc'), 'A');
  assert.equal(workInitial('', ''), '');
});
