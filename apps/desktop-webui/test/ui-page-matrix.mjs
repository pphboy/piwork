// Browser integration against built production Desktop assets and synthetic HTTP responses.
// Run after the Desktop build: PIWORK_TEST_BROWSER_BIN=/usr/bin/chromium-browser node apps/desktop-webui/test/ui-page-matrix.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const root = new URL('../dist/', import.meta.url);
const server = createServer(async (req, res) => {
  const path = req.url?.startsWith('/desktop/browser/') ? `browser/${req.url.slice('/desktop/browser/'.length)}` : req.url === '/style.css' ? 'public/style.css' : req.url?.endsWith('/piwork-logo.png') ? 'public/piwork-logo.png' : 'public/index.html';
  try {
    const data = await readFile(new URL(path, root));
    res.setHeader('Content-Type', path.endsWith('.js') ? 'application/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.png') ? 'image/png' : 'text/html');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(process.env.PIWORK_TEST_BROWSER_BIN ? { executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { channel: 'chromium' }) });
  for (const width of [1440, 360]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, locale: 'en-US' });
    page.setDefaultTimeout(6000);
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.route('**/_desktop/**', async route => {
      const req = route.request();
      const p = new URL(req.url()).pathname.replace('/_desktop/api/', '');
      const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents', modelRef: 'original', mcp: { servers: [] } };
      let json;
      if (p === 'session') json = { state: 'authenticated', generation: 1, csrf: 'synthetic', coreUrl: 'http://core.test', user: { account: 'owner', role: 'user' } };
      else if (p === 'preferences') json = { coreUrl: null };
      else if (p === 'status') json = { health: { available: true }, readiness: { available: true, value: { ready: true } } };
      else if (p === 'works') json = { works: [{ id: 'work-1', name: 'Matrix Work', observedState: 'ready', desiredState: 'running' }] };
      else if (p === 'works/work-1') json = { id: 'work-1', name: 'Matrix Work', observedState: 'ready', desiredState: 'running' };
      else if (p === 'skills') json = { skills: [{ name: 'saved' }, { name: 'new' }] };
      else if (p === 'packages') json = { packages: [{ name: 'pkg' }] };
      else if (p === 'known-operations') json = { operations: [] };
      else if (p === 'works/work-1/configuration' || p === 'works/work-1/configuration/editor/read') json = { desired, active: desired, pendingApply: false, runtime: { state: 'ready' }, skillFiles: [], files: [] };
      else if (p.endsWith('/services')) json = { services: [] };
      else if (p.endsWith('/packages')) json = { packages: [] };
      else if (p.endsWith('/models')) json = { models: [], defaultModel: null, availability: 'available' };
      else if (p.endsWith('/sessions')) json = { sessions: [{ sessionId: 'session-1' }] };
      else if (p.endsWith('/sessions/session-1')) json = { session: { sessionId: 'session-1', workId: 'work-1', source: { kind: 'chat' } }, messages: [], runs: [] };
      else if (req.method() === 'PROPFIND') return route.fulfill({ status: 207, body: '<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-1/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>14</d:getcontentlength><d:getlastmodified>Sat, 03 Oct 2026 01:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>' });
      else if (p.startsWith('/_desktop/files/') && req.method() === 'GET') return route.fulfill({ body: 'saved version\n', headers: { 'Content-Type': 'text/plain', 'Last-Modified': 'Sat, 03 Oct 2026 01:00:00 GMT' } });
      if (json) return route.fulfill({ json });
      return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
    });
    const action = name => page.locator(`[data-action="${name}"]:visible`).first();
    async function themeCheck(label, selector, property = 'backgroundColor') {
      const node = page.locator(selector).first();
      await expect(node).toBeVisible();
      const value = () => node.evaluate((el, prop) => getComputedStyle(el)[prop], property);
      await page.emulateMedia({ colorScheme: 'light' }); const light = await value();
      await page.emulateMedia({ colorScheme: 'dark' }); const dark = await value();
      assert.notEqual(light, dark, `${label} ${width} ${property}`);
      await page.emulateMedia({ colorScheme: 'light' }); assert.equal(await value(), light, `${label} returns to light`);
      console.log(JSON.stringify({ width, label, property, light, dark }));
    }
    await page.goto(base + '/#/work/work-1');
    await expect(page.getByRole('heading', { name: 'Matrix Work', exact: true })).toBeVisible();
    await action('back-works').click();
    await expect(page.locator('[data-action="open-work"][data-id="work-1"]').first()).toBeVisible();
    await themeCheck('Works icon', '.work-icon', 'color');
    await page.locator('[data-action="open-work"][data-id="work-1"]').first().click();
    await action('tab-Files').click();
    if (width === 1440) await themeCheck('Files header', '.file-head');
    await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
    const editor = page.locator('#file-editor'); await expect(editor).toBeVisible(); await editor.fill('matrix unsaved draft');
    await themeCheck('Files editor', '#file-editor');
    await expect(editor).toHaveValue('matrix unsaved draft');
    // Avoid leaving a dirty editor while navigating to settings.
    await editor.fill('saved version\n');
    await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
    await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
    if (width === 1440) await themeCheck('Work Settings selection', '.settings-page .object-item');
    await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
    const agents = page.locator('#agents-editor'); await expect(agents).toBeVisible(); await agents.fill('matrix settings draft');
    await themeCheck('Work Settings editor', '#agents-editor', 'color');
    await page.emulateMedia({ colorScheme: 'dark' }); await expect(agents).toHaveValue('matrix settings draft');
    await page.emulateMedia({ colorScheme: 'light' }); await expect(agents).toHaveValue('matrix settings draft');
    await page.close();
  }
  console.log('Page theme matrix passed (synthetic API, production Desktop assets).');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
