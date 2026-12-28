import { requiresNavigation, openWorkSettings, openWorkTab, backToWorks } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { mtime1, fixture, button, openRequests, listing, deferred } from './feedback-fixture.js';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Locator } from '@playwright/test';

const iconGeometry = (control: Locator) => control.evaluate(el => {
  const { width, height } = el.getBoundingClientRect();
  const feedback = getComputedStyle(el, '::before');
  const glyph = el.querySelector('svg')!.getBoundingClientRect();
  return [width, height, feedback.width, feedback.height, glyph.width, glyph.height];
});

for (const [width, locale, reducedMotion] of [
  [1440, 'en', 'no-preference'],
  [1280, 'zh-CN', 'reduce'],
] as const)
  test(`workspace refresh controls keep geometry at ${width}px ${locale} ${reducedMotion}`, requiresNavigation('Files', 'Services', 'Settings', 'Works'), async t => {
    let held = '',
      gate = deferred();
    t.after(() => gate.resolve());
    const { page } = await fixture(t, async r => {
      if (
        held &&
        (held === 'files'
          ? r.method === 'PROPFIND'
          : held === 'sessions'
            ? r.path.endsWith('/sessions') && r.method === 'GET'
            : r.path === held)
      )
        await gate.promise;
      if (r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1) };
      if (r.path.endsWith('/services'))
        return {
          json: { services: [{ serviceId: 'tool', name: 'Tool', enabled: true, observedState: 'ready', access: { ports: [{ port: 8000, name: 'web', url: 'http://tool.work.test:8000/' }] } }] },
        };
      if (r.path === 'service-entries') return { json: { entryId: 'tool-entry', entryUrl: 'about:blank', origin: 'http://tool.work.test', embed: 'allowed' } };
      if (r.path === 'service-entries/tool-entry') return { json: { embed: 'allowed' } };
      if (r.path.includes('/logs')) return { json: { text: 'fixture log', status: 'collected' } };
      if (r.path.endsWith('/agent-requests')) return { json: { items: [], checkedAt: '2026-10-28T00:00:00Z' } };
    });
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion });
    await page.evaluate(`import('/desktop/browser/locale.js').then(m => m.chooseLocale('${locale}'))`);
    await openWorkTab(page, 'Files');
    await expect(page.locator('.file-row')).toHaveCount(1);
    let trigger = button(page, 'refresh-files');
    assert.deepEqual(await iconGeometry(trigger), [40, 40, '32px', '32px', 16, 16]);
    let before = await trigger.boundingBox();
    let neighbor = await page.locator('.file-row').first().boundingBox();
    held = 'files';
    gate = deferred();
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
    assert.deepEqual(await page.locator('.file-row').first().boundingBox(), neighbor);
    gate.resolve();
    held = '';
    await expect(trigger).not.toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
    await openWorkSettings(page);
    trigger = button(page, 'check-catalog');
    before = await trigger.boundingBox();
    held = 'skills';
    gate = deferred();
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
    gate.resolve();
    held = '';
    await expect(trigger).not.toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
    await openWorkTab(page, 'Services');
    await button(page, 'service-picker').click();
    await button(page, 'service-details').click();
    trigger = button(page, 'refresh-logs');
    before = await trigger.boundingBox();
    held = 'works/work-1/services/tool/logs';
    gate = deferred();
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-busy', 'true');
    await expect(trigger).toHaveAttribute('data-ui-tip', /.+/);
    await expect(trigger).not.toHaveAttribute('title', /./);
    assert.deepEqual(await trigger.boundingBox(), before);
    gate.resolve();
    held = '';
    await expect(trigger).not.toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
    await button(page, 'close-modal').click();

    if (!(await page.locator('#composer').isVisible())) await button(page, 'toggle-workspace-chat').click();
    await page.locator('#composer').fill('retained draft');
    trigger = button(page, 'sessions');
    before = await trigger.boundingBox();
    held = 'sessions';
    gate = deferred();
    await trigger.click();
    await expect(page.locator('#modal .session-list')).toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
    gate.resolve();
    held = '';
    await expect(page.locator('#modal .session-list')).toHaveAttribute('aria-busy', 'false');
    assert.deepEqual(await trigger.boundingBox(), before);
    await page.keyboard.press('Escape');
    await expect(page.locator('#composer')).toHaveValue('retained draft');
    await openRequests(page);
    await expect(page.locator('#request-inspector .request-list')).toBeVisible();
    trigger = page.locator('#refresh-pi-requests');
    before = await trigger.boundingBox();
    held = 'works/work-1/agent-requests';
    gate = deferred();
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
    gate.resolve();
    held = '';
    await expect(trigger).not.toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
    await page.keyboard.press('Escape');
    await backToWorks(page);
    trigger = button(page, 'retry-works');
    before = await trigger.boundingBox();
    neighbor = await page.locator('.work-row').first().boundingBox();
    held = 'works';
    gate = deferred();
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
    assert.deepEqual(await page.locator('.work-row').first().boundingBox(), neighbor);
    gate.resolve();
    held = '';
    await expect(trigger).not.toHaveAttribute('aria-busy', 'true');
    assert.deepEqual(await trigger.boundingBox(), before);
  });

