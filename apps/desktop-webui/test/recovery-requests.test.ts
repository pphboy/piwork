import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { fixture, api, button, chatWrites, controlRequest, controlFixture, controlRun } from './recovery-fixture.js';
import { requiresNavigation, openSharedChat } from './work-navigation.js';

test('Controls Service presence is bounded, discovers the first record, preserves terminal history and stops when hidden', async t => {
  let present = false,
    fail = false;
  const { page, requests } = await fixture(
    t,
    r => {
      if (r.path.endsWith('/agent-requests'))
        return fail
          ? { status: 503, json: { message: 'Request status unavailable' } }
          : { json: { items: present ? [controlRequest('completed', 'historical')] : [], nextCursor: null } };
      return controlFixture(r);
    },
    false,
    true,
    page => page.clock.install(),
  );
  await expect(page.locator('iframe')).toBeVisible();
  await expect
    .poll(() => api(page, "const state=adapter.requestPresence.get('work-1:Tool A');return !!state?.confirmed && !state.loading"))
    .toBe(true);
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  assert.equal(await api(page, "return adapter.requestPresence.get('work-1:Tool A').hasRecords"), false);
  present = true;
  await page.clock.runFor(5100);
  await expect.poll(() => api(page, "return adapter.requestPresence.get('work-1:Tool A')?.hasRecords")).toBe(true);

  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(button(page, 'agent-menu')).toBeFocused();
  await expect.poll(() => api(page, "return adapter.requestPresence.get('work-1:Tool A')?.loading")).toBe(false);
  fail = true;
  const failedPresence = page.waitForResponse(response => {
    const url = new URL(response.url());
    return (
      response.request().method() === 'GET' &&
      url.pathname === '/_desktop/api/works/work-1/agent-requests' &&
      url.searchParams.get('limit') === '1' &&
      url.searchParams.get('serviceName') === 'Tool A' &&
      response.status() === 503
    );
  });
  await page.clock.runFor(5100);
  await failedPresence;
  await expect.poll(() => api(page, "return adapter.requestPresence.get('work-1:Tool A')?.loading")).toBe(false);
  await expect.poll(() => api(page, "return adapter.requestPresence.get('work-1:Tool A')?.hasRecords")).toBe(true);
  await expect
    .poll(() => api(page, "return String(adapter.requestPresence.get('work-1:Tool A')?.error)"))
    .toContain('Request status unavailable');

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const reads = requests.filter(r => r.path.endsWith('/agent-requests')).length;
  await page.clock.runFor(15000);
  assert.equal(requests.filter(r => r.path.endsWith('/agent-requests')).length, reads);
  for (const r of requests.filter(r => r.path.endsWith('/agent-requests'))) {
    const q = new URLSearchParams(r.search);
    assert.equal(q.get('limit'), '1');
    assert.equal(q.get('serviceName'), 'Tool A');
  }
  assert.equal(chatWrites(requests).length, 0);
});

test('Controls Service detail reads only associated replies, returns list focus and preserves iframe, Main draft and reading position', async t => {
  let state = 'waiting_result';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/agent-requests')) return { json: { items: [controlRequest(state)], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a/cancel')) {
      state = 'cancelled';
      return { json: { requestId: 'request-a', state } };
    }
    if (r.path.endsWith('/agent-requests/request-a'))
      return { json: { request: controlRequest(state), evidence: { items: [], nextCursor: null } } };
    if (r.path.endsWith('/runs/run-background')) return { json: controlRun('run-background', 4) };
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await expect(page.locator('iframe')).toBeVisible();
  await page.locator('#composer').fill('Keep this Main draft');
  await page.evaluate(() => {
    (window as any).controlFrame = document.querySelector('iframe');
    (window as any).controlComposer = document.querySelector('#composer');
  });
  const loads = requests.filter(r => r.path === '/_desktop/focus-app/').length;
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('Original associated reply');
  await expect(page.locator('#request-inspector')).toContainText('job-original');
  await expect(page.locator('#request-inspector')).toContainText('Waiting for result');
  await expect(page.locator('#request-inspector input, #request-inspector textarea')).toHaveCount(0);
  await expect(button(page, 'retry-pi-request')).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).requestCheckButton = document.querySelector('#request-inspector .work-inspector-footer [data-action=pi-request-detail]');
  });
  await button(page, 'cancel-pi-request').click();
  await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelled/);
  await expect(button(page, 'cancel-pi-request')).toHaveCount(0);
  assert.equal(
    await page.evaluate(
      () => document.querySelector('#request-inspector .work-inspector-footer [data-action=pi-request-detail]') === (window as any).requestCheckButton,
    ),
    true,
  );
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector h2')).toHaveText('Agent request');
  await button(page, 'back-pi-requests').click();
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await expect(page.locator('[data-action=pi-request-detail]')).toBeFocused();
  await button(page, 'close-requests').click();
  await expect(button(page, 'agent-menu')).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('Keep this Main draft');
  assert.equal(await page.evaluate(() => document.querySelector('iframe') === (window as any).controlFrame), true);
  assert.equal(await page.evaluate(() => document.querySelector('#composer') === (window as any).controlComposer), true);
  assert.equal(requests.filter(r => r.path === '/_desktop/focus-app/').length, loads);
  assert.equal(requests.filter(r => r.path.includes('/sessions/session-auto/history')).length, 0);
  assert.equal(chatWrites(requests).length, 0);
  assert.equal(requests.filter(r => r.path.endsWith('/cancel')).length, 1);
  await button(page, 'service-focus').click();
  await button(page, 'focus-toggle-chat').click();
  await page.setViewportSize({ width: 360, height: 800 });
  await button(page, 'focus-toggle-chat').click();
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await expect(button(page, 'exit-service-focus')).toBeVisible();
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(button(page, 'agent-menu')).toBeFocused();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('Controls cancelling request is observed to its actual terminal result; lost cancel receipt is checked without retry', async t => {
  let state = 'running',
    lose = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/agent-requests')) return { json: { items: [controlRequest(state)], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a/cancel')) {
      state = 'cancelling';
      return lose ? { abort: true } : { json: { requestId: 'request-a' } };
    }
    if (r.path.endsWith('/agent-requests/request-a'))
      return { json: { request: controlRequest(state), evidence: { items: [], nextCursor: null } } };
    if (r.path.endsWith('/runs/run-background'))
      return { json: controlRun('run-background', state === 'running' ? 2 : state === 'cancelling' ? 3 : 6) };
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await button(page, 'pi-request-detail').click();
  await button(page, 'cancel-pi-request').click();
  await expect(page.locator('#request-inspector')).toContainText('response was lost');
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelling/);
  await expect(button(page, 'cancel-pi-request')).toBeDisabled();
  await page.clock.install();
  state = 'completed';
  await page.clock.runFor(5100);
  await expect(page.locator('#request-inspector')).toContainText(/[Cc]ompleted/);
  await expect(button(page, 'cancel-pi-request')).toHaveCount(0);
  assert.equal(requests.filter(r => r.path.endsWith('/cancel')).length, 1);
  assert.equal(chatWrites(requests).length, 0);
});

