import { requiresNavigation, openWorkSettings, backToWorks } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect, type Page } from '@playwright/test';
import { fixture, addSkillFromCatalog, button, deferred, api, editorReadReply } from './feedback-fixture.js';
import { mkdir } from 'node:fs/promises';

// Exercise the gap between typing and the idle save independent of browser speed.
async function pauseSettingsAutoSave(page: Page) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
}

test('D20 adding a Skill saves only the new name and preserves other drafts', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('keep this draft');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await addSkillFromCatalog(page, 'new');
  await expect
    .poll(() => requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length)
    .toBe(1);
  const patch = JSON.parse(requests.find(r => r.path === 'works/work-1/configuration/editor')!.body);
  assert.deepEqual(patch, { addSkills: ['new'] });
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep this draft');
  await expect(page.locator('[data-action="save-config"]')).toBeVisible();
  await page.clock.fastForward(1000);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  await expect(page.locator('#agents-editor')).toHaveValue('keep this draft');
  assert.deepEqual(requests.filter(r => r.method === 'PATCH').map(r => JSON.parse(r.body)), [
    { addSkills: ['new'] }, { agentsMd: 'keep this draft' },
  ]);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply')).length, 0);
});

test('D21 removing a Skill is a local draft with undo and no namespace deletion', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-skill"][data-skill="saved"]').click();
  await page.locator('.skill-menu > summary').click();
  await page.locator('[data-action="remove-skill"][data-id="saved"]').click();
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toHaveCount(0);
  await expect(page.locator('[data-action="undo-remove-skill"]')).toBeVisible();
  await page.locator('[data-action="undo-remove-skill"]').click();
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'DELETE' || r.path === 'works/work-1/configuration/editor').length, 0);
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 0);
});

test('D22 Skill menu keeps explicit target and Arrow/Home/End/Escape focus ownership', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-skill"][data-skill="saved"]').click();
  const summary = page.locator('.skill-menu > summary');
  await page.mouse.move(1, 1);
  const background = () => summary.evaluate(el => getComputedStyle(el, '::before').backgroundColor);
  const closed = await background();
  assert.equal(closed, 'rgba(0, 0, 0, 0)');
  assert.equal(await summary.evaluate(el => getComputedStyle(el).borderTopWidth), '0px');
  await summary.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-action="skill-detail"]')).toBeFocused();
  await page.mouse.move(1, 1);
  await page.waitForTimeout(180);
  assert.notEqual(await background(), closed);
  await page.keyboard.press('End');
  await expect(page.locator('[data-action="remove-skill"]')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.locator('[data-action="skill-detail"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(summary).toBeFocused();
  assert.equal(await page.locator('.skill-menu').evaluate((node: HTMLDetailsElement) => node.open), false);
  await page.waitForTimeout(180);
  assert.equal(await background(), closed);
  await summary.press('Enter');
  await expect(page.locator('[data-action="skill-detail"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal')).toBeVisible();
  await expect(page.locator('.skill-menu')).not.toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(summary).toBeFocused();
  assert.equal(requests.filter(r => r.method === 'PATCH' || r.method === 'DELETE').length, 0);
});

test('D23 Skill file tree keeps per-file drafts and blocks non-text files', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (Array.isArray(body.files)) return { json: { files: body.files.map((file: any) => ({ ...file, text: '# Review' })) } };
      return {
        json: {
          skillFiles: [
            { skillName: 'saved', path: 'SKILL.md', size: 8, editable: true, reason: null },
            { skillName: 'saved', path: 'asset.bin', size: 3, editable: false, reason: 'binary' },
          ],
          files: [],
        },
      };
    }
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH')
      return {
        json: {
          desired: { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' },
          pendingApply: true,
        },
      };
  });
  await openWorkSettings(page);
  await expect(page.locator('.skill-file-row[aria-current=true]')).toHaveAttribute('data-path', 'SKILL.md');
  await expect(page.locator('.skill-file-row[data-path="asset.bin"]')).toBeDisabled();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Review');
  await pauseSettingsAutoSave(page);
  await page.locator('#skill-file-editor').fill('# Changed');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Changed');
  await button(page, 'save-config').click();
  await expect
    .poll(() => requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length)
    .toBe(1);
  const patch = JSON.parse(requests.find(r => r.path === 'works/work-1/configuration/editor')!.body);
  assert.deepEqual(patch.skillFiles, [{ skillName: 'saved', path: 'SKILL.md', text: '# Changed' }]);
});

test('D24 adding a Skill shows one local wait and keeps the background draft', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => {
    release = done;
  });
  t.after(() => release());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH') {
      await gate;
      return {
        json: {
          desired: { skills: ['saved', 'new'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' },
          pendingApply: true,
        },
      };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('draft before add');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await addSkillFromCatalog(page, 'new');
  const dialog = page.locator('#modal:modal');
  await expect(dialog.locator('[data-action="confirm-add-skill"]')).toHaveAttribute('aria-busy', 'true');
  await expect(dialog.getByRole('status').filter({ hasText: 'Adding Skill' })).toHaveCount(1);
  await expect(dialog.locator('.modal-head [data-action=close-modal]')).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await expect(dialog.locator('[data-action=choose-skill-directory]')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(1000);
  release();
  await expect
    .poll(() => requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length)
    .toBe(1);
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('draft before add');
  assert.deepEqual(JSON.parse(requests.find(r => r.path === 'works/work-1/configuration/editor')!.body), { addSkills: ['new'] });
  // The second PATCH deliberately receives the pre-edit snapshot.
  await page.clock.fastForward(1000);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unknown');
  await expect(page.locator('#agents-editor')).toHaveValue('draft before add');
  await expect(button(page, 'save-config')).toBeDisabled();
  await expect(button(page, 'apply-config')).toBeDisabled();
  await page.clock.fastForward(1500);
  assert.deepEqual(requests.filter(r => r.method === 'PATCH').map(r => JSON.parse(r.body)), [
    { addSkills: ['new'] }, { agentsMd: 'draft before add' },
  ]);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply')).length, 0);
});

test('D25 failed Skill add keeps every local draft and target', async t => {
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH')
      return { status: 400, json: { code: 'INVALID_CONFIGURATION', message: 'Skill could not be added', field: 'skills' } };
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('keep on failure');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await addSkillFromCatalog(page, 'new');
  await expect(page.locator('#modal')).toContainText('Skill could not be added');
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toHaveCount(0);
  await button(page, 'close-modal').click();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep on failure');
});

for (const [width, height] of [
  [1440, 680],
  [1280, 580],
] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`Settings Add Skill stays centered over a scrolled page at ${width}px in ${colorScheme}`, async t => {
      const { page } = await fixture(t, r =>
        r.path === 'skills'
          ? { json: { skills: Array.from({ length: 24 }, (_, i) => ({ name: `candidate-${i}` })) } }
          : undefined,
      );
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await openWorkSettings(page);
      await page.addStyleTag({ content: '.settings-page { min-height: 140vh; padding-top: 140px; }' });
      const launcher = page.locator('[data-action="open-add-skill"]:visible').first();
      await launcher.scrollIntoViewIfNeeded();
      const scroller = page.locator('#desktop-canvas');
      await scroller.evaluate(el => {
        el.scrollTop = 100;
      });
      const scroll = await scroller.evaluate(el => el.scrollTop);
      assert(scroll > 0);
      await launcher.click();
      const dialog = page.locator('#modal:modal');
      await expect(dialog).toBeVisible();
      const bounds = (await dialog.boundingBox())!;
      const footer = (await dialog.locator('.modal-footer').boundingBox())!;
      assert(Math.abs(bounds.x + bounds.width / 2 - width / 2) <= 1);
      assert(Math.abs(bounds.y + bounds.height / 2 - height / 2) <= 1);
      assert(footer.y + footer.height <= height);
      assert(await dialog.locator('.modal-body').evaluate(el => el.scrollHeight > el.clientHeight));
      assert.equal(await scroller.evaluate(el => el.scrollTop), scroll);
      await dialog.getByRole('button', { name: 'Cancel' }).focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      assert(await dialog.evaluate(el => el.contains(document.activeElement)));
      await page.keyboard.press('Escape');
      await expect(page.locator('#modal')).toHaveCount(0);
      await expect(launcher).toBeFocused();
      assert.equal(await scroller.evaluate(el => el.scrollTop), scroll);
    });

test('Settings Package Details stays anchored to the right on desktop resize', async t => {
  const { page } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  const launcher = page.locator('[data-action="package-detail"][data-id="pkg"]');
  await launcher.locator('strong').click();
  const dialog = page.locator('#modal');
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 580 });
    await expect(dialog).toHaveAttribute('aria-modal', 'false');
    assert.equal(await dialog.evaluate(el => el.matches(':modal')), false);
    const bounds = await dialog.boundingBox();
    assert.ok(bounds && Math.abs(bounds.x + bounds.width - width) < 2);
    assert.equal(await dialog.evaluate(el => getComputedStyle(el).borderRadius), '14px 0px 0px 14px');
    assert.ok(bounds.width < width);
  }
  const refresh = dialog.locator('[data-action="refresh-package-detail"]');
  await refresh.focus();
  await page.keyboard.press('Shift+Tab');
  assert(await dialog.evaluate(el => el.contains(document.activeElement)));
  await page.keyboard.press('Tab');
  await expect(refresh).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(launcher).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();
});

