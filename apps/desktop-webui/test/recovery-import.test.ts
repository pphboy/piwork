import { type Reply, base, fixture, api, button, inspectedNamingWork } from './recovery-fixture.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { requiresNavigation, backToWorks, setNarrowViewport } from './work-navigation.js';

test('R5 replace/Cancel/Escape release exact IDs; failed DELETE retains independent retry record and 404 confirms cleanup', async t => {
  let cleanupStatus = 503;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.path === 'work-packages')
      return {
        json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'local', integrityVerified: true } },
      };
    if (r.method === 'DELETE') return { status: cleanupStatus, json: {} };
  });
  await page.goto(base + '/#/works');
  await button(page, 'import').click();
  const input = page.locator('#work-file-input');
  await input.setInputFiles({ name: 'first.work', mimeType: 'application/octet-stream', buffer: Buffer.from('first') });
  await expect(page.locator('.import-result')).toBeVisible();
  const first = await api(page, `return adapter.inspectionTransfer;`);
  await input.setInputFiles({ name: 'second.work', mimeType: 'application/octet-stream', buffer: Buffer.from('second') });
  await expect.poll(() => api(page, `return adapter.inspectionTransfer;`)).not.toBe(first);
  assert(requests.some(r => r.method === 'DELETE' && r.path === 'work-packages/' + first));
  assert.equal(await api(page, `return adapter.cleanupPending.has('${first}');`), true);
  const second = await api(page, `return adapter.inspectionTransfer;`);
  await page.keyboard.press('Escape');
  await expect.poll(() => api(page, `return adapter.inspection;`)).toBe(null);
  assert(requests.some(r => r.method === 'DELETE' && r.path === 'work-packages/' + second));
  cleanupStatus = 404;
  await page.locator(`[data-action="retry-inspection-cleanup"][data-id="${first}"]`).click();
  assert.equal(await api(page, `return adapter.cleanupPending.has('${first}');`), false);
  await api(page, `await adapter.cleanupInspection('${second}');`);
  assert.equal(await api(page, `return adapter.cleanupPending.size;`), 0);
  await button(page, 'import').click();
  await input.setInputFiles({ name: 'cancel.work', mimeType: 'application/octet-stream', buffer: Buffer.from('cancel') });
  await expect(page.locator('.import-result')).toBeVisible();
  await button(page, 'close-modal').click();
  await expect.poll(() => api(page, `return adapter.inspection;`)).toBe(null);
});

test('R5 upload cancellation and late callback cannot resurrect abandoned inspection; unknown/accepted imports cannot resubmit or delete', async t => {
  let uploadDelay = true,
    lostImport = true,
    lostDelete = true;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'work-packages' && r.method === 'POST') {
      if (uploadDelay) await new Promise(done => setTimeout(done, 500));
      return {
        json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'local', integrityVerified: true } },
      };
    }
    if (r.method === 'DELETE') return lostDelete ? { abort: true } : { status: 200, json: {} };
    if (r.path === 'work-imports')
      return lostImport ? { abort: true } : { status: 202, json: { operationId: 'original-operation' } };
  });
  await api(page, `void adapter.inspectWork(new File(['x'],'x.work'));`);
  await expect.poll(() => api(page, `return adapter.inspectionTransfer;`)).not.toBe('');
  const id = await api(page, `return adapter.inspectionTransfer;`);
  await api(page, `return adapter.abandonInspection();`);
  await page.waitForTimeout(700);
  assert.equal(await api(page, `return adapter.inspection;`), null);
  assert.equal(await api(page, `return adapter.cleanupPending.has('${id}');`), true);
  lostDelete = false;
  await api(page, `return adapter.cleanupInspection('${id}');`);
  assert.equal(await api(page, `return adapter.cleanupPending.size;`), 0);
  uploadDelay = false;
  await api(
    page,
    `await adapter.inspectWork(new File(['y'],'y.work')); try { await adapter.importWork(''); } catch {} return adapter.inspectionContext.importState;`,
  ).then(value => assert.equal(value, 'unknown'));
  const deletes = requests.filter(r => r.method === 'DELETE').length;
  await api(
    page,
    `await adapter.abandonInspection(); try { await adapter.importWork(''); } catch {} try { await adapter.inspectWork(new File(['z'],'z.work')); } catch {}`,
  );
  assert.equal(requests.filter(r => r.path === 'work-imports').length, 1);
  assert.equal(requests.filter(r => r.method === 'DELETE').length, deletes);
  await api(
    page,
    `await adapter.signOut(); await adapter.signIn('http://core.test','owner','pass'); await adapter.checkConnection();`,
  );
  lostImport = false;
  await api(
    page,
    `await adapter.inspectWork(new File(['a'],'a.work')); await adapter.importWork(''); await adapter.abandonInspection();`,
  );
  assert.equal(await api(page, `return adapter.inspectionContext.operationId;`), 'original-operation');
  assert.equal(requests.filter(r => r.method === 'DELETE').length, deletes);
});

