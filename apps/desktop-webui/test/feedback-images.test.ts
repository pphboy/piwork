import { requiresNavigation, openSharedChat, backToWorks } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { base, fixture, api, button, deferred } from './feedback-fixture.js';

for (const method of ['picker', 'paste', 'drop', 'stop-and-send'])
  test(`Chat images: ${method} adds without side effects and sends a pure image`, async t => {
    const bytes = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
    let accepted = false,
      submitted: any;
    const { page, requests } = await fixture(t, r => {
      if (method === 'stop-and-send' && r.path.endsWith('/chat-capabilities'))
        return { json: { contractVersion: 5, cancelAndSendContractVersion: 1 } };
      if (method === 'stop-and-send' && r.path.endsWith('/runs/active'))
        return { json: { run: { runId: 'old-image-run', workId: 'work-1', sessionId: 'another-session', state: 2 } } };
      if (r.path.endsWith('/chat-image-capabilities'))
        return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
      if (r.path === 'works/work-1/runs' && r.method === 'POST') {
        submitted = JSON.parse(r.body);
        accepted = true;
        return {
          json: {
            run: {
              workId: 'work-1',
              sessionId: 'session-1',
              runId: 'run-images',
              submissionKey: submitted.submissionKey,
              state: 4,
              finalText: 'Seen',
            },
          },
        };
      }
      if (r.path === 'works/work-1/runs/run-images')
        return {
          json: {
            run: {
              workId: 'work-1',
              sessionId: 'session-1',
              runId: 'run-images',
              submissionKey: submitted?.submissionKey,
              state: 4,
              finalText: 'Seen',
            },
          },
        };
      if (r.path.endsWith('/sessions/session-1/history') && accepted)
        return {
          json: {
            session: { workId: 'work-1', sessionId: 'session-1' },
            messages: [
              {
                entryId: 'accepted',
                role: 'user',
                runId: 'run-images',
                blocks: [
                  {
                    blockId: 'image',
                    type: 'image',
                    image: { imageIndex: 0, mimeType: 'image/png', byteSize: bytes.length, sha256: 'unused' },
                  },
                ],
              },
            ],
            runs: [],
          },
        };
    });
    await page.locator('#composer').waitFor();
    const before = requests.filter(r => r.method === 'POST').length;
    if (method === 'picker' || method === 'stop-and-send')
      await page.locator('#chat-image-input').setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: bytes });
    else
      await page.evaluate(
        ({ data, method }) => {
          const file = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], 'image.png', { type: 'image/png' }),
            transfer = new DataTransfer();
          transfer.items.add(file);
          if (method === 'paste')
            document
              .querySelector('#composer')!
              .dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
          else
            document
              .querySelector('.composer')!
              .dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
        },
        { data: bytes.toString('base64'), method },
      );
    await expect(page.locator('.chat-image-draft')).toHaveCount(1);
    await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
    await expect(page.locator('#app')).not.toContainText('This configuration file is not valid UTF-8');
    assert.equal(requests.filter(r => r.method === 'POST').length, before);
    await button(page, 'send-message').click();
    await expect.poll(() => submitted?.images?.length).toBe(1);
    if (method === 'stop-and-send') assert.equal(submitted.cancelRunId, 'old-image-run');
    assert.equal(submitted.prompt, '');
    assert.equal(submitted.inputMode, 'text');
    assert.equal(submitted.images[0].data, bytes.toString('base64'));
    await expect(page.locator('.chat-image-draft')).toHaveCount(0);
    assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 1);
  });

