import { requiresNavigation, backToWorks } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { base, findPreviousExport, exportDetails, fixture, api, button, deferred, openWorksTasks } from './feedback-fixture.js';

test('D19 close preserves one automatic original download and a manual same-transfer fallback', requiresNavigation('Works'), async t => {
  const preparation = deferred();
  t.after(async () => preparation.resolve());
  const bytes = Buffer.alloc(1000, 'p'),
    digest = createHash('sha256').update(bytes).digest('hex');
  let id = '',
    ready = false,
    reads = 0,
    downloadEvents = 0;
  const metadata = {
    snapshotId: 'snap-1',
    operationId: 'op-export',
    workId: 'work-1',
    state: 'succeeded',
    size: bytes.length,
    digest,
    expiresAt: '2099-01-01T00:00:00Z',
  };
  const transfer = () => ({ transferId: id, workId: 'work-1', snapshotId: 'snap-1', size: bytes.length, digest, ready });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works' || r.path === 'works/work-1') {
      const work = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
      return { json: r.path === 'works' ? { works: [work] } : work };
    }
    if (r.path === 'work-snapshots/snap-1') return { json: metadata };
    if (r.path === 'operations/op-export')
      return {
        json: {
          operationId: 'op-export',
          workId: 'work-1',
          type: 'export_work',
          state: 'succeeded',
          result: { snapshotId: 'snap-1' },
        },
      };
    if (r.path === 'work-snapshots/snap-1/downloads' && r.method === 'POST') {
      id = r.headers['x-piwork-transfer-id']!;
      await preparation.promise;
      ready = true;
      return { json: transfer() };
    }
    if (id && r.path === `downloads/${id}/content`)
      return {
        body: bytes,
        headers: {
          'content-type': 'application/vnd.piwork.work-package',
          'content-disposition': 'attachment; filename="original.work"',
        },
      };
    if (id && r.path === `downloads/${id}`) {
      reads++;
      return {
        json: {
          transferId: id,
          kind: 'download',
          phase: ready ? 'ready' : 'downloading',
          transferred: ready ? bytes.length : 400,
          total: bytes.length,
          ...(ready ? transfer() : {}),
        },
      };
    }
  });
  page.on('download', () => {
    downloadEvents++;
  });
  await findPreviousExport(page);
  await page.locator('#snapshot-query').fill('snap-1');
  await button(page, 'lookup-snapshot').click();
  await expect(page.locator('.export-snapshot')).toContainText('snap-1');
  await button(page, 'download-work').click();
  await exportDetails(page);
  await expect(page.locator('#task-inspector')).toContainText('400 / 1000 bytes');
  assert.ok(reads > 0);
  assert.equal(downloadEvents, 0);
  assert.equal(requests.filter(r => r.path.endsWith('/content')).length, 0);
  await expect(button(page, 'close-task-inspector')).toBeEnabled();
  await button(page, 'close-task-inspector').click();
  if (await button(page, 'back-works').count()) await backToWorks(page);
  const automaticDownload = page.waitForEvent('download');
  preparation.resolve();
  const download = await automaticDownload;
  assert.equal(download.url(), `${base}/_desktop/api/downloads/${id}/content`);
  assert.equal(await download.failure(), null);
  assert.deepEqual(await readFile((await download.path())!), bytes);
  assert.equal(
    createHash('sha256')
      .update(await readFile((await download.path())!))
      .digest('hex'),
    digest,
  );
  assert.equal(download.suggestedFilename(), 'original.work');
  await expect(page.locator('#task-inspector')).toHaveCount(0);
  await expect(page.locator('.works-page')).toBeVisible();
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(downloadEvents, 1);
  assert.deepEqual(
    requests.filter(r => r.method === 'POST').map(r => r.path),
    ['work-snapshots/snap-1/downloads'],
  );
  assert.deepEqual(
    requests.filter(r => r.path.endsWith('/content')).map(r => r.path),
    [`downloads/${id}/content`],
  );
  await findPreviousExport(page);
  await page.locator('#snapshot-query').fill('snap-1');
  await button(page, 'lookup-snapshot').click();
  await exportDetails(page);
  await button(page, 'check-download').click();
  await expect(button(page, 'save-export-file')).toBeEnabled();
  assert.equal(downloadEvents, 1, 'reopening and checking the original transfer must not auto-download again');
  const manualDownload = page.waitForEvent('download');
  await button(page, 'save-export-file').click();
  const again = await manualDownload;
  assert.equal(again.url(), download.url());
  assert.equal(await again.failure(), null);
  assert.deepEqual(await readFile((await again.path())!), bytes);
  assert.equal(
    createHash('sha256')
      .update(await readFile((await again.path())!))
      .digest('hex'),
    digest,
  );
  assert.equal(downloadEvents, 2);
  assert.deepEqual(
    requests.filter(r => r.method === 'POST').map(r => r.path),
    ['work-snapshots/snap-1/downloads'],
  );
  assert.deepEqual(
    requests.filter(r => r.path.endsWith('/content')).map(r => r.path),
    [`downloads/${id}/content`, `downloads/${id}/content`],
  );
});

