import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const { exportPanelModel, renderExportPanel, renderExportRecoveryPanel, renderLogExportPanel } = await import(new URL('../browser/export-panel.js', import.meta.url).href);
const { inspectorPanel } = await import(new URL('../browser/work-inspector.js', import.meta.url).href);
const { chooseLocale } = await import(new URL('../browser/locale.js', import.meta.url).href);

function fixture(longName = false) {
  const work = { id: 'work-original', name: longName ? 'Very long original Work 名称 '.repeat(12) : 'Original Work' };
  const snapshot = { id: 'snapshot-original', workId: work.id, operationId: 'operation-original', status: 'verified', size: '42 bytes', filename: 'original.work', expiresAt: '2100-01-01T00:00:00Z' };
  const flow = { id: 'flow-original', workId: work.id, workName: work.name, identityEpoch: 1, mode: 'new', stopConfirmed: true, stopOperationId: 'stop-original', exportOperationId: snapshot.operationId, snapshotId: snapshot.id, transferId: 'transfer-original', phase: 'preparing', paused: false, terminal: false, error: '', autoDeliveryConsumed: false };
  const transfer = { transferId: flow.transferId, snapshotId: snapshot.id, workId: work.id, phase: 'receiving', transferred: 21, total: 42, pending: true, ready: false };
  return { work, flow, snapshot, transfer, activeFlow: flow, snapshots: [snapshot, { ...snapshot, id: 'snapshot-older' }, { ...snapshot, id: 'foreign-snapshot', workId: 'foreign-work' }], snapshotQuery: '' };
}

test('direct production renderer: progress Details has only same-task progress and controls', () => {
  chooseLocale('en');
  const input = fixture();
  const before = structuredClone(input);
  const panel = renderExportPanel(exportPanelModel(input));
  for (const id of [input.flow.stopOperationId, input.flow.exportOperationId, input.snapshot.id, input.transfer.transferId, 'snapshot-older']) {
    assert.ok(!panel.body.replace(/<[^>]*>/g, '').includes(id), `progress body excludes visible technical identity ${id}`);
  }
  assert.doesNotMatch(panel.body, /snapshot-query|export-snapshot|view-snapshot|lookup-snapshot|feedback/);
  assert.match(panel.body, /value="21" max="42"/);
  assert.match(panel.body, /data-action="check-export-flow"/);
  assert.match(panel.body, /data-action="pause-export-flow"/);
  assert.match(panel.body, /aria-busy="true"/);
  assert.match(panel.body, /private|credential/i);
  assert.equal(panel.footer, '');
  assert.deepEqual(input, before, 'rendering cannot mutate the flow or input');
  assert.deepEqual(renderExportPanel(exportPanelModel(input)), panel, 'hide/reopen reads the same task without effects');
});

test('unknown/paused/failed stop motion but retain original controls and locks', () => {
  const input = fixture();
  for (const phase of ['unknown', 'failed', 'revoked']) {
    input.flow.phase = phase;
    const panel = renderExportPanel(exportPanelModel(input));
    assert.doesNotMatch(panel.body, /aria-busy="true"/);
  }
  input.flow.phase = 'preparing';
  input.flow.paused = true;
  const panel = renderExportPanel(exportPanelModel(input));
  assert.match(panel.body, /data-action="resume-export-flow"/);
  assert.doesNotMatch(panel.body, /aria-busy="true"/);
  assert.equal(input.flow.paused, true);
});

test('original read issue remains local truth through Resume start', () => {
  const input = fixture();
  const flow = Object.assign(input.flow, { feedbackIssue: 'read' as const, feedbackError: 'Original read unavailable' });
  flow.error = 'Waiting for original stop';
  flow.paused = true;
  assert.equal(exportPanelModel(input).error, flow.feedbackError);
  flow.paused = false;
  flow.error = '';
  const panel = renderExportPanel(exportPanelModel(input));
  assert.match(panel.body, /Original read unavailable/);
  assert.doesNotMatch(panel.body, /aria-busy="true"/);
  assert.equal(exportPanelModel(input).flow, flow);
  delete (flow as Partial<typeof flow>).feedbackIssue;
  delete (flow as Partial<typeof flow>).feedbackError;
  assert.equal(exportPanelModel(input).error, '');
});