test('a pending picked image follows automatic initial Session discovery and finishes checking', async t => {
  const sessions = deferred();
  t.after(() => sessions.resolve());
  const bytes = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
  let submitted: any;
  const { page, requests } = await fixture(
    t,
    async r => {
      if (r.path === 'works/work-1/sessions') {
        await sessions.promise;
        return { json: { sessions: [{ sessionId: 'session-1' }] } };
      }
      if (r.path === 'works/work-1/services')
        return {
          json: {
            services: [
              {
                serviceId: 'web',
                name: 'Web',
                enabled: true,
                observedState: 'ready',
                access: { hostname: 'web.work.test', ports: [{ port: 80, url: 'http://web.work.test', name: 'web' }] },
              },
            ],
          },
        };
      if (r.path === 'service-entries')
        return {
          json: {
            ...JSON.parse(r.body),
            entryId: 'image-entry',
            origin: base,
            basePath: '/fixture-image-service',
            entryUrl: base + '/fixture-image-service',
            embed: 'allowed',
          },
        };
      if (r.path === 'service-entries/image-entry') return { json: { embed: 'allowed' } };
      if (r.path.endsWith('/chat-image-capabilities'))
        return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
      if (r.path === 'works/work-1/runs' && r.method === 'POST') {
        submitted = JSON.parse(r.body);
        return {
          json: {
            run: {
              workId: 'work-1',
              sessionId: 'session-1',
              runId: 'run-discovered',
              submissionKey: submitted.submissionKey,
              state: 4,
            },
          },
        };
      }
    },
    false,
    false,
  );
  // The initial empty workspace may expose a different Chat toggle before service admission.
  // Wait for the actual application, then act on the final shared Chat, with sessions still gated.
  await expect(page.frameLocator('iframe[data-service-key]').getByRole('heading', { name: 'Image test service' })).toBeVisible();
  await openSharedChat(page);
  await page.evaluate(() => {
    const original = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      const file = this;
      return new Promise<ArrayBuffer>(resolve => {
        (window as any).releaseImageRead = () => {
          File.prototype.arrayBuffer = original;
          resolve(original.call(file));
        };
      });
    };
  });
  const chooserPromise = page.waitForEvent('filechooser');
  await button(page, 'add-chat-images').click();
  await (await chooserPromise).setFiles({ name: 'early.png', mimeType: 'image/png', buffer: bytes });
  await expect(page.locator('.chat-image-draft')).toContainText('Checking');
  await expect(page.locator('.chat-image-draft .pending-dots')).toHaveCount(1);
  assert.equal(requests.filter(r => r.path.startsWith('works/work-1/') && r.method !== 'GET').length, 0);
  sessions.resolve();
  await expect(page.locator('.messages')).toContainText('original prompt');
  await expect(page.locator('.chat-image-draft')).toContainText('Checking');
  await page.evaluate(() => (window as any).releaseImageRead());
  await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
  await expect(page.locator('.chat-image-draft .pending-dots')).toHaveCount(0);
  await button(page, 'send-message').click();
  await expect.poll(() => submitted?.sessionId).toBe('session-1');
  assert.equal(submitted.images[0].data, bytes.toString('base64'));
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.path === 'works/work-1/sessions' && r.method === 'POST').length, 0);
});

test('image mixed batches retain valid files and let the user remove only one', async t => {
  const png = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url)),
    jpg = await readFile(new URL('../../../../fixtures/chat-images/jpeg.jpg', import.meta.url));
  const { page, requests } = await fixture(t, r =>
    r.path.endsWith('/chat-image-capabilities')
      ? { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } }
      : undefined,
  );
  await page.locator('#chat-image-input').setInputFiles([
    { name: 'first.png', mimeType: 'image/png', buffer: png },
    { name: 'unsafe.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') },
    { name: 'next.jpg', mimeType: 'image/jpeg', buffer: jpg },
  ]);
  await expect(page.locator('.chat-image-draft')).toHaveCount(2);
  await expect(page.locator('.composer')).toContainText('unsafe.svg');
  await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
  await page.getByRole('button', { name: 'Remove first.png', exact: true }).click();
  await expect(page.locator('.chat-image-draft')).toHaveCount(1);
  await expect(page.locator('.chat-image-draft')).toContainText('next.jpg');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

