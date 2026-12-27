import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

// Production bundle with synthetic hosted transport, not a Go authorization test.
test('Add Model keyboard protection and explicit request boundary on narrow screen', async t => {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url || '/', 'http://localhost').pathname;
    const asset = path.startsWith('/desktop/browser/') ? '../browser/' + path.slice('/desktop/browser/'.length)
      : path.endsWith('.css') || path.endsWith('.svg') ? '../public/' + path.split('/').pop() : '../public/index.html';
    try {
      const data = await readFile(new URL(asset, import.meta.url));
      res.setHeader('content-type', asset.endsWith('.js') ? 'text/javascript' : asset.endsWith('.css') ? 'text/css' : asset.endsWith('.svg') ? 'image/svg+xml' : 'text/html');
      res.end(asset.endsWith('.html') ? data.toString().replace('<head>', '<head><meta name="piwork-mode" content="hosted">') : data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const address = server.address(); assert(address && typeof address !== 'string');
  const browser = await chromium.launch({ channel: 'chromium' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const requests: string[] = [];
  await page.route('**/_desktop/api/**', async route => {
    const path = new URL(route.request().url()).pathname.slice('/_desktop/api/'.length);
    const method = route.request().method();
    requests.push(`${method} ${path}`);
    const session = { state: 'authenticated', generation: 1, csrf: 'fixture', user: { id: 'owner', account: 'owner', role: 'admin' }, coreUrl: 'http://127.0.0.1:17871' };
    const payload: Record<string, unknown> = {
      session, preferences: { coreUrl: null }, status: { health: { available: true }, readiness: { available: true, value: { state: 'READY', ready: true } }, service: { available: true }, files: { available: true } },
      works: { works: [] }, 'known-operations': { operations: [] },
      'core/session': { authenticated: true, user: { id: 'owner', account: 'owner' }, csrfToken: 'fixture' }, 'core/availability': { reachable: true },
      'core/admin/models': { models: [
        { id: 'a', modelRef: 'first', api: 'openai-responses', name: 'Alpha', model: 'alpha-demo', enabled: true, credentialAvailable: true },
        { id: 'b', modelRef: 'second', api: 'anthropic-messages', name: 'Beta', model: 'beta-demo', enabled: false, credentialAvailable: false },
      ] }, 'core/admin/runtime': { runtime: {} },
      'core/admin/model-tests': { success: true, category: 'ok', testMessage: 'Reply OK', replyText: 'OK', replyTruncated: false, checkedAt: '2026-01-01T00:00:00Z', durationMs: 1 },
    };
    await route.fulfill({ json: payload[path] ?? {} });
  });
  await page.goto(`http://127.0.0.1:${address.port}/#/core/models`);
  const open = page.locator('[data-model-action="open-add"]');
  await expect(open).toBeVisible();
  const search = page.locator('[data-model-filter]');
  const reads = requests.filter(request => request === 'GET core/admin/models').length;
  await search.fill('ALPHA');
  await expect(page.locator('.model-catalog .catalog-row:visible')).toHaveCount(1);
  await expect(page.locator('.model-catalog .catalog-row:visible')).toContainText('Alpha');
  await search.fill('unlisted-model');
  await expect(page.locator('[data-model-no-results]')).toBeVisible();
  await search.fill('');
  await expect(page.locator('.model-catalog .catalog-row:visible')).toHaveCount(2);
  assert.equal(requests.filter(request => request === 'GET core/admin/models').length, reads);
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.locator('[data-model-add-dialog]');
  await expect(dialog).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog.locator('#model-id')).toBeFocused();
  const footer = dialog.locator('.desktop-dialog-footer');
  await expect(footer).toBeInViewport({ ratio: 1 });
  await expect(dialog.locator('.desktop-dialog-body')).toHaveCSS('overflow-y', 'auto');
  const writes = () => requests.filter(r => /^(POST|PATCH|PUT|DELETE) /.test(r));
  assert.deepEqual(writes(), []);
  await dialog.locator('[data-model-action="test"]').click();
  await expect(dialog.locator('.pw-alert[role=alert] .pw-alert-message')).toBeVisible();
  await expect(dialog.locator('#model-id')).toHaveAttribute('aria-invalid', 'true');
  await dialog.locator('#model-id').fill('synthetic-model');
  await expect(dialog.locator('.pw-alert[role=alert]')).toHaveCount(0);
  await dialog.locator('#model-base-url').fill('https://example.com/v1');
  await dialog.locator('#model-key').fill('synthetic-key');
  await dialog.locator('#model-name').fill('Synthetic');
  await page.waitForTimeout(900);
  assert.deepEqual(writes(), [], 'typing must not test or write');
  await dialog.locator('[data-model-action="test"]').click();
  await expect.poll(() => writes()).toEqual(['POST core/admin/model-tests']);
  await expect(page.locator('[data-model-test-reply]')).toHaveText('OK');
  await expect(footer).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  const confirmation = page.locator('dialog[open]').filter({ has: page.locator('[data-discard-choice]') });
  await expect(confirmation).toBeVisible();
  await confirmation.locator('[data-discard-choice="cancel"]').focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#model-key')).toHaveValue('synthetic-key');
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(confirmation).toBeVisible();
  await confirmation.locator('[data-discard-choice="discard"]').focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.locator('#model-key')).toHaveValue('');
  assert.deepEqual(writes(), ['POST core/admin/model-tests']);
});