test('DWUI-OPREC-001 paused Export recovers interrupted transfer observation without another submission', async t => {
  const preparation = deferred();
  t.after(async () => preparation.resolve());
  const bytes = Buffer.from('same original package'),
    digest = createHash('sha256').update(bytes).digest('hex');
  const snapshot = {
    snapshotId: 'snap-paused',
    operationId: 'op-export-paused',
    workId: 'work-1',
    state: 'succeeded',
    size: bytes.length,
    digest,
    expiresAt: '2099-01-01T00:00:00Z',
  };
  let transferId = '',
    ready = false,
    offline = true,
    downloads = 0;
  const transfer = () => ({ transferId, workId: 'work-1', snapshotId: 'snap-paused', size: bytes.length, digest, ready });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'work-snapshots/snap-paused') return { json: snapshot };
    if (r.path === 'operations/op-export-paused')
      return {
        json: {
          operationId: 'op-export-paused',
          workId: 'work-1',
          kind: 'export-work',
          state: 'succeeded',
          result: { snapshotId: 'snap-paused' },
        },
      };
    if (r.path === 'work-snapshots/snap-paused/downloads' && r.method === 'POST') {
      transferId = r.headers['x-piwork-transfer-id']!;
      await preparation.promise;
      ready = true;
      return { json: transfer() };
    }
    if (transferId && r.path === `downloads/${transferId}`)
      return offline
        ? { status: 503, json: { message: 'Transfer status interrupted' } }
        : {
            json: {
              ...transfer(),
              kind: 'download',
              phase: ready ? 'ready' : 'downloading',
              transferred: ready ? bytes.length : 1,
              total: bytes.length,
            },
          };
    if (transferId && r.path === `downloads/${transferId}/content`)
      return {
        body: bytes,
        headers: {
          'content-type': 'application/vnd.piwork.work-package',
          'content-disposition': 'attachment; filename="paused.work"',
        },
      };
  });
  page.on('download', () => {
    downloads++;
  });
  await findPreviousExport(page);
  await page.locator('#snapshot-query').fill('snap-paused');
  await button(page, 'lookup-snapshot').click();
  await button(page, 'download-work').click();
  await exportDetails(page);
  await expect(button(page, 'pause-export-flow')).toBeVisible();
  await button(page, 'pause-export-flow').click();
  await button(page, 'check-download').click();
  await expect(page.locator('#task-inspector')).toContainText('Transfer status interrupted');
  offline = false;
  await button(page, 'check-download').click();
  await expect(button(page, 'resume-export-flow')).toBeVisible();
  preparation.resolve();
  await expect.poll(() => api(page, "return adapter.downloads.get('snap-paused')?.ready")).toBe(true);
  assert.equal(downloads, 0);
  const completed = page.waitForEvent('download');
  await button(page, 'resume-export-flow').click();
  assert.deepEqual(await readFile((await (await completed).path())!), bytes);
  assert.equal(downloads, 1);
  assert.deepEqual(
    requests.filter(r => r.method === 'POST').map(r => r.path),
    ['work-snapshots/snap-paused/downloads'],
  );
});

test('stopped Export delivers current content once despite a known old snapshot, and exact old selection stays old', async t => {
  const packages: Record<string, Buffer> = {
    'snap-old': Buffer.from('old snapshot bytes'),
    'snap-new': Buffer.from('current snapshot bytes'),
  };
  const transfers = new Map<string, string>();
  let downloadEvents = 0;
  const metadata = (id: string) => ({
    snapshotId: id,
    operationId: `op-${id}`,
    workId: 'work-1',
    state: 'succeeded',
    size: packages[id]!.length,
    digest: createHash('sha256').update(packages[id]!).digest('hex'),
    expiresAt: '2099-01-01T00:00:00Z',
  });
  const ready = (snapshotId: string, transferId: string) => {
    const value = metadata(snapshotId);
    return { transferId, workId: value.workId, snapshotId, size: value.size, digest: value.digest, ready: true };
  };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' || r.path === 'works/work-1') {
      const work = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
      return { json: r.path === 'works' ? { works: [work] } : work };
    }
    if (r.path === 'works/work-1/exports' && r.method === 'POST')
      return { json: { workId: 'work-1', operationId: 'op-snap-new', snapshotId: 'snap-new' } };
    for (const snapshotId of Object.keys(packages)) {
      if (r.path === `work-snapshots/${snapshotId}`) return { json: metadata(snapshotId) };
      if (r.path === `operations/op-${snapshotId}`)
        return {
          json: {
            operationId: `op-${snapshotId}`,
            workId: 'work-1',
            type: 'export_work',
            state: 'succeeded',
            result: { snapshotId },
          },
        };
      if (r.path === `work-snapshots/${snapshotId}/downloads` && r.method === 'POST') {
        const transferId = r.headers['x-piwork-transfer-id']!;
        transfers.set(snapshotId, transferId);
        return { json: ready(snapshotId, transferId) };
      }
      const transferId = transfers.get(snapshotId);
      if (transferId && r.path === `downloads/${transferId}`)
        return {
          json: {
            ...ready(snapshotId, transferId),
            kind: 'download',
            phase: 'ready',
            transferred: packages[snapshotId]!.length,
            total: packages[snapshotId]!.length,
          },
        };
      if (transferId && r.path === `downloads/${transferId}/content`)
        return {
          body: packages[snapshotId],
          headers: {
            'content-type': 'application/vnd.piwork.work-package',
            'content-disposition': `attachment; filename="${snapshotId}.work"`,
          },
        };
    }
  });
  page.on('download', () => {
    downloadEvents++;
  });
  await findPreviousExport(page);
  await page.locator('#snapshot-query').fill('snap-old');
  await button(page, 'lookup-snapshot').click();
  await expect(page.locator('.export-snapshot')).toContainText('snap-old');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0, 'looking up an old snapshot must be read-only');
  await button(page, 'close-task-inspector').click();
  await button(page, 'work-menu').click();
  const currentDownload = page.waitForEvent('download');
  await button(page, 'export').click();
  const current = await currentDownload;
  assert.equal(await current.failure(), null);
  assert.deepEqual(await readFile((await current.path())!), packages['snap-new']);
  assert.equal(current.url(), `${base}/_desktop/api/downloads/${transfers.get('snap-new')}/content`);
  assert.equal(current.suggestedFilename(), 'snap-new.work');
  assert.equal(
    createHash('sha256')
      .update(await readFile((await current.path())!))
      .digest('hex'),
    metadata('snap-new').digest,
  );
  await expect(page.locator('.export-snapshot')).toHaveCount(0);
  await expect(button(page, 'save-export-file')).toHaveAttribute('data-id', 'snap-new');
  await expect(button(page, 'prepare-export')).toHaveCount(0);
  await exportDetails(page);
  await expect(button(page, 'save-export-file')).toHaveText('Download again');
  await button(page, 'check-download').click();
  assert.equal(downloadEvents, 1);
  await findPreviousExport(page);
  await button(page, 'show-export-progress').click();
  await expect(button(page, 'save-export-file')).toHaveAttribute('data-id', 'snap-new');
  assert.equal(downloadEvents, 1, 'reopening delivered progress does not create another delivery');
  await findPreviousExport(page);
  await page.locator('[data-action="view-snapshot"][data-id="snap-old"]').click();
  await expect(page.locator('.export-snapshot')).toContainText('snap-old');
  await expect(page.locator('.export-snapshot')).not.toContainText('snap-new');
  assert.equal(downloadEvents, 1, 'selecting an existing snapshot must not start a new delivery');
  const oldDownload = page.waitForEvent('download');
  await button(page, 'download-work').click();
  const old = await oldDownload;
  assert.equal(await old.failure(), null);
  assert.deepEqual(await readFile((await old.path())!), packages['snap-old']);
  assert.equal(old.url(), `${base}/_desktop/api/downloads/${transfers.get('snap-old')}/content`);
  assert.equal(old.suggestedFilename(), 'snap-old.work');
  assert.equal(
    createHash('sha256')
      .update(await readFile((await old.path())!))
      .digest('hex'),
    metadata('snap-old').digest,
  );
  assert.notEqual(transfers.get('snap-old'), transfers.get('snap-new'));
  assert.equal(downloadEvents, 2);
  assert.deepEqual(
    requests.filter(r => r.method === 'POST').map(r => r.path),
    ['works/work-1/exports', 'work-snapshots/snap-new/downloads', 'work-snapshots/snap-old/downloads'],
  );
  assert.deepEqual(
    requests.filter(r => r.path.endsWith('/content')).map(r => r.path),
    [`downloads/${transfers.get('snap-new')}/content`, `downloads/${transfers.get('snap-old')}/content`],
  );
});