test('Controls Service scopes discard late reads, share ports, retain list scroll and clear prior identity', async t => {
  let release!: () => void,
    delayed = true;
  const gate = new Promise<void>(resolve => (release = resolve));
  t.after(async () => release());
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: ['a', 'b'].map(id => ({
            serviceId: `service-${id}`,
            name: `Tool ${id.toUpperCase()}`,
            enabled: true,
            observedState: 'ready',
            access: {
              hostname: `${id}.work.test`,
              ports: [
                { port: 80, url: `http://${id}.work.test`, name: 'web' },
                { port: 81, url: `http://${id}.work.test`, name: 'extra' },
              ],
            },
          })),
        },
      };
    if (r.path.endsWith('/agent-requests')) {
      const q = new URLSearchParams(r.search);
      if (q.get('serviceName') === 'Tool A' && delayed) {
        await gate;
        return { json: { items: [controlRequest()], nextCursor: null } };
      }
      return { json: { items: [], nextCursor: null } };
    }
    return controlFixture(r);
  });
  await expect(page.locator('#service-select')).toBeVisible();
  await expect.poll(() => requests.filter(r => r.path.endsWith('/agent-requests')).length).toBeGreaterThan(0);
  await page.locator('#service-select').click();
  await page.locator('[data-action=select-service][data-id=service-b]').click();
  await expect.poll(() => api(page, "return adapter.requestPresence.get('work-1:Tool B')?.confirmed")).toBe(true);
  release();
  await page.waitForTimeout(100);
  await expect(button(page, 'service-requests')).toHaveCount(0);
  assert.equal(await api(page, "return adapter.requestPresence.get('work-1:Tool A')?.hasRecords || false"), false);
  delayed = false;
  await button(page, 'service-picker').click();
  await page.locator('[data-action=service-details][data-id=service-b]').click();
  await page.getByRole('combobox', { name: 'Web entry', exact: true }).selectOption('81');
  await button(page, 'close-modal').click();
  assert.ok(requests.filter(r => r.path.endsWith('/agent-requests')).every(r => !new URLSearchParams(r.search).has('port')));

  await api(page, 'await adapter.signOut()');
  assert.equal(await api(page, 'return adapter.requestPresence.size'), 0);
  await expect(button(page, 'service-requests')).toHaveCount(0);
});

for (const state of ['pending', 'waiting_result'])
  test(`Controls ${state} cancellation completes original record and Close never cancels`, async t => {
    let current = state;
    const { page, requests } = await fixture(t, r => {
      if (r.path.endsWith('/agent-requests'))
        return { json: { items: [{ ...controlRequest(current), runIds: [] }], nextCursor: null } };
      if (r.path.endsWith('/agent-requests/request-a'))
        return { json: { request: { ...controlRequest(current), runIds: [] }, evidence: { items: [], nextCursor: null } } };
      if (r.path.endsWith('/agent-requests/request-a/cancel')) {
        current = 'cancelled';
        return { json: { requestId: 'request-a' } };
      }
      return controlFixture(r);
    });
    await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
    await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
    await button(page, 'agent-menu').click();
    await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
    await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
    await page.locator('#pi-service-filter').selectOption('Tool A');
    await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
    await button(page, 'pi-request-detail').click();
    await button(page, 'back-pi-requests').click();
    await button(page, 'close-requests').click();
    assert.equal(requests.filter(r => r.path.endsWith('/cancel')).length, 0);
    await button(page, 'agent-menu').click();
    await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
    await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
    await page.locator('#pi-service-filter').selectOption('Tool A');
    await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
    await button(page, 'pi-request-detail').click();
    await button(page, 'cancel-pi-request').click();
    await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelled/);
    assert.equal(requests.filter(r => r.path.endsWith('/cancel')).length, 1);
    assert.equal(chatWrites(requests).length, 0);
  });