test('D26 the add dialog imports one local Skill directory without a Core catalog', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'skills') return { json: { skills: [] } };
    if (r.path === 'works/work-1/configuration/skills/import' && r.method === 'POST') {
      return {
        json: {
          workId: 'work-1',
          desired: { skills: ['saved', 'code-review'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' },
          active: null,
          pendingApply: true,
        },
      };
    }
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (body.skillName === 'code-review')
        return {
          json: {
            skillFiles: ['README.md', 'SKILL.md'].map(path => ({
              skillName: 'code-review',
              path,
              size: 8,
              editable: true,
              reason: null,
            })),
            files: [],
          },
        };
      return {
        json: {
          skillFiles: [],
          files: (body.files ?? []).map((file: any) => ({ ...file, text: file.path === 'README.md' ? '# Readme' : '# Review' })),
          desired: { skills: ['saved', 'code-review'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' },
          pendingApply: true,
        },
      };
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('[data-action="add-skill"][data-id]')).toHaveCount(0);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await expect(page.locator('#modal')).toContainText('No Core Skills are available');
  await expect(page.locator('#modal [data-action="choose-skill-directory"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/skills/import')).length, 0);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const files: [string, string][] = [
      ['code-review/README.md', '# Readme'],
      ['code-review/SKILL.md', '# Review'],
      ['code-review/references/checklist.md', 'check'],
    ];
    for (const [relative, text] of files) {
      const file = new File([text], relative.split('/').pop()!, { type: 'text/markdown' });
      Object.defineProperty(file, 'webkitRelativePath', { value: relative });
      transfer.items.add(file);
    }
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#modal')).toContainText('code-review · 3 files');
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect(page.locator('[data-action="settings-skill"][data-skill="code-review"]')).toBeVisible();
  await expect(page.locator('.skill-file-row[aria-current=true]')).toHaveAttribute('data-path', 'SKILL.md');
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Review');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  const upload = requests.find(r => r.path === 'works/work-1/configuration/skills/import')!;
  const raw = upload.bytes?.toString('utf8') || upload.body;
  assert.equal(upload.method, 'POST');
  assert.match(raw, /name="directoryName"/);
  assert.match(raw, /code-review/);
  assert.match(raw, /references%2Fchecklist\.md/);
});

test('D27 the add dialog submits the selected Core candidates together', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'skills') return { json: { skills: [{ name: 'saved' }, { name: 'new' }, { name: 'other' }] } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (body.skillName === 'new')
        return {
          json: { skillFiles: [{ skillName: 'new', path: 'SKILL.md', size: 7, editable: true, reason: null }], files: [] },
        };
      return { json: { skillFiles: [], files: (body.files ?? []).map((file: any) => ({ ...file, text: '# File' })) } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await expect(page.locator('#modal input[data-add-skill="new"]')).toBeFocused();
  await page.locator('#modal input[data-add-skill="new"]').check();
  await page.locator('#modal input[data-add-skill="other"]').check();
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toHaveText('Add 2 Skills');
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect
    .poll(() => requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length)
    .toBe(1);
  assert.deepEqual(JSON.parse(requests.find(r => r.path === 'works/work-1/configuration/editor')!.body), {
    addSkills: ['new', 'other'],
  });
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await expect(page.locator('[data-action="settings-skill"][data-skill="other"]')).toBeVisible();
});