test('read-only model rejects another transfer, preserves original snapshot and expiry admission', () => {
  const input = fixture();
  input.transfer.ready = true;
  assert.equal(exportPanelModel(input).canSave, true);
  assert.equal(exportPanelModel({ ...input, activeFlow: { ...input.flow, workId: 'foreign-work' } }).busy, false);
  input.transfer.transferId = 'another-transfer';
  assert.equal(exportPanelModel(input).transfer, undefined);
  assert.equal(exportPanelModel(input).canSave, false);
  input.transfer.transferId = input.flow.transferId;
  input.transfer.snapshotId = 'another-snapshot';
  assert.equal(exportPanelModel(input).canSave, false);
  input.transfer.snapshotId = input.snapshot.id;
  input.transfer.workId = 'another-work';
  assert.equal(exportPanelModel(input).canSave, false);
  input.transfer.workId = input.work.id;
  input.snapshot.expiresAt = '2000-01-01T00:00:00Z';
  assert.equal(exportPanelModel(input).canSave, false);
  input.snapshot.workId = 'another-work';
  assert.equal(exportPanelModel(input).snapshot, undefined);
});

test('separately opened recovery preserves scoped IDs, lookup, old packages and privacy', () => {
  const input = fixture();
  const panel = renderExportRecoveryPanel(input);
  for (const id of [input.flow.stopOperationId, input.flow.exportOperationId, input.snapshot.id, input.transfer.transferId, 'snapshot-older']) assert.ok(panel.body.includes(id));
  assert.ok(!panel.body.includes('foreign-snapshot'));
  assert.match(panel.footer, /data-action="show-export-progress" data-id="flow-original" data-work-id="work-original"/);
  assert.match(panel.body, /id="snapshot-query"/);
  assert.match(panel.body, /data-action="lookup-snapshot" data-work-id="work-original"/);
  assert.match(panel.body, /private|credential/i);
  const withoutWork = renderExportRecoveryPanel({ snapshot: input.snapshot, transfer: input.transfer });
  assert.match(withoutWork.body, /data-action="lookup-snapshot" data-work-id="work-original"/);
  assert.ok(withoutWork.body.includes(input.snapshot.id));
});

test('recovery projection keeps original facts, separates known packages and leaves current progress untouched', () => {
  chooseLocale('en');
  const input = fixture();
  const before = structuredClone(input);
  const panel = renderExportRecoveryPanel(input);
  const facts = /<dl class="export-snapshot">([\s\S]*?)<\/dl>/.exec(panel.body)?.[1] || '';
  for (const fact of [input.snapshot.id, input.snapshot.status, input.snapshot.size, input.snapshot.expiresAt, input.snapshot.operationId, input.flow.stopOperationId, input.flow.transferId]) {
    assert.ok(facts.includes(fact), `original fact remains readable: ${fact}`);
  }
  assert.ok(!facts.includes('snapshot-older'), 'known packages stay outside the original snapshot facts');
  const known = /<section class="export-recovery-known">([\s\S]*?)<\/section>/.exec(panel.body)?.[1] || '';
  assert.ok(known.includes('snapshot-older'));
  assert.ok(!known.includes('foreign-snapshot'));
  assert.ok(panel.body.indexOf('id="snapshot-query"') < panel.body.indexOf('export-recovery-facts'), 'the original lookup precedes recovered facts');
  assert.match(panel.body, /<section class="export-recovery-facts"><h3 class="export-recovery-heading">Work package<\/h3>/);
  assert.deepEqual(input, before, 'recovery rendering cannot mutate the original task');

  // The current-task progress keeps its own projection and never borrows recovery content.
  const progress = renderExportPanel(exportPanelModel(input));
  assert.doesNotMatch(progress.body, /snapshot-query|export-snapshot|export-recovery|view-snapshot/);

  // A snapshot from another Work is never admitted as this Work's original package.
  const foreign = renderExportRecoveryPanel({ work: { id: 'foreign-work', name: 'Foreign Work' }, snapshot: input.snapshot, snapshots: input.snapshots });
  assert.doesNotMatch(foreign.body, /snapshot-original|snapshot-older/);
  assert.doesNotMatch(foreign.body, /export-recovery-facts|download-work|prepare-export/);

  // A verified same-Work snapshot keeps the existing legal download action in the footer.
  const downloaded = renderExportRecoveryPanel({ work: input.work, snapshot: input.snapshot });
  assert.match(downloaded.footer, /class="button primary" data-action="download-work" data-id="snapshot-original"/);
  assert.doesNotMatch(downloaded.footer, /close/);
  assert.doesNotMatch(downloaded.footer, /save-export-file|prepare-export/);
  assert.ok(downloaded.body.includes(input.snapshot.expiresAt));

  // Expiry keeps the original status/limits and never invents a download for an unavailable package.
  const expiredSnapshot = { ...input.snapshot, status: 'expired' as const, expiresAt: '2000-01-01T00:00:00Z' };
  const expired = renderExportRecoveryPanel({ work: input.work, snapshot: expiredSnapshot });
  assert.match(expired.body, /expired/i);
  assert.doesNotMatch(expired.footer, /data-action="download-work"/);
  assert.match(expired.footer, /class="button primary" data-action="prepare-export" data-id="work-original"/);
});