test('Controls request pagination, filter and exact list reading position survive details and cancellation', async t => {
  const rows = Array.from({ length: 25 }, (_, i) => ({
    ...controlRequest('pending'),
    requestId: `request-${i}`,
    goal: `Request ${i} ${'report details '.repeat(8)}`,
    runIds: [],
  }));
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/agent-requests')) {
      const more = new URLSearchParams(r.search).get('cursor') === 'page-two';
      return {
        json: {
          items: more ? [{ ...controlRequest('pending'), requestId: 'request-25', runIds: [] }] : rows,
          nextCursor: more ? null : 'page-two',
        },
      };
    }
    if (r.path.includes('/agent-requests/request-')) {
      const id = r.path.split('/').at(-1);
      return {
        json: {
          request: { ...controlRequest('completed'), requestId: id, runIds: [] },
          evidence: { items: [], nextCursor: null },
        },
      };
    }
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await button(page, 'next-pi-requests').click();
  await expect(page.locator('#request-inspector [data-action=pi-request-detail]')).toHaveCount(26);
  await page.locator('#request-inspector [data-action=pi-request-detail]').first().focus();
  await page.locator('#request-inspector .work-inspector-body').evaluate(node => (node.scrollTop = 135));
  const before = await page.locator('#request-inspector .work-inspector-body').evaluate(node => node.scrollTop);
  await page
    .locator('#request-inspector [data-action=pi-request-detail]')
    .first()
    .evaluate(node => (node as HTMLButtonElement).click());
  await button(page, 'back-pi-requests').click();
  assert.equal(await page.locator('#request-inspector .work-inspector-body').evaluate(node => node.scrollTop), before);
  await expect(page.locator('#request-inspector [data-action=pi-request-detail]')).toHaveCount(26);
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await expect(page.locator('#request-inspector [data-action=pi-request-detail]').first()).toBeFocused();
  assert.ok(requests.some(r => new URLSearchParams(r.search).get('cursor') === 'page-two'));
  assert.equal(chatWrites(requests).length, 0);
});

for (const timing of ['virtual', 'real'] as const)
  test(`Controls recovery: cancellation from list follows its terminal state (${timing} time)`, async t => {
    let state = 'running';
    const { page, requests } = await fixture(
      t,
      r => {
        if (r.path.endsWith('/agent-requests')) return { json: { items: [controlRequest(state)], nextCursor: null } };
        if (r.path.endsWith('/agent-requests/request-a/cancel')) {
          state = 'cancelling';
          return { json: { requestId: 'request-a' } };
        }
        if (r.path.endsWith('/agent-requests/request-a'))
          return { json: { request: controlRequest(state), evidence: { items: [], nextCursor: null } } };
        if (r.path.endsWith('/runs/run-background'))
          return { json: controlRun('run-background', state === 'cancelling' ? 3 : 6) };
        return controlFixture(r);
      },
      false,
      true,
      timing === 'virtual' ? page => page.clock.install() : undefined,
    );
    await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
    await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
    await button(page, 'agent-menu').click();
    await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
    await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
    await page.locator('#pi-service-filter').selectOption('Tool A');
    await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
    await button(page, 'pi-request-detail').click();
    await button(page, 'cancel-pi-request').click();
    await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelling/);
    await expect.poll(() => api(page, "return adapter.requestCancellation('work-1','request-a')?.phase;")).toBe('accepted');
    await expect(button(page, 'cancel-pi-request')).not.toHaveAttribute('aria-busy', 'true');
    const reads = () => requests.filter(r => r.path.endsWith('/agent-requests/request-a') && r.method === 'GET').length;
    const before = reads();
    state = 'cancelled';
    if (timing === 'virtual') await page.clock.runFor(6000);
    // Execution details can already contain a cancelled Run while the request is
    // still cancelling. Wait for the original request's own terminal state.
    await expect(page.locator('#request-inspector .request-overview .status')).toHaveText('Cancelled', { timeout: 10000 });
    assert.ok(reads() > before, 'the original request must actually be reread to confirm cancellation');
    await expect(button(page, 'cancel-pi-request')).toHaveCount(0);
    const terminal = reads();
    if (timing === 'virtual') await page.clock.runFor(15000);
    else await page.waitForTimeout(5500);
    assert.equal(reads(), terminal, 'a terminal request must stop automatic detail reads');
    assert.equal(requests.filter(r => r.path.endsWith('/cancel') && r.method === 'POST').length, 1);
    assert.equal(chatWrites(requests).length, 0);
  });

