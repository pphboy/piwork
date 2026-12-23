import { requiresNavigation, openSharedChat, openWorkTab } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { fixture, openRequests, deferred, button, api, base } from './feedback-fixture.js';

test('Requests first-read failure is not empty and refresh failure retains the original Work rows', async t => {
  const held = deferred();
  t.after(() => held.resolve());
  let phase: 'initial' | 'empty' | 'rows' | 'failed-refresh' = 'initial';
  const request = {
    requestId: 'retained-request',
    goal: 'Retained original request',
    source: { kind: 'chat' },
    state: 'waiting_apply',
    disposition: 'live',
    updatedAt: 'now',
    runIds: [],
  };
  const { page, requests } = await fixture(t, async r => {
    if (r.path !== 'works/work-1/agent-requests') return;
    if (phase === 'initial') {
      await held.promise;
      return { status: 503, json: { message: 'Synthetic request read failed' } };
    }
    if (phase === 'failed-refresh') return { status: 503, json: { message: 'Synthetic refresh failed' } };
    return { json: { items: phase === 'rows' ? [request] : [], nextCursor: null, checkedAt: '2026-11-01T08:00:00Z' } };
  });
  await openRequests(page);
  await expect(page.locator('#request-inspector .request-list .skeleton-fill').first()).toBeVisible();
  held.resolve();
  await expect(page.locator('#request-inspector')).toContainText('Synthetic request read failed');
  await expect(page.locator('#request-inspector .request-list')).not.toContainText('No requests');
  phase = 'empty';
  await openRequests(page);
  await expect(page.locator('#request-inspector .request-list')).toContainText('No requests');
  phase = 'rows';
  await openRequests(page);
  await expect(page.locator('#request-inspector .request-list')).toContainText('Retained original request');
  phase = 'failed-refresh';
  await openRequests(page);
  await expect(page.locator('#request-inspector')).toContainText('Synthetic refresh failed');
  await expect(page.locator('#request-inspector .request-list')).toContainText('Retained original request');
  assert.equal(requests.filter(r => r.path.includes('agent-requests') && r.method !== 'GET').length, 0);
});

test('Requests replace Chat below the Work bar without becoming modal when narrow', requiresNavigation('Chat'), async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openSharedChat(page);
  await page.locator('#composer').fill('inspector draft');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await openRequests(page);
    const panel = page.locator('#workspace-chat #request-inspector');
    await expect(panel).toBeVisible();
    await expect(page.locator('dialog:modal')).toHaveCount(0);
    await expect(page.locator('#composer')).toBeHidden();
    const [bounds, bar] = await Promise.all([panel.boundingBox(), page.locator('.work-header').boundingBox()]);
    assert.ok(bounds && bar && bounds.y >= bar.y + bar.height - 1 && bounds.x + bounds.width <= width + 1);
    await button(page, 'close-requests').click();
    await expect(page.locator('#composer')).toHaveValue('inspector draft');
  }
  assert.equal(requests.filter(r => r.path.includes('agent-requests') && r.method !== 'GET').length, 0);
});

test('Requests filter failure and retry share one recoverable read owner', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/services'))
      return {
        json: { services: [{ serviceId: 'tool', name: 'Tool', enabled: true, observedState: 'ready', access: { ports: [] } }] },
      };
    if (r.path !== 'works/work-1/agent-requests') return;
    const serviceName = new URLSearchParams(r.search).get('serviceName');
    if (serviceName === 'Tool' && failed) return { status: 503, json: { message: 'Synthetic Tool filter unavailable' } };
    return { json: { items: [], nextCursor: null, checkedAt: '2026-11-01T08:00:00Z' } };
  });
  await openRequests(page);
  await expect(page.locator('#request-inspector .request-list')).toContainText('No requests');
  await page.locator('#pi-service-filter').selectOption('Tool');
  await expect(page.locator('#request-inspector .request-read-error').filter({ hasText: 'Synthetic Tool filter unavailable' })).toHaveCount(1);
  failed = false;
  await page.locator('#request-inspector .request-read-error [data-action="refresh-pi-requests"]').click();
  await expect(page.locator('#request-inspector .request-list')).toContainText('No requests');
  await expect(page.locator('#request-inspector .request-read-error')).toHaveCount(0);
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool');
  assert.equal(requests.filter(r => r.path.includes('agent-requests') && r.method !== 'GET').length, 0);
});

test('Requests stale filter rejection cannot replace the selected page or publish a notice', async t => {
  const held = deferred();
  t.after(() => held.resolve());
  let oldFilterStarted = false;
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/services'))
      return {
        json: { services: [{ serviceId: 'tool', name: 'Tool', enabled: true, observedState: 'ready', access: { ports: [] } }] },
      };
    if (r.path !== 'works/work-1/agent-requests') return;
    if (new URLSearchParams(r.search).get('serviceName') === 'Tool') {
      oldFilterStarted = true;
      await held.promise;
      return { status: 503, json: { message: 'Stale Tool filter failed' } };
    }
    return { json: { items: [], nextCursor: null, checkedAt: '2026-11-01T08:00:00Z' } };
  });
  await openRequests(page);
  await page.locator('#pi-service-filter').selectOption('Tool');
  await expect.poll(() => oldFilterStarted).toBe(true);
  await page.locator('#pi-service-filter').selectOption('');
  await expect(page.locator('#request-inspector .request-list')).toContainText('No requests');
  held.resolve();
  await expect.poll(() => api(page, "return adapter.requests.get('work-1:Tool')?.loading")).toBe(false);
  await expect(page.locator('#pi-service-filter')).toHaveValue('');
  await expect(page.locator('#request-inspector .request-list')).toContainText('No requests');
  await expect(page.locator('#request-inspector')).not.toContainText('Stale Tool filter failed');
});