test('D28 a rejected directory import keeps the dialog and its selection', async t => {
  let imports = 0;
  const { page } = await fixture(t, r => {
    if (r.path === 'skills') return { json: { skills: [] } };
    if (r.path === 'works/work-1/configuration/skills/import' && r.method === 'POST') {
      imports++;
      return { status: 409, json: { code: 'SKILL_ALREADY_EXISTS' } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const file = new File(['# Saved'], 'SKILL.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'saved/SKILL.md' });
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect(page.locator('#modal')).toBeVisible();
  await expect(page.locator('#modal')).toContainText('saved · 1 file');
  await expect(page.locator('#modal').getByText('Skill directory upload failed.', { exact: true })).toHaveCount(1);
  assert.equal(imports, 1);
  await page.locator('#modal [data-action="close-modal"]').first().click();
  assert.equal(imports, 1);
});

test('D29 an invalid local directory is rejected before any upload', async t => {
  const { page, requests } = await fixture(t, r => (r.path === 'skills' ? { json: { skills: [] } } : undefined));
  await openWorkSettings(page);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const file = new File(['note'], 'notes.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'code-review/notes.md' });
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#modal')).toContainText('must contain SKILL.md');
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toBeDisabled();
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/skills/import')).length, 0);
});

test('D30 a directory upload waits in place and keeps other drafts', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'skills') return { json: { skills: [] } };
    if (r.path === 'works/work-1/configuration/skills/import' && r.method === 'POST') {
      await gate.promise;
      return {
        json: {
          workId: 'work-1',
          desired: { skills: ['saved', 'code-review'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' },
          active: null,
          pendingApply: true,
        },
      };
    }
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (body.skillName === 'code-review')
        return {
          json: {
            skillFiles: [{ skillName: 'code-review', path: 'SKILL.md', size: 8, editable: true, reason: null }],
            files: [],
          },
        };
      return { json: { skillFiles: [], files: (body.files ?? []).map((file: any) => ({ ...file, text: '# Review' })) } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('keep during upload');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const file = new File(['# Review'], 'SKILL.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'code-review/SKILL.md' });
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toHaveAttribute('aria-busy', 'true');
  gate.resolve();
  await expect(page.locator('[data-action="settings-skill"][data-skill="code-review"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep during upload');
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/skills/import')).length, 1);
});

test('D31 an unknown directory upload stays unconfirmed when the current Skill name matches', async t => {
  let imports = 0;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'skills') return { json: { skills: [] } };
    if (r.path === 'works/work-1/configuration/skills/import' && r.method === 'POST') {
      imports++;
      return { abort: true };
    }
    if (imports && r.path === 'works/work-1/configuration/editor/read') {
      return {
        json: {
          workId: 'work-1',
          desired: { skills: ['saved', 'code-review'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' },
          active: null,
          pendingApply: true,
          skillFiles: [],
          files: [],
        },
      };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('keep my draft');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const file = new File(['# Review'], 'SKILL.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'code-review/SKILL.md' });
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect(page.locator('#modal')).toContainText('add result was not confirmed');
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toBeDisabled();
  assert.equal(await page.locator('[data-action="settings-skill"][data-skill="code-review"]').count(), 0);
  await page.keyboard.press('Escape');
  const checked = requests.length;
  await button(page, 'refresh-config').click();
  await expect(page.getByText('This Work has a Skill named code-review. This import is still unconfirmed.')).toBeVisible();
  await expect(page.locator('[data-action="settings-skill"][data-skill="code-review"]')).toBeVisible();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unknown');
  await expect(button(page, 'save-config')).toBeDisabled();
  await expect(page.locator('[data-action="open-add-skill"]').first()).toBeDisabled();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep my draft');
  assert.equal(imports, 1);
  const readbacks = requests.slice(checked).filter(r => r.path === 'works/work-1/configuration/editor/read');
  assert.deepEqual(
    readbacks.map(r => [r.method, JSON.parse(r.body)]),
    [['POST', { files: [] }]],
  );
});

test('D32 Work object search and the Skill tree stay separate from the catalog', async t => {
  const desired = { skills: ['saved', 'other'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' };
  const pendingRead = deferred();
  t.after(() => pendingRead.resolve());
  let failRead = true;
  const { page } = await fixture(t, async r => {
    if (r.path === 'works/work-1/configuration')
      return { json: { desired, active: desired, pendingApply: false, runtime: { state: 'ready' } } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (failRead && body.files?.some((file: { skillName: string }) => file.skillName === 'other')) {
        await pendingRead.promise;
        return { status: 503, json: { message: 'Could not read selected Skill file' } };
      }
      return {
        json: {
          skillFiles: [{ path: 'SKILL.md', size: 5, editable: true, reason: null }],
          files: (body.files ?? []).map((file: any) => ({ ...file, text: '# File' })),
        },
      };
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toBeVisible();
  await expect(page.locator('[data-action="settings-skill"][data-skill="other"]')).toBeVisible();
  await page.locator('#settings-skill-search').fill('oth');
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toBeHidden();
  await expect(page.locator('[data-action="settings-skill"][data-skill="other"]')).toBeVisible();
  await page.locator('#settings-skill-search').fill('zzz');
  await expect(page.locator('[data-skill-no-match]')).toBeVisible();
  await expect(page.locator('[data-skill-objects] [data-skill-name]')).toHaveCount(0);
  await expect(page.locator('[data-skill-objects]')).not.toContainText('No Skills in this Work');
  await page.locator('#settings-skill-search').fill('');
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toBeVisible();
  await page.locator('[data-action="settings-skill"][data-skill="other"]').click();
  await expect(page.locator('.settings-editor .skill-path > span').first()).toHaveText('other');
  await expect(page.locator('[data-file-read=loading]')).toBeVisible();
  await expect(page.locator('.settings-skills-empty')).toHaveCount(0);
  pendingRead.resolve();
  await expect(page.locator('[data-file-read=error]')).toContainText('Could not read selected Skill file');
  await expect(page.locator('#skill-file-editor')).toHaveCount(0);
  failRead = false;
  await page.locator('[data-file-read=error] [data-action=settings-file]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# File');
});

test('D33 an empty Work keeps a clickable add action and the dialog', async t => {
  const empty = { skills: [], packages: [], agentsMd: '' };
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration')
      return { json: { desired: empty, active: empty, pendingApply: false, runtime: { state: 'ready' } } };
    if (r.path === 'skills') return { json: { skills: [] } };
  });
  await openWorkSettings(page);
  await expect(page.locator('.empty [data-action="open-add-skill"]')).toBeVisible();
  await expect(page.locator('.empty')).toContainText('No Skills in this Work');
  await page.locator('.empty [data-action="open-add-skill"]').click();
  await expect(page.locator('#modal')).toContainText('No Core Skills are available');
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toBeDisabled();
});

for (const source of ['Core', 'npm', 'Git', 'Local directory', 'ZIP'] as const)
  for (const update of [false, true])
    test(`D16 ${source} ${update ? 'update' : 'install'} shows submission before original Operation`, async t => {
      const gate = deferred(),
        readback = deferred();
      t.after(async () => {
        gate.resolve();
        readback.resolve();
      });
      let accepted = false;
      const { page, requests } = await fixture(t, async r => {
        if (r.path === 'works/work-1/package-uploads') return { json: { uploadId: 'upload-original' } };
        if (r.path === `works/work-1/packages${update ? '/pkg/update' : ''}` && r.method === 'POST') {
          await gate.promise;
          accepted = true;
          return { json: { operationId: 'op-package', workId: 'work-1' } };
        }
        if (r.path === 'operations/op-package')
          return {
            json: {
              operationId: 'op-package',
              workId: 'work-1',
              kind: update ? 'pi-package-update' : 'pi-package-install',
              state: 'running',
            },
          };
        if (accepted && r.path === 'works/work-1/configuration') await readback.promise;
      });
      await openWorkSettings(page);
      await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
      await button(page, update ? 'update-package' : 'install-package').click();
      await page.locator('#install-type').selectOption(source);
      if (source !== 'Core') await expect(button(page, 'confirm-install')).toBeDisabled();
      if (source === 'npm' || source === 'Git')
        await page.locator('#install-source').fill(source === 'npm' ? 'pkg@1.0.0' : 'https://example.test/pkg.git');
      else if (source === 'ZIP')
        await page
          .locator('#package-zip-input')
          .setInputFiles({ name: 'pkg.zip', mimeType: 'application/zip', buffer: Buffer.from('original ZIP fixture bytes') });
      else if (source === 'Local directory')
        await page.evaluate(() => {
          const transfer = new DataTransfer();
          const file = new File(['{"name":"pkg"}'], 'package.json');
          Object.defineProperty(file, 'webkitRelativePath', { value: 'pkg/package.json' });
          transfer.items.add(file);
          const input = document.querySelector<HTMLInputElement>('#package-directory-input')!;
          input.files = transfer.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        });
      await button(page, 'confirm-install').click();
      await expect(button(page, 'confirm-install').locator('[role="status"]')).toContainText('Submitting package');
      await expect(button(page, 'confirm-install')).toBeDisabled();
      gate.resolve();
      await expect(page.locator('#modal')).toHaveCount(0);
      await expect(page.locator('.settings-page [data-action="operation"][data-id="op-package"]')).toBeVisible();
      assert.equal(
        requests.filter(r => r.path === `works/work-1/packages${update ? '/pkg/update' : ''}` && r.method === 'POST').length,
        1,
      );
      if (source === 'ZIP' || source === 'Local directory')
        assert.equal(requests.filter(r => r.path.endsWith('/package-uploads')).length, 1);
      else assert.equal(requests.filter(r => r.path.endsWith('/package-uploads')).length, 0);
      readback.resolve();
    });

for (const action of ['apply', 'remove-package'])
  test(`D14/D16 ${action} confirmation does not wait for configuration readback`, async t => {
    const gate = deferred(),
      read = deferred();
    t.after(async () => {
      gate.resolve();
      read.resolve();
    });
    let accepted = false;
    const endpoint =
      action === 'apply'
        ? 'works/work-1/configuration/apply'
        : action === 'skill-copy'
          ? 'works/work-1/configuration/skills'
          : 'works/work-1/packages/pkg';
    const { page, requests } = await fixture(t, async r => {
      if (r.path === endpoint && r.method !== 'GET') {
        await gate.promise;
        accepted = true;
        return { json: action === 'skill-copy' ? {} : { operationId: 'op-' + action, workId: 'work-1' } };
      }
      if (accepted && r.path === 'works/work-1/configuration') await read.promise;
      if (action === 'apply' && r.path === 'works/work-1/configuration')
        return {
          json: {
            desired: { skills: [], packages: [], agentsMd: 'saved', mcp: { servers: [] } },
            active: {},
            pendingApply: true,
            runtime: { state: 'ready' },
          },
        };
    });
    await openWorkSettings(page);
    let trigger = 'apply-config';
    if (action === 'skill-copy') {
      await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
      await button(page, 'core-skill-copy').click();
      trigger = 'confirm-core-skills';
    }
    if (action === 'remove-package') {
      await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
      await button(page, 'remove-package').click();
      trigger = 'confirm-remove-package';
    }
    await button(page, trigger).click();
    await expect(
      page
        .locator('[aria-busy="true"]')
        .filter({ has: page.locator('.pending-dots') })
        .filter({
          hasText: action === 'apply' ? 'Submitting Apply' : action === 'skill-copy' ? 'Copying Skill' : 'Removing package',
        })
        .first(),
    ).toBeVisible();
    gate.resolve();
    if (action === 'skill-copy') await expect(page.locator('body')).toContainText('Skill copy saved');
    else await expect(page.locator(`.settings-page [data-action="operation"][data-id="op-${action}"]`)).toBeVisible();
    assert.equal(requests.filter(r => r.path === endpoint && r.method !== 'GET').length, 1);
    read.resolve();
  });

for (const type of ['agents-input', 'create-agents-input'])
  test(`D15 ${type} shows local read and discards a replaced selection or a closed view`, requiresNavigation(type === 'create-agents-input' && 'Works'), async t => {
    const { page } = await fixture(t, () => undefined);
    if (type === 'create-agents-input') {
      await backToWorks(page);
      await button(page, 'new-work').click();
      await button(page, 'toggle-create-advanced').click();
    } else {
      await openWorkSettings(page);
      await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
    }
    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer;
      (window as any).releaseRead = () => {};
      File.prototype.arrayBuffer = function () {
        if (this.name === 'slow.txt')
          return new Promise<ArrayBuffer>(resolve => {
            (window as any).releaseRead = () => resolve(new TextEncoder().encode('stale file').buffer);
          });
        return read.call(this);
      };
    });
    await page.locator('#' + type).setInputFiles({ name: 'slow.txt', mimeType: 'text/plain', buffer: Buffer.from('old') });
    const launcher = button(page, type === 'agents-input' ? 'import-agents' : 'create-import-agents');
    await expect(launcher.locator('[role=status]')).toContainText('Reading selected file');
    const text = 'new file';
    await page.locator('#' + type).setInputFiles({ name: 'new.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
    await page.evaluate(() => (window as any).releaseRead());
    const field = type === 'create-agents-input' ? '#create-agents' : '#agents-editor';
    await expect(page.locator(field)).toHaveValue(text);
  });

test('first configuration failure remains retry-only despite the Work default config placeholder', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => {
    if (failed && r.path === 'works/work-1/configuration' && r.method === 'GET')
      return { status: 503, json: { message: 'Original configuration read unavailable' } };
  });
  await openWorkSettings(page);
  await expect(page.locator('.settings-page')).toContainText('Original configuration read unavailable');
  await expect(page.locator('.settings-page textarea')).toHaveCount(0);
  await expect(button(page, 'save-config')).toHaveCount(0);
  await expect(page.locator('.settings-page .feedback').filter({ hasText: 'Original configuration read unavailable' })).toHaveCount(1);
  failed = false;
  await button(page, 'refresh-config').click();
  await expect(page.locator('.settings-page')).not.toContainText('Original configuration read unavailable');
  assert.equal(requests.filter(r => r.path === 'works/work-1/configuration' && r.method === 'PUT').length, 0);
});

test('package metadata read recovery preserves the saved selection and unsaved config draft', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => {
    if (failed && r.path === 'works/work-1/packages')
      return { status: 503, json: { message: 'Original package metadata unavailable' } };
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('Retained original unsaved draft');
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  await expect(page.locator('.package-list')).toContainText('pkg');
  await expect(page.locator('.settings-page')).toContainText('Original package metadata unavailable');
  await expect(page.locator('.settings-page .feedback').filter({ hasText: 'Original package metadata unavailable' })).toHaveCount(1);
  const before = requests.filter(r => r.path === 'works/work-1/packages').length;
  failed = false;
  await button(page, 'refresh-packages').click();
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/packages').length).toBe(before + 1);
  await expect(page.locator('.settings-page .feedback').filter({ hasText: 'Original package metadata unavailable' })).toHaveCount(0);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('Retained original unsaved draft');
  assert.equal(requests.filter(r => r.method === 'PUT' || r.method === 'PATCH').length, 0);
});

test('Settings shows unsaved plus Core pending even with equal active JSON, independently of current file', async t => {
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration') return { json: { desired, active: desired, pendingApply: true } };
    if (r.path.endsWith('/configuration/editor/read')) return editorReadReply(JSON.parse(r.body), '# Original');
  });
  await openWorkSettings(page);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'pending');
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  assert.equal(
    requests.filter(
      r => r.path.endsWith('/editor/read') && JSON.parse(r.body).files?.some((file: any) => file.path === 'references/note.txt'),
    ).length,
    0,
  );
  const references = page.locator('[data-action="settings-folder"][data-path="references"]');
  const readCount = () => requests.filter(r => r.path.endsWith('/editor/read')).length;
  const beforeExpand = readCount();
  await references.press('Enter');
  await expect(references).toBeFocused();
  await expect(references).toHaveAttribute('aria-expanded', 'true');
  assert.equal(readCount(), beforeExpand);
  await page.locator('.skill-file-row[data-path="references/note.txt"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('support');
  await expect(page.locator('.skill-path span')).toHaveText(['saved', 'references', 'note.txt']);
  await button(page, 'apply-config').scrollIntoViewIfNeeded();
  await pauseSettingsAutoSave(page);
  await page.locator('#skill-file-editor').fill('support draft');
  await page.locator('.skill-file-row[data-path="SKILL.md"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await expect(page.locator('[data-file-state]')).toHaveAttribute('data-file-state', 'saved');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'pending');
  const apply = button(page, 'apply-config');
  await expect(apply).toBeDisabled();
  await expect(apply).toHaveAccessibleName(/apply/i);
  await expect(apply).not.toHaveAttribute('title');
  await expect(apply).toHaveAttribute('data-ui-tip', /save/i);
  await apply.hover({ force: true });
  await page.clock.fastForward(500);
  await expect(apply.locator('..')).toHaveAttribute('data-ui-tip-visible', '');
  await expect(apply).toBeDisabled();
  await expect(page.locator('[data-action="settings-skill"] .dirty-dot')).toHaveCount(1);
  await page.locator('.skill-file-row[data-path="references/note.txt"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('support draft');
  await references.press('Space');
  await expect(references).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#skill-file-editor')).toHaveValue('support draft');
  await references.press('Enter');
  await expect(page.locator('.skill-file-row[aria-current=true] .file-dirty')).toBeVisible();
});

for (const mode of ['matching-bytes', 'different-bytes', 'read-failed'] as const)
  test(`unknown Settings save reads original bytes without replay: ${mode}`, async t => {
    let saved = '# Original';
    const { page, requests } = await fixture(t, r => {
      if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
        if (mode === 'matching-bytes') saved = JSON.parse(r.body).skillFiles[0].text;
        return { abort: true };
      }
      // The overview and editor must agree about which write actually landed.
      const persisted = saved === '# Submitted';
      if (r.path.endsWith('/configuration')) return editorReadReply({}, saved, persisted);
      if (r.path.endsWith('/configuration/editor/read')) {
        const body = JSON.parse(r.body);
        if (mode === 'read-failed' && body.files && saved === '# check')
          return { status: 503, json: { code: 'RUNTIME_UNAVAILABLE', message: 'Original file read unavailable' } };
        return editorReadReply(body, saved, persisted);
      }
    });
    await openWorkSettings(page);
    await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
    await pauseSettingsAutoSave(page);
    await page.locator('#skill-file-editor').fill('# Submitted');
    await button(page, 'save-config').click();
    await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unknown');
    await page.locator('#skill-file-editor').fill('# Later draft');
    if (mode === 'read-failed') saved = '# check';
    await button(page, 'refresh-config').click();
    const lastRead = () => requests.filter(r => r.path.endsWith('/configuration/editor/read')).at(-1)!;
    await expect.poll(() => JSON.parse(lastRead().body).files).toEqual([{ skillName: 'saved', path: 'SKILL.md' }]);
    await expect(page.locator('#skill-file-editor')).toHaveValue('# Later draft');
    if (mode === 'matching-bytes') {
      await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
      await expect(button(page, 'save-config')).toBeEnabled();
      await expect(page.locator('.notice-unknown')).toHaveCount(0);
      await button(page, 'discard-config').click();
      await expect(page.locator('#skill-file-editor')).toHaveValue('# Submitted');
    } else {
      await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unknown');
      await expect(button(page, 'save-config')).toBeDisabled();
      await expect(button(page, 'apply-config')).toHaveCount(0);
    }
    assert.equal(requests.filter(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH').length, 1);
  });

test('a rejected manual save cancels its queued auto-save and waits for an explicit retry', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let reject = true;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH' && reject) {
      reject = false;
      await gate.promise;
      return { status: 400, json: { code: 'INVALID_REQUEST', message: 'Rejected instructions' } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  const editor = page.locator('#agents-editor');
  const status = page.locator('.settings-status');
  await editor.fill('manual edit');
  await button(page, 'save-config').click();
  await expect(status).toHaveAttribute('data-save-state', 'saving');
  await editor.fill('newer edit');
  gate.resolve();
  await expect(status).toHaveAttribute('data-save-state', 'unsaved');
  await expect(button(page, 'save-config')).toBeEnabled();
  await page.clock.fastForward(1500);
  await expect(editor).toHaveValue('newer edit');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  await button(page, 'save-config').click();
  await expect(status).toHaveAttribute('data-save-state', 'saved');
  assert.deepEqual(requests.filter(r => r.method === 'PATCH').map(r => JSON.parse(r.body)), [
    { agentsMd: 'manual edit' }, { agentsMd: 'newer edit' },
  ]);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply')).length, 0);
});

test('a malformed receipt leaves the old baseline intact and a matching recheck keeps later edits', async t => {
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'submitted' };
  let submitted = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      submitted = true;
      return { json: { desired: { ...desired, packages: [null] }, pendingApply: true } };
    }
    if (submitted && r.path.endsWith('/configuration/editor/read')) {
      return { json: { desired, pendingApply: true, files: [], skillFiles: [] } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  const editor = page.locator('#agents-editor');
  const status = page.locator('.settings-status');
  await editor.fill('submitted');
  await page.clock.fastForward(1000);
  await expect(status).toHaveAttribute('data-save-state', 'unknown');
  await expect(editor).toHaveValue('submitted');
  assert.equal(await api(page, "return adapter.getWork('work-1').config.agents"), 'saved agents');
  await editor.fill('later draft');
  await button(page, 'refresh-config').click();
  await expect(status).toHaveAttribute('data-save-state', 'unsaved');
  await page.clock.fastForward(1500);
  await expect(editor).toHaveValue('later draft');
  await expect(button(page, 'save-config')).toBeEnabled();
  await expect(button(page, 'apply-config')).toBeDisabled();
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply')).length, 0);
  await button(page, 'discard-config').click();
  await expect(editor).toHaveValue('submitted');
  await expect(button(page, 'apply-config')).toBeEnabled();
});

test('withdrawing a rejected file save retires its feedback while preserving unrelated drafts', async t => {
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/configuration/editor/read')) return editorReadReply(JSON.parse(r.body), '# Original');
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH')
      return { status: 400, json: { code: 'INVALID_CONFIGURATION', message: 'Rejected file edit' } };
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await pauseSettingsAutoSave(page);
  await page.locator('#skill-file-editor').fill('# Rejected');
  await button(page, 'save-config').click();
  await expect(page.locator('.settings-page')).toContainText('Rejected file edit');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('unrelated draft');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await page.locator('#skill-file-editor').fill('# Original');
  await expect(page.locator('[data-action-status]').filter({ hasText: 'Rejected file edit' })).toHaveCount(0);
  await expect(page.locator('.settings-page')).not.toContainText('Rejected file edit');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('unrelated draft');
});

for (const locale of ['en', 'zh-CN'])
  for (const width of [1440, 1280])
    test(`Settings compact states and menu remain stable at ${width}px ${locale}`, async t => {
      const { page } = await fixture(t, r => {
        if (r.path.endsWith('/configuration/editor/read')) return editorReadReply(JSON.parse(r.body), '# Original');
      });
      await page.setViewportSize({ width, height: 600 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(`import('/desktop/browser/locale.js').then(locale => locale.chooseLocale('${locale}'))`);
      await openWorkSettings(page);
      await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
      await expect(page.locator('.configuration-compact')).toHaveCount(1);
      await expect(page.locator('.configuration-state')).toHaveCount(0);
      await expect(page.locator('.settings-heading h1')).toHaveCount(1);
      await expect(page.locator('.settings-heading [data-action="back-work"]')).toHaveCount(0);
      await expect(page.locator('.settings-heading h1')).toHaveCSS('position', 'absolute');
      await page.locator('#desktop-sidebar [data-shell-toggle]').click();
      await expect(page.locator('.settings-heading h1')).toHaveCSS('position', 'static');
      await expect(page.locator('.settings-savebar')).toHaveCount(1);
      await expect(button(page, 'apply-config')).toHaveCount(0);
      await expect(button(page, 'save-config')).toHaveCount(0);
      await expect(button(page, 'discard-config')).toHaveCount(0);
      const tabs = page.locator('.settings-heading').getByRole('tablist');
      await expect(tabs.getByRole('tab')).toHaveCount(3);
      const skills = tabs.getByRole('tab', { name: 'Skills', exact: true });
      await expect(skills).toHaveAttribute('aria-selected', 'true');
      await skills.focus();
      await skills.press('ArrowRight');
      const packages = tabs.getByRole('tab', { name: 'Pi Packages', exact: true });
      await expect(packages).toBeFocused();
      await expect(skills).toHaveAttribute('aria-selected', 'true');
      await packages.press('Enter');
      await expect(packages).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.package-list')).toBeVisible();
      await tabs.getByRole('tab', { name: 'AGENTS.md', exact: true }).click();
      await expect(page.locator('#agents-editor')).toBeVisible();
      await skills.click();
      await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
      const search = page.locator('#settings-skill-search');
      await search.fill('not-an-installed-skill');
      await expect(page.locator('[data-skill-no-match]')).toBeVisible();
      await expect(page.locator('.settings-skills-empty')).toHaveCount(0);
      await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
      await search.fill('');
      await expect(page.locator('[data-skill-no-match]')).toHaveCount(0);
      await page.locator('#skill-file-editor').scrollIntoViewIfNeeded();
      const before = await page.locator('.settings-layout').evaluate(node => (node as HTMLElement).offsetTop);
      await pauseSettingsAutoSave(page);
      await page.locator('#skill-file-editor').fill('# Changed');
      const after = await page.locator('.settings-layout').evaluate(node => (node as HTMLElement).offsetTop);
      assert.equal(after, before, 'status change moved settings content');
      await page.locator('.skill-menu > summary').click();
      await expect(page.locator('.settings-menu-target')).toContainText('saved');
      await expect(page.locator('.settings-menu-target')).toContainText('Recovery Work');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const shots = process.env.PIWORK_TEST_SCREENSHOT_DIR;
      if (shots) {
        await mkdir(shots, { recursive: true });
        await page.screenshot({ path: `${shots}/settings-${width}-${locale}.png`, fullPage: true });
      }
    });

test('unknown Skill add checks only its original name and retains the AGENTS draft', async t => {
  let added = false;
  const desired = () => ({
    skills: added ? ['saved', 'new'] : ['saved'],
    packages: [{ name: 'pkg', enabled: true }],
    agentsMd: 'saved agents',
  });
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      added = true;
      return { abort: true };
    }
    if (r.path.endsWith('/configuration/editor/read'))
      return {
        json: { desired: desired(), active: { ...desired(), skills: ['saved'] }, pendingApply: added, files: [], skillFiles: [] },
      };
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('keep after unknown add');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await addSkillFromCatalog(page, 'new');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unknown');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  await button(page, 'refresh-config').click();
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'pending');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep after unknown add');
  const writes = requests.filter(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH');
  assert.equal(writes.length, 1);
  assert.deepEqual(JSON.parse(writes[0]!.body), { addSkills: ['new'] });
});

test('confirmed stopped Work allows validation Apply while old runtime loaded flags stay unavailable', async t => {
  const desired = { skills: ['saved'], packages: [], agentsMd: 'saved agents' };
  const raw = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
  const { page } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: [raw] } };
    if (r.path === 'works/work-1') return { json: raw };
    if (r.path.endsWith('/configuration'))
      return {
        json: {
          desired,
          active: desired,
          pendingApply: true,
          runtime: { state: 'ready', skills: [{ name: 'saved', loaded: true, modelVisible: true }] },
        },
      };
  });
  await openWorkSettings(page);
  await expect(button(page, 'apply-config')).toBeEnabled();
  await expect(page.locator('.settings-editor > .section-heading')).toContainText('Work stopped');
  await expect(page.locator('.settings-editor > .section-heading')).not.toContainText('Loaded');
});

test('configuration refresh cannot release an unknown original Apply', async t => {
  const desired = { skills: [], packages: [], agentsMd: 'saved' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return { json: { operations: [{ operationId: 'old-finished', workId: 'work-1', type: 'Apply Work configuration' }] } };
    if (r.path === 'operations/old-finished')
      return { json: { operationId: 'old-finished', workId: 'work-1', kind: 'apply-work-configuration', state: 'succeeded' } };
    if (r.path.endsWith('/configuration'))
      return { json: { desired, active: desired, pendingApply: true, runtime: { state: 'ready' } } };
    if (r.path.endsWith('/configuration/apply')) return { abort: true };
  });
  await openWorkSettings(page);
  await button(page, 'apply-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'unknown');
  await expect(page.locator('.settings-status [data-action="check-task-operation"]')).toHaveCount(0);
  await expect(page.locator('.settings-status [data-action="operation"]')).toHaveCount(0);
  await button(page, 'refresh-config').click();
  await expect
    .poll(() => requests.filter(r => r.path.endsWith('/configuration') && r.method === 'GET').length)
    .toBeGreaterThan(1);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'unknown');
  await expect(button(page, 'apply-config')).toBeDisabled();
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply') && r.method === 'POST').length, 1);
});

test('saving removal retires Undo and detached file dirtiness after the atomic save', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let saving = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/configuration/editor/read')) return editorReadReply(JSON.parse(r.body), '# Original');
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      saving = true;
      await gate.promise;
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await pauseSettingsAutoSave(page);
  await page.locator('#skill-file-editor').fill('# Detached draft');
  await page.locator('.skill-menu > summary').click();
  await page.locator('[data-action="remove-skill"]').click();
  await expect(button(page, 'undo-remove-skill')).toBeEnabled();
  await button(page, 'save-config').click();
  await expect.poll(() => saving).toBe(true);
  await expect(button(page, 'undo-remove-skill')).toBeDisabled();
  gate.resolve();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  await expect(button(page, 'undo-remove-skill')).toHaveCount(0);
  await expect(button(page, 'save-config')).toHaveCount(0);
  const patch = JSON.parse(requests.find(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH')!.body);
  assert.deepEqual(patch, { removeSkills: ['saved'] });
});

test('valid constructor Skill and special file paths remain isolated editable text', async t => {
  const desired = { skills: ['constructor'], packages: [], agentsMd: '' };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: false } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      return {
        json: {
          desired,
          active: desired,
          pendingApply: false,
          skillFiles: ['SKILL.md', 'constructor', '__proto__'].map(path => ({ path, size: 12, editable: true, reason: null })),
          files: (body.files ?? []).map((file: any) => ({ ...file, text: 'body ' + file.path })),
        },
      };
    }
    if (r.path.endsWith('/configuration/editor')) return { json: { desired, active: desired, pendingApply: true } };
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('body SKILL.md');
  await page.locator('.skill-file-row[data-path="constructor"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('body constructor');
  await pauseSettingsAutoSave(page);
  await page.locator('#skill-file-editor').fill('edited constructor');
  await page.locator('.skill-file-row[data-path="__proto__"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('body __proto__');
  await page.locator('#skill-file-editor').fill('edited proto');
  await button(page, 'save-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  const patch = JSON.parse(requests.find(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH')!.body);
  assert.deepEqual(patch.skillFiles.map((file: any) => file.path).sort(), ['__proto__', 'constructor']);
  assert.equal(await page.evaluate(() => Object.hasOwn(Object, 'SKILL.md')), false);
});

test('Settings keeps the latest accepted Apply in its own status controls with older failures reachable', async t => {
  let accepted = false;
  const desired = { skills: [], packages: [], agentsMd: 'saved' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return { json: { operations: [{ operationId: 'old-apply', workId: 'work-1', type: 'Apply Work configuration' }] } };
    if (r.path === 'operations/old-apply')
      return {
        json: {
          operationId: 'old-apply',
          workId: 'work-1',
          kind: 'apply-work-configuration',
          state: 'failed',
          error: { message: 'Older Apply failure' },
        },
      };
    if (r.path.endsWith('/configuration'))
      return { json: { desired, active: desired, pendingApply: true, runtime: { state: 'ready' } } };
    if (r.path.endsWith('/configuration/apply')) {
      accepted = true;
      return { json: { workId: 'work-1', operationId: 'latest-apply' } };
    }
    if (r.path === 'operations/latest-apply')
      return { json: { operationId: 'latest-apply', workId: 'work-1', kind: 'apply-work-configuration', state: 'running' } };
  });
  await api(page, "await adapter.checkOperation('old-apply')");
  await openWorkSettings(page);
  await button(page, 'apply-config').click();
  await expect.poll(() => accepted).toBe(true);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'applying');
  await expect(page.locator('.settings-status [data-action="operation"]')).toHaveAttribute('data-id', 'latest-apply');
  await expect(page.locator('.settings-status')).not.toContainText('Older Apply failure');
  await expect(page.locator('.settings-task[data-operation-id="old-apply"]')).toContainText('Older Apply failure');
  const oldReads = requests.filter(r => r.path === 'operations/old-apply').length;
  await page.locator('.settings-status [data-action="check-task-operation"]').click();
  await expect.poll(() => requests.filter(r => r.path === 'operations/latest-apply').length).toBeGreaterThan(0);
  assert.equal(requests.filter(r => r.path === 'operations/old-apply').length, oldReads);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply') && r.method === 'POST').length, 1);
});

for (const kind of ['Apply Work configuration', 'apply-work-configuration'])
  test(`Settings recovers ${kind} through the actual page`, async t => {
    const desired = { skills: [], packages: [], agentsMd: 'saved' };
    const { page, requests } = await fixture(t, r => {
      if (r.path === 'known-operations')
        return { json: { operations: [{ operationId: 'recovered-apply', workId: 'work-1', type: kind }] } };
      if (r.path === 'operations/recovered-apply')
        return { json: { operationId: 'recovered-apply', workId: 'work-1', kind, state: 'running' } };
      if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: true } };
    });
    await api(page, "await adapter.checkOperation('recovered-apply')");
    await openWorkSettings(page);
    await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'applying');
    await expect(page.locator('.settings-status [data-action="operation"]')).toHaveAttribute('data-id', 'recovered-apply');
    await expect(button(page, 'apply-config')).toBeDisabled();
    const before = requests.filter(r => r.path === 'operations/recovered-apply').length;
    await page.locator('.settings-status [data-action="check-task-operation"]').click();
    await expect.poll(() => requests.filter(r => r.path === 'operations/recovered-apply').length).toBeGreaterThan(before);
    assert.equal(requests.filter(r => r.method === 'POST' && !r.path.endsWith('/configuration/editor/read')).length, 0);
  });

test('delayed Skill selection retires the previous editor before any further input', async t => {
  const metadata = deferred(),
    text = deferred();
  t.after(() => {
    metadata.resolve();
    text.resolve();
  });
  const desired = { skills: ['saved', 'other'], packages: [], agentsMd: 'saved agents' };
  let otherTextRequested = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: false } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (body.skillName === 'other') await metadata.promise;
      if (body.files?.[0]?.skillName === 'other') {
        otherTextRequested = true;
        await text.promise;
      }
      return {
        json: {
          skillFiles: [{ path: 'SKILL.md', size: 10, editable: true, reason: null }],
          files: (body.files ?? []).map((file: any) => ({ ...file, text: 'body ' + file.skillName })),
        },
      };
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('body saved');
  await pauseSettingsAutoSave(page);
  await page.locator('#skill-file-editor').fill('keep saved draft');
  const state = await page.locator('[data-action="settings-skill"][data-skill="other"]').evaluate(node => {
    (node as HTMLElement).focus();
    (node as HTMLElement).click();
    return {
      editor: !!document.querySelector('#skill-file-editor'),
      selected: document.querySelector<HTMLElement>('.object-item[aria-current="true"]')?.dataset.skill,
    };
  });
  assert.deepEqual(state, { editor: false, selected: 'other' });
  await expect(page.locator('[data-action="settings-skill"][data-skill="other"]')).toBeDisabled();
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).not.toBeFocused();
  metadata.resolve();
  await expect.poll(() => otherTextRequested).toBe(true);
  await expect(page.locator('#skill-file-editor')).toHaveCount(0);
  text.resolve();
  await expect(page.locator('#skill-file-editor')).toHaveValue('body other');
  await page.locator('[data-action="settings-skill"][data-skill="saved"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('keep saved draft');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
});

test('a late configuration GET cannot replace a newer confirmed draft or own its refresh', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let hold = false;
  let waiting = false;
  let saved = 'initial';
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      saved = JSON.parse(r.body).agentsMd;
      return { json: { desired: { skills: [], packages: [], agentsMd: saved }, pendingApply: true } };
    }
    if (r.path.endsWith('/configuration')) {
      const desired = { skills: [], packages: [], agentsMd: saved };
      if (hold) {
        hold = false;
        waiting = true;
        await gate.promise;
      }
      return { json: { desired, pendingApply: desired.agentsMd !== 'initial' } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  hold = true;
  await api(page, "window.olderConfiguration = adapter.loadConfiguration('work-1'); return true");
  await expect.poll(() => waiting).toBe(true);
  const reads = () => requests.filter(r => r.path.endsWith('/configuration')).length;
  const before = reads();
  const editor = page.locator('#agents-editor');
  await editor.fill('saved later');
  await button(page, 'save-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  await expect.poll(reads).toBe(before + 1);
  gate.resolve();
  await api(page, 'await window.olderConfiguration');
  await editor.fill('discard this');
  await button(page, 'discard-config').click();
  await expect(editor).toHaveValue('saved later');
  await expect(button(page, 'apply-config')).toBeEnabled();
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
});

test('a late file read cannot replace the confirmed saved cache used by Discard', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let saved = '# Original',
    reads = 0;
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' };
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: false } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body),
        captured = saved;
      if (body.files && ++reads === 2) await gate.promise;
      return editorReadReply(body, captured);
    }
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      saved = JSON.parse(r.body).skillFiles[0].text;
      return { json: { desired, active: desired, pendingApply: true } };
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await api(
    page,
    "window.settingsLateRead = adapter.readWorkSkillTexts('work-1', [{skillName:'saved',path:'SKILL.md'}]); return true",
  );
  await expect.poll(() => reads).toBe(2);
  await pauseSettingsAutoSave(page);
  await page.locator('#skill-file-editor').fill('# Confirmed new');
  await button(page, 'save-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  gate.resolve();
  await api(page, 'await window.settingsLateRead');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('discard this only');
  await button(page, 'discard-config').click();
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Confirmed new');
});

test('confirmed Skill addition stays saved when its subsequent file read fails', async t => {
  let added = false,
    readFails = true;
  const desired = () => ({ skills: added ? ['saved', 'new'] : ['saved'], packages: [], agentsMd: 'saved agents' });
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration')) return { json: { desired: desired(), active: desired(), pendingApply: added } };
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      added = true;
      return { json: { desired: desired(), active: desired(), pendingApply: true } };
    }
    if (readFails && r.path.endsWith('/configuration/editor/read') && JSON.parse(r.body).skillName === 'new')
      return { status: 503, json: { code: 'RUNTIME_UNAVAILABLE', message: 'Added Skill file read unavailable' } };
    if (r.path.endsWith('/configuration/editor/read'))
      return {
        json: {
          skillFiles: [{ path: 'SKILL.md', size: 12, editable: true, reason: null }],
          files: (JSON.parse(r.body).files ?? []).map((file: any) => ({ ...file, text: '# Added copy' })),
        },
      };
  });
  await openWorkSettings(page);
  await addSkillFromCatalog(page, 'new');
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  await expect(page.locator('.settings-page')).toContainText('Added Skill file read unavailable');
  readFails = false;
  await page.locator('.settings-file-empty [data-action="settings-file"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Added copy');
  await expect(page.locator('[data-action-status]').filter({ hasText: 'refresh not confirmed' })).toHaveCount(0);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH').length, 1);
});

