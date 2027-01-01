import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

// Runs the built browser bundle against synthetic transport; PIWORK_DEFAULTS_ORIGIN
// optionally loads JS/CSS assets from a running Go host (API and HTML stay synthetic).
test('Core defaults autosave sends only edited fields and preserves explicit imports', async t => {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url || '/', 'http://localhost').pathname;
    if (process.env.PIWORK_DEFAULTS_ORIGIN && (path.startsWith('/desktop/browser/') || path === '/style.css')) {
      const upstream = await fetch(process.env.PIWORK_DEFAULTS_ORIGIN + path);
      res.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') || 'application/octet-stream' });
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    }
    const asset = path.startsWith('/desktop/browser/') ? '../browser/' + path.slice('/desktop/browser/'.length)
      : path.endsWith('.css') ? '../public/' + path.split('/').pop()
      : path === '/desktop/piwork-logo.svg' ? '../public/piwork-logo.svg' : '../public/index.html';
    try {
      const data = await readFile(new URL(asset, import.meta.url));
      res.setHeader('content-type', asset.endsWith('.js') ? 'text/javascript' : asset.endsWith('.css') ? 'text/css' : asset.endsWith('.svg') ? 'image/svg+xml' : 'text/html');
      res.end(asset.endsWith('.html') ? data.toString().replace('<head>', '<head><meta name="piwork-mode" content="hosted">') : data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const address = server.address(); assert(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const browser = await chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN ? { executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { channel: 'chromium' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  let configuration: Record<string, unknown> | null = { skills: [], packages: [], agentsMd: '' };
  const writes: Record<string, unknown>[] = [];
  const requests: string[] = [];
  let failure: 'known' | 'unknown' | 'skill-conflict' | 'package-missing' | undefined;
  await page.route('**/_desktop/api/**', async route => {
    const path = new URL(route.request().url()).pathname.slice('/_desktop/api/'.length);
    const method = route.request().method();
    if (path === 'core/admin/default-work') requests.push(method);
    if (path === 'core/admin/default-work' && method === 'PATCH') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      writes.push(body);
      if (failure === 'known') { failure = undefined; return route.fulfill({ status: 400, json: { code: 'INVALID_REQUEST' } }); }
      if (failure === 'unknown') { failure = undefined; return route.abort('failed'); }
      if (failure === 'skill-conflict') { failure = undefined; return route.fulfill({ status: 409, json: { code: 'CONFLICT', message: 'skills' } }); }
      if (failure === 'package-missing') { failure = undefined; return route.fulfill({ status: 404, json: { code: 'PI_PACKAGE_NOT_FOUND', message: 'packages' } }); }
      configuration = { ...configuration, ...body };
    }
    const session = { state: 'authenticated', generation: 1, csrf: 'fixture', user: { id: 'owner', account: 'owner', role: 'admin' }, coreUrl: 'http://127.0.0.1:17871' };
    const payload: Record<string, unknown> = {
      session, preferences: { coreUrl: null }, status: { health: { available: true }, readiness: { available: true, value: { state: 'READY', ready: true } }, service: { available: true }, files: { available: true } },
      works: { works: [] }, 'known-operations': { operations: [] },
      'core/session': { authenticated: true, user: { id: 'owner', account: 'owner' }, csrfToken: 'fixture' }, 'core/availability': { reachable: true }, 'core/admin/default-work': { configuration },
      'core/admin/skills': { skills: [{ name: 'alpha', enabled: true }, { name: 'beta', enabled: true }] },
      'core/admin/packages': { packages: [{ name: 'one', enabled: true }, { name: 'two', enabled: true }] },
      'core/admin/models': { models: [] },
    };
    await route.fulfill({ json: payload[path] ?? {} });
  });
  await page.goto(origin + '/#/core/defaults');
  const settings = page.locator('#core-settings-slot');
  const editSkills = settings.locator('[data-action="edit-defaults"][data-section="skills"]');
  await expect(editSkills).toBeVisible().catch(async (error: unknown) => {
    throw new Error(`Core defaults fixture did not render: ${await page.locator('body').innerText()}`, { cause: error });
  });
  const skillRow = settings.getByTestId('default-summary-skills');
  await expect(skillRow.locator('button, a, [tabindex]')).toHaveCount(1);
  await skillRow.click({ position: { x: 12, y: 12 } });
  await expect(editSkills).toHaveAttribute('aria-expanded', 'true');
  await expect(settings.locator('[data-default-skill="alpha"]')).toBeFocused();
  await editSkills.press('Space');
  await expect(editSkills).toHaveAttribute('aria-expanded', 'false');
  await expect(editSkills).toBeFocused();
  await editSkills.press('Enter');
  await expect(editSkills).toHaveAttribute('aria-expanded', 'true');
  assert.equal(writes.length, 0);
  await settings.locator('[data-default-skill="alpha"]').check();
  await expect.poll(() => writes.length).toBe(1);
  assert.deepEqual(writes[0], { skills: ['alpha'] });
  await settings.locator('[data-default-skill="beta"]').check();
  await expect.poll(() => writes.length).toBe(2);
  assert.deepEqual(writes[1], { skills: ['alpha', 'beta'] });
  await settings.locator('[data-action="move-skill"][data-name="beta"][data-direction="up"]').click();
  await expect.poll(() => writes.length).toBe(3);
  assert.deepEqual(writes[2], { skills: ['beta', 'alpha'] });
  await settings.getByTestId('default-summary-packages').click({ position: { x: 12, y: 12 } });
  await expect(editSkills).toHaveAttribute('aria-expanded', 'false');
  await expect(settings.locator('[data-default-package="one"]')).toBeFocused();
  await settings.locator('[data-default-package="one"]').check();
  await expect.poll(() => writes.length).toBe(4);
  assert.deepEqual(writes[3], { packages: ['one'] });
  await settings.locator('[data-default-package="two"]').check();
  await expect.poll(() => writes.length).toBe(5);
  await settings.locator('[data-action="move-package"][data-name="two"][data-direction="up"]').click();
  await expect.poll(() => writes.length).toBe(6);
  assert.deepEqual(writes[5], { packages: ['two', 'one'] });
  await settings.getByTestId('default-summary-agentsMd').click({ position: { x: 12, y: 12 } });
  const editor = settings.locator('#agentsMd');
  await expect(editor).toBeFocused();
  await editor.fill('first'); await editor.fill('first second');
  await expect.poll(() => writes.length).toBe(7);
  assert.deepEqual(writes[6], { agentsMd: 'first second' });
  await editor.dispatchEvent('compositionstart');
  await editor.fill('输入');
  await page.waitForTimeout(800);
  assert.equal(writes.length, 7, 'composition must not save before compositionend');
  await editor.dispatchEvent('compositionend');
  await expect.poll(() => writes.length).toBe(8);
  assert.deepEqual(writes[7], { agentsMd: '输入' });
  await expect(settings.locator('[data-save-mode="auto"]')).toBeVisible();
  const chooseFile = page.waitForEvent('filechooser');
  await settings.locator('[data-action="import-default-agents"]').press('Enter');
  await (await chooseFile).setFiles({ name: 'AGENTS.md', mimeType: 'text/markdown', buffer: Buffer.from('\nimported') });
  await expect(editor).toHaveValue('\nimported');
  await expect(settings.locator('[data-save-mode="manual"]')).toBeVisible();
  await page.waitForTimeout(900);
  assert.equal(writes.length, 8, 'import is an explicit draft, not an automatic write');
  await editor.press('Control+End');
  await editor.pressSequentially(' and edited');
  await page.waitForTimeout(900);
  assert.equal(writes.length, 8, 'editing an imported draft must remain explicit');
  await settings.locator('[data-action="save-defaults"]').click();
  await expect.poll(() => writes.length).toBe(9);
  assert.deepEqual(writes[8], { agentsMd: '\nimported and edited' });
  await expect.poll(() => configuration?.agentsMd).toBe('\nimported and edited');
  await expect(settings.locator('[data-save-mode="auto"]')).toBeVisible();
  await expect(settings.locator('[data-action="save-defaults"]')).toBeDisabled();
  await expect(editor).toBeEditable();
  await page.waitForTimeout(800);

  failure = 'known';
  await editor.fill('known failure');
  await expect.poll(() => writes.length).toBe(10);
  assert.deepEqual(writes[9], { agentsMd: 'known failure' });
  await expect(editor).toHaveValue('known failure');
  await page.waitForTimeout(800);
  assert.equal(writes.length, 10, 'known failure does not silently retry');
  await settings.locator('[data-action="save-defaults"]').click();
  await expect.poll(() => writes.length).toBe(11);
  assert.deepEqual(writes[10], { agentsMd: 'known failure' });
  await expect.poll(() => configuration?.agentsMd).toBe('known failure');
  await expect(settings.locator('[data-action="save-defaults"]')).toBeDisabled();
  await expect(editor).toBeEditable();
  await page.waitForTimeout(800);

  failure = 'unknown';
  await editor.fill('unknown failure');
  await expect.poll(() => writes.length).toBe(12);
  assert.deepEqual(writes[11], { agentsMd: 'unknown failure' });
  await expect(editor).toHaveValue('unknown failure');
  const beforeRead = requests.length;
  await settings.locator('[data-action="readback"]').click();
  await expect.poll(() => requests.slice(beforeRead)).toContain('GET');
  await expect(editor).toHaveValue('unknown failure');
  await page.waitForTimeout(800);
  assert.equal(writes.length, 12, 'unknown outcome requires readback, never a repeated PATCH');
  // Return to the confirmed value before exercising the byte limit and clearing it.
  await editor.fill('known failure');
  await page.waitForTimeout(800);
  assert.equal(writes.length, 12);
  await editor.fill('界'.repeat(87382)); // 262146 UTF-8 bytes, two over 256 KiB.
  await page.waitForTimeout(900);
  assert.equal(writes.length, 12, 'oversized direct edits must not reach PATCH');
  await expect(editor).toHaveValue('界'.repeat(87382));
  await editor.fill('');
  await expect.poll(() => writes.length).toBe(13);
  assert.deepEqual(writes[12], { agentsMd: '' });
  await expect.poll(() => configuration?.agentsMd).toBe('');

  // A catalog entry can disappear between rendering and Core's transactional validation.
  await editSkills.click();
  failure = 'skill-conflict';
  await settings.locator('[data-default-skill="alpha"]').uncheck();
  await expect.poll(() => writes.length).toBe(14);
  assert.deepEqual(writes[13], { skills: ['beta'] });
  await expect(settings.locator('[data-default-skill="alpha"]')).not.toBeChecked();
  await page.waitForTimeout(800);
  assert.equal(writes.length, 14, 'conflict retains draft without automatic retry');
  await settings.locator('[data-action="save-defaults"]').click();
  await expect.poll(() => writes.length).toBe(15);
  assert.deepEqual(writes[14], { skills: ['beta'] });
  await expect(settings.locator('[data-action="save-defaults"]')).toBeDisabled();

  const editPackages = settings.locator('[data-action="edit-defaults"][data-section="packages"]');
  await editPackages.press('Enter');
  await expect(settings.locator('[data-default-package="one"]')).toBeChecked();
  failure = 'package-missing';
  await settings.locator('[data-default-package="one"]').uncheck();
  await expect.poll(() => writes.length).toBe(16);
  assert.deepEqual(writes[15], { packages: ['two'] });
  await expect(settings.locator('[data-default-package="one"]')).not.toBeChecked();
  await page.waitForTimeout(800);
  assert.equal(writes.length, 16, 'missing package retains draft without automatic retry');
  await settings.locator('[data-action="save-defaults"]').click();
  await expect.poll(() => writes.length).toBe(17);
  assert.deepEqual(writes[16], { packages: ['two'] });

  configuration = null;
  await page.reload();
  await expect(settings.locator('[data-action="edit-defaults"]')).toHaveCount(0);
  await expect(settings.locator('a[href*="runtime"]').first()).toBeVisible();
  assert.equal(writes.length, 17, 'initialization gate sends no PATCH');
});
