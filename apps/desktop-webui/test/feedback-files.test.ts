import { requiresNavigation, setNarrowViewport, openSharedChat, openWorkTab } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import {
  base,
  mtime1,
  fixture,
  button,
  openRequests,
  listing,
  type Reply,
  deferred,
  fs52Listing,
  mtime2,
  uploads,
  api,
} from './feedback-fixture.js';

test('delivered file links open current Files content, bounded image previews and explicit failure exits', requiresNavigation('Services', 'Chat'), async t => {
  const png = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
  const jpeg = await readFile(new URL('../../../../fixtures/chat-images/jpeg.jpg', import.meta.url));
  const webp = await readFile(new URL('../../../../fixtures/chat-images/webp.webp', import.meta.url));
  const filesBase = '/_desktop/files/works/work-1/files/';
  const contents: Record<string, Buffer> = {
    'note.txt': Buffer.from('hello from chat\n'),
    'image.png': png,
    'photo.jpg': jpeg,
    'pic.webp': webp,
    'fake.txt': png,
    'broken.png': Buffer.concat([png.subarray(0, 8), Buffer.from('broken')]),
    'large.png': Buffer.from('x'),
  };
  const sizes: Record<string, number> = Object.fromEntries(Object.entries(contents).map(([name, bytes]) => [name, bytes.length]));
  sizes['large.png'] = 11 * 1024 * 1024;
  let missingExists = false;
  const row = (name: string, size: number, href = `${filesBase}${encodeURIComponent(name)}`) =>
    `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${size}</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const text =
    'Files: [报告.txt](piwork-file:/note.txt), [PNG](piwork-file:/image.png), [JPEG](piwork-file:/photo.jpg), ' +
    '[WebP](piwork-file:/pic.webp), [fake](piwork-file:/fake.txt), [broken](piwork-file:/broken.png), ' +
    '[large](piwork-file:/large.png), [missing](piwork-file:/missing.txt), [nested](piwork-file:/gone/note.txt).';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
          messages: [
            { entryId: 'assistant-1', runId: 'run-1', role: 'assistant', blocks: [{ blockId: 'b1', type: 'text', text }] },
          ],
          runs: [],
        },
      };
    if (!r.path.startsWith(filesBase)) return;
    const name = decodeURIComponent(r.path.slice(filesBase.length)).replace(/\/$/, '');
    if (name === 'gone' || name.startsWith('gone/')) return { status: 404 };
    const list = [...Object.keys(contents), ...(missingExists ? ['missing.txt'] : [])];
    if (r.method === 'PROPFIND') {
      if (!name)
        return {
          status: 207,
          body: `<d:multistatus xmlns:d="DAV:">${list.map(item => row(item, sizes[item]!)).join('')}</d:multistatus>`,
        };
      if (name === 'missing.txt' && !missingExists) return { status: 404 };
      return {
        status: 207,
        body: `<d:multistatus xmlns:d="DAV:">${row(name, name === 'missing.txt' ? 8 : (sizes[name] ?? 0))}</d:multistatus>`,
      };
    }
    if (r.method === 'GET') {
      if (name === 'missing.txt') return missingExists ? { body: 'now here' } : { status: 404 };
      const bytes = contents[name];
      return bytes ? { body: bytes } : { status: 404 };
    }
  });
  await openSharedChat(page);
  const posts = () => requests.filter(record => record.method === 'POST').length;
  const beforePosts = posts();

  // Focus chat must exit before Files is truly visible.
  await page.locator('[data-action="focus-chat"]').click();
  await expect(page.locator('#workspace-chat [data-action="restore-layout"]')).toBeVisible();
  await page.locator('a.chat-file-link[data-path="/image.png"]').click();
  await expect(page.locator('.file-image-preview img')).toBeVisible();
  assert.equal(await page.locator('#workspace-main').getAttribute('inert'), null);
  await expect
    .poll(() =>
      page.locator('.file-image-preview img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
    )
    .toBe(true);
  await expect(page.locator('[data-action="save-file"]')).toHaveCount(0);
  await expect(page.locator('.file-target-toolbar')).not.toContainText(/Saved|Unsaved/);

  // The same message link works from the Chat side panel of the Services layout.
  await openWorkTab(page, 'Services');
  await expect(page.locator('#workspace-chat')).toBeVisible();
  await page.locator('#workspace-chat a.chat-file-link[data-path="/photo.jpg"]').click();
  await expect(page.locator('.file-image-preview img')).toBeVisible();
  await expect(page.locator('#workspace-chat')).toBeVisible();
  await openSharedChat(page);

  // All three real image encodings decode; a fake suffix follows content, not its extension.
  for (const [label, path, bytes] of [
    ['PNG', '/image.png', png],
    ['JPEG', '/photo.jpg', jpeg],
    ['WebP', '/pic.webp', webp],
    ['fake suffix', '/fake.txt', png],
  ] as const) {
    await openSharedChat(page);
    await page.locator(`a.chat-file-link[data-path="${path}"]`).click();
    const image = page.locator('.file-image-preview img');
    await expect(image, label).toBeVisible();
    await expect
      .poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0), { message: label })
      .toBe(true);
    assert.ok(bytes.length > 0);
  }

  // 360px keeps the preview inside the page and Back to files is keyboard reachable.
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const back = page.locator('.file-target-toolbar [data-action="close-file"]');
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.file-table')).toBeVisible();
  await expect(page.locator('.breadcrumbs')).toContainText('Workspace');
  // The Files list opens images through the same preview capability as a chat link.
  await page.locator('[data-action="open-file"][data-path="/image.png"]').click();
  await expect(page.locator('.file-image-preview img')).toBeVisible();
  await expect
    .poll(() =>
      page.locator('.file-image-preview img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
    )
    .toBe(true);
  await page.locator('.file-target-toolbar [data-action="close-file"]').click();
  await expect(page.locator('.file-table')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });

  // Corrupt and over-budget images explain the limit and offer the real download only.
  await openSharedChat(page);
  await page.locator('a.chat-file-link[data-path="/broken.png"]').click();
  await expect(page.locator('.main-panel')).toContainText('not a valid PNG, JPEG or WebP');
  await expect(page.locator('.main-panel')).toContainText('Download file');
  await expect(page.locator('.file-image-preview img')).toHaveCount(0);
  await openSharedChat(page);
  await page.locator('a.chat-file-link[data-path="/large.png"]').click();
  await expect(page.locator('.main-panel')).toContainText('preview limits');
  assert.equal(requests.filter(record => record.method === 'GET' && record.path.endsWith('/large.png')).length, 0);

  // A missing target keeps its path and Retry resolves only after the file really exists.
  await openSharedChat(page);
  await page.locator('a.chat-file-link[data-path="/missing.txt"]').click();
  await expect(page.locator('.main-panel')).toContainText('File not found');
  await expect(page.locator('[data-action="retry-file-preview"]')).toBeVisible();
  missingExists = true;
  await page.locator('[data-action="retry-file-preview"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('now here');

  // A missing parent keeps the target explicit and Back lands on the nearest readable folder.
  await openSharedChat(page);
  await page.locator('a.chat-file-link[data-path="/gone/note.txt"]').click();
  await expect(page.locator('.main-panel')).toContainText('File not found');
  await page.locator('.file-target-toolbar [data-action="close-file"]').click();
  await expect(page.locator('.main-panel')).toContainText('folder is no longer available');
  await expect(page.locator('.breadcrumbs')).toContainText('Workspace');

  // The same hash works as a copied/reloaded current-login entry and creates no Run.
  const href = await page.locator('a.chat-file-link[data-path="/note.txt"]').getAttribute('href');
  await page.goto(`${base}/${href}`);
  await expect(page.locator('#file-editor')).toHaveValue('hello from chat\n');
  await page.reload();
  await expect(page.locator('.file-target-toolbar')).toContainText('note.txt');
  await expect(page.locator('#file-editor')).toHaveValue('hello from chat\n');
  await expect(page.locator('#workspace-main')).not.toHaveAttribute('inert');
  assert.equal(posts(), beforePosts, 'opening, retrying and reloading file targets submits no Run or control request');
});

test('a request reply file link returns to the original request inspector', async t => {
  const filesBase = '/_desktop/files/works/work-1/files/';
  const request = {
    requestId: 'request-file',
    goal: 'Publish the report',
    source: { kind: 'chat' },
    state: 'completed',
    disposition: 'live',
    updatedAt: 'now',
    runIds: ['run-1'],
    result: 'Report ready',
  };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/services')
      return { json: { services: [{ serviceId: 'notes', name: 'Notes', enabled: true, observedState: 'ready', access: { ports: [{ port: 3000, url: 'http://notes.test' }] } }] } };
    if (r.path === 'service-entries')
      return { json: { entryId: 'notes-entry', workId: 'work-1', serviceId: 'notes', port: 3000, origin: base, basePath: '/fixture-image-service', entryUrl: base + '/fixture-image-service', embed: 'allowed' } };
    if (r.path.startsWith('service-entries/')) return { json: { embed: 'allowed' } };
    if (r.path === 'works/work-1/agent-requests') return { json: { items: [request], nextCursor: null, checkedAt: 'now' } };
    if (r.path === 'works/work-1/agent-requests/request-file')
      return { json: { request, evidence: { items: [], nextCursor: null } } };
    if (r.path === 'works/work-1/runs/run-1')
      return {
        json: {
          runId: 'run-1',
          workId: 'work-1',
          sessionId: 'session-1',
          state: 4,
          finalText: 'Current: [report.txt](piwork-file:/note.txt)',
        },
      };
    if (r.path === filesBase + 'note.txt' && r.method === 'PROPFIND')
      return { status: 207, body: listing('request reply file', mtime1) };
    if (r.path === filesBase + 'note.txt' && r.method === 'GET')
      return { body: 'request reply file', headers: { 'Last-Modified': mtime1 } };
  });
  const frame = page.locator('iframe[data-service-key]');
  await expect(frame.contentFrame().getByRole('heading', { name: 'Image test service' })).toBeVisible();
  await frame.evaluate(el => { (window as any).__sourceDocument = (el as HTMLIFrameElement).contentDocument; });
  const writesBefore = requests.filter(record => record.method === 'POST').length;
  await openRequests(page);
  await page.locator('[data-action="pi-request-detail"][data-id="request-file"]').click();
  await expect(page.locator('.request-overview')).toContainText('Publish the report');
  await page.locator('.request-executions > summary').click();
  await page.locator('.request-execution > summary').click();
  const link = page.locator('.request-execution a.chat-file-link[data-path="/note.txt"]');
  await link.click();
  await expect(page.locator('#file-editor')).toHaveValue('request reply file');
  await expect(frame).toBeHidden();
  await expect(page.locator('[data-action="back-to-file-source"]')).toBeVisible();
  await page.locator('[data-action="back-to-file-source"]').click();
  await expect(page.locator('.request-overview')).toContainText('Publish the report');
  await expect(page.locator('#file-editor')).toHaveCount(0);
  await expect(link).toBeFocused();
  await expect(frame).toBeVisible();
  assert.equal(await frame.evaluate(el => (el as HTMLIFrameElement).contentDocument === (window as any).__sourceDocument), true);
  assert.equal(requests.filter(record => record.method === 'POST').length, writesBefore);
});

test('retrying a failed file read keeps the unsaved draft and its separate reread baseline', async t => {
  let failGet = false;
  const notePath = '/_desktop/files/works/work-1/files/note.txt';
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.method === 'PROPFIND' && (r.path === notePath || r.path === '/_desktop/files/works/work-1/files/'))
      return { status: 207, body: listing('server version', mtime1), headers: { 'Content-Type': 'application/xml' } };
    if (r.path === notePath && r.method === 'GET')
      return failGet ? { status: 503 } : { body: 'server version', headers: { 'Last-Modified': mtime1 } };
  });
  await openWorkTab(page, 'Files');
  await button(page, 'open-file').click();
  await page.locator('#file-editor').fill('draft stays');
  failGet = true;
  await button(page, 'refresh-files').click();
  await expect(page.locator('.main-panel')).toContainText('503');
  failGet = false;
  await page.locator('[data-action="retry-file-preview"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('draft stays');
  await expect(page.locator('.file-reread pre')).toHaveText('server version');
  await expect(page.locator('.file-target-toolbar')).toContainText('Unsaved');
  assert.equal(requests.filter(record => record.method === 'PUT').length, 0);
});

test('a chat file link honors the dirty file guard and only navigates after an explicit discard', async t => {
  const root = '/_desktop/files/works/work-1/files/';
  const reply = 'Open [other.txt](piwork-file:/other.txt).';
  const row = (name: string, body: string) =>
    `<d:response><d:href>${root}${name}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${Buffer.byteLength(body)}</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
          messages: [
            { entryId: 'assistant-1', runId: 'run-1', role: 'assistant', blocks: [{ blockId: 'b1', type: 'text', text: reply }] },
          ],
          runs: [],
        },
      };
    if (r.path === root && r.method === 'PROPFIND')
      return {
        status: 207,
        body: `<d:multistatus xmlns:d="DAV:">${row('note.txt', 'saved note')}${row('other.txt', 'other content')}</d:multistatus>`,
      };
    if (r.path === root + 'note.txt' && r.method === 'PROPFIND')
      return { status: 207, body: `<d:multistatus xmlns:d="DAV:">${row('note.txt', 'saved note')}</d:multistatus>` };
    if (r.path === root + 'other.txt' && r.method === 'PROPFIND')
      return { status: 207, body: `<d:multistatus xmlns:d="DAV:">${row('other.txt', 'other content')}</d:multistatus>` };
    if (r.path === root + 'note.txt' && r.method === 'GET') return { body: 'saved note', headers: { 'Last-Modified': mtime1 } };
    if (r.path === root + 'other.txt' && r.method === 'GET')
      return { body: 'other content', headers: { 'Last-Modified': mtime1 } };
  });
  await openWorkTab(page, 'Files');
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await page.locator('#file-editor').fill('dirty draft');
  const link = page.locator('#workspace-chat a.chat-file-link[data-path="/other.txt"]');
  await link.click();
  await expect(page.locator('#modal')).toContainText('Save your file changes?');
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(page.locator('#file-editor')).toHaveValue('dirty draft');
  assert.equal(new URL(page.url()).hash, '#/work/work-1');
  await link.click();
  await page.locator('#modal').getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page.locator('#file-editor')).toHaveValue('other content');
  assert.equal(requests.filter(record => record.method === 'PUT').length, 0);
});

