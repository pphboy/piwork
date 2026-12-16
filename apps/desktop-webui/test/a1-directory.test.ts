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
  if (url === '/fixture-notes') { response.setHeader('Content-Type', 'text/html'); response.end('<!doctype html><title>Notes fixture</title><p>Notes application</p>'); return; }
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
async function fixture(t: { after: (fn: () => Promise<void>) => void }, width = 1440, twoReady = false) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  t.after(() => page.close());
  const requests: string[] = [];
  let account = 'owner', signedIn = true, generation = 1;
  let directoryOmitted = false, directoryFails = false, coreUrl = 'http://127.0.0.1:17871';
  let workStatus: number | 'deleted' = 200;
  let directoryGate: Promise<void> | undefined, releaseDirectory: (() => void) | undefined, directoryEntered: (() => void) | undefined;
  const directoryWorks = twoReady ? [...works, { id: 'work-second-123456789', name: 'Journal', observedState: 'ready', desiredState: 'running' }] : works;
  await page.route('**/_desktop/api/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.slice('/_desktop/api/'.length);
    requests.push(path);
    if (path === 'works' && directoryGate) {
      directoryEntered?.();
      await directoryGate;
    }
    if (path === 'works' && directoryFails) return route.fulfill({ status: 503, json: { code: 'RUNTIME_UNAVAILABLE', message: 'Fixture directory unavailable' } });
    if (path === 'works/work-ready-123456789') {
      if (workStatus === 'deleted') return route.fulfill({ json: { ...works[0], observedState: 'deleted', desiredState: 'deleted' } });
      if (workStatus !== 200) return route.fulfill({ status: workStatus, json: { code: workStatus === 403 ? 'FORBIDDEN' : 'WORK_NOT_FOUND', message: 'Fixture work unavailable' } });
    }
    if (path === 'logout') { signedIn = false; generation++; }
    if (path === 'login') { signedIn = true; generation++; account = JSON.parse(route.request().postData() || '{}').account; }
    const session = { state: signedIn ? 'authenticated' : 'signed-out', generation, csrf: 'fixture', coreUrl, ...(signedIn ? { user: { id: account, account, role: 'user' } } : {}) };
    const payload = path === 'logout' ? { view: session, remoteRevocationConfirmed: true } : path === 'session' || path === 'login' ? session : path === 'preferences' ? { coreUrl: null }
      : path === 'status' ? { health: { available: true }, readiness: { available: true, value: { state: 'READY', ready: true } }, service: { available: true }, files: { available: true }, checkedAt: '2026-12-09T07:19:11.000Z' }
      : path === 'works' ? { works: directoryOmitted ? directoryWorks.slice(1) : directoryWorks } : path === 'works/work-ready-123456789' ? works[0]
      : path === 'works/work-second-123456789' ? directoryWorks.find(work => work.id === 'work-second-123456789') : path === 'works/work-second-123456789/services' ? { services: [{ serviceId: 'notes', name: 'Notes', enabled: true, observedState: 'ready', access: { ports: [{ port: 3000, url: 'http://notes.test' }] } }] }
      : path === 'works/work-ready-123456789/services' ? { services: [{ serviceId: 'notes', name: 'Notes', enabled: true, observedState: 'ready', access: { ports: [{ port: 3000, url: 'http://notes.test' }] } }] }
      : path === 'service-entries' ? { entryId: 'notes-entry', workId: JSON.parse(route.request().postData() || '{}').workId || 'work-ready-123456789', serviceId: 'notes', port: 3000, origin: base, entryUrl: base + '/fixture-notes', embed: 'allowed' }
      : path.startsWith('service-entries/') ? { embed: 'allowed' }
      : path.endsWith('/services') ? { services: [] } : path === 'skills' ? { skills: [] }
      : path === 'packages' ? { packages: [] } : path === 'known-operations' ? { operations: [] } : {};
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  await page.goto(base + '/#/works');
  await expect(page.locator('.works-page')).toBeVisible();
  return {
    page, requests,
    directory({ omit, fail }: { omit: boolean; fail: boolean }) {
      directoryOmitted = omit;
      directoryFails = fail;
    },
    identity(nextAccount: string, nextCore: string) {
      account = nextAccount;
      coreUrl = nextCore;
      generation++;
    },
    workAccess(status: number | 'deleted') { workStatus = status; },
    holdDirectory() {
      directoryGate = new Promise<void>(resolve => { releaseDirectory = resolve; });
      return new Promise<void>(resolve => { directoryEntered = resolve; });
    },
    releaseDirectory() {
      releaseDirectory?.();
      directoryGate = undefined;
      directoryEntered = undefined;
    },
  };
}

