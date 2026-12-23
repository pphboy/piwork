import { setNarrowViewport, backToWorks } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { fixture, button, deferred, openWorksTasks, api, base } from './feedback-fixture.js';
import { mkdir } from 'node:fs/promises';

for (const action of ['start', 'retry', 'stop', 'delete', 'create'] as const)
  test(`D02/D03 ${action}: first paint, duplicate prevention and acceptance before readback`, async t => {
    const submitting = deferred(),
      refreshing = deferred();
    t.after(async () => {
      submitting.resolve();
      refreshing.resolve();
    });
    let armed = false,
      accepted = false;
    const status = action === 'start' ? 'stopped' : action === 'retry' ? 'failed' : 'ready';
    const raw = {
      id: 'work-1',
      name: 'Recovery Work',
      observedState: status,
      desiredState: status === 'stopped' ? 'stopped' : 'running',
    };
    const { page, requests } = await fixture(t, async r => {
      if (r.path === 'works' && r.method === 'GET') {
        if (accepted) await refreshing.promise;
        return { json: { works: [raw] } };
      }
      if (r.path === 'works/work-1') {
        if (accepted) await refreshing.promise;
        return { json: raw };
      }
      if (r.method === 'POST' && (r.path === `works/work-1/${action}` || (action === 'create' && r.path === 'works'))) {
        await submitting.promise;
        accepted = true;
        return { json: { operationId: `op-${action}`, workId: 'work-1' } };
      }
    });
    if (action === 'create') {
      await backToWorks(page);
      await button(page, 'new-work').click();
      await page.locator('#create-name').fill('New tool');
    }
    if (action === 'stop') {
      await button(page, 'work-menu').click();
      await button(page, 'stop-work').click();
    }
    if (action === 'delete') {
      await button(page, 'work-menu').click();
      await button(page, 'delete-work').click();
      await page.locator('#delete-confirm').check();
    }
    armed = true;
    const trigger =
      action === 'create'
        ? 'create-work'
        : action === 'stop'
          ? 'confirm-stop'
          : action === 'delete'
            ? 'confirm-delete'
            : 'start-work';
    const tabsBefore = ['start', 'retry'].includes(action) ? await page.locator('.work-tabs').boundingBox() : null;
    await button(page, trigger).click();
    await expect(button(page, trigger).locator('[role="status"]')).toContainText(
      action === 'create' ? 'Creating' : action === 'stop' ? 'Stopping' : action === 'delete' ? 'Deleting' : 'Starting',
    );
    if (tabsBefore) assert.deepEqual(await page.locator('.work-tabs').boundingBox(), tabsBefore);
    if (action === 'start' || action === 'retry')
      await expect(page.locator('[data-action="start-work"] .pending-dots')).toHaveCount(1);
    await expect(button(page, trigger)).toBeDisabled();
    await page.evaluate(action => document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.click(), trigger);
    assert.equal(
      requests.filter(r => r.method === 'POST' && (r.path.includes(`/${action}`) || (action === 'create' && r.path === 'works')))
        .length,
      1,
    );
    submitting.resolve();
    if (action === 'start' || action === 'retry') {
      // Accepted is visible in the object's existing status slot; the original
      // Operation ID is reachable on demand from that Work's own menu.
      await expect(page.locator('.object-control-state')).toContainText(action === 'retry' ? 'Retry Work' : 'Start Work');
      await expect(page.locator('.object-control-progress')).toHaveCount(0);
      await expect(page.locator('#modal')).toHaveCount(0);
    } else {
      await expect(page.locator('#task-inspector')).toContainText(`op-${action}`);
      await expect(button(page, 'close-task-inspector')).toBeEnabled();
    }
    assert.equal(armed, true);
    refreshing.resolve();
  });

test('a rejected Stop stays in its confirmation body and does not replay on close', async t => {
  const stopped = deferred();
  t.after(() => stopped.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/stop' && r.method === 'POST') {
      await stopped.promise;
      return { status: 409, json: { message: 'Stop could not be accepted' } };
    }
  });
  await page.setViewportSize({ width: 360, height: 400 });
  await button(page, 'work-menu').click();
  await button(page, 'stop-work').click();
  const dialog = page.locator('#modal');
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  const before = await cancel.boundingBox();
  await button(page, 'confirm-stop').click();
  await expect(button(page, 'confirm-stop')).toBeDisabled();
  assert.deepEqual(await cancel.boundingBox(), before);
  stopped.resolve();
  await expect(dialog.getByText('Stop could not be accepted', { exact: false })).toHaveCount(1);
  await expect(dialog.locator('.desktop-dialog-body')).toContainText('Stop could not be accepted');
  await expect(dialog.locator('.desktop-dialog-footer')).not.toContainText('Stop could not be accepted');
  await expect(cancel).toBeInViewport();
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  assert.equal(requests.filter(r => r.path === 'works/work-1/stop' && r.method === 'POST').length, 1);
});