test('refreshing a dirty Settings form preserves external untouched fields on Save all', async t => {
  let current = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'original instructions' };
  let submitted: any;
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration')
      return { json: { desired: current, active: current, pendingApply: false, runtime: { state: 'ready' } } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      return {
        json: {
          desired: current,
          active: current,
          pendingApply: false,
          skillFiles: [{ path: 'SKILL.md', size: 12, editable: true, reason: null }],
          files: (body.files ?? []).map((file: any) => ({ ...file, text: '# original' })),
        },
      };
    }
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      submitted = JSON.parse(r.body);
      current = {
        ...current,
        agentsMd: submitted.agentsMd ?? current.agentsMd,
        packages: current.packages.map(item => ({
          ...item,
          enabled: submitted.packageFlags?.find((flag: any) => flag.name === item.name)?.enabled ?? item.enabled,
        })),
      };
      return { json: { desired: current, active: current, pendingApply: true } };
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# original');
  await pauseSettingsAutoSave(page);
  await page.locator('#skill-file-editor').fill('# local edit');
  current = { ...current, agentsMd: 'external instructions', packages: [{ name: 'pkg', enabled: false }] };
  const refreshed = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/configuration'));
  await button(page, 'refresh-config').click();
  await refreshed;
  await expect(page.locator('#skill-file-editor')).toHaveValue('# local edit');
  await button(page, 'save-config').click();
  await expect.poll(() => !!submitted).toBe(true);
  assert.deepEqual(Object.keys(submitted), ['skillFiles']);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('external instructions');
  assert.equal(current.packages[0]!.enabled, false);
});