test('A1 directory searches full identifiers, copies without navigating, and filters observed states', async t => {
  const { page } = await fixture(t);
  const rows = page.locator('.work-row');
  await expect(rows).toHaveCount(2);
  await expect(page.locator('.works-page > .works-toolbar')).toHaveCount(1);
  await expect(page.locator('[data-layout="list"], [data-layout="grid"]')).toHaveCount(0);
  const height = (await rows.first().boundingBox())?.height ?? 0;
  assert.ok(height >= 40 && height <= 50, `compact row height ${height}`);
  await page.locator('#search').fill('notebook');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('.work-name')).toContainText('Notebook');
  await page.locator('#search').fill('work-stopped-987654321');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('.work-row-id')).toContainText('work-stopped-987654321');
  await rows.first().locator('[data-copy="work-stopped-987654321"]').click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'work-stopped-987654321');
  assert.ok(!new URL(page.url()).hash.includes('/work/'), 'copy does not navigate');
  await page.locator('#search').fill('');
  const filters = page.locator('.works-filters .works-filter');
  assert.ok(await filters.count() >= 3, 'status filters are in the shared sidebar');
  const stopped = filters.filter({ hasText: /stopped/i });
  await stopped.click();
  await expect(stopped).toHaveAttribute('aria-pressed', 'true');
  const directoryURL = page.url();
  const brand = page.locator('.desktop-sidebar-head').getByRole('link', { name: 'Piwork — Back to Works', exact: true });
  await brand.getByText('Piwork', { exact: true }).click();
  await expect(page).toHaveURL(directoryURL);
  await expect(stopped).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('.work-name')).toContainText('Archive');
  await expect(rows.first().locator('.work-status')).toContainText(/stopped/i);
  await rows.first().locator('[data-action="work-menu"]').click();
  await expect(page.locator('[role="menu"][data-menu-scope="work-row"][data-menu-work="work-stopped-987654321"]')).toBeVisible();
  assert.ok(!new URL(page.url()).hash.includes('/work/'), 'menu does not navigate');
});