for (const width of [360, 1440])
  test(`DWUI-OPREC-004 task recovery remains usable at ${width}px with reduced motion and long values`, async t => {
    const id = `op-${'long-id-'.repeat(26)}`;
    const { page, requests } = await fixture(t, r => {
      if (r.path === 'known-operations') return { json: { operations: [{ operationId: id, workId: '', type: 'Import Work' }] } };
      if (r.path === `operations/${id}`)
        return {
          json: {
            operationId: id,
            workId: '',
            kind: 'import-work',
            state: 'failed',
            error: { message: 'A long task needs attention' },
          },
        };
    });
    if (width === 360) await setNarrowViewport(page, width, 900);
    else await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await api(
      page,
      `await adapter.checkOperation(${JSON.stringify(id)}); adapter.getOperation(${JSON.stringify(id)}).importName='long-name-'.repeat(25); adapter.emit()`,
    );
    await backToWorks(page);
    await openWorksTasks(page);
    const task = page.locator('.recovery-task').first();
    await expect(task).toContainText('A long task needs attention');
    await expect(page.locator('.desktop-sidebar-head strong')).toHaveText('Piwork');
    assert.equal(
      await page.evaluate(async () => {
        const img = new Image();
        img.src = '/desktop/piwork-logo.svg';
        await img.decode();
        return img.naturalWidth > 0;
      }),
      true,
    );
    if (process.env.PIWORK_TEST_SCREENSHOT_DIR) {
      await mkdir(process.env.PIWORK_TEST_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/recovery-list-${width}.png`, fullPage: true });
    }
    const details = task.locator('[data-action="operation"]');
    await page.keyboard.press('Tab');
    await details.focus();
    await expect(details).toBeFocused();
    assert.ok((await details.evaluate(el => parseFloat(getComputedStyle(el).outlineWidth))) >= 2);
    await page.keyboard.press('Enter');
    await expect(page.locator('#task-inspector')).toBeVisible();
    await page.locator('.operation-technical > summary').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.operation-technical code').filter({ hasText: id })).toBeVisible();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.PIWORK_TEST_SCREENSHOT_DIR)
      await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/recovery-details-${width}.png`, fullPage: true });
    await page.keyboard.press('Escape');
    await expect(page.locator('#task-inspector')).toHaveCount(0);
    await expect(details).toBeFocused();
    assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  });

test('DWUI-017 closed Start details still recover Ready and original details without reload or replay', async t => {
  let accepted = false,
    offline = false;
  const fact = () => ({
    id: 'work-1',
    name: 'Recovery Work',
    desiredState: accepted ? 'running' : 'stopped',
    observedState: accepted ? 'ready' : 'stopped',
    controlVersion: accepted ? 2 : 1,
  });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/start') {
      accepted = true;
      offline = true;
      return { json: { operationId: 'cleared-start', workId: 'work-1' } };
    }
    if (r.path === 'operations/cleared-start')
      return { json: { operationId: 'cleared-start', workId: 'work-1', kind: 'start-work', state: 'succeeded' } };
    if (r.path === 'known-operations/cleared-start' && r.method === 'DELETE') return { json: {} };
    if (r.path === 'works' || r.path === 'works/work-1')
      return offline
        ? { status: 503, json: { message: 'readback offline' } }
        : { json: r.path === 'works' ? { works: [fact()] } : fact() };
  });
  const navigations: string[] = [];
  page.on('request', request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations.push(request.url());
  });
  await button(page, 'start-work').click();
  await button(page, 'work-menu').click();
  await button(page, 'work-current-tasks').click();
  await expect(page.locator('#task-inspector .operation-list')).toContainText('Start Work');
  await page.locator('#task-inspector [data-action="operation"][data-id="cleared-start"]').click();
  await expect(page.locator('#task-inspector')).toContainText('cleared-start');
  await api(
    page,
    "await adapter.checkOperation('cleared-start'); await adapter.refreshWorkStatus('work-1').catch(() => {}); await adapter.listWorks().catch(() => {})",
  );
  await button(page, 'close-task-inspector').click();
  await page.locator('#task-inspector [data-action="operation"][data-id="cleared-start"]').click();
  await expect(page.locator('#task-inspector')).toContainText('cleared-start');
  await button(page, 'check-operation').click();
  await expect(page.locator('#task-inspector')).toContainText('succeeded');
  await button(page, 'close-task-inspector').click();
  offline = false;
  await expect(page.locator('.work-header')).toContainText('Ready', { timeout: 10000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#composer')).toBeVisible();
  await button(page, 'work-menu').click();
  await expect(button(page, 'stop-work')).toBeEnabled();
  await page.keyboard.press('Escape');
  assert.equal(await api(page, "return adapter.getWork('work-1').lifecycleIntent"), undefined);
  assert.equal(requests.filter(r => r.path === 'works/work-1/start' && r.method === 'POST').length, 1);
  assert.deepEqual(navigations, []);
});