test('Requests first read rejection after closing its inspector is retained locally without a late notice', async t => {
  const held = deferred();
  t.after(() => held.resolve());
  let first = true;
  const { page, requests } = await fixture(t, async r => {
    if (r.path !== 'works/work-1/agent-requests') return;
    if (first) {
      first = false;
      await held.promise;
      return { status: 503, json: { message: 'Closed inspector read failed' } };
    }
    return { json: { items: [], nextCursor: null, checkedAt: '2026-11-01T08:00:00Z' } };
  });
  await openRequests(page);
  await expect(page.locator('#request-inspector .request-list .skeleton-fill').first()).toBeVisible();
  await button(page, 'close-requests').click();
  held.resolve();
  await expect.poll(() => api(page, "return adapter.requests.get('work-1:')?.loading")).toBe(false);
  await expect(page.locator('#request-inspector')).toHaveCount(0);
  await expect(page.locator('#workspace-main')).not.toContainText('Closed inspector read failed');
  assert.match(await api(page, "return String(adapter.requests.get('work-1:')?.error)"), /Closed inspector read failed/);
  await openRequests(page);
  await expect(page.locator('#request-inspector .request-list')).toContainText('No requests');
  assert.equal(requests.filter(r => r.path === 'works/work-1/agent-requests').length, 2);
  assert.equal(requests.filter(r => r.path.includes('agent-requests') && r.method !== 'GET').length, 0);
});

