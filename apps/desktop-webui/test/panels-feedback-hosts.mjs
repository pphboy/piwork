// Business fixtures and browser checks for the real-host harness in work-chrome-hosts.mjs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { openSharedChat } from './work-navigation.ts';

export const panelsPreview = process.argv.includes('--preview-panels-feedback');
const baseline = process.argv.includes('--panels-feedback-baseline');
export const panelsMode = panelsPreview || baseline || process.argv.includes('--panels-feedback');

const prefix = '/_desktop/api/';
const oldId = 'snapshot-fixture-previous';
const newId = 'snapshot-fixture-current';
const stoppedId = 'work-export-fixture';
const failedId = 'operation-fixture-' + 'long-synthetic-identifier-'.repeat(4) + 'failed';
const currentId = 'operation-fixture-current';
const logId = 'log-export-' + 'a'.repeat(32);
const filename = `piwork-logs-${logId}.zip`;
const time = '2026-12-23T10:53:00Z';
const expiresAt = '2099-01-01T00:00:00Z';
const logBytes = Buffer.from('Synthetic diagnostics payload, not an archive.\n');
const packages = new Map([[oldId, Buffer.from('Synthetic previous Work package.\n')], [newId, Buffer.from('Synthetic current Work package.\n')]]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = (data, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(data) });
const attachment = (body, name) => ({ status: 200, contentType: 'application/octet-stream', body,
  headers: { 'Content-Disposition': `attachment; filename="${name}"` } });
const genuine = new Set(['session', 'about', 'core-about'].map(key => prefix + key));

// The gateway and browser interception both deny unknown API/navigation writes.
// Production documents, CSS/modules and these three read endpoints pass through unchanged.
export function panelsSafeRead(path, method) {
  return (method === 'GET' || method === 'HEAD') && (genuine.has(path) || path === '/' ||
    ['/style.css', '/desktop/core-settings.css', '/desktop/piwork-logo.svg', '/desktop/piwork-favicon.png'].includes(path) ||
    /^\/works\/(?:work-1|work-export-fixture)$/.test(path) ||
    /^\/desktop\/browser\/(?:[\w-]+\/)*[\w-]+\.js$/.test(path));
}

