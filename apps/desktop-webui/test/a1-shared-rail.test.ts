import { requiresNavigation } from './work-navigation.js';
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, expect, type Route } from '@playwright/test';

let browser: Awaited<ReturnType<typeof chromium.launch>>;
let base = '';
const server = createServer(async (request, response) => {
  const url = request.url || '/';
  if (url === '/fixture-notes') {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><title>Notes</title><h1>Local Notes fixture</h1>');
    return;
  }
  const relative = url.startsWith('/desktop/browser/') ? '../browser/' + url.slice('/desktop/browser/'.length)
    : '../public/' + (url.endsWith('.css') ? url.slice(1)
      : url === '/piwork-logo.svg' || url === '/desktop/piwork-logo.svg' ? 'piwork-logo.svg'
      : url === '/desktop/piwork-favicon.png' ? 'piwork-favicon.png' : 'index.html');
  try {
    response.setHeader('Content-Type', relative.endsWith('.js') ? 'application/javascript' : relative.endsWith('.css') ? 'text/css' : relative.endsWith('.svg') ? 'image/svg+xml' : relative.endsWith('.png') ? 'image/png' : 'text/html');
    response.end(await readFile(new URL(relative, import.meta.url)));
  } catch { response.writeHead(404); response.end(); }
});
before(async () => {
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const address = server.address(); assert(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN ? { headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { headless: true, channel: 'chromium' });
});
after(async () => { await browser.close(); await new Promise<void>(done => server.close(() => done())); });

const works = [
  { id: 'work-ready-123456789', name: 'Notebook', observedState: 'ready', desiredState: 'running' },
  { id: 'work-stopped-987654321', name: 'Archive', observedState: 'stopped', desiredState: 'stopped' },
];
async function fixture(t: { after: (fn: () => Promise<void>) => void }, width = 1440) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  t.after(() => page.close());
  const requests: string[] = [];
  let account = 'owner', signedIn = true, generation = 1;
  let online = true, denied = false;
  await page.route('**/_desktop/files/**', async (route: Route) => {
    const body = route.request().method() === 'PROPFIND' ? `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-ready-123456789/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>8</d:getcontentlength><d:getlastmodified>Wed, 09 Dec 2026 07:19:11 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>` : 'original';
    await route.fulfill({ status: route.request().method() === 'PROPFIND' ? 207 : 200, body });
  });
  await page.route('**/_desktop/api/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.slice('/_desktop/api/'.length);
    requests.push(path);
    if (path === 'works/work-ready-123456789/services' && denied) return route.fulfill({ status: 403, json: { code: 'FORBIDDEN' } });
    if (path === 'logout') { signedIn = false; generation++; }
    if (path === 'login') { signedIn = true; generation++; account = JSON.parse(route.request().postData() || '{}').account; }
    const session = { state: signedIn ? 'authenticated' : 'signed-out', generation, csrf: 'fixture', coreUrl: 'http://127.0.0.1:17871', ...(signedIn ? { user: { id: account, account, role: 'user' } } : {}) };
    const payload = path === 'logout' ? { view: session, remoteRevocationConfirmed: true } : path === 'session' || path === 'login' ? session : path === 'preferences' ? { coreUrl: null }
      : path === 'status' ? { health: { available: online }, readiness: { available: online, value: { state: online ? 'READY' : 'RUNTIME_UNAVAILABLE', ready: online } }, service: { available: online }, files: { available: online }, checkedAt: '2026-12-09T07:19:11.000Z' }
      : path === 'works' ? { works } : path === 'works/work-ready-123456789' ? works[0]!
      : path === 'works/work-ready-123456789/services' ? { services: [{ serviceId: 'notes', name: 'Notes', enabled: true, observedState: 'ready', access: { ports: [{ port: 3000, url: 'http://notes.test' }] } }] }
      : path === 'service-entries' ? { entryId: 'notes-entry', workId: works[0]!.id, serviceId: 'notes', port: 3000, origin: base, basePath: '/fixture-notes', entryUrl: base + '/fixture-notes', embed: 'allowed' }
      : path.startsWith('service-entries/') ? { embed: 'allowed' }
      : path.endsWith('/services') ? { services: [] } : path === 'skills' ? { skills: [] }
      : path === 'packages' ? { packages: [] } : path === 'known-operations' ? { operations: [] } : {};
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  await page.goto(base + '/#/works');
  await expect(page.locator('.works-page')).toBeVisible();
  return { page, requests, setOnline(value: boolean) { online = value; }, denyServices() { denied = true; } };
}

test('information rail copies the scoped Work and Escape returns to its launcher', async t => {
  const { page } = await fixture(t);
  const row = page.locator('.work-row').filter({ hasText: 'Notebook' });
  await row.locator('[data-action="work-menu"]').click();
  await page.locator('[role=menu] [data-action="work-info"]').click();
  const rail = page.locator('.work-inspector');
  await expect(rail).toBeVisible();
  await expect(rail.locator('.work-info-name')).toHaveText('Notebook');
  await rail.locator('[data-copy="work-ready-123456789"]').click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'work-ready-123456789');
  await page.keyboard.press('Escape');
  await expect(rail).toHaveCount(0);
  await expect(row.locator('[data-action="work-menu"]')).toBeFocused();
  assert.equal(await page.locator('#modal.work-info-popover').count(), 0);
});

