import { requiresNavigation } from './work-navigation.js';
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium, expect, type Page } from '@playwright/test';

// Run against the browser/public output adjacent to compiled dist/test, not embedded assets.
const server = createServer(async (request, response) => {
  const url = request.url ?? '/';
  const path = url.startsWith('/desktop/browser/')
    ? '../browser/' + url.slice('/desktop/browser/'.length)
    : '../public/' + (url.match(/^\/[\w-]+\.css$/) ? url.slice(1) : url.endsWith('/piwork-logo.svg') ? 'piwork-logo.svg' : url.endsWith('/piwork-favicon.png') ? 'piwork-favicon.png' : 'index.html');
  try {
    response.setHeader('Content-Type', path.endsWith('.js') ? 'application/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.svg') ? 'image/svg+xml' : path.endsWith('.png') ? 'image/png' : 'text/html');
    response.end(await readFile(new URL(path, import.meta.url)));
  } catch { response.writeHead(404).end(); }
});
let browser: Awaited<ReturnType<typeof chromium.launch>>;
let origin: string;
before(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined, ...(process.env.PIWORK_TEST_BROWSER_BIN ? {} : { channel: 'chromium' }) });
});
after(async () => {
  await browser?.close();
  if (server.listening) await new Promise<void>(resolve => server.close(() => resolve()));
});

type Record = { path: string; method: string; body: string; key: string };
async function fixture(t: { after: (fn: () => Promise<void>) => void }, options: { width?: number; height?: number; locale?: string; dark?: boolean } = {}) {
  const page = await browser.newPage({ viewport: { width: options.width ?? 1440, height: options.height ?? 900 }, locale: options.locale ?? 'en', colorScheme: options.dark ? 'dark' : 'light' });
  t.after(() => page.close());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const requests: Record[] = [];
  let stopped = false;
  let generation = 1;
  let signedIn = true;
  const session = () => ({ state: signedIn ? 'authenticated' : 'signed-out', generation, csrf: 'local-session-csrf', coreUrl: 'http://core.test', ...(signedIn ? { user: { account: 'owner', role: 'user' } } : {}) });
  let holdCapability: Promise<void> | undefined;
  let releaseCapability: (() => void) | undefined;
  let completedCapabilities = 0;
  let holdSkill: Promise<void> | undefined;
  let releaseSkill: (() => void) | undefined;
  let completedSkillReads = 0;
  let fallbackCapability = 0;
  const desired = { skills: ['saved'], packages: [], agentsMd: 'saved agents', modelRef: 'original', mcp: { servers: [] } };
  await page.route('**/_desktop/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/_desktop/api/', '');
    const method = route.request().method();
    requests.push({ path, method, body: route.request().postData() ?? '', key: route.request().headers()['idempotency-key'] ?? '' });
    if (path === 'works/work-1/configuration/editor' && method === 'PATCH') { await route.abort(); return; }
    let status = 200;
    let json: unknown;
    const work = { id: 'work-1', name: 'Recovery Work', observedState: stopped ? 'stopped' : 'ready', desiredState: stopped ? 'stopped' : 'running' };
    if (path === 'session') json = session();
    else if (path === 'logout') { signedIn = false; generation++; json = { view: session(), remoteRevocationConfirmed: true }; }
    else if (path === 'login') { signedIn = true; generation++; json = session(); }
    else if (path === 'preferences') json = { coreUrl: null };
    else if (path === 'status') json = { health: { available: true }, readiness: { available: true, value: { ready: true } } };
    else if (path === 'works') json = { works: [work, { id: 'work-2', name: 'Other Work', observedState: 'ready', desiredState: 'running' }] };
    else if (path === 'works/work-1') json = work;
    else if (path === 'works/work-2') json = { id: 'work-2', name: 'Other Work', observedState: 'ready', desiredState: 'running' };
    else if (path === 'skills') json = { skills: [{ name: 'saved' }] };
    else if (path === 'packages') json = { packages: [] };
    else if (path === 'known-operations') json = { operations: [] };
    else if (path === 'works/work-1/configuration/editor/read') {
      json = { desired, active: desired, pendingApply: false, skillFiles: [], files: [] };
      if (method === 'POST' && holdSkill) await holdSkill;
    }
    else if (path === 'works/work-1/configuration') json = { desired, active: desired, pendingApply: false, runtime: { state: 'ready' } };
    else if (path.endsWith('/services')) json = { services: [] };
    else if (path.endsWith('/packages')) json = { packages: [] };
    else if (path.endsWith('/models')) json = { models: [], defaultModel: { modelRef: null, label: 'Work model', provider: 'fixture', model: 'one' }, checkedAt: new Date().toISOString(), availability: 'available' };
    else if (path.endsWith('/sessions')) json = { sessions: [{ sessionId: 'session-1' }] };
    else if (path.endsWith('/history-capabilities')) {
      if (fallbackCapability) { status = fallbackCapability; json = { code: 'NOT_FOUND' }; }
      else if (stopped) { status = 503; json = { code: 'WORK_UNAVAILABLE', message: 'Work is not ready' }; }
      else json = { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 };
      if (holdCapability && stopped) await holdCapability;
    } else if (path.endsWith('/sessions/session-1/history')) json = { contractVersion: 1, session: { sessionId: 'session-1', workId: 'work-1' }, snapshotId: 'snapshot-1', segments: [], runs: [], hasMore: false };
    else if (path.endsWith('/sessions/session-1')) json = { session: { sessionId: 'session-1', workId: 'work-1', modelPreference: null, source: { kind: 'chat' } }, messages: [{ role: 'user', text: 'original prompt' }], runs: [] };
    else { status = 404; json = { code: 'NOT_FOUND' }; }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
    if (path === 'works/work-1/history-capabilities') completedCapabilities++;
    if (path === 'works/work-1/configuration/editor/read' && method === 'POST') completedSkillReads++;
  });
  await page.goto(origin + '/#/work/work-1');
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
  // Wait for the real selected-session read while ready, before simulating external stop.
  await expect.poll(() => requests.some(r => r.path.endsWith('/sessions/session-1/history'))).toBe(true);
  stopped = true;
  return {
    page, requests,
    hold: () => { holdCapability = new Promise<void>(resolve => { releaseCapability = resolve; }); },
    release: () => { releaseCapability?.(); holdCapability = undefined; },
    completed: () => completedCapabilities,
    holdSkill: () => { holdSkill = new Promise<void>(resolve => { releaseSkill = resolve; }); },
    releaseSkill: () => { releaseSkill?.(); holdSkill = undefined; },
    completedSkill: () => completedSkillReads,
    setStopped: (value: boolean) => { stopped = value; },
    setFallback: (value: number) => { fallbackCapability = value; },
  };
}
const action = (page: Page, name: string) => page.locator(`[data-action="${name}"]:visible`).first();
async function enterSettings(page: Page) {
  await action(page, 'work-menu').click();
  await page.getByRole('menu').locator('[data-action="settings"]').click();
}

