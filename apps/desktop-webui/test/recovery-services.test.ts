import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import {
  fixture,
  button,
  uiuxEvidence,
  chatWrites,
  focusFixture,
  degradedWork,
  webPort,
  noServiceControls,
  api,
  controlRun,
  openResponseSettings,
  controlRequest,
  controlFixture,
  serviceViewFixture,
  base,
  brainCandidate,
} from './recovery-fixture.js';
import { requiresNavigation, openWorkTab, openSharedChat, openWorkSettings } from './work-navigation.js';

test('Service feedback: a failed non-required Service is explicit while the Work and other Services stay usable', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1') return degradedWork;
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            { serviceId: 'service-a', name: 'Tool A', enabled: true, observedState: 'ready', access: webPort('a.work.test') },
            {
              serviceId: 'service-b',
              name: 'Tool B',
              enabled: true,
              observedState: 'failed',
              access: webPort('b.work.test'),
              lastError: {
                code: 'SERVICE_START_FAILED',
                stage: 'service-start',
                message: 'The service could not start.',
                remediation: 'Correct the executable or runtime configuration and retry the service.',
                retryable: true,
                exitCode: 0,
                correlationId: 'corr-b',
              },
            },
          ],
        },
      };
    return focusFixture(r);
  });
  const notice = page.locator('.work-notice');
  await expect(notice).toContainText('Tool B failed');
  await expect(notice).not.toContainText('capabilities');
  await expect(notice.locator('[data-action="service-details"][data-id="service-b"]')).toHaveCount(1);
  // The ready Service keeps its normal entry and the Agent stays usable.
  await expect(page.locator('iframe')).toBeVisible();
  await expect(page.locator('#composer')).toBeEnabled();
  await notice.locator('[data-action="service-details"][data-id="service-b"]').click();
  await expect(page.locator('#modal-title')).toHaveText('Tool B');
  await expect(page.locator('#modal .service-explanation')).toContainText('Tool B failed to start');
  await expect(page.locator('#modal .service-explanation')).toContainText('The service could not start.');
  await page.locator('#modal .service-diagnostics > summary').click();
  const diagnostics = page.locator('#modal .service-diagnostics');
  for (const value of ['SERVICE_START_FAILED', 'service-start', 'Exit code', 'corr-b', 'Correct the executable', 'Retryable'])
    await expect(diagnostics).toContainText(value);
  await expect(diagnostics.locator('code', { hasText: '0' })).toHaveCount(1);
  await expect(page.locator('#modal [data-action="operation"]')).toHaveCount(0);
  await uiuxEvidence(page, 'service-failed-details');
  await button(page, 'close-modal').click();
  await page.locator('#service-select').click();
  await page.locator('[data-action="select-service"][data-id="service-b"]').click();
  await expect(page.locator('.empty')).toContainText('Tool B failed to start');
  await expect(page.locator('.empty')).toContainText('The service could not start.');
  await uiuxEvidence(page, 'service-failed-placeholder');
  assert.equal(noServiceControls(requests), 0);
  assert.equal(chatWrites(requests).length, 0);
});

test('Service feedback: a confirmed Starting Service reads as starting and never as a failure', async t => {
  let observed = 'starting';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1') return observed === 'starting' ? degradedWork : undefined;
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            { serviceId: 'service-a', name: 'Tool A', enabled: true, observedState: observed, access: webPort('a.work.test') },
          ],
        },
      };
    return focusFixture(r);
  });
  const notice = page.locator('.work-notice');
  await expect(notice).toContainText('Tool A is starting');
  await expect(notice).not.toContainText('failed');
  await expect(notice).not.toContainText('capabilities');
  await openWorkTab(page, 'Services');
  await expect(page.locator('.startup-placeholder')).toContainText('Tool A is starting');
  await expect(page.locator('iframe')).toHaveCount(0);
  observed = 'ready';
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  await expect(page.locator('iframe')).toBeVisible();
  await expect(page.locator('.startup-placeholder')).toHaveCount(0);
  await expect(page.locator('.work-notice')).toHaveCount(0);
  assert.equal(noServiceControls(requests), 0);
});

test('Service feedback: recovery preserves its original cause until Ready', async t => {
  let observed = 'recovering';
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1') return observed === 'recovering' ? degradedWork : undefined;
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'service-a',
              name: 'Tool A',
              enabled: true,
              observedState: observed,
              access: webPort('a.work.test'),
              ...(observed === 'recovering'
                ? {
                    lastError: {
                      code: 'SERVICE_EXITED',
                      stage: 'service-recovery',
                      message: 'The service process exited.',
                      remediation: 'Inspect service logs.',
                      exitCode: 0,
                      retryable: true,
                    },
                  }
                : { lastError: null }),
            },
          ],
        },
      };
    return focusFixture(r);
  });
  const notice = page.locator('.work-notice');
  await expect(notice).toContainText('Tool A is recovering');
  await expect(notice).toContainText('The service process exited.');
  await page.evaluate(async () => {
    const path = '/desktop/browser/locale.js';
    const locale = await import(path);
    locale.chooseLocale('zh-CN');
  });
  await expect(notice).toContainText('Tool A 正在恢复');
  await expect(notice).toContainText('The service process exited.');
  await page.evaluate(async () => {
    const path = '/desktop/browser/locale.js';
    const locale = await import(path);
    locale.chooseLocale('en');
  });
  await notice.locator('[data-action="service-details"]').click();
  await expect(page.locator('#modal .service-explanation')).toContainText('The service process exited.');
  await button(page, 'close-modal').click();
  observed = 'ready';
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  await expect(page.locator('.work-notice')).toHaveCount(0);
});