test('Work inspector preserves composer and mounted iframe', async t => {
  const { page } = await fixture(t);
  await page.locator('.work-row').filter({ hasText: 'Notebook' }).locator('.work-name').click();
  await expect(page.locator('#workspace-chat')).toBeVisible();
  const composer = page.locator('#composer');
  await expect(composer).toBeVisible();
  await composer.fill('draft example');
  await composer.evaluate((el: HTMLTextAreaElement) => { el.focus(); el.setSelectionRange(5, 5); el.dispatchEvent(new Event('select', { bubbles: true })); });
  const frame = page.locator('iframe[data-service-key]');
  await expect(frame).toHaveCount(1);
  await frame.evaluate(el => { const f = el as HTMLIFrameElement; (window as any).__railFrame = { f, parents: Array.from((function* () { for (let p = f.parentElement; p; p = p.parentElement) yield p; })()), win: f.contentWindow, doc: f.contentDocument, loads: 0 }; f.addEventListener('load', () => (window as any).__railFrame.loads++); });
  const splitter = page.locator('#workspace-splitter');
  await splitter.focus();
  await page.keyboard.press('ArrowLeft');
  const before = await frame.boundingBox();
  assert(before && before.width > 0);
  await page.locator('[data-work-command="header"] [data-action="work-menu"]').click();
  await page.locator('[role=menu] [data-action="work-info"]').click();
  await expect(composer).toBeHidden();
  assert.deepEqual(await frame.boundingBox(), before, 'information uses the same column, not a second rail');
  await page.locator('.work-inspector [data-copy="work-ready-123456789"]').click();
  await page.keyboard.press('Escape');
  await expect(composer).toBeFocused();
  assert.equal(await composer.evaluate((el: HTMLTextAreaElement) => el.selectionStart), 5);
  await page.keyboard.press('Control+V');
  await expect(composer).toHaveValue('draftwork-ready-123456789 example');
  assert.deepEqual(await frame.evaluate(el => { const x = (window as any).__railFrame; const f = el as HTMLIFrameElement; return [f === x.f, x.parents.every((p: Element, i: number) => { let node: Element | null = f; for (let j = 0; j <= i; j++) node = node?.parentElement || null; return node === p; }), f.contentWindow === x.win, f.contentDocument === x.doc, x.loads]; }), [true,true,true,true,0]);
});

