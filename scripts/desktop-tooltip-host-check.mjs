// Real embedded Core + CLI Desktop; Work, configuration and WebDAV data are synthetic.
// Isolate the fixed Core 7172 port and CLI /tmp state before running:
// unshare -Urnm bash -ec 'mount -t tmpfs -o mode=1777,size=256m tmpfs /tmp; ip link set lo up; exec node scripts/desktop-tooltip-host-check.mjs'
// Build both binaries first; PIWORK_TEST_NATIVE_CORE/CLI may select other builds.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';

const repo = resolve(import.meta.dirname, '..');
const root = await mkdtemp(join(tmpdir(), 'piwork-tooltip-host-'));
const bin = name => resolve(process.env[`PIWORK_TEST_NATIVE_${name.toUpperCase()}`] || join(repo, 'dist/go/piwork-' + name));
const children = [];
let browser;
async function port() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const value = server.address().port;
  await new Promise(done => server.close(done));
  return value;
}
function start(path, args, env = {}) {
  const child = spawn(path, args, { env: { ...process.env, PATH: '/nonexistent', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  let output = '';
  child.stdout.on('data', chunk => output += chunk);
  child.stderr.on('data', chunk => output += chunk);
  child.on('error', error => output += error.message);
  return { child, output: () => output };
}
async function wait(fn, label) {
  for (let i = 0; i < 150; i++) {
    const result = await fn();
    if (result) return result;
    await new Promise(done => setTimeout(done, 100));
  }
  throw Error(`Timeout: ${label}`);
}
const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents', modelRef: 'original', mcp: { servers: [] } };
const work = { id: 'work-1', name: 'Synthetic Work', observedState: 'ready', desiredState: 'running' };
const xml = '<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-1/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>7</d:getcontentlength><d:getlastmodified>Sat, 03 Oct 2026 01:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>';
function fixture(path, method) {
  if (path.startsWith('/_desktop/files/') && method === 'PROPFIND') return { status: 207, contentType: 'application/xml', body: xml };
  if (!path.startsWith('/_desktop/api/')) return;
  const key = path.slice('/_desktop/api/'.length);
  let data;
  if (key === 'status') data = { health: { available: true }, readiness: { available: true, value: { ready: true } }, service: { available: true }, files: { available: true } };
  else if (key === 'works') data = { works: [work] };
  else if (key === 'works/work-1') data = work;
  else if (key === 'skills') data = { skills: [{ name: 'saved' }] };
  else if (key === 'packages') data = { packages: [{ name: 'pkg' }] };
  else if (key === 'known-operations') data = { operations: [] };
  else if (key === 'works/work-1/configuration' || key === 'works/work-1/configuration/editor/read') data = { desired, active: { ...desired, agentsMd: 'applied agents' }, pendingApply: true, skillFiles: [], files: [], runtime: { state: 'ready' } };
  else if (key.endsWith('/services')) data = { services: [] };
  else if (key.endsWith('/packages')) data = { packages: [] };
  else if (key.endsWith('/sessions')) data = { sessions: [] };
  else return;
  return { status: 200, contentType: 'application/json', body: JSON.stringify(data) };
}
// The shared UI renders its hint as a fixed pseudo-element on the owner.
async function measure(target) {
  return target.evaluate(node => {
    const s = getComputedStyle(node, '::after'), b = node.getBoundingClientRect();
    const x = parseFloat(s.left), y = parseFloat(s.top), width = parseFloat(s.width), height = parseFloat(s.height);
    return { visible: s.visibility === 'visible' && s.opacity !== '0', x, y, width, height, shadow: s.boxShadow, background: s.backgroundColor, color: s.color, pointerEvents: s.pointerEvents, trigger: { left: b.left, right: b.right, top: b.top, bottom: b.bottom }, viewport: { width: innerWidth, height: innerHeight } };
  });
}
async function checkTip(page, target, label) {
  await expect(target).toBeVisible();
  const name = await target.getAttribute('data-ui-tip');
  assert.ok(name, `${label}: localized data-ui-tip`);
  assert.equal(await target.getAttribute('title'), null, `${label}: no duplicate native title`);
  await page.mouse.move(1, 1);
  await target.hover();
  const started = performance.now();
  // A wide margin on each side of 500 ms avoids scheduling races.
  await page.waitForTimeout(180);
  assert.equal((await measure(target)).visible, false, `${label}: must not appear during quick hover`);
  await page.waitForTimeout(180);
  assert.equal((await measure(target)).visible, false, `${label}: must not appear before 500 ms`);
  try { await expect.poll(async () => (await measure(target)).visible, { timeout: 2500 }).toBe(true); }
  catch (error) {
    console.error(JSON.stringify({ event: 'tooltip-failure', label, measure: await measure(target), html: await target.evaluate(el => el.outerHTML) }));
    throw error;
  }
  const elapsedMs = Math.round(performance.now() - started);
  const m = await measure(target), b = m.trigger;
  assert.ok(m.y + m.height <= b.top + 1 || (b.top < m.height + 14 && m.y >= b.bottom - 1), `${label}: above or flipped below: ${JSON.stringify(m)}`);
  assert.ok(m.x >= 7 && m.x + m.width <= m.viewport.width - 7 && m.y >= 7 && m.y + m.height <= m.viewport.height - 7, `${label}: viewport bounds: ${JSON.stringify(m)}`);
  assert.equal(m.pointerEvents, 'none', `${label}: tooltip must not intercept clicks`);
  assert.equal(m.shadow, 'none', `${label}: no shadow`);
  console.log(JSON.stringify({ event: 'tooltip', label, text: name, earlySamplesMs: [180, 360], observedVisibleMs: elapsedMs, geometry: m }));
  await page.mouse.move(1, 1);
  await expect.poll(async () => (await measure(target)).visible).toBe(false);
  await page.waitForTimeout(550);
  assert.equal((await measure(target)).visible, false, `${label}: no delayed reappearance after exit`);
  return m;
}
async function screenshot(page, name) {
  if (!process.env.PIDONE_DELIVERY_OUTPUT_DIR) return;
  await mkdir(process.env.PIDONE_DELIVERY_OUTPUT_DIR, { recursive: true });
  await page.screenshot({ path: join(process.env.PIDONE_DELIVERY_OUTPUT_DIR, name + '.png') });
}
async function runHost(host, url, width, locale, colorScheme) {
  const page = await browser.newPage({ viewport: { width, height: 850 }, locale, colorScheme });
  page.setDefaultTimeout(10000);
  await page.addInitScript(value => localStorage.setItem('piwork.ui-locale', value), locale);
  const observed = {};
  page.on('response', async response => {
    const path = new URL(response.url()).pathname;
    if (['/_desktop/api/session', '/_desktop/api/about', '/_desktop/api/core-about'].includes(path) && response.ok()) {
      try { observed[path] = await response.json(); } catch { /* cancelled response */ }
    }
  });
  await page.route('**/_desktop/**', route => {
    const req = route.request();
    const reply = fixture(new URL(req.url()).pathname, req.method());
    return reply ? route.fulfill(reply) : route.continue();
  });
  const context = `${host}/${width}/${locale}/${colorScheme}`;
  await page.goto(url);
  if (await page.locator('.workbench-link').isVisible().catch(() => false)) await page.locator('.workbench-link').click();
  const workName = page.locator('.work-name[data-action="open-work"]').first();
  await expect(workName).toBeVisible();
  const row = page.locator('.work-row').first();
  const more = row.locator('[data-action="work-menu"]');
  const open = row.locator('.work-open');
  await checkTip(page, more, `${context}/list-more`);
  await checkTip(page, open, `${context}/list-open`);
  await more.hover();
  await page.waitForTimeout(300);
  await open.hover();
  await page.waitForTimeout(300);
  assert.equal((await measure(open)).visible, false, `${context}: switching controls restarts delay`);
  await expect.poll(async () => (await measure(open)).visible).toBe(true);
  await page.mouse.move(1, 1);
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  for (let i = 0; i < 40 && !(await more.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(more).toBeFocused();
  await expect.poll(async () => (await measure(more)).visible).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await measure(more)).visible).toBe(false);
  await more.blur();
  console.log(JSON.stringify({ event: 'switch-and-keyboard', context, switchedAfterMs: 300, visibleAfterSecondMs: 300, escapeDismissed: true }));
  await more.hover();
  await page.waitForTimeout(650);
  const tip = await measure(more), openBox = await open.boundingBox();
  assert.ok(tip.y + tip.height <= openBox.y || tip.y >= openBox.y + openBox.height || tip.x + tip.width <= openBox.x || tip.x >= openBox.x + openBox.width, `${context}: more must not cover open`);
  await more.click();
  await expect(page.locator('[role="menu"][data-menu-scope="work-row"]')).toBeVisible();
  await expect.poll(async () => (await measure(more)).visible).toBe(false);
  await page.waitForTimeout(600);
  assert.equal((await measure(more)).visible, false, `${context}: menu suppresses delayed tip`);
  await page.keyboard.press('Escape');
  await page.mouse.move(1, 1);
  await checkTip(page, page.locator('[data-action="import"]').first(), `${context}/toolbar`);
  await workName.click();
  await checkTip(page, page.locator('.work-header [data-action="work-menu"]'), `${context}/work-header`);
  if (!(await page.locator('#sessions-trigger').isVisible())) await page.locator('[data-action="toggle-workspace-chat"]:visible').first().click();
  await checkTip(page, page.locator('#sessions-trigger'), `${context}/chat`);
  if (width < 900) await page.locator('[data-action="toggle-workspace-chat"]:visible').first().click();
  if (await page.locator('#desktop-sidebar').getAttribute('inert') !== null) await page.locator('#desktop-canvas [data-shell-toggle]').click();
  await checkTip(page, page.locator('#desktop-sidebar [data-global-commands]'), `${context}/shell`);
  await page.locator('#desktop-sidebar [data-action="tab-Files"]').click();
  if (width < 900 && (await page.locator('#desktop-sidebar').getAttribute('inert')) === null) await page.locator('#desktop-sidebar [data-shell-toggle]').click();
  await expect(page.locator('.file-row')).toHaveCount(1);
  await checkTip(page, page.locator('[data-action="refresh-files"]'), `${context}/files`);
  await page.locator('.work-header [data-action="work-menu"]').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
  await expect(page.locator('.settings-heading')).toBeVisible();
  await checkTip(page, page.locator('[data-action="refresh-config"]'), `${context}/work-settings`);
  if (await page.locator('#desktop-sidebar').getAttribute('inert') !== null) await page.locator('#desktop-canvas [data-shell-toggle]').click();
  await page.locator('[data-action="account"]:visible').first().click();
  await page.locator('[data-menu-scope="global-account"] [data-action="about-piwork"]').click();
  await expect(page.locator('#modal .product-info')).toHaveCount(2);
  const dialogClose = page.locator('#modal .desktop-dialog-close');
  await checkTip(page, dialogClose, `${context}/dialog`);
  await dialogClose.hover();
  await expect.poll(async () => (await measure(dialogClose)).visible).toBe(true);
  await screenshot(page, `${host}-${width}-${locale}-${colorScheme}-dialog`);
  await wait(() => observed['/_desktop/api/about'] && observed['/_desktop/api/core-about'], `${context} real About endpoints`);
  const desktop = observed['/_desktop/api/about'].build, core = observed['/_desktop/api/core-about'].build;
  assert.equal(desktop.program, host === 'cli' ? 'piwork-cli' : 'piwork-core');
  assert.equal(core.program, 'piwork-core');
  assert.ok(desktop.desktopUIHash);
  assert.equal(desktop.desktopUIHash, core.desktopUIHash);
  console.log(JSON.stringify({ event: 'host-build', context, desktop, core, fixture: 'synthetic Work/configuration/WebDAV; real session and embedded assets' }));
  await page.close();
}
async function checkHostedSetup(ui) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 850 }, locale: 'en' });
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => localStorage.setItem('piwork.ui-locale', 'en'));
  // The only model test is intercepted; the Core never receives a model request.
  await page.route('**/admin/model-tests', route => route.fulfill({ json: { success: true, category: 'success', api: 'openai-responses', model: 'synthetic', testMessage: 'test', replyText: 'OK', replyTruncated: false, checkedAt: '2026-01-01T00:00:00Z', durationMs: 1 } }));
  await page.goto(`http://127.0.0.1:${ui}/#/core/setup`);
  await expect(page.locator('#quick-setup')).toBeVisible();
  await page.locator('#model-advanced summary').click();
  await page.getByLabel('Model ID', { exact: true }).fill('synthetic');
  await page.getByLabel('API type', { exact: true }).selectOption('openai-responses');
  await page.getByLabel('Base URL', { exact: true }).fill('https://models.example.invalid/v1');
  await page.getByLabel('API Key', { exact: true }).fill('synthetic-key');
  await page.locator('[data-model-action="test"]').click();
  await expect(page.locator('#test-dialog:modal')).toBeVisible();
  const setupClose = page.locator('#test-dialog .desktop-dialog-close');
  await checkTip(page, setupClose, 'hosted/quick-setup-test-dialog');
  await setupClose.hover();
  await expect.poll(async () => (await measure(setupClose)).visible).toBe(true);
  await screenshot(page, 'hosted-quick-setup');
  await setupClose.click();
  await page.goto(`http://127.0.0.1:${ui}/`);
  await page.locator('.workbench-link').click();
  await page.locator('[data-action=account]:visible').first().click();
  await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  await expect(page.locator('#core-settings-slot')).toBeVisible();
  await page.locator('a[href="/#/core/skills"]').first().click();
  const settingsRefresh = page.locator('#core-settings-slot [data-action="refresh"][data-ui-tip]');
  await checkTip(page, settingsRefresh, 'hosted/core-settings-library');
  await settingsRefresh.hover();
  await expect.poll(async () => (await measure(settingsRefresh)).visible).toBe(true);
  await screenshot(page, 'hosted-core-settings');
  await page.close();
}
try {
  const [ui, core, desktop] = await Promise.all([port(), port(), port()]);
  const coreUrl = `http://127.0.0.1:${core}`;
  const server = start(bin('core'), ['--ui-port', String(ui), '--core-port', String(core), '--data-dir', join(root, 'core')]);
  await wait(async () => {
    if (server.child.exitCode !== null) throw Error(server.output());
    return fetch(coreUrl + '/healthz').then(r => r.ok, () => false);
  }, 'Core health');
  const cli = start(bin('cli'), ['--core', coreUrl, 'desktop', '--port', String(desktop), '--no-open'], { PIWORK_CONFIG_PATH: join(root, 'config.json') });
  const cliUrl = await wait(() => {
    if (cli.child.exitCode !== null) throw Error(cli.output());
    return cli.output().match(/http:\/\/desktop\.localhost:\d+\//)?.[0];
  }, 'CLI URL');
  browser = await chromium.launch({ headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined });
  await checkHostedSetup(ui);
  for (const [host, url] of [['hosted', `http://127.0.0.1:${ui}/#/works`], ['cli', cliUrl + '#/works']]) {
    for (const [width, locale, theme] of [[1440, 'en', 'light'], [360, 'zh-CN', 'dark']]) await runHost(host, url, width, locale, theme);
  }
  console.log(JSON.stringify({ event: 'not-covered', paths: ['Chat submission states', 'touch', 'scroll/zoom'], reason: 'must be tested independently; this script does not yet exercise these paths' }));
} finally {
  await browser?.close();
  for (const child of children.reverse()) {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) continue;
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await Promise.race([exited, new Promise(done => setTimeout(done, 5000).unref())]);
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await exited;
    }
  }
  await rm(root, { recursive: true, force: true });
}
