import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import test, { type TestContext } from 'node:test';
import { chromium, expect } from '@playwright/test';

// Production bundle with synthetic hosted transport, not a Go authorization test.
async function coreFixture(t: TestContext, extra: Record<string, unknown> = {}) {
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
  const address = server.address();
  assert(address && typeof address !== 'string');
  const browser = await chromium.launch({ channel: 'chromium' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 844 } });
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
    await route.fulfill({ json: extra[path] ?? payload[path] ?? {} });
  });
  return { page, requests, url: `http://127.0.0.1:${address.port}/#/core` };
}

test('Add Model keyboard protection and explicit request boundary on desktop', async t => {
  const { page, requests, url } = await coreFixture(t);
  await page.goto(`${url}/models`);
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

test('Skill explorer keeps levels aligned, preserves the selected draft and guards file changes', async t => {
  const longName = 'check-"<tag>"-' + 'long'.repeat(20) + '.md';
  const files = ['notes.txt', 'references/example.md', 'references/local/' + longName, 'SKILL.md'];
  const { page, requests, url } = await coreFixture(t, {
    'core/admin/skills': { skills: [{ name: 'review', enabled: true }] },
    'core/admin/packages': { packages: [] },
    'core/admin/default-work': { configuration: { skills: ['review'], packages: [], agentsMd: '' } },
    'core/admin/skills/review/files': { files: files.map(path => ({ path, size: 8 })) },
    'core/admin/skills/review/file': { path: 'SKILL.md', version: '1', content: '\n# Review' },
  });
  await page.goto(`${url}/skills`);
  const tree = page.locator('.skill-tree');
  const editor = page.locator('#file-editor');
  await expect(editor).toHaveValue('\n# Review');
  const fileRequests = () => requests.filter(request => request.includes('/review/file'));
  const before = fileRequests();
  await expect(tree.locator('.skill-files > li > button .skill-name')).toHaveText(['SKILL.md', 'references', 'notes.txt']);
  const folder = tree.locator('[data-path="references"]');
  const current = tree.locator('[data-path="SKILL.md"]');
  const column = (row: typeof folder) => row.locator('.skill-name').evaluate(el => el.getBoundingClientRect().left);
  assert.equal(await column(folder), await column(current));
  await editor.fill('\n# Draft');
  await folder.press('Enter');
  await expect(folder).toBeFocused();
  const nested = tree.locator('[data-path="references/local"]');
  await nested.press('Space');
  const leaf = tree.locator('button').filter({ hasText: longName });
  await expect(leaf).toHaveAttribute('title', 'references/local/' + longName);
  assert.ok(await column(leaf) > await column(nested));
  assert.ok(await tree.evaluate(el => el.scrollWidth <= el.clientWidth));
  const root = tree.locator('.skill-root');
  await root.click();
  await expect(root).toHaveAttribute('aria-expanded', 'false');
  await expect(leaf).toHaveCount(0);
  await root.click();
  await expect(leaf).toBeVisible();
  await expect(current.locator('.file-dirty')).toBeVisible();
  await leaf.click();
  await expect(page.locator('.unsaved-dialog')).toBeVisible();
  await page.locator('[data-action="cancel-transition"]').click();
  await expect(editor).toHaveValue('\n# Draft');
  await expect(current).toHaveAttribute('aria-current', 'true');
  assert.deepEqual(fileRequests(), before);
});

test('Model filter survives dialog cancellation, refresh and detail navigation', async t => {
  const { page, requests, url } = await coreFixture(t);
  await page.goto(`${url}/models`);
  const filter = page.locator('[data-model-filter]');
  const open = page.locator('[data-model-action="open-add"]');
  const dialog = page.locator('[data-model-add-dialog]');
  const visible = page.locator('.model-catalog .catalog-row:visible');
  const query = '  ALPHA  ';
  const expectFiltered = async () => {
    await expect(filter).toHaveValue(query);
    await expect(visible).toHaveCount(1);
    await expect(visible).toContainText('Alpha');
    await expect(page.locator('[data-model-no-results]')).toBeHidden();
  };
  await filter.fill(query);
  await open.click();
  await dialog.locator('.desktop-dialog-footer [data-model-action="cancel-add"]').click();
  await expect(open).toBeFocused();
  await expectFiltered();
  await open.click();
  await dialog.locator('#model-id').fill('draft');
  await dialog.locator('.desktop-dialog-close').click();
  await expect(page.locator('[data-discard-choice="cancel"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog.locator('#model-id')).toHaveValue('draft');
  await dialog.locator('.desktop-dialog-close').click();
  await page.locator('[data-discard-choice="discard"]').click();
  await expect(open).toBeFocused();
  await expectFiltered();
  const read = page.locator('[data-model-action="read"]');
  await filter.fill('no-match');
  await read.click();
  await expect(read).toBeEnabled();
  await expect(read).toBeFocused();
  await expect(page.locator('[data-model-no-results]')).toBeVisible();
  await expect(visible).toHaveCount(0);
  await filter.fill(query);
  await visible.click({ position: { x: 12, y: 12 } });
  await expect(page).toHaveURL(`${url}/models/a`);
  const remove = page.locator('[data-model-action="delete"]');
  await remove.click();
  await expect(page.locator('[data-choice="cancel"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
  await page.locator('.breadcrumb a[data-nav]').click();
  await expectFiltered();
  await filter.fill('');
  await expect(visible).toHaveCount(2);
  assert.deepEqual(requests.filter(r => /^(POST|PATCH|PUT|DELETE) /.test(r)), []);
});

test('Runtime rows preserve explicit model save, cancellation and readiness checks', async t => {
  const extra = {
    'core/admin/runtime': {
      configured: true, agentImage: 'example', modelRef: 'first',
      model: { provider: 'openai-responses', id: 'alpha-demo', credentialAvailable: true },
    },
    'core/admin/runtime-defaults': { agentImage: 'example' },
    'core/admin/default-work': { configuration: { modelRef: 'first' } },
    'core/admin/skills': { skills: [] },
    'core/admin/packages': { packages: [] },
    'core/admin/models': { models: [
      { id: 'a', modelRef: 'first', api: 'openai-responses', name: 'Alpha', model: 'alpha-demo', enabled: true, credentialAvailable: true },
      { id: 'b', modelRef: 'second', api: 'anthropic-messages', name: 'Beta', model: 'beta-demo', enabled: true, credentialAvailable: true },
    ] },
    'core/admin/status': { ready: true },
    'core/health': { healthy: true },
  };
  const { page, requests, url } = await coreFixture(t, extra);
  const writes = () => requests.filter(r => /^(POST|PATCH|PUT|DELETE) /.test(r));
  const checks = () => requests.filter(r => r === 'GET core/admin/status').length;
  const edge = { position: { x: 12, y: 12 } };
  await page.goto(`${url}/models`);
  await page.locator('.model-default').click(edge);
  const trigger = page.locator('[data-action="edit-default-model"]');
  const row = page.locator('.core-setting-row').filter({ has: trigger });
  const select = page.locator('#modelRef');
  const submit = page.locator('#runtime-form button[type="submit"]');
  const cancel = page.locator('[data-action="cancel-runtime-edit"]');
  await expect(trigger).toBeEnabled();
  await row.click(edge);
  await expect(select).toBeFocused();
  await expect(trigger).toBeDisabled();
  await expect(submit).toBeDisabled();
  await cancel.click();
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await select.selectOption('second');
  await expect(submit).toBeEnabled();
  await row.click(edge);
  await expect(select).toHaveValue('second');
  await cancel.click();
  await page.locator('[data-discard-choice="cancel"]').click();
  await expect(select).toHaveValue('second');
  await cancel.click();
  await page.locator('[data-discard-choice="discard"]').click();
  await expect(trigger).toBeFocused();
  await expect(page.locator('[data-setting-default-model]')).toHaveText('Alpha');
  const before = checks();
  await page.locator('.core-setting-row:has([data-action="verify-runtime"])').click(edge);
  await expect.poll(checks).toBe(before + 1);
  await row.click(edge);
  await expect(select).toHaveValue('first');
  await select.selectOption('second');
  assert.deepEqual(writes(), []);
  extra['core/admin/default-work'].configuration.modelRef = 'second';
  const patch = page.waitForRequest(request => request.method() === 'PATCH');
  await submit.click();
  assert.deepEqual((await patch).postDataJSON(), { modelRef: 'second' });
  await expect(page.locator('[data-setting-default-model]')).toHaveText('Beta');
  await expect(select).toHaveCount(0);
  await expect(trigger).toBeEnabled();
  await page.locator('a[data-nav][href$="/defaults"]').click();
  const defaults = page.locator('.core-setting-rows:has([data-action="edit-defaults"])');
  await defaults.locator('.core-setting-row:has([data-setting-default-model])').click(edge);
  await expect(trigger).toBeEnabled();
  await expect(page.locator('[data-setting-default-model]')).toHaveText('Beta');
  assert.deepEqual(writes(), ['PATCH core/admin/default-work']);
});

test('Model status and removal only write on explicit confirmation', async t => {
  const model = {
    id: 'a', modelRef: 'first', api: 'openai-responses', name: 'Alpha', model: 'alpha-demo',
    enabled: true, credentialAvailable: true,
  };
  const models = [model];
  const { page, requests, url } = await coreFixture(t, { 'core/admin/models': { models } });
  const writes = () => requests.filter(r => /^(POST|PATCH|PUT|DELETE) /.test(r));
  await page.goto(`${url}/models/a`);
  const expected: string[] = [];
  for (const action of ['disable', 'enable', 'delete']) {
    const trigger = page.locator(`[data-model-action="${action}"]`);
    const prompt = page.getByRole('alertdialog');
    await trigger.click();
    await expect(prompt.locator('[data-choice="cancel"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(trigger).toBeFocused();
    assert.deepEqual(writes(), expected);
    await trigger.press('Enter');
    await expect(prompt).toContainText('Alpha');
    if (action === 'delete') models.pop();
    else model.enabled = action === 'enable';
    expected.push(action === 'delete' ? 'DELETE core/admin/models/a' : `POST core/admin/models/a/${action}`);
    await prompt.locator('[data-choice="confirm"]').click();
    await expect(trigger).toHaveCount(0);
    await expect(prompt).toHaveCount(0);
    assert.deepEqual(writes(), expected);
  }
});