test('DUL-013 B v2: inspecting B/C keeps A mounted and localizes slow, failed and retried log reads', async t => {
  const appEntry = base + '/_desktop/focused-app-a/';
  const appHtml =
    '<!doctype html><html><head><title>Focused Service A</title></head><body data-focused-app="A" style="margin:0;background:#dfe9e0;color:#20352c;min-height:100vh"><h1 style="padding:24px">Focused Service A</h1></body></html>';
  const web = (id: string, port: number) => ({
    hostname: `${id}.focused.test`,
    ports: [{ port, url: `http://${id}.focused.test:${port}/`, name: 'web' }],
  });
  const services = [
    { serviceId: 'a', name: 'Application A', enabled: true, observedState: 'ready', access: web('a', 80) },
    {
      serviceId: 'b',
      name: 'Inspection B with a deliberately long name',
      enabled: true,
      observedState: 'ready',
      access: web('b', 81),
    },
    {
      serviceId: 'c',
      name: 'Disabled worker without a Web entry',
      enabled: false,
      observedState: 'stopped',
      access: { hostname: 'c.focused.test', ports: [] },
    },
    ...Array.from({ length: 14 }, (_, index) => ({
      serviceId: `filler-${index}`,
      name: `Background service ${index}`,
      enabled: true,
      observedState: 'starting',
      access: web(`filler-${index}`, 9000 + index),
    })),
  ];
  let bReads = 0,
    failNext = false,
    rootRequests = 0,
    mainNavigations = 0;
  const firstB = deferred(),
    narrowB = deferred();
  t.after(() => {
    firstB.resolve();
    narrowB.resolve();
  });
  const { page, requests } = await fixture(
    t,
    async r => {
      if (r.path.endsWith('/services')) return { json: { services } };
      if (r.path === 'service-entries' && r.method === 'POST') {
        const target = JSON.parse(r.body);
        if (target.serviceId === 'a' && Number(target.port) === 80)
          return { json: { ...target, entryId: 'entry-a', origin: base, entryUrl: appEntry, embed: 'allowed' } };
        return { status: 404, json: { message: 'No entry for this inspection target' } };
      }
      if (r.path === 'service-entries/entry-a') return { json: { embed: 'allowed' } };
      if (r.path === '/_desktop/focused-app-a/')
        return { body: appHtml, headers: { 'Content-Type': 'text/html; charset=utf-8' } };
      if (r.path === 'works/work-1/services/b/logs') {
        bReads += 1;
        if (bReads === 1) {
          await firstB.promise;
          return { json: { text: 'B snapshot one', status: 'collected', collectedAt: '2026-10-03T01:00:00Z' } };
        }
        if (failNext) {
          failNext = false;
          return { status: 503, json: { message: 'Synthetic log snapshot failure' } };
        }
        if (bReads === 5) {
          await narrowB.promise;
        }
        return {
          json: { text: `B snapshot ${bReads}`, status: 'collected', collectedAt: `2026-10-03T01:0${Math.min(bReads, 9)}:00Z` },
        };
      }
      if (r.path === 'works/work-1/services/c/logs')
        return { json: { text: 'C snapshot', status: 'collected', collectedAt: '2026-10-03T02:00:00Z' } };
    },
    false,
    true,
    async probe => {
      probe.on('request', request => {
        if (request.url() === appEntry) rootRequests += 1;
      });
      probe.on('framenavigated', frame => {
        if (frame === probe.mainFrame()) mainNavigations += 1;
      });
    },
  );
  const panel = page.locator('#modal');
  const geometry = () =>
    page.evaluate(() => {
      const rect = (element: Element | null) => {
        if (!element) return null;
        const r = element.getBoundingClientRect();
        return { x: +r.x.toFixed(2), y: +r.y.toFixed(2), width: +r.width.toFixed(2), height: +r.height.toFixed(2) };
      };
      const dialog = document.querySelector('#modal'),
        list = dialog ? dialog.querySelector('.service-picker-list') : null;
      const query = (selector: string) => (dialog ? dialog.querySelector(selector) : null);
      const details = query('[data-action="service-details"][data-id="b"]');
      return {
        dialog: rect(dialog),
        list: rect(list),
        detail: rect(query('.service-inspector-detail')),
        logBody: rect(query('.service-log-body')),
        notice: rect(query('.service-log-notice')),
        meta: rect(query('.log-meta')),
        refresh: rect(query('.logs-heading [data-action="refresh-logs"]')),
        detailsButton: rect(details),
        detailsContent: details
          ? {
              text: details.textContent?.trim() || '',
              icons: details.querySelectorAll('svg').length,
              className: details.className,
            }
          : null,
        listVisible: !!list && list.getClientRects().length > 0,
        listScroll: list ? (list as HTMLElement).scrollTop : null,
        horizontalScroll: document.documentElement.scrollWidth > innerWidth,
        modalFeedback: dialog ? dialog.querySelectorAll('.modal-body > .feedback, .modal-action-status .feedback').length : 0,
      };
    });
  const sameGeometry = (before: any, after: any, label: string) => {
    for (const key of ['dialog', 'list', 'detail', 'logBody', 'notice', 'meta', 'refresh', 'detailsButton'] as const) {
      if (!before[key] || !after[key]) continue;
      for (const field of ['x', 'y', 'width', 'height'] as const)
        assert.ok(
          Math.abs(before[key][field] - after[key][field]) <= 0.6,
          `${label}: ${key}.${field} moved ${before[key][field]} -> ${after[key][field]}`,
        );
    }
    assert.deepEqual(after.detailsContent, before.detailsContent, `${label}: the list details action changed content`);
  };
  const appState = () =>
    page.evaluate(() => {
      const composer = document.querySelector('#composer') as HTMLTextAreaElement | null,
        messages = document.querySelector('#messages');
      const trigger = document.querySelector('#service-select');
      return {
        hash: location.hash,
        trigger: trigger?.getAttribute('data-service-id') || '',
        triggerName: trigger?.querySelector('.service-name')?.textContent?.trim() || '',
        draft: composer?.value,
        selection: composer ? [composer.selectionStart, composer.selectionEnd] : null,
        session: document.querySelector('.session-identity')?.textContent?.trim() || '',
        reading: messages?.scrollTop ?? null,
      };
    });
  const frameState = () =>
    page.evaluate(() => {
      const frame = document.querySelector('iframe') as HTMLIFrameElement | null,
        doc = frame?.contentDocument;
      return {
        count: document.querySelectorAll('iframe').length,
        sameNode: frame === (window as any).focusedFrame,
        sameWindow: frame?.contentWindow === (window as any).focusedWindow,
        sameDocument: doc === (window as any).focusedDocument,
        app: doc?.body?.getAttribute('data-focused-app') || '',
        marker: doc?.body?.getAttribute('data-focused-marker') || '',
      };
    });

  await page.setViewportSize({ width: 1280, height: 720 });
  if (!(await page.locator('iframe').count())) await openWorkTab(page, 'Services');
  await expect(page.locator('iframe')).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (document.querySelector('iframe') as HTMLIFrameElement | null)?.contentDocument?.body?.getAttribute(
            'data-focused-app',
          ) || '',
      ),
    )
    .toBe('A');
  await page.locator('#composer').fill('Keep this unsaved draft');
  await page.locator('#composer').evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(5, 12);
  });
  await page.evaluate(() => {
    const frame = document.querySelector('iframe') as HTMLIFrameElement;
    (window as any).focusedFrame = frame;
    (window as any).focusedWindow = frame.contentWindow;
    (window as any).focusedDocument = frame.contentDocument;
    frame.contentDocument!.body.dataset.focusedMarker = 'original-a-document';
  });
  const opened = await appState(),
    openedFrame = await frameState();

  await page.locator('#service-select').click();
  await expect(panel.locator('.service-picker-list')).toBeVisible();
  await panel.locator('.service-picker-list').evaluate((node: HTMLElement) => {
    node.scrollTop = 36;
  });
  const listScrollWide = await panel.locator('.service-picker-list').evaluate((node: HTMLElement) => node.scrollTop);
  assert.ok(listScrollWide > 0, 'the wide list must be scrollable for this check');
  await panel.locator('[data-action="service-details"][data-id="b"]').click();
  await expect(panel.locator('#modal-title')).toHaveText('Inspection B with a deliberately long name');
  await expect(panel.locator('.service-log-notice.is-loading')).toBeVisible();
  await expect(panel.locator('.service-inspection-detail')).toHaveAttribute('data-service-id', 'b');
  await expect(panel.locator('[data-action="service-action"][data-control="stop"]')).toBeEnabled();
  await expect(panel.locator('.service-picker-row[data-current="true"] [data-action="service-details"]')).toHaveAttribute(
    'data-id',
    'a',
  );
  await expect(panel.locator('.service-picker-row[data-inspected="true"] [data-action="service-details"]')).toHaveAttribute(
    'data-id',
    'b',
  );
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).toHaveAttribute('aria-current', 'true');
  // The adapter deduplicates reads without locking the inspection trigger or
  // changing its content or box.
  await expect(
    panel.locator(
      '[data-action="service-details"][data-id="b"] .pending-dots, [data-action="service-details"][data-id="b"] .action-pending-content',
    ),
  ).toHaveCount(0);
  const waitingB = await geometry();

  await panel.locator('[data-action="service-details"][data-id="c"]').click();
  await expect(panel.locator('#modal-title')).toHaveText('Disabled worker without a Web entry');
  await expect(panel.locator('.service-inspection-detail')).toHaveAttribute('data-service-id', 'c');
  await expect(panel.locator('pre.logs')).toContainText('C snapshot');
  await expect(panel.locator('[data-control="stop"]')).toBeDisabled();
  await expect(panel.locator('.service-picker-row[data-current="true"] [data-action="service-details"]')).toHaveAttribute(
    'data-id',
    'a',
  );
  assert.ok((await geometry()).listScroll! >= listScrollWide - 1, 'inspecting C keeps the list position');
  const cBeforeLateB = await geometry();
  firstB.resolve();
  await expect.poll(() => api(page, "return adapter.serviceLogs('work-1', 'b')?.value?.text || ''")).toBe('B snapshot one');
  await expect(panel.locator('#modal-title')).toHaveText('Disabled worker without a Web entry');
  await expect(panel.locator('pre.logs')).toContainText('C snapshot');
  await expect(panel.locator('.service-picker-row[data-inspected="true"] [data-action="service-details"]')).toHaveAttribute(
    'data-id',
    'c',
  );
  sameGeometry(cBeforeLateB, await geometry(), 'a late B log result must not move or reopen C');

  await panel.locator('[data-action="service-details"][data-id="b"]').click();
  await expect(panel.locator('#modal-title')).toHaveText('Inspection B with a deliberately long name');
  await expect(panel.locator('pre.logs')).toContainText('B snapshot 2');
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).not.toHaveAttribute('aria-busy', 'true');
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).toBeEnabled();
  sameGeometry(waitingB, await geometry(), 'B waits and then confirms its own log in one stable panel');
  const metaBeforeFailure = (await panel.locator('.log-meta').textContent()) || '';
  const beforeFailure = await geometry();
  failNext = true;
  await panel.locator('.logs-heading [data-action="refresh-logs"]').click();
  await expect(panel.locator('.service-log-notice.has-error')).toContainText('Synthetic log snapshot failure');
  await expect(panel.locator('.service-log-notice.has-error')).toHaveCount(1);
  await expect(page.locator('#workspace-main')).not.toContainText('Synthetic log snapshot failure');
  await expect(panel.locator('pre.logs')).toContainText('B snapshot 2');
  assert.equal(
    (await panel.locator('.log-meta').textContent()) || '',
    metaBeforeFailure,
    'a refresh failure keeps the confirmed collection time',
  );
  const failed = await geometry();
  sameGeometry(beforeFailure, failed, 'a refresh failure stays inside the log area');
  assert.equal(failed.modalFeedback, 0, 'a log failure must not become modal-level feedback');
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).not.toHaveAttribute('aria-busy', 'true');
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).toBeEnabled();
  const bGetsBeforeRetry = requests.filter(r => r.path === 'works/work-1/services/b/logs').length;
  await panel.locator('.service-log-retry').click();
  await expect(panel.locator('pre.logs')).toContainText('B snapshot 4');
  await expect(panel.locator('.service-log-notice.has-error')).toHaveCount(0);
  sameGeometry(beforeFailure, await geometry(), 'a successful in-place retry does not resize the panel');
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/b/logs').length, bGetsBeforeRetry + 1);
  assert.equal(
    requests.filter(r => r.path === 'works/work-1/services/b/logs').every(r => r.method === 'GET'),
    true,
  );

  await panel.locator('[data-action="close-modal"]').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#service-select')).toBeFocused();
  await page.setViewportSize({ width: 390, height: 420 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#service-select').click();
  await expect(panel.locator('.service-picker-list')).toBeVisible();
  const narrowWidth = (await geometry()).dialog!.width;
  await panel.locator('.service-picker-list').evaluate((node: HTMLElement) => {
    node.scrollTop = 36;
  });
  const narrowScroll = (await geometry()).listScroll!;
  assert.ok(narrowScroll > 0, 'the narrow list must retain its own scroll position');
  await panel.locator('[data-action="service-details"][data-id="b"]').focus();
  await page.keyboard.press('Enter');
  await expect(panel.locator('#modal-title')).toHaveText('Inspection B with a deliberately long name');
  await expect(panel.locator('.service-inspector-detail')).toBeVisible();
  // This inspection's log read is still in flight (narrowB): Back must return
  // focus and the list position right away, without waiting for the read.
  await expect(panel.locator('.service-log-notice.is-loading')).toBeVisible();
  const narrowDetail = await geometry();
  assert.equal(narrowDetail.listVisible, false, 'the narrow inspection uses the same pop instead of two squeezed columns');
  assert.equal(narrowDetail.dialog!.width, narrowWidth, 'narrow inspection keeps the list width');
  assert.equal(narrowDetail.horizontalScroll, false);
  const bDetails = panel.locator('[data-action="service-details"][data-id="b"]');
  await panel.locator('[data-action="back-service-list"]').focus();
  await page.keyboard.press('Enter');
  await expect(panel.locator('#modal-title')).toHaveText('Services');
  await expect(bDetails).toBeFocused();
  assert.equal(
    (await geometry()).listScroll,
    narrowScroll,
    'keyboard back restores the original row and list scroll while the log read is pending',
  );
  narrowB.resolve();
  await expect.poll(() => api(page, "return adapter.serviceLogs('work-1', 'b')?.value?.text || ''")).toBe('B snapshot 5');
  await expect(panel.locator('#modal-title')).toHaveText('Services');
  await expect(panel.locator('.service-inspector-detail')).toHaveCount(0);
  assert.equal((await geometry()).listScroll, narrowScroll, 'a late log result does not move the restored list');
  assert.equal((await geometry()).listVisible, true);
  await expect(bDetails).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel.locator('#modal-title')).toHaveText('Inspection B with a deliberately long name');
  await expect(panel.locator('pre.logs')).toContainText('B snapshot 6');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#service-select')).toBeFocused();

  const closed = await appState(),
    closedFrame = await frameState();
  assert.equal(closed.hash, opened.hash);
  assert.equal(closed.trigger, 'a');
  assert.equal(closed.draft, opened.draft);
  assert.deepEqual(closed.selection, opened.selection);
  assert.equal(closed.session, opened.session);
  assert.equal(closed.reading, opened.reading);
  assert.deepEqual(
    closedFrame,
    openedFrame,
    'inspection, retry and viewport changes keep the same A iframe, window and document',
  );
  assert.equal(rootRequests, 1, 'the A application document is requested once');
  assert.equal(mainNavigations, 0, 'the Desktop main frame never navigates or reloads');
  assert.equal(
    bReads,
    6,
    'B reads are the slow initial, reopen, failed refresh, retry, pending narrow inspection and its late retry-less reopen',
  );
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/b/logs').length, 6);
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/c/logs').length, 1);
  assert.equal(
    requests.filter(r => r.path === 'service-entries' && r.method === 'POST').length,
    1,
    'only the initial A entry preparation writes',
  );
  assert.equal(
    requests.filter(
      r =>
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method) &&
        /^works\/work-1\/services\/[^/]+\/(?:start|stop|restart|retry|remove)$/.test(r.path),
    ).length,
    0,
    'read-only inspection never writes a Service control',
  );
});