test('keyboard Settings entry preserves editor focus during delayed loading in the normal layout', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let reading = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/configuration/editor/read') && JSON.parse(r.body).skillName) {
      reading = true;
      await gate.promise;
    }
  });
  await page.locator('.work-header [data-action="work-menu"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => reading).toBe(true);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').focus();
  await page.keyboard.press('Enter');
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('keyboard draft');
  gate.resolve();
  await expect(page.locator('#agents-editor')).toBeFocused();
  await expect(page.locator('#agents-editor')).toHaveValue('keyboard draft');
  await expect(page.locator('#app')).not.toHaveClass(/service-focused/);
  assert.equal(requests.filter(r => r.method === 'PATCH' || r.path.endsWith('/configuration/apply')).length, 0);
});

test('Core package catalog opens the existing explicit install flow and preserves other drafts', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' };
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/packages' && r.method === 'POST') {
      await gate.promise;
      return { json: { workId: 'work-1', operationId: 'core-catalog-install' } };
    }
    if (r.path === 'operations/core-catalog-install')
      return { json: { operationId: 'core-catalog-install', workId: 'work-1', kind: 'pi-package-install', state: 'running' } };
    if (r.path === 'works/work-1/configuration') return { json: { desired, active: desired, pendingApply: false } };
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  // Exercise navigation before the idle save, independent of browser speed.
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('keep this local draft');
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  await expect(page.locator('[data-action="install-core-package"][data-id="pkg"]')).toHaveCount(0);
  await button(page, 'install-package').click();
  await page.locator('#install-type').selectOption('Git');
  await button(page, 'close-modal').click();
  const entry = page.locator('[data-action="install-core-package"][data-id="new-pkg"]');
  await expect(entry).toHaveAttribute('data-work-id', 'work-1');
  await entry.click();
  await expect(page.locator('#install-type')).toHaveValue('Core');
  await expect(page.locator('#install-name')).toHaveValue('new-pkg');
  assert.equal(
    requests.filter(r => r.method === 'PATCH' || (r.path === 'works/work-1/packages' && r.method === 'POST')).length,
    0,
  );
  await button(page, 'confirm-install').click();
  await expect(button(page, 'confirm-install')).toBeDisabled();
  const install = requests.filter(r => r.path === 'works/work-1/packages' && r.method === 'POST');
  assert.equal(install.length, 1);
  assert.deepEqual(JSON.parse(install[0]!.body), { source: { kind: 'core', name: 'new-pkg' } });
  gate.resolve();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('[data-operation-id="core-catalog-install"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep this local draft');
  assert.equal(
    requests.filter(r => r.path.endsWith('/configuration/editor') || r.path.endsWith('/configuration/apply')).length,
    0,
  );
});