test('short-screen Import and Delete retain long targets and cancellation never submits', requiresNavigation('Works'), async t => {
  const longName = 'Long工作区-'.repeat(12);
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return {
        json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: longName, integrityVerified: true } },
      };
    if (r.path.startsWith('work-packages/') && r.method === 'DELETE') return { status: 204 };
  });
  await page.setViewportSize({ width: 390, height: 450 });
  await api(page, `adapter.getWork('work-1').name=${JSON.stringify(longName)}; adapter.emit()`);
  await button(page, 'work-menu').click();
  await button(page, 'delete-work').click();
  await expect(page.locator('#modal-title')).toContainText(longName);
  await expect(button(page, 'confirm-delete')).toBeDisabled();
  await page.locator('#delete-confirm').check();
  await expect(button(page, 'confirm-delete')).toBeEnabled();
  await button(page, 'confirm-delete').scrollIntoViewIfNeeded();
  await expect(button(page, 'confirm-delete')).toBeInViewport();
  await button(page, 'close-modal').last().click();
  assert.equal(requests.filter(r => r.method === 'DELETE' && r.path.startsWith('works/')).length, 0);
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({
      name: 'long.work',
      mimeType: 'application/vnd.piwork.work-package',
      buffer: Buffer.from('synthetic package'),
    });
  await expect(page.locator('.import-result')).toContainText(longName);
  await page.locator('#import-name').fill(longName);
  await expect(page.locator('#import-name')).toHaveValue(longName);
  await button(page, 'confirm-import').scrollIntoViewIfNeeded();
  await expect(button(page, 'confirm-import')).toBeInViewport();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await button(page, 'close-modal').last().click();
  assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 0);
  assert.equal(requests.filter(r => r.method === 'DELETE' && r.path.startsWith('works/')).length, 0);
});

test('Import dialog: verified facts replace the raw inspection JSON and focus the name once', requiresNavigation('Works'), async t => {
  const { page } = await fixture(t, r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return {
        json: {
          transferId: r.headers['x-piwork-transfer-id'],
          summary: {
            sourceName: '笔记项目',
            size: 1048576,
            counts: { entries: 12, packages: 1 },
            bindingRequirements: { models: [{ provider: 'fixture', model: 'one' }], secrets: [{ key: 'token' }] },
            integrityVerified: true,
          },
        },
      };
    if (r.path === 'work-packages/transfer-ready' && r.method === 'GET')
      return { json: { transferId: 'transfer-ready', phase: 'ready', transferred: 1048576, total: 1048576 } };
    if (r.path === 'work-imports' && r.method === 'POST')
      return { status: 202, json: { operationId: 'operation-focus', workId: 'work-import' } };
  });
  await setNarrowViewport(page, 360, 900);
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  await expect(page.locator('.import-result')).toContainText('笔记项目');
  // Readable facts only: no raw object, no foldable JSON and no original-task finder.
  await expect(page.locator('#modal pre')).toHaveCount(0);
  await expect(page.locator('#modal details')).toHaveCount(0);
  await expect(page.locator('#modal')).not.toContainText('"integrityVerified"');
  await expect(page.locator('#modal')).not.toContainText('Check original import');
  await expect(page.locator('#modal')).not.toContainText('Find an original Import task');
  await expect(page.locator('.import-facts')).toContainText('1 MB');
  await expect(page.locator('.import-facts')).toContainText('Model bindings');
  await expect(page.locator('.import-facts')).toContainText('External credentials');
  // The name field appears with the verified result and takes focus once.
  await expect(page.locator('#import-name')).toBeFocused();
  await expect(page.getByRole('dialog', { name: 'Import Work' })).toBeVisible();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('#import-name').fill('自定义');
  // A later state update keeps the input, the caret and the user's own focus.
  const cancel = page.locator('#modal [data-action="close-modal"]').last();
  await cancel.focus();
  await api(page, `adapter.inspection={sourceName:'笔记项目',size:1048576,counts:{entries:12,packages:1}};adapter['emit']();`);
  await expect(page.locator('#import-name')).toHaveValue('自定义');
  await expect(cancel).toBeFocused();
  // Submitting is explicit and happens once for this transfer.
  await button(page, 'confirm-import').click();
  await expect(page.locator('#modal .import-name-feedback')).toBeVisible();
  await expect(page.locator('[data-action="confirm-import"]')).toHaveCount(0);
});

