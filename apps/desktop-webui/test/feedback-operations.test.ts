import { requiresNavigation, openWorkSettings, openWorkTab, backToWorks } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { fixture, api, button, deferred, workTasks, openWorksTasks } from './feedback-fixture.js';

test('Work history late operation read cannot replace another Work panel', async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  let received = false,
    hold = false;
  const a = { id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: 'ready' };
  const b = { id: 'work-b', name: 'Other Work', desiredState: 'running', observedState: 'ready' };
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works') return { json: { works: [a, b] } };
    if (r.path === 'works/work-b') return { json: b };
    if (r.path === 'known-operations')
      return { json: { operations: [{ operationId: 'late-history-a', workId: 'work-1', type: 'Work action' }] } };
    if (r.path === 'operations/late-history-a') {
      if (hold) {
        received = true;
        await gate.promise;
      }
      return {
        json: {
          operationId: 'late-history-a',
          workId: 'work-1',
          kind: 'start-work',
          state: 'failed',
          error: { message: hold ? 'Old Work receipt' : 'Initial result' },
        },
      };
    }
  });
  await api(page, "await adapter.checkOperation('late-history-a')");
  hold = true;
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'work-history').click();
  await page.locator('#task-inspector [data-action=operation][data-id=late-history-a]').click();
  await button(page, 'check-operation').click();
  await expect.poll(() => received).toBe(true);
  await backToWorks(page);
  await page.locator('.work-name[data-id="work-b"]').click();
  await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
  const response = page.waitForResponse(r => r.url().endsWith('/operations/late-history-a'));
  gate.resolve();
  await response;
  await expect
    .poll(() => api(page, "return JSON.stringify(adapter.getOperation('late-history-a'))"))
    .toContain('Old Work receipt');
  assert.ok(requests.filter(r => r.path === 'operations/late-history-a').length >= 2);
  await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Old Work receipt');
  assert.equal(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length, 0);
});

test('DWUI-OPREC-001 a converged successful Work task leaves the row while its original details remain reachable', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return { json: { operations: [{ operationId: 'finished-start', workId: 'work-1', type: 'Work action' }] } };
    if (r.path === 'operations/finished-start')
      return { json: { operationId: 'finished-start', workId: 'work-1', kind: 'start-work', state: 'succeeded' } };
  });
  await api(
    page,
    "await adapter.checkOperation('finished-start'); await adapter.refreshWorkStatus('work-1'); await adapter.listWorks()",
  );
  await backToWorks(page);
  await expect(page.locator('.work-row .object-control-progress')).toHaveCount(0);
  await expect(page.locator('.work-row .object-control-state')).toHaveCount(0);
  await workTasks(page);
  await page.locator('[data-action="operation"][data-id="finished-start"]').click();
  await page.locator('.operation-technical > summary').click();
  await expect(page.locator('.operation-technical')).toContainText('finished-start');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-001 a newer Stop replaces the older Start in the Work progress area', async t => {
  const stopped = { id: 'work-1', name: 'Recovery Work', desiredState: 'stopped', observedState: 'stopped', controlVersion: 1 };
  const { page } = await fixture(t, r => {
    if (r.path === 'works' || r.path === 'works/work-1') return { json: r.path === 'works' ? { works: [stopped] } : stopped };
    if (r.path === 'works/work-1/start') return { json: { operationId: 'old-start', workId: 'work-1' } };
    if (r.path === 'works/work-1/stop') return { json: { operationId: 'new-stop', workId: 'work-1' } };
  });
  await backToWorks(page);
  await button(page, 'start-work').click();
  await api(page, "await adapter.lifecycle('work-1', 'stop')");
  // One task shows one state in the row's existing status slot; the original
  // Operation details and the read-only check stay in that Work's own menu.
  const progress = page.locator('.work-row .object-control-state');
  await expect(progress).toContainText('Stop Work');
  await expect(page.locator('.work-row .object-control-progress')).toHaveCount(0);
  await page.locator('.work-row').filter({ hasText: 'Recovery Work' }).locator('[data-action="work-menu"]').click();
  await button(page, 'work-current-tasks').click();
  await expect(page.locator('#task-inspector')).toContainText('Stop Work');
  await expect(page.locator('#task-inspector [data-id="new-stop"]')).toBeVisible();
  // The superseded Start is not the current target, so the menu does not present
  // it as the Work's outstanding task; its original result stays queryable.
  await expect(page.locator('#task-inspector .operation-list [data-id="new-stop"]')).toHaveCount(1);
});

