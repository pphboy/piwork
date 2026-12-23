import { backToWorks } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { fixture, api, button, deferred } from './feedback-fixture.js';

test('W2 unrelated or unidentified Operations cannot unlock unknown Start; only original Work facts restore its admission', async t => {
  let state = 'stopped',
    wrongWork = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' || r.path === 'works/work-1') {
      const work = {
        id: wrongWork && r.path !== 'works' ? 'work-2' : 'work-1',
        name: 'Recovery Work',
        observedState: state,
        desiredState: state === 'ready' ? 'running' : 'stopped',
      };
      return { json: r.path === 'works' ? { works: [work] } : work };
    }
    if (r.path === 'works/work-1/start') return { abort: true };
    if (r.path === 'operations/other-work')
      return { json: { operationId: 'other-work', workId: 'work-2', type: 'start', state: 'succeeded' } };
    if (r.path === 'operations/same-work')
      return { json: { operationId: 'same-work', workId: 'work-1', type: 'start', state: 'succeeded' } };
    if (r.path === 'operations/no-work') return { json: { operationId: 'no-work', state: 'succeeded' } };
  });
  await button(page, 'start-work').click();
  await expect(button(page, 'start-work')).toBeDisabled();
  for (const id of ['other-work', 'same-work', 'no-work']) {
    const result = await api(
      page,
      `try { await adapter.checkOperation(${JSON.stringify(id)}, true, 'work-1'); return 'checked'; } catch (error) { return error.message; }`,
    );
    if (id === 'same-work') assert.equal(result, 'checked');
    else assert.match(result, /belongs to another Work/);
    await expect(button(page, 'start-work')).toBeDisabled();
    await button(page, 'start-work').evaluate((el: HTMLButtonElement) => el.click());
    assert.equal(requests.filter(r => r.path === 'works/work-1/start').length, 1);
  }
  await expect(button(page, 'start-work')).toBeDisabled();
  await button(page, 'start-work').evaluate((el: HTMLButtonElement) => el.click());
  assert.equal(requests.filter(r => r.path === 'works/work-1/start').length, 1);
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  wrongWork = true;
  await button(page, 'check-work').click();
  await expect(page.locator('.work-inspector')).toContainText('does not match the original Work');
  wrongWork = false;
  await button(page, 'check-work').click();
  await expect(button(page, 'check-work')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(button(page, 'start-work')).toBeDisabled();
  state = 'ready';
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  const before = requests.length;
  await button(page, 'check-work').click();
  await expect(button(page, 'check-work')).toHaveCount(0);
  const status = page.locator('.work-header-status .object-control-state[role="status"]');
  await expect(status).toBeVisible();
  await expect(status).toHaveText('Start Work · Original outcome unknown · current target checked');
  await expect(status).toHaveAttribute('aria-busy', 'false');
  await button(page, 'close-work-inspector').click();
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await expect(status).toHaveText('Start Work · Original outcome unknown · current target checked');
  assert.deepEqual(requests.slice(before).filter(r => r.path === 'works/work-1').map(r => r.method), ['GET']);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'works/work-1/start').length, 1);
});