test('Controls recovery: lost Retry receipt resolves only through the original read key', requiresNavigation('Chat'), async t => {
  const original = { ...controlRequest('failed'), source: { kind: 'chat' }, runIds: [] };
  const retried = { ...original, requestId: 'request-retried', retryOf: 'request-a', state: 'completed', result: 'Retried once' };
  let originalKey = '',
    lookupMode = 'not-found';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/agent-requests')) return { json: { items: [original], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a/retry')) {
      originalKey = JSON.parse(r.body).submissionKey;
      return { abort: true };
    }
    if (r.path.endsWith('/retry-submission')) {
      assert.equal(new URLSearchParams(r.search).get('submissionKey'), originalKey);
      if (lookupMode === 'unsupported')
        return { status: 501, json: { code: 'RETRY_SUBMISSION_LOOKUP_UNSUPPORTED', message: 'Lookup unsupported' } };
      if (lookupMode === 'old-core') return { status: 404, json: { code: 'NOT_FOUND', message: 'Old Core has no lookup route' } };
      if (lookupMode === 'foreign-work')
        return {
          json: {
            workId: 'foreign-work',
            requestId: 'request-a',
            submissionKey: originalKey,
            status: 'accepted',
            request: retried,
          },
        };
      return {
        json: {
          workId: 'work-1',
          requestId: 'request-a',
          submissionKey: originalKey,
          status: lookupMode === 'foreign' ? 'accepted' : lookupMode,
          request:
            lookupMode === 'accepted' ? retried : lookupMode === 'foreign' ? { ...retried, retryOf: 'wrong-original' } : null,
        },
      };
    }
    if (r.path.endsWith('/agent-requests/request-a'))
      return { json: { request: original, evidence: { items: [], nextCursor: null } } };
    if (r.path.endsWith('/agent-requests/request-retried'))
      return { json: { request: retried, evidence: { items: [], nextCursor: null } } };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await expect(page.locator('.work-header [data-action="pi-requests"], .agent-head [data-action="pi-requests"]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await expect(page.locator('#pi-service-filter')).toHaveValue('');
  await button(page, 'pi-request-detail').click();
  await button(page, 'retry-pi-request').click();
  await expect(page.locator('#request-inspector')).toContainText('response was lost');
  const key = await api(page, "return adapter.requestRetries.get('work-1:request-a').submissionKey");
  await api(page, "adapter.requestRetries.set('work-1:unrelated',{submissionKey:'unrelated-key',error:'unknown',unknown:true})");
  for (const mode of ['not-found', 'unsupported', 'old-core', 'foreign-work', 'foreign']) {
    lookupMode = mode;
    await button(page, 'pi-request-detail').click();
    await expect(button(page, 'retry-pi-request')).toBeDisabled();
    assert.equal(await api(page, "return adapter.requestRetries.get('work-1:request-a').submissionKey"), key);
  }
  lookupMode = 'accepted';
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('Retried once');
  assert.equal(await api(page, "return adapter.requestRetries.has('work-1:request-a')"), false);
  assert.equal(requests.filter(r => r.path.endsWith('/retry') && r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/retry-submission') && r.method === 'GET').length, 6);
  assert.equal(await api(page, "return adapter.requestRetries.get('work-1:unrelated').submissionKey"), 'unrelated-key');
});

test('Controls recovery: partial reply reads retain independent values and exclude removed associations', async t => {
  let failed = false,
    version = 1,
    ids = ['run-background', 'run-second'];
  const { page } = await fixture(t, r => {
    const request = { ...controlRequest('completed'), runIds: ids };
    if (r.path.endsWith('/agent-requests')) return { json: { items: [request], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a')) return { json: { request, evidence: { items: [], nextCursor: null } } };
    if (r.path.endsWith('/runs/run-background'))
      return failed
        ? { status: 503, json: { message: 'Temporarily offline' } }
        : { json: { ...controlRun('run-background', 4), finalText: 'First reply ' + version } };
    if (r.path.endsWith('/runs/run-second'))
      return { json: { ...controlRun('run-second', 4), finalText: 'Second reply ' + version } };
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('First reply 1');
  await expect(page.locator('#request-inspector')).toContainText('Second reply 1');
  failed = true;
  version = 2;
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('reply refresh failed');
  await expect(page.locator('#request-inspector')).toContainText('First reply 1');
  await expect(page.locator('#request-inspector')).toContainText('Second reply 2');
  await expect(page.locator('#request-inspector')).toContainText('Last confirmed');
  failed = false;
  version = 3;
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('First reply 3');
  await expect(page.locator('#request-inspector')).not.toContainText('reply refresh failed');
  ids = ['run-second'];
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).not.toContainText('First reply');
});

test('Controls recovery: closing or hiding cancellation list stops reads and reopening checks original once', async t => {
  let state = 'running',
    fail = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/agent-requests')) return { json: { items: [controlRequest(state)], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a/cancel')) {
      state = 'cancelling';
      return { abort: true };
    }
    if (r.path.endsWith('/agent-requests/request-a'))
      return fail
        ? { status: 503, json: { message: 'Read temporarily failed' } }
        : { json: { request: controlRequest(state), evidence: { items: [], nextCursor: null } } };
    if (r.path.endsWith('/runs/run-background')) return { json: controlRun('run-background', state === 'cancelled' ? 6 : 3) };
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');

  await button(page, 'pi-request-detail').click();
  await button(page, 'cancel-pi-request').click();
  await expect(page.locator('#request-inspector')).toContainText('response was lost');
  await button(page, 'back-pi-requests').click();
  await page.clock.install();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(5100);
  await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelling/);
  fail = true;
  await page.clock.runFor(5100);
  await expect(page.locator('#request-inspector')).toContainText('Cancellation status not confirmed');
  await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelling/);
  await button(page, 'close-requests').click();
  const reads = () => requests.filter(r => r.path.endsWith('/agent-requests/request-a')).length,
    closed = reads();
  await page.clock.runFor(15000);
  assert.equal(reads(), closed);
  fail = false;
  state = 'cancelled';
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelled/);
  await expect(button(page, 'cancel-pi-request')).toHaveCount(0);
  assert.equal(requests.filter(r => r.path.endsWith('/cancel')).length, 1);
});