test('DWUI-012 pending Service A permits unrelated B; closing and reopening details rejects A late modal callback', async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: ['a', 'b'].map(id => ({
            serviceId: id,
            name: 'Tool ' + id,
            enabled: false,
            observedState: 'stopped',
            access: { ports: [] },
          })),
        },
      };
    if (r.path.includes('/logs')) return { json: { text: 'snapshot', status: 'collected' } };
    if (r.path === 'works/work-1/services/a/start') {
      await gate.promise;
      return { json: { operationId: 'op-a', workId: 'work-1' } };
    }
    if (r.path === 'works/work-1/services/b/start') return { json: { operationId: 'op-b', workId: 'work-1' } };
  });
  await openWorkTab(page, 'Services');
  await button(page, 'service-picker').click();
  await page.locator('[data-action="service-details"][data-id="a"]').click();
  await page.locator('[data-action="service-action"][data-control="start"]').click();

  const originalStatus = page.locator('#modal [data-service-id="a"] > .object-control-progress[role="status"]');
  await expect(originalStatus).toContainText('start Service · Submitting');
  await expect(originalStatus).toHaveAttribute('aria-busy', 'true');
  await expect(originalStatus.locator('.pending-dots')).toHaveCount(1);
  await expect(page.locator('[data-action="service-action"][data-id="a"] .pending-dots')).toHaveCount(0);
  await button(page, 'close-modal').click();
  await button(page, 'service-picker').click();
  await page.locator('[data-action="service-details"][data-id="b"]').click();

  gate.resolve();
  await expect(page.locator('#modal-title')).toHaveText('Tool b');
  await page.locator('[data-action="service-action"][data-control="start"]').click();
  await expect(page.locator('#modal .object-control-progress [data-action=operation][data-id="op-b"]')).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/a/start').length, 1);
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/b/start').length, 1);
});

