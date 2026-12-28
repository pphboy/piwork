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
    let agentsMd = '';
    let releaseWrite!: () => void;
    const writeResponse = new Promise<void>(resolve => { releaseWrite = resolve; });
    t.after(() => releaseWrite());
    await page.route('**/_desktop/api/**', async route => {
      const path = new URL(route.request().url()).pathname.slice('/_desktop/api/'.length);
      const method = route.request().method();
      requests.push(`${method} ${path}`);
      if (method === 'PATCH' && path === 'core/admin/default-work') {
        await writeResponse;
        agentsMd = route.request().postDataJSON().agentsMd;
      }
      const session = { state: 'authenticated', generation: 1, csrf: 'fixture', user: { id: 'owner', account: 'owner', role: mode === 'hosted-admin' ? 'admin' : 'user' }, coreUrl: 'http://127.0.0.1:17871' };
      const work = { id: 'work-source', name: 'Source Work', observedState: 'ready', desiredState: 'running' };
      const payload: Record<string, unknown> = {
        session, preferences: { coreUrl: null }, status: { health: { available: true }, readiness: { available: true, value: { state: blocked ? 'NOT_READY' : 'READY', ready: !blocked } }, service: { available: true }, files: { available: true } },
        works: { works: [work] }, 'known-operations': { operations: [] },
        'works/work-source': work, 'works/work-source/services': { services: [] }, 'works/work-source/sessions': { sessions: [] },
        'works/work-source/configuration': { workId: 'work-source', desired: { skills: [], packages: [], agentsMd: '' }, pendingApply: false }, 'works/work-source/packages': { packages: [] },
        'works/work-source/models': { models: [], defaultModel: { modelRef: null, label: 'Fixture', provider: 'fixture', model: 'one' } },
        'core/session': { authenticated: true, user: { id: 'owner', account: 'owner' }, csrfToken: 'fixture' }, 'core/availability': { reachable: true },
        'core/admin/runtime': { runtime: {} }, 'core/admin/models': { models: [] },
        'core/admin/default-work': { configuration: { skills: [], packages: [], agentsMd } },
        'core/admin/skills': { skills: [] }, 'core/admin/packages': { packages: [] },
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
      await search.fill('settings');
      const list = page.getByRole('listbox', { name: 'Commands' });
      const workOption = list.getByRole('group', { name: 'Current Work · Source Work' }).getByRole('option', { name: 'Settings', exact: true });
      const globalOption = list.getByRole('group', { name: 'Global', exact: true }).getByRole('option', { name: 'Core Settings', exact: true });
      await expect(workOption).toHaveAttribute('aria-selected', 'true');
      await expect(workOption.locator('svg')).toHaveCount(1);
      await search.press('ArrowDown');
      await expect(globalOption).toHaveAttribute('aria-selected', 'true');
      await expect(search).toHaveAttribute('aria-activedescendant', (await globalOption.getAttribute('id'))!);
      await search.evaluate(input => {
        input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }));
        input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      });
      await expect(search).toBeFocused();
      await expect(page).toHaveURL(source);
      await search.press('Escape');
      await expect(composer).toBeFocused();
      await expect(composer).toHaveValue('draft stays with the source Work');
      const openFromWork = async () => {
        await page.keyboard.press('Control+k');
        await search.fill('core settings');
        await command.click();
        await expect(workbench).toBeVisible();
      };
      const nav = page.locator('#desktop-sidebar-slot');
      const workbench = nav.locator('[data-settings-return]');
      const brand = page.locator('.desktop-sidebar-head').getByRole('link', { name: 'Piwork — Back to Works' });
      const discard = page.getByRole('alertdialog').filter({ has: page.locator('[data-discard-choice="discard"]') });
      const save = page.locator('[data-action="save-defaults"]');
      const editor = page.locator('#agentsMd');
      const writeRequests = () => requests.filter(request => /^(POST|PUT|PATCH|DELETE) /.test(request));
      const editImportedDefaults = async (draft: string) => {
        await nav.getByRole('link', { name: 'New Work defaults' }).click();
        await page.locator('[data-action="edit-defaults"][data-section="agentsMd"]').click();
        await page.locator('#agents-file').setInputFiles({ name: 'AGENTS.md', mimeType: 'text/markdown', buffer: Buffer.from(draft) });
        await expect(editor).toHaveValue(draft);
      };

      await openFromWork();
      const settingsLogos = page.locator('img[src="/desktop/piwork-logo.svg"]:visible');
      await expect(settingsLogos).toHaveCount(1);
      await expect(brand.locator('img')).toBeVisible();
      const collapse = page.locator('#desktop-sidebar [data-shell-toggle]');
      const expand = page.locator('#desktop-canvas [data-shell-toggle]');
      await collapse.click();
      await expect(settingsLogos).toHaveCount(0);
      await expect(expand).toBeFocused();
      await expand.click();
      await expect(settingsLogos).toHaveCount(1);
      await expect(collapse).toBeFocused();
      const categories = await nav.locator('a[data-nav]').allTextContents();
      assert.deepEqual(categories.map(name => name.trim()), ['Runtime', 'Model library', 'Library', 'New Work defaults']);
      await editImportedDefaults('Unwritten settings draft');
      const firstDefaults = page.url();
      await brand.press('Enter');
      await expect(discard).toBeVisible();
      await discard.locator('[data-discard-choice="cancel"]').click();
      await expect(brand).toBeFocused();
      await expect(page).toHaveURL(firstDefaults);
      await expect(editor).toHaveValue('Unwritten settings draft');
      assert.deepEqual(writeRequests(), []);

      await workbench.click();
      await discard.locator('[data-discard-choice="discard"]').click();
      await expect(page).toHaveURL(source);
      await expect(composer).toHaveValue('draft stays with the source Work');
      assert.deepEqual(writeRequests(), []);

      await openFromWork();
      await editImportedDefaults('Explicitly saved draft');
      const secondDefaults = page.url();
      await expect(save).toBeEnabled();
      await save.click();
      await expect.poll(writeRequests).toEqual(['PATCH core/admin/default-work']);
      await expect(save).toHaveAttribute('aria-busy', 'true');
      await brand.locator('img').click();
      await expect(page).toHaveURL(secondDefaults);
      await expect(discard).toHaveCount(0);
      await expect(editor).toHaveValue('Explicitly saved draft');
      assert.deepEqual(writeRequests(), ['PATCH core/admin/default-work']);
      releaseWrite();
      await expect(page.locator('#dirty-label[role="status"]')).toHaveText('No unsaved changes');
      await expect(save).not.toHaveAttribute('aria-busy', 'true');
      await expect(save).toBeDisabled();
      await expect(editor).toHaveValue('Explicitly saved draft');
      assert.equal(agentsMd, 'Explicitly saved draft');
      await page.locator('#agents-file').setInputFiles({ name: 'replacement.md', mimeType: 'text/markdown', buffer: Buffer.from('Discard through brand') });
      await expect(editor).toHaveValue('Discard through brand');
      await brand.getByText('Piwork', { exact: true }).click();
      await expect(discard).toBeVisible();
      await expect(page).toHaveURL(secondDefaults);
      await discard.locator('[data-discard-choice="discard"]').click();
      await expect(page).toHaveURL(origin + '/#/works');
      await expect(page.locator('.works-page')).toBeVisible();
      assert.deepEqual(writeRequests(), ['PATCH core/admin/default-work']);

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
