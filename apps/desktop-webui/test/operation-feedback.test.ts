import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
const { ActionState } = await import(new URL('../browser/action-state.js', import.meta.url).href);
const { importReadbackRecovered } = await import(new URL('../browser/operation-feedback.js', import.meta.url).href);

async function fixture(t: TestContext) {
  const failedAt = Date.parse('2026-11-01T22:00:00Z');
  const actions = new ActionState(() => {}, () => failedAt);
  t.after(() => actions.clear());
  const intent = { key: 'import-original', action: 'confirm-import', kind: 'transfer', label: 'Import', target: 'Original package' };
  const record = actions.begin(intent);
  assert.ok(record);
  const owner = { identity: 'identity-one', generation: `${record.generation}:${record.token}`,
    operationId: 'original-import', workId: 'imported-work', kind: 'Import Work' };
  record.businessId = owner.operationId;
  actions.confirm(record, 'Accepted');
  await actions.refresh(record, async () => { throw new Error('Original Work read 404'); });
  const operation = { id: owner.operationId, workId: owner.workId, checkedWorkId: owner.workId, checkedKind: 'import_work', state: 'succeeded' };
  const facts = { identity: owner.identity, currentRecord: true, synchronizationPending: false,
    work: { id: owner.workId, checkedAt: '2026-11-01T22:00:01Z', statusError: '' },
    worksCheckedAt: '2026-11-01T22:00:02Z', worksError: '', worksLoading: false };
  return { actions, intent, record, owner, operation, facts, failedAt };
}

test('confirmed original Import reads retire only the stale associated refresh failure', async t => {
  const { actions, intent, record, owner, operation, facts } = await fixture(t);
  const otherIntent = { ...intent, key: 'other-import', view: 'other-import-view' };
  const other = actions.begin(otherIntent);
  actions.fail(other, Object.assign(new Error('Other Import unknown'), { code: 'RESULT_UNKNOWN' }));
  assert.equal(importReadbackRecovered(owner, operation, record, facts), true);
  assert.equal(actions.retireConfirmedRefresh(record), true);
  assert.equal(actions.retireConfirmedRefresh(record), false);
  assert.equal(record.refresh, '');
  assert.equal(record.refreshFailedAt, undefined);
  assert.equal(record.refreshError, undefined);
  assert.equal(record.result, 'Accepted');
  assert.equal(actions.conflict(otherIntent), other);
  assert.equal(other.error, 'Other Import unknown');
});

test('late original readback cannot clear the new identity’s unknown Import lock', async t => {
  const { actions, intent, record, owner, operation, facts } = await fixture(t);
  actions.clear();
  const replacement = actions.begin(intent);
  actions.fail(replacement, Object.assign(new Error('New Import unknown'), { code: 'RESULT_UNKNOWN' }));
  assert.equal(importReadbackRecovered(owner, operation, record, { ...facts, currentRecord: actions.current(record) }), false);
  assert.equal(actions.retireConfirmedRefresh(record), false);
  assert.equal(actions.begin(intent), undefined);
  assert.equal(actions.conflict(intent), replacement);
});

for (const change of ['pending', 'blocked', 'unknown', 'request error', 'other action', 'other operation', 'other Work', 'other receipt ID', 'other checked Work', 'other checked kind', 'history hint', 'identity', 'new record', 'generation', 'operation pending', 'operation read error', 'unverified operation', 'sync pending', 'Work read error', 'list error', 'list loading', 'missing failure time', 'old Work receipt', 'equal Work receipt', 'old list receipt', 'equal list receipt'] as const) {
  test(`Import readback recovery rejects ${change} without clearing original failure`, async t => {
    const { record, owner, operation: receipt, facts, failedAt } = await fixture(t);
    const operation: { id: string; workId: string; checkedWorkId: string; checkedKind?: string; state: string;
      terminalHint?: { state: string }; observationError?: string } = receipt;
    if (change === 'pending') record.pending = true;
    if (change === 'blocked') record.blocked = true;
    if (change === 'unknown') record.resultTone = 'unknown';
    if (change === 'request error') record.error = 'Original write error';
    if (change === 'other action') record.action = 'save-config';
    if (change === 'other operation') record.businessId = 'other-operation';
    if (change === 'other Work') facts.work.id = 'other-work';
    if (change === 'other receipt ID') operation.id = 'other-operation';
    if (change === 'other checked Work') operation.checkedWorkId = 'other-work';
    if (change === 'other checked kind') operation.checkedKind = 'start_work';
    if (change === 'history hint') operation.terminalHint = { state: 'succeeded' };
    if (change === 'identity') facts.identity = 'other-identity';
    if (change === 'new record') facts.currentRecord = false;
    if (change === 'generation') record.token++;
    if (change === 'operation pending') operation.state = 'running';
    if (change === 'operation read error') operation.observationError = 'Read failed';
    if (change === 'unverified operation') delete operation.checkedKind;
    if (change === 'sync pending') facts.synchronizationPending = true;
    if (change === 'Work read error') facts.work.statusError = 'Read failed';
    if (change === 'list error') facts.worksError = 'List failed';
    if (change === 'list loading') facts.worksLoading = true;
    if (change === 'missing failure time') delete record.refreshFailedAt;
    if (change === 'old Work receipt') facts.work.checkedAt = '2026-11-01T21:59:59Z';
    if (change === 'equal Work receipt') facts.work.checkedAt = new Date(failedAt).toISOString();
    if (change === 'old list receipt') facts.worksCheckedAt = '2026-11-01T21:59:59Z';
    if (change === 'equal list receipt') facts.worksCheckedAt = new Date(failedAt).toISOString();
    assert.equal(importReadbackRecovered(owner, operation, record, facts), false);
    assert.equal(record.refresh, 'failed');
    assert.equal(record.refreshError, 'Original Work read 404');
    assert.equal(record.result, 'Accepted');
  });
}