test('Controls recovery: late reply and Retry lookups cannot repopulate a new identity', requiresNavigation('Chat'), async t => {
  let releaseReply!: () => void, releaseLookup!: () => void;
  const replyGate = new Promise<void>(resolve => (releaseReply = resolve)),
    lookupGate = new Promise<void>(resolve => (releaseLookup = resolve));
  t.after(() => {
    releaseReply();
    releaseLookup();
  });
  let delayed = false,
    lookupStarted = false;
  const original = { ...controlRequest('failed'), source: { kind: 'chat' } };
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/agent-requests')) return { json: { items: [original], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a'))
      return { json: { request: original, evidence: { items: [], nextCursor: null } } };
    if (r.path.endsWith('/runs/run-background')) {
      if (delayed) await replyGate;
      return { json: controlRun('run-background', 4) };
    }
    if (r.path.endsWith('/retry-submission')) {
      lookupStarted = true;
      await lookupGate;
      return {
        json: {
          workId: 'work-1',
          requestId: 'request-a',
          submissionKey: 'original-key',
          status: 'accepted',
          request: { ...original, requestId: 'retried', retryOf: 'request-a' },
        },
      };
    }
    return controlFixture(r);
  });
  await openSharedChat(page);
  await expect(page.locator('.work-header [data-action="pi-requests"], .agent-head [data-action="pi-requests"]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await expect(page.locator('#pi-service-filter')).toHaveValue('');
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('Original associated reply');
  delayed = true;
  const pending = api(
    page,
    "void adapter.loadRequest('work-1','request-a');adapter.requestRetries.set('work-1:request-a',{submissionKey:'original-key',error:'unknown',unknown:true});try{await adapter.checkRequestRetry('work-1','request-a');}catch{}",
  );
  await expect.poll(() => lookupStarted).toBe(true);
  await api(page, 'await adapter.signOut()');
  releaseReply();
  releaseLookup();
  await pending;
  assert.equal(await api(page, 'return adapter.requestResponses.size'), 0);
  assert.equal(await api(page, 'return adapter.requestRetries.size'), 0);
  await expect(page.locator('#app')).not.toContainText('Original associated reply');
});

test('Controls recovery: first unconfirmed reply differs from a failed refresh and recovers', async t => {
  let fail = true;
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/agent-requests')) return { json: { items: [controlRequest('completed')], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a'))
      return { json: { request: controlRequest('completed'), evidence: { items: [], nextCursor: null } } };
    if (r.path.endsWith('/runs/run-background'))
      return fail ? { status: 503, json: { message: 'Not yet readable' } } : { json: controlRun('run-background', 4) };
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('reply has not been confirmed');
  await expect(page.locator('#request-inspector')).not.toContainText('last confirmed content retained');
  await expect(page.locator('#request-inspector')).not.toContainText('Last confirmed');
  fail = false;
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('Original associated reply');
  await expect(page.locator('#request-inspector')).toContainText('Last confirmed');
  await expect(page.locator('#request-inspector')).not.toContainText('reply refresh failed');
});