for (const width of [1440, 360]) for (const locale of ['en', 'zh-CN']) for (const dark of [false, true]) {
  test(`active stopped capability alert ${width} ${locale} ${dark ? 'dark' : 'light'}`, requiresNavigation('Settings'), async t => {
    const { page, requests } = await fixture(t, { width, locale, dark });
    const before = requests.length;
    await enterSettings(page);
    const alert = page.locator('#modal.work-read-alert');
    await expect(alert).toBeVisible();
    if ((width === 1440 && locale === 'en' && !dark) || (width === 360 && locale === 'zh-CN' && dark)) {
      await mkdir('dist/work-read-regressions', { recursive: true });
      await page.screenshot({ path: `dist/work-read-regressions/alert-${width}-${locale}-${dark ? 'dark' : 'light'}.png` });
    }
    assert(requests.slice(before).some(r => r.method === 'GET' && r.path === 'works/work-1/history-capabilities'));
    await expect(page.locator('.work-read-feedback')).toHaveCount(0);
    await expect(page.getByText(/Could not read.*Request failed \(503\)/)).toHaveCount(0);
    await expect(alert.locator('.desktop-dialog-header')).toBeVisible();
    const close = alert.locator('.desktop-dialog-close');
    await expect(close).toBeVisible();
    await expect(close).toHaveAccessibleName(/\S/);
    const geometry = await alert.evaluate(el => {
      const header = el.querySelector('.desktop-dialog-header')!.getBoundingClientRect();
      const close = el.querySelector('.desktop-dialog-close')!.getBoundingClientRect();
      return { header: header.height, width: el.scrollWidth, client: el.clientWidth, closeWidth: close.width, closeHeight: close.height };
    });
    if (width === 1440) assert.equal(geometry.header, 44);
    if (width === 360) { assert(geometry.closeWidth >= 44 && geometry.closeHeight >= 44); assert(geometry.width <= geometry.client); }
    await expect(alert.locator('details')).toHaveCount(1);
    await expect(alert.locator('.desktop-dialog-footer button')).toBeVisible();
    const title = alert.locator('.desktop-dialog-title span').last();
    await title.evaluate(el => { el.textContent = 'A deliberately very long dialog title that must wrap without hiding the close button or the available action'; });
    const longGeometry = await alert.evaluate(el => {
      const close = el.querySelector('.desktop-dialog-close')!.getBoundingClientRect();
      const footer = el.querySelector('.desktop-dialog-footer button')!.getBoundingClientRect();
      return { overflow: el.scrollWidth > el.clientWidth, closeRight: close.right, footerRight: footer.right, viewport: window.innerWidth };
    });
    assert.equal(longGeometry.overflow, false);
    assert(longGeometry.closeRight <= longGeometry.viewport && longGeometry.footerRight <= longGeometry.viewport);
    const count = requests.length;
    await alert.locator('summary').click();
    await close.click();
    await expect(alert).toHaveCount(0);
    await expect(action(page, 'work-menu')).toBeFocused();
    await action(page, 'work-menu').click();
    await action(page, 'work-read-alert').click();
    await expect(alert).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(alert).toHaveCount(0);
    await expect(action(page, 'work-menu')).toBeFocused();
    assert.equal(requests.length, count, 'details, close and review must not request or start Work');
  });
}