test('a streamed reply only becomes a link when complete and opens the current file', async t => {
  const root = '/_desktop/files/works/work-1/files/';
  const finalText = '[report](piwork-file:/note.txt)';
  let completed = false;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
          messages: completed
            ? [
                { entryId: 'user-1', role: 'user', text: 'start' },
                { entryId: 'run-live-user', runId: 'run-live', role: 'user', text: 'produce a file' },
                {
                  entryId: 'assistant-1',
                  runId: 'run-live',
                  role: 'assistant',
                  blocks: [{ blockId: 'b1', type: 'text', text: finalText }],
                },
              ]
            : [{ entryId: 'user-1', role: 'user', text: 'start' }],
          runs: [],
        },
      };
    if (r.path === 'works/work-1/runs' && r.method === 'POST')
      return { status: 202, json: { run: { sessionId: 'session-1', runId: 'run-live', state: 1 }, reused: false } };
    if (r.path === 'works/work-1/runs/run-live/events') {
      completed = true;
      return {
        status: 200,
        body: `${JSON.stringify({ sequence: '1', kind: { $case: 'text', text: { delta: '[report](piwork-file:/not' } } })}\n${JSON.stringify({ sequence: '2', kind: { $case: 'text', text: { delta: 'e.txt)' } } })}\n${JSON.stringify({ sequence: '3', kind: { $case: 'state', state: { state: 4, finalText } } })}\n`,
        headers: { 'Content-Type': 'application/x-ndjson' },
      };
    }
    if (r.path === 'works/work-1/runs/run-live')
      return { json: { run: { runId: 'run-live', workId: 'work-1', sessionId: 'session-1', state: 4, finalText } } };
    if (r.method === 'PROPFIND' && (r.path === root || r.path === root + 'note.txt'))
      return { status: 207, body: listing('streamed file', mtime1), headers: { 'Content-Type': 'application/xml' } };
    if (r.path === root + 'note.txt' && r.method === 'GET')
      return { body: 'streamed file', headers: { 'Last-Modified': mtime1 } };
  });
  await page.locator('#composer').fill('produce a file');
  await button(page, 'send-message').click();
  await expect.poll(() => requests.some(r => r.path.endsWith('/history') && r.search?.includes('runId=run-live'))).toBe(true);
  const link = page.locator('a.chat-file-link[data-path="/note.txt"]');
  await expect(link).toBeVisible();
  assert.equal(
    requests.filter(record => record.path.startsWith('/_desktop/files/')).length,
    0,
    'rendering a reply must not read the workspace',
  );
  await link.click();
  await expect(page.locator('#file-editor')).toHaveValue('streamed file');
  assert.equal(requests.filter(record => record.method === 'POST' && record.path === 'works/work-1/runs').length, 1);
});