test('Controls recovery: a changed association during an in-flight read loads only its current replies', async t => {
  let ids = ['run-background'],
    started = false,
    release!: () => void;
  const gate = new Promise<void>(resolve => (release = resolve));
  t.after(() => release());
  const { page } = await fixture(t, async r => {
    const request = { ...controlRequest('completed'), runIds: ids };
    if (r.path.endsWith('/agent-requests')) return { json: { items: [request], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a')) return { json: { request, evidence: { items: [], nextCursor: null } } };
    if (r.path.endsWith('/runs/run-background')) {
      started = true;
      await gate;
      return { json: { ...controlRun('run-background', 4), finalText: 'Removed reply' } };
    }
    if (r.path.endsWith('/runs/run-current'))
      return { json: { ...controlRun('run-current', 4), finalText: 'Current associated reply' } };
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await button(page, 'pi-request-detail').click();
  await expect.poll(() => started).toBe(true);
  ids = ['run-current'];
  await button(page, 'pi-request-detail').click();
  release();
  await expect(page.locator('#request-inspector')).toContainText('Current associated reply');
  await expect(page.locator('#request-inspector')).not.toContainText('Removed reply');
});

test('Controls pagination: late evidence preserves the confirmed terminal and original list context', async t => {
  let state = 'running',
    started = false,
    release!: () => void;
  const gate = new Promise<void>(resolve => (release = resolve));
  t.after(() => release());
  const record = () => ({
    ...controlRequest(state),
    updatedAt: state === 'cancelled' ? '2026-10-13T00:02:00Z' : '2026-10-13T00:01:00Z',
    result: state === 'cancelled' ? 'Final checked result' : null,
    error: state === 'cancelled' ? { code: 'FINAL_DIAGNOSTIC', message: 'Final checked diagnostic' } : null,
  });
  const filler = Array.from({ length: 24 }, (_, i) => ({
    ...controlRequest('completed'),
    requestId: `other-${i}`,
    goal: `Other report ${i}`,
    runIds: [],
  }));
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/agent-requests')) {
      const q = new URLSearchParams(r.search);
      return {
        json: {
          items:
            q.get('limit') === '1'
              ? [record()]
              : q.get('cursor')
                ? [{ ...filler[0], requestId: 'second-list-page' }]
                : [record(), ...filler],
          nextCursor: q.get('cursor') ? null : 'list-page-two',
        },
      };
    }
    if (r.path.endsWith('/agent-requests/request-a/cancel')) {
      state = 'cancelling';
      return { json: { requestId: 'request-a' } };
    }
    if (r.path.endsWith('/agent-requests/request-a')) {
      const captured = record();
      if (new URLSearchParams(r.search).has('cursor')) {
        started = true;
        await gate;
        return {
          json: {
            request: captured,
            checkedAt: '2026-10-13T00:01:00Z',
            evidence: {
              items: [{ evidenceId: 'second', kind: 'query', summary: 'Delayed second evidence page' }],
              nextCursor: null,
            },
          },
        };
      }
      return {
        json: {
          request: captured,
          checkedAt: state === 'cancelled' ? '2026-10-13T00:02:00Z' : '2026-10-13T00:01:00Z',
          evidence: {
            items: [{ evidenceId: 'first', kind: 'query', summary: 'First evidence page' }],
            nextCursor: 'evidence-page-two',
          },
        },
      };
    }
    if (r.path.endsWith('/runs/run-background')) return { json: controlRun('run-background', 4) };
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await expect(page.locator('iframe')).toBeVisible();
  await page.locator('#composer').fill('Keep draft during evidence pagination');
  await page.evaluate(() => {
    (window as any).paginationFrame = document.querySelector('iframe');
    (window as any).paginationFrameLoads = 0;
    document.querySelector('iframe')!.addEventListener('load', () => {
      (window as any).paginationFrameLoads++;
    });
  });
  await page.clock.install();
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await button(page, 'next-pi-requests').click();
  await expect(page.locator('#request-inspector [data-action=pi-request-detail]')).toHaveCount(26);
  await page.locator('#request-inspector [data-action=pi-request-detail][data-id=request-a]').click();
  await button(page, 'cancel-pi-request').click();
  await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelling/);
  await button(page, 'back-pi-requests').click();
  const detail = page.locator('#request-inspector [data-action=pi-request-detail][data-id=request-a]');
  await detail.focus();
  await page.locator('#request-inspector .work-inspector-body').evaluate(node => (node.scrollTop = 135));
  const listScroll = await page.locator('#request-inspector .work-inspector-body').evaluate(node => node.scrollTop);
  await detail.evaluate(node => (node as HTMLButtonElement).click());
  await page.locator('#request-inspector .request-evidence > summary').click();
  const more = button(page, 'next-pi-evidence').click();
  await expect.poll(() => started).toBe(true);
  state = 'cancelled';
  await api(page, "await adapter.loadRequest('work-1','request-a',false,false)");
  await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelled/);
  await expect(page.locator('#request-inspector')).toContainText('Original associated reply');
  const confirmed = await api(
    page,
    "const d=adapter.requestDetails.get('work-1:request-a');return {request:d.request,checkedAt:d.checkedAt}",
  );
  release();
  await more;
  await expect(page.locator('#request-inspector')).toContainText('Delayed second evidence page');
  assert.deepEqual(
    await api(page, "const d=adapter.requestDetails.get('work-1:request-a');return {request:d.request,checkedAt:d.checkedAt}"),
    confirmed,
  );
  await expect(page.locator('#request-inspector')).toContainText(/[Cc]ancelled/);
  await expect(page.locator('#request-inspector')).toContainText('Final checked result');
  await expect(page.locator('#request-inspector')).toContainText('Final checked diagnostic');
  assert.deepEqual(
    await api(page, "const d=adapter.requestDetails.get('work-1:request-a');return {request:d.request,checkedAt:d.checkedAt}"),
    confirmed,
  );
  assert.deepEqual(await api(page, "return adapter.requestDetails.get('work-1:request-a').evidence.items.map(e=>e.evidenceId)"), [
    'first',
    'second',
  ]);
  assert.equal(await api(page, "return adapter.requestDetails.get('work-1:request-a').evidence.nextCursor"), null);
  assert.equal(await api(page, "return adapter.cancellingRequests.has('work-1:request-a')"), false);
  await button(page, 'back-pi-requests').click();
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await expect(page.locator('#request-inspector [data-action=pi-request-detail]')).toHaveCount(26);
  await expect(detail).toBeFocused();
  assert.equal(await page.locator('#request-inspector .work-inspector-body').evaluate(node => node.scrollTop), listScroll);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const readbacks = () => requests.filter(r => r.path.endsWith('/agent-requests/request-a')).length,
    before = readbacks();
  await page.clock.runFor(6000);
  assert.equal(
    await api(page, "return adapter.requestPage('work-1','Tool A').items.find(r=>r.requestId==='request-a').state"),
    'cancelled',
  );
  assert.equal(readbacks(), before);
  await expect(button(page, 'cancel-pi-request')).toHaveCount(0);
  await button(page, 'close-requests').click();
  await expect(button(page, 'agent-menu')).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('Keep draft during evidence pagination');
  assert.equal(
    await page.evaluate(
      () => document.querySelector('iframe') === (window as any).paginationFrame && (window as any).paginationFrameLoads === 0,
    ),
    true,
  );
  assert.equal(requests.filter(r => r.path.endsWith('/cancel')).length, 1);
  assert.equal(chatWrites(requests).length, 0);
});

test('Controls pagination: late evidence retains current replies, status errors and newly confirmed evidence', async t => {
  let latest = false,
    started = false,
    release!: () => void;
  const gate = new Promise<void>(resolve => (release = resolve));
  t.after(() => release());
  const record = () => ({
    ...controlRequest(latest ? 'failed' : 'pending'),
    runIds: latest ? ['run-current'] : [],
    result: latest ? 'Latest result' : null,
    error: latest ? { code: 'LATEST_ERROR', message: 'Latest execution error' } : null,
  });
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/agent-requests')) return { json: { items: [record()], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a')) {
      const captured = record();
      if (new URLSearchParams(r.search).has('cursor')) {
        started = true;
        await gate;
        return {
          json: {
            request: captured,
            checkedAt: '2026-10-13T00:01:00Z',
            evidence: {
              items: [
                { evidenceId: 'current', kind: 'query', summary: 'Stale proof copy' },
                { evidenceId: 'second', kind: 'query', summary: 'Delayed proof' },
              ],
              nextCursor: null,
            },
          },
        };
      }
      return {
        json: {
          request: captured,
          checkedAt: latest ? '2026-10-13T00:02:00Z' : '2026-10-13T00:01:00Z',
          evidence: {
            items: [
              { evidenceId: 'first', kind: 'query', summary: 'Initial proof' },
              ...(latest ? [{ evidenceId: 'current', kind: 'query', summary: 'Newly confirmed proof' }] : []),
            ],
            nextCursor: 'evidence-page-two',
          },
        },
      };
    }
    if (r.path.endsWith('/runs/run-current'))
      return { json: { ...controlRun('run-current', 5), finalText: 'Latest associated reply' } };
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await button(page, 'pi-request-detail').click();
  await page.locator('#request-inspector .request-evidence > summary').click();
  const more = button(page, 'next-pi-evidence').click();
  await expect.poll(() => started).toBe(true);
  latest = true;
  await api(page, "await adapter.loadRequest('work-1','request-a',false,false)");
  await expect(page.locator('#request-inspector')).toContainText('Latest associated reply');
  await expect.poll(() => api(page, "return adapter.requestResponses.get('work-1:request-a').loading")).toBe(false);
  // Seed the existing status-observation error; evidence success cannot confirm status.
  await api(
    page,
    "adapter.requestDetails.get('work-1:request-a').readError='Original status read is unconfirmed';adapter.requestReadErrors.set('work-1:request-a','Original status read is unconfirmed');",
  );
  const confirmed = await api(
    page,
    "return {reply:adapter.requestResponses.get('work-1:request-a'),request:adapter.requestDetails.get('work-1:request-a').request}",
  );
  release();
  await more;
  await expect(page.locator('#request-inspector')).toContainText('Delayed proof');
  for (const text of [
    'Latest associated reply',
    'Newly confirmed proof',
    'Latest result',
    'Latest execution error',
    'Original status read is unconfirmed',
  ])
    await expect(page.locator('#request-inspector')).toContainText(text);
  assert.deepEqual(
    await api(
      page,
      "return {reply:adapter.requestResponses.get('work-1:request-a'),request:adapter.requestDetails.get('work-1:request-a').request}",
    ),
    confirmed,
  );
  assert.equal(
    await api(page, "return adapter.requestReadErrors.get('work-1:request-a')"),
    'Original status read is unconfirmed',
  );
  await expect(page.locator('#request-inspector')).not.toContainText('Stale proof copy');
  assert.deepEqual(await api(page, "return adapter.requestDetails.get('work-1:request-a').evidence.items.map(e=>e.evidenceId)"), [
    'first',
    'current',
    'second',
  ]);
  assert.equal(requests.filter(r => r.path.endsWith('/runs/run-current')).length, 1);
  assert.equal(chatWrites(requests).length, 0);
});

