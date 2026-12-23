import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
const { DesktopAdapter } = await import(new URL('../browser/adapter.js', import.meta.url).href);

async function fixture(t: TestContext, initialStatus: number) {
  let probeStatus = initialStatus;
  const entryRequests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: unknown, init?: RequestInit) => {
    const path = String(input).replace('/_desktop/api/', '');
    let body: unknown;
    let status = 200;
    if (path === 'works/one') body = { id: 'one', name: 'One', observedState: 'ready', desiredState: 'running' };
    else if (path === 'works/one/services') body = { services: [{ serviceId: 'notes', name: 'Notes', enabled: true, observedState: 'ready', access: { ports: [{ port: 3000, url: 'http://notes.test' }] } }] };
    else if (path === 'service-entries' && init?.method === 'POST') {
      entryRequests.push('POST ' + path);
      body = { entryId: 'entry-one', workId: 'one', serviceId: 'notes', port: 3000, origin: 'http://notes.test', entryUrl: 'http://notes.test/enter', embed: 'unknown' };
    } else if (path === 'service-entries/entry-one') {
      entryRequests.push((init?.method ?? 'GET') + ' ' + path);
      status = probeStatus;
      body = status === 200 ? { workId: 'one', serviceId: 'notes', port: 3000, embed: 'allowed' } : { code: 'SYNTHETIC_READ_FAILURE', message: `Original probe HTTP ${status}` };
    } else throw new Error(`Unexpected fixture request ${path}`);
    return new Response(JSON.stringify(body), { status });
  });
  const adapter = new DesktopAdapter();
  adapter.state.signedIn = true;
  t.after(() => adapter.clearIdentity());
  await adapter.refreshWorkStatus('one');
  await adapter.loadServices('one');
  await adapter.ensureServiceEntry('one', 'notes', 3000);
  await adapter.serviceFrameLoaded('one', 'notes', 3000).catch(() => {});
  return { adapter, entryRequests, healthy: () => { probeStatus = 200; } };
}

test('authoritative preview 403 retains one access error, not a second identical preview failure', async t => {
  const { adapter, entryRequests } = await fixture(t, 403);
  assert.match(String(adapter.serviceEntryError('one', 'notes', 3000)), /403/);
  assert.equal(adapter.servicePreviewError('one', 'notes', 3000), '');
  assert.equal(adapter.serviceEntryUrl('one', 'notes', 3000), null);
  await adapter.ensureServiceEntry('one', 'notes', 3000);
  assert.deepEqual(entryRequests, ['POST service-entries', 'GET service-entries/entry-one']);
});

test('preview 503 retains entry and only a validated successful probe receipt resolves its read error', async t => {
  const { adapter, entryRequests, healthy } = await fixture(t, 503);
  const receipt = adapter.serviceEntryReadEvidence('one', 'notes', 3000);
  assert.ok(receipt);
  assert.equal(adapter.serviceEntryError('one', 'notes', 3000), '');
  assert.equal(adapter.servicePreviewReadEvidence('one', 'notes', 3000), undefined);
  assert.match(String(adapter.servicePreviewError('one', 'notes', 3000)), /503/);
  healthy();
  const pending = adapter.serviceFrameLoaded('one', 'notes', 3000);
  assert.equal(adapter.serviceFrameLoaded('one', 'notes', 3000), pending);
  await pending;
  assert.equal(adapter.serviceEntryReadEvidence('one', 'notes', 3000), receipt);
  assert.ok(adapter.servicePreviewReadEvidence('one', 'notes', 3000));
  assert.equal(adapter.servicePreviewError('one', 'notes', 3000), '');
  assert.equal(adapter.serviceEmbed('one', 'notes', 3000), 'allowed');
  assert.deepEqual(entryRequests, ['POST service-entries', 'GET service-entries/entry-one', 'GET service-entries/entry-one']);
});