test('temporary cleanup remains visible when Service logs fail and refresh confirms completion', async t => {
  let state = 'pending';
  const cleanup = () => ({
    workId: 'work-1',
    serviceId: 'service-probe',
    runId: 'run-probe',
    createOperationId: 'operation-create',
    operationId: 'operation-cleanup',
    trigger: 'run-cancelled',
    state,
    stage: state === 'completed' ? 'release' : 'remove',
    ...(state === 'pending' ? { errorCode: 'DOCKER_UNAVAILABLE' } : {}),
    logState: 'unavailable',
    updatedAt: '2026-10-12T00:01:00Z',
    truncated: false,
    events: [
      {
        at: '2026-10-12T00:01:00Z',
        stage: state === 'completed' ? 'release' : 'remove',
        outcome: state === 'completed' ? 'succeeded' : 'unconfirmed',
      },
    ],
  });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/services')
      return {
        json: {
          services: [
            { serviceId: 'service-a', name: 'Tool A', enabled: true, observedState: 'ready', access: webPort('a.work.test') },
            {
              serviceId: 'service-probe',
              name: 'Probe',
              enabled: true,
              observedState: 'failed',
              access: { hostname: 'probe.work.test', ports: [] },
              temporary: { mode: 'once', state: 'completed', exitCode: 7, cleanupState: state },
            },
          ],
        },
      };
    if (r.path === 'works/work-1/temporary-cleanups/service-probe') return { json: cleanup() };
    if (r.path === 'works/work-1/services/service-probe/logs')
      return { status: 503, json: { message: 'Log snapshot unavailable' } };
    return focusFixture(r);
  });
  await button(page, 'service-picker').click();
  await page.locator('#modal [data-action="service-details"][data-id="service-probe"]').click();
  const modal = page.locator('#modal');
  await expect(modal).toContainText('Exit code');
  await expect(modal).toContainText('7');
  await expect(modal).toContainText('Waiting to retry');
  await expect(modal).toContainText('Docker is unavailable');
  await expect(modal).toContainText('Service output could not be archived');
  await page.evaluate(async () => {
    const path = '/desktop/browser/locale.js';
    const locale = await import(path);
    locale.chooseLocale('zh-CN');
  });
  await expect(modal).toContainText('等待重试');
  await expect(modal).toContainText('Docker 不可用');
  await page.evaluate(async () => {
    const path = '/desktop/browser/locale.js';
    const locale = await import(path);
    locale.chooseLocale('en');
  });
  await expect(modal.locator('[data-action="check-operation"][data-id="operation-cleanup"]')).toHaveCount(1);
  await expect(modal.locator('[data-control="retry"]')).toHaveCount(0);
  state = 'completed';
  await button(page, 'refresh-temporary-cleanups').click();
  await expect(modal).toContainText('Confirmed complete');
  await expect(modal).not.toContainText('Docker is unavailable');
  assert.equal(noServiceControls(requests), 0);
});

test('temporary cleanup retains the original Run confirmed cleanup facts when its reread fails', async t => {
  let failed = false;
  const run = { ...controlRun('run-cleanup', 6, 'session-1', { kind: 'chat' }) };
  const cleanup = {
    workId: 'work-1',
    serviceId: 'service-probe',
    runId: 'run-cleanup',
    createOperationId: 'operation-create',
    operationId: 'operation-cleanup',
    trigger: 'run-cancelled',
    state: 'pending',
    stage: 'remove',
    errorCode: 'TEMPORARY_CREATE_UNCONFIRMED',
    updatedAt: '2026-10-12T00:01:00Z',
    truncated: false,
    events: [{ at: '2026-10-12T00:01:00Z', stage: 'remove', outcome: 'unconfirmed' }],
  };
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
          messages: [
            {
              entryId: 'user-cleanup',
              runId: 'run-cleanup',
              role: 'user',
              blocks: [{ blockId: 'user-cleanup', type: 'text', text: 'Original prompt' }],
            },
          ],
          runs: [run],
        },
      };
    if (r.path === 'works/work-1/runs/run-cleanup') return { json: run };
    if (r.path === 'works/work-1/temporary-cleanups')
      return failed
        ? { status: 503, json: { message: 'Cleanup read unavailable' } }
        : { json: { items: [cleanup], truncated: false } };
    return focusFixture(r);
  });
  await page.locator('.message-execution').filter({ hasText: 'cancelled' }).locator('[data-action="run-details"]').click();
  const inspector = page.locator('#run-inspector');
  const refresh = inspector.locator('[data-action="refresh-temporary-cleanups"]');
  await expect(inspector).toContainText('The original container creation has not been confirmed');
  failed = true;
  await refresh.click();
  await expect(inspector).toContainText('Cleanup read unavailable');
  await expect(inspector).not.toContainText('Cleanup status is not confirmed');
  await expect(inspector).toContainText('Waiting to retry');
  await expect(inspector).toContainText('The original container creation has not been confirmed');
  await expect(refresh).toBeEnabled();
});

