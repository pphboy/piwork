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
      : path.endsWith('/chat-image-capabilities') ? { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] }
      : path.endsWith('/agent-requests') ? { items: [{ requestId: 'notebook-report', goal: 'Summarize Notes', state: 'completed', source: { kind: 'service', serviceName: 'Notes' }, updatedAt: '2026-12-09T07:19:11Z' }], nextCursor: null }
      : path.endsWith('/agent-requests/notebook-report') ? { request: { requestId: 'notebook-report', goal: 'Summarize Notes', state: 'completed', source: { kind: 'service', serviceName: 'Notes' }, updatedAt: '2026-12-09T07:19:11Z', runIds: [], disposition: 'live', result: 'Report delivered' }, evidence: { items: [] } }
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

test('Agent requests replace the Chat rail, yield to a Work menu, and return to the same Service and focus layout', async t => {
  const { page, requests } = await fixture(t);
  await page.locator('.work-row .work-name').filter({ hasText: 'Notebook' }).click();
  const agentMenu = page.locator('#workspace-chat [data-action="agent-menu"]');
  const rail = page.locator('#workspace-chat #request-inspector');
  const composer = page.locator('#composer');
  const frame = page.locator('iframe[data-service-key]');
  await expect(frame.contentFrame().getByRole('heading', { name: 'Local Notes fixture' })).toBeVisible();
  await frame.evaluate(el => {
    const f = el as HTMLIFrameElement;
    (window as any).__requestFrame = { f, doc: f.contentDocument, loads: 0 };
    f.addEventListener('load', () => (window as any).__requestFrame.loads++);
  });
  const before = await frame.boundingBox();
  const draftKey = await composer.getAttribute('data-draft-key');
  await composer.fill('unsent report');
  await page.locator('#chat-image-input').setInputFiles({
    name: 'draft.png', mimeType: 'image/png', buffer: await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url)),
  });
  const imageDraft = page.locator('.chat-image-draft');
  await expect(imageDraft).toContainText('draft.png');
  await composer.evaluate((el: HTMLTextAreaElement) => { el.focus(); el.setSelectionRange(2, 7); });
  const open = async () => {
    await agentMenu.click();
    await page.getByRole('menuitem', { name: 'Agent requests' }).click();
    await expect(rail).toBeVisible();
    await expect(composer).toBeHidden();
    await expect(page.locator('dialog:modal')).toHaveCount(0);
  };
  await open();
  assert.deepEqual(await frame.boundingBox(), before);
  const detail = rail.locator('[data-action="pi-request-detail"]');
  await detail.click();
  await expect(rail.locator('.request-result')).toContainText('Report delivered');
  const workMenu = page.locator('[data-work-command="header"] [data-action="work-menu"]');
  await workMenu.click();
  await expect(page.locator('[role=menu] [data-action="work-info"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(workMenu).toBeFocused();
  await expect(rail.locator('.request-result')).toBeVisible();
  await workMenu.click();
  await page.locator('[role=menu] [data-action="stop-work"]').click();
  const confirmation = page.getByRole('dialog').filter({ has: page.locator('[data-action="confirm-stop"]') });
  await expect(confirmation).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(confirmation).toHaveCount(0);
  await expect(rail.locator('.request-result')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(detail).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(agentMenu).toBeFocused();
  await expect(composer).toHaveValue('unsent report');
  await expect(imageDraft).toContainText('draft.png');
  await expect(composer).toHaveAttribute('data-draft-key', draftKey!);
  assert.deepEqual(await composer.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]), [2, 7]);

  await page.locator('[data-action="service-focus"]').click();
  await page.locator('[data-action="focus-chat"]').click();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  await open();
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  await expect(agentMenu).toBeFocused();
  await page.locator('#workspace-chat [data-action="restore-layout"]').click();
  await page.locator('[data-action="exit-service-focus"]').click();
  await expect(composer).toHaveValue('unsent report');
  assert.deepEqual(await frame.evaluate(el => {
    const x = (window as any).__requestFrame;
    return [el === x.f, (el as HTMLIFrameElement).contentDocument === x.doc, x.loads];
  }), [true, true, 0]);
  assert.ok(!requests.some(path => path.endsWith('/cancel') || path.endsWith('/retry')));
});