export function panelsFixture(work) {
  const active = { ...work, name: 'Synthetic Work · 合成验收工作区' };
  const stopped = { ...work, id: stoppedId, observedState: 'stopped', desiredState: 'stopped',
    name: 'Synthetic stopped Work · 用于导出验收的合成工作区与可换行长标题' };
  const operations = [
    { operationId: failedId, workId: active.id, type: 'Start Work', recordedAt: time, terminal: true, terminalState: 'failed', terminalCheckedAt: time },
    { operationId: currentId, workId: active.id, type: 'Start Work', recordedAt: '2026-12-23T10:54:00Z' },
    { operationId: 'operation-fixture-ended', workId: active.id, type: 'Stop Work', recordedAt: '2026-12-22T10:20:00Z', terminal: true, terminalState: 'succeeded', terminalCheckedAt: time },
  ];
  const transfers = new Map();
  let logReads = 0;
  const warnings = Array.from({ length: 17 }, (_, i) => ({ code: 'SOURCE_UNAVAILABLE', message: 'Synthetic source unavailable', sourceId: `source-${i + 1}` }));
  const task = (phase, overrides = {}) => ({ exportId: logId, state: phase, correlationId: 'fixture-logs', cutoffTime: time,
    scope: { includeCoreLogs: true, ownedWorkCount: 2, sourceCount: 34 }, createdAt: time, updatedAt: time,
    progress: { processedSources: phase === 'ready' ? 34 : 18, totalSources: 34, collectedBytes: logBytes.length },
    complete: phase === 'ready' ? false : null, warningCount: phase === 'ready' ? 17 : 0, warnings: phase === 'ready' ? warnings : [], warningsTruncated: false,
    result: phase === 'ready' ? { filename, size: logBytes.length, digest: sha(logBytes), readyAt: time, expiresAt } : null,
    error: null, cleanupPending: false, ...overrides });
  let exportReads = 0;
  let generated = false;
  let holdExport = !baseline && !panelsPreview;
  const reply = (url, method, headers) => {
    if (!url.pathname.startsWith(prefix)) return;
    const key = url.pathname.slice(prefix.length);
    if (method === 'GET') {
      if (key === 'works') return json({ works: [active, stopped] });
      if (key === `works/${active.id}`) return json(active);
      if (key === `works/${stopped.id}`) return json(stopped);
      if (key === 'known-operations') return json({ operations });
      const original = operations.find(op => key === `operations/${op.operationId}`);
      if (original) return json({ operationId: original.operationId, workId: original.workId,
        kind: original.operationId === 'operation-fixture-ended' ? 'stop-work' : 'start-work',
        state: original.terminalState || 'running', createdAt: original.recordedAt, correlationId: 'fixture-original',
        ...(original.operationId === failedId ? { error: { message: 'Synthetic original failure', stage: 'readiness', code: 'START_FAILED' } } : {}) });
      if (key === `log-exports/${logId}`) return json(task(logReads++ < 1 ? 'packing' : 'ready'));
      if (key === `log-exports/${logId}/content`) return attachment(logBytes, filename);
    }
    if (method === 'POST' && key === 'log-exports') {
      logReads = 0;
      return json(task('collecting', { reused: false }), 202);
    }
    if (method === 'POST' && key === `works/${stoppedId}/exports`) {
      generated = true;
      exportReads = 0;
      return json({ workId: stoppedId, operationId: `operation-${newId}`, snapshotId: newId });
    }
    for (const [id, bytes] of packages) {
      if (id === newId && !generated) continue;
      const operationId = `operation-${id}`;
      const facts = { workId: stoppedId, snapshotId: id, size: bytes.length, digest: sha(bytes) };
      if (method === 'GET' && key === `operations/${operationId}`) {
        const ready = id === oldId || (!holdExport && exportReads++ >= 2);
        return json({ operationId, workId: stoppedId, type: 'export_work', state: ready ? 'succeeded' : 'running', ...(ready ? { result: { snapshotId: id } } : {}) });
      }
      if (method === 'GET' && key === `work-snapshots/${id}`) return json({ ...facts, operationId, state: 'succeeded', expiresAt });
      if (method === 'POST' && key === `work-snapshots/${id}/downloads`) {
        const transferId = headers['x-piwork-transfer-id'];
        if (!/^[\w-]{1,128}$/.test(transferId || '')) return json({ code: 'INVALID_FIXTURE_TRANSFER' }, 400);
        transfers.set(transferId, { ...facts, transferId, kind: 'download', phase: 'ready', ready: true, transferred: bytes.length, total: bytes.length });
        return json(transfers.get(transferId));
      }
    }
    if (method === 'GET') {
      const match = /^downloads\/([\w-]+)(\/content)?$/.exec(key);
      const transfer = match && transfers.get(match[1]);
      if (transfer) return match[2] ? attachment(packages.get(transfer.snapshotId), `${transfer.snapshotId}.work`) : json(transfer);
    }
  };
  return { reply, finishExport: () => { holdExport = false; } };
}

const action = (root, name) => root.locator(`[data-action="${name}"]`);
// Old floating notices may intercept pointer input; baseline still uses normal keyboard actions.
const activate = control => baseline ? control.press('Enter') : control.click();
const workMenu = async (page, scope, owner, name) => {
  const trigger = action(owner, 'work-menu');
  const item = action(page.locator(`[role="menu"][data-menu-scope="${scope}"]`), name);
  await activate(trigger);
  await activate(item);
};
async function accountExport(page) {
  await activate(action(page, 'account').filter({ visible: true }).first());
  const item = action(page.locator('[role="menu"][data-menu-scope="global-account"]'), 'export-logs');
  await expect(item).toHaveCount(1);
  await activate(item);
}