test('DWUI-016/017 Create and Stop during preparation converge in list and detail without reload', async t => {
  let created = false,
    observed = 'provisioning',
    desired = 'running',
    version = 1;
  let state = 'running';
  const work = () => ({
    id: 'work-1',
    name: 'Recovery Work',
    observedState: observed,
    desiredState: desired,
    controlVersion: version,
  });
  const { page, requests } = await fixture(
    t,
    r => {
      if (r.path === 'works' && r.method === 'POST') {
        created = true;
        return { json: { operationId: 'op-created', workId: 'work-1', localRecordSaved: false } };
      }
      if (r.path === 'works') return { json: { works: created ? [work()] : [] } };
      if (r.path === 'works/work-1') return { json: work() };
      if (r.path === 'works/work-1/stop') {
        desired = 'stopped';
        version++;
        return { json: { operationId: 'op-stop', workId: 'work-1' } };
      }
      if (r.path.startsWith('operations/'))
        return {
          json: {
            operationId: r.path.split('/')[1],
            workId: 'work-1',
            kind: r.path.endsWith('op-stop') ? 'stop-work' : 'create-work',
            state,
          },
        };
    },
    true,
  );
  await page.getByLabel('Account', { exact: true }).fill('owner');
  await page.getByLabel('Password').fill('password');
  await button(page, 'sign-in').click();
  await button(page, 'new-work').first().click();
  await page.locator('#create-name').fill('Recovery Work');
  await button(page, 'create-work').click();
  await expect(page.locator('#task-inspector')).toContainText('op-created');
  await expect(page.locator('#task-inspector')).toContainText('recovery after reload is not guaranteed');
  await button(page, 'close-task-inspector').click();
  await expect(page.locator('.work-row')).toContainText('Preparing');
  await page.locator('[data-action="open-work"]').first().click();
  await expect(page.locator('.work-state')).toContainText('Preparing');
  await button(page, 'work-menu').click();
  await button(page, 'stop-work').click();
  await button(page, 'confirm-stop').click();
  await expect(page.locator('#task-inspector')).toContainText('op-stop');
  await button(page, 'close-task-inspector').click();
  await expect(page.locator('.work-header-status')).toHaveAttribute('aria-label', 'Observed: Stop accepted');
  await expect(page.locator('.work-header-status')).toHaveAttribute('title', 'Observed: Stop accepted');
  await expect(page.locator('.work-header-status .object-control-state')).toContainText('Stop Work');
  await expect(page.locator('.work-header-status .object-control-state .pending-dots')).toHaveCount(1);
  await expect(page.locator('.work-header-status .object-control-state .pending-dots')).toBeHidden();
  await expect(page.locator('.work-header-status .object-control-state')).toHaveAttribute('aria-busy', 'true');
  assert.equal(await button(page, 'start-work').count(), 0);
  observed = 'stopping';
  await api(page, "await adapter.refreshWorkStatus('work-1')");
  await expect(page.locator('.work-header-status')).toHaveAttribute('aria-label', 'Observed: Stopping');
  await expect(page.locator('.work-header-status')).toHaveAttribute('title', 'Observed: Stopping');
  await expect(page.locator('.work-header-status .object-control-state')).toContainText('Stop Work');
  observed = 'stopped';
  state = 'succeeded';
  await api(
    page,
    "await adapter.checkOperation('op-stop'); await adapter.listWorks(); await adapter.refreshWorkStatus('work-1')",
  );
  await expect(page.getByRole('heading', { name: 'This Work is stopped' })).toBeVisible();
  await expect(button(page, 'start-work')).toBeEnabled();
  await backToWorks(page);
  await expect(page.locator('.work-row')).toContainText('Stopped');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'works').length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/stop')).length, 1);
});

test('DWUI-016/017 Start to Ready, terminal readback failure and retry preserve original ID and drafts', async t => {
  let observed = 'stopped',
    desired = 'stopped',
    accepted = false,
    terminal = false,
    fail = false;
  const raw = () => ({
    id: 'work-1',
    name: 'Recovery Work',
    observedState: observed,
    desiredState: desired,
    controlVersion: accepted ? 2 : 1,
  });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/start') {
      accepted = true;
      desired = 'running';
      return { json: { operationId: 'original-start', workId: 'work-1' } };
    }
    if (r.path === 'operations/original-start')
      return {
        json: { operationId: 'original-start', workId: 'work-1', kind: 'start-work', state: terminal ? 'succeeded' : 'running' },
      };
    if (r.path === 'works' || r.path === 'works/work-1')
      return fail
        ? { status: 503, json: { message: 'Work readback unavailable' } }
        : { json: r.path === 'works' ? { works: [raw()] } : raw() };
  });
  await button(page, 'start-work').click();
  await expect(page.locator('.object-control-state')).toContainText('Start Work');
  await expect(page.locator('.object-control-progress')).toHaveCount(0);
  await expect(page.locator('#modal')).toHaveCount(0);
  observed = 'starting';
  await api(page, "await adapter.refreshWorkStatus('work-1')");
  await expect(page.locator('.work-header-status')).toHaveAttribute('aria-label', 'Observed: Starting');
  await expect(page.locator('.work-header-status')).toHaveAttribute('title', 'Observed: Starting');
  await expect(page.locator('.work-header-status .object-control-state')).toContainText('Start Work');
  terminal = true;
  fail = true;
  await api(
    page,
    "await adapter.checkOperation('original-start'); await adapter.refreshWorkStatus('work-1').catch(()=>{}); await adapter.listWorks().catch(()=>{})",
  );
  assert.equal(await api(page, 'return adapter.state.operations[0].state'), 'succeeded');
  await expect(page.locator('.work-state')).toContainText('Work readback unavailable');
  fail = false;
  observed = 'ready';
  await api(page, "await adapter.refreshWorkStatus('work-1'); await adapter.listWorks()");
  await expect(page.locator('.work-header')).toContainText('Ready');
  await expect(page.locator('#composer')).toBeVisible();
  await page.locator('#composer').fill('keep my task');
  await api(page, "await adapter.refreshWorkStatus('work-1')");
  await expect(page.locator('#composer')).toHaveValue('keep my task');
  await backToWorks(page);
  await expect(page.locator('.work-row')).toContainText('Ready');
  await expect(page.locator('.work-row')).not.toContainText('Start Work');
  assert.equal(await api(page, "return adapter.getOperation('original-start')?.id"), 'original-start');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/start')).length, 1);
});