test('Import dialog: pending handoff and the original operation remain in the same dialog', requiresNavigation('Works'), async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let succeeded = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'example' } } };
    if (r.path.startsWith('work-packages/') && r.method === 'GET')
      return { json: { phase: 'uploading', transferred: 1000, total: 1000 } };
    if (r.path === 'work-imports' && r.method === 'POST') {
      await gate;
      return { status: 202, json: { operationId: 'original-import', workId: 'imported', name: 'Chosen' } };
    }
    if (r.path === 'operations/original-import')
      return {
        json: {
          operationId: 'original-import',
          workId: 'imported',
          kind: 'import-work',
          state: succeeded ? 'succeeded' : 'running',
        },
      };
    if (r.path === 'works/imported')
      return { json: { id: 'imported', name: 'Chosen', desiredState: 'stopped', observedState: 'stopped' } };
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  await page.locator('#import-name').fill('Chosen');
  await button(page, 'confirm-import').click();
  await expect(page.locator('#modal')).toContainText('Sending the package to Core');
  await expect(page.locator('#modal progress')).toHaveCount(0);
  await expect(page.locator('#modal')).not.toContainText('Imported as');
  release();
  await expect(page.locator('.import-name-feedback')).toContainText('Chosen');
  await expect(page.locator('#modal')).not.toContainText('Operation ID');
  succeeded = true;
  await button(page, 'check-operation').click();
  await expect(page.locator('#modal')).toContainText('Imported as');
  assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 1);
});

test('Import dialog: user focus during inspection is not taken on completion or later refresh', requiresNavigation('Works'), async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const { page } = await fixture(t, async r => {
    if (r.path === 'work-packages' && r.method === 'POST') {
      await gate;
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'example' } } };
    }
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  await page.keyboard.press('Tab');
  const close = page.locator('#modal [data-action="close-modal"]').first();
  await close.focus();
  release();
  await expect(page.locator('#import-name')).toBeVisible();
  await expect(close).toBeFocused();
  await api(page, "adapter['emit']();");
  await expect(close).toBeFocused();
});

test('Import dialog: a completed import does not prevent a later new package', requiresNavigation('Works'), async t => {
  let submissions = 0;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'package' } } };
    if (r.path === 'work-imports' && r.method === 'POST')
      return { status: 202, json: { operationId: `import-${++submissions}`, workId: 'imported', name: 'Chosen' } };
    if (r.path === 'operations/import-1')
      return { json: { operationId: 'import-1', workId: 'imported', kind: 'import-work', state: 'succeeded' } };
    if (r.path === 'works/imported')
      return { json: { id: 'imported', name: 'Chosen', desiredState: 'stopped', observedState: 'stopped' } };
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'first.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('first') });
  await page.locator('#import-name').fill('Chosen');
  await button(page, 'confirm-import').click();
  await button(page, 'check-operation').click();
  await expect(page.locator('#modal')).toContainText('Imported as');
  await button(page, 'close-modal').click();
  await button(page, 'import').click();
  await expect(button(page, 'choose-work-file')).toBeEnabled();
  await expect(page.locator('#import-name')).toHaveCount(0);
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'second.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('second') });
  await expect(page.locator('#import-name')).toHaveValue('');
  assert.equal(await api(page, "return adapter.getOperation('import-1')?.state;"), 'succeeded');
  assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.path.startsWith('work-packages/') && r.method === 'DELETE').length, 0);
});

test('Import dialog: closing stops original observation and reopening resumes without resubmission', requiresNavigation('Works'), async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'example' } } };
    if (r.path.startsWith('work-packages/') && r.method === 'GET') return { json: { phase: 'uploading' } };
    if (r.path === 'work-imports' && r.method === 'POST') {
      await gate;
      return { status: 202, json: { operationId: 'import-paused', workId: 'imported', name: 'Chosen' } };
    }
    if (r.path === 'operations/import-paused')
      return { json: { operationId: 'import-paused', workId: 'imported', kind: 'import-work', state: 'running' } };
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  await page.locator('#import-name').fill('Chosen');
  await button(page, 'confirm-import').click();
  await expect(page.locator('#modal')).toContainText('Sending the package to Core');
  await button(page, 'close-modal').click();
  const transferReads = requests.filter(r => r.path.startsWith('work-packages/') && r.method === 'GET').length;
  await page.waitForTimeout(1200);
  assert.equal(requests.filter(r => r.path.startsWith('work-packages/') && r.method === 'GET').length, transferReads);
  release();
  await expect.poll(() => api(page, 'return adapter.inspectionContext?.operationId;')).toBe('import-paused');
  await page.waitForTimeout(2500);
  assert.equal(requests.filter(r => r.path === 'operations/import-paused').length, 0);
  await button(page, 'import').click();
  await expect
    .poll(() => requests.filter(r => r.path === 'operations/import-paused').length, { timeout: 8000 })
    .toBeGreaterThan(0);
  // The Import dialog owns its pause. Moving through the original-task rail
  // is presentation only and does not pause observation again.
  await button(page, 'close-modal').click();
  await button(page, 'works-tasks').click();
  await page.locator('.recovery-task[data-operation-id="import-paused"] [data-action="operation"]').click();
  const beforeClose = requests.filter(r => r.path === 'operations/import-paused').length;
  await expect
    .poll(() => requests.filter(r => r.path === 'operations/import-paused').length, { timeout: 8000 })
    .toBeGreaterThan(beforeClose);
  await button(page, 'close-task-inspector').click();
  const afterClose = requests.filter(r => r.path === 'operations/import-paused').length;
  const originalTask = page.locator('.recovery-task[data-operation-id="import-paused"] [data-action="operation"]');
  await expect(originalTask).toBeFocused();
  await expect.poll(() => requests.filter(r => r.path === 'operations/import-paused').length, { timeout: 8000 }).toBeGreaterThan(afterClose);
  await originalTask.click();
  await expect(page.locator('#task-inspector.operation-detail-inspector')).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.path.startsWith('work-packages/') && r.method === 'DELETE').length, 0);
});