test('FS52-E-save fresh configuration GET retires only the confirmed Save readback error', async t => {
  let failRead = false;
  let desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'original', mcp: { servers: [] } };
  const active = structuredClone(desired);
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH') {
      const patch = JSON.parse(r.body);
      if (typeof patch.agentsMd === 'string') desired = { ...desired, agentsMd: patch.agentsMd };
      failRead = true;
      return { json: { desired, active, pendingApply: true } };
    }
    if (r.path !== 'works/work-1/configuration') return;
    return failRead
      ? { status: 503, json: { message: 'FS52 original configuration read unavailable' } }
      : { json: { desired, active, pendingApply: desired.agentsMd !== active.agentsMd, runtime: { state: 'ready' } } };
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('saved new instructions');
  await button(page, 'save-config').click();
  const warning = page.locator('.settings-page .feedback').filter({ hasText: 'FS52 original configuration read unavailable' });
  await expect(warning).toHaveCount(1);
  await expect(warning).toContainText('Settings saved');
  await expect(page.locator('#agents-editor')).toHaveValue('saved new instructions');
  failRead = false;
  await button(page, 'refresh-config').click();
  await expect(button(page, 'apply-config')).toBeEnabled();
  await expect(warning).toHaveCount(0);
  await expect(
    page.locator('[data-action-status]').filter({ hasText: 'FS52 original configuration read unavailable' }),
  ).toHaveCount(0);
  assert.equal(requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply')).length, 0);
});