test('Core outage makes the mounted canvas inert without remounting it; a later denial removes its document', async t => {
  const { page, setOnline, denyServices } = await fixture(t);
  await page.locator('.work-row .work-name').filter({ hasText: 'Notebook' }).click();
  const frame = page.locator('iframe[data-service-key]'), composer = page.locator('#composer');
  await expect(frame.contentFrame().getByRole('heading', { name: 'Local Notes fixture' })).toBeVisible();
  await composer.fill('draft kept after connection loss');
  const snapshot = await frame.evaluateHandle(el => {
    const f = el as HTMLIFrameElement;
    return { f, doc: f.contentDocument, canvas: f.closest('#desktop-canvas'), shell: f.closest('#desktop-shell') };
  });
  const sameDocument = () => frame.evaluate((el, previous) => {
    const now = el as HTMLIFrameElement;
    return now === previous.f && now.contentDocument === previous.doc && now.closest('#desktop-canvas') === previous.canvas && now.closest('#desktop-shell') === previous.shell;
  }, snapshot);
  setOnline(false);
  // Request the same read as the connection dialog without leaving the Work.
  await page.evaluate("import('/desktop/browser/adapter.js').then(({ adapter }) => adapter.checkConnection())");
  const banner = page.locator('#core-recovery-banner');
  await expect(banner).toBeVisible();
  await expect(page.locator('#desktop-shell')).toHaveAttribute('inert', '');
  assert.equal(await sameDocument(), true);
  await expect(composer).toHaveValue('draft kept after connection loss');
  await page.keyboard.press('Escape');
  setOnline(true);
  denyServices();
  await banner.locator('[data-action=check-connection]').click();
  await expect(banner).toHaveCount(0);
  await expect(frame).toHaveCount(0);
  assert.equal(await snapshot.evaluate(previous => previous.f.isConnected), false);
  await expect(composer).toHaveValue('draft kept after connection loss');
});

test('Files shares the Chat controls and retains its editor through rail changes', requiresNavigation('Files'), async t => {
  const { page } = await fixture(t);
  await page.locator('.work-row').filter({ hasText: 'Notebook' }).locator('.work-name').click();
  await page.locator('#desktop-sidebar [data-action="tab-Files"]').click();
  await page.locator('[data-action="open-file"]').first().click();
  const editor = page.locator('#file-editor');
  await expect(editor).toBeVisible();
  await editor.fill('draft file');
  await editor.evaluate(el => { (window as any).__fileEditor = el; });
  await page.locator('#workspace-splitter').focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await editor.evaluate(el => el === (window as any).__fileEditor), true);
  await page.locator('[data-action="toggle-workspace-chat"]').click();
  await expect(page.locator('#workspace-chat')).toBeHidden();
  await page.locator('[data-action="toggle-workspace-chat"]').click();
  await expect(editor).toHaveValue('draft file');
  await expect(page.locator('.floating-agent')).toHaveCount(0);
});

test('narrow Files Chat Escape restores its control and preserves the draft', requiresNavigation('Files'), async t => {
  const { page } = await fixture(t, 390);
  await page.locator('.work-row').filter({ hasText: 'Notebook' }).locator('.work-name').click();
  await page.locator('#desktop-canvas [data-shell-toggle]').click();
  await page.locator('#desktop-sidebar [data-action="tab-Files"]').click();
  if (await page.locator('#desktop-sidebar [data-shell-toggle]').isVisible()) {
    await page.locator('#desktop-sidebar [data-shell-toggle]').click();
  }
  await page.locator('[data-action="open-file"]').first().click();
  const editor = page.locator('#file-editor');
  await editor.fill('narrow draft');
  const toggle = page.locator('[data-action="toggle-workspace-chat"]');
  await toggle.click();
  await expect(page.locator('#workspace-chat')).toBeVisible();
  await page.locator('#composer').focus();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(editor).toBeVisible();
  await expect(editor).toHaveValue('narrow draft');
});

test('narrow information rail can be closed without navigating away', async t => {
  const { page } = await fixture(t, 390);
  await page.locator('.work-row').filter({ hasText: 'Notebook' }).locator('[data-action="work-menu"]').click();
  await page.locator('[role=menu] [data-action="work-info"]').click();
  await expect(page.locator('.work-inspector')).toBeVisible();
  await page.locator('[data-action="close-work-inspector"]').click();
  await expect(page.locator('.works-page')).toBeVisible();
});