test('DWUI-017 browser B publishes multiple two-second updates while A response stays pending', async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  let observed = 'starting';
  const b = () => ({ id: 'work-b', name: 'Independent B', desiredState: 'running', observedState: observed, controlVersion: 2 });
  const a = { id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: 'ready', controlVersion: 2 };
  const times: number[] = [];
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works') return { json: { works: [a, b()] } };
    if (r.path === 'operations/hanging-a') {
      await gate.promise;
      return { json: { operationId: 'hanging-a', workId: 'work-1', kind: 'start-work', state: 'running' } };
    }
    if (r.path === 'operations/active-b') {
      times.push(Date.now());
      return { json: { operationId: 'active-b', workId: 'work-b', kind: 'start-work', state: 'running' } };
    }
    if (r.path === 'works/work-b') return { json: b() };
  });
  await backToWorks(page);
  await api(
    page,
    "adapter.state.operations = [{ id: 'hanging-a', workId: 'work-1', kind: 'Start Work', action: 'start', state: 'running' }, { id: 'active-b', workId: 'work-b', kind: 'Start Work', action: 'start', state: 'running' }]; adapter.scheduleOperationPoll();",
  );
  const row = page.locator('.work-row').filter({ hasText: 'Independent B' });
  await expect.poll(() => times.length, { timeout: 4000 }).toBe(1);
  observed = 'ready';
  await expect(row).toContainText('Ready', { timeout: 3500 });
  observed = 'degraded';
  await expect(row).toContainText('Degraded', { timeout: 3500 });
  assert.ok(times.length >= 3);
  for (const interval of times.slice(1).map((time, i) => time - times[i]!))
    assert.ok(interval >= 1700 && interval < 3000, `B interval ${interval}ms`);
  assert.equal(requests.filter(r => r.path === 'operations/hanging-a').length, 1);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('C02 list Start keeps original local progress and gates Open Work on real readiness', async t => {
  let started = false,
    terminal = false,
    ready = false;
  const raw = () => ({
    id: 'work-1',
    name: 'Recovery Work',
    observedState: !started || (terminal && !ready) ? 'stopped' : ready ? 'ready' : 'starting',
    desiredState: started ? 'running' : 'stopped',
    controlVersion: started ? 2 : 1,
  });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' || r.path === 'works/work-1') return { json: r.path === 'works' ? { works: [raw()] } : raw() };
    if (r.path === 'works/work-1/start') {
      started = true;
      return { json: { operationId: 'c02-start', workId: 'work-1' } };
    }
    if (r.path === 'operations/c02-start')
      return {
        json: { operationId: 'c02-start', workId: 'work-1', kind: 'start-work', state: terminal ? 'succeeded' : 'running' },
      };
  });
  await backToWorks(page);
  await button(page, 'start-work').click();
  await expect(page.locator('.work-row .object-control-state')).toContainText('Start Work');
  await expect(page.locator('.work-row .object-control-progress')).toHaveCount(0);
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.works-page')).toBeVisible();
  // The read-only check lives in the Work's own menu, next to its original task.
  const checkFromMenu = async () => {
    await page.locator('.work-row').filter({ hasText: 'Recovery Work' }).locator('[data-action="work-menu"]').click();
    await button(page, 'work-info').click();
    await button(page, 'work-history').click();
    await page.locator('#task-inspector [data-action=operation][data-id=c02-start]').click();
    await button(page, 'check-operation').click();
    await button(page, 'close-task-inspector').click();
    await expect(page.locator('#modal')).toHaveCount(0);
  };

  terminal = true;
  await checkFromMenu();
  await expect(page.getByRole('link', { name: 'Open Work', exact: true })).toHaveCount(0);
  ready = true;
  await checkFromMenu();
  await expect(page.getByRole('link', { name: 'Open Work', exact: true })).toBeVisible();
  await expect(page.locator('.works-page')).toBeVisible();
  await page.getByRole('link', { name: 'Open Work', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works/work-1/start' && r.method === 'POST').length, 1);
});

