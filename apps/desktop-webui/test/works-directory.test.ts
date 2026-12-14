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
  recent.clear(); // identity change
  assert.deepEqual(recent.select(works), []);
});

test('recent is most-recent-first and limited to five actual ready visits', () => {
  const recent = createRecentWorks();
  const ready: DirectoryWork[] = Array.from({ length: 7 }, (_, i) => ({ id: String(i), name: String(i), status: 'Ready' }));
  ready.forEach(w => recent.record(w.id));
  recent.record('2');
  assert.deepEqual(recent.select(ready).map((w: DirectoryWork) => w.id), ['2', '6', '5', '4', '3']);
});

test('initial preserves Unicode graphemes and falls back to ID', () => {
  assert.equal(workInitial('  中文', 'id'), '中');
  assert.equal(workInitial('e\u0301clair', 'id'), 'E\u0301');
  assert.equal(workInitial('👩‍💻 tools', 'id'), '👩‍💻');
  assert.equal(workInitial(' ', 'abc'), 'A');
  assert.equal(workInitial('', ''), '');
});