for (const nextCaption of ['new caption', 'original caption'])
  test(`image acceptance consumes the original snapshot and preserves a revised ${nextCaption}`, async t => {
    const gate = deferred();
    t.after(() => gate.resolve());
    const png = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url)),
      jpg = await readFile(new URL('../../../../fixtures/chat-images/jpeg.jpg', import.meta.url));
    let submitted: any;
    const { page, requests } = await fixture(t, async r => {
      if (r.path.endsWith('/chat-image-capabilities'))
        return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
      if (r.path === 'works/work-1/runs' && r.method === 'POST') {
        submitted = JSON.parse(r.body);
        await gate.promise;
        return {
          json: {
            run: {
              runId: 'run-snapshot',
              workId: 'work-1',
              sessionId: 'session-1',
              submissionKey: submitted.submissionKey,
              state: 4,
            },
          },
        };
      }
    });
    await page.locator('#chat-image-input').setInputFiles({ name: 'first.png', mimeType: 'image/png', buffer: png });
    await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
    await page.locator('#composer').fill('original caption');
    await button(page, 'send-message').click();
    await expect.poll(() => submitted?.images?.length).toBe(1);
    await expect(
      page.locator('.message.user').filter({ hasText: 'original caption' }).locator('.pending-chat-image'),
    ).toHaveCount(1);
    await expect(
      page.locator('.message.user').filter({ hasText: 'original caption' }).locator('.message-submission'),
    ).toHaveAttribute('aria-label', 'Sending');
    await page.locator('#composer').fill('');
    await page.locator('#composer').fill(nextCaption);
    await page.locator('#chat-image-input').setInputFiles({ name: 'next.jpg', mimeType: 'image/jpeg', buffer: jpg });
    await expect(page.locator('.chat-image-draft')).toHaveCount(2);
    await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
    gate.resolve();
    await expect(page.locator('.chat-image-draft')).toHaveCount(1);
    await expect(page.locator('.chat-image-draft')).toContainText('next.jpg');
    await expect(page.locator('#composer')).toHaveValue(nextCaption);
    assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 1);
    assert.equal(submitted.images[0].data, png.toString('base64'));
  });

test('unknown image acceptance is recovered by the original key and history retries only the binary read', async t => {
  const bytes = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
  let submitted: any,
    failImage = true;
  const descriptor = {
    mimeType: 'image/png',
    byteSize: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    imageIndex: 0,
  };
  const run = () => ({
    workId: 'work-1',
    sessionId: 'session-1',
    runId: 'run-original-image',
    submissionKey: submitted?.submissionKey,
    state: 4,
    finalText: 'Seen',
  });
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-image-capabilities'))
      return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      submitted = JSON.parse(r.body);
      return { abort: true };
    }
    if (r.path.includes('/runs/submissions/'))
      return { json: { kind: 'run', key: submitted.submissionKey, status: 'accepted', run: run() } };
    if (r.path.endsWith('/sessions/session-1/history') && submitted)
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1' },
          messages: [
            {
              entryId: 'saved',
              role: 'user',
              runId: 'run-original-image',
              blocks: [{ blockId: 'image-0', type: 'image', image: descriptor }],
            },
          ],
          runs: [run()],
        },
      };
    if (r.path.endsWith('/runs/run-original-image')) return { json: run() };
    if (r.path.endsWith('/images/0'))
      return failImage
        ? { status: 503, json: { code: 'RUNTIME_UNAVAILABLE', message: 'Image temporarily unavailable' } }
        : { body: bytes, headers: { 'Content-Type': 'image/png', 'Content-Length': String(bytes.length) } };
  });
  await page.locator('#chat-image-input').setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: bytes });
  await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
  await button(page, 'send-message').click();
  await page.locator('.message-submission.unknown button').click();
  await expect(button(page, 'check-chat-submission')).toBeVisible();
  await expect(page.locator('.chat-image-draft')).toHaveCount(1);
  await expect(page.locator('.message.user .message-submission button')).toHaveAttribute(
    'aria-label',
    'Message status unconfirmed',
  );
  await expect(page.locator('.message.user .pending-chat-image')).toHaveCount(1);
  await button(page, 'check-chat-submission').click();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await expect(button(page, 'retry-chat-image')).toBeVisible();
  failImage = false;
  await button(page, 'retry-chat-image').click();
  await expect(page.locator('.chat-history-image img')).toBeVisible();
  await button(page, 'preview-chat-image').click();
  await expect(page.getByRole('heading', { name: 'Image preview', exact: true })).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 1);
});