test('a narrow sidebar filter updates the canvas as it closes', async t => {
  const { page } = await fixture(t);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.desktop-shell-open [data-shell-toggle]').click();
  await page.locator('.works-filter').filter({ hasText: /stopped/i }).click();
  await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
  await expect(page.locator('.work-row')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Archive', exact: true })).toBeVisible();
});

test('recent entries reflect real visits, do not prefetch unvisited services, and are isolated by identity', requiresNavigation('Works'), async t => {
  const { page, requests } = await fixture(t);
  await expect(page.locator('.works-recent-item')).toHaveCount(0);
  assert.equal(requests.filter(path => /works\/[^/]+\/services/.test(path)).length, 0);
  await page.locator('.work-row').filter({ hasText: 'Notebook' }).locator('.work-name').click();
  await expect.poll(() => new URL(page.url()).hash).toContain('/work/work-ready-123456789');
  await expect(page.locator('iframe')).toBeVisible();
  await expect(page.frameLocator('iframe').getByText('Notes application')).toBeVisible();
  assert.ok(requests.includes('service-entries'));
  const backToWorks = page.locator('#desktop-sidebar-slot a[href="#/works"]:visible, .work-header [data-action=back-works]:visible');
  await backToWorks.click();
  const recent = page.locator('.works-recent > .works-recent-items > a.works-recent-item');
  await expect(recent).toHaveCount(1);
  assert.equal(requests.filter(path => path.includes('work-stopped-987654321/services')).length, 0);
  await recent.first().click();
  await expect.poll(() => new URL(page.url()).hash).toContain('/work/work-ready-123456789');
  await expect(page.locator('iframe')).toBeVisible();
  await backToWorks.click();
  await page.locator('[data-action="account"]').click();
  await page.locator('[data-action="sign-out"]').click();
  await page.locator('#auth-account').fill('other-owner');
  await page.locator('#auth-password').fill('synthetic-password');
  await page.locator('[data-action="sign-in"]').click();
  await expect(page.locator('.works-page')).toBeVisible();
  await expect(recent).toHaveCount(0);
});

test('only a successful directory refresh can prune a missing recent entry', requiresNavigation('Works'), async t => {
  const { page, directory } = await fixture(t);
  const note = page.locator('.work-row .work-name').filter({ hasText: 'Notebook' });
  const recent = page.locator('.works-recent-item');
  await note.click();
  await expect(page.frameLocator('iframe').getByText('Notes application')).toBeVisible();
  await page.locator('#desktop-sidebar-slot a[href="#/works"]').click();
  await expect(recent).toHaveCount(1);
  const refresh = async (status: number) => {
    const response = page.waitForResponse(r => new URL(r.url()).pathname === '/_desktop/api/works' && r.status() === status);
    await page.locator('.works-toolbar [data-action=retry-works]').click();
    await response;
  };
  directory({ omit: true, fail: true });
  await refresh(503);
  await expect(page.locator('.works-page .owner-recovery.warning')).toBeVisible();
  await expect(recent).toHaveCount(1);
  await expect(note).toBeVisible();
  directory({ omit: true, fail: false });
  await refresh(200);
  await expect(note).toHaveCount(0);
  await expect(recent).toHaveCount(0);
  directory({ omit: false, fail: false });
  await refresh(200);
  await expect(note).toBeVisible();
  await expect(recent).toHaveCount(0);
});


test('recent visits survive a same-tab reload in visit order without starting or prefetching works', requiresNavigation('Works'), async t => {
  const { page, requests } = await fixture(t, 1440, true);
  const recent = page.locator('.works-recent-item');
  assert.equal(requests.filter(path => /works\/[^/]+\/services/.test(path)).length, 0);
  for (const name of ['Notebook', 'Journal']) {
    await page.locator('.work-row').filter({ hasText: name }).locator('.work-name').click();
    await expect(page.frameLocator('iframe').getByText('Notes application')).toBeVisible();
    await page.locator('#desktop-sidebar-slot a[href="#/works"]').click();
  }
  await expect(recent).toHaveCount(2);
  const beforeReload = requests.length;
  await page.reload();
  await expect(recent).toHaveCount(2);
  await expect(recent.nth(0)).toContainText('Journal');
  await expect(recent.nth(1)).toContainText('Notebook');
  await expect(recent.nth(0)).toHaveAttribute('href', '#/work/work-second-123456789');
  await expect(recent.nth(1)).toHaveAttribute('href', '#/work/work-ready-123456789');
  assert.equal(requests.slice(beforeReload).filter(path => /works\/[^/]+\/services/.test(path)).length, 0);
  await recent.first().click();
  await expect.poll(() => new URL(page.url()).hash).toContain('/work/work-second-123456789');
  await expect(page.frameLocator('iframe').getByText('Notes application')).toBeVisible();
  assert.equal(requests.filter(path => /works\/[^/]+\/start$/.test(path)).length, 0);
});

test('reload waits for a successful directory read and confirmed removal stays pruned', requiresNavigation('Works'), async t => {
  const { page, directory, holdDirectory, releaseDirectory } = await fixture(t);
  const recent = page.locator('.works-recent-item');
  const notebook = page.locator('.work-row .work-name').filter({ hasText: 'Notebook' });
  const worksResponse = (status: number) => page.waitForResponse(r => new URL(r.url()).pathname === '/_desktop/api/works' && r.status() === status);
  await notebook.click();
  await expect(page.frameLocator('iframe').getByText('Notes application')).toBeVisible();
  await page.locator('#desktop-sidebar-slot a[href="#/works"]').click();
  await expect(recent).toHaveCount(1);
  directory({ omit: false, fail: true });
  const entered = holdDirectory();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await entered;
  await expect(page.locator('.works-page .loading-list')).toBeVisible();
  await expect(recent).toHaveCount(0);
  const failed = worksResponse(503);
  releaseDirectory();
  await failed;
  await expect(page.locator('.works-page .works-error-cause')).toBeVisible();
  await expect(recent).toHaveCount(0);
  directory({ omit: false, fail: false });
  const recovered = worksResponse(200);
  await page.locator('.works-page .empty [data-action=retry-works]').click();
  await recovered;
  await expect(recent).toHaveCount(1);
  await expect(notebook).toBeVisible();
  directory({ omit: true, fail: false });
  const pruned = worksResponse(200);
  await page.locator('.works-toolbar [data-action=retry-works]').click();
  await pruned;
  await expect(notebook).toHaveCount(0);
  await expect(recent).toHaveCount(0);
  directory({ omit: false, fail: false });
  await page.reload();
  await expect(notebook).toBeVisible();
  await expect(recent).toHaveCount(0);
});

test('direct revocation or deletion stays pruned when the same work ID reappears after reload', requiresNavigation('Works'), async t => {
  const { page, directory, workAccess } = await fixture(t);
  const recent = page.locator('.works-recent-item');
  const notebook = page.locator('.work-row .work-name').filter({ hasText: 'Notebook' });
  const openAndReturn = async () => {
    await notebook.click();
    await expect(page.frameLocator('iframe').getByText('Notes application')).toBeVisible();
    await page.locator('#desktop-sidebar-slot a[href="#/works"]').click();
    await expect(recent).toHaveCount(1);
  };
  for (const status of [403, 404, 'deleted'] as const) {
    await openAndReturn();
    directory({ omit: false, fail: true }); // Only the target read confirms loss of access.
    workAccess(status);
    const read = page.waitForResponse(r => new URL(r.url()).pathname === '/_desktop/api/works/work-ready-123456789'
      && r.status() === (status === 'deleted' ? 200 : status));
    await recent.first().click();
    await read;
    await page.locator('#desktop-sidebar-slot a[href="#/works"]:visible').click();
    await expect(page.locator('.works-page')).toBeVisible();
    await expect(notebook).toHaveCount(0);
    await expect(recent).toHaveCount(0);
    workAccess(200);
    directory({ omit: false, fail: false });
    await page.reload();
    await expect(notebook).toBeVisible();
    await expect(recent).toHaveCount(0);
  }
});

test('same work ID does not cross confirmed core or user changes and sign-out clears it', requiresNavigation('Works'), async t => {
  const { page, identity } = await fixture(t);
  const recent = page.locator('.works-recent-item');
  const notebook = page.locator('.work-row .work-name').filter({ hasText: 'Notebook' });
  const visit = async () => {
    await notebook.click();
    await expect(page.frameLocator('iframe').getByText('Notes application')).toBeVisible();
    await page.locator('#desktop-sidebar-slot a[href="#/works"]').click();
    await expect(recent).toHaveCount(1);
  };
  const scope = async (account: string, core: string) => {
    identity(account, core);
    await page.reload();
    await expect(notebook).toBeVisible();
  };
  await visit();
  await scope('owner', 'http://127.0.0.1:27871');
  await expect(recent).toHaveCount(0);
  await scope('owner', 'http://127.0.0.1:17871');
  await expect(recent).toHaveCount(0);
  await visit();
  await scope('owner', 'http://127.0.0.1:27871');
  await expect(recent).toHaveCount(0);
  await visit();
  await scope('other-owner', 'http://127.0.0.1:27871');
  await expect(recent).toHaveCount(0);
  await scope('owner', 'http://127.0.0.1:27871');
  await expect(recent).toHaveCount(0);
  await visit();
  await page.locator('[data-action="account"]').click();
  await page.locator('[data-action="sign-out"]').click();
  await page.locator('#auth-account').fill('owner');
  await page.locator('#auth-password').fill('synthetic-password');
  await page.locator('[data-action="sign-in"]').click();
  await expect(page.locator('.works-page')).toBeVisible();
  await expect(recent).toHaveCount(0);
  await page.reload();
  await expect(notebook).toBeVisible();
  await expect(recent).toHaveCount(0);
});