test('Import dialog: a confirmed name conflict clears the pending handoff stage', requiresNavigation('Works'), async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let pending = false;
  const { page } = await fixture(t, async r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'example' } } };
    if (r.path.startsWith('work-packages/') && r.method === 'GET') return { json: { phase: pending ? 'submitting' : 'ready' } };
    if (r.path === 'work-imports' && r.method === 'POST') {
      pending = true;
      await gate;
      pending = false;
      return { status: 409, json: { code: 'NAME_CONFLICT', field: 'name', message: 'Name already in use' } };
    }
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  await page.locator('#import-name').fill('Taken');
  await button(page, 'confirm-import').click();
  await expect(page.locator('#modal')).toContainText('Starting the import');
  release();
  await expect(page.locator('#import-name')).toHaveValue('Taken');
  await expect(button(page, 'confirm-import')).toBeVisible();
  await expect(page.locator('#modal')).not.toContainText('Starting the import');
});

test('Import dialog: a lost response confirmed ready permits a new explicit submission', requiresNavigation('Works'), async t => {
  let attempts = 0;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'example' } } };
    if (r.path.startsWith('work-packages/') && r.method === 'GET') return { json: { phase: 'ready' } };
    if (r.path === 'work-imports' && r.method === 'POST')
      return ++attempts === 1
        ? { abort: true }
        : { status: 202, json: { operationId: 'retried-import', workId: 'imported', name: 'Chosen' } };
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  await page.locator('#import-name').fill('Chosen');
  await button(page, 'confirm-import').click();
  await expect.poll(() => api(page, 'return adapter.inspectionContext?.importState;')).toBe('unsubmitted');
  await expect(button(page, 'confirm-import')).toBeEnabled();
  await button(page, 'confirm-import').click();
  await expect(page.locator('.import-name-feedback')).toContainText('Chosen');
  assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 2);
  assert.equal(requests.filter(r => r.path === 'work-packages' && r.method === 'POST').length, 1);
});

test('Import dialog: reopening reviews the same lost response without submitting again', requiresNavigation('Works'), async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'example' } } };
    if (r.path.startsWith('work-packages/') && r.method === 'GET') return { json: { phase: 'ready' } };
    if (r.path === 'work-imports' && r.method === 'POST') {
      await gate;
      return { abort: true };
    }
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  await page.locator('#import-name').fill('Chosen');
  await button(page, 'confirm-import').click();
  await expect.poll(() => requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length).toBe(1);
  await button(page, 'close-modal').click();
  release();
  await expect.poll(() => api(page, 'return adapter.inspectionContext?.importState;')).toBe('unknown');
  await button(page, 'import').click();
  await expect.poll(() => api(page, 'return adapter.inspectionContext?.importState;')).toBe('unsubmitted');
  await expect(button(page, 'confirm-import')).toBeEnabled();
  assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.path === 'work-packages' && r.method === 'POST').length, 1);
});

test('Import dialog: an old ready progress read cannot unlock an accepted lost response', requiresNavigation('Works'), async t => {
  let releaseOld!: () => void, oldStarted!: () => void;
  const oldGate = new Promise<void>(done => (releaseOld = done)),
    started = new Promise<void>(done => (oldStarted = done));
  t.after(async () => releaseOld());
  let reads = 0;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'example' } } };
    if (r.path.startsWith('work-packages/') && r.method === 'GET') {
      if (++reads === 1) {
        oldStarted();
        await oldGate;
        return { json: { phase: 'ready' } };
      }
      return { json: { phase: 'accepted' } };
    }
    if (r.path === 'work-imports' && r.method === 'POST') {
      await started;
      return { abort: true };
    }
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  await page.locator('#import-name').fill('Chosen');
  await button(page, 'confirm-import').click();
  await expect.poll(() => reads).toBeGreaterThanOrEqual(2);
  await expect.poll(() => api(page, 'return adapter.inspectionContext?.importState;')).toBe('accepted');
  releaseOld();
  await page.waitForTimeout(200);
  await expect(button(page, 'confirm-import')).toHaveCount(0);
  assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 1);
});