for (const race of ['close-switch-work', 'lost-preparation', 'ready-before-post'] as const)
  test(`D19 export relay ${race} delivers the original package exactly once across late reads`, requiresNavigation('Works'), async t => {
    const preparation = deferred();
    t.after(async () => preparation.resolve());
    const bytes = Buffer.from(`verified original package for ${race}`),
      digest = createHash('sha256').update(bytes).digest('hex');
    const snapshotId = 'snap-current-race',
      oldSnapshotId = 'snap-older-race',
      operationId = 'export-original-race';
    let transferId = '',
      ready = false,
      downloadEvents = 0,
      observationFailure = race === 'lost-preparation';
    const snapshotResponses: string[] = [];
    const stopped = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
    const other = { id: 'work-2', name: 'Other Work', observedState: 'stopped', desiredState: 'stopped' };
    const packageMetadata = (id: string) => ({
      snapshotId: id,
      operationId: id === snapshotId ? operationId : 'export-older-race',
      workId: 'work-1',
      state: 'succeeded',
      size: bytes.length,
      digest,
      expiresAt: '2099-01-01T00:00:00Z',
    });
    const transfer = () => ({ transferId, snapshotId, workId: 'work-1', size: bytes.length, digest, ready: true });
    const { page, requests } = await fixture(t, async r => {
      if (r.path === 'works') return { json: { works: [stopped, other] } };
      if (r.path === 'works/work-1') return { json: stopped };
      if (r.path === 'works/work-2') return { json: other };
      if (r.path === 'works/work-1/exports' && r.method === 'POST')
        return { json: { workId: 'work-1', operationId, snapshotId } };
      if (r.path === `operations/${operationId}`)
        return { json: { operationId, workId: 'work-1', kind: 'export-work', state: 'succeeded', result: { snapshotId } } };
      if (r.path === `work-snapshots/${snapshotId}` || r.path === `work-snapshots/${oldSnapshotId}`)
        return { json: packageMetadata(r.path.split('/')[1]!) };
      if (r.path === `work-snapshots/${snapshotId}/downloads` && r.method === 'POST') {
        transferId = r.headers['x-piwork-transfer-id']!;
        if (race === 'lost-preparation') return { abort: true };
        await preparation.promise;
        return { json: transfer() };
      }
      if (transferId && r.path === `downloads/${transferId}`)
        return observationFailure
          ? { status: 503, json: { message: 'Original transfer observation unavailable' } }
          : {
              json: {
                transferId,
                kind: 'download',
                phase: ready ? 'ready' : 'downloading',
                transferred: ready ? bytes.length : 1,
                total: bytes.length,
                ...(ready ? transfer() : {}),
              },
            };
      if (transferId && r.path === `downloads/${transferId}/content`)
        return {
          body: bytes,
          headers: {
            'content-type': 'application/vnd.piwork.work-package',
            'content-disposition': 'attachment; filename="original-race.work"',
            'content-length': String(bytes.length),
          },
        };
    });
    page.on('download', () => {
      downloadEvents++;
    });
    page.on('response', response => {
      const match = /^\/_desktop\/api\/work-snapshots\/([^/]+)$/.exec(new URL(response.url()).pathname);
      if (match) snapshotResponses.push(match[1]!);
    });
    if (race !== 'ready-before-post') await api(page, `await adapter.fetchSnapshot('${oldSnapshotId}')`);
    await button(page, 'work-menu').click();
    await button(page, 'export').click();
    await exportDetails(page);
    await expect.poll(() => transferId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(page.locator('.export-snapshot')).toHaveCount(0);
    assert.equal(await api(page, `return adapter.downloads.get('${snapshotId}')?.snapshotId`), snapshotId);
    if (race === 'ready-before-post') await api(page, `await adapter.fetchSnapshot('${oldSnapshotId}')`);
    // Assert actual browser response arrival, not the adapter's presentation order:
    // accepted Export may prepend its snapshot even when old metadata arrived first.
    assert.ok(snapshotResponses.includes(snapshotId));
    assert.ok(snapshotResponses.includes(oldSnapshotId));
    assert.equal(snapshotResponses.indexOf(oldSnapshotId) < snapshotResponses.indexOf(snapshotId), race !== 'ready-before-post');
    assert.deepEqual(
      new Set(await api(page, 'return adapter.state.snapshots.map(snapshot => snapshot.id)')),
      new Set([snapshotId, oldSnapshotId]),
    );
    await expect(page.locator('.export-snapshot')).toHaveCount(0);
    assert.equal(await api(page, `return adapter.downloads.get('${snapshotId}')?.snapshotId`), snapshotId);
    assert.equal(downloadEvents, 0);
    assert.equal(requests.filter(r => r.path.endsWith('/content')).length, 0);
    const delivered = page.waitForEvent('download');
    if (race === 'close-switch-work') {
      await button(page, 'close-task-inspector').click();
      await backToWorks(page);
      await page.locator('.work-name[data-id="work-2"]').click();
      await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
      ready = true;
      preparation.resolve();
    } else if (race === 'lost-preparation') {
      await expect.poll(() => api(page, `return !!adapter.downloads.get('${snapshotId}')?.error`)).toBe(true);
      await expect(page.locator('#task-inspector')).toContainText('Original transfer observation unavailable');
      observationFailure = false;
      ready = true;
      const beforeCheck = requests.length;
      await button(page, 'check-export-flow').click();
      assert.ok(
        requests.slice(beforeCheck).every(r => r.method === 'GET'),
        'Check must only read the original IDs',
      );
    } else {
      ready = true;
      await button(page, 'check-download').click();
    }
    const download = await delivered,
      saved = await readFile((await download.path())!);
    assert.equal(await download.failure(), null);
    assert.equal(download.url(), `${base}/_desktop/api/downloads/${transferId}/content`);
    assert.equal(download.suggestedFilename(), 'original-race.work');
    assert.deepEqual(saved, bytes);
    assert.equal(createHash('sha256').update(saved).digest('hex'), digest);
    if (race === 'ready-before-post') {
      assert.equal(
        await api(page, `return adapter.downloads.get('${snapshotId}').pending`),
        true,
        'GET must deliver while the original POST is still pending',
      );
      preparation.resolve();
    }
    await expect.poll(() => api(page, `return adapter.downloads.get('${snapshotId}').pending`)).toBe(false);
    await api(page, `await adapter.checkDownload('${snapshotId}'); await adapter.checkDownload('${snapshotId}');`);
    assert.equal(downloadEvents, 1, 'late POST and repeated original GETs cannot repeat delivery');
    assert.deepEqual(
      requests.filter(r => r.method === 'POST').map(r => r.path),
      ['works/work-1/exports', `work-snapshots/${snapshotId}/downloads`],
    );
    assert.deepEqual(
      requests.filter(r => r.path.endsWith('/content')).map(r => r.path),
      [`downloads/${transferId}/content`],
    );
    const snapshotReads = requests.filter(r => /^work-snapshots\/[^/]+$/.test(r.path));
    assert.equal(snapshotReads.filter(r => r.path === `work-snapshots/${oldSnapshotId}`).length, 1);
    assert.ok(snapshotReads.filter(r => r.path === `work-snapshots/${snapshotId}`).length >= 1);
    assert.ok(
      requests
        .filter(r => r.path.startsWith('downloads/'))
        .every(r => r.path === `downloads/${transferId}` || r.path === `downloads/${transferId}/content`),
    );
    assert.equal(requests.filter(r => r.path === `work-snapshots/${oldSnapshotId}/downloads`).length, 0);
    if (race === 'close-switch-work') {
      await expect(page).toHaveURL(/#\/work\/work-2$/);
      await expect(page.locator('#task-inspector')).toHaveCount(0);
    }
    if (race === 'ready-before-post') {
      await findPreviousExport(page);
      await page.locator(`[data-action="view-snapshot"][data-id="${oldSnapshotId}"]`).click();
      await expect(page.locator('.export-snapshot')).toContainText(oldSnapshotId);
      await expect(page.locator('.export-snapshot')).not.toContainText(snapshotId);
      await expect(button(page, 'download-work')).toHaveAttribute('data-id', oldSnapshotId);
      assert.equal(downloadEvents, 1, 'selecting the late old snapshot is read-only');
      assert.equal(requests.filter(r => r.method === 'POST').length, 2);
    }
    t.diagnostic(
      JSON.stringify({
        race,
        export: operationId,
        snapshotId,
        transferId,
        snapshotResponseOrder: snapshotResponses,
        requests: requests
          .filter(r => r.path.endsWith('/exports') || r.path.startsWith('work-snapshots/') || r.path.startsWith('downloads/'))
          .map(r => `${r.method} ${r.path}`),
      }),
    );
  });

for (const action of ['inspect', 'import', 'query', 'cleanup', 'export'] as const)
  test(`D17/D18 ${action} retains original transfer or acceptance identity through delayed response`, requiresNavigation('Works'), async t => {
    const gate = deferred(),
      read = deferred();
    t.after(async () => {
      gate.resolve();
      read.resolve();
    });
    let armed = false,
      accepted = false,
      id = 'transfer-original';
    const { page, requests } = await fixture(t, async r => {
      if (r.path === 'works' || r.path === 'works/work-1') {
        if (accepted) await read.promise;
        const raw = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
        return { json: r.path === 'works' ? { works: [raw] } : raw };
      }
      if (r.path === 'work-packages' && r.method === 'POST') {
        id = r.headers['x-piwork-transfer-id']!;
        await gate.promise;
        return { json: { transferId: id, summary: { sourceName: 'actual inspected' } } };
      }
      if (r.path === `work-packages/${id}`) {
        if (armed) await gate.promise;
        return { json: { transferId: id, phase: action === 'query' ? 'accepted' : 'ready', transferred: 4 } };
      }
      if (r.path === 'work-imports' || r.path === 'works/work-1/exports') {
        await gate.promise;
        accepted = true;
        return {
          json: {
            operationId: 'op-' + action,
            workId: 'work-1',
            ...(action === 'export' ? { snapshotId: 'snapshot-original' } : {}),
          },
        };
      }
      if (action === 'export' && r.path === 'operations/op-export')
        return {
          json: {
            operationId: 'op-export',
            workId: 'work-1',
            type: 'export_work',
            state: 'running',
            result: { snapshotId: 'snapshot-original' },
          },
        };
      if (action === 'export' && r.path === 'work-snapshots/snapshot-original') {
        await read.promise;
        return {
          json: {
            snapshotId: 'snapshot-original',
            workId: 'work-1',
            operationId: 'op-export',
            state: 'preparing',
            size: null,
            digest: null,
            expiresAt: null,
          },
        };
      }
    });
    await backToWorks(page);
    if (action === 'export') {
      await button(page, 'work-menu').click();
      armed = true;
      await button(page, 'export').click();
    } else if (action === 'cleanup') {
      await api(page, `adapter.cleanupPending.set('${id}',{message:'Cleanup not confirmed',localSession:'local-session-csrf'})`);
      await button(page, 'connection').click();
      await button(page, 'close-modal').click();
      armed = true;
      await button(page, 'retry-inspection-cleanup').click();
    } else {
      await button(page, 'import').click();
      if (action === 'inspect') {
        armed = true;
        await page
          .locator('#work-file-input')
          .setInputFiles({ name: 'fixture.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('byte') });
      } else {
        await api(
          page,
          `adapter.inspection={sourceName:'fixture'};adapter.inspectionTransfer='${id}';adapter.inspectionContext={id:'${id}',nonce:1,core:'http://core.test',localSession:'local-session-csrf',ready:true,anonymous:false,importState:'${action === 'query' ? 'unknown' : 'unsubmitted'}'};`,
        );
        await api(page, "adapter['emit']()");
        if (action === 'import') {
          armed = true;
          await button(page, 'confirm-import').click();
        } else armed = true;
      }
    }
    if (action === 'export') {
      await expect(page.locator('#task-inspector')).toContainText('Starting export');
      await expect(button(page, 'prepare-export')).toHaveCount(0);
    } else if (action === 'inspect') {
      const transfer = page.locator('#modal [data-pending-action~="work-file-input"]');
      await expect(transfer).toHaveAttribute('aria-busy', 'true');
      await expect(transfer.locator('.pending-dots')).toHaveCount(1);
      await expect(transfer).toContainText('Uploading the package');
      await expect(page.locator('#modal')).toContainText('0 B / 4 B');
      await expect(page.locator('#modal progress[aria-label="Transfer bytes"]')).toHaveAttribute('max', '4');
      await expect(page.locator('#modal progress[aria-label="Transfer bytes"]')).toHaveAttribute('value', '0');
      await expect.poll(() => requests.filter(r => r.path === 'work-packages' && r.method === 'POST').length).toBe(1);
      assert.equal(await api(page, 'return adapter.inspectionTransfer'), id);
      assert.equal(await api(page, 'return adapter.inspectionContext.id'), id);
    } else if (action === 'query') {
      // An unknown import keeps its identity and offers no second submission.
      await expect(page.locator('#modal')).toContainText('not confirmed');
      await expect(button(page, 'confirm-import')).toHaveCount(0);
      await expect(page.locator('#modal [data-action="check-inspection-import"]')).toHaveCount(0);
      assert.equal(requests.filter(r => r.path === 'work-imports').length, 0);
      gate.resolve();
    } else if (action === 'import') await expect(button(page, 'confirm-import').locator('[role="status"]')).toHaveCount(1);
    else await expect(button(page, 'retry-inspection-cleanup').locator('[role="status"]')).toHaveCount(1);
    gate.resolve();
    if (action === 'export' || action === 'import') {
      if (action === 'export') {
        // The accepted original ID is proved by its actual read, not diagnostic text in progress Details.
        await expect.poll(() => requests.some(r => r.method === 'GET' && r.path === 'operations/op-export')).toBe(true);
        assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'works/work-1/exports').length, 1);
        await exportDetails(page);
        await expect(page.locator('#task-inspector.export-panel')).toContainText('Recovery Work');
        await expect(page.locator('#task-inspector.export-panel')).not.toContainText('op-export');
        await expect(page.locator('#task-inspector.export-panel')).not.toContainText('snapshot-original');
      } else {
        await expect(page.locator('#modal .import-name-feedback')).toBeVisible();
        assert.equal(await api(page, 'return adapter.inspectionContext.operationId'), 'op-import');
      }
      assert.equal(requests.filter(r => r.path === 'work-imports' || r.path.endsWith('/exports')).length, 1);
      read.resolve();
    } else if (action === 'inspect') {
      await expect(page.locator('#modal')).toContainText('verified locally');
      await expect(page.locator('#modal [data-pending-action~="work-file-input"]')).toHaveCount(0);
      await expect(page.locator('.import-result')).toContainText('actual inspected');
      await expect(page.locator('#modal progress')).toHaveCount(0);
      assert.equal(await api(page, 'return adapter.inspectionTransfer'), id);
      assert.equal(requests.filter(r => r.path === 'work-packages' && r.method === 'POST').length, 1);
    }
  });

test('Export progress permits Account opening and restores its actual expanded/focus state', requiresNavigation('Works'), async t => {
  const stopped = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: [stopped] } };
    if (r.path === 'works/work-1') return { json: stopped };
    if (r.path === 'works/work-1/exports' && r.method === 'POST')
      return { json: { workId: 'work-1', operationId: 'export-original', snapshotId: 'snapshot-original' } };
    if (r.path === 'operations/export-original')
      return {
        json: {
          operationId: 'export-original',
          workId: 'work-1',
          kind: 'export-work',
          state: 'running',
          result: { snapshotId: 'snapshot-original' },
        },
      };
    if (r.path === 'work-snapshots/snapshot-original')
      return { json: { snapshotId: 'snapshot-original', workId: 'work-1', operationId: 'export-original', state: 'preparing' } };
  });
  await backToWorks(page);
  await expect(page.locator('.works-page')).toBeVisible();
  await page.locator('.work-row [data-action="work-menu"][data-id="work-1"]').click();
  await expect(page.locator('#modal [data-action="pi-requests"]')).toHaveCount(0);
  await button(page, 'export').click();
  await expect(page.locator('#task-inspector.export-panel')).toBeVisible();
  await expect.poll(() => requests.some(r => r.path === 'operations/export-original' && r.method === 'GET')).toBe(true);
  await expect(page.locator('#task-inspector.export-panel')).toContainText('Recovery Work');
  await expect(page.locator('#task-inspector.export-panel')).not.toContainText('export-original');
  assert.equal(await page.locator('#task-inspector').evaluate(dialog => dialog.matches(':modal')), false);
  await expect(page.locator('.notice-success')).toHaveCount(0);
  const account = button(page, 'account');
  await account.click();
  await expect(account).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(account).toHaveAttribute('aria-expanded', 'false');
  await expect(account).toBeFocused();
  await expect(page.locator('#task-inspector')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#task-inspector')).toHaveCount(0);
  await button(page, 'work-menu').click();
  await button(page, 'show-export-progress').click();
  await expect(page.locator('#task-inspector')).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works/work-1/exports' && r.method === 'POST').length, 1);
  assert.equal(
    requests.filter(
      r =>
        r.method !== 'GET' &&
        (r.path.endsWith('/stop') || r.path.endsWith('/start') || r.path.endsWith('/apply') || r.path.endsWith('/cancel')),
    ).length,
    0,
  );
});

