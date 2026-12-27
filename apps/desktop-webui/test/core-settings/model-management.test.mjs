import assert from 'node:assert/strict';
import test from 'node:test';
const moduleURL = new URL('../../dist/browser/core-settings/model-management.js', import.meta.url);
const { ModelManagement } = await import(moduleURL);

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const draft = key => ({
  name: 'Fixture',
  model: 'fixture',
  api: 'openai-responses',
  baseUrl: 'https://model.example.invalid/v1',
  key,
});
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(overrides = {}) {
  // The feature owns events; tests need no application state, source slicing or VM.
  globalThis.document = {
    addEventListener() {},
    querySelector() {
      return null;
    },
    getElementById() {
      return null;
    },
  };
  globalThis.confirm = () => true;
  const calls = [];
  const port = {
    identityEpoch: 1,
    readModels: async () => ({ models: [] }),
    create: async input => {
      calls.push(['create', input]);
      return { id: 'model-fixture' };
    },
    update: async () => {
      throw new Error('unexpected update');
    },
    setEnabled: async () => {
      throw new Error('unexpected enable');
    },
    remove: async () => {
      throw new Error('unexpected removal');
    },
    test: async () => {
      throw new Error('unexpected test');
    },
    ...overrides,
  };
  let manager;
  manager = new ModelManagement(
    () => manager.markup(),
    () => {},
    () => false,
    undefined,
    port,
    document,
    async () => true,
  );
  return { manager, port, calls };
}
test('confirmed model save with failed catalog read is distinct from unknown creation and checks only the returned ID', async () => {
  const read = deferred();
  const { manager, port, calls } = fixture({ readModels: () => read.promise });
  await manager.action('open-add');
  manager.draft = draft('synthetic-old-key');
  const save = manager.save();
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(manager.saving, true);
  read.reject(new Error('Synthetic catalog unavailable'));
  await save;
  assert.equal(manager.draft.key, '');
  assert.equal(manager.addOpen, false);
  assert.equal(manager.markup().match(/Saved\. Current data could not be refreshed/g)?.length, 1);
  assert.match(manager.markup(), /class="pw-alert owned-feedback warning"/);
  port.readModels = async () => ({ models: [{id:'other', name:'Fixture', model:'fixture'}] });
  await manager.load('/models');
  await manager.action('read');
  assert.equal(manager.uncertain, true);
  port.readModels = async () => ({ models: [{id:'model-fixture', name:'Fixture', model:'fixture'}] });
  await manager.action('read');
  assert.equal(manager.uncertain, false);
  assert.equal(calls.length, 1);
  assert.match(manager.markup(), /Model saved/);
  manager.leave();
});
test('a late old save cannot clear a newly entered model key or release a new view', async () => {
  const mutation = deferred();
  const { manager } = fixture({ create: () => mutation.promise });
  manager.draft = draft('synthetic-old-key');
  const original = manager.draft;
  const save = manager.save();
  manager.leave();
  await manager.load('/models');
  manager.draft = draft('synthetic-new-key');
  mutation.resolve({ id: 'model-fixture' });
  await save;
  assert.equal(original.key, '');
  assert.equal(manager.draft.key, 'synthetic-new-key');
  manager.leave();
});
test('optional Test in flight does not gate a legal Save or invoke unrelated model actions', async () => {
  const probe = deferred();
  const { manager, calls } = fixture({ test: () => probe.promise });
  manager.draft = draft('synthetic-key');
  const testing = manager.test();
  assert.equal(manager.testing, true);
  await manager.save();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'create');
  probe.resolve({ success: true, category: 'success', testMessage: 'Reply with OK.', replyText: 'OK', replyTruncated: false });
  await testing;
  manager.leave();
});
test('Test details describe the short-message scope for successful and failed results', async () => {
  const { modelTestDetails } = await import(new URL('./model-form.js', moduleURL));
  const { chooseLocale } = await import(new URL('./locale.js', moduleURL));
  chooseLocale('en');
  for (const value of [
    { success: true, replyText: 'Synthetic reply', replyTruncated: true },
    { success: false, category: 'authentication', message: 'Request rejected', recovery: 'Check access.' },
  ]) {
    const result = {
      target: { provider: 'Fixture', api: 'anthropic-messages', model: 'model' },
      revision: 1,
      pending: false,
      value: { ...value, testMessage: 'Reply with OK.', checkedAt: '2026-01-01T00:00:00Z', durationMs: 1 },
    };
    const details = modelTestDetails(result, 1);
    assert.match(details, /checks one short message/);
    assert.match(details, /does not verify streaming, tools, or a complete chat/);
    assert.match(details, /Saving and enabling remain independent/);
    if (value.success) assert.match(details, /Reply incomplete or truncated/);
  }
});
test('minimal Test uses the new prompt while retaining legacy result messages', async () => {
  const { modelTestDetails, validModelTest, testMessage } = await import(new URL('./model-form.js', moduleURL));
  assert.equal(testMessage, 'Reply OK');
  for (const prompt of ['Reply OK', 'Reply with OK.']) {
    const value = {
      success: true,
      category: 'success',
      testMessage: prompt,
      replyText: 'OK',
      replyTruncated: false,
      checkedAt: '2026-01-01T00:00:00Z',
      durationMs: 1,
    };
    assert.equal(validModelTest(value), true);
    const details = modelTestDetails(
      { target: { provider: 'Fixture', api: 'anthropic-messages', model: 'model' }, revision: 1, pending: false, value },
      1,
    );
    assert.ok(details.includes(`<pre>${prompt}</pre>`));
    assert.equal(validModelTest({ ...value, testMessage: 'Unexpected prompt' }), false);
  }
});
test('an uncorrelated catalog read cannot unlock an unknown creation across navigation', async () => {
  const error = new Error('Synthetic acceptance unknown');
  // ConsoleError is the actual contract; no copied error classifier.
  const { ConsoleError } = await import(new URL('adapter.js', moduleURL));
  let creates = 0;
  const { manager } = fixture({
    create: async () => {
      creates++;
      throw new ConsoleError('RESULT_UNKNOWN', error.message);
    },
  });
  manager.draft = draft('synthetic-key');
  await manager.save();
  assert.equal(manager.uncertain, true);
  manager.leave();
  await manager.load('/models');
  manager.draft = draft('synthetic-second-key');
  await manager.save();
  assert.equal(creates, 1);
  assert.equal(manager.uncertain, true);
  await manager.action('read');
  assert.equal(manager.uncertain, true);
  await manager.save();
  assert.equal(creates, 1);
  manager.leave();
});