test('Import dialog: stale recovery after reopening cannot unlock a newer submission', requiresNavigation('Works'), async t => {
  let releaseFirst!: () => void, releaseOld!: () => void, releaseSecond!: () => void;
  const firstGate = new Promise<void>(done => (releaseFirst = done)),
    oldGate = new Promise<void>(done => (releaseOld = done)),
    secondGate = new Promise<void>(done => (releaseSecond = done));
  t.after(async () => {
    releaseFirst();
    releaseOld();
    releaseSecond();
  });
  let reads = 0,
    attempts = 0;
  const { page } = await fixture(t, async r => {
    if (r.path === 'work-packages' && r.method === 'POST')
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'example' } } };
    if (r.path.startsWith('work-packages/') && r.method === 'GET') {
      if (++reads === 1) {
        await oldGate;
        return { json: { phase: 'ready' } };
      }
      return { json: { phase: 'ready' } };
    }
    if (r.path === 'work-imports' && r.method === 'POST') {
      if (++attempts === 1) {
        await firstGate;
        return { abort: true };
      }
      await secondGate;
      return { status: 202, json: { operationId: 'new-import', workId: 'imported', name: 'Chosen' } };
    }
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  await page.locator('#import-name').fill('Chosen');
  await button(page, 'confirm-import').click();
  await expect.poll(() => attempts).toBe(1);
  await button(page, 'close-modal').click();
  releaseFirst();
  await expect.poll(() => api(page, 'return adapter.inspectionContext?.importState;')).toBe('unknown');
  await button(page, 'import').click();
  await expect.poll(() => reads).toBe(1);
  await button(page, 'close-modal').click();
  await button(page, 'import').click();
  await expect.poll(() => api(page, 'return adapter.inspectionContext?.importState;')).toBe('unsubmitted');
  await button(page, 'confirm-import').click();
  await expect.poll(() => attempts).toBe(2);
  releaseOld();
  await page.waitForTimeout(200);
  assert.equal(await api(page, 'return adapter.inspectionContext?.importState;'), 'submitting');
  await expect(button(page, 'confirm-import')).toBeDisabled();
  await expect(button(page, 'confirm-import').locator('[role="status"]')).toHaveCount(1);
  releaseSecond();
  await expect(page.locator('.import-name-feedback')).toContainText('Chosen');
  assert.equal(attempts, 2);
});

test('Import dialog: only trustworthy receive progress is quantified, later stages are not', requiresNavigation('Works'), async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let enabled = false;
  const { page } = await fixture(t, async r => {
    if (r.path === 'work-packages' && r.method === 'POST') {
      await gate;
      return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'package' } } };
    }
    if (r.path.startsWith('work-packages/') && r.method === 'GET')
      return {
        json: enabled
          ? { transferId: r.path.split('/')[1], phase: 'validating', transferred: 900, total: 1000 }
          : { transferId: r.path.split('/')[1], phase: 'receiving', transferred: 500, total: 1000 },
      };
  });
  await backToWorks(page);
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('package') });
  // A known completed/total pair is shown in readable units with a percentage.
  await expect(page.locator('.import-transfer-bytes')).toContainText('500 B / 1 KB · 50%');
  await expect(page.locator('#modal progress[aria-label="Transfer bytes"]')).toHaveAttribute('max', '1000');
  // Checking has no trustworthy denominator, so no percentage is invented.
  enabled = true;
  await expect(page.locator('.import-transfer-bytes')).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('#modal progress')).toHaveCount(0);
  await expect(page.locator('#modal')).toContainText('Checking the package');
  release();
  await expect(page.locator('.import-result')).toContainText('package');
  // A finished receive is never presented as a finished import.
  await expect(page.locator('#modal')).not.toContainText('Import complete');
});