test('late temporary cleanup response cannot repopulate a changed Core identity', async t => {
  const { page } = await fixture(t, async r => {
    if (r.path === 'works/work-1/temporary-cleanups') {
      await new Promise(done => setTimeout(done, 500));
      return {
        json: {
          items: [
            {
              workId: 'work-1',
              serviceId: 'service-old',
              runId: 'run-old',
              createOperationId: 'operation-old',
              state: 'pending',
              stage: 'remove',
              trigger: 'run-cancelled',
              updatedAt: '2026-10-12T00:01:00Z',
              truncated: false,
              events: [],
            },
          ],
          truncated: false,
        },
      };
    }
    return focusFixture(r);
  });
  await api(page, "void adapter.loadTemporaryCleanups('work-1','run','run-old').catch(()=>undefined)");
  await api(page, "await adapter.switchCore('http://another.test')");
  await page.waitForTimeout(700);
  assert.equal(await api(page, 'return adapter.temporaryCleanups.size'), 0);
});

test('Service feedback: multiple failures and a Web-less failure use the Service management direction', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1') return degradedWork;
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            { serviceId: 'service-a', name: 'Tool A', enabled: true, observedState: 'ready', access: webPort('a.work.test') },
            { serviceId: 'service-b', name: 'Tool B', enabled: true, observedState: 'failed', access: webPort('b.work.test') },
            {
              serviceId: 'service-c',
              name: 'Tool C',
              enabled: true,
              observedState: 'failed',
              access: { hostname: 'c.work.test', ports: [] },
            },
          ],
        },
      };
    return focusFixture(r);
  });
  const notice = page.locator('.work-notice');
  await expect(notice).toContainText('2 Services failed');
  await expect(notice.locator('[data-action="manage-services"]')).toHaveCount(1);
  await notice.locator('[data-action="manage-services"]').click();
  await expect(page.locator('#modal-title')).toHaveText('Services');
  await page.locator('#modal [data-action="service-details"][data-id="service-c"]').click();
  await expect(page.locator('#modal-title')).toHaveText('Tool C');
  await expect(page.locator('#modal .service-explanation')).toContainText('Tool C failed');
  assert.equal(noServiceControls(requests), 0);
});

test('Service feedback: an interrupted Service catalog keeps the last confirmed facts, stops booting and recovers', async t => {
  let interrupted = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1') return degradedWork;
    if (r.path.endsWith('/services')) {
      if (interrupted) return { status: 503, json: { code: 'UNAVAILABLE', message: 'Service listing unavailable' } };
      return {
        json: {
          services: [
            { serviceId: 'service-a', name: 'Tool A', enabled: true, observedState: 'starting', access: webPort('a.work.test') },
          ],
        },
      };
    }
    return focusFixture(r);
  });
  await openWorkTab(page, 'Services');
  await expect(page.locator('.startup-placeholder')).toHaveCount(1);
  interrupted = true;
  await api(page, "await adapter.loadServices('work-1').catch(() => undefined);");
  await expect(page.locator('.work-notice')).toHaveCount(0);
  await expect(page.locator('.service-workspace .feedback')).toContainText('Service listing unavailable');
  await expect(page.locator('.service-workspace .feedback [data-action="retry-services"]')).toHaveCount(1);
  await expect(page.locator('.startup-placeholder')).toHaveCount(0);
  await expect(page.locator('.empty')).toContainText('Tool A is starting');
  interrupted = false;
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('.work-notice')).toContainText('Tool A is starting');
  await expect(page.locator('.startup-placeholder')).toHaveCount(1);
  assert.equal(noServiceControls(requests), 0);
});

test('Service startup placeholder fades only its four squares and ends on the first confirmed fact', async t => {
  let observed = 'starting',
    enabled = true,
    interrupted = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1') return degradedWork;
    if (r.path.endsWith('/services')) {
      if (interrupted) return { status: 503, json: { message: 'Service listing unavailable' } };
      return {
        json: {
          services: [
            { serviceId: 'service-a', name: 'Tool A', enabled, observedState: observed, access: webPort('a.work.test') },
          ],
        },
      };
    }
    return focusFixture(r);
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openWorkTab(page, 'Services');
  const placeholder = page.locator('.startup-placeholder'),
    main = page.locator('#workspace-main');
  await expect(placeholder).toHaveCount(1);
  await expect(placeholder).toHaveAttribute('role', 'status');
  await expect(placeholder).toHaveAttribute('aria-busy', 'true');
  await expect(placeholder.locator('.pending-dots')).toHaveCount(0);
  await expect(placeholder.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  const rects = placeholder.locator(':scope > svg > rect');
  await expect(rects).toHaveCount(4);
  const motion = () =>
    rects.evaluateAll(nodes =>
      nodes.map(node => {
        const style = getComputedStyle(node);
        return {
          name: style.animationName,
          duration: style.animationDuration,
          delay: style.animationDelay,
          opacity: Number(style.opacity),
        };
      }),
    );
  const running = await motion();
  for (const item of running) assert.deepEqual([item.name, item.duration], ['startup-square-fade', '1.2s']);
  assert.deepEqual(
    running.map(item => item.delay),
    ['0s', '0.2s', '0.6s', '0.4s'],
  );
  const samples = [running.map(item => item.opacity)];
  for (let round = 0; round < 4; round++) {
    await page.waitForTimeout(140);
    samples.push((await motion()).map(item => item.opacity));
  }
  assert.ok(
    samples.some(sample => sample.some((value, index) => value !== samples[0]![index])),
    'the four squares must actually fade',
  );
  assert.equal(await page.locator('.work-header-status').evaluate(node => getComputedStyle(node).animationName), 'none');
  await uiuxEvidence(page, 'service-startup-placeholder');
  const geometry = await placeholder.locator(':scope > svg').boundingBox();
  assert.deepEqual([geometry?.width, geometry?.height], [20, 20]);
  const placeholderNode = await placeholder.elementHandle(),
    rectNode = await rects.first().elementHandle();
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  await expect(placeholder).toHaveCount(1);
  assert.equal(await placeholderNode!.evaluate(node => node.isConnected), true);
  assert.equal(await rectNode!.evaluate(node => node.isConnected), true);
  assert.deepEqual(await placeholder.locator(':scope > svg').boundingBox(), geometry);
  // Every terminal or unconfirmed fact ends the booting placeholder immediately.
  for (const next of ['failed', 'stopped'] as const) {
    observed = next;
    await api(page, "await adapter.loadServices('work-1');");
    await expect(page.locator('.startup-placeholder')).toHaveCount(0);
    await expect(main.locator('.empty')).toContainText(next === 'failed' ? 'Tool A failed' : 'Tool A is stopped');
  }
  observed = 'starting';
  enabled = false;
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('.startup-placeholder')).toHaveCount(0);
  await expect(main.locator('.empty')).toContainText('Tool A is disabled');
  enabled = true;
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('.startup-placeholder')).toHaveCount(1);
  interrupted = true;
  await api(page, "await adapter.loadServices('work-1').catch(() => undefined);");
  await expect(page.locator('.startup-placeholder')).toHaveCount(0);
  interrupted = false;
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('.startup-placeholder')).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(async () => (await motion()).map(item => [item.name, item.opacity]))
    .toEqual(Array.from({ length: 4 }, () => ['none', 0.7]));
  // A retained application keeps its document instead of the booting placeholder.
  observed = 'ready';
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  await expect(page.locator('.startup-placeholder')).toHaveCount(0);
  await expect(page.locator('iframe')).toBeVisible();
  observed = 'starting';
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  await expect(page.locator('iframe')).toBeVisible();
  await expect(page.locator('.startup-placeholder')).toHaveCount(0);
  assert.equal(noServiceControls(requests), 0);
});