test('DWUI-OPREC-002 an accepted Create remains on Works when its object cannot be read', async t => {
  let listFails = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' && listFails) return { status: 503, json: { message: 'List unavailable' } };
    if (r.path === 'operations/create-original')
      return { json: { operationId: 'create-original', workId: 'work-new', kind: 'create-work', state: 'running' } };
    if (r.path === 'works/work-new') return { status: 503, json: { message: 'Work unavailable' } };
  });
  await backToWorks(page);
  await api(
    page,
    "adapter.accepted({ operationId: 'create-original', workId: 'work-new' }, '', 'Create Work'); await adapter.checkOperation('create-original')",
  );
  listFails = true;
  await api(page, 'await adapter.listWorks().catch(() => {})');
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="create-original"]')).toContainText('Create Work');
  await expect(page.locator('.works-error-cause, .feedback').filter({ hasText: 'List unavailable' }).first()).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-002 reload restores original tasks while the first Work list is delayed or fails', async t => {
  let listFails = false;
  const gate = deferred();
  t.after(async () => gate.resolve());
  const records = [
    { operationId: 'reload-create', workId: 'work-new', type: 'Create Work', kind: 'create-work' },
    { operationId: 'reload-import', workId: 'work-import', type: 'Import Work', kind: 'import-work' },
    { operationId: 'reload-delete', workId: 'work-deleted', type: 'Work action', kind: 'delete-work' },
  ];
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'known-operations') return { json: { operations: records } };
    const task = records.find(item => r.path === `operations/${item.operationId}`);
    if (task) return { json: { operationId: task.operationId, workId: task.workId, kind: task.kind, state: 'running' } };
    if (r.path === 'works' && listFails) {
      await gate.promise;
      return { status: 503, json: { message: 'List unavailable' } };
    }
  });
  await backToWorks(page);
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="reload-import"]')).toBeVisible();
  const previousReads = requests.filter(r => r.path === 'known-operations').length;
  listFails = true;
  await page.reload();
  await expect.poll(() => requests.filter(r => r.path === 'known-operations').length).toBeGreaterThan(previousReads);
  await openWorksTasks(page);
  for (const task of records) await expect(page.locator(`.recovery-task[data-operation-id="${task.operationId}"]`)).toBeVisible();
  gate.resolve();
  await expect(page.locator('.works-error-cause')).toBeVisible();
  for (const task of records) await expect(page.locator(`.recovery-task[data-operation-id="${task.operationId}"]`)).toBeVisible();
  await page.locator('.recovery-task[data-operation-id="reload-import"] [data-action="operation"]').click();
  await expect(page.locator('#task-inspector')).toContainText('Import Work');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-002 a confirmed created Work takes over its original task from the temporary hint', async t => {
  let published = false;
  const existing = { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
  const created = { id: 'work-new', name: 'New Work', observedState: 'starting', desiredState: 'running' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: published ? [existing, created] : [existing] } };
    if (r.path === 'operations/create-original')
      return { json: { operationId: 'create-original', workId: 'work-new', kind: 'create-work', state: 'running' } };
  });
  await backToWorks(page);
  await api(
    page,
    "adapter.accepted({ operationId: 'create-original', workId: 'work-new' }, '', 'Create Work'); await adapter.checkOperation('create-original')",
  );
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="create-original"]')).toBeVisible();
  published = true;
  await api(page, 'await adapter.listWorks()');
  await expect(page.locator('.recovery-task[data-operation-id="create-original"]')).toHaveCount(0);
  // The created Work takes the task over in its own status slot; the original
  // Operation ID stays reachable from that Work's menu.
  // The task left the temporary list even while the disclosure stays open.
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  const created_row = page.locator('.work-row').filter({ hasText: 'New Work' });
  await expect(created_row.locator('.object-control-state')).toContainText('Create Work');
  await created_row.locator('[data-action="work-menu"]').click();
  await button(page, 'work-current-tasks').click();
  await expect(page.locator('#task-inspector [data-action="operation"][data-id="create-original"]')).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-003 failure details present recorded facts, escape text and copy the full folded ID', async t => {
  const id = `op-${'long-identifier-'.repeat(12)}end`;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return { json: { operations: [{ operationId: id, workId: 'new-work', type: 'Create Work' }] } };
    if (r.path === `operations/${id}`)
      return {
        json: {
          operationId: id,
          workId: 'new-work',
          kind: 'create-work',
          state: 'failed',
          correlationId: 'corr-123',
          error: {
            code: 'AGENT_EXITED',
            stage: 'readiness',
            message: 'Agent <img src=x onerror=alert(1)> exited',
            remediation: 'Check the runtime',
            retryable: false,
            exitCode: 0,
            secret: 'not-for-display',
          },
          diagnostics: {
            stages: [{ component: 'agent', stage: 'readiness', outcome: 'failed', message: 'Recorded <script>stage</script>' }],
            rollback: {
              state: 'failed',
              error: { code: 'ROLLBACK_FAILED', stage: 'rollback', message: 'Rollback failed', remediation: 'Check recovery' },
            },
            diagnosticCollection: { state: 'unavailable', code: 'DIAGNOSTIC_COLLECTION_FAILED' },
          },
        },
      };
  });
  await api(page, `await adapter.checkOperation(${JSON.stringify(id)})`);
  await backToWorks(page);
  await openWorksTasks(page);
  await page.locator('.recovery-task [data-action="operation"]').click();
  const dialog = page.locator('#task-inspector'),
    technical = dialog.locator('.operation-technical');
  await expect(dialog).toContainText('Agent <img src=x onerror=alert(1)> exited');
  await expect(dialog).toContainText('Check the runtime');
  await expect(dialog).toContainText('A more specific cause was not recorded');
  await expect(dialog.locator('img, script')).toHaveCount(0);
  await expect(technical).not.toHaveAttribute('open');
  await expect(technical.locator('code').filter({ hasText: id })).toBeHidden();
  await technical.locator('summary').click();
  await expect(technical).toContainText('AGENT_EXITED');
  await expect(technical).toContainText('readiness');
  await expect(technical).toContainText('corr-123');
  await expect(technical).toContainText('Recorded <script>stage</script>');
  await expect(technical).toContainText('ROLLBACK_FAILED');
  await expect(technical).toContainText('Check recovery');
  await expect(technical).toContainText('DIAGNOSTIC_COLLECTION_FAILED');
  await expect(technical).not.toContainText('not-for-display');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as any).copiedOperationId = value;
        },
      },
    });
  });
  await technical.getByRole('button', { name: 'Copy Operation ID' }).click();
  assert.equal(await page.evaluate(() => (window as any).copiedOperationId), id);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-003 missing or partial failure evidence never invents an underlying cause', async t => {
  const records = ['missing', 'generic'];
  const { page } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return { json: { operations: records.map(id => ({ operationId: id, workId: `work-${id}`, type: 'Import Work' })) } };
    if (records.some(id => r.path === `operations/${id}`)) {
      const id = r.path.split('/')[1]!;
      return {
        json: {
          operationId: id,
          workId: `work-${id}`,
          kind: 'import-work',
          state: 'failed',
          error:
            id === 'generic'
              ? { code: 'WORK_OPERATION_FAILED', stage: 'create', message: 'The Work operation failed.' }
              : { message: {}, remediation: ['invalid'] },
        },
      };
    }
  });
  await api(page, 'await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))');
  await backToWorks(page);
  await openWorksTasks(page);
  for (const id of records) {
    await openWorksTasks(page);
    await page.locator(`.recovery-task[data-operation-id="${id}"] [data-action="operation"]`).click();
    await expect(page.locator('#task-inspector')).toContainText('A more specific cause was not recorded');
    await expect(page.locator('#task-inspector')).not.toContainText('[object Object]');
    await expect(page.locator('#task-inspector')).not.toContainText('credential conflict');
    await expect(page.locator('#task-inspector [data-action="operation-service-logs"]')).toHaveCount(0);
    await button(page, 'close-task-inspector').click();
  }
});

