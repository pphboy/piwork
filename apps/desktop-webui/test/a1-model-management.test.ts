import test from 'node:test';
import assert from 'node:assert/strict';
const { ModelManagement } = await import(new URL('../browser/core-settings/model-management.js', import.meta.url).href);
const { ConsoleError } = await import(new URL('../browser/core-settings/adapter.js', import.meta.url).href);
const { LocalizedMessage } = await import(new URL('../browser/core-settings/locale.js', import.meta.url).href);

function fixture() {
  let creates = 0, reads = 0, defaults = 0, focus = '', testBody = '';
  let failure: unknown = new ConsoleError('RESULT_UNKNOWN', new LocalizedMessage('models.resultUnknown'));
  const root = { addEventListener() {}, querySelector(selector: string) {
    // This controller-only fixture has no mounted dialog; browser coverage checks modal focus.
    return selector === '[data-model-add-dialog]' ? null : { focus() { focus = selector; } };
  } };
  const port = {
    identityEpoch: 1,
    async readModels() { reads++; return { models: [{ id: 'existing', name: 'Existing', model: 'same', api: 'openai-responses' }] }; },
    async create() { creates++; throw failure; },
    async update() { return {}; }, async setEnabled() { return {}; }, async remove() { return {}; },
    async chooseForFutureWork() { defaults++; return null; }, async test() { return { success: true, category: 'ok', testMessage: 'Reply OK', replyText: 'Synthetic reply', replyTruncated: false, checkedAt: new Date().toISOString(), durationMs: 1 }; },
  };
  let discard: (() => void) | undefined;
  const model = new ModelManagement(() => {}, () => {}, () => false, (body: string) => { testBody = body; return { update(value: string) { testBody = value; }, close() {} }; }, () => {}, port, () => {}, root as unknown as ParentNode, async () => false, (action: () => void) => { discard = action; });
  const state = model as any;
  state.capture = () => {};
  const draft = () => ({ name: 'Existing', model: 'same', api: 'openai-responses', baseUrl: 'https://example.com/v1', key: 'synthetic-key' });
  return { state, draft, get creates() { return creates; }, get reads() { return reads; }, get defaults() { return defaults; }, get focus() { return focus; }, get testBody() { return testBody; }, discard: () => discard?.(), setFailure: (e: unknown) => { failure = e; } };
}

test('unknown create stays locked after read, shows data in dialog and never changes default', async () => {
  const f = fixture(), s = f.state;
  await s.action('open-add'); s.draft = f.draft(); s.addDirty = true;
  await s.save();
  assert.equal(f.creates, 1); assert.equal(s.uncertain, true); assert.equal(s.draft.key, '');
  assert.match(s.markup(), /data-model-add-dialog[\s\S]*data-model-action="read"/);
  assert.match(f.focus, /data-model-action="read"/);
  await s.action('read');
  assert.equal(f.reads, 1); assert.equal(s.uncertain, true);
  assert.match(s.markup(), /data-model-add-dialog[\s\S]*existing/);
  await s.save(); assert.equal(f.creates, 1); assert.equal(f.defaults, 0);
  await s.action('cancel-add'); f.discard();
  assert.equal(s.draft.key, ''); assert.equal(s.addOpen, false); assert.match(f.focus, /open-add/);
});

test('definite failure permits editing and cancellation clears key', async () => {
  const f = fixture(), s = f.state;
  f.setFailure(new Error('synthetic failure'));
  await s.action('open-add'); s.draft = f.draft(); s.addDirty = true;
  await s.test(); assert.match(f.testBody, /Synthetic reply/); assert.equal(f.defaults, 0);
  await s.save(); assert.equal(s.uncertain, false); assert.equal(s.draft.key, '');
  assert.match(s.markup(), /data-model-add-dialog[\s\S]*synthetic failure/);
  assert.match(f.focus, /model-id/);
  s.draft.key = 'another-synthetic-key';
  await s.action('cancel-add'); f.discard(); assert.equal(s.draft.key, '');
});