test('Service details: explanation, safe diagnostics and bounded logs stay bound to the original Service', async t => {
  const hostile = '<img src=x onerror="window.__serviceLeak=1">';
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1') return degradedWork;
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'service-a',
              name: `Tool A ${hostile}`,
              enabled: true,
              observedState: 'failed',
              access: webPort('a.work.test'),
              lastError: {
                code: 'SERVICE_EXITED',
                stage: 'service-start',
                message: `Process exited ${hostile}`,
                remediation: `Correct it ${hostile}`,
                retryable: false,
                exitCode: 1,
                correlationId: 'corr-a',
              },
            },
            { serviceId: 'service-b', name: 'Tool B', enabled: true, observedState: 'ready', access: webPort('b.work.test') },
          ],
        },
      };
    if (r.path === 'works/work-1/services/service-a/logs') {
      await gate;
      return {
        json: {
          serviceId: 'service-a',
          status: 'available',
          text: `Late A log ${hostile}`,
          collectedAt: '2026-10-20T00:00:00Z',
          truncated: false,
        },
      };
    }
    if (r.path === 'works/work-1/services/service-b/logs')
      return {
        json: {
          serviceId: 'service-b',
          status: 'available',
          text: 'B bounded log',
          collectedAt: '2026-10-20T00:00:00Z',
          truncated: false,
        },
      };
    return focusFixture(r);
  });
  await page.locator('.work-notice [data-action="service-details"][data-id="service-a"]').click();
  await expect(page.locator('#modal-title')).toHaveText(`Tool A ${hostile}`);
  await expect(page.locator('#modal .service-explanation')).toContainText(`Process exited ${hostile}`);
  const markup = await page.locator('#modal').evaluate(node => node.innerHTML);
  assert.ok(markup.includes('&lt;img src=x'), 'diagnostic text must be escaped');
  assert.ok(!markup.includes('<img src=x'), 'diagnostic text must never become markup');
  await expect(page.locator('#modal .service-diagnostics dl')).toBeHidden();
  await page.locator('#modal .service-diagnostics > summary').click();
  await expect(page.locator('#modal .service-diagnostics')).toContainText(`Correct it ${hostile}`);
  await expect(page.locator('#modal .service-diagnostics code', { hasText: 'corr-a' })).toHaveCount(1);
  await expect(page.locator('#modal .service-diagnostics code', { hasText: '1' })).toHaveCount(1);
  await expect(page.locator('#modal [data-action="operation"]')).toHaveCount(0);
  await expect(page.locator('#modal [data-pending-action~="refresh-logs"]')).toHaveAttribute('data-ui-tip', /log snapshot/);
  await expect(page.locator('#modal [data-pending-action~="refresh-logs"]')).not.toHaveAttribute('title');
  assert.equal(await page.evaluate(() => (window as any).__serviceLeak), undefined);
  await button(page, 'close-modal').click();
  await button(page, 'service-picker').click();
  await page.locator('#modal [data-action="service-details"][data-id="service-b"]').click();
  await expect(page.locator('#modal-title')).toHaveText('Tool B');
  await expect(page.locator('#modal .logs')).toContainText('B bounded log');
  release();
  await expect.poll(() => api(page, "return adapter.serviceLogs('work-1','service-a')?.value?.text;")).toContain('Late A log');
  await expect(page.locator('#modal-title')).toHaveText('Tool B');
  await expect(page.locator('#modal .logs')).toContainText('B bounded log');
  await expect(page.locator('#modal .logs')).not.toContainText('Late A log');
  await button(page, 'close-modal').click();
  await button(page, 'service-picker').click();
  await page.locator('#modal [data-action="service-details"][data-id="service-a"]').click();
  await expect(page.locator('#modal-title')).toHaveText(`Tool A ${hostile}`);
  await expect(page.locator('#modal .logs')).toContainText('Late A log');
  await expect(page.locator('#modal .logs')).not.toContainText('B bounded log');
  assert.deepEqual([...new Set(requests.filter(r => r.path.endsWith('/logs')).map(r => r.path))].sort(), [
    'works/work-1/services/service-a/logs',
    'works/work-1/services/service-b/logs',
  ]);
  assert.equal(noServiceControls(requests), 0);
  assert.equal(
    requests.filter(r => r.method === 'PATCH' || r.method === 'PUT' || r.path.endsWith('/configuration/apply')).length,
    0,
  );
});