test('DWUI-017 hidden page stops metadata, visible resumes, user Pause survives Close and Back', async t => {
  const { page, requests } = await fixture(t, r =>
    r.path === 'operations/original'
      ? { json: { operationId: 'original', workId: 'work-1', kind: 'start-work', state: 'running' } }
      : undefined,
  );
  await api(
    page,
    "adapter.accepted({ operationId: 'original', workId: 'work-1' }, 'work-1', 'Start Work'); adapter.pauseOperation('original'); adapter.observePage('work-1', false)",
  );
  const before = requests.length;
  await api(page, 'await adapter.pollOperations()');
  assert.equal(requests.length, before);
  await api(page, "adapter.observePage('work-1', true); await adapter.pollOperations()");
  assert.equal(requests.filter(r => r.path === 'operations/original').length, 0);
  await button(page, 'work-operations').click();
  await page.locator('#task-inspector [data-action=operation][data-id=original]').click();
  await expect(button(page, 'resume-operation')).toBeVisible();
  await button(page, 'close-task-inspector').click();
  await button(page, 'close-task-inspector').click();
  await backToWorks(page);
  assert.equal(await api(page, "return adapter.operationPaused('original')"), true);
  await api(page, "adapter.resumeOperation('original'); await adapter.pollOperations()");
  assert.ok(requests.some(r => r.path === 'operations/original'));
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-018 reload recovers original Stop through canonical kind and reaches Stopped in list', async t => {
  let stopped = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return { json: { operations: [{ operationId: 'persisted-stop', workId: 'work-1', type: 'Work action' }] } };
    if (r.path === 'operations/persisted-stop')
      return {
        json: { operationId: 'persisted-stop', workId: 'work-1', kind: 'stop-work', state: stopped ? 'succeeded' : 'running' },
      };
    if (r.path === 'works' || r.path === 'works/work-1') {
      const raw = {
        id: 'work-1',
        name: 'Recovery Work',
        desiredState: 'stopped',
        observedState: stopped ? 'stopped' : 'stopping',
        controlVersion: 3,
      };
      return { json: r.path === 'works' ? { works: [raw] } : raw };
    }
  });
  await page.reload();
  await expect(page.locator('.work-header')).toContainText('Stopping');
  await button(page, 'work-operations').click();
  await expect(page.locator('#task-inspector [data-action=operation][data-id=persisted-stop]')).toBeVisible();
  await button(page, 'close-task-inspector').click();
  await backToWorks(page);
  await expect(page.locator('.work-row')).toContainText('Stopping');
  stopped = true;
  await expect(page.locator('.work-row')).toContainText('Stopped', { timeout: 10000 });
  await expect(page.locator('.work-row [data-action="start-work"]')).toBeEnabled();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-001 recovered Work control is available on its own row and checks only the original task', async t => {
  const raw = { id: 'work-1', name: 'Recovery Work', desiredState: 'stopped', observedState: 'stopping', controlVersion: 3 };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return { json: { operations: [{ operationId: 'original-stop', workId: 'work-1', type: 'Work action' }] } };
    if (r.path === 'operations/original-stop')
      return { json: { operationId: 'original-stop', workId: 'work-1', kind: 'stop-work', state: 'running' } };
    if (r.path === 'works' || r.path === 'works/work-1') return { json: r.path === 'works' ? { works: [raw] } : raw };
  });
  await api(page, "await adapter.checkOperation('original-stop')");
  await backToWorks(page);
  const row = page.locator('.work-row').filter({ hasText: 'Recovery Work' });
  // The row keeps one compact state; original details and the read-only check
  // are on demand from that Work's own menu.
  await expect(row.locator('.object-control-state')).toContainText('Stop Work');
  await expect(row.locator('.object-control-progress')).toHaveCount(0);
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await row.locator('[data-action="work-menu"]').click();
    await button(page, 'work-current-tasks').click();
    await expect(page.locator('#task-inspector.operation-list-inspector')).toBeVisible();
    await expect(page.locator('#task-inspector [data-filter="current"]')).toHaveAttribute('aria-pressed', 'true');
    const historyBounds = await page.locator('#task-inspector').boundingBox();
    assert.ok(historyBounds && Math.abs(historyBounds.x + historyBounds.width - width) < 2);
    if (width === 1440) {
      await page.locator('#search').focus();
      await expect(page.locator('#search')).toBeFocused();
    } else await expect(page.locator('#search')).not.toBeVisible();
    await expect(page.locator('#task-inspector.operation-list-inspector')).toBeVisible();
    await button(page, 'close-task-inspector').click();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await row.locator('.work-name').click();
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await button(page, 'work-history').click();
    await expect(page.locator('#task-inspector.operation-list-inspector')).toBeVisible();
    await expect(page.locator('#task-inspector [data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
    const bounds = await page.locator('#task-inspector').boundingBox();
    assert.ok(bounds && Math.abs(bounds.x + bounds.width - width) < 2);
    if (width === 1440) {
      await button(page, 'close-task-inspector').click();
      await button(page, 'work-menu').click();
      await button(page, 'work-info').click();
    }
  }
  await page.locator('#task-inspector [data-action="operation"][data-id="original-stop"]').click();
  await button(page, 'check-operation').click();
  assert.ok(requests.some(r => r.method === 'GET' && r.path === 'operations/original-stop'));
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('recovered Work keeps five failed retries in history, never as menu progress rows after reload', async t => {
  const ids = Array.from({ length: 5 }, (_, i) => `retry-history-${i}`);
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return {
        json: {
          operations: ids.map(operationId => ({
            operationId,
            workId: 'work-1',
            type: 'Retry Work',
            recordedAt: '2026-10-28T10:00:00Z',
            terminal: true,
            terminalState: 'failed',
            terminalCheckedAt: '2026-10-28T10:00:01Z',
          })),
        },
      };
    if (r.path.startsWith('operations/retry-history-'))
      return {
        json: {
          operationId: r.path.split('/')[1],
          workId: 'work-1',
          kind: 'retry-work',
          state: 'failed',
          createdAt: '2026-10-28T10:00:00Z',
          error: { message: 'synthetic old failure' },
        },
      };
  });
  for (let pass = 0; pass < 2; pass++) {
    if (pass) await page.reload();
    await expect(button(page, 'work-menu')).toBeVisible();
    await button(page, 'work-menu').click();
    await expect(page.locator('.work-menu-task')).toHaveCount(0);
    await button(page, 'work-info').click();
    await button(page, 'work-history').click();
    await expect(page.locator('#task-inspector.operation-list-inspector')).toBeVisible();
    await expect(page.locator('#task-inspector [data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
    const bounds = await page.locator('#task-inspector').boundingBox();
    assert.ok(bounds && Math.abs(bounds.x + bounds.width - 1440) < 2);

    await expect(page.locator('.operation-list > button')).toHaveCount(5);
    await page.locator('[data-action=operation][data-id=retry-history-0]').click();
    await expect(page.locator('.phase-track')).toContainText('failed');
    assert.equal(requests.filter(r => r.path === 'operations/work-1').length, 0);
    await button(page, 'close-task-inspector').click();
  }
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('D02 acceptance allows Stop to supersede Start while Work readback is still pending', async t => {
  const readback = deferred();
  t.after(async () => readback.resolve());
  let accepted = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works' || r.path === 'works/work-1') {
      if (accepted) await readback.promise;
      const raw = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
      return { json: r.path === 'works' ? { works: [raw] } : raw };
    }
    if (r.path.endsWith('/start')) {
      accepted = true;
      return { json: { operationId: 'op-start', workId: 'work-1' } };
    }
    if (r.path.endsWith('/stop')) return { json: { operationId: 'op-stop', workId: 'work-1' } };
    if (r.path === 'operations/op-start') return { json: { state: 'superseded', operationId: 'op-start', workId: 'work-1' } };
  });
  await button(page, 'start-work').click();
  await expect(page.locator('.object-control-state')).toContainText('Start Work');
  await expect(page.locator('.object-control-progress')).toHaveCount(0);
  await expect(page.locator('#modal')).toHaveCount(0);
  await button(page, 'work-menu').click();
  await button(page, 'stop-work').click();
  await button(page, 'confirm-stop').click();
  await expect(page.locator('#task-inspector')).toContainText('op-stop');
  assert.equal(requests.filter(r => r.path.endsWith('/start')).length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/stop')).length, 1);
  readback.resolve();
});