test('FS52-E-apply failed configuration read cannot authorize Apply from stale pendingApply', async t => {
  let failRead = false,
    applied = false;
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved', mcp: { servers: [] } };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration/apply') {
      applied = true;
      failRead = true;
      return { status: 202, json: { workId: 'work-1', operationId: 'fs52-apply' } };
    }
    if (r.path === 'operations/fs52-apply')
      return { json: { operationId: 'fs52-apply', workId: 'work-1', kind: 'apply-configuration', state: 'succeeded' } };
    if (r.path === 'works/work-1/configuration')
      return failRead
        ? { status: 503, json: { message: 'FS52 Apply read unavailable' } }
        : {
            json: {
              desired,
              active: applied ? desired : { ...desired, agentsMd: 'old' },
              pendingApply: !applied,
              runtime: { state: 'ready' },
            },
          };
  });
  await openWorkSettings(page);
  await button(page, 'apply-config').click();
  await expect(page.locator('.settings-page .feedback')).toContainText('FS52 Apply read unavailable');
  await expect(button(page, 'apply-config')).toHaveCount(0);
  await expect(page.locator('.configuration-state')).toContainText('Not confirmed');
  failRead = false;
  await button(page, 'refresh-config').click();
  await expect(page.locator('.configuration-compact')).toContainText('Applied');
  await expect(button(page, 'apply-config')).toHaveCount(0);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply') && r.method === 'POST').length, 1);
});

test('DWUI-011/012 a timed-out configuration read preserves focus, draft and local retry', async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  let armed = false;
  const { page, requests } = await fixture(t, async r => {
    if (armed && r.path === 'works/work-1/configuration') {
      await gate.promise;
      return {
        status: 503,
        json: { message: 'Configuration readback unavailable. ' + 'A bounded diagnostic detail. '.repeat(8) },
      };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  // Keep the real read deadline running with a draft that requires Save.
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'import-agents').click();
  await (await chooser).setFiles({ name: 'AGENTS.md', mimeType: 'text/markdown', buffer: Buffer.from('draft retained while checking') });
  await expect(page.locator('#agents-editor')).toHaveValue('draft retained while checking');
  await page.locator('#agents-editor').evaluate((input: HTMLTextAreaElement) => input.setSelectionRange(3, 9));
  armed = true;
  await button(page, 'refresh-config').click();
  await page.locator('#agents-editor').focus();
  await page.locator('#agents-editor').evaluate((input: HTMLTextAreaElement) => input.setSelectionRange(3, 9));
  await expect(button(page, 'refresh-config')).toHaveAttribute('aria-busy', 'true');
  await expect(button(page, 'refresh-config').locator('[role="status"]')).toHaveCount(1);
  await expect(page.locator('.settings-page')).toContainText('The read timed out', { timeout: 12000 });
  await expect(page.locator('#agents-editor')).toBeFocused();
  assert.deepEqual(
    await page.locator('#agents-editor').evaluate((input: HTMLTextAreaElement) => [input.selectionStart, input.selectionEnd]),
    [3, 9],
  );
  const screenshots = '/tmp/piwork-feedback-screens';
  await mkdir(screenshots, { recursive: true });
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: `${screenshots}/desktop-wait-${width}.png`, fullPage: true });
  }
  gate.resolve();
  await expect(page.locator('.settings-page')).not.toContainText('Configuration readback unavailable');
  await expect(page.locator('.settings-page .feedback').filter({ hasText: 'The read timed out' })).toHaveCount(1);
  await expect(page.locator('#agents-editor')).toHaveValue('draft retained while checking');
  armed = false;
  await button(page, 'refresh-config').click();
  await expect(page.locator('.settings-page')).not.toContainText('The read timed out');
  await expect(page.locator('#agents-editor')).toHaveValue('draft retained while checking');
  assert.equal(requests.filter(r => r.method === 'PUT' || r.method === 'PATCH').length, 0);
});

test('DWUI-016 accepted Stop also prevents Apply while saved settings and editor remain available', async t => {
  let stoppedGoal = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/stop') {
      stoppedGoal = true;
      return { json: { operationId: 'stop-settings', workId: 'work-1' } };
    }
    if (r.path === 'works/work-1' && stoppedGoal)
      return { json: { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'stopped' } };
    if (r.path === 'works/work-1/configuration')
      return {
        json: {
          desired: { skills: [], packages: [], agentsMd: 'saved instructions', mcp: { servers: [] } },
          active: { skills: [], packages: [], agentsMd: '', mcp: { servers: [] } },
          pendingApply: true,
          runtime: { state: 'ready' },
        },
      };
  });
  await openWorkSettings(page);
  await expect(button(page, 'apply-config')).toBeEnabled();
  await api(page, "await adapter.lifecycle('work-1', 'stop')");
  await expect(button(page, 'apply-config')).toBeDisabled();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('settings preserved after accepted Stop');
  await expect(button(page, 'save-config').last()).toBeEnabled();
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply') && r.method === 'POST').length, 0);
});