test('DWUI-OPREC-002 orphaned imports and deletions remain reachable after reload, search and an empty list', requiresNavigation('Works'), async t => {
  let empty = false;
  const records = [
    { operationId: 'import-original', workId: 'work-import', type: 'Import Work' },
    { operationId: 'delete-original', workId: 'work-deleted', type: 'Work action' },
    ...['2', '3', '4'].map(id => ({ operationId: `import-${id}`, workId: `work-import-${id}`, type: 'Import Work' })),
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: records } };
    if (r.path.startsWith('operations/')) {
      const id = r.path.split('/')[1]!;
      const record = records.find(item => item.operationId === id)!;
      return {
        json: {
          operationId: id,
          workId: record.workId,
          kind: id === 'delete-original' ? 'delete-work' : 'import-work',
          state: id === 'delete-original' ? 'failed' : 'running',
          ...(id === 'delete-original' ? { error: { message: 'Cleanup failed safely' } } : {}),
        },
      };
    }
    if (r.path === 'works')
      return {
        json: { works: empty ? [] : [{ id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' }] },
      };
  });
  await backToWorks(page);
  await api(page, 'await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))');
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="import-original"]')).toContainText('Import Work');
  await expect(page.locator('.recovery-task[data-operation-id="import-original"]')).toContainText('Task 1');
  await expect(page.locator('.recovery-task[data-operation-id="delete-original"]')).toContainText('Cleanup failed safely');
  await expect(page.locator('.recovery-tasks > details')).toContainText('Show 2 more tasks');
  // The helper already expanded the tail; a second toggle would collapse it.
  await expect(page.locator('.recovery-task[data-operation-id="import-4"]')).toBeVisible();
  await expect(page.locator('.recovery-task[data-operation-id="import-4"]')).toContainText('Task 5');
  await page.locator('#search').fill('not-a-match');
  await expect(page.locator('.recovery-task[data-operation-id="import-original"]')).toBeVisible();
  empty = true;
  await api(page, 'await adapter.listWorks()');
  await expect(page.locator('.recovery-task[data-operation-id="delete-original"]')).toBeVisible();
  await page.reload();
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="import-original"]')).toBeVisible();
  await page.locator('.recovery-task[data-operation-id="import-original"] [data-action="check-task-operation"]').click();
  await page.locator('.recovery-task[data-operation-id="import-original"] [data-action="operation"]').click();
  await expect(page.locator('#task-inspector')).toContainText('Import Work');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