test('deep Work bootstrap collection failure recovers through the canonical Works owner only', async t => {
  let failed = true;
  const { page, requests } = await fixture(
    t,
    r => (failed && r.path === 'works' ? { status: 503, json: { message: 'Original bootstrap Works unavailable' } } : undefined),
    false,
    false,
    undefined,
    true,
  );
  await backToWorks(page);
  const problem = page.locator('.works-error-cause');
  await expect(page).toHaveURL(/#\/works$/);
  await expect(problem).toContainText('Original bootstrap Works unavailable');
  failed = false;
  await button(page, 'retry-works').first().click();
  await expect(problem).toHaveCount(0);
  await expect(page.locator('.work-name')).toContainText('Recovery Work');
  assert.equal(
    requests.some(r => r.method === 'POST' || r.method === 'PUT'),
    false,
  );
});

test('startup original-record failure retains record recovery without manual ID input and never claims an empty confirmed list', async t => {
  let failed = true;
  const { page, requests } = await fixture(
    t,
    r =>
      failed && r.path === 'known-operations'
        ? { status: 503, json: { message: 'Original record read unavailable' } }
        : undefined,
    false,
    false,
    undefined,
    true,
  );
  await backToWorks(page);
  await button(page, 'works-tasks').click();
  await expect(page.locator('#modal')).toContainText('Original record read unavailable');
  await button(page, 'find-work-task').click();
  await expect(page.locator('#operation-query')).toHaveCount(0);
  await expect(page.locator('#task-inspector')).toContainText('Original record read unavailable');
  await expect(page.locator('#task-inspector .operation-list > button')).toHaveCount(0);
  failed = false;
  await button(page, 'retry-known-operations').click();
  await expect(page.locator('#task-inspector')).not.toContainText('Original record read unavailable');
  await expect(page.locator('#operation-query')).toHaveCount(0);
  assert.equal(
    requests.some(r => r.method === 'POST' || r.method === 'PUT'),
    false,
  );
});

test('zero-Work original-record failure remains recoverable from the Works entry', async t => {
  let failed = true;
  const { page, requests } = await fixture(
    t,
    r => {
      if (r.path === 'works') return { json: { works: [] } };
      if (r.path === 'known-operations' && failed)
        return { status: 503, json: { message: 'Original record collection unavailable' } };
    },
    false,
    false,
    undefined,
    true,
  );
  await page.goto(base + '/#/works');
  const entry = button(page, 'works-tasks');
  await expect(entry).toBeVisible();
  await expect(entry).not.toContainText('(0)');
  await entry.click();
  await expect(page.locator('#modal')).toContainText('Original record collection unavailable');
  await button(page, 'find-work-task').click();
  await expect(page.locator('#task-inspector')).toContainText('Original record collection unavailable');
  await expect(button(page, 'retry-known-operations')).toBeVisible();
  failed = false;
  await button(page, 'retry-known-operations').click();
  await expect(page.locator('#task-inspector')).not.toContainText('Original record collection unavailable');
  assert.equal(
    requests.some(r => r.method === 'POST' || r.method === 'PUT'),
    false,
  );
});

test('Create Work geometry stays stable while pending and long rejection stays reachable', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works' && r.method === 'POST') {
      await gate.promise;
      return { status: 400, json: { code: 'INVALID_REQUEST', message: 'A long rejected creation message '.repeat(30) } };
    }
  });
  await setNarrowViewport(page, 360, 800);
  await backToWorks(page);
  await button(page, 'new-work').first().click();
  await page.locator('#create-name').fill('Long work name '.repeat(7));
  const before = await button(page, 'create-work').boundingBox();
  await button(page, 'create-work').click();
  await expect(button(page, 'create-work').locator('[role="status"]')).toContainText('Creating Work');
  const waiting = await button(page, 'create-work').boundingBox();
  for (const key of ['x', 'y', 'width', 'height'] as const)
    assert.ok(Math.abs(before![key] - waiting![key]) <= 1, `${key} moved`);
  await expect(button(page, 'create-work').locator('[role="status"]')).toContainText('Still waiting', { timeout: 12000 });
  const longWait = await button(page, 'create-work').boundingBox();
  for (const key of ['x', 'y', 'width', 'height'] as const)
    assert.ok(Math.abs(before![key] - longWait![key]) <= 1, `${key} moved on long wait`);
  gate.resolve();
  await expect(button(page, 'create-work')).toBeEnabled();
  await expect(button(page, 'create-work')).toBeInViewport();
  await expect(page.locator('.modal-create .modal-action-status')).toContainText('A long rejected creation message');
  const failed = await button(page, 'create-work').boundingBox();
  for (const key of ['width', 'height'] as const)
    assert.ok(Math.abs(before![key] - failed![key]) <= 1, `${key} changed on error`);
  assert.ok(
    await page
      .locator('.modal-create .modal-action-status')
      .evaluate(node => node.clientHeight <= 120 && node.scrollHeight > node.clientHeight),
  );
  if (process.env.PIWORK_TEST_SCREENSHOT_DIR) {
    await mkdir(process.env.PIWORK_TEST_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/new-work-long-rejection.png` });
  }
  assert.equal(requests.filter(r => r.path === 'works' && r.method === 'POST').length, 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
});

for (const [width, locale, reducedMotion] of [
  [1440, 'en', 'no-preference'],
  [360, 'zh-CN', 'reduce'],
] as const)
  test(`Create Work pending keeps buttons fixed at ${width}px ${locale} ${reducedMotion}`, async t => {
    const gate = deferred();
    t.after(() => gate.resolve());
    const { page } = await fixture(t, async r => {
      if (r.path === 'works' && r.method === 'POST') {
        await gate.promise;
        return { status: 400, json: { code: 'INVALID_REQUEST' } };
      }
    });
    if (width === 360) await setNarrowViewport(page, width, 900);
    else await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion });
    await page.evaluate(`import('/desktop/browser/locale.js').then(m => m.chooseLocale('${locale}'))`);
    await backToWorks(page);
    await button(page, 'new-work').click();
    await page.locator('#create-name').fill('Synthetic');
    const submit = button(page, 'create-work'),
      cancel = page.locator('#modal .modal-footer [data-action="close-modal"]').first();
    const before = await submit.boundingBox(),
      neighbor = await cancel.boundingBox();
    await submit.click();
    await expect(submit.locator('.pending-dots')).toHaveCount(1);
    assert.deepEqual(await submit.boundingBox(), before);
    assert.deepEqual(await cancel.boundingBox(), neighbor);
    if (reducedMotion === 'reduce')
      assert.equal(
        await submit
          .locator('.pending-dots i')
          .first()
          .evaluate(el => getComputedStyle(el).animationName),
        'none',
      );
    gate.resolve();
    await expect(submit).toBeEnabled();
  });

test('Advanced Create Work keeps feedback and controls reachable when the result is unknown', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works' && r.method === 'POST') {
      await gate.promise;
      return { abort: true };
    }
  });
  await backToWorks(page);
  await button(page, 'new-work').first().click();
  await page.locator('#create-name').fill('Advanced creation');
  await button(page, 'toggle-create-advanced').click();
  await page.locator('#create-agents').fill('Long advanced instructions\n'.repeat(80));
  const before = await button(page, 'create-work').boundingBox();
  await button(page, 'create-work').click();
  await expect(button(page, 'create-work').locator('[role="status"]')).toContainText('Creating Work');
  await expect(button(page, 'create-work')).toBeInViewport();
  gate.resolve();
  await expect(page.locator('.modal-create .modal-action-status')).toContainText(/unknown|lost|not confirmed/i);
  const after = await button(page, 'create-work').boundingBox();
  for (const key of ['width', 'height'] as const) assert.ok(Math.abs(before![key] - after![key]) <= 1, `${key} changed`);
  await expect(button(page, 'create-work')).toBeInViewport();
  await expect(button(page, 'create-work')).toBeDisabled();
  assert.equal(requests.filter(r => r.path === 'works' && r.method === 'POST').length, 1);
  if (process.env.PIWORK_TEST_SCREENSHOT_DIR) {
    await mkdir(process.env.PIWORK_TEST_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/new-work-expanded-unknown.png` });
  }
  await button(page, 'close-modal').click();
  await page.locator('#search').fill('not matching');
  await button(page, 'works-tasks').click();
  await expect(page.locator('#modal .recovery-task')).toContainText(/unknown|lost|not confirmed/i);
  await expect(button(page, 'find-work-task').first()).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works' && r.method === 'POST').length, 1);
});