test('DWUI-OPREC-001 Apply and Package recovery stay in Settings and preserve a draft on readback failure', async t => {
  let applyState = 'running',
    configFails = false;
  const records = [
    { operationId: 'original-apply', workId: 'work-1', type: 'Apply Work configuration' },
    { operationId: 'original-package', workId: 'work-1', type: 'Pi Package action' },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: records } };
    if (r.path === 'operations/original-apply')
      return { json: { operationId: 'original-apply', workId: 'work-1', kind: 'apply-work-configuration', state: applyState } };
    if (r.path === 'operations/original-package')
      return {
        json: {
          operationId: 'original-package',
          workId: 'work-1',
          kind: 'pi-package-install',
          state: 'failed',
          error: { message: 'Package preparation failed' },
        },
      };
    if (r.path === 'works/work-1/configuration')
      return configFails
        ? { status: 503, json: { message: 'Configuration read unavailable' } }
        : {
            json: {
              desired: { skills: [], packages: [], agentsMd: 'saved', mcp: { servers: [] } },
              active: { skills: [], packages: [], agentsMd: '', mcp: { servers: [] } },
              pendingApply: true,
              runtime: { state: 'ready' },
            },
          };
  });
  await api(page, 'await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))');
  await openWorkSettings(page);
  await expect(page.locator('.configuration-state')).toContainText('Applying');
  await expect(page.locator('.configuration-state [data-action="operation"][data-id="original-apply"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  await expect(page.locator('.settings-task[data-operation-id="original-package"]')).toContainText('Package preparation failed');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('Keep my newer draft');
  applyState = 'succeeded';
  configFails = true;
  await page.locator('.configuration-state [data-action="check-task-operation"][data-id="original-apply"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('Keep my newer draft');
  await expect(page.locator('.settings-page')).toContainText('Configuration read unavailable');
  assert.equal(await api(page, "return adapter.getOperation('original-apply').state"), 'succeeded');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-001 a new Apply remains in Settings after acceptance', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration')
      return {
        json: {
          desired: { skills: [], packages: [], agentsMd: 'saved', mcp: { servers: [] } },
          active: { skills: [], packages: [], agentsMd: '', mcp: { servers: [] } },
          pendingApply: true,
          runtime: { state: 'ready' },
        },
      };
    if (r.path === 'works/work-1/configuration/apply') return { json: { operationId: 'apply-new', workId: 'work-1' } };
    if (r.path === 'operations/apply-new')
      return { json: { operationId: 'apply-new', workId: 'work-1', kind: 'apply-work-configuration', state: 'running' } };
  });
  await openWorkSettings(page);
  await button(page, 'apply-config').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.configuration-state')).toContainText('Applying');
  await expect(page.locator('.configuration-state [data-action="operation"][data-id="apply-new"]')).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/configuration/apply')).length, 1);
});

test('DWUI-OPREC-001 an unsaved Apply record explains reload limits and retains its original details', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration')
      return {
        json: {
          desired: { skills: [], packages: [], agentsMd: 'saved', mcp: { servers: [] } },
          active: {},
          pendingApply: true,
          runtime: { state: 'ready' },
        },
      };
    if (r.path === 'works/work-1/configuration/apply')
      return { json: { operationId: 'unsaved-apply', workId: 'work-1', localRecordSaved: false } };
    if (r.path === 'operations/unsaved-apply')
      return { json: { operationId: 'unsaved-apply', workId: 'work-1', kind: 'apply-work-configuration', state: 'running' } };
  });
  await openWorkSettings(page);
  await button(page, 'apply-config').click();
  await expect(page.locator('.settings-page')).toContainText('The record was not saved');
  await page.locator('.settings-page [data-action="operation"][data-id="unsaved-apply"]').click();
  await expect(page.locator('#task-inspector')).toContainText('recovery after reload is not guaranteed');
  await page.locator('.operation-technical > summary').click();
  await expect(page.locator('.operation-technical')).toContainText('unsaved-apply');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/configuration/apply')).length, 1);
});

test('Packages exposes supported per-package edits without the obsolete selection controls', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  for (const action of ['clear-packages', 'select-package', 'unselect-package'])
    await expect(page.locator(`[data-action="${action}"]`)).toHaveCount(0);
  await expect(page.locator('.package-capability')).toHaveCount(1);
  await pauseSettingsAutoSave(page);
  await page.locator('[data-action="toggle-package"][data-id="pkg"]').click();
  await button(page, 'save-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  await expect(page.locator('.package-capability')).toHaveCount(1);
  const patches = requests.filter(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH');
  assert.equal(patches.length, 1);
  assert.deepEqual(JSON.parse(patches[0]!.body), { packageFlags: [{ name: 'pkg', enabled: false }] });
  assert.equal(await api(page, "return adapter.getWork('work-1').config.packages[0].enabled"), false);
});

test('D14 configuration confirms before failed refresh and preserves newer edits', async t => {
  const save = deferred(),
    readback = deferred();
  t.after(async () => {
    save.resolve();
    readback.resolve();
  });
  let submitted = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH') {
      await save.promise;
      submitted = true;
      return { json: { desired: { skills: [], packages: [], agentsMd: 'submitted' }, pendingApply: true } };
    }
    if (r.path === 'works/work-1/configuration' && submitted) {
      await readback.promise;
      return { status: 503, json: { message: 'readback offline' } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await pauseSettingsAutoSave(page);
  await page.locator('#agents-editor').fill('submitted');
  await button(page, 'save-config').click();
  await expect(button(page, 'save-config').locator('[role="status"]')).toContainText('Saving settings');
  await expect(page.locator('[data-action="save-config"] .pending-dots')).toHaveCount(1);
  await page.locator('#agents-editor').fill('newer unsaved draft');
  save.resolve();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
  await expect(page.locator('.notice-success').filter({ hasText: 'Settings saved' })).toHaveCount(0);
  await expect(page.locator('[data-action-status]').filter({ hasText: 'Settings saved' })).toHaveCount(0);
  await expect(page.locator('#agents-editor')).toHaveValue('newer unsaved draft');
  readback.resolve();
  await expect(page.locator('.settings-page-feedback .feedback').filter({ hasText: 'readback offline' })).toContainText('Settings saved');
  assert.equal(requests.filter(r => r.method === 'PATCH' && r.path === 'works/work-1/configuration/editor').length, 1);
});

test('AGENTS.md owns its Markdown draft, preview and keyboard shortcuts', async t => {
  const { page } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  const field = page.locator('[data-document="agents-editor"]');
  const editor = field.locator('#agents-editor');
  const preview = field.locator('.md-render');
  await editor.fill('PiWork');
  await editor.selectText();
  await editor.press('Control+b');
  await expect(editor).toHaveValue('**PiWork**');
  await expect(preview.locator('strong')).toHaveText('PiWork');
  await editor.fill('# 中文标题\n\n- Check\n\n<img src="x" onerror="alert(1)">');
  await expect(preview.locator('h1')).toHaveText('中文标题');
  await expect(preview.locator('li')).toHaveText('Check');
  await expect(preview.locator('img,script')).toHaveCount(0);
  await field.locator('[data-mark="preview"]').click();
  await expect(editor).toBeHidden();
  await field.locator('[data-mark="edit"]').click();
  await expect(preview).toBeHidden();
  await expect(editor).toHaveValue(/中文标题/);
  await field.locator('[data-mark="split"]').click();
  await expect(preview).toBeVisible();
  assert.ok(await field.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
});

test('undo during a pending save guards navigation and saves the final AGENTS.md', async t => {
  const held = deferred();
  t.after(() => held.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.method === 'PATCH') await held.promise;
  });
  const writes = () => requests.filter(r => r.method === 'PATCH').map(r => JSON.parse(r.body));
  await openWorkSettings(page);
  await page.locator('[data-tab="AGENTS.md"]').click();
  const editor = page.locator('#agents-editor');
  await editor.fill('temporary');
  await expect.poll(writes).toEqual([{ agentsMd: 'temporary' }]);
  await editor.fill('saved agents');
  await button(page, 'back-works').first().click();
  await expect(button(page, 'dirty-config-save')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toHaveValue('saved agents');
  held.resolve();
  await expect.poll(writes).toEqual([{ agentsMd: 'temporary' }, { agentsMd: 'saved agents' }]);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  await backToWorks(page);
  await expect(page.locator('.works-page')).toBeVisible();
  assert.equal(await api(page, "return adapter.getWork('work-1').config.agents"), 'saved agents');
});

for (const problem of ['wrong Work', 'incomplete fields', 'invalid package']) {
  test('configuration readback rejects ' + problem + ' before publishing or enabling Apply', async t => {
    let saved = false, broken = true;
    const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'confirmed text' };
    const { page, requests } = await fixture(t, r => {
      if (r.method === 'PATCH') saved = true;
      if (!saved || r.path !== 'works/work-1/configuration') return;
      if (!broken) return { json: { workId: 'work-1', desired, pendingApply: true } };
      const bad = problem === 'incomplete fields' ? {} : problem === 'invalid package'
        ? { ...desired, packages: [{ name: 'pkg', enabled: 'true' }] } : { ...desired, agentsMd: 'foreign text' };
      return { json: { workId: problem === 'wrong Work' ? 'work-2' : 'work-1', desired: bad, pendingApply: true } };
    });
    await openWorkSettings(page);
    await page.locator('[data-tab="AGENTS.md"]').click();
    const editor = page.locator('#agents-editor');
    const revision = () => api(page, "return adapter.getWork('work-1').configurationReadRevision");
    const before = await revision();
    await editor.fill(desired.agentsMd);
    await expect.poll(() => api(page, "return !!adapter.getWork('work-1').resourceErrors?.configuration")).toBe(true);
    await expect(button(page, 'apply-config')).toHaveCount(0);
    assert.equal(await revision(), before);
    assert.equal(await api(page, "return adapter.getWork('work-1').config.agents"), desired.agentsMd);
    await expect(editor).toHaveValue(desired.agentsMd);
    broken = false;
    await button(page, 'refresh-config').click();
    await expect(button(page, 'apply-config')).toBeEnabled();
    assert.ok((await revision()) > before);
    await expect(editor).toHaveValue(desired.agentsMd);
    assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
    assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply')).length, 0);
  });
}