for (const suspended of [false, true])
  test(`DWUI-OPREC-002 an unknown Import recovers acceptance with dialog observation ${suspended ? 'paused' : 'active'}`, requiresNavigation('Works'), async t => {
    const { page, requests } = await fixture(t, r => {
      if (r.path === 'work-packages/transfer-original')
        return {
          json: {
            transferId: 'transfer-original',
            phase: 'accepted',
            operationId: 'import-recovered',
            workId: 'work-import',
            name: 'Imported name',
            localRecordSaved: true,
          },
        };
      if (r.path === 'operations/import-recovered')
        return { json: { operationId: 'import-recovered', workId: 'work-import', kind: 'import-work', state: 'running' } };
    });
    await backToWorks(page);
    await api(
      page,
      "adapter.inspectionTransfer='transfer-original'; adapter.inspectionContext={id:'transfer-original',nonce:1,core:'http://core.test',localSession:'local-session-csrf',ready:true,anonymous:false,importState:'unknown'}; adapter.emit()",
    );
    if (suspended) await api(page, 'adapter.suspendImportObservation()');
    await openWorksTasks(page);
    await expect(page.locator('.recovery-task[data-transfer-id="transfer-original"]')).toContainText('Result unknown');
    await page.locator('.recovery-task[data-transfer-id="transfer-original"] [data-action="check-inspection-import"]').click();
    await expect(page.locator('.recovery-task[data-operation-id="import-recovered"]')).toContainText('Imported name');
    assert.equal(await api(page, 'return adapter.inspectionContext.operationId'), 'import-recovered');
    assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'work-imports').length, 0);
  });