test('DWUI-OPREC-002 New Work has no manual original-ID recovery entry', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await setNarrowViewport(page, 360, 900);
  await backToWorks(page);
  await button(page, 'new-work').click();
  await expect(page.locator('#operation-query,.original-task-lookup')).toHaveCount(0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-016 create validation retains field and execution failure offers Retry only for running goal', async t => {
  let failed = false,
    stoppedGoal = false;
  const { page } = await fixture(t, r => {
    if (r.path === 'works' && r.method === 'POST')
      return { status: 400, json: { message: 'Image is unavailable. Choose a supported image.' } };
    if (r.path === 'works/work-1' && failed)
      return {
        json: {
          id: 'work-1',
          name: 'Recovery Work',
          observedState: 'failed',
          desiredState: stoppedGoal ? 'stopped' : 'running',
          controlVersion: stoppedGoal ? 3 : 2,
          lastError: { message: 'readiness failure' },
        },
      };
  });
  await backToWorks(page);
  await button(page, 'new-work').first().click();
  await page.locator('#create-name').fill('Do not lose this name');
  await button(page, 'create-work').click();
  await expect(page.locator('#modal')).toContainText('Image is unavailable');
  await expect(page.locator('#create-name')).toHaveValue('Do not lose this name');
  await expect(button(page, 'create-work')).toBeEnabled();
  await button(page, 'close-modal').click();
  await page.locator('[data-action="open-work"]').first().click();
  await expect(page.locator('#composer')).toBeVisible();
  failed = true;
  await api(page, "await adapter.refreshWorkStatus('work-1')");
  await expect(page.locator('.work-state')).toContainText('readiness failure');
  await expect(button(page, 'start-work')).toHaveText('Retry Work');
  stoppedGoal = true;
  await api(page, "await adapter.refreshWorkStatus('work-1')");
  await expect(button(page, 'check-work').first()).toBeEnabled();
  assert.equal(await button(page, 'start-work').count(), 0);
});