test('R4 anonymous inspection survives failed login then same-Core first login, and explicit import uses one original upload', async t => {
  let failLogin = true;
  const { page, requests } = await fixture(
    t,
    (r): Reply | undefined => {
      if (r.path === 'login' && failLogin) return { status: 401, json: { message: 'wrong password' } };
      if (r.path === 'work-packages' && r.method === 'POST')
        return {
          json: {
            transferId: r.headers['x-piwork-transfer-id'],
            summary: { sourceName: 'verified locally', integrityVerified: true },
          },
        };
      if (r.path === 'work-imports') return { status: 202, json: { operationId: 'import-original', workId: 'imported' } };
    },
    true,
  );
  await button(page, 'import').click();
  await page
    .locator('#work-file-input')
    .setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('local bytes') });
  await expect(page.locator('.import-result')).toContainText('verified locally');
  const id = requests.find(r => r.path === 'work-packages')!.headers['x-piwork-transfer-id'];
  assert.equal(requests.filter(r => r.path === 'works').length, 0);
  await button(page, 'import-sign-in').click();
  await page.locator('#auth-account').fill('owner');
  await page.locator('#auth-password').fill('password');
  await button(page, 'sign-in').click();
  assert.equal(await api(page, `return adapter.inspectionTransfer;`), id);
  await api(page, `return adapter.checkConnection();`);
  assert.equal(await api(page, `return adapter.inspectionTransfer;`), id);
  failLogin = false;
  await button(page, 'sign-in').click();
  await expect(page.locator('.import-result')).toContainText('verified locally');
  assert.equal(requests.filter(r => r.path === 'work-imports').length, 0);
  await button(page, 'confirm-import').click();
  assert.equal(JSON.parse(requests.find(r => r.path === 'work-imports')!.body).transferId, id);
  assert.equal(requests.filter(r => r.path === 'work-packages' && r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 0);
  await button(page, 'close-modal').click();
  assert.equal(requests.filter(r => r.path === 'work-imports').length, 1);
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 0);
});

test('R4 Core/account/logout changes never preserve another identity inspection', async t => {
  const { page } = await fixture(
    t,
    r =>
      r.path === 'work-packages'
        ? {
            json: {
              transferId: r.headers['x-piwork-transfer-id'],
              summary: { sourceName: 'private summary', integrityVerified: true },
            },
          }
        : undefined,
    true,
  );
  await api(
    page,
    `await adapter.inspectWork(new File(['x'],'x.work')); await adapter.switchCore('http://other.test'); return adapter.inspection;`,
  ).then(value => assert.equal(value, null));
  await api(
    page,
    `await adapter.signIn('http://other.test','owner','pass'); await adapter.checkConnection(); await adapter.inspectWork(new File(['x'],'x.work')); await adapter.signIn('http://other.test','other-account','pass');`,
  );
  assert.equal(await api(page, `return adapter.inspection;`), null);
  await api(
    page,
    `await adapter.checkConnection(); await adapter.inspectWork(new File(['x'],'x.work')); await adapter.signOut();`,
  );
  assert.equal(await api(page, `return adapter.inspection;`), null);
});

test('R5 inspection nonce rejects a forced late XHR completion after replacement', async t => {
  const { page, requests } = await fixture(t, r => (r.method === 'DELETE' ? { status: 200, json: {} } : undefined));
  await api(
    page,
    `window.fakeUploads=[]; window.XMLHttpRequest=class {
    headers={}; responseText=''; status=200; open(){} setRequestHeader(k,v){this.headers[k]=v;} send(){window.fakeUploads.push(this);} abort(){}
  }; void adapter.inspectWork(new File(['old'],'old.work'));`,
  );
  await expect.poll(() => api(page, `return window.fakeUploads.length;`)).toBe(1);
  const old = await api(page, `return adapter.inspectionTransfer;`);
  await api(page, `void adapter.inspectWork(new File(['new'],'new.work'));`);
  await expect.poll(() => api(page, `return window.fakeUploads.length;`)).toBe(2);
  const fresh = await api(page, `return adapter.inspectionTransfer;`);
  await api(
    page,
    `const latest=window.fakeUploads[1]; latest.responseText=JSON.stringify({transferId:latest.headers['X-Piwork-Transfer-Id'],summary:{name:'new'}}); latest.onload();`,
  );
  await expect.poll(() => api(page, `return adapter.inspection?.name;`)).toBe('new');
  await api(
    page,
    `const stale=window.fakeUploads[0]; stale.responseText=JSON.stringify({transferId:stale.headers['X-Piwork-Transfer-Id'],summary:{name:'old'}}); stale.onload();`,
  );
  await page.waitForTimeout(100);
  assert.equal(await api(page, `return adapter.inspectionTransfer;`), fresh);
  assert.equal(await api(page, `return adapter.inspection.name;`), 'new');
  assert(requests.filter(r => r.method === 'DELETE' && r.path === 'work-packages/' + old).length >= 2);
});