test('shared sidebar swaps the Work logo without reloading its Service', async t => {
  const { page, requests } = await fixture(t);
  await page.locator('.work-row .work-name').filter({ hasText: 'Notebook' }).click();
  const frame = page.locator('iframe[data-service-key]');
  await expect(frame.contentFrame().getByRole('heading', { name: 'Local Notes fixture' })).toBeVisible();
  const documentRequests: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'document') documentRequests.push(request.url());
  });
  const original = await frame.evaluateHandle(el => ({ frame: el, document: (el as HTMLIFrameElement).contentDocument }));
  const entryRequests = () => requests.filter(path => path === 'service-entries' || path.startsWith('service-entries/'));
  const initialEntries = entryRequests();
  assert.ok(initialEntries.includes('service-entries'));
  const initialURL = page.url();
  const sidebar = page.locator('#desktop-sidebar');
  const head = sidebar.locator('.desktop-sidebar-head');
  const brand = head.locator('.desktop-sidebar-brand');
  const logo = page.locator('.work-header .work-brand-logo');
  const logos = page.locator('img[src="/desktop/piwork-logo.svg"]:visible');
  const collapse = head.locator('[data-shell-toggle]');
  const expand = page.locator('#desktop-canvas [data-shell-toggle]');
  const commands = head.locator('[data-global-commands]');
  const account = head.getByRole('button', { name: 'owner account menu' });
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 844 });
    if (width === 360) {
      await expect(sidebar).toHaveAttribute('inert', '');
      await expect(logo).toBeVisible();
      await expand.click();
      await expect(collapse).toBeFocused();
    }
    await expect(logo).toBeHidden();
    await expect(brand).toBeVisible();
    await expect(logos).toHaveCount(1);
    const boxes = await Promise.all([head, brand, account, commands, collapse].map(control => control.boundingBox()));
    const [bar, ...controls] = boxes;
    assert(bar);
    let right = bar.x;
    for (const rect of controls) {
      assert(rect);
      assert.ok(rect.x >= right && rect.x + rect.width <= bar.x + bar.width
        && rect.y >= bar.y && rect.y + rect.height <= bar.y + bar.height, JSON.stringify(boxes));
      right = rect.x + rect.width;
    }
    await account.click();
    await expect(account).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(account).toHaveAttribute('aria-expanded', 'false');
    await commands.click();
    await expect(page.getByRole('combobox', { name: 'Search commands', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(commands).toBeFocused();
    if (width === 360) {
      await page.keyboard.press('Shift+Tab');
      await expect(account).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(brand).toBeFocused();
      await page.keyboard.press('Escape');
    } else await collapse.click();
    await expect(expand).toBeFocused();
    await expect(sidebar).toHaveAttribute('inert', '');
    await expect(brand).toBeHidden();
    await expect(logo).toBeVisible();
    await expect(logos).toHaveCount(1);
    await expect(page).toHaveURL(initialURL);
    assert.equal(await frame.evaluate((el, saved) => el === saved.frame
      && (el as HTMLIFrameElement).contentDocument === saved.document, original), true);
    assert.deepEqual(entryRequests(), initialEntries);
    assert.deepEqual(documentRequests, []);
    const box = await logo.boundingBox();
    assert.deepEqual({ width: box?.width, height: box?.height }, { width: 28, height: 28 }, `Work title logo at ${width}px`);
  }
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
  const agentMenu = page.locator('#workspace-chat [data-action="agent-menu"]');
  const rail = page.locator('#workspace-chat #request-inspector');
  await agentMenu.click();
  await page.getByRole('menuitem', { name: 'Agent requests' }).click();
  await expect(rail).toBeVisible();
  await expect(editor).toBeHidden();
  const [bounds, bar] = await Promise.all([rail.boundingBox(), page.locator('.work-header').boundingBox()]);
  assert.ok(bounds && bar && bounds.y >= bar.y + bar.height - 1);
  await page.keyboard.press('Escape');
  await expect(agentMenu).toBeFocused();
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
