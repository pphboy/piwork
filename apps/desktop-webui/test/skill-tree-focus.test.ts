import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { expect } from '@playwright/test';
import { base, browser, deferred, editorReadReply, fixture } from './feedback-fixture.js';
import { openWorkSettings, requiresNavigation } from './work-navigation.js';

test('Work Skill tree retains focus and draft paths through read locks, removal and undo', requiresNavigation('Settings'), async t => {
  const { page, requests } = await fixture(t, request => {
    if (request.path.endsWith('/configuration/editor/read')) return editorReadReply(JSON.parse(request.body), '# Original');
  });
  await openWorkSettings(page);
  const root = page.locator('[data-action="settings-skill"][data-skill="saved"]');
  const folder = page.locator('[data-action="settings-folder"][data-path="references"]');
  const note = page.locator('[data-action="settings-file"][data-path="references/note.txt"]');
  const manifest = page.locator('[data-action="settings-file"][data-path="SKILL.md"]');
  const editor = page.locator('#skill-file-editor');
  await expect(editor).toHaveValue('# Original');
  await root.click();
  await expect(root).toHaveAttribute('aria-expanded', 'false');
  await expect(root).toBeFocused();
  await root.press('Enter');
  await expect(root).toBeFocused();
  await folder.click();
  await expect(folder).toBeFocused();
  await note.press('Enter');
  await expect(editor).toHaveValue('support');
  await expect(note).toBeFocused();
  const refresh = page.locator('[data-action="refresh-config"]');
  await refresh.press('Enter');
  await expect(refresh).toBeFocused();
  await expect(note).toHaveAttribute('aria-current', 'true');
  await expect(editor).toHaveValue('support');
  await manifest.click();
  await expect(manifest).toBeFocused();
  await note.click();
  await expect(note).toBeFocused();
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await editor.fill('unsaved note');
  const reads = () => requests.filter(request => request.path.endsWith('/configuration/editor/read')).length;
  const before = reads();
  await page.locator('#settings-skill-actions').click();
  await page.locator('[data-action="remove-skill"]').click();
  const undo = page.locator('[data-action="undo-remove-skill"]');
  await expect(undo).toBeFocused();
  await undo.press('Enter');
  await expect(root).toBeFocused();
  await expect(note).toHaveAttribute('aria-current', 'true');
  await expect(editor).toHaveValue('unsaved note');
  assert.equal(reads(), before);
  assert.equal(requests.filter(request => request.method === 'PATCH' || request.method === 'DELETE').length, 0);
});

test('Work late Skill reads respect search focus and do not enable non-text files', requiresNavigation('Settings'), async t => {
  const pending = deferred();
  const { page } = await fixture(t, async request => {
    if (!request.path.endsWith('/configuration/editor/read')) return;
    const body = JSON.parse(request.body);
    if (body.files?.[0]?.path === 'references/note.txt') await pending.promise;
    const reply = editorReadReply(body, '# Original');
    reply.json.skillFiles.push({ path: 'asset.png', size: 25, editable: false, reason: null });
    return reply;
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-folder"][data-path="references"]').click();
  const search = page.locator('#settings-skill-search');
  const note = page.locator('[data-action="settings-file"][data-path="references/note.txt"]');
  try {
    await note.click();
    await expect(note).toBeDisabled();
    await search.focus();
  } finally {
    pending.resolve();
  }
  await expect(page.locator('#skill-file-editor')).toHaveValue('support');
  await expect(search).toBeFocused();
  await expect(page.locator('[data-action="settings-file"][data-path="asset.png"]')).toBeDisabled();
});

// Reuse the compiled desktop fixture, with the hosted entry and a synthetic Core transport.
async function library(t: TestContext) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  const held = deferred();
  const requests: string[] = [];
  let names = ['alpha', 'beta'];
  await page.route(base + '/', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('<head>', '<head><meta name="piwork-mode" content="hosted">');
    await route.fulfill({ response, body });
  });
  await page.route('**/_desktop/api/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice('/_desktop/api/'.length);
    const method = route.request().method();
    requests.push(method + ' ' + path);
    const user = { id: 'owner', account: 'owner', role: 'admin' };
    const payload: Record<string, unknown> = {
      session: { state: 'authenticated', generation: 1, csrf: 'fixture', user, coreUrl: 'http://127.0.0.1:17871' },
      preferences: { coreUrl: null }, works: { works: [] }, 'known-operations': { operations: [] },
      'core/session': { authenticated: true, user, csrfToken: 'fixture' }, 'core/availability': { reachable: true },
      'core/admin/skills': { skills: names.map(name => ({ name, enabled: true, files: 3 })) },
      'core/admin/packages': { packages: [] },
      'core/admin/default-work': { configuration: { skills: [], packages: [], agentsMd: '' } },
    };
    if (path.endsWith('/files')) {
      payload[path] = { files: ['SKILL.md', 'docs/a.md', 'docs/b.md'].map(path => ({ path, size: 10 })) };
    } else if (path.endsWith('/file')) {
      const file = url.searchParams.get('path');
      if (file === 'docs/b.md') await held.promise;
      payload[path] = { path: file, content: '# ' + file, version: '1' };
    } else if (method === 'DELETE') names = names.filter(name => !path.endsWith('/' + name));
    await route.fulfill({ json: payload[path] ?? {} });
  });
  await page.goto(base + '/#/core/skills');
  await expect(page.locator('#file-editor')).toHaveValue('# SKILL.md');
  return { page, requests, held };
}