test('Test details remove only the repeated localized stage prefix and keep recovery guidance', async () => {
  const { modelTestDetails } = await import(new URL('./model-form.js', moduleURL));
  const { chooseLocale, LocalizedMessage, t } = await import(new URL('./locale.js', moduleURL));
  for (const locale of ['en', 'zh-CN']) {
    chooseLocale(locale);
    const error = new LocalizedMessage('adapter.error.testUnconfirmed');
    const stage = t('modelForm.test.stage.error');
    const html = modelTestDetails(
      { target: { provider: 'Fixture', api: 'openai-responses', model: 'fixture' }, revision: 1, pending: false, error },
      1,
    );
    assert.equal(html.split(stage).length - 1, 1);
    assert.ok(html.includes(String(error).slice(stage.length).trimStart()));
    const different = modelTestDetails(
      {
        target: { provider: 'Fixture', api: 'openai-responses', model: 'fixture' },
        revision: 1,
        pending: false,
        error: 'Different safe guidance',
      },
      1,
    );
    assert.ok(different.includes('Different safe guidance'));
  }
  chooseLocale('en');
});

for (const testState of ['not-run', 'failed', 'success']) {
  test(`optional Test ${testState} does not gate Enable`, async () => {
    const mutationCalls = [];
    let testCalls = 0;
    const model = {
      id: 'model-fixture',
      modelRef: 'model-ref',
      name: 'Fixture',
      model: 'fixture',
      api: 'openai-responses',
      baseUrl: 'https://model.example.invalid/v1',
      enabled: false,
      credentialAvailable: true,
    };
    const { manager } = fixture({
      readModels: async () => ({ models: [model] }),
      test: async () => {
        testCalls++;
        if (testState === 'failed') throw new Error('Synthetic optional Test failure');
        return { success: true, category: 'success', testMessage: 'Reply with OK.', replyText: 'OK', replyTruncated: false };
      },
      setEnabled: async (id, enabled) => mutationCalls.push(['enable', id, enabled]),
      chooseForFutureWork: async ref => mutationCalls.push(['default', ref]),
    });
    await manager.load('/models/model-fixture');
    if (testState !== 'not-run') await manager.test();
    assert.deepEqual(mutationCalls, []);
    const markup = manager.markup();
    const actionTag = markup.match(new RegExp(`<button[^>]*data-model-action="enable"[^>]*>`))?.[0];
    assert.ok(actionTag);
    assert.doesNotMatch(actionTag, /\sdisabled(?:\s|>|=)/);
    await manager.action('enable', model.id);
    assert.deepEqual(mutationCalls, [['enable', model.id, true]]);
    assert.equal(testCalls, testState === 'not-run' ? 0 : 1);
    manager.leave();
  });
}