test('W1 Service control stays locked across port changes while another Service remains usable', async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: ['a', 'b'].map(id => ({
            serviceId: id,
            name: 'Tool ' + id,
            enabled: true,
            observedState: 'ready',
            access: {
              hostname: `${id}.w-one.work`,
              ports: [80, 8080].map(port => ({ port, url: `http://${id}.w-one.work:${port}`, name: String(port) })),
            },
          })),
        },
      };
    if (r.path.includes('/logs')) return { json: { text: 'logs', status: 'collected' } };
    if (r.path === 'service-entries')
      return { json: { entryId: 'entry', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'allowed' } };
    if (r.path === 'service-entries/entry') return { json: { embed: 'allowed' } };
    if (r.path === 'works/work-1/services/a/restart') {
      await gate.promise;
      return { json: { operationId: 'op-a', workId: 'work-1' } };
    }
    if (r.path === 'works/work-1/services/b/restart') return { json: { operationId: 'op-b', workId: 'work-1' } };
  });
  const details = async (id: string) => {
    await button(page, 'service-picker').click();
    await page.locator(`[data-action="service-details"][data-id="${id}"]`).click();
  };

  const restart = (id: string) => page.locator(`#modal [data-action="service-action"][data-id="${id}"][data-control="restart"]`);
  const status = (id: string) => page.locator(`#modal [data-service-id="${id}"] > .object-control-progress[role="status"]`);
  const restarts = (id: string) => requests.filter(r => r.path === `works/work-1/services/${id}/restart`).map(r => r.method);
  await details('a');
  await restart('a').click();
  await expect(status('a')).toBeVisible();
  await expect(status('a')).toContainText('restart Service · Submitting');
  await expect(status('a')).toHaveAttribute('aria-busy', 'true');
  await expect(status('a').locator('.pending-dots')).toHaveCount(1);
  await expect(restart('a').locator('.pending-dots, [role="status"]')).toHaveCount(0);
  await expect.poll(() => restarts('a')).toEqual(['POST']);
  await button(page, 'close-modal').click();
  await details('a');
  await page.getByRole('combobox', { name: 'Web entry', exact: true }).selectOption('8080');
  await button(page, 'close-modal').click();
  await details('a');
  await expect(restart('a')).toBeDisabled();
  await restart('a').evaluate((el: HTMLButtonElement) => el.click());
  assert.deepEqual(restarts('a'), ['POST']);
  await expect(status('a')).toBeVisible();
  await expect(status('a')).toContainText('restart Service · Submitting');
  await button(page, 'close-modal').click();
  await details('b');
  await expect(status('a')).toHaveCount(0);
  await expect(restart('b')).toBeEnabled();
  await restart('b').click();
  await expect(status('b').locator('[data-action=operation][data-id="op-b"]')).toBeVisible();
  assert.deepEqual(restarts('b'), ['POST']);
  await expect.poll(() => requests.some(r => r.path === 'service-entries' && r.method === 'POST' &&
    JSON.parse(r.body).serviceId === 'a' && JSON.parse(r.body).port === 8080)).toBe(true);
  await button(page, 'close-modal').click();
  await details('a');
  // The original trigger is gone after reopening. The Service's own status
  // must announce that the same write is still pending, not just lock Restart.
  await expect(status('a')).toHaveAttribute('aria-busy', 'true');
  await expect(status('a').locator('.pending-dots')).toHaveCount(1);
  await expect(restart('a').locator('.pending-dots, [role="status"]')).toHaveCount(0);
  gate.resolve();
  await expect(status('a').locator('[data-action=operation][data-id="op-a"]')).toBeVisible();
  assert.deepEqual(restarts('a'), ['POST']);
});