test('a revoked file session clears the preview and returns to sign-in', async t => {
  const root = '/_desktop/files/works/work-1/files/';
  let signedOut = false,
    revoked = false;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.path === 'session')
      return {
        json: signedOut
          ? { state: 'signed-out', generation: 2, csrf: 'revoked-csrf', coreUrl: 'http://core.test' }
          : {
              state: 'authenticated',
              generation: 1,
              csrf: 'local-session-csrf',
              coreUrl: 'http://core.test',
              user: { id: 'owner', account: 'owner', role: 'user' },
            },
      };
    if (r.method === 'PROPFIND' && (r.path === root || r.path === root + 'note.txt'))
      return { status: 207, body: listing('secret file', mtime1), headers: { 'Content-Type': 'application/xml' } };
    if (r.path === root + 'note.txt' && r.method === 'GET')
      return revoked
        ? { status: 401, headers: { 'X-Piwork-File-Error': 'AUTH_REQUIRED' } }
        : { body: 'secret file', headers: { 'Last-Modified': mtime1 } };
  });
  await openWorkTab(page, 'Files');
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('secret file');
  signedOut = true;
  revoked = true;
  await button(page, 'refresh-files').click();
  await expect(page.getByRole('heading', { name: 'Connect to your Core', exact: true })).toBeVisible();
  await expect(page.locator('#file-editor')).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText('secret file');
  assert.ok(
    requests.some(record => record.path === 'session'),
    'file auth reuses the session readback',
  );
});