async function sample(page, panel, { shot, output, width }) {
  await expect(panel).toBeVisible();
  const header = panel.locator(baseline ? '.modal-head' : '.work-inspector-header');
  const heading = header.getByRole('heading');
  const close = header.getByRole('button', { name: /close|hide|收起|关闭/i });
  await expect(heading).toBeVisible();
  await expect(close).toHaveCount(1);
  const geometry = await panel.evaluate(el => {
    const box = node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    const head = el.querySelector('.work-inspector-header, .modal-head');
    const heading = head.querySelector('h2');
    return { panel: box(el), header: box(head), title: heading.textContent.trim(),
      titleHeight: box(heading).height, lineHeight: parseFloat(getComputedStyle(heading).lineHeight),
      width: innerWidth, scrollWidth: document.documentElement.scrollWidth };
  });
  geometry.close = await close.boundingBox();
  await page.screenshot({ path: join(output, `${shot}.png`), animations: 'disabled' });
  if (!baseline) {
    assert.ok(geometry.scrollWidth <= width, `${shot}: no page horizontal overflow`);
    assert.ok(geometry.panel.x >= 0 && geometry.panel.x + geometry.panel.width <= width + 1, `${shot}: rail fits viewport`);
    assert.ok(geometry.header.height >= 44, `${shot}: compact header minimum`);
    if (geometry.titleHeight <= geometry.lineHeight + 1) assert.equal(geometry.header.height, 44, `${shot}: single-line header`);
    if (width === 360) assert.ok(geometry.close.width >= 44 && geometry.close.height >= 44, `${shot}: mobile close hit box`);
    await expect(page.locator('#app #modal:visible, #app .modal-backdrop:visible, #app .notice-host:visible')).toHaveCount(0);
    await expect(page.locator('#app .work-inspector-header:visible')).toHaveCount(1);
  }
  return geometry;
}