test('Requests menu origin restores Service trigger and late list read does not take a newer dialog focus', async t => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => (release = resolve));
  t.after(async () => release());
  let started = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/agent-requests')) {
      started = true;
      await gate;
      return { json: { items: [controlRequest('completed')], nextCursor: null } };
    }
    return controlFixture(r);
  });
  await button(page, 'agent-menu').click();
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await expect.poll(() => started).toBe(true);
  await expect(page.locator('#pi-service-filter')).toHaveValue('');
  await button(page, 'close-requests').click();
  await expect(button(page, 'agent-menu')).toBeFocused();
  await openResponseSettings(page);
  await expect(page.locator('#response-model-options [aria-selected=true]')).toBeFocused();
  const response = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/agent-requests'));
  release();
  await (await response).json();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(page.locator('#modal')).toHaveClass(/chat-response-settings/);
  await expect(page.locator('#response-model-options [aria-selected=true]')).toBeFocused();
  const reads = requests.filter(r => r.path.endsWith('/agent-requests'));
  assert.equal(reads.length, 2);
  for (const limit of ['1', '25']) {
    const matching = reads.filter(r => new URLSearchParams(r.search).get('limit') === limit);
    assert.equal(matching.length, 1);
    assert.equal(matching[0]!.method, 'GET');
    assert.equal(new URLSearchParams(matching[0]!.search).get('serviceName'), limit === '1' ? 'Tool A' : null);
    assert.equal(new URLSearchParams(matching[0]!.search).has('cursor'), false);
  }
  assert.equal(chatWrites(requests).length, 0);
});

test('Service log read reaches its ten-second deadline and only an explicit retry repeats the same GET', async t => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => (release = resolve));
  t.after(async () => release());
  let reads = 0;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/services/service-a/logs') {
      if (++reads === 1) await gate;
      return {
        json: {
          serviceId: 'service-a',
          status: 'available',
          text: 'Confirmed retry log',
          collectedAt: '2026-10-20T00:00:00Z',
          truncated: false,
        },
      };
    }
    return focusFixture(r);
  });
  await page.clock.install();
  await button(page, 'service-picker').click();
  await page.locator('[data-action="service-details"][data-id="service-a"]').click();
  const modal = page.locator('#modal');
  const pending = modal.locator('[data-pending-action~="refresh-logs"]');
  await expect(pending).toHaveAttribute('aria-busy', 'true');
  await expect(modal.locator('.service-controls')).toBeVisible();
  await expect.poll(() => reads).toBe(1);
  await page.clock.runFor(10001);
  await expect(modal).toContainText(/timed out/i);
  await expect(pending).toHaveCount(0);
  await expect(button(page, 'refresh-logs')).toBeEnabled();
  assert.equal(reads, 1);
  await button(page, 'refresh-logs').click();
  await expect(modal).toContainText('Confirmed retry log');
  await expect(modal).not.toContainText(/timed out/i);
  const logReads = requests.filter(r => r.path === 'works/work-1/services/service-a/logs');
  assert.equal(logReads.length, 2);
  assert.ok(logReads[0]);
  assert.deepEqual(
    logReads.map(r => [r.method, r.search]),
    [
      ['GET', logReads[0].search],
      ['GET', logReads[0].search],
    ],
  );
  const entryWrites = requests.filter(r => r.path === 'service-entries' && r.method === 'POST');
  assert.equal(entryWrites.length, 1);
  assert.deepEqual(JSON.parse(entryWrites[0]!.body), { workId: 'work-1', serviceId: 'service-a', port: 80 });
  assert.equal(requests.filter(r => r.method !== 'GET' && !(r.path === 'service-entries' && r.method === 'POST')).length, 0);
  release();
});