test('file preview failure has one original read notice and successful retry retires it silently', async t => {
  let failRead = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path.startsWith('/_desktop/files/')) {
      if (r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1) };
      if (r.method === 'GET') return failRead ? { status: 503 } : { body: 'original', headers: { 'Last-Modified': mtime1 } };
    }
  });
  await openWorkTab(page, 'Files');
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(button(page, 'retry-file-preview')).toBeVisible();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(1);
  await expect(page.locator('.notice-host .notice-error')).toContainText('/note.txt');
  await page.locator('.notice-host .notice-recovery').click();
  await expect(button(page, 'retry-file-preview')).toBeFocused();
  failRead = false;
  await button(page, 'retry-file-preview').click();
  await expect(page.locator('#file-editor')).toHaveValue('original');
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(0);
  await expect(page.locator('.notice-host .notice-success')).toHaveCount(0);
  // Recovery is observable in the original preview, without importing entry-private action state.
  await expect(button(page, 'retry-file-preview')).toHaveCount(0);
  await expect(page.locator('#file-editor')).toBeEditable();
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'GET' && r.path.endsWith('/note.txt')).length, 2);
});

test('failed directory prerequisite never leaves an existing dirty preview loading', async t => {
  let failDirectory = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path.startsWith('/_desktop/files/')) {
      if (r.method === 'PROPFIND') return failDirectory ? { status: 503 } : { status: 207, body: listing('original', mtime1) };
      if (r.method === 'GET') return { body: 'original', headers: { 'Last-Modified': mtime1 } };
    }
  });
  await openWorkTab(page, 'Files');
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await page.locator('#file-editor').fill('keep this unsaved draft');
  const reads = requests.filter(r => r.method === 'GET' && r.path.endsWith('/note.txt')).length;
  failDirectory = true;
  await button(page, 'refresh-files').click();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(1);
  await expect(page.locator('#file-editor')).toHaveValue('keep this unsaved draft');
  await expect(button(page, 'refresh-files')).not.toHaveAttribute('aria-busy', 'true');
  // A failed directory prerequisite leaves the existing editor usable, not a loading replacement.
  await expect(page.locator('#file-editor')).toBeEditable();
  await expect(button(page, 'retry-file-preview')).toHaveCount(0);
  await expect(page.locator('.file-reread')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'GET' && r.path.endsWith('/note.txt')).length, reads);
  assert.equal(
    requests.filter(r => ['PUT', 'COPY', 'MOVE', 'DELETE'].includes(r.method) && r.path.startsWith('/_desktop/files/')).length,
    0,
  );
});

test('FS52-A obsolete file refresh cannot publish an error into a newer selection', async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  let holdNextListing = false;
  const { page, requests } = await fixture(t, async r => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') {
      if (holdNextListing) {
        holdNextListing = false;
        await gate.promise;
      }
      return { status: 207, body: fs52Listing(['note.txt', 'other.txt']) };
    }
    if (r.method === 'GET')
      return { body: r.path.endsWith('/note.txt') ? 'note body' : 'other body', headers: { 'Last-Modified': mtime1 } };
  });
  await openWorkTab(page, 'Files');
  await page.locator('[data-action="open-file"][data-path="/other.txt"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('other body');
  const reads = requests.filter(r => r.method === 'PROPFIND').length;
  holdNextListing = true;
  const originalRequest = page.waitForRequest(request => request.method() === 'PROPFIND');
  await button(page, 'refresh-files').click();
  const heldRequest = await originalRequest;
  await expect.poll(() => requests.filter(r => r.method === 'PROPFIND').length).toBe(reads + 1);
  await button(page, 'close-file').click();
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('note body');
  gate.resolve();
  const response = await heldRequest.response();
  await response?.finished();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  await expect(button(page, 'refresh-files')).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(0);
  await expect(page.locator('#file-editor')).toHaveValue('note body');
  assert.equal(requests.filter(r => ['PUT', 'DELETE', 'COPY', 'MOVE'].includes(r.method)).length, 0);
});

test('FS52-ZH acknowledged versioned Save does not become a translated readback error', async t => {
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1) };
    if (r.method === 'GET') return { body: 'original', headers: { 'Last-Modified': mtime1 } };
    if (r.method === 'PUT') return { status: 204, headers: { 'Last-Modified': mtime2 } };
  });
  await page.evaluate(async () =>
    (await import(new URL('/desktop/browser/locale.js', location.href).href)).chooseLocale('zh-CN'),
  );
  await openWorkTab(page, 'Files');
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await page.locator('#file-editor').fill('新的已提交正文');
  await expect(page.locator('.file-target-toolbar')).toContainText('未保存');
  const acknowledged = page.waitForResponse(
    response => response.request().method() === 'PUT' && response.url().endsWith('/note.txt') && response.status() === 204,
  );
  await button(page, 'save-file').click();
  assert.equal((await acknowledged).status(), 204);
  await expect(page.locator('.file-target-toolbar')).toContainText('已保存');
  await expect(button(page, 'save-file')).not.toHaveAttribute('aria-busy', 'true');
  await expect(button(page, 'save-file').locator('.pending-dots')).toHaveCount(0);
  await expect(button(page, 'save-file')).toBeDisabled();
  await expect(page.locator('#file-editor')).toHaveValue('新的已提交正文');
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(0);
  await expect(page.locator('[data-action-status]').filter({ hasText: '刷新未确认' })).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'PUT').length, 1);
});