test('D10 unknown preview preserves iframe; popup blocking offers protected link and entry failure allows retry', async t => {
  let failed = true;
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'counter',
              name: 'Counter',
              enabled: true,
              observedState: 'ready',
              access: {
                hostname: 'counter.w-one.work',
                ports: [{ port: 8000, url: 'http://counter.w-one.work:8000', name: 'http' }],
              },
            },
          ],
        },
      };
    if (r.path === 'service-entries')
      return failed
        ? { status: 503, json: { message: 'entry unavailable' } }
        : { json: { entryId: 'entry-1', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'unknown' } };
    if (r.path === 'service-entries/entry-1') return { json: { embed: 'unknown' } };
  });
  await expect(button(page, 'retry-service-entry')).toBeVisible();
  failed = false;
  await button(page, 'retry-service-entry').click();
  await expect(page.locator('iframe')).toHaveCount(1);
  await page.locator('iframe').evaluate(frame => frame.setAttribute('data-test-retained', 'yes'));
  const frameTop = (await page.locator('iframe').boundingBox())!.y;
  await expect(button(page, 'check-preview')).toBeVisible();
  assert.equal(
    (await page.locator('iframe').boundingBox())!.y,
    frameTop,
    'Background preview feedback must not move the application',
  );
  await button(page, 'check-preview').click();
  await expect(page.locator('iframe')).toHaveAttribute('data-test-retained', 'yes');
  await page.evaluate(() => {
    window.open = () => null;
  });
  await button(page, 'open-app').click();
  await expect(page.locator('#app')).toContainText('browser blocked');
  await expect(button(page, 'copy-local')).toBeVisible();
  assert.doesNotMatch((await button(page, 'copy-local').getAttribute('data-copy')) || '', /ticket|token/);
});

test('DWUI-OPREC-001 recovered Service controls stay with the confirmed Service and preserve the mounted application', async t => {
  const records = [
    { operationId: 'service-a-op', workId: 'work-1', serviceId: 'a', type: 'Service action' },
    { operationId: 'service-gone-op', workId: 'work-1', serviceId: 'gone', type: 'Service action' },
    { operationId: 'service-unknown-op', workId: 'work-1', type: 'Service action' },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: records } };
    if (r.path.startsWith('operations/')) {
      const id = r.path.split('/')[1]!;
      return {
        json: {
          operationId: id,
          workId: 'work-1',
          kind: id === 'service-gone-op' ? 'remove-service' : 'restart-service',
          state: id === 'service-gone-op' ? 'failed' : 'running',
        },
      };
    }
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: ['a', 'b'].map(id => ({
            serviceId: id,
            name: `Tool ${id}`,
            enabled: true,
            observedState: 'ready',
            access: { hostname: `${id}.example`, ports: [{ port: 80, url: `http://${id}.example:80`, name: 'web' }] },
          })),
        },
      };
    if (r.path.includes('/logs')) return { json: { text: 'safe log', status: 'collected' } };
    if (r.path === 'service-entries')
      return { json: { entryId: 'entry', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'allowed' } };
    if (r.path === 'service-entries/entry') return { json: { embed: 'allowed' } };
  });
  await page.reload();
  await api(page, 'await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))');
  await expect(page.locator('iframe')).toHaveCount(1);
  await page.locator('iframe').evaluate(frame => {
    (window as any).recoveryFrame = frame;
  });
  await button(page, 'service-picker').click();
  await expect(page.locator('#modal')).toContainText('The original Service has not been confirmed.');
  await expect(page.locator('#modal')).toContainText('The Service is no longer in the current list.');
  await page.locator('#modal [data-action="service-details"][data-id="a"]').click();
  await expect(page.locator('#modal .object-control-progress [data-id="service-a-op"]')).toBeVisible();
  await expect(page.locator('#modal [data-control="restart"]')).toBeDisabled();
  await page.locator('#modal [data-action="check-service-progress"]').click();
  await button(page, 'service-picker').click();
  await page.locator('#modal [data-action="service-details"][data-id="b"]').click();

  await expect(page.locator('#modal .object-control-progress')).toHaveCount(0);
  await expect(page.locator('#modal [data-control="restart"]')).toBeEnabled();
  assert.equal(await page.locator('iframe').evaluate(frame => frame === (window as any).recoveryFrame), true);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.includes('/services/')).length, 0);
});