test('ASVC selects exact Service and port, repeats Select without reload, and refreshes only that application', requiresNavigation('Files'), async t => {
  const { page, send, loads, requests, pause } = await serviceViewFixture(t);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(page.locator('iframe')).toBeVisible();
  await send('select', 'service-b', 8080);
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-b');
  await expect(page.locator('iframe')).toHaveAttribute('data-service-key', 'work-1:service-b:8080');
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'workspace');
  const frame = page.frameLocator('iframe');
  await frame.getByLabel('Application draft').fill('unsaved application input');
  await page.evaluate(() => {
    (window as any).asvcFrame = document.querySelector('iframe');
    (window as any).asvcComposer = document.querySelector('#composer');
  });
  await send('select', 'service-b', 8080);
  await expect(frame.getByLabel('Application draft')).toHaveValue('unsaved application input');
  assert.equal(loads['/_desktop/asvc/service-b/8080/'], 1);
  const resumeProbe = pause('probe');
  await send('refresh', 'service-b', 8080);
  await page.locator('#composer').fill('keep Chat draft during refresh');
  resumeProbe();
  await expect(frame.getByLabel('Application draft')).toHaveValue('');
  await expect(page.locator('#composer')).toHaveValue('keep Chat draft during refresh');
  assert.equal(loads['/_desktop/asvc/service-b/8080/'], 2, 'duplicate tool completion must not refresh twice');
  assert.equal(await page.evaluate(() => (window as any).asvcComposer === document.querySelector('#composer')), true);
  await page.locator('#composer').fill('keep Chat draft');
  await expect(page.locator('#modal')).toHaveCount(0);
  await send('refresh', 'service-a');
  assert.equal(loads['/_desktop/asvc/service-b/8080/'], 2);
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-b');
  // Chat shares the Service canvas; use Files to leave and unmount the iframe.
  await openWorkTab(page, 'Files');
  await send('refresh', 'service-b', 8080);
  await expect(page.locator('iframe')).toHaveCount(0);
  await send('select', 'service-c');
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-c');
  await expect(page.locator('iframe')).toHaveCount(0);
  assert.equal(
    requests.some(r => r.method === 'POST' && /\/(start|restart|stop)$/.test(r.path)),
    false,
  );
  await page.screenshot({ path: '/tmp/piwork-asvc-unavailable-pc-success.png' });
});

test('ASVC ignores observing pages, reload history and invalid targets and displays Select at mobile width', requiresNavigation('Chat'), async t => {
  const { page, send, handler, loads, requests } = await serviceViewFixture(t);
  const observer = await fixture(t, handler);
  await send('select', 'service-b');
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-b');
  const stale = {
    workId: 'work-1',
    sessionId: 'session-1',
    runId: 'asvc-1',
    sequence: '4',
    kind: {
      $case: 'tool',
      tool: {
        phase: 'tool-end',
        toolName: 'service_select',
        toolCallId: 'another-call',
        isError: false,
        result: {
          kind: 'text',
          truncated: false,
          isError: false,
          text: JSON.stringify({
            kind: 'piwork.service-view',
            version: 1,
            status: 'requested',
            action: 'select',
            serviceId: 'service-b',
          }),
        },
      },
    },
  };
  await api(observer.page, `adapter.serviceViews.consume(${JSON.stringify(stale)});`);
  await expect(observer.page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-a');
  await page.reload();
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-a');
  await api(page, `adapter.serviceViews.consume(${JSON.stringify(stale)});`);
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-a');
  await send('select', 'service-missing');
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-a');
  await page.setViewportSize({ width: 390, height: 844 });
  await openSharedChat(page);
  await send('select', 'service-b');
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-b');
  const frame = page.locator('iframe');
  await expect(frame).toHaveAttribute('data-service-key', 'work-1:service-b:80');
  await expect(frame).toBeHidden(); // Narrow Chat owns the canvas until dismissed.
  await expect.poll(() => loads['/_desktop/asvc/service-b/80/']).toBe(2);
  const entryWrites = requests.filter(r => r.path === 'service-entries' && r.method === 'POST').length;
  await page.evaluate(() => {
    (window as any).mobileSelectedFrame = document.querySelector('iframe');
    (window as any).mobileSelectedDocument = document.querySelector('iframe')?.contentDocument;
  });
  assert.equal(await page.evaluate(() => !!(window as any).mobileSelectedDocument), true);
  await button(page, 'toggle-workspace-chat').click();
  await expect(frame).toBeVisible();
  assert.equal(
    await page.evaluate(
      () =>
        (window as any).mobileSelectedFrame === document.querySelector('iframe') &&
        (window as any).mobileSelectedDocument === document.querySelector('iframe')?.contentDocument,
    ),
    true,
  );
  assert.equal(loads['/_desktop/asvc/service-b/80/'], 2);
  assert.equal(requests.filter(r => r.path === 'service-entries' && r.method === 'POST').length, entryWrites);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: '/tmp/piwork-asvc-select-mobile-success.png' });
});

test('ASVC late Select respects Settings drafts', requiresNavigation('Settings'), async t => {
  const { page, pause, requests } = await serviceViewFixture(t);
  const resume = pause('events');
  await page.locator('#composer').fill(JSON.stringify({ action: 'select', serviceId: 'service-b', port: 80 }));
  await button(page, 'send-message').click();
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length).toBe(1);
  await openWorkSettings(page);
  await page.locator('[data-action=settings-section][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('keep unsaved Settings draft');
  resume();
  await expect(page.locator('#modal [data-action=dirty-config-discard]')).toBeVisible();
  await page.screenshot({ path: '/tmp/piwork-asvc-settings-pc-confirm.png' });
  await button(page, 'close-modal').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep unsaved Settings draft');
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('ASVC leaving and returning to a Work revokes an in-flight request', async t => {
  const { page, pause, requests } = await serviceViewFixture(t);
  const resume = pause('events');
  await page.locator('#composer').fill(JSON.stringify({ action: 'select', serviceId: 'service-b', port: 80 }));
  await button(page, 'send-message').click();
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length).toBe(1);
  await page.evaluate(() => {
    location.hash = '/works';
  });
  await expect(page.locator('.works-page')).toBeVisible();
  await page.evaluate(() => {
    location.hash = '/work/work-1';
  });
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-a');
  resume();
  await expect.poll(() => api(page, "return adapter.getWork('work-1')?.run?.status;")).toBe('succeeded');
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-a');
});

test('ASVC an entry probe cannot override a newer manual selection and identity changes revoke a request', async t => {
  const { page, send, pause, requests } = await serviceViewFixture(t);
  const resumeProbe = pause('probe');
  await send('select', 'service-b');
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-b');
  await button(page, 'service-picker').click();
  await page.locator('[data-action=select-service][data-id=service-a]').click();
  resumeProbe();
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-a');
  await expect(page.locator('iframe')).toHaveAttribute('data-service-key', 'work-1:service-a:80');
  const resumeEvents = pause('events');
  await page.locator('#composer').fill(JSON.stringify({ action: 'select', serviceId: 'service-b', port: 80 }));
  await button(page, 'send-message').click();
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length).toBe(2);
  await api(page, 'await adapter.signOut();');
  await expect(page.getByLabel('Password')).toBeVisible();
  resumeEvents();
  await page.getByRole('textbox', { name: 'Account', exact: true }).fill('owner');
  await page.getByLabel('Password').fill('synthetic-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.evaluate(() => {
    location.hash = '/work/work-1';
  });
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-a');
});