test('DWUI-OPREC-003 generic failure codes do not masquerade as an underlying cause', async t => {
  const records = [
    {
      id: 'mcp-symptom',
      code: 'MCP_INITIALIZATION_FAILED',
      message: 'A required Work MCP server could not be initialized.',
      expected: 'A more specific cause was not recorded',
    },
    {
      id: 'package-symptom',
      code: 'PACKAGE_LOAD_FAILED',
      message: 'A selected package could not be loaded.',
      expected: 'A more specific cause was not recorded',
    },
    {
      id: 'service-symptom',
      code: 'SERVICE_STATE_UNCONFIRMED',
      message: 'The service container state is not confirmed.',
      expected: 'A more specific cause was not recorded',
    },
    {
      id: 'future-code',
      code: 'FUTURE_FAILURE',
      message: 'A future failure was reported.',
      expected: 'The underlying cause has not been confirmed',
    },
    { id: 'specific-cause', code: 'WORK_BUSY', message: 'The Work has an active Run.', expected: '' },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations')
      return {
        json: { operations: records.map(item => ({ operationId: item.id, workId: `work-${item.id}`, type: 'Create Work' })) },
      };
    const item = records.find(entry => r.path === `operations/${entry.id}`);
    if (item)
      return {
        json: {
          operationId: item.id,
          workId: `work-${item.id}`,
          kind: 'create-work',
          state: 'failed',
          error: { code: item.code, stage: 'runtime-prepare', message: item.message },
        },
      };
  });
  await api(page, 'await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))');
  await backToWorks(page);
  await openWorksTasks(page);
  await page.locator('.recovery-tasks > details > summary').click();
  for (const item of records) {
    await openWorksTasks(page);
    await page.locator(`.recovery-task[data-operation-id="${item.id}"] [data-action="operation"]`).click();
    const dialog = page.locator('#task-inspector');
    await expect(dialog).toContainText(item.message);
    if (item.expected) await expect(dialog).toContainText(item.expected);
    else {
      await expect(dialog).not.toContainText('A more specific cause was not recorded');
      await expect(dialog).not.toContainText('The underlying cause has not been confirmed');
    }
    await button(page, 'close-task-inspector').click();
  }
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

for (const source of ['service', 'apply'] as const)
  test(`DWUI-OPREC-003 ${source} diagnostic Service log link stays scoped and shows denied access`, requiresNavigation(source === 'service' ? 'Services' : 'Settings'), async t => {
    const { page, requests } = await fixture(t, r => {
      if (r.path === 'known-operations')
        return {
          json: {
            operations: [
              {
                operationId: 'service-failed',
                workId: 'work-1',
                ...(source === 'service' ? { serviceId: 'svc-a' } : {}),
                type: source === 'service' ? 'Service action' : 'Apply Work configuration',
              },
            ],
          },
        };
      if (r.path === 'operations/service-failed')
        return {
          json: {
            operationId: 'service-failed',
            workId: 'work-1',
            ...(source === 'service' ? { serviceId: 'svc-a' } : {}),
            kind: source === 'service' ? 'restart-service' : 'apply-work-configuration',
            state: 'failed',
            error: { code: 'SERVICE_START_FAILED', serviceId: 'svc-a', message: 'Service failed' },
          },
        };
      if (r.path === 'works/work-1/services')
        return {
          json: {
            services: [
              { serviceId: 'svc-a', name: 'Service A', enabled: true, observedState: 'failed' },
              { serviceId: 'svc-b', name: 'Service B', enabled: true, observedState: 'ready' },
            ],
          },
        };
      if (r.path === 'works/work-1/services/svc-a/logs') return { status: 403, json: { message: 'Logs access denied' } };
    });
    await api(page, "await adapter.checkOperation('service-failed')");
    if (source === 'service') {
      await openWorkTab(page, 'Services');
      await button(page, 'service-picker').click();

      await page.locator('#modal [data-action="service-details"][data-id="svc-a"]').click();
      await page.locator('#modal [data-action="operation"][data-id="service-failed"]').click();
    } else {
      await openWorkSettings(page);
      await page.locator('.settings-page [data-action="operation"][data-id="service-failed"]').click();
    }
    await expect(button(page, 'operation-service-logs')).toBeVisible();
    await button(page, 'operation-service-logs').click();
    await expect(page.locator('#modal')).toContainText('Logs access denied');
    assert.ok(requests.some(r => r.method === 'GET' && r.path === 'works/work-1/services/svc-a/logs'));
    assert.equal(requests.filter(r => r.path === 'works/work-1/services/svc-b/logs').length, 0);
    assert.equal(requests.filter(r => r.method === 'POST' && !r.path.endsWith('/configuration/editor/read')).length, 0);
  });

test('known Operation details shares an in-flight automatic observation without replaying a write', async t => {
  const operation = deferred();
  t.after(async () => {
    operation.resolve();
  });
  let operationStarted = false;
  const { page, requests } = await fixture(
    t,
    async r => {
      if (r.path === 'known-operations')
        return { json: { operations: [{ operationId: 'original-polled-start', workId: 'work-1', type: 'Start Work' }] } };
      if (r.path === 'operations/original-polled-start') {
        operationStarted = true;
        await operation.promise;
        return { json: { operationId: 'original-polled-start', workId: 'work-1', kind: 'start-work', state: 'succeeded' } };
      }
    },
    false,
    false,
  );
  await expect.poll(() => operationStarted).toBe(true);
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'find-work-task').click();
  await page.locator('[data-action="operation"][data-id="original-polled-start"]').click();
  operation.resolve();
  await expect(page.locator('#task-inspector .operation-technical > summary')).toBeVisible();
  await page.locator('#task-inspector .operation-technical > summary').click();
  await expect(page.locator('#task-inspector .operation-technical')).toContainText('original-polled-start');
  assert.equal(requests.filter(r => r.path === 'operations/original-polled-start' && r.method === 'GET').length, 1);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('known Operation details survives late ready-Work Service hydration without replaying a write', async t => {
  const services = deferred(),
    operation = deferred();
  t.after(async () => {
    services.resolve();
    operation.resolve();
  });
  let servicesStarted = false,
    operationStarted = false;
  const { page, requests } = await fixture(
    t,
    async r => {
      if (r.path === 'known-operations')
        return { json: { operations: [{ operationId: 'original-ready-start', workId: 'work-1', type: 'Start Work' }] } };
      if (r.path === 'works/work-1/services') {
        servicesStarted = true;
        await services.promise;
        return { json: { services: [] } };
      }
      if (r.path === 'operations/original-ready-start') {
        operationStarted = true;
        await operation.promise;
        return { json: { operationId: 'original-ready-start', workId: 'work-1', kind: 'start-work', state: 'succeeded' } };
      }
    },
    false,
    false,
  );
  await expect.poll(() => servicesStarted).toBe(true);
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="work-info"]').click();
  await expect(page.locator('.work-inspector')).toBeVisible();
  await button(page, 'find-work-task').click();
  await page.locator('[data-action="operation"][data-id="original-ready-start"]').click();
  await expect.poll(() => operationStarted).toBe(true);
  services.resolve();
  await expect(page.locator('#task-inspector-title')).toBeVisible();
  await expect(page.locator('#operation-query')).toHaveCount(0);
  operation.resolve();
  await expect(page.locator('#task-inspector .operation-technical > summary')).toBeVisible();
  await page.locator('#task-inspector .operation-technical > summary').click();
  await expect(page.locator('#task-inspector .operation-technical')).toContainText('original-ready-start');
  assert.equal(requests.filter(r => r.path === 'operations/original-ready-start' && r.method === 'GET').length, 1);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('known Operation details survives late stopped-Work Service hydration without replaying a write', async t => {
  const services = deferred(),
    operation = deferred();
  t.after(async () => {
    services.resolve();
    operation.resolve();
  });
  let servicesStarted = false,
    operationStarted = false;
  const work = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped', controlVersion: 2 };
  const { page, requests } = await fixture(
    t,
    async r => {
      if (r.path === 'known-operations')
        return { json: { operations: [{ operationId: 'original-stop', workId: 'work-1', type: 'Stop Work' }] } };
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
      if (r.path === 'operations/original-stop') {
        operationStarted = true;
        await operation.promise;
        return { json: { operationId: 'original-stop', workId: 'work-1', kind: 'stop-work', state: 'succeeded' } };
      }
    },
    false,
    false,
  );
  await expect.poll(() => servicesStarted).toBe(true);
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="work-info"]').click();
  await expect(page.locator('.work-inspector')).toBeVisible();
  await button(page, 'find-work-task').click();
  await page.locator('[data-action="operation"][data-id="original-stop"]').click();
  await expect.poll(() => operationStarted).toBe(true);
  services.resolve();
  await expect(page.locator('.work-read-feedback')).toHaveCount(0);
  await expect(page.locator('#task-inspector-title')).toBeVisible();
  await expect(page.locator('#operation-query')).toHaveCount(0);
  operation.resolve();
  await expect(page.locator('#task-inspector .operation-technical > summary')).toBeVisible();
  await page.locator('#task-inspector .operation-technical > summary').click();
  await expect(page.locator('#task-inspector .operation-technical')).toContainText('original-stop');
  assert.equal(requests.filter(r => r.path === 'operations/original-stop' && r.method === 'GET').length, 1);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});