test('FS52-selection current rows reconcile separately from original partial and unknown results', async t => {
  let names = ['note.txt', 'success.txt', 'blocked.txt', 'unknown.txt'];
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') return { status: 207, body: fs52Listing(names) };
    if (r.method === 'DELETE') {
      const name = r.path.split('/').pop()!;
      if (name === 'blocked.txt') return { status: 403, json: { message: 'Original explicit rejection' } };
      names = names.filter(item => item !== name);
      return name === 'unknown.txt' ? { status: 502, json: { message: 'Original write receipt unavailable' } } : { status: 204 };
    }
  });
  await openWorkTab(page, 'Files');
  for (const name of ['success.txt', 'blocked.txt', 'unknown.txt']) await page.locator(`[data-file-select="/${name}"]`).check();
  await button(page, 'file-delete').click();
  await button(page, 'confirm-file-delete').click();
  const originalUnknown = page
    .locator('#modal .transfer-results .transfer-row')
    .filter({ has: page.locator('code', { hasText: /^\/unknown\.txt$/ }) });
  await expect(originalUnknown).toHaveCount(1);
  await expect(originalUnknown).toContainText('unknown · Result not confirmed (502).');
  await expect(page.locator('#modal [data-retry-source="/unknown.txt"]')).toHaveCount(0);
  await expect(page.locator('#modal [data-retry-source="/blocked.txt"]')).toHaveCount(1);
  await expect(page.locator('#modal [data-retry-source="/success.txt"]')).toHaveCount(0);
  await page.locator('#modal .modal-head [data-action=close-modal]').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.selection-count')).toContainText('1');
  await expect(page.locator('[data-file-select="/blocked.txt"]')).toBeChecked();
  await expect(page.locator('[data-file-select="/note.txt"]')).not.toBeChecked();
  await expect(page.locator('.main-panel .transfer-results')).toContainText('/unknown.txt');
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 3);
});

test('sticky file read failure leaves narrow Work options and Settings pointer-accessible', requiresNavigation('Settings'), async t => {
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1) };
    if (r.method === 'GET') return { status: 503, json: { message: 'Original file unavailable' } };
  });
  await setNarrowViewport(page, 455, 772);
  await openWorkTab(page, 'Files');
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(1);
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await expect(page.locator('[role="menu"][data-menu-scope="work-header"]')).toBeVisible();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
  await expect(page.locator('.settings-page')).toBeVisible();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(1);
  assert.equal(
    requests.filter(
      r =>
        ['POST', 'PUT', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method) && !r.path.endsWith('/configuration/editor/read'),
    ).length,
    0,
  );
});

