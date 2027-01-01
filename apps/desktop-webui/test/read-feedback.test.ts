import assert from 'node:assert/strict';
import test from 'node:test';
const { ActionState, renderActionStates } = await import(new URL('../browser/action-state.js', import.meta.url).href);
const { SettingsSaveReadback, configurationReadAllowsApply, settingsStatus, settingsApplyFailureResolved } = await import(new URL('../browser/settings-read-feedback.js', import.meta.url).href);

const intent = { key: 'save', kind: 'configuration', action: 'save-config', work: 'one', label: 'Save', target: 'one' };
const receipt = { identity: 'identity-one', workId: 'one', reading: false, readRevision: 2 };

async function failedSave(t: { after(fn: () => void): void }, action = intent.action) {
  const actions = new ActionState();
  t.after(() => actions.clear());
  const record = actions.begin({ ...intent, action });
  assert.ok(record);
  actions.confirm(record, 'Saved');
  const tracker = new SettingsSaveReadback();
  tracker.bind(record, receipt);
  await actions.refresh(record, async () => { throw new Error('503'); });
  assert.equal(tracker.recovered(record, { ...receipt, error: '503' }, actions.current(record)), false);
  return { actions, record, tracker };
}

for (const action of ['save-config', 'dirty-config-save']) {
  test(`confirmed ${action} requires a new successful GET for the same Work and identity`, async t => {
    const { actions, record, tracker } = await failedSave(t, action);
    const fresh = { ...receipt, readRevision: 3 };
    for (const candidate of [receipt, { ...fresh, readRevision: 1 }, { ...fresh, readRevision: undefined }, { ...fresh, reading: true }, { ...fresh, error: '503' },
      { ...fresh, workId: 'two' }, { ...fresh, identity: 'identity-two' }]) {
      assert.equal(tracker.recovered(record, candidate, actions.current(record)), false);
      assert.equal(record.refresh, 'failed');
    }
    assert.equal(tracker.recovered(record, fresh, false), false);
    record.blocked = true;
    assert.equal(tracker.recovered(record, fresh, true), false);
    assert.equal(actions.retireConfirmedRefresh(record), false);
    record.blocked = false;
    assert.equal(tracker.recovered(record, fresh, true), true);
    assert.equal(actions.retireConfirmedRefresh(record), true);
    assert.equal(record.refresh, '');
    assert.equal(record.refreshError, undefined);
    assert.equal(record.result, 'Saved');
  });
}

test('Save readback cannot adopt unknown writes or replacement actions', async t => {
  const { actions, record, tracker } = await failedSave(t);
  const fresh = { ...receipt, readRevision: 3 };
  const replacement = actions.begin(intent);
  assert.ok(replacement);
  assert.equal(actions.current(record), false);
  assert.equal(tracker.recovered(record, fresh, actions.current(record)), false);
  assert.equal(actions.retireConfirmedRefresh(record), false);
  actions.confirm(replacement, 'Replacement saved');
  replacement.resultTone = 'unknown';
  tracker.bind(replacement, receipt);
  replacement.resultTone = undefined;
  await actions.refresh(replacement, async () => { throw new Error('Replacement GET failed'); });
  assert.equal(tracker.recovered(replacement, fresh, true), false);
  assert.equal(replacement.refreshError, 'Replacement GET failed');
});

test('confirmed Save uses its own result slot; failed readback appears in the original object', async t => {
  const { actions, record } = await failedSave(t);
  const originalDocument = globalThis.document;
  const nodes: Array<{ textContent: string }> = [];
  const root = { textContent: '', querySelectorAll: () => [] };
  const slot = { querySelector: () => null, prepend: (node: { textContent: string }) => nodes.push(node) };
  globalThis.document = { createElement: () => ({ dataset: {}, setAttribute: () => {} }) } as unknown as Document;
  try {
    renderActionStates(root, actions, '', () => undefined, () => true, () => slot);
    assert.equal(nodes.length, 1);
    const [status] = nodes;
    assert.ok(status);
    assert.match(status.textContent, /503/);
    assert.equal(actions.retireConfirmedRefresh(record), true);
    nodes.length = 0;
    renderActionStates(root, actions, '', () => undefined, () => true, () => slot);
    assert.equal(nodes.length, 0);
    assert.equal(record.result, 'Saved');
  } finally { globalThis.document = originalDocument; }
});

const settingsFacts = (changes = {}) => ({ dirty: false, confirmed: true, configurationError: false,
  pendingApply: false, activeNull: false, saving: false, saveUnknown: false, applying: false,
  applyWaiting: false, applyUnknown: false, applyFailed: false, runtimeFailed: false, ...changes });

test('Settings Save and application use independent facts; a failed configuration GET denies Apply', () => {
  const mixed = settingsStatus(settingsFacts({ dirty: true, pendingApply: true }));
  assert.equal(mixed.save, 'unsaved');
  assert.equal(mixed.application, 'pending');
  assert.equal(mixed.canApply, false);
  const saved = settingsStatus(settingsFacts({ pendingApply: true }));
  assert.equal(saved.save, 'saved');
  assert.equal(saved.application, 'pending');
  assert.equal(saved.canApply, true);
  assert.equal(settingsStatus(settingsFacts({ activeNull: true, pendingApply: true })).application, 'never-applied');
  assert.equal(configurationReadAllowsApply('503'), false);
  assert.equal(configurationReadAllowsApply(undefined), true);
  const retained = Object.freeze(settingsFacts({ configurationError: true, pendingApply: true }));
  const stale = settingsStatus(retained);
  assert.equal(stale.application, 'unconfirmed');
  assert.equal(stale.canApply, false);
  assert.equal(retained.pendingApply, true);
});

test('Settings unknown writes cannot unlock Apply or claim steady state', () => {
  const unknown = settingsStatus(settingsFacts({ dirty: true, saveUnknown: true, pendingApply: true }));
  assert.equal(unknown.save, 'unknown');
  assert.equal(unknown.application, 'pending');
  assert.equal(unknown.canApply, false);
  assert.equal(settingsStatus(settingsFacts({ applying: true, applyWaiting: true })).application, 'waiting');
  assert.equal(settingsStatus(settingsFacts({ applyUnknown: true, pendingApply: true })).canApply, false);
  assert.equal(settingsStatus(settingsFacts({ runtimeFailed: true })).steady, false);
  assert.equal(settingsStatus(settingsFacts({ applyFailed: true })).steady, false);
});

test('only fresh healthy Apply facts retire an old known failure', () => {
  const facts = { originalFailed: true, unknown: false, pendingApply: false, configurationError: false,
    workFailed: false, runtimeReady: true, originalStarted: 1, checkedAt: new Date(2).toISOString() };
  assert.equal(settingsApplyFailureResolved(facts), true);
  for (const change of [{ unknown: true }, { pendingApply: true }, { configurationError: true }, { workFailed: true },
    { runtimeReady: false }, { checkedAt: new Date(0).toISOString() }, { originalFailed: false }]) {
    assert.equal(settingsApplyFailureResolved({ ...facts, ...change }), false);
  }
});