test('V14 Works home keeps compact rows and ordered controls at desktop and mobile widths', async t => {
  const works = [
    { id: 'work-1', name: 'Recovery Work', description: 'An existing Work', observedState: 'ready', desiredState: 'running' },
    {
      id: 'work-2',
      name: 'A very long existing Work name 保留原始工作名称 without overflow',
      description: 'Retained stopped Work',
      observedState: 'stopped',
      desiredState: 'stopped',
    },
  ];
  const { page, requests } = await fixture(t, r => (r.path === 'works' ? { json: { works } } : undefined));
  await backToWorks(page);
  await expect(page.locator('.work-row')).toHaveCount(2);
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    const content = await page.locator('.works-page').boundingBox();
    const row = await page.locator('.work-row').first().boundingBox();
    assert(content && row);
    assert.ok(content.width > 0 && content.x >= 0);
    assert.ok(row.height >= 40 && row.height <= 120, `compact confirmed row at ${width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await expect(button(page, 'retry-works')).toBeVisible();
    await expect(button(page, 'new-work')).toBeVisible();
    await expect(button(page, 'account')).toBeVisible();
    await expect(page.locator('[data-action=filter-works][data-filter=all]')).toHaveAttribute('aria-pressed', 'true');
    if (width === 1440) {
      const toolbar = await page.locator('.works-toolbar').boundingBox();
      const heading = await page.locator('.works-toolbar .directory-heading').boundingBox();
      const search = await page.locator('#search').boundingBox();
      assert(toolbar && heading && search);
      assert.ok(row.y > toolbar.y && heading.x < search.x, 'directory controls precede the rows');
      const rowColumns = await page
        .locator('.work-row')
        .evaluateAll(rows => rows.map(item => Array.from(item.children, child => Math.round(child.getBoundingClientRect().x))));
      assert.equal(rowColumns.length, 2);
      assert.ok(
        rowColumns[0]!.every((x, index) => Math.abs(x - rowColumns[1]![index]!) <= 4),
        'row columns remain aligned',
      );
    }
    const directory = process.env.PIWORK_TEST_SCREENSHOT_DIR;
    if (directory) {
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/06-works-home-${width}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page
    .locator('.work-row')
    .first()
    .click({ position: { x: 5, y: 5 } });
  await expect(page.locator('.work-row')).toHaveCount(2);
  await page.locator('#search').fill('Recovery');
  await expect(page.locator('.work-row')).toHaveCount(1);
  await button(page, 'clear-search').click();
  await expect(page.locator('.work-row')).toHaveCount(2);
  await page.locator('.work-name[data-action="open-work"][data-id="work-1"]').click();
  await expect(page.locator('.work-header')).toBeVisible();
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    const header = await page.locator('.work-header').boundingBox();
    assert(header);
    assert.ok(header.height <= 48, `single compact Work bar at ${width}`);
    const tabs = page.locator('.work-header > .work-tabs');
    if (await tabs.isVisible()) {
      const bounds = await tabs.boundingBox();
      assert.ok(
        bounds && bounds.y >= header.y && bounds.y + bounds.height <= header.y + header.height + 1,
        'Work controls remain in the single bar',
      );
    }
    await expect(page.locator('#composer')).toHaveCount(1);
    await expect(page.locator('[data-action=tab-Chat]')).toHaveCount(0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0, 'layout and search must not mutate a Work');
});

test('Clipboard denial retains the original value and persistent recovery without a business write', async t => {
  const network = 'network-' + 'denied-'.repeat(6) + 'edge';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/services')
      return {
        json: {
          services: [
            {
              serviceId: 'web',
              name: 'Web',
              enabled: true,
              observedState: 'stopped',
              access: { hostname: `app.${network}.test`, ports: [{ port: 80, url: `http://app.${network}.test` }] },
            },
          ],
        },
      };
  });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw new DOMException('Synthetic denial', 'NotAllowedError');
        },
      },
    });
  });
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await expect(page.locator('.work-inspector')).toBeVisible();
  await expect(page.locator('.work-inspector[aria-modal=true]')).toHaveCount(0);
  await expect(page.locator('.work-inspector details')).toHaveCount(0);
  await expect(button(page, 'work-history')).toBeVisible();
  await expect(button(page, 'find-previous-export')).toBeVisible();
  await expect(button(page, 'find-work-task')).toBeVisible();
  await page.locator('[data-action="copy"][data-copy="work-1"]').click();
  const notice = page.locator('[data-control-problem]').filter({ hasText: 'Clipboard unavailable' });
  await expect(notice).toContainText('work-1');
  await page.waitForTimeout(3200);
  await expect(notice).toBeVisible();
  await expect(page.locator('.work-inspector')).toContainText('work-1');
  await expect(page.locator('.work-inspector-properties code').nth(1)).toHaveText(network);
  await page.locator(`[data-action="copy"][data-copy="${network}"]`).click();
  const networkNotice = page.locator(`[data-action=copy][data-copy="${network}"] + [data-control-problem]`);
  await expect(networkNotice).toContainText(network);
  assert.equal(
    requests.filter(record => record.method !== 'GET').length,
    0,
    JSON.stringify(requests.filter(record => record.method !== 'GET').map(record => `${record.method} ${record.path}`)),
  );
});