test('WARN-2 failed current Service stays current with Ready Work and becomes history only after Service recovery', async t => {
  let observed = 'stopped';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'counter',
              name: 'Counter',
              enabled: true,
              observedState: observed,
              access: {
                hostname: 'counter.w-one.work',
                ports: [{ port: 8000, url: 'http://counter.w-one.work:8000', name: 'http' }],
              },
            },
          ],
        },
      };
    if (r.path === 'works/work-1/services/counter/restart') {
      observed = 'failed';
      return { status: 202, json: { operationId: 'current-service-restart', workId: 'work-1', serviceId: 'counter' } };
    }
    if (r.path === 'operations/current-service-restart')
      return {
        json: {
          operationId: 'current-service-restart',
          workId: 'work-1',
          serviceId: 'counter',
          kind: 'restart-service',
          state: 'failed',
          error: { message: 'Current restart failed', serviceId: 'counter' },
        },
      };
  });
  await api(
    page,
    "await adapter.operateService('work-1','counter','restart');await adapter.checkOperation('current-service-restart');await adapter.refreshWorkStatus('work-1',true);await adapter.listWorks();await adapter.loadServices('work-1');",
  );
  assert.equal(await api(page, "return adapter.workSynchronizationPending('work-1');"), false);
  await button(page, 'work-menu').click();
  await expect(button(page, 'work-current-tasks')).toHaveCount(1);
  await button(page, 'work-info').click();
  await button(page, 'work-history').click();
  await page.locator('[data-action="history-filter"][data-filter="current"]').click();

  await expect(page.locator('.operation-list [data-id="current-service-restart"]')).toHaveCount(1);
  observed = 'ready';
  await api(page, "await adapter.loadServices('work-1');");
  await expect(page.locator('.operation-list [data-id="current-service-restart"]')).toHaveCount(0);
  await page.locator('[data-action="history-filter"][data-filter="history"]').click();
  await expect(page.locator('.operation-list [data-id="current-service-restart"]')).toContainText('failed');
  assert.equal(await api(page, "return adapter.getOperation('current-service-restart').state;"), 'failed');
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/counter/restart' && r.method === 'POST').length, 1);
});

for (const control of ['start', 'stop', 'restart', 'retry', 'remove'] as const)
  test(`D08 ${control} confirms its original Service Operation before readback`, async t => {
    const mutation = deferred(),
      refresh = deferred();
    t.after(async () => {
      mutation.resolve();
      refresh.resolve();
    });
    let accepted = false;
    const { page, requests } = await fixture(t, async r => {
      if (r.path.endsWith('/services') && r.method === 'GET') {
        if (accepted) await refresh.promise;
        return {
          json: {
            services: [
              {
                serviceId: 'service-a',
                name: 'Tool A',
                enabled: control !== 'start',
                observedState: control === 'retry' ? 'failed' : control === 'start' ? 'stopped' : 'ready',
                access: { hostname: 'a.w-one.work', ports: [] },
              },
            ],
          },
        };
      }
      if (r.path.includes('/logs'))
        return { json: { text: 'bounded logs', status: 'collected', collectedAt: '2026-10-03T00:00:00Z' } };
      if (r.method === 'POST' && r.path.endsWith('/' + control)) {
        await mutation.promise;
        accepted = true;
        return { json: { operationId: 'op-service-' + control, workId: 'work-1' } };
      }
    });
    await openWorkTab(page, 'Services');
    await button(page, 'service-picker').click();
    await button(page, 'service-details').click();

    await page.locator(`[data-action="service-action"][data-control="${control}"]`).click();
    if (control === 'stop' || control === 'remove') await button(page, 'confirm-service-control').click();
    if (control === 'stop' || control === 'remove') {
      await expect(button(page, 'confirm-service-control').locator('[role="status"]')).toContainText('service-a');
    } else {
      const status = page.locator('#modal [data-service-id="service-a"] > .object-control-progress[role="status"]');
      await expect(status).toContainText(`${control} Service · Submitting`);
      await expect(status).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator(`#modal [data-action="service-action"][data-control="${control}"] .pending-dots`)).toHaveCount(0);
    }
    mutation.resolve();
    await expect(
      page.locator(`#modal .object-control-progress [data-action=operation][data-id="op-service-${control}"]`),
    ).toBeVisible();
    assert.equal(requests.filter(r => r.method === 'POST').length, 1);
    refresh.resolve();
  });

