import { chatReply, historyPage } from './work-chat.ts';
// Browser integration against built production Desktop assets and synthetic HTTP responses.
// 4.3 evidence map (separate scenarios, not claims that every interaction runs in every cell):
// - language-switch.test.ts: Service/Chat light/dark at 1440/360, iframe and drafts;
//   the same scenario covers Tab/Shift+Tab, Escape, Home/End, arrows and outside click.
// - feedback-sessions.test.ts: Session chooser keyboard switching, drafts, pending and retry states.
// - private-entry.mjs: real Core setup, 1440/360 light/dark and stylesheet recovery.
// These references retain their own run results and skips; this script does not run them.
// Run after the Desktop build: PIWORK_TEST_BROWSER_BIN=/usr/bin/chromium-browser node apps/desktop-webui/test/ui-page-matrix.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';

const root = process.env.PIWORK_DESKTOP_DIST
  ? pathToFileURL(resolve(process.env.PIWORK_DESKTOP_DIST) + '/')
  : new URL('../dist/', import.meta.url);
const server = createServer(async (req, res) => {
  const asset = req.url?.endsWith('/piwork-logo.svg') ? 'piwork-logo.svg' : req.url?.endsWith('/piwork-favicon.png') ? 'piwork-favicon.png' : '';
  const path = req.url?.startsWith('/desktop/browser/') ? `browser/${req.url.slice('/desktop/browser/'.length)}` : req.url?.match(/^\/[\w-]+\.css$/) ? `public${req.url}` : asset ? `public/${asset}` : 'public/index.html';
  try {
    const data = await readFile(new URL(path, root));
    res.setHeader('Content-Type', path.endsWith('.js') ? 'application/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.svg') ? 'image/svg+xml' : path.endsWith('.png') ? 'image/png' : 'text/html');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(process.env.PIWORK_TEST_BROWSER_BIN ? { executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { channel: 'chromium' }) });
  for (const [width, height] of [[1440, 900], [390, 844], [360, 640], [390, 450]]) {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-US' });
    page.setDefaultTimeout(6000);
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    const workName = 'Matrix Work with a deliberately long searchable name';
    const longSkill = 'Long synthetic skill name for narrow screens 超长合成技能名称用于窄屏验证';
    const requests = [];
    await page.route('**/_desktop/**', async route => {
      requests.push(route.request().method());
      const req = route.request();
      const p = new URL(req.url()).pathname.replace('/_desktop/api/', '');
      const desired = { skills: ['saved', longSkill], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents', modelRef: 'original', mcp: { servers: [] } };
      let json;
      if (p === 'session') json = { state: 'authenticated', generation: 1, csrf: 'synthetic', coreUrl: 'http://core.test', user: { account: 'owner', role: 'user' } };
      else if (p === 'preferences') json = { coreUrl: null };
      else if (p === 'status') json = { health: { available: true }, readiness: { available: true, value: { ready: true } } };
      else if (p === 'works') json = { works: [{ id: 'work-1', name: workName, observedState: 'ready', desiredState: 'running' }] };
      else if (p === 'works/work-1') json = { id: 'work-1', name: workName, observedState: 'ready', desiredState: 'running' };
      else if (p === 'skills') json = { skills: [{ name: 'saved' }, { name: 'new' }, { name: longSkill }] };
      else if (p === 'packages') json = { packages: [{ name: 'pkg' }] };
      else if (p === 'known-operations') json = { operations: [] };
      else if (p === 'works/work-1/configuration' || p === 'works/work-1/configuration/editor/read') json = { desired, active: desired, pendingApply: false, runtime: { state: 'ready' }, skillFiles: [], files: [] };
      else if (p.endsWith('/services')) json = { services: [] };
      else if (p.endsWith('/packages')) json = { packages: [] };
      else if (p.endsWith('/sessions')) json = { sessions: [{ sessionId: 'session-1' }] };
      else if (req.method() === 'PROPFIND') return route.fulfill({ status: 207, body: '<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-1/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>14</d:getcontentlength><d:getlastmodified>Sat, 03 Oct 2026 01:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>' });
      else if (p.startsWith('/_desktop/files/') && req.method() === 'GET') return route.fulfill({ body: 'saved version\n', headers: { 'Content-Type': 'text/plain', 'Last-Modified': 'Sat, 03 Oct 2026 01:00:00 GMT' } });
      if (json) return route.fulfill({ json });
      const chat = chatReply(p, req.method(), '');
      if (chat) return route.fulfill({ json: historyPage(p, new URL(req.url()).search, chat) });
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
    // Measure actual rendered text against the editor's opaque surface, not token values.
    async function editorContrast(label, node) {
      for (const scheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: scheme });
        const colors = await node.evaluate(el => {
          const style = getComputedStyle(el);
          return { foreground: style.color, background: style.backgroundColor };
        });
        const luminance = color => {
          const parts = color.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/);
          assert.ok(parts, `${label}: expected opaque RGB, got ${color}`);
          const channels = parts.slice(1).map(Number).map(value => {
            const c = value / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
          return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
        };
        const a = luminance(colors.foreground), b = luminance(colors.background);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        assert.ok(ratio >= 4.5, `${label} ${width} ${scheme}: ${ratio.toFixed(2)}`);
        console.log(JSON.stringify({ width, label, scheme, ...colors, contrast: ratio.toFixed(2) }));
      }
    }
    await page.goto(base + '/#/work/work-1');
    await expect(page.getByRole('heading', { name: workName, exact: true })).toBeVisible();
    async function openSidebar() {
      const sidebar = page.locator('#desktop-sidebar');
      if (await sidebar.evaluate(el => el.hasAttribute('inert'))) {
        await page.locator('.desktop-shell-open [data-shell-toggle][aria-expanded="false"]').click();
        await expect(sidebar).not.toHaveAttribute('inert', '');
      }
    }
    await openSidebar();
    await page.locator('#desktop-sidebar-slot a[href="#/works"]').click();
    await expect(page.locator('[data-action="open-work"][data-id="work-1"]').first()).toBeVisible();
    await themeCheck('Works icon', '.work-row .works-initial', 'color');
    await openSidebar();
    const all = page.locator('[data-action=filter-works][data-filter=all]');
    const ready = page.locator('[data-action=filter-works][data-filter=Ready]');
    const search = page.locator('#search');
    await search.fill('deliberately long searchable');
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      await ready.click();
      await openSidebar();
      await expect(ready).toHaveAttribute('aria-pressed', 'true');
      await expect(all).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('.work-row')).toHaveCount(1);
      const selected = await ready.evaluate(el => getComputedStyle(el).backgroundColor);
      const unselected = await all.evaluate(el => getComputedStyle(el).backgroundColor);
      assert.notEqual(selected, unselected, `selected filter styling ${width} ${scheme}`);
      await expect(page.locator('.work-name')).toHaveAttribute('href', '#/work/work-1');
      await all.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(all).toBeFocused();
      await page.keyboard.press('Enter');
      await openSidebar();
      await expect(all).toHaveAttribute('aria-pressed', 'true');
      await expect(ready).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('.work-row')).toHaveCount(1);
      await expect(page.locator('.work-name')).toHaveAttribute('href', '#/work/work-1');
      await expect(search).toHaveValue('deliberately long searchable');
      console.log(JSON.stringify({ width, scheme, label: 'Works filters', selected, unselected, work: 'work-1' }));
    }
    await search.fill('no such workspace');
    await expect(page.getByRole('heading', { name: 'No matching Works' })).toBeVisible();
    await expect(page.locator('.work-row')).toHaveCount(0);
    await action('clear-search').click();
    await expect(page.locator('.work-row')).toHaveCount(1);
    assert.ok(requests.every(method => method === 'GET'), 'filters and search do not mutate Work');
    if (width < 768 && !(await page.locator('#desktop-sidebar').evaluate(el => el.hasAttribute('inert')))) {
      await page.locator('#desktop-sidebar [data-shell-toggle]').click();
      await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
    }
    await page.locator('[data-action="open-work"][data-id="work-1"]').first().click();
    await expect(page).toHaveURL(/#\/work\/work-1$/);
    await expect(page.getByRole('heading', { name: workName, exact: true })).toBeVisible();
    await expect(page.locator('.works-page')).toHaveCount(0);
    await openSidebar();
    await page.locator('#desktop-sidebar [data-action="tab-Files"]').click();
    if (width < 768 && !(await page.locator('#desktop-sidebar').evaluate(el => el.hasAttribute('inert')))) {
      await page.locator('#desktop-sidebar [data-shell-toggle]').click();
      await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
    }
    if (width === 1440) await themeCheck('Files header', '.file-head');
    await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
    const editor = page.locator('#file-editor'); await expect(editor).toBeVisible(); await editor.fill('matrix unsaved draft');
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      const save = action('save-file');
      const actual = await save.evaluate(el => ({ classes: el.className, background: getComputedStyle(el).backgroundColor, accent: getComputedStyle(el).getPropertyValue('--accent').trim() }));
      assert.match(actual.classes, /\bbutton\b/);
      assert.match(actual.classes, /\bprimary\b/);
      const expected = await save.evaluate(el => { const probe = document.createElement('span'); probe.style.background = 'var(--accent)'; el.append(probe); const value = getComputedStyle(probe).backgroundColor; probe.remove(); return value; });
      assert.equal(actual.background, expected, `native Files primary ${width} ${scheme}`);
      console.log(JSON.stringify({ width, scheme, label: 'Files native primary', background: actual.background }));
    }
    await themeCheck('Files editor', '#file-editor');
    await editorContrast('Files editor text', editor);
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      // Keyboard modality is required for :focus-visible; Tab reaches the editor from its predecessor.
      await editor.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(editor).toBeFocused();
      const focus = await editor.evaluate(el => {
        const style = getComputedStyle(el);
        return { outline: style.outline, outlineWidth: parseFloat(style.outlineWidth), style: style.outlineStyle, color: style.outlineColor, background: style.backgroundColor };
      });
      assert.ok(focus.style !== 'none' && focus.outlineWidth >= 2 && focus.color !== focus.background, `Files editor focus ${width} ${scheme}: ${JSON.stringify(focus)}`);
      console.log(JSON.stringify({ width, scheme, label: 'Files editor focus', ...focus }));
    }
    await expect(editor).toHaveValue('matrix unsaved draft');
    // Avoid leaving a dirty editor while navigating to settings.
    await editor.fill('saved version\n');
    const trigger = page.locator('[data-action="work-menu"][data-menu-scope="work-header"]');
    const menu = page.locator('[role="menu"][data-menu-scope="work-header"]');
    for (const reducedMotion of ['no-preference', 'reduce']) {
      await page.emulateMedia({ reducedMotion });
      await trigger.click();
      await expect(menu).toBeVisible();
      const open = await menu.evaluate(el => ({ state: el.getAttribute('data-state'), animations: el.getAnimations().filter(a => a.playState === 'running').length }));
      assert.equal(open.state, 'open');
      assert.equal(open.animations, 0, `menu opens immediately: ${reducedMotion}`);
      await page.keyboard.press('Escape');
      assert.equal(await menu.count(), 0, `menu closes immediately: ${reducedMotion}`);
      console.log(JSON.stringify({ width, label: 'Work menu immediate open/close', reducedMotion, ...open }));
    }
    await trigger.click();
    await menu.locator('[data-action="settings"]').click();
    if (width === 1440) await themeCheck('Work Settings selection', '.settings-page .object-item');
    if (width === 390 && height === 450) {
      for (const locale of ['en', 'zh-CN']) {
        await page.evaluate(locale => import('/desktop/browser/locale.js').then(m => m.chooseLocale(locale)), locale);
        for (const scheme of ['light', 'dark']) {
          await page.emulateMedia({ colorScheme: scheme });
          const heading = page.locator('.settings-heading h1');
          const typography = await heading.evaluate(el => ({ size: getComputedStyle(el).fontSize, weight: getComputedStyle(el).fontWeight }));
          assert.deepEqual(typography, { size: '15px', weight: '600' }, `Settings heading ${locale} ${scheme}`);
          const selectedTab = page.locator('.settings-tabs [aria-selected="true"]');
          await selectedTab.focus();
          await page.keyboard.press('Home');
          for (const [index, tab] of ['Skills', 'Pi Packages', 'AGENTS.md'].entries()) {
            const button = page.locator(`[data-action="settings-section"][data-tab="${tab}"]`);
            if (index > 0) await page.keyboard.press('ArrowRight');
            await expect(button).toBeFocused();
            const focus = await button.evaluate(el => ({ visible: el.matches(':focus-visible'), outline: getComputedStyle(el).outlineStyle, width: parseFloat(getComputedStyle(el).outlineWidth) }));
            assert.ok(focus.visible && focus.outline !== 'none' && focus.width >= 2, `Settings focus ${locale} ${scheme} ${tab}: ${JSON.stringify(focus)}`);
            await page.keyboard.press('Enter');
            await expect(button).toHaveAttribute('aria-selected', 'true');
            const indicator = el => ({ background: getComputedStyle(el).backgroundColor, border: getComputedStyle(el).borderBottomWidth, underline: getComputedStyle(el, '::after').content });
            const selected = await button.evaluate(indicator);
            const other = page.locator('[data-action="settings-section"][aria-selected=false]').first();
            const unselected = await other.evaluate(indicator);
            assert.equal(selected.background, unselected.background);
            assert.equal(selected.border, '0px');
            assert.equal(selected.underline, '""', `Settings selected underline ${locale} ${scheme} ${tab}`);
            assert.equal(unselected.underline, 'none');
            if (tab === 'AGENTS.md') {
              const longText = 'Long English configuration content for a narrow screen. 超长中文配置内容用于验证短屏显示。 '.repeat(12);
              await page.locator('#agents-editor').fill(longText);
              await expect(page.locator('#agents-editor')).toHaveValue(longText);
            }
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Settings overflow ${locale} ${scheme} ${tab}`);
          }
          await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
          const skill = page.locator('.settings-mobile-objects select');
          await expect(skill.locator('option', { hasText: longSkill })).toHaveCount(1);
          await skill.selectOption({ label: longSkill });
          await expect(skill).toHaveValue(longSkill);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `long skill overflow ${locale} ${scheme}`);
          console.log(JSON.stringify({ width, height, label: 'Work Settings short screen', locale, scheme, typography, tabs: 3, selectedSkill: longSkill }));
        }
      }
      await page.evaluate(() => import('/desktop/browser/locale.js').then(m => m.chooseLocale('en')));
    }
    await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
    const agents = page.locator('#agents-editor'); await expect(agents).toBeVisible(); await agents.fill('matrix settings draft');
    await themeCheck('Work Settings editor', '#agents-editor', 'color');
    await editorContrast('Work Settings editor text', agents);
    await page.emulateMedia({ colorScheme: 'dark' }); await expect(agents).toHaveValue('matrix settings draft');
    await page.emulateMedia({ colorScheme: 'light' }); await expect(agents).toHaveValue('matrix settings draft');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Settings overflow at ${width}×${height}`);
    await page.close();
  }
  console.log('Page theme matrix passed (synthetic API, production Desktop assets).');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