test('Library keeps the clicked file, returns to a dirty editor on cancellation and honors subsequent focus', async t => {
  const { page, requests, held } = await library(t);
  const folder = page.locator('[data-action="library-folder"]');
  const first = page.locator('[data-action="library-open-file"][data-path="docs/a.md"]');
  const second = page.locator('[data-action="library-open-file"][data-path="docs/b.md"]');
  const editor = page.locator('#file-editor');
  await folder.click();
  await expect(folder).toBeFocused();
  await first.press('Enter');
  await expect(editor).toHaveValue('# docs/a.md');
  await expect(first).toBeFocused();
  await editor.fill('# draft');
  await second.click();
  await expect(page.locator('[data-action="cancel-transition"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue('# draft');
  await expect(first).toHaveAttribute('aria-current', 'true');
  await second.click();
  await page.locator('[data-action="cancel-transition"]').click();
  await expect(editor).toBeFocused();
  const search = page.locator('#catalog-search');
  try {
    await second.click();
    await page.locator('[data-action="discard-transition"]').click();
    await expect(second).toBeFocused();
    await expect(editor).toHaveCount(0);
    await search.focus();
  } finally {
    held.resolve();
  }
  await expect(editor).toHaveValue('# docs/b.md');
  await expect(search).toBeFocused();
  assert.equal(requests.filter(request => request.startsWith('PUT ')).length, 0);
});

test('Library menus follow their own row through filtering, selection and deletion', async t => {
  const { page, requests } = await library(t);
  const search = page.locator('#catalog-search');
  const beta = page.locator('[data-action="library-select"][data-name="beta"]');
  const trigger = page.locator('[data-action="catalog-more"][data-name="beta"]');
  await search.fill('beta');
  await expect(trigger).toBeVisible();
  await trigger.click();
  await page.locator('[data-action="library-info"]').click();
  await expect(page.locator('#dialog-title')).toContainText('beta');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await beta.click();
  await expect(beta).toHaveAttribute('aria-current', 'true');
  await expect(beta).toBeFocused();
  await trigger.click();
  await page.locator('[data-action="library-remove"]').click();
  await page.locator('#confirm-name').fill('beta');
  await page.locator('#dialog-submit').click();
  await expect(beta).toHaveCount(0);
  await expect(page.locator('[data-action="library-select"][data-name="alpha"]')).toBeFocused();
  await expect(page.locator('#file-editor')).toHaveValue('# SKILL.md');
  await page.locator('[data-action="catalog-more"][data-name="alpha"]').click();
  await page.locator('[data-action="library-remove"]').click();
  await page.locator('#confirm-name').fill('alpha');
  await page.locator('#dialog-submit').click();
  await expect(search).toBeFocused();
  await expect(page.locator('[data-action="library-select"]')).toHaveCount(0);
  assert.deepEqual(requests.filter(request => request.startsWith('DELETE ')), ['DELETE core/admin/skills/beta', 'DELETE core/admin/skills/alpha']);
});
