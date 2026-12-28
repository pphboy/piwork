import { requiresNavigation } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import { chromium, expect } from '@playwright/test';

// Serve the production build; run npm run build before this test.
test('global commands: keyboard and visible trigger search and dispatch the admitted action', requiresNavigation('Works'), async t => {
  const browserDir = new URL('../browser/', import.meta.url);
  const server = createServer(async (req, res) => {
    const path = new URL(req.url || '/', 'http://localhost').pathname;
    try {
      if (path.startsWith('/desktop/browser/')) {
        const name = path.slice('/desktop/browser/'.length);
        res.setHeader('Content-Type', 'application/javascript'); res.end(await readFile(new URL(name, browserDir))); return;
      }
      const file = path.endsWith('.css') ? path.slice(1) : path.endsWith('.svg') ? 'piwork-logo.svg' : path.endsWith('.png') ? 'piwork-favicon.png' : 'index.html';
      res.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.png') ? 'image/png' : 'text/html');
      res.end(await readFile(new URL('../public/' + file, import.meta.url)));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise<void>(done => server.close(() => done())));
  const address = server.address(); assert(address && typeof address !== 'string');
  const browser = await chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN ? { headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { headless: true, channel: 'chromium' });
  t.after(() => browser.close());
  const page = await browser.newPage({ hasTouch: true });
  const writes: string[] = [];
  let signedIn = true;
  const fileReads: string[] = [], fileWrites: string[] = [];
  let delayDirectory = false, releaseDirectory: (() => void) | undefined;
  t.after(() => releaseDirectory?.());
  await page.route('**/_desktop/files/**', async route => {
    const path = new URL(route.request().url()).pathname, method = route.request().method();
    if (method === 'PROPFIND') {
      fileReads.push(path);
      if (delayDirectory) await new Promise<void>(resolve => { releaseDirectory = resolve; });
      return route.fulfill({ status: 207, contentType: 'application/xml', body: `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-chat/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>13</d:getcontentlength><d:getlastmodified>Wed, 14 Oct 2026 00:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>` });
    }
    if (method === 'GET') return route.fulfill({ body: 'original note', headers: { 'Last-Modified': 'Wed, 14 Oct 2026 00:00:00 GMT' } });
    fileWrites.push(`${method} ${path}`);
    return route.fulfill({ status: 409, json: { code: 'UNEXPECTED_WRITE' } });
  });
  await page.route('**/_desktop/api/**', async route => {
    const path = new URL(route.request().url()).pathname.slice('/_desktop/api/'.length);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) writes.push(`${route.request().method()} ${path}`);
    if (path === 'logout') signedIn = false;
    const session = signedIn ? { state: 'authenticated', generation: 1, csrf: 'fixture', coreUrl: 'http://127.0.0.1:17871', user: { id: 'user', account: 'user', role: 'user' } } : { state: 'unauthenticated', generation: 2 };
    const work = { id: 'work-chat', name: 'Chat Work', observedState: 'ready', desiredState: 'running' };
    const payload: Record<string, unknown> = {
      logout: { view: session, credentialCleared: true, remoteRevocationConfirmed: true }, session,
      preferences: { coreUrl: null }, status: { health: { available: true }, readiness: { available: true, value: { state: 'READY', ready: true } }, service: { available: true }, files: { available: true } },
      works: { works: [work] }, 'known-operations': { operations: [] }, 'works/work-chat': work,
      'works/work-chat/services': { services: [] }, 'works/work-chat/sessions': { sessions: [] },
      'works/work-chat/models': { models: [], defaultModel: { modelRef: null, label: 'Fixture', provider: 'fixture', model: 'one' } },
      'works/work-chat/configuration': { workId: 'work-chat', desired: { skills: [], packages: [], agentsMd: '' }, pendingApply: false }, 'works/work-chat/packages': { packages: [] },
    };
    await route.fulfill({ json: payload[path] ?? {} });
  });
  page.on('pageerror', error => console.error('pageerror:', error));
  page.on('console', message => { if (message.type() === 'error') console.error('console:', message.text()); });
  await page.goto(`http://127.0.0.1:${address.port}/#/works`);
  await expect(page.locator('.works-page')).toBeVisible();
  const trigger = page.locator('#desktop-sidebar [data-global-commands]');
  await trigger.focus();
  await page.keyboard.press('Control+k');
  const search = page.getByRole('combobox', { name: 'Search commands' });
  const paletteOptions = page.getByRole('listbox', { name: 'Commands', exact: true }).getByRole('option');
  await expect(search).toBeVisible();
  await search.fill('new work');
  await expect(page.getByRole('option', { name: /new work/i })).toBeVisible();
  await expect(page.getByRole('option', { name: /core settings/i })).toHaveCount(0);
  await search.fill('no such command xyz');
  await expect(page.getByRole('option')).toHaveCount(0);
  await expect(page.getByRole('status').last()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, isComposing: true, bubbles: true })));
  await expect(search).toHaveCount(0);
  await page.keyboard.press('Meta+k');
  await expect(search).toBeVisible();
  await page.keyboard.press('Escape');

  // A command selected for the previous URL must not survive browser navigation.
  await trigger.click();
  await search.fill('new work');
  await expect(page.getByRole('option', { name: /new work/i })).toBeVisible();
  await page.evaluate(() => { location.hash = '#/works?from=other'; });
  await expect(page).toHaveURL(/from=other/);
  await page.keyboard.press('Enter');
  await expect(page.locator('#create-name')).toHaveCount(0);
  assert.deepEqual([...writes], [], 'stale command must not issue a business write');
  if (await search.count()) await page.keyboard.press('Escape');

  // Slash input belongs to the Agent composer, not the global command menu.
  await page.locator('.work-name').filter({ hasText: 'Chat Work' }).click();
  const composer = page.locator('#composer');
  await expect(composer).toBeVisible();
  await composer.press('/');
  await expect(composer).toHaveValue('/');
  await expect(page.locator('[data-action="toggle-slash-mode"]')).toBeVisible();
  await expect(search).toHaveCount(0);

  // A shared read lock removes the busy command, and changing canvas still goes through the ordinary dirty-file guard.
  await page.keyboard.press('Control+k');
  await search.fill('Files');
  await page.getByRole('option', { name: 'Files', exact: true }).click();
  const file = page.locator('[data-action="open-file"][data-path="/note.txt"]');
  await expect(file).toBeVisible();
  delayDirectory = true;
  const readsBefore = fileReads.length;
  await page.locator('.files-toolbar [data-action="refresh-files"]').click();
  await expect.poll(() => fileReads.length).toBe(readsBefore + 1);
  await page.keyboard.press('Control+k');
  await search.fill('Refresh files');
  await expect(search).toBeFocused();
  await expect(paletteOptions).toHaveCount(0);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  assert.deepEqual(fileReads.slice(readsBefore), ['/_desktop/files/works/work-chat/files/']);
  delayDirectory = false;
  releaseDirectory?.();
  await file.click();
  const editor = page.locator('#file-editor');
  await editor.fill('unsaved note');
  await page.keyboard.press('Control+k');
  await search.fill('Services');
  await page.getByRole('option', { name: 'Services', exact: true }).click();
  const guard = page.getByRole('alertdialog', { name: 'Save your file changes?' });
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Keep editing' }).click();
  await expect(editor).toHaveValue('unsaved note');
  await page.keyboard.press('Control+k');
  await search.fill('Services');
  await page.getByRole('option', { name: 'Services', exact: true }).click();
  await guard.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(editor).toHaveCount(0);
  assert.deepEqual(fileWrites, []);
  await page.locator('#desktop-sidebar-slot a[href="#/works"]').click();
  await expect(page.locator('.works-page')).toBeVisible();

  await page.keyboard.press('Control+k');
  await search.fill('New Work');
  await page.keyboard.press('Enter');
  const create = page.getByRole('dialog', { name: 'New Work', exact: true });
  await expect(create).toBeVisible();
  assert.deepEqual(writes, [], 'opening a command that requires confirmation must not submit it');
  await create.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(create).toHaveCount(0);
  await trigger.tap();
  await search.fill('new work');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal')).toBeVisible();
  await expect(page.locator('#create-name')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await expect(page.locator('.works-page')).toBeVisible();
  await expect(page.locator('#desktop-sidebar')).not.toHaveAttribute('inert', '');
  await expect(trigger).toBeVisible();
  await trigger.tap();
  await expect(search).toBeVisible();
  await search.fill('new work');
  await page.getByRole('option', { name: /new work/i }).tap();
  await expect(page.locator('#create-name')).toBeVisible();
  await page.keyboard.press('Escape');

  // Sign-out completing under the open palette must invalidate its captured owner.
  // The modal intentionally prevents a pointer click on the background Account menu.
  await expect(page.locator('#create-name')).toHaveCount(0);
  const sidebar = page.locator('#desktop-sidebar');
  if (await sidebar.getAttribute('inert') !== null) await page.locator('#desktop-canvas [data-shell-toggle]').first().tap();
  await trigger.tap();
  await search.fill('new work');
  await expect(page.getByRole('option', { name: /new work/i })).toBeVisible();
  await page.evaluate(async () => {
    const { adapter } = await import('/desktop/browser/adapter.js' as string);
    await adapter.signOut();
  });
  await expect(page.locator('#auth-account')).toBeVisible();
  await expect(search).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('#create-name')).toHaveCount(0);
  assert.deepEqual(writes, ['POST logout'], 'old identity command must not write after sign-out');
});