test('opening and refreshing the existing candidate detail action preserves the Service iframe document', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'service-todo',
              name: 'Todo',
              enabled: true,
              observedState: 'ready',
              access: {
                hostname: 'todo.work',
                defaultPortName: 'web',
                ports: [{ name: 'web', port: 8080, url: 'http://todo.work/' }],
              },
            },
          ],
        },
      };
    if (r.path === 'service-entries')
      return {
        json: {
          entryId: 'entry-todo',
          entryUrl: base + '/_desktop/frame-app/',
          origin: base + '/_desktop/frame-app',
          embed: 'allowed',
        },
      };
    if (r.path === 'service-entries/entry-todo') return { json: { embed: 'allowed' } };
    if (r.path === '/_desktop/frame-app/')
      return { headers: { 'Content-Type': 'text/html' }, body: '<!doctype html><h1>Todo app</h1>' };
    if (r.path.endsWith('/packages'))
      return {
        json: {
          packages: [{ name: 'piwork-brain', runtime: { availability: 'available', loaded: true }, candidate: brainCandidate }],
        },
      };
  });
  await openWorkTab(page, 'Services');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('heading', { name: 'Todo app' })).toBeVisible();
  await frame.locator('body').evaluate(node => {
    node.dataset.kept = 'same-document';
  });
  await api(page, "await adapter.loadPackages('work-1');");
  const writes = requests.filter(r => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method)).length;
  const loads = requests.filter(r => r.path === '/_desktop/frame-app/').length;
  // Exercise the registered detail action while the Work's application remains
  // mounted; the action is normally reached from the Pi Packages selection.
  await page.evaluate(() => {
    const action = document.createElement('button');
    action.dataset.action = 'package-detail';
    action.dataset.id = 'piwork-brain';
    document.querySelector('#app')!.append(action);
    action.click();
  });
  await expect(page.locator('#modal')).toContainText('Verify the personal review export');
  await button(page, 'refresh-package-detail').click();
  await button(page, 'close-modal').click();
  assert.equal(await frame.locator('body').getAttribute('data-kept'), 'same-document');
  assert.equal(requests.filter(r => r.path === '/_desktop/frame-app/').length, loads);
  assert.equal(requests.filter(r => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method)).length, writes);
});

for (const fail of [false, true])
  test(`B Service details appear while their isolated log read is still pending (${fail ? 'failure' : 'success'})`, async t => {
    let release!: () => void,
      releaseRetry!: () => void,
      reads = 0;
    const gate = new Promise<void>(done => (release = done)),
      retryGate = new Promise<void>(done => (releaseRetry = done));
    t.after(async () => {
      release();
      releaseRetry();
    });
    const { page } = await fixture(t, async r => {
      if (r.path.endsWith('/services/service-a/logs')) {
        await (++reads === 1 ? gate : retryGate);
        return fail
          ? { status: 503, json: { message: 'Only logs unavailable' } }
          : {
              json: {
                serviceId: 'service-a',
                status: 'available',
                text: 'Confirmed log',
                collectedAt: '2026-10-20T00:00:00Z',
                truncated: false,
              },
            };
      }
      return focusFixture(r);
    });
    await button(page, 'service-picker').click();
    await page.locator('[data-action="service-details"][data-id="service-a"]').click();

    await expect(page.locator('#modal')).toContainText('Tool A');
    await expect(page.locator('#modal .service-controls')).toBeVisible();
    const reading = page.locator('#modal [data-pending-action~="refresh-logs"]');
    await expect(reading).toHaveAttribute('data-ui-tip', /Reading Tool A log snapshot/);
    await expect(reading).not.toHaveAttribute('title');
    await expect(reading).toHaveAttribute('aria-busy', 'true');
    await expect(reading.locator('.pending-dots')).toHaveCount(1);
    await expect(reading.locator('.action-slow-status')).toHaveCount(0);
    release();
    await expect(page.locator('#modal')).toContainText(fail ? 'Only logs unavailable' : 'Confirmed log');
    await expect(button(page, 'refresh-logs')).toBeEnabled();
    await expect(reading).toHaveCount(0);
    await expect(page.locator('#modal .service-controls')).toBeVisible();
    if (!fail) {
      await button(page, 'refresh-logs').click();
      await expect(reading.locator('.pending-dots')).toHaveCount(1);
      await page.waitForTimeout(100);
      await expect(reading.locator('.action-slow-status')).toHaveCount(0);
      releaseRetry();
      await expect(reading).toHaveCount(0);
    }
  });