test('Reconcile import: anonymous Inspect survives login, a name conflict and a lost acceptance without another upload', async t => {
  let imports = 0,
    transfer = '',
    phase = 'ready';
  const { page, requests } = await fixture(
    t,
    r => {
      if (r.path === 'work-packages' && r.method === 'POST') {
        transfer = r.headers['x-piwork-transfer-id']!;
        return { json: { transferId: transfer, summary: { sourceName: 'Original archive', integrityVerified: true } } };
      }
      if (r.path.startsWith('work-packages/') && r.method === 'GET') return { json: { phase } };
      if (r.path === 'work-imports') {
        imports++;
        if (imports === 1) return { status: 409, json: { code: 'WORK_NAME_CONFLICT', field: 'name', message: 'Name occupied' } };
        phase = 'accepted';
        return { abort: true };
      }
    },
    true,
  );
  await api(page, "await adapter.inspectWork(new File(['archive'],'original.work'));");
  assert.equal(requests.filter(r => r.path === 'work-imports').length, 0);
  await api(page, "await adapter.signIn('http://core.test','owner','pass');");
  await api(page, 'await adapter.checkConnection();');
  assert.equal(await api(page, 'return adapter.inspectionTransfer;'), transfer);
  assert.equal(await api(page, 'return adapter.inspection.sourceName;'), 'Original archive');
  await assert.rejects(api(page, "await adapter.importWork('Taken');"));
  assert.equal(await api(page, 'return adapter.inspectionContext.importState;'), 'unsubmitted');
  assert.equal(imports, 1);
  await assert.rejects(api(page, "await adapter.importWork('');"));
  assert.equal(await api(page, 'return adapter.inspectionContext.importState;'), 'accepted');
  await api(
    page,
    "await adapter.abandonInspection();try{await adapter.importWork('another');}catch{}try{await adapter.inspectWork(new File(['new'],'new.work'));}catch{}",
  );
  const posts = requests.filter(r => r.path === 'work-imports').map(r => JSON.parse(r.body));
  assert.deepEqual(posts, [{ transferId: transfer, name: 'Taken' }, { transferId: transfer }]);
  assert.equal(requests.filter(r => r.path === 'work-packages' && r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 0);
  assert.equal(await api(page, 'return adapter.inspectionTransfer;'), transfer);
});

test('Work naming: delayed Import conflict preserves a cleared name until the user explicitly submits again', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let imports = 0;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'work-packages/transfer-name') return { json: { phase: 'ready' } };
    if (r.path === 'work-imports' && r.method === 'POST') {
      if (++imports === 1) {
        await gate;
        return { status: 409, json: { code: 'WORK_NAME_CONFLICT', field: 'name' } };
      }
      return { status: 202, json: { operationId: 'operation-name-import', workId: 'work-name-import', name: '笔记-3' } };
    }
  });
  await inspectedNamingWork(page, '笔记');
  const name = page.locator('#import-name');
  await name.fill('Taken');
  await button(page, 'confirm-import').click();
  await expect.poll(() => imports).toBe(1);
  await expect(name).toBeEnabled();
  await name.fill('');
  release();
  await expect(page.locator('#modal')).toContainText('The request for Work name "Taken" was rejected.');
  await expect(name).toHaveValue('');
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAttribute('aria-describedby', 'import-name-help');
  await expect(page.locator('#import-name-error')).toHaveCount(0);
  await expect(page.locator('.import-result')).toBeVisible();
  await expect(page.locator('#modal .feedback.warning[role=status]')).toHaveCount(1);
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  assert.equal(imports, 1);
  await button(page, 'confirm-import').click();
  await expect(page.locator('.import-name-feedback')).toContainText('笔记-3');
  const posts = requests.filter(r => r.path === 'work-imports' && r.method === 'POST').map(r => JSON.parse(r.body));
  assert.equal(posts.length, 2);
  assert.equal(posts[0].name, 'Taken');
  assert.equal('name' in posts[1], false);
  assert.equal(posts[0].transferId, posts[1].transferId);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'work-packages').length, 0);
});

test('Work naming: delayed conflicts still mark the field when only surrounding whitespace changes', requiresNavigation('Works'), async t => {
  for (const importing of [false, true]) {
    await t.test(importing ? 'Import' : 'creation', async t => {
      let release!: () => void;
      const gate = new Promise<void>(done => (release = done));
      t.after(async () => release());
      const path = importing ? 'work-imports' : 'works';
      const { page, requests } = await fixture(t, async r => {
        if (r.path === 'work-packages/transfer-name') return { json: { phase: 'ready' } };
        if (r.path === path && r.method === 'POST') {
          await gate;
          return { status: 409, json: { code: 'WORK_NAME_CONFLICT', field: 'name' } };
        }
      });
      if (importing) await inspectedNamingWork(page, '笔记');
      else {
        await backToWorks(page);
        await button(page, 'new-work').click();
      }
      const name = page.locator(importing ? '#import-name' : '#create-name');
      await name.fill(' Taken ');
      await button(page, importing ? 'confirm-import' : 'create-work').click();
      await expect.poll(() => requests.filter(r => r.path === path && r.method === 'POST').length).toBe(1);
      await name.fill('Taken ');
      release();
      await expect(name).toHaveValue('Taken ');
      await expect(name).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator(importing ? '#import-name-error' : '#create-name-error')).toContainText(
        'Choose a different name.',
      );
      await expect(page.locator('#modal [role=alert]')).toHaveCount(1);
      const posts = requests.filter(r => r.path === path && r.method === 'POST');
      assert.equal(posts.length, 1);
      assert.equal(JSON.parse(posts[0]!.body).name, 'Taken');
    });
  }
});

