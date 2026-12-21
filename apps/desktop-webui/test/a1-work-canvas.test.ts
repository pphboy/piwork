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
  if (url === '/fixture-notes' || url === '/fixture-first') {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<!doctype html><h1>${url === '/fixture-notes' ? 'Notes' : 'First'} application</h1>`);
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
  const startedServices: string[] = [];
  await page.route('**/_desktop/api/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.slice('/_desktop/api/'.length);
    requests.push(path);
    if (path === 'service-entries') {
      const target = route.request().postDataJSON() as { workId: string; serviceId: string; port: number };
      startedServices.push(target.serviceId);
      const basePath = `/fixture-${target.serviceId}`;
      return route.fulfill({ json: { ...target, entryId: `${target.serviceId}-entry`, origin: base, basePath, entryUrl: base + basePath, embed: 'allowed' } });
    }
    const session = { state: 'authenticated', generation: 1, csrf: 'fixture', coreUrl: 'http://127.0.0.1:17871', user: { id: 'owner', account: 'owner', role: 'user' } };
    const payload = path === 'session' ? session : path === 'preferences' ? { coreUrl: null }
      : path === 'status' ? { health: { available: true }, readiness: { available: true, value: { state: 'READY', ready: true } }, service: { available: true }, files: { available: true }, checkedAt: '2026-12-09T07:19:11.000Z' }
      : path === 'works' ? { works } : path === 'works/work-ready-123456789' ? works[0]
      : path === 'works/work-ready-123456789/services' ? { services: [{ serviceId: 'first', name: 'First', enabled: true, observedState: 'ready', access: { ports: [{ port: 3001, url: 'http://first.test' }] } }, { serviceId: 'notes', name: 'Notes', enabled: true, observedState: 'ready', access: { ports: [{ port: 3000, url: 'http://notes.test' }] } }] }
      : path.startsWith('service-entries/') ? { embed: 'allowed' }
      : path.endsWith('/services') ? { services: [] } : path === 'skills' ? { skills: [] }
      : path === 'packages' ? { packages: [] } : path === 'known-operations' ? { operations: [] } : {};
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  await page.goto(base + '/#/works');
  await expect(page.locator('.works-page')).toBeVisible();
  return { page, requests, startedServices };
}

test('chat toggle hint remains anchored after hiding chat and menus suppress hints', async t => {
  const { page } = await fixture(t);
  await page.locator('.work-row').filter({ hasText: 'Notebook' }).locator('.work-name').click();
  const application = page.frameLocator('iframe[data-service-key]');
  await expect(application.getByRole('heading', { name: 'First application' })).toBeVisible();
  const toggle = page.locator('[data-action="toggle-workspace-chat"]');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.hover();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // Clicking cancels the pending hint; a fresh pointer entry starts a new delay.
  await page.mouse.move(0, 0);
  await toggle.hover();
  await expect.poll(() => toggle.evaluate(button => getComputedStyle(button, '::after').visibility)).toBe('visible');
  const geometry = await toggle.evaluate(button => {
    const rect = button.getBoundingClientRect(), tip = getComputedStyle(button, '::after');
    return { x: parseFloat(tip.left), y: parseFloat(tip.top), width: parseFloat(tip.width), height: parseFloat(tip.height), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  });
  assert.ok(geometry.x + geometry.width >= geometry.left - 1 && geometry.x <= geometry.right + 1 && (Math.abs(geometry.y + geometry.height - geometry.top) <= 7 || Math.abs(geometry.y - geometry.bottom) <= 7), `hint should be adjacent to toggle: ${JSON.stringify(geometry)}`);
  await expect(application.getByRole('heading', { name: 'First application' })).toBeVisible();
  const menu = page.locator('button[data-menu-scope="work-header"]');
  await menu.hover();
  await expect.poll(() => menu.evaluate(button => getComputedStyle(button, '::after').visibility)).toBe('visible');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => menu.evaluate(button => getComputedStyle(button, '::after').visibility)).toBe('hidden');
  await page.waitForTimeout(600);
  assert.equal(await menu.evaluate(button => getComputedStyle(button, '::after').visibility), 'hidden');
});

test('second Service survives returning to Works and narrow Work chrome is one row', requiresNavigation('Works'), async t => {
  const { page, requests, startedServices } = await fixture(t, 360);
  const row = page.locator('.work-row').filter({ hasText: 'Notebook' }).locator('.work-name');
  await row.click();
  const application = page.frameLocator('iframe[data-service-key]');
  await expect(application.getByRole('heading', { name: 'First application' })).toBeVisible();
  await page.locator('#service-select').click();
  await page.getByRole('dialog').getByText('Notes', { exact: true }).first().click();
  await expect(application.getByRole('heading', { name: 'Notes application' })).toBeVisible();
  await expect(page.locator('.work-layout .service-toolbar')).toHaveCount(0);
  const header = await page.locator('.work-header').boundingBox();
  assert.ok(header && header.height >= 40 && header.height <= 48, `single row header height ${header?.height}`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  const logo = page.locator('.work-header .work-brand-logo');
  const brand = page.locator('.desktop-sidebar-head').getByRole('link', { name: 'Piwork — Back to Works', exact: true });
  await expect(logo).toBeVisible();
  const size = await logo.boundingBox();
  const recent = page.locator('.works-recent-item').filter({ hasText: 'Notebook' });
  for (const [back, opener] of [
    [brand.locator('img'), recent],
    [page.locator('#desktop-sidebar-slot').getByRole('link', { name: 'Workspaces', exact: true }), row],
  ] as const) {
    await page.locator('#desktop-canvas [data-shell-toggle]').click();
    await expect(logo).toBeHidden();
    await expect(brand).toBeVisible();
    await back.click();
    await expect(page.locator('.works-page')).toBeVisible();
    await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
    const before = startedServices.length;
    await opener.click();
    await expect(application.getByRole('heading', { name: 'Notes application' })).toBeVisible().catch(async (error: unknown) => {
      throw new Error(`Work reopened with entries ${startedServices.join(', ')}: ${await page.locator('body').innerText()}`, { cause: error });
    });
    assert.ok(startedServices.slice(before).every(service => service === 'notes'), 'reopen must not start a document for the first Service');
  }
  assert.ok(!requests.some(path => path.endsWith('/start')), 'viewing Work never implicitly starts it');
  assert.deepEqual({ width: size?.width, height: size?.height }, { width: 28, height: 28 }, 'Work title logo at 360px');
});