test('B independent app preserves an invalid requested port instead of opening default 3000', async t => {
  const { page, requests } = await fixture(t, r =>
    r.path.endsWith('/services')
      ? {
          json: {
            services: [
              {
                serviceId: 'service-a',
                name: 'Tool A',
                enabled: true,
                observedState: 'ready',
                access: { hostname: 'a.work.test', ports: [{ port: 3000, url: 'http://a.work.test' }] },
              },
            ],
          },
        }
      : focusFixture(r),
  );
  await expect(page.locator('iframe')).toBeVisible();
  const before = requests.filter(r => r.path === 'service-entries' && r.method === 'POST').length;
  for (const port of ['0', 'bogus', '65536']) {
    await page.goto(`${base}/#/app/work-1/service-a/${port}`);
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(page.getByText('The requested port is no longer declared', { exact: false })).toBeVisible();
  }
  assert.equal(requests.filter(r => r.path === 'service-entries' && r.method === 'POST').length, before);
});

test('B continuity preserves a mounted application and composer through Work 503, but not accepted Stop', async t => {
  let offline = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1' && offline)
      return { status: 503, json: { code: 'UNAVAILABLE', message: 'Temporary Work read failure' } };
    if (r.path === 'works/work-1/stop') return { status: 202, json: { operationId: 'stop-original', workId: 'work-1' } };
    return focusFixture(r);
  });
  await expect(page.locator('iframe')).toBeVisible();
  await page.frameLocator('iframe').getByLabel('Application draft').fill('retained application input');
  await page.locator('#composer').fill('retained Chat draft');
  const original = await page.locator('iframe').elementHandle();
  const composer = await page.locator('#composer').elementHandle();
  const document = await page.frameLocator('iframe').locator('body').elementHandle();
  offline = true;
  await api(page, "await adapter.refreshWorkStatus('work-1').catch(() => undefined);");
  await expect(page.locator('.work-layout')).toBeVisible();
  await expect(button(page, 'send-message')).toBeDisabled();
  assert.equal(await original!.evaluate(node => node.isConnected), true);
  assert.equal(await composer!.evaluate(node => node.isConnected), true);
  assert.equal(await document!.evaluate(node => node.isConnected), true);
  await expect(page.frameLocator('iframe').getByLabel('Application draft')).toHaveValue('retained application input');
  offline = false;
  await api(page, "await adapter.refreshWorkStatus('work-1');");
  assert.equal(await document!.evaluate(node => node.isConnected), true);
  await expect(page.locator('#composer')).toHaveValue('retained Chat draft');
  await button(page, 'work-menu').click();
  await button(page, 'stop-work').click();
  await button(page, 'confirm-stop').click();
  await expect(page.locator('iframe')).toHaveCount(0);
  assert.equal(requests.filter(r => r.path === 'works/work-1/stop').length, 1);
});

test('B selected Service Starting to Ready prepares exactly one entry without reselection', async t => {
  let observed = 'starting';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'service-a',
              name: 'Tool A',
              enabled: true,
              observedState: observed,
              access: { hostname: 'a.work.test', ports: [{ port: 80, url: 'http://a.work.test' }] },
            },
          ],
        },
      };
    return focusFixture(r);
  });
  await openWorkTab(page, 'Services');
  assert.equal(requests.filter(r => r.path === 'service-entries' && r.method === 'POST').length, 0);
  observed = 'ready';
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('iframe')).toBeVisible();
  await expect(page.frameLocator('iframe').getByLabel('Application draft')).toBeVisible();
  for (let i = 0; i < 3; i++) await api(page, "await adapter.loadServices('work-1');");
  assert.equal(requests.filter(r => r.path === 'service-entries' && r.method === 'POST').length, 1);
});

test('an opened application survives temporary Service Starting without retaining stopped or disabled frames', async t => {
  let observed = 'ready',
    enabled = true;
  let port = 80;
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1')
      return {
        json: {
          id: 'work-1',
          name: 'Recovery Work',
          desiredState: 'running',
          observedState: observed === 'starting' ? 'degraded' : 'ready',
        },
      };
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'service-a',
              name: 'Tool A',
              enabled,
              observedState: observed,
              access: { hostname: 'a.work.test', ports: [{ port, url: 'http://a.work.test', name: 'web' }] },
            },
          ],
        },
      };
    return focusFixture(r);
  });
  await expect(page.locator('iframe')).toBeVisible();
  await page.frameLocator('iframe').getByLabel('Application draft').fill('keep this open input');
  await page.evaluate(() => {
    (window as any).startingFrame = document.querySelector('iframe');
  });
  observed = 'starting';
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  await button(page, 'service-picker').click();
  await expect(page.locator('#modal')).toContainText('Starting');
  await button(page, 'close-modal').click();
  assert.equal(await page.evaluate(() => document.querySelector('iframe') === (window as any).startingFrame), true);
  await expect(page.frameLocator('iframe').getByLabel('Application draft')).toHaveValue('keep this open input');
  observed = 'ready';
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  assert.equal(await page.evaluate(() => document.querySelector('iframe') === (window as any).startingFrame), true);
  await expect(page.frameLocator('iframe').getByLabel('Application draft')).toHaveValue('keep this open input');
  observed = 'stopped';
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('iframe')).toHaveCount(0);
  observed = 'starting';
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('iframe')).toHaveCount(0);
  observed = 'ready';
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('iframe')).toBeVisible();
  enabled = false;
  observed = 'starting';
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('iframe')).toHaveCount(0);
  enabled = true;
  observed = 'ready';
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  await expect(page.locator('iframe')).toBeVisible();
  port = 81;
  observed = 'starting';
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  await expect(page.locator('iframe')).toHaveCount(0);
});
