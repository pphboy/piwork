import { requiresNavigation, openWorkTab, backToWorks } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { findPreviousExport, workTasks, mtime1, fixture, api, button, listing, deferred } from './feedback-fixture.js';

function entryRoute(entry: string) {
  if (['connection', 'readiness', 'retry-works', 'open-work'].includes(entry)) return 'Works';
  if (['settings', 'catalog', 'refresh-config'].includes(entry)) return 'Settings';
  if (entry === 'services') return 'Services';
  if (entry === 'files') return 'Files';
  return false;
}

for (const entry of [
  'connection',
  'readiness',
  'retry-works',
  'open-work',
  'settings',
  'services',
  'files',
  'sessions',
  'new-session',
  'select-session',
  'catalog',
  'refresh-config',
  'snapshot',
  'check-operation',
  'resume-operation',
] as const)
  test(`D01/D04–D06/D14–D15/D20 ${entry} waits visibly for its own request`, requiresNavigation(entryRoute(entry)), async t => {
    const gate = deferred();
    t.after(async () => gate.resolve());
    let armed = false;
    const operation = {
      id: 'op-read',
      workId: 'work-1',
      kind: 'Operation',
      state: 'running',
      phase: 'running',
      scope: 'http://core.test · owner',
    };
    const endpoint: Record<string, string> = {
      connection: 'status',
      readiness: 'status',
      'retry-works': 'works',
      'open-work': 'works/work-1',
      settings: 'works/work-1/configuration',
      services: 'works/work-1/services',
      sessions: 'works/work-1/sessions',
      'new-session': 'works/work-1/sessions',
      'select-session': 'works/work-1/sessions/session-2/history',
      catalog: 'skills',
      'refresh-config': 'works/work-1/configuration',
      known: 'known-operations',
      snapshot: 'work-snapshots/snap-read',
      'check-operation': 'operations/op-read',
      'resume-operation': 'operations/op-read',
      clear: 'known-operations/op-read',
      files: '/_desktop/files/works/work-1/files/',
    };
    const { page, requests } = await fixture(t, async r => {
      if (armed && r.path === endpoint[entry]) await gate.promise;
      if (r.path.startsWith('/_desktop/files/')) return { status: 207, body: listing('original', mtime1) };
      if (r.path.endsWith('/sessions') && r.method === 'POST') return { json: { sessionId: 'session-new' } };
      if (r.path.endsWith('/sessions')) return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
      if (r.path.endsWith('/sessions/session-2/history'))
        return {
          json: {
            session: { workId: 'work-1', sessionId: 'session-2', modelPreference: null, source: { kind: 'chat' } },
            messages: [],
            runs: [],
          },
        };
      if (r.path === 'operations/op-read') return { json: { operationId: 'op-read', state: 'running', workId: 'work-1' } };
      if (r.path === 'known-operations/op-read') return { json: {} };
      if (r.path === 'work-snapshots/snap-read')
        return { json: { snapshotId: 'snap-read', workId: 'work-1', operationId: 'op-read', state: 'succeeded' } };
    });
    let trigger = '';
    if (['connection', 'readiness', 'retry-works', 'open-work'].includes(entry)) {
      await backToWorks(page);
      if (entry === 'open-work') trigger = 'open-work';
      else if (entry === 'retry-works') {
        await api(page, "adapter.state.scenario='list-error'; adapter.state.works=[]; adapter.state.lastChecked='previous'");
        await button(page, 'connection').click();
        await button(page, 'close-modal').click();
        trigger = 'retry-works';
      } else {
        await button(page, 'connection').click();
        trigger = 'check-connection';
      }
    } else if (entry === 'settings' || entry === 'catalog' || entry === 'refresh-config') {
      await button(page, 'work-menu').click();
      if (entry === 'settings') trigger = 'settings';
      else {
        await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
        trigger = entry === 'catalog' ? 'check-catalog' : 'refresh-config';
      }
    } else if (entry === 'services' || entry === 'files') trigger = entry === 'services' ? 'tab-Services' : 'tab-Files';
    else if (entry === 'sessions') trigger = 'sessions';
    else if (entry === 'new-session') {
      await button(page, 'sessions').click();
      trigger = 'new-session';
    } else if (entry === 'select-session') {
      await button(page, 'sessions').click();
      trigger = 'select-session';
    } else {
      await api(page, `adapter.state.operations.push(${JSON.stringify(operation)})`);
      if (entry === 'snapshot') await findPreviousExport(page);
      else await workTasks(page);
      if (entry === 'snapshot') {
        await page.locator('#snapshot-query').fill('snap-read');
        trigger = 'lookup-snapshot';
      } else {
        await button(page, 'operation').click();
        if (entry === 'resume-operation') await button(page, 'pause-operation').click();
        trigger = entry;
      }
    }
    armed = true;
    const before = requests.length;
    const reads = () => requests.slice(before).filter(r => r.path === endpoint[entry]);
    const catalogGeometry = entry === 'catalog' ? await button(page, trigger).boundingBox() : null;
    await button(page, trigger).click();
    if (entry === 'retry-works') {
      await expect(page.locator('.works-toolbar [data-action="retry-works"]')).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator('.works-toolbar [data-action="retry-works"]')).toBeDisabled();
    } else if (entry === 'open-work') {
      await expect(page.locator('.work-header .work-read-feedback[role="status"][aria-busy="true"]')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
    } else if (entry === 'settings') {
      // Work entry already confirmed the configuration. Reopening Settings
      // must show the new read in its own status without erasing those facts.
      await expect.poll(() => reads().map(r => r.method)).toEqual(['GET']);
      const status = page.locator('.settings-page #settings-status');
      await expect(status.getByText('Saved', { exact: true })).toBeVisible();
      await expect(status.getByText('Applied', { exact: true })).toBeVisible();
      const pending = status.getByRole('status').filter({ hasText: 'Reading settings' });
      await expect(pending).toBeVisible();
      await expect(pending).toHaveAttribute('aria-busy', 'true');
    } else if (entry === 'files') {
      await expect(button(page, 'refresh-files')).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator('.main-panel .read-placeholder[aria-busy="true"]')).toBeVisible();
    } else if (entry === 'sessions' || entry === 'select-session')
      await expect(page.locator('.agent-header [data-action="sessions"]')).toHaveAttribute('aria-busy', 'true');
    else if (entry === 'connection' || entry === 'readiness') {
      await expect(button(page, 'check-connection')).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator('#modal .works-connection-note')).toBeVisible();
    } else
      await expect(
        page
          .locator('[aria-busy="true"]')
          .filter({ has: page.locator('.pending-dots') })
          .first(),
      ).toBeVisible();
    if (catalogGeometry) assert.deepEqual(await button(page, trigger).boundingBox(), catalogGeometry);
    await expect.poll(() => reads().length).toBe(1);
    // Input/keyboard paths share the same in-flight action, while closing remains legal.
    if (await button(page, trigger).count()) {
      if (entry !== 'open-work') await expect(button(page, trigger)).toBeDisabled();
      await page.evaluate(action => document.querySelector<HTMLElement>(`[data-action="${action}"]`)?.click(), trigger);
    }
    assert.equal(reads().length, 1);
    gate.resolve();
    if (entry === 'settings') {
      const status = page.locator('.settings-page #settings-status');
      await expect(status.getByRole('status').filter({ hasText: 'Reading settings' })).toHaveCount(0);
      await expect(status.getByText('Saved', { exact: true })).toBeVisible();
      await expect(status.getByText('Applied', { exact: true })).toBeVisible();
    }
  });