test('compact Desktop surfaces preserve targets, unique entries and native chrome', requiresNavigation('Files', 'Settings', 'Works'), async t => {
  const services = [
    {
      serviceId: 'a',
      name: 'Application A',
      enabled: true,
      observedState: 'ready',
      access: { hostname: 'a.work.test', ports: [{ name: 'web', port: 8000, url: 'http://a.work.test:8000/' }] },
    },
    {
      serviceId: 'b',
      name: 'Application B with a longer name',
      enabled: true,
      observedState: 'stopped',
      access: { hostname: 'b.work.test', ports: [{ name: 'web', port: 8001, url: 'http://b.work.test:8001/' }] },
    },
    { serviceId: 'worker', name: 'Background worker', enabled: false, observedState: 'stopped' },
  ];
  let empty = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' && empty) return { json: { works: [] } };
    if (r.method === 'PROPFIND') return { status: 207, body: listing('\noriginal file\n', mtime1) };
    if (r.path === '/_desktop/files/works/work-1/files/note.txt')
      return { body: '\noriginal file\n', headers: { 'Last-Modified': mtime1 } };
    if (r.path.endsWith('/services')) return { json: { services } };
    if (r.path === 'service-entries')
      return { json: { entryId: 'a-entry', entryUrl: 'about:blank', origin: 'http://a.work.test', embed: 'allowed' } };
    if (r.path === 'service-entries/a-entry') return { json: { embed: 'allowed' } };
    if (r.path.endsWith('/logs')) return { status: 503, json: { message: 'Logs temporarily unavailable' } };
  });
  await mkdir('dist/ui-apply', { recursive: true });
  await expect(page.locator('iframe')).toBeVisible();
  await page.locator('#composer').fill('\nKeep the original draft\n');
  // The transparent native editor sits on the themed composer surface with readable text.
  assert.equal(await page.locator('#composer').evaluate(element => element.tagName), 'TEXTAREA');
  for (const [scheme, background, color] of [
    ['light', 'rgb(255, 255, 255)', 'rgb(25, 31, 29)'],
    ['dark', 'rgb(30, 37, 48)', 'rgb(238, 242, 247)'],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator('#composer')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.agent-panel .composer')).toHaveCSS('background-color', background);
    await expect(page.locator('#composer')).toHaveCSS('color', color);
    await expect(page.locator('#composer')).toHaveValue('\nKeep the original draft\n');
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(button(page, 'send-message')).toHaveCSS('border-radius', '8px');
  await page.evaluate(() => {
    (window as any).compactFrame = document.querySelector('iframe');
    (window as any).compactComposer = document.querySelector('#composer');
  });

  await expect(page.locator('.agent-header [data-action=sessions]')).toHaveCount(1);
  await expect(page.locator('[data-action=sessions]')).toHaveCount(1);
  await expect(page.locator('.agent-title')).not.toContainText('Agent');
  await expect(page.locator('.work-header')).toHaveCSS('height', '44px');
  await expect(page.locator('.service-toolbar')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-picker]')).toHaveCount(1);
  await expect(page.locator('.agent-header')).toHaveCSS('height', '39px');
  await button(page, 'service-picker').click();
  await expect(page.locator('.service-picker-row')).toHaveCount(3);
  const columns = await page.locator('.service-choice').evaluateAll(rows =>
    rows.map(row => {
      const status = row.querySelector('.status')!.getBoundingClientRect();
      const check = row.querySelector('.choice-check')!.getBoundingClientRect();
      return [status.x, check.x];
    }),
  );
  assert.deepEqual(columns[0], columns[1]);
  assert.deepEqual(columns[1], columns[2]);
  await page.screenshot({ path: 'dist/ui-apply/service-picker-wide.png' });
  await page.locator('[data-action=service-details][data-id=b]').click();
  await expect(page.locator('#modal h2')).toHaveText('Application B with a longer name');
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'a');
  await expect(page.locator('[data-action=service-action][data-control=start]')).toHaveAttribute('data-id', 'b');
  await expect(page.locator('[data-action=service-action][data-control=start]')).toBeEnabled();
  await expect(page.locator('#modal')).toContainText('Logs temporarily unavailable');
  await expect(page.locator('#composer')).toHaveValue('\nKeep the original draft\n');
  assert.equal(requests.filter(r => r.path.includes('/services/') && r.method === 'POST').length, 0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('#modal')).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'dist/ui-apply/service-management-desktop.png' });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 1000 });
  const workHeader = page.locator('.work-header');
  await expect(workHeader.locator('[data-action=service-menu]')).toHaveCount(0);
  await expect(workHeader.locator('[data-action=work-menu]')).toHaveCount(1);
  await expect(workHeader.locator('[data-action=open-app] + [data-action=copy-local]')).toBeVisible();
  await workHeader.locator('[data-action=work-menu]').click();
  const workMenu = page.locator('[role=menu][data-menu-scope=work-header]');
  await expect(workMenu).toBeVisible();
  await expect(workMenu.locator('[data-action=open-app],[data-action=open-window],[data-action=copy-local],[data-action=manage-services],[data-action=pi-requests]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await button(page, 'agent-menu').click();
  await expect(
    page.locator(
      '[role=menu][data-menu-scope=agent] [data-action=sessions],[role=menu][data-menu-scope=agent] [data-action=new-session],[role=menu][data-menu-scope=agent] [data-action=focus-chat],[role=menu][data-menu-scope=agent] [data-action=restore-layout]',
    ),
  ).toHaveCount(0);
  await expect(page.locator('[role=menu][data-menu-scope=agent] [data-action=pi-requests]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await button(page, 'focus-chat').click();
  await expect(button(page, 'restore-layout')).toBeVisible();
  await expect(page.locator('.agent-header [data-action=exit-service-focus]')).toHaveCount(0);
  await button(page, 'restore-layout').click();
  assert.equal(await page.evaluate(() => (window as any).compactFrame === document.querySelector('iframe')), true);
  assert.equal(await page.evaluate(() => (window as any).compactComposer === document.querySelector('#composer')), true);
  await openWorkTab(page, 'Files');
  await expect(page.locator('.files-toolbar')).toHaveCSS('height', '44px');
  await expect(button(page, 'file-add')).toHaveCSS('border-radius', '7px');
  const fileSelection = page.locator('[data-file-select]').first();
  await expect(fileSelection).toHaveClass(/accent-accent/);
  await fileSelection.check();
  await expect(button(page, 'file-copy')).toBeVisible();
  await button(page, 'clear-selection').click();
  await expect(fileSelection).not.toBeChecked();
  await button(page, 'open-file').click();
  await expect(page.locator('.file-target-toolbar')).toHaveCSS('height', '44px');
  await expect(page.locator('#file-editor')).toHaveValue('\noriginal file\n');
  await expect(page.locator('#file-editor')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(button(page, 'save-file')).toBeDisabled();
  await expect(page.locator('.editor-toolbar')).toHaveCount(0);
  await expect(page.locator('.file-refresh > svg')).toHaveAttribute('width', '16');
  await page.screenshot({ path: 'dist/ui-apply/file-detail-wide.png' });
  await openWorkSettings(page);
  await expect(page.locator('.settings-layout > .settings-tabs')).toBeVisible();
  await expect(page.locator('.settings-language')).toHaveCount(0);
  await page.screenshot({ path: 'dist/ui-apply/settings-wide.png' });
  await page.locator('[data-action=settings-section][data-tab="AGENTS.md"]').click();
  const leadingDraft = '\nKeep the first empty line.\n';
  // Exercise the dirty-navigation controls before the 600 ms idle save.
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.locator('#agents-editor').fill(leadingDraft);
  await page.locator('[data-action=settings-section][data-tab="Skills"]').click();
  await page.locator('[data-action=settings-section][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue(leadingDraft);
  await backToWorks(page);
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(page.locator('#agents-editor')).toHaveValue(leadingDraft);
  await button(page, 'discard-config').click();
  await page.clock.resume();
  await backToWorks(page);
  const writes = requests.filter(r => r.method !== 'GET').length;
  await page.locator('[data-action=filter-works][data-filter=Ready]').click();
  await expect(page.locator('.work-row')).toHaveCount(1);
  await page.locator('#search').fill('Recovery');
  await page.locator('[data-action=filter-works][data-filter=all]').click();
  await expect(page.locator('#search')).toHaveValue('Recovery');
  assert.equal(requests.filter(r => r.method !== 'GET').length, writes);
  await button(page, 'account').click();
  await page.locator('[data-language-trigger=menu]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[role=menuitemradio][data-locale]')).toHaveCount(3);
  await expect(page.locator('[role=menu][data-menu-scope=global-account]')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-language-trigger=menu]')).toBeFocused();
  await expect(page.locator('[role=menu][data-menu-scope=global-account]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role=menu][data-menu-scope=global-account]')).toHaveCount(0);
  await button(page, 'connection').click();
  await expect(page.locator('.works-connection-result')).toHaveCount(4);
  await expect(page.locator('#modal .core-check-slot')).toHaveCount(0);
  await page.screenshot({ path: 'dist/ui-apply/core-pop-wide.png' });
  await page.keyboard.press('Escape');
  await page.locator('#search').fill('no-such-work');
  await expect(page.getByText('No matching Works', { exact: true })).toBeVisible();
  await expect(page.locator('.works-empty')).toContainText('No matching Works');
  await page.locator('#search').fill('');
  empty = true;
  await button(page, 'retry-works').click();
  const emptyState = page.locator('.works-empty');
  await expect(emptyState.getByText('Start with your first Work')).toBeVisible();
  await expect(button(page, 'new-work')).toBeVisible();
  await expect(page.locator('[data-action=new-work]:visible')).toHaveCount(1);
  await page.screenshot({ path: 'dist/ui-apply/empty-wide.png' });
  const commands = page.locator('[data-global-commands]:visible').first();
  await expect(commands).toHaveAttribute('data-ui-tip', /.+/);
  await expect(commands).not.toHaveAttribute('title', /./);
  await button(page, 'import').click();
  await expect(page.locator('#modal').getByRole('heading', { name: 'Import Work' })).toBeVisible();
  for (const tip of await page.locator('#modal [data-ui-tip]').all()) {
    await expect(tip).not.toHaveAttribute('title', /./);
  }
  await page.keyboard.press('Escape');
  await button(page, 'new-work').click();
  await expect(page.locator('#modal')).not.toHaveClass(/compact-menu/);
  await expect(page.locator('#create-name')).toBeVisible();
});

test('A v2 four-panel matrix stays compact, readable and right-aligned at desktop and 1280px short viewports', async t => {
  const workId = 'work-' + 'matrix-identifier-'.repeat(6) + 'end';
  const operationId = 'operation-' + 'matrix-failure-'.repeat(6) + 'end';
  const snapshotId = 'snapshot-' + 'matrix-package-'.repeat(6) + 'end';
  const network = 'network-' + 'matrix-region-'.repeat(8) + 'edge';
  const shortId = 'op-short';
  const work = { id: workId, name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
  const { page, requests } = await fixture(
    t,
    r => {
      if (r.path === 'works') return { json: { works: [work] } };
      if (r.path === `works/${workId}`) return { json: work };
      if (r.path === `works/${workId}/services`)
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
      if (r.path === `works/${workId}/sessions/session-1/history`)
        return {
          json: {
            session: { workId, sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
            messages: [],
            runs: [],
          },
        };
      if (r.path === 'known-operations')
        return {
          json: {
            operations: [
              {
                operationId,
                workId,
                type: 'Start Work',
                recordedAt: '2026-01-01T00:00:00Z',
                terminal: true,
                terminalState: 'failed',
                terminalCheckedAt: '2026-01-01T00:00:02Z',
              },
              {
                operationId: shortId,
                workId,
                type: 'Stop Work',
                recordedAt: '2026-01-02T00:00:00Z',
                terminal: true,
                terminalState: 'succeeded',
                terminalCheckedAt: '2026-01-02T00:00:02Z',
              },
            ],
          },
        };
      if (r.path === `operations/${shortId}`)
        return { json: { operationId: shortId, workId, kind: 'stop-work', state: 'succeeded' } };
      if (r.path === `operations/${operationId}`)
        return {
          json: {
            operationId,
            workId,
            kind: 'start-work',
            state: 'failed',
            createdAt: '2026-01-01T00:00:00Z',
            correlationId: 'corr-matrix',
            error: {
              message: 'Synthetic matrix failure',
              code: 'START_FAILED',
              stage: 'readiness',
              remediation: 'Check the Work then retry',
            },
          },
        };
      if (r.path === `work-snapshots/${snapshotId}`)
        return {
          json: {
            snapshotId,
            workId,
            operationId: 'export-matrix',
            state: 'succeeded',
            size: 42,
            digest: 'a'.repeat(64),
            expiresAt: '2099-01-01T00:00:00Z',
          },
        };
    },
    false,
    true,
    undefined,
    false,
    workId,
  );
  const shots = fileURLToPath(new URL('../../../../dist/a1/feedback-last-two-final/shots/', import.meta.url));
  await mkdir(shots, { recursive: true });
  const openInfo = async () => {
    await button(page, 'work-menu').click();
    await button(page, 'work-info').click();
  };
  const noHorizontalOverflow = async (label: string) => {
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      `${label}: no page horizontal overflow`,
    );
    const body = page.locator('#task-inspector .work-inspector-body');
    assert.equal(
      await body.evaluate(node => node.scrollWidth <= node.clientWidth + 1),
      true,
      `${label}: no internal horizontal overflow`,
    );
  };
  for (const [width, height] of [
    [1440, 900],
    [1280, 600],
  ] as const)
    for (const locale of ['en', 'zh-CN'] as const)
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme });
        await page.evaluate(async value => (await import('/desktop/browser/' + 'locale.js')).chooseLocale(value), locale);
        assert.equal(await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), colorScheme === 'dark');
        const tag = `${width}x${height}-${locale}-${colorScheme}`;

        await openInfo();
        const info = page.locator('.work-inspector');
        await expect(info).toBeVisible();
        await expect(info).not.toHaveAttribute('aria-modal', 'true');
        assert.equal(
          await info.evaluate(node => node.matches(':modal')),
          false,
          `${tag}: Work info stays non-modal without a backdrop`,
        );
        await expect(info).toContainText(locale === 'en' ? 'Work information' : 'Work 信息');
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          `${tag}: no page horizontal overflow`,
        );
        const idCode = info.locator('.work-inspector-properties code').first();
        await expect(idCode).toHaveText(workId);
        assert.equal(
          await idCode.evaluate(node => node.scrollWidth <= node.clientWidth + 1),
          true,
          `${tag}: full Work ID wraps inside its cell`,
        );
        const networkCode = info.locator('.work-inspector-properties code').nth(1);
        await expect(networkCode).toHaveText(network);
        assert.equal(
          await networkCode.evaluate(node => node.scrollWidth <= node.clientWidth + 1),
          true,
          `${tag}: full network identifier wraps inside its cell`,
        );
        await expect(info.locator('.work-info-actions')).toHaveCSS('flex-wrap', 'wrap');
        for (const action of ['work-history', 'find-previous-export', 'find-work-task']) {
          const target = info.locator(`.work-info-actions [data-action="${action}"]`);
          await target.scrollIntoViewIfNeeded();
          await expect(target).toBeVisible();
          const box = await target.boundingBox();
          assert.ok(box && box.y >= -1 && box.y + box.height <= height + 1, `${tag}: ${action} stays reachable`);
        }
        const close = info.locator('[data-action="close-work-inspector"]');
        await expect(close).toBeVisible();
        await page.screenshot({ path: `${shots}work-info-${tag}.png` });
        await page.keyboard.press('Escape');
        await expect(info).toHaveCount(0);

        await openInfo();
        await button(page, 'work-history').click();
        const history = page.locator('#task-inspector.operation-list-inspector');
        assert.equal(
          await history.evaluate(node => node.matches(':modal')),
          false,
          `${tag}: history stays non-modal without a backdrop`,
        );
        await expect(history.locator('#task-inspector-title')).toHaveText(locale === 'en' ? 'Operation history' : '操作记录');
        const historyBounds = await history.boundingBox();
        assert.ok(
          historyBounds && Math.abs(historyBounds.x + historyBounds.width - width) < 2,
          `${tag}: history hugs the right edge`,
        );
        await noHorizontalOverflow(`${tag} operation history`);
        await expect(history.locator('.operation-history-work')).toHaveText('Recovery Work');
        await expect(history.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
        assert.ok(
          parseFloat(await history.locator('.work-inspector-header h2').evaluate(node => getComputedStyle(node).fontSize)) <= 14,
          `${tag}: history title stays short`,
        );
        const record = history.locator(`[data-action="operation"][data-id="${operationId}"]`);
        await record.scrollIntoViewIfNeeded();
        await expect(record).toBeVisible();
        await expect(record.locator('code')).toHaveCount(0);
        await expect(record.locator('time')).toBeVisible();
        const recordBox = await record.boundingBox();
        assert.ok(
          recordBox && recordBox.height <= 120,
          `${tag}: long-ID history row wraps without exploding (${recordBox?.height})`,
        );
        const shortRecordBox = await history.locator(`[data-action="operation"][data-id="${shortId}"]`).boundingBox();
        assert.ok(
          shortRecordBox && shortRecordBox.height <= (width <= 480 ? 84 : 72),
          `${tag}: history rows stay compact (${shortRecordBox?.height})`,
        );
        await expect(history.locator('.work-inspector-footer')).toHaveCount(0);
        const headerBox = await history.locator('.work-inspector-header').boundingBox();
        assert.equal(headerBox?.height, 44, `${tag}: compact single-line header`);
        const closeBox = await history.getByRole('button', { name: /Close .*history|关闭操作记录/ }).boundingBox();
        assert.ok(closeBox && closeBox.width >= 44 && closeBox.height >= 44, `${tag}: named close hit target`);
        await expect(page.locator('#workspace-chat .shared-chat')).toHaveAttribute('inert', '');
        await expect(page.locator('#composer')).not.toBeVisible();
        const writesBefore = requests.filter(r => r.method !== 'GET').length;
        if (width >= 900) {
          const shellToggle = page.locator('#desktop-sidebar [data-shell-toggle]');
          await shellToggle.click();
          await expect(history).toBeVisible();
          await page.locator('#desktop-canvas [data-shell-toggle]').click();
        }
        await expect(history).toBeVisible();
        assert.equal(requests.filter(r => r.method !== 'GET').length, writesBefore);
        await page.screenshot({ path: `${shots}operation-history-${tag}.png` });
        await button(page, 'close-task-inspector').click();

        await openInfo();
        await button(page, 'work-history').click();
        await page.locator(`[data-action="operation"][data-id="${operationId}"]`).click();
        const detail = page.locator('#task-inspector.operation-detail-inspector');
        assert.equal(await detail.evaluate(node => node.matches(':modal')), false, `${tag}: original Operation stays non-modal`);
        const detailBounds = await detail.boundingBox();
        assert.ok(
          detailBounds && Math.abs(detailBounds.x + detailBounds.width - width) < 2,
          `${tag}: original Operation hugs the right edge`,
        );
        await noHorizontalOverflow(`${tag} original Operation`);
        await expect(detail.locator('.operation-failure')).toContainText('Synthetic matrix failure');
        const technical = detail.locator('.operation-technical');
        await expect(technical).not.toHaveAttribute('open');
        const technicalSummary = technical.locator('> summary');
        await technicalSummary.scrollIntoViewIfNeeded();
        await technicalSummary.click();
        const technicalId = technical.locator('code').filter({ hasText: operationId });
        await expect(technicalId).toBeVisible();
        assert.equal(
          await technicalId.evaluate(node => node.scrollWidth <= node.clientWidth + 1),
          true,
          `${tag}: technical Operation ID wraps`,
        );
        const check = detail.locator('.work-inspector-footer [data-action="check-operation"]');
        await check.scrollIntoViewIfNeeded();
        await expect(check).toBeVisible();
        const checkBox = await check.boundingBox();
        assert.ok(checkBox && checkBox.y + checkBox.height <= height + 1, `${tag}: read-only check stays reachable`);
        await page.screenshot({ path: `${shots}operation-detail-${tag}.png` });
        await button(page, 'close-task-inspector').click();
        await expect(history).toBeVisible();
        await expect(record).toBeFocused();
        await button(page, 'close-task-inspector').click();
        await expect(info).toBeVisible();
        await button(page, 'find-previous-export').click();
        const recovery = page.locator('#task-inspector.export-recovery-panel');
        assert.equal(await recovery.evaluate(node => node.matches(':modal')), false, `${tag}: export recovery stays non-modal`);
        await expect(recovery.locator('#task-inspector-title')).toHaveText(locale === 'en' ? 'Find a previous export' : '查找以前的导出');
        const recoveryBounds = await recovery.boundingBox();
        assert.ok(
          recoveryBounds && Math.abs(recoveryBounds.x + recoveryBounds.width - width) < 2,
          `${tag}: export recovery hugs the right edge`,
        );
        await noHorizontalOverflow(`${tag} export recovery`);
        await page.locator('#snapshot-query').scrollIntoViewIfNeeded();
        await page.locator('#snapshot-query').fill(snapshotId);
        await button(page, 'lookup-snapshot').click();
        await expect(recovery.locator('.export-recovery-facts')).toBeVisible();
        const snapshotFacts = recovery.locator('.export-snapshot');
        await expect(snapshotFacts).toContainText(snapshotId);
        await expect(snapshotFacts).toContainText('42');
        await expect(snapshotFacts).toContainText('2099-01-01T00:00:00Z');
        const snapshotCode = snapshotFacts.locator('code').filter({ hasText: snapshotId });
        assert.equal(
          await snapshotCode.evaluate(node => node.scrollWidth <= node.clientWidth + 1),
          true,
          `${tag}: recovered snapshot ID wraps`,
        );
        const download = recovery.locator('.work-inspector-footer [data-action="download-work"]');
        await download.scrollIntoViewIfNeeded();
        await expect(download).toBeVisible();
        const downloadBox = await download.boundingBox();
        assert.ok(
          downloadBox && downloadBox.y + downloadBox.height <= height + 1,
          `${tag}: legal original download stays reachable`,
        );
        await page.screenshot({ path: `${shots}export-recovery-${tag}.png` });
        await page.keyboard.press('Escape');
        await expect(recovery).toHaveCount(0);
      }
  assert.equal(
    requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length,
    0,
    JSON.stringify(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).map(r => `${r.method} ${r.path}`)),
  );
});