for (const scope of ['view', 'identity'])
  test(`Controls pagination: late evidence is discarded after ${scope} changes`, async t => {
    let started = false,
      release!: () => void;
    const gate = new Promise<void>(resolve => (release = resolve));
    t.after(() => release());
    const { page, requests } = await fixture(t, async r => {
      if (r.path.endsWith('/agent-requests'))
        return { json: { items: [{ ...controlRequest('completed'), runIds: [] }], nextCursor: null } };
      if (r.path.endsWith('/agent-requests/request-a')) {
        if (new URLSearchParams(r.search).has('cursor')) {
          started = true;
          await gate;
          return {
            json: {
              request: { ...controlRequest('completed'), runIds: [] },
              evidence: { items: [{ evidenceId: 'late', kind: 'query', summary: 'Abandoned evidence' }], nextCursor: null },
            },
          };
        }
        return { json: { request: { ...controlRequest('completed'), runIds: [] }, evidence: { items: [], nextCursor: 'more' } } };
      }
      return controlFixture(r);
    });
    await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
    await expect(page.locator('.work-header [data-action=service-menu]')).toHaveCount(0);
    await button(page, 'agent-menu').click();
    await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
    await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
    await page.locator('#pi-service-filter').selectOption('Tool A');
    await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
    await button(page, 'pi-request-detail').click();
    await page.locator('#request-inspector .request-evidence > summary').click();
    const more = api(page, "try{await adapter.loadRequest('work-1','request-a',true);}catch{}");
    await expect.poll(() => started).toBe(true);
    if (scope === 'view') {
      await button(page, 'back-pi-requests').click();
      await expect(page.locator('#request-inspector h2')).toHaveText('Agent requests');
    } else await api(page, 'await adapter.signOut()');
    release();
    await more;
    if (scope === 'view')
      assert.deepEqual(await api(page, "return adapter.requestDetails.get('work-1:request-a').evidence.items"), []);
    else assert.equal(await api(page, 'return adapter.requestDetails.size'), 0);
    await expect(page.locator('#app')).not.toContainText('Abandoned evidence');
    assert.equal(chatWrites(requests).length, 0);
  });