test('DWUI-OPREC-001 a previous snapshot is found only within the original Work', async t => {
  const bytes = Buffer.from('old!');
  let transferId = '';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'work-snapshots/snapshot-other')
      return {
        json: {
          snapshotId: 'snapshot-other',
          workId: 'work-other',
          operationId: 'op-other',
          state: 'succeeded',
          size: 4,
          digest: 'hash',
          expiresAt: '2099-01-01T00:00:00Z',
        },
      };
    if (r.path === 'work-snapshots/snapshot-original')
      return {
        json: {
          snapshotId: 'snapshot-original',
          workId: 'work-1',
          operationId: 'op-original',
          state: 'succeeded',
          size: 4,
          digest: 'hash',
          expiresAt: '2099-01-01T00:00:00Z',
        },
      };
    if (r.path === 'operations/op-original')
      return {
        json: {
          operationId: 'op-original',
          workId: 'work-1',
          kind: 'export-work',
          state: 'succeeded',
          result: { snapshotId: 'snapshot-original' },
        },
      };
    if (r.path === 'work-snapshots/snapshot-original/downloads' && r.method === 'POST') {
      transferId = r.headers['x-piwork-transfer-id']!;
      return { json: { transferId, workId: 'work-1', snapshotId: 'snapshot-original', size: 4, digest: 'hash', ready: true } };
    }
    if (transferId && r.path === `downloads/${transferId}`)
      return {
        json: {
          transferId,
          workId: 'work-1',
          snapshotId: 'snapshot-original',
          size: 4,
          digest: 'hash',
          ready: true,
          kind: 'download',
          phase: 'ready',
          transferred: 4,
          total: 4,
        },
      };
    if (transferId && r.path === `downloads/${transferId}/content`)
      return {
        body: bytes,
        headers: {
          'content-type': 'application/vnd.piwork.work-package',
          'content-disposition': 'attachment; filename="original.work"',
        },
      };
  });
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'find-previous-export').click();
  await expect(page.getByRole('region', { name: 'Find a previous export' })).toBeVisible();
  await expect(page.locator('.export-recovery-intro')).toBeVisible();
  await expect(page.locator('#snapshot-query')).toBeVisible();

  await page.locator('#snapshot-query').fill('snapshot-other');
  await button(page, 'lookup-snapshot').click();
  await expect(page.locator('#task-inspector')).toContainText('does not match');
  assert.equal(await api(page, "return !!adapter.getSnapshot('snapshot-other')"), false);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  await page.locator('#snapshot-query').fill('snapshot-original');
  await button(page, 'lookup-snapshot').click();
  await expect(page.locator('.export-recovery')).toBeVisible();
  const lookupBox = await page.locator('#snapshot-query').boundingBox(),
    factsBox = await page.locator('.export-recovery-facts').boundingBox();
  assert.ok(lookupBox && factsBox && lookupBox.y < factsBox.y, 'snapshot lookup stays before the recovered facts');
  await expect(page.locator('.export-recovery-heading')).toHaveText('Work package');
  const facts = page.locator('.export-snapshot');
  await expect(facts).toContainText('snapshot-original');
  await expect(facts).toContainText('op-original');
  await expect(facts).toContainText('verified');
  await expect(facts).toContainText('4');
  await expect(facts).toContainText('2099-01-01T00:00:00Z');
  await expect(page.locator('[data-action=download-work]')).toHaveAttribute('data-id', 'snapshot-original');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/exports')).length, 0);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);

  const completed = page.waitForEvent('download');
  await button(page, 'download-work').click();
  assert.deepEqual(await readFile((await (await completed).path())!), bytes);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/exports')).length, 0);
  assert.deepEqual(
    requests.filter(r => r.method === 'POST').map(r => r.path),
    ['work-snapshots/snapshot-original/downloads'],
  );
});