export async function checkPanelsHosts({ browser, ui, cliUrl, startReview, fixtureReply, work, servicePath, binary }) {
  const output = process.env.PIDONE_DELIVERY_OUTPUT_DIR;
  assert.ok(output, 'PIDONE_DELIVERY_OUTPUT_DIR must name a dedicated evidence directory');
  await mkdir(output, { recursive: true });
  const evidence = { mode: baseline ? 'baseline' : 'candidate', binaries: {}, hosts: {}, matrix: [] };
  for (const name of ['core', 'cli']) evidence.binaries[name] = { path: binary(name), sha256: sha(await readFile(binary(name))) };
  let reference;
  for (const [host, origin] of [['hosted', `http://127.0.0.1:${ui}/`], ['cli', cliUrl]]) {
    const builds = {};
    let cookie = '';
    for (const key of ['session', 'about', 'core-about']) {
      const response = await fetch(new URL(prefix + key, origin), { headers: { cookie } });
      if (key === 'session') cookie = (response.headers.get('set-cookie') || '').split(';')[0];
      assert.ok(response.ok, `${host}: genuine ${key} (${response.status})`);
      builds[key] = await response.json();
    }
    assert.equal(builds.session.state, 'authenticated');
    assert.equal(builds.session.user.role, 'admin');
    assert.equal(builds.about.build.program, host === 'hosted' ? 'piwork-core' : 'piwork-cli');
    assert.equal(builds['core-about'].build.program, 'piwork-core');
    assert.ok(builds.about.build.desktopUIHash);
    assert.equal(builds.about.build.desktopUIHash, builds['core-about'].build.desktopUIHash);
    if (process.env.PIWORK_TEST_DESKTOP_HASH) assert.equal(builds.about.build.desktopUIHash, process.env.PIWORK_TEST_DESKTOP_HASH);
    const assets = {};
    for (const path of ['/style.css', '/desktop/browser/entry.js', '/desktop/browser/app.js']) {
      const response = await fetch(new URL(path, origin));
      assert.ok(response.ok, `${host}: served ${path}`);
      assets[path] = sha(Buffer.from(await response.arrayBuffer()));
    }
    const identity = { desktopUIHash: builds.about.build.desktopUIHash, assets };
    if (reference) assert.deepEqual(identity, reference, 'identical embedded Desktop hash and representative served bytes');
    reference = identity;
    evidence.hosts[host] = { desktop: builds.about.build, core: builds['core-about'].build, session: builds.session.state, assets };
    for (const [width, height, locale, colorScheme] of [[1440, 850, 'en', 'light'], [360, 600, 'zh-CN', 'dark'], [360, 600, 'en', 'light'], [1440, 850, 'zh-CN', 'dark']]) {
      const context = await browser.newContext({ viewport: { width, height }, locale, colorScheme, reducedMotion: 'reduce', acceptDownloads: true });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const fixture = panelsFixture(work);
      const requests = [], downloads = [];
      const shot = `${host}-${width}-${locale}-${colorScheme}`;
      page.on('download', download => downloads.push(download));
      const cliHost = host === 'cli';
      const gateway = startReview(Number(new URL(origin).port), { panelData: fixture.reply, cliHost, ephemeral: true, observe: record => requests.push(record) });
      await once(gateway, 'listening');
      const port = gateway.address().port;
      const browserOrigin = `http://${cliHost ? 'desktop.localhost' : '127.0.0.1'}:${port}/`;
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === new URL(browserOrigin).origin) return route.continue();
        // The genuine CLI CSP names the real CLI port, not the gateway port.
        // Only this exact synthetic iframe document is fulfilled on that origin.
        if (cliHost && url.hostname === 'notes.desktop.localhost' && url.port === new URL(cliUrl).port && url.pathname === servicePath && route.request().method() === 'GET') {
          requests.push({ method: 'GET', path: servicePath });
          return route.fulfill(fixtureReply(url.pathname, 'GET', url));
        }
        return route.abort();
      });
      const mainPanel = locator => page.locator(baseline ? locator : '#app .work-inspector:visible').filter({ visible: true });
      const args = { output, width };
      try {
        await page.goto(browserOrigin + '#/works');
        await expect(page.locator('meta[name="piwork-mode"][content="hosted"]')).toHaveCount(host === 'hosted' ? 1 : 0);
        const active = page.locator(`#work-row-${work.id}`);
        const stopped = page.locator(`#work-row-${stoppedId}`);
        await expect(active).toBeVisible();
        await workMenu(page, 'work-row', active, 'work-info');
        await activate(action(page, 'work-history'));
        const history = mainPanel('#modal.operation-list-inspector');
        const filter = key => history.locator(`[data-action="history-filter"][data-filter="${key}"]`);
        const failed = history.locator(`[data-action="operation"][data-id="${failedId}"]`);
        await expect(history.getByRole('heading', { name: /Operation history|操作记录/ })).toBeVisible();
        await expect(failed.locator('time')).toBeVisible();
        const geometry = { history: await sample(page, history, { ...args, shot: `${shot}-history` }) };
        await activate(filter('current'));
        await expect(history.locator(`[data-id="${currentId}"]`)).toBeVisible();
        await expect(failed).toHaveCount(0);
        await activate(filter('history'));
        await expect(failed).toBeVisible();
        await activate(failed);
        const detail = mainPanel('#modal.operation-detail-inspector');
        await expect(detail.getByText(failedId, { exact: true })).toBeAttached();
        const technical = detail.locator('details:not([open]) > summary').first();
        if (await technical.isVisible()) await activate(technical);
        await expect(detail.getByText(failedId, { exact: true })).toBeVisible();
        const checked = page.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname === `${prefix}operations/${failedId}`);
        await activate(action(detail, 'check-operation'));
        assert.ok((await checked).ok());
        await expect(action(detail, 'check-operation')).toBeEnabled();
        if (baseline) await activate(detail.locator('.modal-head [data-action="close-modal"]'));
        else await page.keyboard.press('Escape');
        if (!baseline) {
          await expect(filter('history')).toHaveAttribute('aria-pressed', 'true');
          await expect(failed).toBeFocused();
          await expect(failed).toContainText(/failed|失败/i);
          await page.keyboard.press('Escape');
        }
        await closeToDirectory(page, active);

        await workMenu(page, 'work-row', stopped, 'export');
        const workExport = mainPanel('#modal.export-panel');
        const save = action(workExport, 'save-export-file');
        if (!baseline) {
          await expect.poll(() => requests.filter(r => r.method === 'POST' && r.path === `${prefix}works/${stoppedId}/exports`).length).toBe(1);
          await expect(workExport).toContainText(/sensitive|private|私有|敏感/i);
          const pause = action(workExport, 'pause-export-flow');
          const controls = workExport.locator('details:not([open]) > summary').first();
          if (!(await pause.isVisible()) && await controls.isVisible()) await controls.click();
          await pause.click();
          const resume = action(workExport, 'resume-export-flow');
          await expect(resume).toBeVisible();
          await action(workExport, 'check-export-flow').click();
          await expect(resume).toBeVisible();
          assert.equal(downloads.length, 0, 'check did not advance paused export');
          await page.screenshot({ path: join(output, `${shot}-work-export-paused.png`) });
          fixture.finishExport();
          await resume.click();
        }
        await expect(save).toBeVisible({ timeout: 15000 });
        await expect.poll(() => downloads.length).toBe(1);
        geometry.workExport = await sample(page, workExport, { ...args, shot: `${shot}-work-export` });
        await confirmDownload(downloads[0], packages.get(newId), `${newId}.work`);
        await closeToDirectory(page, active);
        await workMenu(page, 'work-row', stopped, 'work-info');
        await activate(action(page, 'find-previous-export'));
        const recovery = mainPanel('#modal.export-recovery-panel');
        await recovery.locator('#snapshot-query').fill(oldId);
        await activate(action(recovery, 'lookup-snapshot'));
        await expect(recovery.getByText(oldId, { exact: true })).toBeVisible();
        assert.equal(downloads.length, 1, 'lookup did not initiate download');
        if (!baseline) {
          await action(recovery, 'show-export-progress').click();
          await expect(save).toHaveAttribute('data-id', newId);
          await save.click();
          await expect.poll(() => downloads.length).toBe(2);
          await confirmDownload(downloads[1], packages.get(newId), `${newId}.work`);
          assert.equal(downloads[0].url(), downloads[1].url(), 'Work handoff reused the original transfer');
        }
        await closeToDirectory(page, active);

        const beforeLogs = downloads.length;
        await accountExport(page);
        const logs = mainPanel('#modal');
        const again = action(logs, 'download-log-export');
        await expect(again).toBeVisible({ timeout: 15000 });
        await expect(logs).toContainText(/34\s*\/\s*34/);
        await expect(logs).toContainText(/17\s*(?:gap|处缺口)/i);
        await expect.poll(() => downloads.length).toBe(beforeLogs + 1);
        geometry.logs = await sample(page, logs, { ...args, shot: `${shot}-log-export` });
        await confirmDownload(downloads[beforeLogs], logBytes, filename);
        if (!baseline) {
          const reason = logs.getByText('Synthetic source unavailable', { exact: true });
          const details = logs.locator('details:not([open]) > summary').first();
          if (await details.isVisible()) await details.click();
          await expect(reason).toHaveCount(1);
          await page.keyboard.press('Escape');
          await accountExport(page);
          await expect(again).toBeVisible();
          assert.equal(requests.filter(r => r.method === 'POST' && r.path === `${prefix}log-exports`).length, 1, 'account reopens original log task');
          assert.equal(downloads.length, beforeLogs + 1, 'reopening does not deliver a second time');
          await again.click();
          await expect.poll(() => downloads.length).toBe(beforeLogs + 2);
          await confirmDownload(downloads.at(-1), logBytes, filename);
          assert.equal(downloads.at(-1).url(), downloads[beforeLogs].url(), 'log handoff reused the original archive');
        }
        await closeToDirectory(page, active);
        if (!baseline) {
          for (const candidate of [geometry.workExport, geometry.logs]) {
            assert.ok(Math.abs(candidate.panel.x - geometry.history.panel.x) <= 1, 'same right-rail position');
            assert.ok(Math.abs(candidate.panel.width - geometry.history.panel.width) <= 1, 'same right-rail width');
          }
          assert.deepEqual(requests.filter(r => r.method === 'POST' && /\/(?:exports|downloads|log-exports)$/.test(r.path)).map(r => r.path),
            [`${prefix}works/${stoppedId}/exports`, `${prefix}work-snapshots/${newId}/downloads`, `${prefix}log-exports`]);
        }
        const continuity = await checkContinuity(page, { active, width, requests, servicePath });
        evidence.matrix.push({ host, width, height, locale, colorScheme, geometry, continuity, downloads: downloads.map(d => new URL(d.url()).pathname),
          writes: requests.filter(r => r.method === 'POST').map(r => r.path) });
      } catch (error) {
        await page.screenshot({ path: join(output, `${shot}-failure.png`) });
        await writeFile(join(output, `${shot}-requests.json`), JSON.stringify(requests, null, 2) + '\n');
        throw error;
      } finally {
        await context.close();
        await new Promise((resolve, reject) => gateway.close(error => error ? reject(error) : resolve()));
        await writeFile(join(output, 'host-results.json'), JSON.stringify(evidence, null, 2) + '\n');
      }
    }
  }
  console.log(`Panels ${evidence.mode}: ${evidence.matrix.length} real host/viewport/locale/theme combinations; ${join(output, 'host-results.json')}`);
}

