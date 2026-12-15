import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

test('settings links accept scoped resources but reject nested paths and invalid provider IDs', async () => {
  const { settingsLocation } = await import(new URL('../browser/settings-navigation.js', import.meta.url).href);
  const read = (path: string) => settingsLocation(new URL('/#/core/' + path, 'https://ui.invalid'));
  assert.equal(read('packages/%40scope%2Fname')?.pathname, '/packages/%40scope%2Fname');
  assert.equal(read('models/providers/provider-1')?.pathname, '/models/providers/provider-1');
  for (const path of ['models/providers/%2Fprivate', 'models/providers/p/extra', 'skills/a/b', 'packages/%252F', 'packages/%']) {
    assert.equal(read(path), undefined);
  }
});

// Synthetic API only: these assertions do not exercise the Go authorization gate.
for (const mode of ['cli', 'hosted-user', 'hosted-admin'] as const) {
  test(`Core authority: ${mode}`, async t => {
    const server = createServer(async (req, res) => {
      const path = new URL(req.url || '/', 'http://localhost').pathname;
      const asset = path.startsWith('/desktop/browser/') ? '../browser/' + path.slice('/desktop/browser/'.length)
        : path.endsWith('.css') ? '../public/' + path.split('/').pop()
        : path.endsWith('.svg') ? '../public/' + path.split('/').pop() : '../public/index.html';
      try {
        const data = await readFile(new URL(asset, import.meta.url));
        res.setHeader('content-type', asset.endsWith('.js') ? 'text/javascript' : asset.endsWith('.css') ? 'text/css' : asset.endsWith('.svg') ? 'image/svg+xml' : 'text/html');
        res.end(asset.endsWith('.html') && mode !== 'cli' ? data.toString().replace('<head>', '<head><meta name="piwork-mode" content="hosted">') : data);
      } catch { res.writeHead(404).end(); }
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
    const address = server.address(); assert(address && typeof address !== 'string');
    const browser = await chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN ? { executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { channel: 'chromium' });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const requests: string[] = [];
    let blocked = false;
    await page.route('**/_desktop/api/**', async route => {
      const path = new URL(route.request().url()).pathname.slice('/_desktop/api/'.length);
      requests.push(`${route.request().method()} ${path}`);
      const session = { state: 'authenticated', generation: 1, csrf: 'fixture', user: { id: 'owner', account: 'owner', role: mode === 'hosted-admin' ? 'admin' : 'user' }, coreUrl: 'http://127.0.0.1:17871' };
      const work = { id: 'work-source', name: 'Source Work', observedState: 'ready', desiredState: 'running' };
      const payload: Record<string, unknown> = {
        session, preferences: { coreUrl: null }, status: { health: { available: true }, readiness: { available: true, value: { state: blocked ? 'NOT_READY' : 'READY', ready: !blocked } }, service: { available: true }, files: { available: true } },
        works: { works: [work] }, 'known-operations': { operations: [] },
        'works/work-source': work, 'works/work-source/services': { services: [] }, 'works/work-source/sessions': { sessions: [] },
        'works/work-source/configuration': { desired: {}, pendingApply: false }, 'works/work-source/packages': { packages: [] },
        'works/work-source/models': { models: [], defaultModel: { modelRef: null, label: 'Fixture', provider: 'fixture', model: 'one' } },
        'core/session': { authenticated: true, user: { id: 'owner', account: 'owner' }, csrfToken: 'fixture' }, 'core/availability': { reachable: true },
        'core/admin/runtime': { runtime: {} }, 'core/admin/models': { models: [] },
      };
      await route.fulfill({ json: payload[path] ?? {} });
    });
    const origin = `http://127.0.0.1:${address.port}`;
    await page.goto(origin + '/#/works');
    await expect(page.locator('.works-page')).toBeVisible();
    await page.keyboard.press('Control+k');
    const search = page.getByRole('combobox', { name: 'Search commands' });
    await search.fill('core settings');
    const command = page.getByRole('option', { name: /core settings/i });
    if (mode === 'hosted-admin') {
      await expect(command).toBeVisible();
      await command.click();
      await expect(page.locator('#core-settings-slot')).toBeVisible();
      await expect.poll(() => requests.some(request => request.includes('core/admin/'))).toBe(true);
      await page.goBack();
      await expect(page.locator('.works-page')).toBeVisible();
      assert.equal(new URL(page.url()).hash, '#/works');
    } else {
      await expect(command).toHaveCount(0);
      await page.keyboard.press('Escape');
      assert.deepEqual(requests.filter(request => request.includes('core/admin/')), []);
    }
    await page.locator('[data-action="account"]').first().click();
    const settings = page.locator('[data-action="open-core-settings"]');
    if (mode === 'hosted-admin') {
      await expect(settings).toBeVisible();
      await settings.click();
      await expect(page.locator('#core-settings-slot')).toBeVisible();
      await expect.poll(() => requests.some(request => request.includes('core/admin/'))).toBe(true);
      await page.goBack();
      await expect(page.locator('.works-page')).toBeVisible();
      assert.equal(new URL(page.url()).hash, '#/works');

      await page.locator('.work-name[data-id="work-source"]').click();
      const composer = page.locator('#composer');
      await composer.fill('draft stays with the source Work');
      const source = page.url();
      await page.keyboard.press('Control+k');
      await search.fill('core settings');
      await command.click();
      const nav = page.locator('#desktop-sidebar-slot');
      await expect(nav.locator('[data-settings-return]')).toBeVisible();
      const categories = await nav.locator('a[data-nav]').allTextContents();
      assert.deepEqual(categories.map(name => name.trim()), ['Runtime', 'Model library', 'Library', 'New Work defaults']);
      await nav.locator('[data-settings-return]').click();
      await expect(page).toHaveURL(source);
      await expect(composer).toHaveValue('draft stays with the source Work');
      assert.deepEqual(requests.filter(request => /^(POST|PUT|PATCH|DELETE) /.test(request)), []);

      blocked = true;
      await page.goto(origin + '/#/core/runtime');
      await expect(page.locator('#core-settings-slot')).toBeVisible();
    } else {
      await expect(settings).toHaveCount(0);
      await page.goto(origin + '/#/core/runtime');
      await expect(page.locator('#core-settings-slot')).toHaveCount(0);
      await page.waitForTimeout(500);
      assert.deepEqual(requests.filter(request => request.includes('core/admin/')), []);
    }
  });
}