test('short viewport keeps long content scrollable and close action reachable', requiresNavigation('Settings'), async t => {
  const { page } = await fixture(t, { width: 360, height: 320 });
  await enterSettings(page);
  const alert = page.locator('#modal.work-read-alert');
  await expect(alert).toBeVisible();
  await alert.locator('#work-read-alert-description').evaluate(el => { el.textContent = 'long-content '.repeat(200); });
  const body = alert.locator('.desktop-dialog-body');
  const dimensions = await body.evaluate(el => ({ scroll: el.scrollHeight, client: el.clientHeight }));
  assert(dimensions.scroll > dimensions.client);
  await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
  assert(await body.evaluate(el => el.scrollTop) > 0);
  const close = alert.locator('.desktop-dialog-footer button');
  await expect(close).toBeInViewport();
  await close.click();
  await expect(alert).toHaveCount(0);
});

test('one Settings attempt opens once across redraws and its late skill read preserves confirmed configuration', requiresNavigation('Settings'), async t => {
  const f = await fixture(t);
  f.holdSkill();
  t.after(async () => { f.releaseSkill(); });
  const capability = () => f.requests.filter(r => r.path === 'works/work-1/history-capabilities' && r.method === 'GET').length;
  const skillReads = () => f.requests.filter(r => r.path === 'works/work-1/configuration/editor/read' && r.method === 'POST').length;
  const started = capability(), completed = f.completed(), skillStarted = skillReads(), skillCompleted = f.completedSkill();
  await f.page.evaluate(() => {
    let previous = false;
    (window as any).__alertOpens = 0;
    new MutationObserver(() => {
      const current = !!document.querySelector('#modal.work-read-alert');
      if (current && !previous) (window as any).__alertOpens++;
      previous = current;
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
  await enterSettings(f.page);
  const alert = f.page.locator('#modal.work-read-alert');
  await expect(alert).toBeVisible();
  await expect.poll(() => skillReads()).toBe(skillStarted + 1);
  assert.equal(capability(), started + 1);
  assert.equal(f.completed(), completed + 1);
  assert.equal(f.completedSkill(), skillCompleted);
  await f.page.keyboard.press('Escape');
  await expect(alert).toHaveCount(0);
  // Real tab actions redraw the same Settings context, not a second route read.
  await f.page.locator('[data-tab="AGENTS.md"]').click();
  const editor = f.page.locator('#agents-editor');
  await expect(editor).toHaveValue('saved agents');
  await f.page.locator('[data-tab="Pi Packages"]').click();
  await f.page.locator('[data-tab="AGENTS.md"]').click();
  await expect(editor).toHaveValue('saved agents');
  f.releaseSkill();
  await expect.poll(() => f.completedSkill()).toBe(skillCompleted + 1);
  await expect(editor).toHaveValue('saved agents');
  await expect(alert).toHaveCount(0);
  await expect(f.page.locator('.work-read-feedback')).toHaveCount(0);
  await expect(f.page.locator('.notice-host')).not.toContainText('Work is not ready');
  await expect(f.page.locator('.settings-page .feedback').filter({ hasText: 'Work is not ready' })).toHaveCount(0);
  await expect(f.page.getByText(/Could not read.*Request failed \(503\)/)).toHaveCount(0);
  assert.equal(await f.page.evaluate(() => (window as any).__alertOpens), 1);
  assert.equal(capability(), started + 1);
  assert.equal(f.completed(), completed + 1);
  console.log('single attempt: capability started=1 completed=1; alert opens=1; tabs redrawn; pending skill POST completed=1 after close; confirmed AGENTS.md=saved agents');
});

test('an existing delete confirmation occupies the modal slot; delivered failure can be reviewed without a delayed popup', requiresNavigation('Settings'), async t => {
  const f = await fixture(t);
  f.hold();
  const before = f.requests.length, completed = f.completed();
  await enterSettings(f.page);
  await expect.poll(() => f.requests.slice(before).some(r => r.path.endsWith('/history-capabilities'))).toBe(true);
  await action(f.page, 'work-menu').click();
  await action(f.page, 'delete-work').click({ timeout: 3000 }).catch(error => { f.release(); throw error; });
  const modal = f.page.locator('#modal');
  await expect(modal).toBeVisible();
  await expect(modal).not.toHaveClass(/work-read-alert/);
  f.release();
  await expect.poll(() => f.completed()).toBeGreaterThan(completed);
  await expect(modal).toBeVisible();
  await expect(modal).not.toHaveClass(/work-read-alert/);
  await f.page.keyboard.press('Escape');
  await expect(f.page.locator('#modal.work-read-alert')).toHaveCount(0);
  await action(f.page, 'work-menu').click();
  await action(f.page, 'work-read-alert').click();
  await expect(f.page.locator('#modal.work-read-alert')).toBeVisible();
});

test('late response delivered after switching Work cannot show or leak review into the other Work', requiresNavigation('Settings'), async t => {
  const f = await fixture(t);
  f.hold();
  const before = f.requests.length, completed = f.completed();
  await enterSettings(f.page);
  await expect.poll(() => f.requests.slice(before).some(r => r.path.endsWith('/history-capabilities'))).toBe(true);
  await f.page.evaluate(() => { location.hash = '/work/work-2'; });
  await expect(f.page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
  f.release();
  await expect.poll(() => f.completed()).toBeGreaterThan(completed);
  await expect(f.page.locator('#modal.work-read-alert')).toHaveCount(0);
  await action(f.page, 'work-menu').click();
  await expect(action(f.page, 'work-read-alert')).toHaveCount(0);
});

test('bare hash navigation is background and does not open alert', async t => {
  const f = await fixture(t);
  const { page, requests } = f;
  f.hold();
  const before = requests.length, completed = f.completed();
  await page.evaluate(() => { location.hash = '/work/work-1/settings'; });
  await expect.poll(() => requests.slice(before).some(r => r.path === 'works/work-1/history-capabilities')).toBe(true);
  f.release();
  await expect.poll(() => f.completed()).toBeGreaterThan(completed);
  await expect(page.locator('#modal.work-read-alert')).toHaveCount(0);
});

test('a later matching successful capability read clears review, but background failure does not reopen it', requiresNavigation('Settings'), async t => {
  const f = await fixture(t);
  await enterSettings(f.page);
  await expect(f.page.locator('#modal.work-read-alert')).toBeVisible();
  await f.page.keyboard.press('Escape');
  const completed = f.completed();
  await f.page.evaluate(() => { location.hash = '/work/work-1'; });
  await expect.poll(() => f.completed()).toBeGreaterThan(completed);
  await expect(f.page.locator('#modal.work-read-alert')).toHaveCount(0);
  await action(f.page, 'work-menu').click();
  await expect(action(f.page, 'work-read-alert')).toBeVisible();
  await action(f.page, 'work-menu').click();
  f.setStopped(false);
  const success = f.completed();
  await enterSettings(f.page);
  await expect.poll(() => f.completed()).toBeGreaterThan(success);
  await action(f.page, 'work-menu').click();
  await expect(action(f.page, 'work-read-alert')).toHaveCount(0);
});

for (const status of [404, 501]) test(`capability ${status} fallback does not confirm recovery`, requiresNavigation('Settings'), async t => {
  const f = await fixture(t);
  await enterSettings(f.page);
  await expect(f.page.locator('#modal.work-read-alert')).toBeVisible();
  await f.page.keyboard.press('Escape');
  f.setFallback(status);
  const completed = f.completed();
  await f.page.evaluate(() => { location.hash = '/work/work-1'; });
  await expect.poll(() => f.completed()).toBeGreaterThan(completed);
  await expect(f.page.locator('#modal.work-read-alert')).toHaveCount(0);
  await action(f.page, 'work-menu').click();
  await expect(action(f.page, 'work-read-alert')).toBeVisible();
});

test('review preserves configuration draft and unknown save protection without requests', requiresNavigation('Settings'), async t => {
  const f = await fixture(t);
  await enterSettings(f.page);
  await expect(f.page.locator('#modal.work-read-alert')).toBeVisible();
  await f.page.keyboard.press('Escape');
  await f.page.locator('[data-tab="AGENTS.md"]').click();
  const editor = f.page.locator('#agents-editor');
  await expect(editor).toHaveValue('saved agents');
  await editor.fill('unsaved synthetic draft');
  await action(f.page, 'save-config').click();
  await expect.poll(() => f.requests.filter(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH').length).toBe(1);
  await expect(action(f.page, 'save-config')).toBeDisabled();
  await expect(action(f.page, 'refresh-config')).toHaveAccessibleName('Check saved contents');
  await expect(action(f.page, 'discard-config')).toBeDisabled();
  const count = f.requests.length;
  const writes = f.requests.filter(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH');
  assert(writes[0]);
  await action(f.page, 'work-menu').click();
  await action(f.page, 'work-read-alert').click();
  await expect(f.page.locator('#modal.work-read-alert')).toBeVisible();
  await f.page.keyboard.press('Escape');
  await expect(action(f.page, 'work-menu')).toBeFocused();
  await expect(editor).toHaveValue('unsaved synthetic draft');
  await expect(action(f.page, 'save-config')).toBeDisabled();
  await expect(action(f.page, 'refresh-config')).toHaveAccessibleName('Check saved contents');
  await expect(action(f.page, 'discard-config')).toBeDisabled();
  assert.equal(f.requests.length, count);
  console.log(`draft review: requests=0 PATCH=${writes.length} header-key=${JSON.stringify(writes[0].key)} body=${writes[0].body}`);
});

test('identity switch through sign out and sign in rejects delivered old capability failure', requiresNavigation('Settings', 'Works'), async t => {
  const f = await fixture(t);
  f.hold();
  const completed = f.completed(), before = f.requests.length;
  await enterSettings(f.page);
  await expect.poll(() => f.requests.slice(before).some(r => r.path.endsWith('/history-capabilities'))).toBe(true);
  await f.page.locator('#desktop-sidebar-slot a[href="#/works"]').click();
  await action(f.page, 'account').click({ timeout: 4000 });
  await action(f.page, 'sign-out').click({ timeout: 4000 });
  await expect(f.page.locator('#auth-account')).toBeVisible();
  f.setStopped(false);
  await f.page.locator('#auth-account').fill('owner');
  await f.page.locator('#auth-password').fill('synthetic-password');
  await action(f.page, 'sign-in').click();
  await expect.poll(() => f.requests.filter(r => r.path === 'login').length).toBe(1);
  await f.page.evaluate(() => { location.hash = '/work/work-1'; });
  await expect(f.page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
  const beforeRelease = f.completed();
  assert(beforeRelease >= completed);
  f.release();
  await expect.poll(() => f.completed()).toBeGreaterThan(beforeRelease);
  await expect(f.page.locator('#modal.work-read-alert')).toHaveCount(0);
  await expect(f.page.getByText('Work is not ready')).toHaveCount(0);
  await action(f.page, 'work-menu').click();
  await expect(action(f.page, 'work-read-alert')).toHaveCount(0);
  assert.equal(f.requests.filter(r => r.path === 'logout').length, 1);
  console.log('identity: logout=1 login=1 old capability delivered; no alert, message, or review');
});

test('late active response after leaving its trigger view does not open or steal focus', requiresNavigation('Settings'), async t => {
  const f = await fixture(t);
  f.hold();
  const before = f.requests.length, completed = f.completed();
  await enterSettings(f.page);
  await expect.poll(() => f.requests.slice(before).some(r => r.path.endsWith('/history-capabilities'))).toBe(true);
  await f.page.evaluate(() => { location.hash = '/'; });
  await expect.poll(() => new URL(f.page.url()).hash).toBe('#/');
  f.release();
  await expect.poll(() => f.completed()).toBeGreaterThan(completed);
  await expect(f.page.locator('#modal.work-read-alert')).toHaveCount(0);
});