test('original snapshot lookup survives late stopped-Work Service hydration without replaying a write', async t => {
  const services = deferred(),
    snapshot = deferred();
  t.after(async () => {
    services.resolve();
    snapshot.resolve();
  });
  let servicesStarted = false,
    snapshotStarted = false;
  const work = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped', controlVersion: 2 };
  const { page, requests } = await fixture(
    t,
    async r => {
      if (r.path === 'works') return { json: { works: [work] } };
      if (r.path === 'works/work-1') return { json: work };
      if (r.path === 'works/work-1/services') {
        servicesStarted = true;
        await services.promise;
        return {
          json: {
            services: [
              {
                serviceId: 'late-service',
                name: 'Original stopped Service',
                enabled: true,
                observedState: 'stopped',
                access: { hostname: 'synthetic.work.test', ports: [{ port: 80, url: 'http://synthetic.work.test' }] },
              },
            ],
          },
        };
      }
      if (r.path === 'work-snapshots/original-snapshot') {
        snapshotStarted = true;
        await snapshot.promise;
        return {
          json: {
            snapshotId: 'original-snapshot',
            operationId: 'original-export',
            workId: 'work-1',
            state: 'succeeded',
            size: 42,
            digest: 'a'.repeat(64),
            expiresAt: '2099-01-01T00:00:00Z',
          },
        };
      }
    },
    false,
    false,
  );
  await expect.poll(() => servicesStarted).toBe(true);
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="work-info"]').click();
  await expect(page.locator('.work-inspector')).toBeVisible();
  await button(page, 'find-previous-export').click();
  await page.locator('#snapshot-query').fill('original-snapshot');
  await button(page, 'lookup-snapshot').click();
  await expect.poll(() => snapshotStarted).toBe(true);
  services.resolve();
  await expect(page.locator('.work-read-feedback')).toHaveCount(0);
  await expect(page.locator('#task-inspector #snapshot-query')).toHaveValue('original-snapshot');
  snapshot.resolve();
  await expect(page.locator('#task-inspector .export-snapshot')).toBeVisible();
  await expect(page.locator('#task-inspector .export-snapshot')).toContainText('original-snapshot');
  await expect(page.locator('#task-inspector .export-snapshot')).toContainText('original-export');
  assert.equal(requests.filter(r => r.path === 'work-snapshots/original-snapshot' && r.method === 'GET').length, 1);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('D19 lost preparation response and observation failure recover the original transfer without another POST', async t => {
  let ready = false,
    readFailure = true,
    postID = '';
  const digest = 'a'.repeat(64);
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'work-snapshots/snap-recover')
      return {
        json: {
          snapshotId: 'snap-recover',
          workId: 'work-1',
          operationId: 'op-recover',
          state: 'succeeded',
          size: 30,
          digest,
          expiresAt: '2099-01-01T00:00:00Z',
        },
      };
    if (r.path === 'work-snapshots/snap-recover/downloads' && r.method === 'POST') {
      postID = r.headers['x-piwork-transfer-id']!;
      return { abort: true };
    }
    if (r.path === `downloads/${postID}`)
      return readFailure
        ? { status: 503, json: { message: 'observation offline' } }
        : {
            json: {
              transferId: postID,
              kind: 'download',
              phase: ready ? 'ready' : 'validating',
              transferred: 30,
              total: 30,
              ...(ready ? { workId: 'work-1', snapshotId: 'snap-recover', size: 30, digest, ready: true } : {}),
            },
          };
  });
  await api(page, "await adapter.fetchSnapshot('snap-recover'); await adapter.downloadSnapshot('snap-recover').catch(()=>{});");
  await expect.poll(() => api(page, "return !!adapter.downloads.get('snap-recover').error")).toBe(true);
  await assert.rejects(api(page, "await adapter.checkDownload('snap-recover')"));
  readFailure = false;
  await api(page, "await adapter.checkDownload('snap-recover');adapter.observeDownload('snap-recover')");
  await expect.poll(() => api(page, "return adapter.downloads.get('snap-recover').phase")).toBe('validating');
  ready = true;
  await expect.poll(() => api(page, "return !!adapter.downloads.get('snap-recover').ready")).toBe(true);
  const url = await api(page, "return await adapter.downloadSnapshot('snap-recover')");
  assert.equal(url, `/_desktop/api/downloads/${postID}/content`);
  assert.equal(requests.filter(r => r.method === 'POST').length, 1);
});