test('Brain request pages use original IDs, historical retry stays readonly and lost live Retry uses one original-key GET', async t => {
  const request = {
    requestId: 'req-original',
    goal: 'Fix completed review',
    source: { kind: 'service', serviceName: 'workstation' },
    state: 'needs_attention',
    disposition: 'historical',
    runIds: [],
  };
  let historical = true,
    originalKey = '';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/agent-requests/req-original'))
      return {
        json: {
          request: { ...request, disposition: historical ? 'historical' : 'live' },
          evidence: { items: [], nextCursor: null },
        },
      };
    if (r.path.endsWith('/agent-requests/req-original/retry')) {
      originalKey = JSON.parse(r.body).submissionKey;
      return { abort: true };
    }
    if (r.path.endsWith('/retry-submission')) {
      assert.equal(new URLSearchParams(r.search).get('submissionKey'), originalKey);
      return {
        json: {
          workId: 'work-1',
          requestId: 'req-original',
          submissionKey: originalKey,
          status: 'accepted',
          request: { ...request, requestId: 'req-new', retryOf: 'req-original', disposition: 'live' },
        },
      };
    }
  });
  await assert.rejects(api(page, "await adapter.retryRequest('work-1','req-original')"));
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  historical = false;
  await assert.rejects(api(page, "await adapter.retryRequest('work-1','req-original')"));
  await assert.rejects(api(page, "await adapter.retryRequest('work-1','req-original')"));
  assert.equal(requests.filter(r => r.method === 'POST').length, 1);
  const result = await api(page, "return adapter.checkRequestRetry('work-1','req-original')");
  assert.equal(result.requestId, 'req-new');
  assert.equal(requests.filter(r => r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/retry-submission')).length, 1);
});

test('Brain request details keep imported history readonly and closing does not cancel', requiresNavigation('Chat'), async t => {
  const request = {
    requestId: 'request-historical',
    goal: 'Original imported review',
    source: { kind: 'service', serviceName: 'workstation' },
    state: 'needs_attention',
    disposition: 'historical',
    runIds: [],
    expiresAt: '2026-10-05T00:00:00Z',
    waitRef: { kind: 'job', serviceName: 'workstation', id: 'job-original', deadlineAt: '2026-10-05T00:00:00Z' },
  };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/agent-requests')) return { json: { items: [request], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-historical'))
      return {
        json: {
          request,
          evidence: {
            items: [{ evidenceId: 'proof-original', kind: 'query', objectRef: 'review', stateVersion: '2', verified: true }],
            nextCursor: null,
          },
          runs: [],
        },
      };
  });
  await openSharedChat(page);
  await expect(page.locator('.work-header [data-action="pi-requests"], .agent-head [data-action="pi-requests"]')).toHaveCount(0);
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(button(page, 'agent-menu')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(page.locator('#pi-service-filter')).toHaveValue('');
  await expect(page.locator('#request-inspector')).toContainText('Historical · Read only');
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('job-original');
  await expect(page.locator('#request-inspector')).toContainText('Historical · Read only');
  await expect(page.locator('[data-action="retry-pi-request"]')).toHaveCount(0);
  await expect(page.locator('[data-action="cancel-pi-request"]')).toHaveCount(0);
  await button(page, 'back-pi-requests').click();
  await expect(button(page, 'pi-request-detail')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button(page, 'agent-menu')).toBeFocused();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});