test('sticky directory read failure leaves narrow File More and New folder pointer-accessible', async t => {
  let failed = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path.startsWith('/_desktop/files/') && r.method === 'PROPFIND')
      return failed
        ? { status: 503, json: { message: 'Original directory unavailable' } }
        : { status: 207, body: listing('original', mtime1) };
  });
  await setNarrowViewport(page, 455, 772);
  await openWorkTab(page, 'Files');
  await expect(page.locator('.file-row')).toHaveCount(1);
  failed = true;
  await button(page, 'refresh-files').click();
  await expect(page.locator('.notice-host .notice-error').filter({ hasText: '/ · Workspace cannot be read (503).' })).toHaveCount(
    1,
  );
  await button(page, 'file-add').click();
  await expect(page.locator('.file-actions-menu')).toBeVisible();
  await page.locator('.file-actions-menu [data-action="new-folder"]').click();
  await expect(page.locator('#modal #form-name')).toBeVisible();
  await page.locator('#modal [data-action="confirm-folder"]').click();
  await expect(page.locator('#modal')).toContainText('Enter a name without path separators.');
  await expect(page.locator('#modal #form-name')).toHaveValue('');
  assert.equal(requests.filter(r => r.method === 'MKCOL').length, 0);
  await expect(page.locator('.notice-host .notice-error').filter({ hasText: '/ · Workspace cannot be read (503).' })).toHaveCount(
    1,
  );
  await expect(
    page.locator('.notice-host .notice-error').filter({ hasText: 'Enter a name without path separators.' }),
  ).toHaveCount(1);
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(2);
  await expect(page.locator('#app')).not.toContainText('Original directory unavailable');
  await expect(page.locator('.notice-host')).not.toContainText('Original directory unavailable');
  assert.equal(requests.filter(r => ['POST', 'PUT', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
});

test('FS52 native XHR mixed uploads preserve 201 and 502 while retrying only the original 403 file', async t => {
  const directory = '/_desktop/files/works/work-1/files/';
  const files = ['success.bin', 'blocked.bin', 'unknown.bin'].map((name, index) => ({
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from([0, 255, index, 128]),
  }));
  const puts: { path: string; bytes: Buffer; condition: string | undefined; status: number }[] = [];
  const previousUploadHandler = uploads.handle;
  t.after(async () => {
    uploads.handle = previousUploadHandler;
  });
  uploads.handle = async (request, response) => {
    const path = new URL(request.url!, base).pathname;
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const previous = puts.filter(put => put.path === path).length;
    const status = path === directory + 'blocked.bin' && previous === 0 ? 403 : path === directory + 'unknown.bin' ? 502 : 201;
    puts.push({ path, bytes: Buffer.concat(chunks), condition: request.headers['if-none-match'], status });
    response.writeHead(status, { 'Content-Type': 'application/json', 'Last-Modified': mtime2 });
    response.end(
      status === 201
        ? ''
        : JSON.stringify({
            message: status === 403 ? 'Synthetic upload denied' : 'Synthetic upload acknowledgement unavailable',
          }),
    );
  };
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(directory)) return;
    if (r.method === 'PUT') return { passthrough: true };
    if (r.method === 'HEAD') return { status: 404 };
    if (r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1) };
  });
  await openWorkTab(page, 'Files');
  await button(page, 'file-add').click();
  await page.locator('#file-actions [data-action=upload]').click();
  await page.locator('#upload-input').setInputFiles(files);
  const rows = page.locator('#modal .transfer-results .transfer-row');
  const row = (name: string) => rows.filter({ has: page.locator('code', { hasText: '/' + name }) });
  await expect(rows).toHaveCount(3);
  await expect(row('success.bin')).toContainText('Confirmed');
  await expect(row('blocked.bin')).toContainText('Request failed (403)');
  await expect(row('unknown.bin')).toContainText(/unknown/i);
  await expect(row('unknown.bin')).toContainText('Result not confirmed (502)');
  await expect(page.locator('#modal .transfer-results')).not.toContainText('Synthetic upload denied');
  await expect(page.locator('#modal .transfer-results')).not.toContainText('Synthetic upload acknowledgement unavailable');
  assert.deepEqual(
    puts.map(put => put.status),
    [201, 403, 502],
  );
  for (const [index, put] of puts.entries()) {
    assert.equal(put.path, directory + files[index]!.name);
    assert.deepEqual(put.bytes, files[index]!.buffer);
    assert.equal(put.condition, '*');
  }
  const retry = page.locator('#modal [data-action=confirm-upload-overwrite][data-upload-mode=retry]');
  await expect(retry).toBeEnabled();
  await expect(page.locator('#modal [data-upload-mode=overwrite]')).toHaveCount(0);
  await retry.click();
  await expect(row('blocked.bin')).toContainText('Confirmed');
  await expect(row('success.bin')).toContainText('Confirmed');
  await expect(row('unknown.bin')).toContainText('Result not confirmed (502)');
  await expect(retry).toHaveCount(0);
  await expect(page.locator('#modal [data-upload-mode=overwrite]')).toHaveCount(0);
  assert.deepEqual(
    puts.map(put => [put.path, put.status]),
    [
      [directory + 'success.bin', 201],
      [directory + 'blocked.bin', 403],
      [directory + 'unknown.bin', 502],
      [directory + 'blocked.bin', 201],
    ],
  );
  assert.deepEqual(puts[3]!.bytes, files[1]!.buffer);
  assert.equal(puts[3]!.condition, '*');
  const heads = requests.filter(r => r.method === 'HEAD').map(r => r.path);
  assert.deepEqual(heads, [
    directory + 'success.bin',
    directory + 'blocked.bin',
    directory + 'unknown.bin',
    directory + 'blocked.bin',
  ]);
  await page.locator('#modal .modal-footer [data-action=close-modal]').click();
  await button(page, 'file-add').click();
  await page.locator('#file-actions [data-action=upload]').click();
  await page.locator('#upload-input').setInputFiles(files[2]!);
  await expect(page.locator('.notice-host')).toContainText('The earlier result for /unknown.bin is unknown');
  assert.deepEqual(
    requests.filter(r => r.method === 'HEAD').map(r => r.path),
    heads,
  );
  assert.equal(puts.length, 4);
  assert.equal(requests.filter(r => r.method === 'PUT').length, 4);
  assert.equal(requests.filter(r => ['POST', 'PATCH', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
});

test('Save unknown HTTP receipt keeps the original draft locked without a false Confirmed result or replay', async t => {
  const path = '/_desktop/files/works/work-1/files/note.txt';
  let saved = 'original';
  const { page, requests } = await fixture(t, r => {
    if (r.method === 'PROPFIND') return { status: 207, body: listing(saved, mtime1) };
    if (r.path === path && r.method === 'GET') return { body: saved, headers: { 'Last-Modified': mtime1 } };
    if (r.path === path && r.method === 'PUT') {
      saved = r.body;
      return { status: 502, json: { message: 'Synthetic acknowledgement lost after write' } };
    }
  });
  await openWorkTab(page, 'Files');
  await page.locator('[data-action=open-file][data-path="/note.txt"]').click();
  await page.locator('#file-editor').fill('original submitted draft');
  await button(page, 'save-file').click();
  const notice = page.locator('.notice-host .notice-unknown').filter({ hasText: '/note.txt' });
  await expect(notice).toContainText('0 paths confirmed; 1 need review');
  await expect(page.locator('.notice-host .notice-success')).toHaveCount(0);
  await expect(page.locator('[data-action-status]').filter({ hasText: /^Confirmed$/ })).toHaveCount(0);
  await expect(page.locator('#workspace-main')).toContainText('The previous write needs review');
  await expect(page.locator('#file-editor')).toHaveValue('original submitted draft');
  await expect(button(page, 'save-file')).toBeDisabled();
  await notice.locator('.notice-close').click();
  await expect(notice).toHaveCount(0);
  await expect(button(page, 'save-file')).toBeDisabled();
  await expect(page.locator('#workspace-main')).toContainText('The previous write needs review');
  await button(page, 'refresh-files').click();
  await expect(page.locator('.file-reread')).toContainText('original submitted draft');
  await expect(page.locator('#file-editor')).toHaveValue('original submitted draft');
  assert.equal(requests.filter(r => r.path === path && r.method === 'PUT').length, 1);
  assert.equal(requests.filter(r => r.path === path && r.method === 'PUT')[0]?.body, 'original submitted draft');
  assert.equal(requests.filter(r => ['POST', 'PATCH', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
});

test('Files upload with unknown total keeps real bytes and stops animation at failure', async t => {
  const { page } = await fixture(t, r =>
    r.method === 'PROPFIND' ? { status: 207, body: listing('original', mtime1) } : undefined,
  );
  await openWorkTab(page, 'Files');
  await api(
    page,
    "adapter.uploadProgress.set('work-1',{scope:'files',path:'sample.txt',phase:'Uploading',transferred:42,index:1,count:1}); adapter.emit()",
  );
  const trigger = button(page, 'file-add');
  await expect(trigger.locator('.pending-dots')).toHaveCount(1);
  await expect(trigger).toHaveAttribute('aria-label', /42 bytes/);
  await trigger.click();
  await page.locator('.file-upload-details summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.file-upload-details')).toContainText('42 bytes');
  await expect(page.locator('.file-upload-details progress')).toHaveCount(0);
  await api(
    page,
    "adapter.uploadProgress.set('work-1',{scope:'files',path:'sample.txt',phase:'failed',error:'failed',transferred:42,index:1,count:1}); adapter.emit()",
  );
  await expect(trigger.locator('.pending-dots')).toHaveCount(0);
});

test('DWUI-012 readonly file callback after Core switch cannot reopen a file or expose its contents', async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  const { page } = await fixture(t, async r => {
    if (r.path.startsWith('/_desktop/files/')) {
      if (r.method === 'GET') {
        await gate.promise;
        return { body: 'original private file' };
      }
      return { status: 207, body: listing('original private file', mtime1) };
    }
  });
  await openWorkTab(page, 'Files');
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(page.locator('.file-target-toolbar')).toContainText('note.txt');
  await expect(page.locator('.read-placeholder')).toHaveAttribute('aria-label', 'Reading note.txt…');
  await api(page, "await adapter.switchCore('http://new-core.test')");
  gate.resolve();
  await expect(page.getByRole('heading', { name: 'Connect to your Core' })).toBeVisible();
  await expect(page.locator('#app')).not.toContainText('original private file');
  await expect(page.locator('#file-editor')).toHaveCount(0);
});

test('DWUI-019 Files navigation leaves no Checked/ISO stack and Refresh confirmation expires', requiresNavigation('Services'), async t => {
  const { page } = await fixture(t, r => {
    if (r.method !== 'PROPFIND') return;
    const path = r.path.includes('/files/apps') ? (r.path.includes('/child') ? '' : 'apps/child/') : 'apps/';
    return {
      body: `<d:multistatus xmlns:d="DAV:">${path ? `<d:response><d:href>/_desktop/files/works/work-1/files/${path}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>` : ''}</d:multistatus>`,
    };
  });
  await openWorkTab(page, 'Files');
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await page.locator('[data-action="open-file"][data-path="/apps"]').click();
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await page.locator('[data-action="open-file"][data-path="/apps/child"]').click();
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await page.locator('[data-action="file-path"][data-path="/"]').click();
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await button(page, 'refresh-files').click();
  await expect(page.locator('[data-action-status]')).toHaveCount(0, { timeout: 4000 });
  await openWorkTab(page, 'Services');
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  assert.doesNotMatch(await page.locator('#app').innerText(), /· Checked · \d{4}-|Not confirmed.*Checked/);
});

test('Files row command menu keeps explicit path and keyboard focus', async t => {
  const { page } = await fixture(t, async r => {
    if (r.path.startsWith('/_desktop/files/') && r.method === 'PROPFIND')
      return {
        status: 207,
        body: listing('original', mtime1).replace(
          '</d:multistatus>',
          '<d:response><d:href>/_desktop/files/works/work-1/files/archive/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>',
        ),
      };
  });
  await openWorkTab(page, 'Files');
  const trigger = page.locator('[data-action="file-menu"][data-path="/note.txt"]');
  await trigger.focus();
  await page.keyboard.press('Enter');
  const menu = page.locator('[role="menu"][data-menu-scope="file-row"]');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[role="menuitem"]')).toHaveCount(6);
  await expect(menu.locator('[data-action="file-delete"]')).toHaveAttribute('data-path', '/note.txt');
  await expect(menu.locator('[data-action="file-delete"]')).toHaveClass(/danger/);
  await page.keyboard.press('End');
  await expect(menu.locator('[data-action="file-delete"]')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(menu.locator('[data-action="open-file"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await menu.locator('[data-action="file-rename"]').click();
  await expect(page.locator('#form-name')).toHaveValue('note.txt');
  await button(page, 'close-modal').click();
  await expect(trigger).toBeFocused();
  const directoryTrigger = page.locator('[data-action="file-menu"][data-path="/archive"]');
  await directoryTrigger.click();
  await expect(menu.locator('[data-action="download-file"]')).toHaveAttribute('data-disabled', '');
});

for (const action of ['read', 'path', 'refresh', 'save', 'folder', 'rename', 'move', 'copy', 'delete', 'upload'] as const)
  test(`D11–D13 ${action} keeps path feedback and confirms before directory refresh`, async t => {
    const operation = deferred(),
      refresh = deferred();
    t.after(async () => {
      operation.resolve();
      refresh.resolve();
    });
    let armed = false,
      confirmed = false;
    const listingWithDirectory = listing('original', mtime1).replace(
      '</d:multistatus>',
      '<d:response><d:href>/_desktop/files/works/work-1/files/archive/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>',
    );
    const method =
      action === 'folder'
        ? 'MKCOL'
        : action === 'rename' || action === 'move'
          ? 'MOVE'
          : action === 'copy'
            ? 'COPY'
            : action === 'delete'
              ? 'DELETE'
              : action === 'save' || action === 'upload'
                ? 'PUT'
                : action === 'read'
                  ? 'GET'
                  : 'PROPFIND';
    let uploadedBytes: Buffer | undefined;
    if (action === 'upload') {
      uploads.handle = async (request, response) => {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk);
        uploadedBytes = Buffer.concat(chunks);
        await operation.promise;
        confirmed = true;
        response.writeHead(201, { 'Last-Modified': mtime2 });
        response.end();
      };
      t.after(async () => {
        uploads.handle = undefined;
      });
    }
    const { page, requests } = await fixture(t, async r => {
      if (r.path.startsWith('/_desktop/files/')) {
        if (action === 'upload' && r.method === 'PUT') return { passthrough: true };
        if (armed && r.method === method) {
          await operation.promise;
          confirmed = true;
        } else if (confirmed && r.method === 'PROPFIND') await refresh.promise;
        if (r.method === 'PROPFIND') return { status: 207, body: listingWithDirectory };
        if (r.method === 'HEAD') return { status: 404 };
        if (r.method === 'GET') return { body: 'original', headers: { 'Last-Modified': mtime1 } };
        return { status: 201, headers: { 'Last-Modified': mtime2 } };
      }
    });
    await openWorkTab(page, 'Files');
    let trigger = '';
    if (action === 'read') trigger = 'open-file';
    else if (action === 'path') trigger = 'file-path';
    else if (action === 'refresh') trigger = 'refresh-files';
    else if (action === 'save') {
      await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
      await page.locator('#file-editor').fill('submitted');
      trigger = 'save-file';
    } else if (action === 'folder') {
      await button(page, 'file-add').click();
      await button(page, 'new-folder').click();
      await page.locator('#form-name').fill('research');
      trigger = 'confirm-folder';
    } else if (action !== 'upload') {
      await page.locator('[data-action="file-menu"][data-path="/note.txt"]').click();
      await button(page, 'file-' + action).click();
      if (action === 'rename') await page.locator('#form-name').fill('renamed.txt');
      if (action === 'move' || action === 'copy') await page.locator('#form-destination').selectOption('/archive');
      trigger = action === 'delete' ? 'confirm-file-delete' : 'confirm-transfer';
    }
    armed = true;
    const before = requests.filter(r => r.method === method && r.path.startsWith('/_desktop/files/')).length;
    if (action === 'upload') {
      await button(page, 'file-add').click();
      await page.locator('[data-action=upload]').click();
      await page
        .locator('#upload-input')
        .setInputFiles({ name: 'binary.dat', mimeType: 'application/octet-stream', buffer: Buffer.from([0, 255, 1, 128]) });
    } else if (action === 'read') await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
    else await button(page, trigger).click();
    if (action === 'read') {
      await expect(page.locator('.file-target-toolbar')).toContainText('note.txt');
      await expect(page.locator('.read-placeholder')).toHaveAttribute('aria-label', 'Reading note.txt…');
    } else if (action === 'path' || action === 'refresh') {
      await expect(button(page, 'refresh-files')).toHaveAttribute('aria-busy', 'true');
      await expect(button(page, 'refresh-files')).toHaveAccessibleName('Reading files…');
    } else
      await expect(
        page
          .locator('[aria-busy="true"]')
          .filter({ has: page.locator('.pending-dots') })
          .first(),
      ).toBeVisible();
    if (action === 'upload') {
      await button(page, 'file-add').click();
      await page.locator('.file-upload-details summary').click();
      await expect(page.locator('#app')).toContainText('File 1 of 1');
      await expect(page.locator('#app')).toContainText('Waiting for confirmation');
    }
    await expect
      .poll(() => requests.filter(r => r.method === method && r.path.startsWith('/_desktop/files/')).length - before)
      .toBe(1);
    if (action === 'save') {
      await page.locator('#file-editor').fill('newer unsaved');
      operation.resolve();
      await expect(page.locator('#file-editor')).toHaveValue('newer unsaved');
      await expect(page.locator('#app')).toContainText('Unsaved');
    } else {
      operation.resolve();
      if (['folder', 'rename', 'move', 'copy', 'delete', 'upload'].includes(action)) {
        const target = action === 'folder' ? '/research' : action === 'upload' ? 'binary.dat' : '/note.txt';
        const receipt = page.locator('.notice-host .notice-success').filter({ hasText: target });
        await expect(receipt).toHaveCount(1);
        await expect(receipt).toContainText('1 paths confirmed; 0 need review');
        await expect.poll(() => confirmed).toBe(true);
        await expect(button(page, 'refresh-files')).toHaveAttribute('aria-busy', 'true');
      }
    }
    if (action === 'upload') {
      const put = requests.find(r => r.method === 'PUT')!;
      assert.deepEqual(uploadedBytes, Buffer.from([0, 255, 1, 128]));
      assert.equal(put.headers['if-none-match'], '*');
    }
    refresh.resolve();
  });

test('paged replies expose Work file links only after the saved message is complete', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await api(
    page,
    `const session = adapter.getWork('work-1').sessions.find(s => s.id === 'session-1');
    session.messages.push({ id: 'paged-file-reply', role: 'assistant',
      text: '[report.txt](piwork-file:/output/report.txt)', historyIncomplete: true });
    adapter.emit();`,
  );
  await expect(page.locator('#messages')).not.toContainText('Part of this message is not loaded.');
  await page.locator('[data-action=chat-history-status]').click();
  await expect(page.locator('#modal')).toContainText('Part of this message is not loaded.');
  await page.keyboard.press('Escape');
  await expect(page.locator('a.chat-file-link')).toHaveCount(0);
  await api(
    page,
    `const session = adapter.getWork('work-1').sessions.find(s => s.id === 'session-1');
    session.messages.find(message => message.id === 'paged-file-reply').historyIncomplete = false;
    adapter.emit();`,
  );
  const link = page.locator('a.chat-file-link');
  await expect(link).toHaveCount(1);
  await expect(link).toHaveText('report.txt');
  await expect(link).toHaveAttribute('data-path', '/output/report.txt');
  await expect(link).toHaveAttribute('href', /#\/work\/work-1\//);
  await expect(page.locator('.history-partial')).toHaveCount(0);
  assert.equal(requests.filter(record => record.path.startsWith('/_desktop/files/')).length, 0);
  assert.equal(requests.filter(record => record.method === 'POST').length, 0);
});

for (const width of [360, 500])
  test(`Action hierarchy: narrow Files controls remain visible without selection row shifts at ${width}px`, async t => {
    const { page, requests } = await fixture(t, r =>
      r.method === 'PROPFIND' ? { status: 207, body: listing('original', mtime1) } : undefined,
    );
    await setNarrowViewport(page, width, 800);
    await expect(button(page, 'work-menu')).toBeVisible();
    await openWorkTab(page, 'Files');
    await expect(page.getByText('Select files for actions', { exact: true })).toHaveCount(0);
    const row = page.locator('.file-row').first(),
      select = row.locator('[data-file-select]');
    const before = await row.boundingBox();
    assert.ok(before);
    for (const selected of [true, false]) {
      await select.setChecked(selected);
      const after = await row.boundingBox();
      assert.ok(after);
      assert.ok(Math.abs(after.y - before.y) <= 1);
      const toolbar = await page.locator('.files-toolbar').boundingBox(),
        actions = await page.locator('.file-toolbar-actions').boundingBox();
      assert.ok(toolbar && actions);
      assert.ok(actions.y + actions.height <= toolbar.y + toolbar.height + 1, 'toolbar contains its actions');
      for (const action of selected
        ? ['file-copy', 'file-move', 'file-delete', 'clear-selection']
        : ['refresh-files', 'file-add'])
        await expect(button(page, action)).toBeVisible();
      if (!selected) {
        await button(page, 'file-add').click();
        for (const action of ['upload', 'new-folder', 'webdav']) await expect(button(page, action)).toBeVisible();
        await page.keyboard.press('Escape');
      }
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(
      requests.filter(
        request =>
          request.method !== 'GET' &&
          request.path.startsWith('/_desktop/files/') &&
          !['PROPFIND', 'HEAD'].includes(request.method),
      ).length,
      0,
    );
  });