test('locale is read at render time and unavailable bytes never invent a percentage', () => {
  const input = fixture();
  chooseLocale('zh-CN');
  assert.match(renderExportPanel(exportPanelModel(input)).body, /详情/);
  chooseLocale('en');
  assert.match(renderExportPanel(exportPanelModel(input)).body, /Details/);
  for (const total of [0, -1, NaN, Infinity]) {
    input.transfer.total = total;
    assert.doesNotMatch(renderExportPanel(exportPanelModel(input)).body, /<progress/);
  }
  const unknownBytes = { ...input, transfer: { ...input.transfer, transferred: undefined, total: 42 } };
  assert.doesNotMatch(renderExportPanel(exportPanelModel(unknownBytes)).body, /<progress/);
});

// Browser coverage uses the directly imported production renderer, not app source extraction.
function shell(panel: { title: string; body: string; footer: string }, kind = 'export-panel') {
  const rail = inspectorPanel({ ...panel, id: 'task-inspector', kind, leading: '', close: '<button class="icon-button quiet" data-action="close-task-inspector" aria-label="Close inspector">×</button>' });
  return `<main id="app" style="height:100dvh"><div class="directory-with-inspector"><div><button id="background">Background action</button></div><aside class="directory-inspector">${rail}</aside></div></main>`;
}

const openBrowser = () => chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN
  ? { executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { channel: 'chromium' });

test('nonmodal progress stays keyboard-accessible at 360px/wide and in both languages', async t => {
  const browser = await openBrowser();
  t.after(() => browser.close());
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  const page = await browser.newPage();
  let requests = 0;
  page.on('request', () => { requests++; });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const locale of ['en', 'zh-CN']) for (const { width, height } of [{ width: 1440, height: 900 }, { width: 360, height: 900 }, { width: 390, height: 450 }]) {
    chooseLocale(locale);
    const input = fixture(true);
    const panel = renderExportPanel(exportPanelModel(input));
    await page.setViewportSize({ width, height });
    await page.setContent(`<style>${css}</style>${shell(panel)}`);
    await expect(page.locator('dialog')).toHaveCount(0);
    if (width >= 900) {
      await page.locator('#background').click();
      await expect(page.locator('#background')).toBeFocused();
    } else await expect(page.locator('#background')).not.toBeVisible();
    await expect(page.locator('.export-privacy')).toBeVisible();
    await expect(page.locator('.work-inspector-header [data-action="close-task-inspector"]')).toBeInViewport();
    await page.locator('.export-details summary').click();
    const check = page.locator('[data-action="check-export-flow"]');
    await check.focus();
    await expect(check).toBeFocused();
    const geometry = await page.locator('#task-inspector').evaluate(dialog => ({
      left: dialog.getBoundingClientRect().left, right: dialog.getBoundingClientRect().right,
      overflow: document.documentElement.scrollWidth > innerWidth,
      bodyOverflow: dialog.querySelector('.work-inspector-body')!.scrollWidth > dialog.querySelector('.work-inspector-body')!.clientWidth,
    }));
    assert.equal(geometry.overflow, false);
    assert.equal(geometry.bodyOverflow, false);
    assert.ok(geometry.left >= 0 && geometry.right <= width);
    await expect(page.locator('[data-action="pause-export-flow"]')).toHaveAttribute('data-id', input.flow.id);
    assert.equal(requests, 0, 'presentation does not issue requests');
  }
  chooseLocale('en');
});