for (const action of ['detail', 'refresh'] as const)
  test(`D09 ${action} reports logs read without inventing an empty snapshot`, async t => {
    const gate = deferred();
    t.after(async () => gate.resolve());
    let armed = false;
    const { page, requests } = await fixture(t, async r => {
      if (r.path.endsWith('/services'))
        return {
          json: { services: [{ serviceId: 'tool', name: 'Tool', enabled: true, observedState: 'ready', access: { ports: [] } }] },
        };
      if (r.path.includes('/logs')) {
        if (armed) await gate.promise;
        return { json: { text: '', status: 'empty', collectedAt: '2026-10-03T01:00:00Z' } };
      }
    });
    await openWorkTab(page, 'Services');
    await button(page, 'service-picker').click();
    if (action === 'refresh') await button(page, 'service-details').click();

    armed = true;
    const before = requests.filter(r => r.path.includes('/logs')).length;
    const geometry = action === 'refresh' ? await button(page, 'refresh-logs').boundingBox() : null;
    await button(page, action === 'detail' ? 'service-details' : 'refresh-logs').click();
    if (action === 'refresh') {
      await expect(button(page, 'refresh-logs')).toHaveAttribute('aria-busy', 'true');
      await expect(button(page, 'refresh-logs').locator('.pending-dots')).toHaveCount(1);
      assert.deepEqual(await button(page, 'refresh-logs').boundingBox(), geometry);
    } else
      await expect(
        page
          .locator('[aria-busy="true"]')
          .filter({ has: page.locator('.pending-dots'), hasText: 'tool' })
          .first(),
      ).toBeVisible();
    assert.equal(requests.filter(r => r.path.includes('/logs')).length - before, 1);
    gate.resolve();
  });

test('D10 user gesture reserves an opener-isolated window; failed async authorization closes only that window', async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  let armed = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'secure',
              name: 'Secure',
              enabled: true,
              observedState: 'ready',
              access: { ports: [{ port: 80, url: 'http://secure.work' }] },
            },
          ],
        },
      };
    if (r.path === 'service-entries') {
      if (armed) {
        await gate.promise;
        return { status: 403, json: { message: 'authorization denied' } };
      }
      return { json: { entryId: 'entry-secure', origin: 'http://secure.test', entryUrl: 'about:blank', embed: 'blocked' } };
    }
    if (r.path === 'service-entries/entry-secure') return { json: { embed: 'blocked' } };
  });
  await expect(button(page, 'open-app')).toBeVisible();
  await expect(page.locator('#app')).toContainText('security policy');
  await page.evaluate(() => {
    (window as any).prepared = {
      opener: 'original',
      location: { href: 'about:blank' },
      closed: false,
      close() {
        this.closed = true;
      },
    };
    window.open = () => (window as any).prepared;
  });
  armed = true;
  await button(page, 'open-app').click();
  assert.equal(await page.evaluate(() => (window as any).prepared.opener), null);
  assert.equal(await page.evaluate(() => (window as any).prepared.closed), false);
  gate.resolve();
  await expect.poll(() => page.evaluate(() => (window as any).prepared.closed)).toBe(true);
  await expect(page.locator('body')).toContainText('authorization denied');
  assert.equal(requests.filter(r => r.path.endsWith('/stop')).length, 0);
});

test('Service log first read uses a skeleton and cleanup refresh retains original diagnostics', async t => {
  const first = deferred(),
    refresh = deferred();
  t.after(async () => {
    first.resolve();
    refresh.resolve();
  });
  let refreshing = false;
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'tool',
              name: 'Tool',
              enabled: true,
              observedState: 'ready',
              temporary: { mode: 'once', state: 'running' },
              access: { ports: [] },
            },
          ],
        },
      };
    if (r.path.includes('/logs')) {
      await first.promise;
      return { json: { text: 'Original log snapshot', status: 'collected' } };
    }
    if (r.path === 'works/work-1/temporary-cleanups/tool') {
      if (refreshing) {
        await refresh.promise;
        return { status: 503, json: { message: 'Original cleanup read unavailable' } };
      }
      await first.promise;
      return {
        json: {
          workId: 'work-1',
          serviceId: 'tool',
          runId: 'original-run',
          createOperationId: 'original-create',
          state: 'running',
          stage: 'stop',
          trigger: 'work-stop',
          events: [],
        },
      };
    }
  });
  await openWorkTab(page, 'Services');
  await button(page, 'service-picker').click();
  await button(page, 'service-details').click();
  await expect(page.locator('#modal .read-placeholder').first()).toBeVisible();
  await expect(page.locator('#modal pre.logs')).toHaveCount(0);
  first.resolve();
  await expect(page.locator('#modal pre.logs')).toContainText('Original log snapshot');
  await expect(page.locator('.service-explanation article')).toContainText('tool');
  refreshing = true;
  await button(page, 'refresh-temporary-cleanups').click();
  await expect(button(page, 'refresh-temporary-cleanups').locator('.pending-dots')).toHaveCount(1);
  await expect(page.locator('.service-explanation article')).toContainText('tool');
  refresh.resolve();
  await expect(page.locator('#modal .cleanup-read-error').filter({ hasText: 'Original cleanup read unavailable' })).toHaveCount(1);
  await expect(page.locator('.service-explanation article')).toContainText('tool');
});