for (const exit of ['close', 'view', 'start'] as const)
  test(`C03 Import ${exit} preserves explicit Start and original identities`, requiresNavigation('Works'), async t => {
    let imported = false,
      started = false,
      ready = false;
    const original = { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
    const restored = () => ({
      id: 'imported',
      name: 'Imported sample',
      observedState: started ? (ready ? 'ready' : 'starting') : 'stopped',
      desiredState: started ? 'running' : 'stopped',
      controlVersion: started ? 2 : 1,
    });
    const { page, requests } = await fixture(t, r => {
      if (r.path === 'works') return { json: { works: imported ? [original, restored()] : [original] } };
      if (r.path === 'works/imported') return { json: restored() };
      if (r.path === 'work-packages' && r.method === 'POST')
        return {
          json: {
            transferId: r.headers['x-piwork-transfer-id'],
            summary: { sourceName: 'sample package', integrityVerified: true },
          },
        };
      if (r.path === 'work-imports') {
        imported = true;
        return { json: { operationId: 'c03-import', workId: 'imported' } };
      }
      if (r.path === 'operations/c03-import')
        return { json: { operationId: 'c03-import', workId: 'imported', kind: 'import-work', state: 'succeeded' } };
      if (r.path === 'works/imported/start') {
        started = true;
        return { json: { operationId: 'c03-start', workId: 'imported' } };
      }
      if (r.path === 'operations/c03-start')
        return {
          json: { operationId: 'c03-start', workId: 'imported', kind: 'start-work', state: ready ? 'succeeded' : 'running' },
        };
    });
    await backToWorks(page);
    await button(page, 'import').click();
    await page
      .locator('#work-file-input')
      .setInputFiles({
        name: 'sample.work',
        mimeType: 'application/vnd.piwork.work-package',
        buffer: Buffer.from('synthetic inspected package'),
      });
    await expect(page.locator('.import-result')).toContainText('sample package');
    await button(page, 'confirm-import').click();
    await button(page, 'check-operation').click();
    await page.locator('#modal [data-action="operation"]').click();
    await expect(page.locator('#task-inspector-title')).toHaveText('Imported · Not started');
    assert.equal(requests.filter(r => r.path.endsWith('/start') && r.method === 'POST').length, 0);
    if (exit === 'close') await button(page, 'close-task-inspector').click();
    if (exit === 'view') {
      await page.getByRole('link', { name: 'View Work', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Imported sample', exact: true })).toBeVisible();
    }
    if (exit === 'start') {
      await button(page, 'start-import-open').click();
      await expect(page.locator('#task-inspector')).toContainText('c03-import');
      await expect(page.locator('#task-inspector')).toContainText('c03-start');
      await expect(button(page, 'start-import-open')).toHaveCount(0);
      await expect(page).toHaveURL(/#\/works$/);
      ready = true;
      await button(page, 'check-work-progress').click();
      await expect(page.getByRole('heading', { name: 'Imported sample', exact: true })).toBeVisible();
    }
    assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 1);
    assert.equal(requests.filter(r => r.path === 'works/imported/start' && r.method === 'POST').length, exit === 'start' ? 1 : 0);
  });

for (const outcome of ['failed', 'observation-unknown', 'submission-unknown'] as const)
  test(`C03 Import Start ${outcome} preserves the original request and never opens before confirmed completion`, requiresNavigation('Works'), async t => {
    let imported = false,
      started = false,
      observed = 'stopped',
      startState = 'running',
      observationUnavailable = false;
    const importId = `c03-import-${outcome}`,
      startId = `c03-start-${outcome}`;
    const original = { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
    const restored = () => ({
      id: 'imported',
      name: 'Imported recovery',
      observedState: observed,
      desiredState: started ? 'running' : 'stopped',
      controlVersion: started ? 2 : 1,
    });
    const { page, requests } = await fixture(t, r => {
      if (r.path === 'works') return { json: { works: imported ? [original, restored()] : [original] } };
      if (r.path === 'works/imported') return { json: restored() };
      if (r.path === 'work-packages' && r.method === 'POST')
        return {
          json: {
            transferId: r.headers['x-piwork-transfer-id'],
            summary: { sourceName: 'recovery package', integrityVerified: true },
          },
        };
      if (r.path === 'work-imports' && r.method === 'POST') {
        imported = true;
        return { json: { operationId: importId, workId: 'imported' } };
      }
      if (r.path === `operations/${importId}`)
        return { json: { operationId: importId, workId: 'imported', kind: 'import-work', state: 'succeeded' } };
      if (r.path === 'works/imported/start' && r.method === 'POST') {
        started = true;
        observed = 'starting';
        return outcome === 'submission-unknown' ? { abort: true } : { json: { operationId: startId, workId: 'imported' } };
      }
      if (r.path === `operations/${startId}`)
        return observationUnavailable
          ? { status: 503, json: { message: 'Original Start observation temporarily unavailable' } }
          : { json: { operationId: startId, workId: 'imported', kind: 'start-work', state: startState } };
    });
    const submissions = () =>
      requests.filter(r => r.method === 'POST' && ['work-imports', 'works/imported/start'].includes(r.path)).map(r => r.path);
    await backToWorks(page);
    await button(page, 'import').click();
    await page
      .locator('#work-file-input')
      .setInputFiles({
        name: 'recovery.work',
        mimeType: 'application/vnd.piwork.work-package',
        buffer: Buffer.from('synthetic recovery package'),
      });
    await expect(page.locator('.import-result')).toContainText('recovery package');
    await button(page, 'confirm-import').click();
    await button(page, 'check-operation').click();
    await page.locator('#modal [data-action="operation"]').click();
    await expect(page.locator('#task-inspector-title')).toHaveText('Imported · Not started');
    assert.deepEqual(submissions(), ['work-imports']);
    await button(page, 'start-import-open').click();
    await expect(page.locator('#task-inspector')).toContainText(importId);
    await expect(button(page, 'start-import-open')).toHaveCount(0);
    await expect(page).toHaveURL(/#\/works$/);
    const progress = page.locator('#task-inspector [data-action="check-work-progress"][data-id="imported"]');
    if (outcome === 'submission-unknown') {
      await expect(page.locator('#task-inspector .object-control-progress')).toContainText('Result unknown');
      await expect(page.locator('#task-inspector .object-control-progress [data-action="operation"]')).toHaveCount(0);
      await progress.click();
      await expect(progress).toBeEnabled();
      await expect(page).toHaveURL(/#\/works$/);
      observed = 'ready';
      await progress.click();
      await expect(progress).toBeEnabled();
      await expect(page.locator('#task-inspector .object-control-progress')).toContainText(
        'Original outcome unknown · current target checked',
      );
      await expect(page).toHaveURL(/#\/works$/);
      assert.equal(
        requests.filter(r => r.path === `operations/${startId}`).length,
        0,
        'a lost acceptance must not invent a Start Operation ID',
      );
      await page.getByRole('link', { name: 'View Work', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Imported recovery', exact: true })).toBeVisible();
    } else {
      await expect(page.locator('#task-inspector')).toContainText(startId);
      if (outcome === 'failed') {
        startState = 'failed';
        observed = 'failed';
      } else observationUnavailable = true;
      await progress.click();
      await expect(progress).toBeEnabled();
      await expect(page.locator('#task-inspector .object-control-progress')).toContainText(
        outcome === 'failed' ? 'failed' : 'Original Start observation temporarily unavailable',
      );
      await expect(page).toHaveURL(/#\/works$/);
      await expect(page.locator('#task-inspector')).toContainText(importId);
      await expect(page.locator('#task-inspector')).toContainText(startId);
      await expect(page.locator('#task-inspector').getByRole('button', { name: 'Open Work', exact: true })).toHaveCount(0);
      if (outcome === 'observation-unknown') {
        observationUnavailable = false;
        startState = 'succeeded';
        await progress.click();
        await expect(progress).toBeEnabled();
        await expect(page).toHaveURL(/#\/works$/);
        await expect(page.locator('#task-inspector').getByRole('button', { name: 'Open Work', exact: true })).toHaveCount(0);
        assert.equal(await api(page, `return adapter.getOperation('${startId}').state`), 'succeeded');
        assert.equal(await api(page, "return adapter.getWork('imported').status"), 'Starting');
        observed = 'ready';
        await progress.click();
        await expect(page.getByRole('heading', { name: 'Imported recovery', exact: true })).toBeVisible();
        await expect(page).toHaveURL(/#\/work\/imported$/);
      } else {
        observed = 'ready';
        await progress.click();
        await expect(progress).toBeEnabled();
        await expect(page).toHaveURL(/#\/works$/);
        await expect(page.locator('#task-inspector')).toContainText(startId);
      }
    }
    assert.deepEqual(submissions(), ['work-imports', 'works/imported/start']);
  });