test('Work naming: explicit Import conflict keeps the inspected package and only resubmits on user action', async t => {
  let imports = 0;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'work-packages/transfer-name') return { json: { phase: 'ready' } };
    if (r.path === 'work-imports' && r.method === 'POST') {
      imports++;
      return imports === 1
        ? { status: 409, json: { code: 'WORK_NAME_CONFLICT', field: 'name', message: 'Name reserved' } }
        : { status: 202, json: { operationId: 'operation-name-import', workId: 'work-name-import', name: '笔记-3' } };
    }
  });
  await inspectedNamingWork(page, '笔记');
  await api(
    page,
    `adapter.inspection.bindingRequirements={models:Array.from({length:20},()=>({provider:'fixture',model:'one'}))};adapter.emit();`,
  );
  await page.locator('#import-name').fill('Taken');
  await button(page, 'confirm-import').click();
  await expect(page.locator('#import-name-error')).toContainText('let Core choose one');
  await expect(page.locator('#import-name-error')).toBeInViewport();
  await expect(page.locator('#import-name')).toHaveValue('Taken');
  await expect(page.locator('#import-name')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#import-name')).toHaveAttribute('aria-describedby', /import-name-error/);
  await expect(page.locator('.import-result')).toBeVisible();
  await expect(page.locator('#modal [role=alert]')).toHaveCount(1);
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  assert.equal(imports, 1);
  await page.locator('#import-name').fill('');
  await expect(page.locator('#import-name-error')).toHaveCount(0);
  assert.equal(imports, 1);
  await button(page, 'confirm-import').click();
  await expect(page.locator('.import-name-feedback')).toContainText('笔记-3');
  const posts = requests.filter(r => r.path === 'work-imports' && r.method === 'POST').map(r => JSON.parse(r.body));
  assert.equal(posts.length, 2);
  assert.equal(posts[0].name, 'Taken');
  assert.equal('name' in posts[1], false);
  assert.equal(posts[0].transferId, posts[1].transferId);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'work-packages').length, 0);
});

test('Work naming: Import uses the actual Core name and preserves it across stage updates', async t => {
  for (const entry of [
    { source: '笔记', input: '', actual: '笔记-3', renamed: true },
    { source: '笔记', input: '研究笔记', actual: '研究笔记', renamed: false },
    { source: '笔记', input: '', actual: '笔记', renamed: false },
    { source: undefined, input: '', actual: 'Recovered name', renamed: false },
    { source: '笔记', input: '', actual: undefined, renamed: false },
  ]) {
    await t.test(entry.actual || 'name not confirmed', async t => {
      let state = 'running';
      const { page, requests } = await fixture(t, r => {
        if (r.path === 'work-imports' && r.method === 'POST')
          return {
            status: 202,
            json: {
              operationId: 'operation-name-import',
              workId: 'work-name-import',
              ...(entry.actual ? { name: entry.actual } : {}),
            },
          };
        if (r.path === 'operations/operation-name-import')
          return {
            json: {
              operationId: 'operation-name-import',
              workId: 'work-name-import',
              kind: 'import-work',
              state,
              ...(state === 'failed' ? { error: { message: 'Import failed safely' } } : {}),
            },
          };
        if (r.path === 'works/work-name-import')
          return state === 'succeeded'
            ? {
                json: {
                  id: 'work-name-import',
                  name: entry.actual || 'Confirmed later',
                  desiredState: 'stopped',
                  observedState: 'stopped',
                },
              }
            : { status: 404, json: { code: 'NOT_FOUND' } };
      });
      await inspectedNamingWork(page, entry.source);
      await page.locator('#import-name').fill(entry.input);
      await button(page, 'confirm-import').click();
      const feedback = page.locator('.import-name-feedback');
      await expect(feedback).toContainText(entry.actual || 'has not been confirmed');
      await expect(feedback).not.toContainText('Imported as');
      assert.equal((await feedback.textContent())!.includes('because the source name was unavailable'), entry.renamed);
      await button(page, 'check-operation').click();
      await expect(feedback).toContainText(entry.actual || 'has not been confirmed');
      assert.equal(await api(page, `return adapter.getOperation('operation-name-import').importName;`), entry.actual);
      state = 'failed';
      await button(page, 'check-operation').click();
      await expect(page.locator('#modal')).toContainText('Import failed safely');
      await expect(feedback).not.toContainText('Imported as');
      state = 'succeeded';
      await button(page, 'check-operation').click();
      if (!entry.actual) await api(page, `await adapter.refreshWorkStatus('work-name-import');`);
      await expect(feedback).toContainText('Imported as');
      await expect(feedback).toContainText(entry.actual || 'Confirmed later');
      assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 1);
      assert.equal(requests.filter(r => r.path === 'work-packages' && r.method === 'POST').length, 0);
    });
  }
});
