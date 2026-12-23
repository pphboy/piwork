import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { deferred, fixture } from './feedback-fixture.js';
import { backToWorks } from './work-navigation.js';

const logId = 'log-export-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const archive = `${logId}/content`;
const bytes = Buffer.from('synthetic log package');

for (const width of [1440, 360]) test(`log export shares the ${width}px rail, recovers the same key and downloads the same archive`, async t => {
  const pending = deferred();
  t.after(async () => pending.resolve());
  let accepted = false, packing = true, reads = 0, failRead = true;
  let phase = 'ready';

  const { page, requests } = await fixture(t, async request => {
    if (request.path === 'log-exports' && request.method === 'POST') {
      if (!accepted) {
        accepted = true;
        return { abort: true };
      }
      return { status: 202, json: { exportId: logId, state: 'packing' } };
    }
    if (request.path === `log-exports/${archive}`) return { body: bytes, headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="archive.zip"' } };
    if (request.path !== `log-exports/${logId}`) return;
    reads++;
    if (reads === 1) return { json: { exportId: logId, state: 'packing', progress: { processedSources: 31, totalSources: 34 } } };
    if (packing) await pending.promise;
    if (failRead) {
      failRead = false;
      return { status: 503, json: { code: 'LOG_EXPORT_STORAGE_UNAVAILABLE', message: 'Original archive status unavailable' } };
    }
    return { json: { exportId: logId, state: phase, cutoffTime: '2026-11-01T12:00:00Z', complete: false,
      scope: { includeCoreLogs: true, ownedWorkCount: 3, sourceCount: 35 },
      progress: { processedSources: 34, totalSources: 34 }, warningCount: 17,
      warnings: [1, 2].map(() => ({ code: 'SOURCE_UNAVAILABLE', message: 'Synthetic source unavailable' })),
      result: phase === 'ready' ? { filename: 'archive.zip', size: bytes.length, expiresAt: '2100-01-01T00:00:00Z' } : null } };
  }, false, true, undefined, false, 'work-1', 'admin');
  await backToWorks(page);
  await page.setViewportSize({ width, height: width === 360 ? 480 : 900 });
  const panel = page.getByRole('region', { name: 'Export logs' });
  const account = page.locator('.works-toolbar [data-action="account"]');
  const open = async () => {
    await account.click();
    await page.getByRole('menuitem', { name: 'Export logs', exact: true }).click();
    await expect(panel).toBeVisible();
  };
  const posts = () => requests.filter(request => request.method === 'POST');
  let downloadCount = 0;
  page.on('download', () => downloadCount++);
  await open();
  await expect(panel).toContainText('Export result not confirmed');
  const close = panel.getByRole('button', { name: 'Close Export logs', exact: true });
  const headBox = await panel.locator('header').boundingBox();
  const closeBox = await close.boundingBox();
  assert.equal(headBox?.height, 44);
  assert.equal(closeBox?.width, 44);
  assert.equal(closeBox?.height, 44);
  await expect(panel.locator('footer button')).toHaveCount(1);
  await expect(page.locator('#modal:visible, .notice-host:visible')).toHaveCount(0);
  if (width === 360) await expect(page.locator('.works-page')).not.toBeVisible();
  else {
    const search = page.locator('#search');
    await search.fill('Recovery');
    await expect(search).toBeFocused();
  }
  await close.click();
  await expect(account).toBeFocused();
  await open();
  assert.equal(posts().length, 1, 'hiding and reopening unknown acceptance never retries');
  await panel.getByRole('button', { name: 'Retry same key' }).click();
  await expect(panel).toContainText('Creating archive');
  assert.equal(posts().length, 2);
  assert.equal(JSON.parse(posts()[0]!.body).idempotencyKey, JSON.parse(posts()[1]!.body).idempotencyKey);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  packing = false;
  pending.resolve();
  await expect.poll(() => reads).toBe(2);
  await open();
  await expect(panel).toContainText('Original archive status unavailable');
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Check status' }).click();
  const original = await download;
  assert.equal(await original.failure(), null);
  await expect(panel).toContainText('Processed 34/34 sources');
  await expect(panel).toContainText('17 gaps recorded');
  await expect(panel).toContainText('Download started');
  await panel.locator('details > summary').click();
  await expect(panel.getByText('Synthetic source unavailable', { exact: true })).toHaveCount(1);
  await expect(panel.getByText('archive.zip', { exact: true })).toBeVisible();
  await expect(panel.getByText('Core logs included · Your Works: 3 · Sources in scope: 35', { exact: true })).toBeVisible();
  await expect(page.locator('#modal:visible, .notice-host:visible')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await open();
  assert.equal(downloadCount, 1);
  const manual = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download again' }).click();
  assert.equal((await manual).url(), original.url());
  assert.equal(downloadCount, 2);
  assert.deepEqual(posts().map(request => request.path), ['log-exports', 'log-exports']);
  assert.ok(requests.filter(request => request.path.startsWith('log-exports/')).every(request => request.method === 'GET'));
  if (width === 1440) {
    // Reopening a persisted original after reload is GET-only and never hands it off automatically.
    phase = 'expired';
    await page.reload();
    await open();
    await expect(panel).toContainText('Export expired');
    await expect(panel.getByRole('button', { name: 'Start a new export' })).toBeVisible();
    await expect(panel.locator('[data-action="download-log-export"]')).toHaveCount(0);
    assert.equal(posts().length, 2);
    assert.equal(downloadCount, 2);
  }
});

test('a failed log export reopens the original; only explicit new export uses a new key', async t => {
  const late = deferred();
  t.after(() => late.resolve());
  const nextId = 'log-export-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  let creates = 0;
  let oldReads = 0;
  const { page, requests } = await fixture(t, async request => {
    if (request.path === 'log-exports' && request.method === 'POST') {
      creates++;
      return { status: 202, json: { exportId: creates === 1 ? logId : nextId, state: 'packing' } };
    }
    if (request.path === `log-exports/${nextId}`) return { json: { exportId: nextId, state: 'packing' } };
    if (request.path !== `log-exports/${logId}`) return;
    if (++oldReads === 1) return { json: { exportId: logId, state: 'failed', error: { message: 'Original export failed' } } };
    await late.promise;
    return { json: { exportId: logId, state: 'ready', result: { filename: 'old.zip' } } };
  }, false, true, undefined, false, 'work-1', 'admin');
  await backToWorks(page);
  const panel = page.getByRole('region', { name: 'Export logs' });
  const open = async () => {
    await page.locator('.works-toolbar [data-action="account"]').click();
    await page.getByRole('menuitem', { name: 'Export logs', exact: true }).click();
  };
  const posts = () => requests.filter(request => request.path === 'log-exports' && request.method === 'POST');
  const expectID = async (id: string) => {
    const details = panel.locator('details');
    if (await details.getAttribute('open') === null) await details.locator('summary').click();
    await expect(details.getByText(id, { exact: true })).toBeVisible();
  };
  await open();
  await expect(panel.getByRole('status')).toHaveText('Export failed');
  const originalKey = JSON.parse(posts()[0]!.body).idempotencyKey;
  const initialPosts = posts().length;
  assert.equal(initialPosts, 1);
  await panel.getByRole('button', { name: 'Close Export logs' }).click();
  await expect(panel).toHaveCount(0);
  await open();
  await expect(panel.getByRole('status')).toHaveText('Export failed');
  await expectID(logId);
  assert.equal(posts().length - initialPosts, 0);

  await panel.getByRole('button', { name: 'Check status' }).click();
  await expect.poll(() => oldReads).toBe(2);
  await panel.getByRole('button', { name: 'Start a new export' }).click();
  await expect(panel.getByRole('status')).toContainText('Creating archive');
  await expectID(nextId);
  assert.equal(posts().length - initialPosts, 1);
  const nextKey = JSON.parse(posts()[1]!.body).idempotencyKey;
  assert.ok(originalKey && nextKey);
  assert.notEqual(nextKey, originalKey);

  const oldResponse = page.waitForResponse(response => response.url().endsWith(`/log-exports/${logId}`));
  late.resolve();
  assert.equal(await (await oldResponse).finished(), null);
  await expectID(nextId);
  await expect(panel.getByRole('status')).toContainText('Creating archive');
  await expect(panel.getByText('old.zip', { exact: true })).toHaveCount(0);
  assert.equal(posts().length, 2);
});

test('log export account entry is absent for a non-administrator', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await backToWorks(page);
  await page.locator('.works-toolbar [data-action="account"]').click();
  await expect(page.locator('[role="menu"][data-menu-scope="global-account"]')).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Export logs' })).toHaveCount(0);
  assert.equal(requests.filter(request => request.path.startsWith('log-exports')).length, 0);
});