async function confirmDownload(download, bytes, name) {
  assert.equal(await download.failure(), null);
  assert.equal(download.suggestedFilename(), name);
  assert.deepEqual(await readFile(await download.path()), bytes, 'browser handoff received the same synthetic fixture bytes');
}

async function closeToDirectory(page, active) {
  const surfaces = page.locator('#modal:visible, .work-inspector:visible');
  for (let i = 0; i < 3 && await surfaces.count(); i++) {
    const oldClose = surfaces.locator('.modal-head [data-action="close-modal"]');
    if (baseline && await oldClose.isVisible()) await activate(oldClose);
    else await page.keyboard.press('Escape');
  }
  await expect(surfaces).toHaveCount(0);
  await expect(active).toBeVisible();
}

async function checkContinuity(page, { active, width, requests, servicePath }) {
  if (baseline) await active.locator('a.work-open').press('Enter');
  else await active.locator('a.work-open').click();
  const service = page.locator('iframe[data-service-key]');
  const title = service.contentFrame().getByRole('heading', { name: 'Notes · 合成 Service' });
  await expect(title).toBeVisible();
  const document = await title.evaluateHandle(el => el.ownerDocument);
  const serviceReads = () => requests.filter(r => r.path === servicePath && r.method === 'GET').length;
  const before = serviceReads();
  await openSharedChat(page);
  const composer = page.locator('#composer');
  const messages = page.locator('#messages');
  const draft = 'Synthetic draft · 验收草稿';
  await composer.fill(draft);
  await composer.evaluate(el => el.setSelectionRange(2, 8, 'backward'));
  const original = await messages.evaluate(el => ({ scroll: el.scrollTop, width: el.offsetWidth }));
  const workHeader = page.locator('.work-header');
  if (baseline) {
    const run = action(page.locator('#workspace-chat'), 'run-details').last();
    await run.press('Enter');
    await expect(page.locator('#run-inspector')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(run).toBeFocused();
  } else {
    if (width === 360) await page.keyboard.press('Escape');
    await workMenu(page, 'work-header', workHeader, 'work-info');
    await action(page, 'work-history').click();
    await expect(page.locator('#app .work-inspector-header:visible')).toHaveCount(1);
  }
  if (!baseline && width === 1440) {
    // A real input in the untouched Service iframe remains pointer/keyboard interactive.
    const marker = service.contentFrame().getByRole('textbox', { name: 'Service fixture focus' });
    await marker.fill('Work canvas still interactive');
    await expect(marker).toBeFocused();
  }
  for (let i = 0; i < 2 && await page.locator('#app .work-inspector-header:visible').count(); i++) {
    // Escape is scoped to Desktop, not to a cross-origin Service document.
    await page.locator('#app .work-inspector-header:visible').getByRole('heading').focus();
    await page.keyboard.press('Escape');
  }
  await expect(page.locator('#app .work-inspector-header:visible')).toHaveCount(0);
  if (!baseline && width === 360) await openSharedChat(page);
  await expect(composer).toHaveValue(draft);
  assert.deepEqual(await composer.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection]), [2, 8, 'backward']);
  assert.equal(await messages.evaluate(el => el.offsetWidth), original.width);
  assert.ok(Math.abs(await messages.evaluate(el => el.scrollTop) - original.scroll) <= 2);
  if (width === 360) await page.keyboard.press('Escape');
  const sameServiceDocument = await title.evaluate((el, saved) => el.ownerDocument === saved, document);
  if (width === 1440 || !baseline) {
    assert.equal(sameServiceDocument, true);
    assert.equal(serviceReads(), before, 'inspection did not reload Service');
  }
  return { draft, selection: [2, 8, 'backward'], readingPosition: original.scroll, chatWidth: original.width,
    sameServiceDocument, serviceDocumentReads: serviceReads() - before, serviceInteractive: !baseline && width === 1440 };
}