test('independent recovery keeps long original identities readable and controls reachable', async t => {
  const browser = await openBrowser();
  t.after(() => browser.close());
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  const page = await browser.newPage();
  for (const width of [1440, 360]) {
    const input = fixture();
    const suffix = 'a8'.repeat(96);
    input.snapshot.id += suffix;
    input.snapshot.operationId += suffix;
    input.flow.snapshotId = input.snapshot.id;
    input.flow.exportOperationId = input.snapshot.operationId;
    input.flow.stopOperationId += suffix;
    input.transfer.snapshotId = input.snapshot.id;
    input.transfer.transferId += suffix;
    input.flow.transferId = input.transfer.transferId;
    const panel = renderExportRecoveryPanel(input);
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(`<style>${css}</style>${shell(panel, 'export-recovery-panel')}`);
    const rows = await page.locator('.export-snapshot dd').evaluateAll(elements => elements.map(element => {
      const box = element.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = range.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, textLeft: text.left, textRight: text.right, textTop: text.top, textBottom: text.bottom };
    }));
    assert.equal(rows.length, 7);
    for (const row of rows) {
      assert.ok(row.textLeft >= row.left - 1 && row.textRight <= row.right + 1);
      assert.ok(row.textTop >= row.top - 1 && row.textBottom <= row.bottom + 1);
    }
    assert.equal(await page.locator('.export-recovery-facts').count(), 1);
    assert.equal(await page.locator('.export-recovery-known').count(), 1);
    await expect(page.locator('.export-snapshot')).not.toContainText('snapshot-older');
    await expect(page.locator('.export-recovery-known')).toContainText('snapshot-older');
    const lookupTop = (await page.locator('#snapshot-query').boundingBox())!.y;
    const factsTop = (await page.locator('.export-recovery-facts').boundingBox())!.y;
    assert.ok(lookupTop < factsTop, 'the original lookup stays above recovered facts');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const originalStop = page.locator('[data-action="operation"]').first();
    await originalStop.focus();
    await expect(originalStop).toBeFocused();
    assert.notEqual(await originalStop.evaluate(element => getComputedStyle(element).outlineStyle), 'none');
    await expect(originalStop).toHaveAttribute('data-id', input.flow.stopOperationId);
    const copy = page.locator('[data-action="copy"]').first();
    await copy.scrollIntoViewIfNeeded();
    await copy.focus();
    await expect(copy).toBeFocused();
    await expect(copy).toHaveAttribute('data-copy', input.snapshot.id);
    await page.locator('[data-action="lookup-snapshot"]').scrollIntoViewIfNeeded();
    await expect(page.locator('[data-action="lookup-snapshot"]')).toBeVisible();
  }
});


test('log result reports processing separately from the authoritative gaps and keeps recovery actions distinct', () => {
  const state = { id: 'logs-a', key: 'original-key', phase: 'ready', processed: 34, total: 34, warningCount: 17, complete: false,
    warnings: [{ code: 'SOURCE_FAILED', message: 'Source unavailable' }, { code: 'SOURCE_FAILED', message: 'Source unavailable' }],
    filename: 'archive.zip', expiresAt: '2100-01-01T00:00:00Z', delivered: true, size: 42, cutoff: '2099-01-01', error: '' };
  const render = (overrides: Record<string, unknown>) => renderLogExportPanel({ ...state, ...overrides }, { size: String, time: String }, 0);
  assert.doesNotMatch(render({}).body, /Archive scope|Sources in scope/);
  const scope = { includeCoreLogs: true, ownedWorkCount: 0, sourceCount: 35 };
  const ready = render({ scope });
  assert.match(ready.body, /<dt>Archive scope<\/dt><dd>Core logs included · Your Works: 0 · Sources in scope: 35<\/dd>/);
  assert.match(ready.body, /Processed 34\/34 sources/);
  assert.match(ready.body, /17 gaps recorded/);
  assert.equal(ready.body.match(/Source unavailable/g)?.length, 1);
  assert.match(ready.body, /Download started/);
  assert.match(ready.footer, /download-log-export/);
  assert.match(ready.footer, /export-logs-again/);
  assert.doesNotMatch(render({ phase: 'expired' }).footer, /download-log-export/);
  assert.match(render({ phase: 'failed' }).body, /Export failed/);
  assert.match(render({ phase: 'unknown', id: '' }).footer, /retry-log-export/);
  assert.doesNotMatch(render({ phase: 'unknown', id: '' }).footer, /check-log-export|export-logs-again/);
  assert.match(render({ phase: 'unknown' }).footer, /check-log-export/);
  chooseLocale('zh-CN');
  try {
    const zh = render({ scope }).body;
    assert.match(zh, /<dt>归档范围<\/dt><dd>包含 Core 日志 · 你的 Work：0 个 · 范围内来源：35 个<\/dd>/);
    assert.match(zh, /已处理 34\/34 个来源/);
    assert.match(zh, /记录了 17 处缺口/);
  } finally {
    chooseLocale('en');
  }
});
