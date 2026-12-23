import assert from 'node:assert/strict';
import test from 'node:test';
const { fileReadContextCurrent } = await import(new URL('../browser/file-read-feedback.js', import.meta.url).href);
const { ActionState } = await import(new URL('../browser/action-state.js', import.meta.url).href);

const original = { identity: 1, view: 'work:Files:/', choice: 3, path: '/other.txt' };
const readIntent = { key: 'read', kind: 'read', action: 'refresh-files', work: 'work', resource: original.path, label: 'Refresh', target: 'Original file' };

test('obsolete Files read ownership discards only its original read, never a newer record or unknown write', t => {
  const actions = new ActionState();
  t.after(() => actions.clear());
  const read = actions.begin(readIntent);
  const write = actions.begin({ key: 'write', kind: 'files', work: 'work', resource: '/unknown.txt', label: 'Save', target: 'Unknown file' });
  actions.fail(write, Object.assign(new Error('Original unknown'), { code: 'RESULT_UNKNOWN' }));
  for (const changed of [{ identity: 2 }, { view: 'another view' }, { choice: 4 }, { path: '/note.txt' }]) {
    assert.equal(fileReadContextCurrent(original, { ...original, ...changed }), false);
  }
  if (!fileReadContextCurrent(original, { ...original, choice: 4, path: '/note.txt' })) actions.discardRead(read);
  actions.fail(read, Object.assign(new Error('Old listing discarded'), { code: 'CONNECTION_CHANGED' }));
  actions.finish(read);
  assert.equal(actions.current(read), false);
  assert.equal(read.error, undefined);
  assert.equal(read.checkedAt, undefined);
  assert.equal(write.blocked, true);
  const newer = actions.begin({ ...readIntent, resource: '/note.txt', target: 'Current file' });
  actions.discardRead(read);
  assert.equal(actions.current(newer), true);
  assert.equal(newer.pending, true);
});

test('current original Files read stays actionable even with CONNECTION_CHANGED code', t => {
  const actions = new ActionState();
  t.after(() => actions.clear());
  const read = actions.begin(readIntent);
  assert.equal(fileReadContextCurrent(original, { ...original }), true);
  actions.fail(read, Object.assign(new Error('Current connection failed'), { code: 'CONNECTION_CHANGED' }));
  assert.equal(actions.current(read), true);
  assert.equal(read.pending, false);
  assert.equal(actions.conflict(readIntent), undefined, 'failed read must not block retry');
  assert.match(actions.message(read), /Current connection failed/);
});