test('slow image discovery leaves text usable and then upgrades history to image metadata', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const bytes = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url)),
    sha256 = createHash('sha256').update(bytes).digest('hex');
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-image-capabilities')) {
      await gate.promise;
      return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
    }
    if (r.path.endsWith('/sessions/session-1/history'))
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1' },
          messages: [
            {
              entryId: 'old',
              role: 'user',
              runId: 'run-historical',
              blocks: r.search?.includes('imageProfile=')
                ? [
                    {
                      blockId: 'image',
                      type: 'image',
                      image: { imageIndex: 0, mimeType: 'image/png', byteSize: bytes.length, sha256 },
                    },
                  ]
                : [{ blockId: 'text', type: 'text', text: 'Original caption' }],
            },
          ],
          runs: [],
        },
      };
    if (r.path.endsWith('/images/0'))
      return { body: bytes, headers: { 'Content-Type': 'image/png', 'Content-Length': String(bytes.length) } };
  });
  await expect(page.locator('.messages')).toContainText('Original caption');
  await page.locator('#composer').fill('Text is still editable');
  gate.resolve();
  await expect(page.locator('.chat-history-image img')).toBeVisible();
  await expect(page.locator('#composer')).toHaveValue('Text is still editable');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('accepted image cleanup after navigation preserves the new modal and consumes only the original draft', requiresNavigation('Works'), async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const bytes = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
  let submitted: any;
  const run = () => ({
    workId: 'work-1',
    sessionId: 'session-1',
    runId: 'run-left-view',
    submissionKey: submitted?.submissionKey,
    state: 4,
  });
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-image-capabilities'))
      return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      submitted = JSON.parse(r.body);
      await gate.promise;
      return { json: { run: run() } };
    }
    if (r.path.endsWith('/runs/run-left-view')) return { json: run() };
  });
  await page.locator('#chat-image-input').setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: bytes });
  await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
  await page.locator('#composer').fill('Original image caption');
  await button(page, 'send-message').click();
  await expect.poll(() => submitted?.images?.length).toBe(1);
  await backToWorks(page);
  await button(page, 'new-work').first().click();
  await page.locator('#create-name').fill('Keep this new form');
  gate.resolve();
  await expect.poll(() => api(page, "return adapter.chatSubmissions.has('work-1');")).toBe(false);
  await expect(page.locator('#create-name')).toHaveValue('Keep this new form');
  await button(page, 'close-modal').click();
  await page.locator('.work-name[data-action="open-work"][data-id="work-1"]').click();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('');
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 1);
});