test('Work info keeps a long ID copyable and outside action fires once', async t => {
  const longId = 'work-' + 'long-identifier-'.repeat(8);
  const { page, requests } = await fixture(t, () => undefined, false, true, undefined, false, longId);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          (window as any).copiedWorkId = text;
        },
      },
    });
  });
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  const popover = page.locator('.work-inspector');
  await expect(popover).toBeVisible();
  await expect(popover.locator('code').first()).toHaveText(longId);
  const bounds = await popover.boundingBox();
  assert(bounds && bounds.width >= 300 && bounds.x + bounds.width <= 1440);
  await popover.locator('[data-action=copy]').first().click();
  assert.equal(await page.evaluate(() => (window as any).copiedWorkId), longId);
  await expect(popover.locator('details')).toHaveCount(0);
  await expect(popover.locator('.work-info-actions > button')).toHaveCount(3);
  await expect(button(page, 'work-history')).toBeVisible();
  await expect(button(page, 'find-work-task')).toBeVisible();
  await page.evaluate(() => {
    (window as any).outsideActions = 0;
    document.addEventListener(
      'pointerdown',
      event => {
        if ((event.target as Element).closest('#desktop-sidebar-slot a[href="#/works"], [data-action=back-works]'))
          (window as any).outsideActions++;
      },
      true,
    );
  });
  await backToWorks(page);
  await expect(page.locator('.work-row')).toBeVisible();
  assert.equal(await page.evaluate(() => (window as any).outsideActions), 1);
  await expect(popover).toHaveCount(0);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('A v2 Work info binds both menu sources to one Work and opens read-only defaults', async t => {
  const currentId = 'work-' + 'current-scope-'.repeat(6) + 'end';
  const otherId = 'work-' + 'other-scope-'.repeat(7) + 'end';
  const network = 'network-' + 'scope-'.repeat(8) + 'edge';
  const failedId = 'operation-' + 'current-failure-'.repeat(4) + 'end';
  const runningId = 'operation-' + 'current-running-'.repeat(4) + 'end';
  const otherFailedId = 'operation-' + 'other-failure-'.repeat(4) + 'end';
  const current = { id: currentId, name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
  const other = { id: otherId, name: 'Other Work', observedState: 'ready', desiredState: 'running' };
  const { page, requests } = await fixture(
    t,
    r => {
      if (r.path === 'works') return { json: { works: [current, other] } };
      if (r.path === `works/${currentId}`) return { json: current };
      if (r.path === `works/${otherId}`) return { json: other };
      if (r.path === `works/${currentId}/services`)
        return {
          json: {
            services: [
              {
                serviceId: 'web',
                name: 'Web',
                enabled: true,
                observedState: 'stopped',
                access: { hostname: `app.${network}.test`, ports: [{ port: 80, url: `http://app.${network}.test` }] },
              },
            ],
          },
        };
      if (r.path === `works/${currentId}/sessions/session-1/history`)
        return {
          json: {
            session: { workId: currentId, sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
            messages: [],
            runs: [],
          },
        };
      if (r.path === 'known-operations')
        return {
          json: {
            operations: [
              {
                operationId: failedId,
                workId: currentId,
                type: 'Start Work',
                recordedAt: '2026-01-01T00:00:00Z',
                terminal: true,
                terminalState: 'failed',
                terminalCheckedAt: '2026-01-01T00:00:02Z',
              },
              { operationId: runningId, workId: currentId, type: 'Start Work', recordedAt: '2026-01-02T00:00:00Z' },
              {
                operationId: otherFailedId,
                workId: otherId,
                type: 'Stop Work',
                recordedAt: '2026-01-03T00:00:00Z',
                terminal: true,
                terminalState: 'failed',
                terminalCheckedAt: '2026-01-03T00:00:02Z',
              },
            ],
          },
        };
      if (r.path === `operations/${failedId}`)
        return { json: { operationId: failedId, workId: currentId, kind: 'start-work', state: 'failed' } };
      if (r.path === `operations/${runningId}`)
        return { json: { operationId: runningId, workId: currentId, kind: 'start-work', state: 'running' } };
      if (r.path === `operations/${otherFailedId}`)
        return { json: { operationId: otherFailedId, workId: otherId, kind: 'stop-work', state: 'failed' } };
    },
    false,
    true,
    undefined,
    false,
    currentId,
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          (window as any).copied = text;
        },
      },
    }),
  );
  await backToWorks(page);
  await expect(page.locator('.works-page')).toBeVisible();
  const otherRow = page.locator('.work-row').filter({ hasText: 'Other Work' });
  await otherRow.locator('[data-action="work-menu"]').click();
  await button(page, 'work-info').click();
  const info = page.locator('.work-inspector');
  await expect(info).toBeVisible();
  await expect(info.locator('.work-info-name')).toHaveText('Other Work');
  await expect(info.locator('.work-inspector-properties code').first()).toHaveText(otherId);
  await expect(info.locator('details')).toHaveCount(0);
  await expect(info.locator('.work-info-actions > button')).toHaveCount(3);
  for (const action of ['work-history', 'find-previous-export', 'find-work-task']) {
    await expect(info.locator(`.work-info-actions [data-action="${action}"]`)).toHaveAttribute('data-id', otherId);
    await expect(info.locator(`.work-info-actions [data-action="${action}"]`)).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(info).toHaveCount(0);
  await expect(page.locator(`[data-work-command="row"][data-work-id="${otherId}"] [data-action="work-menu"]`)).toBeFocused();

  await otherRow.locator('[data-action="work-menu"]').click();
  await button(page, 'work-info').click();
  await button(page, 'work-history').click();
  const otherHistory = page.locator('#task-inspector.operation-list-inspector');
  await expect(otherHistory).toBeVisible();
  await expect(otherHistory.locator('.operation-history-work')).toHaveText('Other Work');
  await expect(otherHistory.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(otherHistory.locator(`[data-action="operation"][data-id="${otherFailedId}"]`)).toBeVisible();
  await expect(otherHistory.locator(`[data-action="operation"][data-id="${failedId}"]`)).toHaveCount(0);
  await expect(otherHistory.locator(`[data-action="operation"][data-id="${otherFailedId}"] code`)).toHaveCount(0);
  await button(page, 'close-task-inspector').click();

  await otherRow.locator('[data-action="work-menu"]').click();
  await button(page, 'work-info').click();
  await button(page, 'find-work-task').click();
  const otherTasks = page.locator('#task-inspector.operation-list-inspector');
  await expect(otherTasks.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(otherTasks).toContainText('Other Work');
  await expect(otherTasks.locator(`[data-action="operation"][data-id="${otherFailedId}"]`)).toBeVisible();
  await button(page, 'close-task-inspector').click();

  const currentRow = page.locator('.work-row').filter({ hasText: 'Recovery Work' });
  await currentRow.locator('.work-name').click();
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  const headerInfo = page.locator('.work-inspector');
  await expect(headerInfo.locator('.work-info-name')).toHaveText('Recovery Work');
  await expect(headerInfo.locator('.work-inspector-properties code').first()).toHaveText(currentId);
  await expect(headerInfo.locator('.work-inspector-properties code').nth(1)).toHaveText(network);
  await expect(headerInfo.locator('[data-action="work-history"]')).toHaveAttribute('data-id', currentId);
  await headerInfo.locator(`[data-action="copy"][data-copy="${currentId}"]`).click();
  assert.equal(await page.evaluate(() => (window as any).copied), currentId);
  await headerInfo.locator(`[data-action="copy"][data-copy="${network}"]`).click();
  assert.equal(await page.evaluate(() => (window as any).copied), network);
  await page.keyboard.press('Escape');
  await expect(headerInfo).toHaveCount(0);
  await expect(page.locator(`[data-work-command="header"][data-work-id="${currentId}"] [data-action="work-menu"]`)).toBeFocused();

  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'work-history').click();
  const currentHistory = page.locator('#task-inspector.operation-list-inspector');
  await expect(currentHistory.locator('.operation-history-work')).toHaveText('Recovery Work');
  await expect(currentHistory.locator('.operation-record')).toHaveCount(2);
  await currentHistory.locator('[data-filter="history"]').click();
  await expect(currentHistory.locator(`[data-action="operation"][data-id="${failedId}"]`)).toBeVisible();
  await expect(currentHistory.locator(`[data-action="operation"][data-id="${runningId}"]`)).toHaveCount(0);
  await currentHistory.locator('[data-filter="current"]').click();
  await expect(currentHistory.locator(`[data-action="operation"][data-id="${runningId}"]`)).toBeVisible();
  await expect(currentHistory.locator(`[data-action="operation"][data-id="${failedId}"]`)).toHaveCount(0);
  await button(page, 'close-task-inspector').click();
  await button(page, 'work-menu').click();
  await button(page, 'work-current-tasks').click();
  const currentTasks = page.locator('#task-inspector.operation-list-inspector');
  await expect(currentTasks.locator('[data-filter="current"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(currentTasks.locator(`[data-action="operation"][data-id="${runningId}"]`)).toBeVisible();
  await expect(currentTasks.locator(`[data-action="operation"][data-id="${failedId}"]`)).toHaveCount(0);
  await button(page, 'close-task-inspector').click();
  assert.equal(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length, 0);
});

test('A v2 Work history keeps a failed original result and checks without replaying a Start', async t => {
  const failedId = 'operation-' + 'failed-original-'.repeat(5) + 'end';
  let expired = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return {
        json: {
          operations: [
            {
              operationId: failedId,
              workId: 'work-1',
              type: 'Start Work',
              recordedAt: '2026-01-01T00:00:00Z',
              terminal: true,
              terminalState: 'failed',
              terminalCheckedAt: '2026-01-01T00:00:02Z',
            },
            { operationId: 'running-task', workId: 'work-1', type: 'Start Work', recordedAt: '2026-01-02T00:00:00Z' },
            {
              operationId: 'completed-task',
              workId: 'work-1',
              type: 'Stop Work',
              recordedAt: '2026-01-03T00:00:00Z',
              terminal: true,
              terminalState: 'succeeded',
              terminalCheckedAt: '2026-01-03T00:00:02Z',
            },
          ],
        },
      };
    if (r.path === `operations/${failedId}`)
      return expired ? { status: 410, json: { message: 'Operation gone' } } : {
        json: {
          operationId: failedId,
          workId: 'work-1',
          kind: 'start-work',
          state: 'failed',
          createdAt: '2026-01-01T00:00:00Z',
          correlationId: 'corr-original',
          checkedWorkId: 'work-1',
          checkedKind: 'start-work',
          error: {
            message: 'Original failed result',
            code: 'START_FAILED',
            stage: 'readiness',
            remediation: 'Check the Work then retry',
          },
        },
      };
    if (r.path === 'operations/running-task')
      return { json: { operationId: 'running-task', workId: 'work-1', kind: 'start-work', state: 'running' } };
    if (r.path === 'operations/completed-task')
      return { json: { operationId: 'completed-task', workId: 'work-1', kind: 'stop-work', state: 'succeeded' } };
  });
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'work-history').click();
  const history = page.locator('#task-inspector.operation-list-inspector');
  await expect(history.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(history.locator('.operation-record')).toHaveCount(3);
  const failed = history.locator(`[data-action="operation"][data-id="${failedId}"]`);
  await expect(failed).toContainText('failed');
  await expect(failed.locator('code')).toHaveCount(0);
  await history.locator('[data-filter="history"]').click();
  await expect(failed).toBeVisible();
  await expect(history.locator('[data-action="operation"][data-id="running-task"]')).toHaveCount(0);
  await history.locator('[data-filter="current"]').click();
  await expect(history.locator('[data-action="operation"][data-id="running-task"]')).toBeVisible();
  await expect(failed).toHaveCount(0);
  await history.locator('[data-filter="all"]').click();
  await failed.click();
  const detail = page.locator('#task-inspector.operation-detail-inspector');
  await expect(detail).toBeVisible();
  await expect(detail.locator('.operation-failure')).toContainText('Original failed result');
  await expect(detail.locator('.operation-failure')).toContainText('Check the Work then retry');
  const technical = detail.locator('.operation-technical');
  await expect(technical).not.toHaveAttribute('open');
  await expect(technical.locator('code').filter({ hasText: failedId })).toBeHidden();
  await technical.locator('summary').click();
  await expect(technical).toContainText(failedId);
  await expect(technical).toContainText('START_FAILED');
  await expect(technical).toContainText('readiness');
  await expect(technical).toContainText('corr-original');
  const opened = requests.filter(r => r.path === `operations/${failedId}` && r.method === 'GET').length;
  await button(page, 'check-operation').click();
  await expect(detail.locator('.operation-failure')).toContainText('Original failed result');
  await expect
    .poll(() => requests.filter(r => r.path === `operations/${failedId}` && r.method === 'GET').length)
    .toBe(opened + 1);
  expired = true;
  await button(page, 'check-operation').click();
  await expect(detail).toContainText('The original operation can no longer be verified. Its known result is unchanged.');
  await expect(detail.locator('.operation-failure')).toContainText('Original failed result');
  await button(page, 'close-task-inspector').click();
  await expect(failed).toContainText('failed');
  assert.equal(requests.filter(r => r.path === `operations/${failedId}` && r.method === 'GET').length, opened + 2);
  assert.equal(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length, 0);
});