test('C01 Work with no Services opens Chat and preserves it on reentry', requiresNavigation('Works'), async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await expect(page.locator('#composer')).toBeVisible();
  await page.locator('#composer').fill('draft before reentry');
  await backToWorks(page);
  await page.locator('.work-name[data-id="work-1"]').click();
  await expect(page.locator('#composer')).toBeVisible();
  await expect(page.locator('#composer')).toHaveValue('draft before reentry');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('C01 Work reentry restores Files path and falls back only for a missing directory', requiresNavigation('Files', 'Works'), async t => {
  let removed = false;
  const { page, requests } = await fixture(t, r => {
    if (r.method !== 'PROPFIND') return;
    const child = r.path.endsWith('/tree/');
    if (child && removed) return { status: 404 };
    return {
      status: 207,
      body: `<d:multistatus xmlns:d="DAV:">${!child && !removed ? '<d:response><d:href>/_desktop/files/works/work-1/files/tree/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' : ''}</d:multistatus>`,
    };
  });
  await openWorkTab(page, 'Files');
  await page.locator('[data-action=open-file][data-path="/tree"]').click();
  await expect(page.locator('.breadcrumbs')).toContainText('tree');
  await backToWorks(page);
  await page.locator('.work-name[data-id="work-1"]').click();
  await expect(button(page, 'tab-Files')).toHaveClass(/active/);
  await expect(page.locator('.breadcrumbs')).toContainText('tree');
  await backToWorks(page);
  removed = true;
  await page.locator('.work-name[data-id="work-1"]').click();
  await expect(button(page, 'tab-Files')).toHaveClass(/active/);
  await expect(page.locator('.main-panel')).toContainText('previous folder is no longer available');
  await expect(page.locator('.breadcrumbs [data-path="/tree"]')).toHaveCount(0);
  assert.equal(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length, 0);
});