test('DWUI-004 image-only drafts in another Session or Work trigger native beforeunload without uploads or persistence', requiresNavigation('Works'), async t => {
  const bytes = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
  const work = (id: string) => ({
    id,
    name: id === 'work-1' ? 'Recovery Work' : 'Other Work',
    observedState: 'ready',
    desiredState: 'running',
  });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: [work('work-1'), work('work-2')] } };
    if (r.path === 'works/work-2') return { json: work('work-2') };
    if (r.path === 'works/work-2/configuration')
      return {
        json: {
          desired: { skills: [], packages: [], agentsMd: '', mcp: { servers: [] } },
          active: {},
          pendingApply: false,
          runtime: { state: 'ready' },
        },
      };
    if (r.path.endsWith('/sessions')) return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    const session = /^works\/(work-[12])\/sessions\/(session-[12])$/.exec(r.path);
    if (session)
      return {
        json: {
          session: { workId: session[1], sessionId: session[2], modelPreference: null, source: { kind: 'chat' } },
          messages: [],
          runs: [],
        },
      };
    if (r.path.endsWith('/chat-image-capabilities'))
      return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
  });
  const auditPersistence = () =>
    page.evaluate(() => {
      (window as any).draftPersistenceWrites = [];
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        (window as any).draftPersistenceWrites.push(key);
        return setItem.call(this, key, value);
      };
      const open = indexedDB.open;
      indexedDB.open = function (...args: Parameters<IDBFactory['open']>) {
        (window as any).draftPersistenceWrites.push(`indexedDB:${args[0]}`);
        return Reflect.apply(open, this, args);
      };
    });
  const expectNoPersistence = async () => {
    assert.deepEqual(await page.evaluate(() => (window as any).draftPersistenceWrites), []);
  };
  const addImage = async (name: string) => {
    await page.locator('#composer').click();
    await expect(page.locator('#composer')).toHaveValue('');
    await page.locator('#chat-image-input').setInputFiles({ name, mimeType: 'image/png', buffer: bytes });
    await expect(page.locator('.chat-image-draft')).toHaveCount(1);
    await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
  };
  const cancelReload = async () => {
    const previous = page.url(),
      confirmation = page.waitForEvent('dialog', { timeout: 10000 });
    const navigation = page.reload({ waitUntil: 'commit' }).catch(() => null);
    const dialog = await confirmation;
    assert.equal(dialog.type(), 'beforeunload');
    await dialog.dismiss();
    await navigation;
    assert.equal(page.url(), previous);
  };
  const cleanReload = async () => {
    const dialogs: string[] = [];
    const onDialog = (dialog: import('@playwright/test').Dialog) => {
      dialogs.push(dialog.type());
      void dialog.accept();
    };
    page.on('dialog', onDialog);
    await page.reload({ waitUntil: 'load' });
    page.off('dialog', onDialog);
    assert.deepEqual(dialogs, [], 'no drafts must mean no native leave confirmation');
  };
  await auditPersistence();
  await addImage('private-image-draft.png');
  await button(page, 'sessions').click();
  await page.locator('[data-action="select-session"][data-id="session-2"]').click();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('');
  await cancelReload();
  await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', /session-2$/);
  await backToWorks(page);
  await page.locator('.work-name[data-id="work-2"]').click();
  await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await page.locator('#composer').click();
  await cancelReload();
  await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
  await backToWorks(page);
  await page.locator('.work-name[data-id="work-1"]').click();
  await button(page, 'sessions').click();
  await page.locator('[data-action="select-session"][data-id="session-1"]').click();
  await expect(page.locator('.chat-image-draft')).toContainText('private-image-draft.png');
  await expect(page.locator('#composer')).toHaveValue('');
  await page.getByRole('button', { name: 'Remove private-image-draft.png', exact: true }).click();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await expectNoPersistence();
  await cleanReload();
  await auditPersistence();
  await addImage('identity-private-draft.png');
  await api(page, "await adapter.switchCore('http://other-core.test')");
  await expect(page.getByRole('heading', { name: 'Connect to your Core', exact: true })).toBeVisible();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText('identity-private-draft.png');
  await page.locator('#auth-core').fill('http://other-core.test');
  await page.locator('#auth-account').fill('owner');
  await page.locator('#auth-password').fill('synthetic-password');
  await button(page, 'sign-in').click();
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
  await backToWorks(page);
  await page.locator('.work-name[data-id="work-1"]').click();
  await expect(page.locator('#composer')).toHaveValue('');
  await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await expectNoPersistence();
  await cleanReload();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  assert.deepEqual(
    requests.filter(r => !['GET', 'HEAD', 'PROPFIND'].includes(r.method)).map(r => `${r.method} ${r.path}`),
    ['PUT connection', 'POST login'],
  );
});
