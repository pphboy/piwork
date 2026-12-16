import { requiresNavigation, openSharedChat, backToWorks, setNarrowViewport, openSidebar } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { fixture, button, deferred, base, api } from './feedback-fixture.js';
import { mkdir } from 'node:fs/promises';

test('pending independent: About aggregates version reads and keeps the known version during refresh', requiresNavigation('Works'), async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let held = false;
  const about = (program: string) => ({
    aboutApiVersion: 1,
    build: { program, version: 'fixture-v1', commit: 'synthetic', os: 'linux', architecture: 'amd64' },
  });
  const { page } = await fixture(t, async r => {
    if (r.path === 'about' || r.path === 'core-about') {
      if (held) await gate.promise;
      return { json: about(r.path) };
    }
  });
  await backToWorks(page);
  await button(page, 'account').click();
  await button(page, 'about-piwork').click();
  await expect(page.locator('#modal')).toContainText('fixture-v1');
  await expect(page.locator('#modal .pending-dots')).toHaveCount(0);
  const geometry = await button(page, 'refresh-about').boundingBox();
  held = true;
  await button(page, 'refresh-about').click();
  await expect(page.locator('#modal .pending-dots')).toHaveCount(1);
  await expect(page.locator('#modal')).toContainText('fixture-v1');
  assert.deepEqual(await button(page, 'refresh-about').boundingBox(), geometry);
  gate.resolve();
  await expect(page.locator('#modal .pending-dots')).toHaveCount(0);
});

test('About displays local version while Core is delayed and escapes embedded notes', requiresNavigation('Works'), async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const about = (program: string, version: string) => ({
    aboutApiVersion: 1,
    build: { program, version, commit: 'fixture', modified: true, os: 'linux', architecture: 'amd64' },
    releaseNotes: {
      version,
      title: 'Update',
      sections: [{ title: 'Fixes', items: ['<script>window.notesExecuted=true</script>'] }],
    },
    releasesUrl: 'https://github.com/pphboy/piwork/releases',
  });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'about') return { json: about('piwork-cli', 'client-test') };
    if (r.path === 'core-about') {
      await gate.promise;
      return { json: about('piwork-core', 'core-test') };
    }
  });
  await backToWorks(page);
  await button(page, 'account').click();
  await button(page, 'about-piwork').click();
  await expect(page.locator('#modal')).toContainText('client-test');
  await expect(page.locator('#modal')).not.toContainText('core-test');
  gate.resolve();
  await expect(page.locator('#modal')).toContainText('core-test');
  const modal = page.locator('#modal');
  await expect(modal.locator('.about-intro img')).toHaveAttribute('src', '/desktop/piwork-logo.svg');
  await expect(modal.locator('.about-intro')).toContainText('Build, run, and improve applications with AI');
  await expect(modal.locator('.product-info')).toHaveCount(2);
  await expect(modal.locator('details[open]')).toHaveCount(0);
  await expect(modal.locator('.product-info').nth(0)).toContainText('client-test');
  await expect(modal.locator('.product-info').nth(1)).toContainText('core-test');
  await modal.locator('.product-notes').first().locator('summary').click();
  await modal.locator('.product-notes').last().locator('summary').click();
  await expect(modal.locator('.product-notes').first()).toContainText('client-test');
  await expect(modal.locator('.product-notes').last()).toContainText('core-test');
  await expect(modal.locator('.product-notes').first()).toContainText('<script>');
  assert.equal(await page.evaluate(() => (window as any).notesExecuted), undefined);
  await expect(modal.locator('a')).toHaveCount(1);
  await expect(modal.locator('a')).toHaveAttribute('href', 'https://github.com/pphboy/piwork/releases');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('About handles unmatched notes, unavailable Core and long values at 360px', requiresNavigation('Works'), async t => {
  const long = 'synthetic'.repeat(35);
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'about') return { json: { aboutApiVersion: 1,
      build: { program: 'piwork-cli', version: long, commit: long, modified: true, os: 'linux', architecture: 'amd64' },
      releaseNotes: { version: 'other', title: 'Wrong notes', sections: [] } } };
    if (r.path === 'core-about') return { status: 503, json: { message: 'Core unavailable' } };
  });
  await backToWorks(page);
  await setNarrowViewport(page, 360, 720);
  await button(page, 'account').click();
  await button(page, 'about-piwork').click();
  const modal = page.locator('#modal');
  await expect(modal.locator('.product-version')).toHaveText(long);
  await expect(modal.locator('.product-info').nth(1)).toContainText('Core unavailable');
  await modal.locator('.product-build summary').click();
  await modal.locator('.product-notes summary').click();
  await expect(modal).toContainText('Release notes are not available');
  await expect(modal).not.toContainText('Wrong notes');
  assert.equal(await modal.evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await button(page, 'refresh-about').click();
  await expect(modal.locator('.product-version')).toHaveText(long);
  assert.equal(requests.some(r => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method)), false);
});

test('startup status failure has one original actionable notice and retained connection recovery', async t => {
  let failed = true;
  const { page, requests } = await fixture(
    t,
    r => (failed && r.path === 'status' ? { status: 503, json: { message: 'Original startup status unavailable' } } : undefined),
    false,
    false,
    undefined,
    true,
  );
  const notice = page.locator('.notice-error').filter({ hasText: 'Original startup status unavailable' });
  await expect(notice).toHaveCount(1);
  await notice.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(page.locator('#modal')).toContainText('Original startup status unavailable');
  const connection = button(page, 'connection');
  await expect(connection).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(connection).toHaveAttribute('aria-expanded', 'false');
  await expect(connection).toBeFocused();
  await notice.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(page.locator('#modal')).toContainText('Original startup status unavailable');
  failed = false;
  await button(page, 'check-connection').click();
  await expect(notice).toHaveCount(0);
  assert.equal(
    requests.some(r => r.method === 'POST' || r.method === 'PUT'),
    false,
  );
});

test('Core recovery uses a startup gate, relay animation and automatic Work readback', async t => {
  let recovering = true;
  const { page, requests } = await fixture(
    t,
    r => {
      if (r.path === 'status')
        return {
          json: {
            health: { available: true },
            readiness: { available: true, value: { state: recovering ? 'RECOVERING' : 'READY', ready: !recovering } },
          },
        };
      if (r.path === 'works')
        return {
          json: {
            works: [
              { id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: recovering ? 'starting' : 'ready' },
            ],
          },
        };
    },
    false,
    false,
    undefined,
    true,
  );
  await expect(page.locator('.core-startup-page')).toContainText('Core is starting');
  await expect(page.locator('.core-startup-blocks i')).toHaveCount(4);
  await expect(page.locator('.works-toolbar')).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await page.locator('.core-startup-symbol').evaluate(e => getComputedStyle(e).animationName), 'none');
  assert.equal(
    await page
      .locator('.core-startup-blocks i')
      .first()
      .evaluate(e => getComputedStyle(e).animationName),
    'core-block-relay',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(
    await page
      .locator('.core-startup-blocks i')
      .first()
      .evaluate(e => getComputedStyle(e).animationName),
    'none',
  );
  assert.equal(
    await page.locator('.core-startup-wait .core-starting-spinner').evaluate(e => getComputedStyle(e).animationName),
    'none',
  );
  await page.evaluate(async () => {
    const locale = await import('/desktop/browser/' + 'locale.js');
    locale.chooseLocale('zh-CN');
  });
  await expect(page.locator('#core-startup-title')).toHaveText('Core 正在启动');
  recovering = false;
  await page.goto(base + '/#/works');
  await expect(page.locator('.work-row')).toContainText('就绪', { timeout: 8000 });
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('Core readiness failure is a static recoverable startup state', async t => {
  const { page } = await fixture(
    t,
    r =>
      r.path === 'status'
        ? {
            json: {
              health: { available: true },
              readiness: { available: true, value: { state: 'RUNTIME_UNAVAILABLE', ready: false } },
            },
          }
        : r.path === 'works'
          ? { json: { works: [] } }
          : undefined,
    false,
    false,
    undefined,
    true,
  );
  await expect(page.locator('#core-startup-title')).toHaveText('Core could not become ready');
  await expect(page.locator('.core-startup-blocks,.core-starting-spinner')).toHaveCount(0);
  await expect(button(page, 'check-connection')).toBeVisible();
  await button(page, 'connection').click();
  await expect(page.locator('.connection-status-list')).toContainText('Runtime unavailable');
});

test('automatic Work recovery stays observable after one failed attempt and becomes Ready', async t => {
  let observed = 'unknown';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'status')
      return { json: { health: { available: true }, readiness: { available: true, value: { state: 'READY', ready: true } } } };
    if (r.path === 'works')
      return { json: { works: [{ id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: observed }] } };
  });
  await page.goto(base + '/#/works');
  await page.evaluate(async () => {
    const { adapter } = await import('/desktop/browser/' + 'adapter.js');
    await adapter.checkConnection();
  });
  const row = page.locator('.work-row');
  await expect(row).toContainText('Work status not confirmed');
  // Directory row actions are icon-only, so the absence of Retry is also asserted
  // on the action itself; visible text alone would not catch a stray control.
  await expect(row).not.toContainText('Retry Work');
  await expect(row.locator('[data-action="start-work"]')).toHaveCount(0);
  const readsBefore = requests.filter(r => r.path === 'works').length;
  observed = 'ready';
  await expect(row).toContainText('Ready', { timeout: 8000 });
  assert.ok(requests.filter(r => r.path === 'works').length > readsBefore);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('unconfirmed readiness has a static read recovery exit', async t => {
  const { page } = await fixture(
    t,
    r =>
      r.path === 'status'
        ? { json: { health: { available: true }, readiness: { available: false, error: 'invalid response' } } }
        : undefined,
    false,
    false,
    undefined,
    true,
  );
  await expect(page.locator('#core-startup-title')).toHaveText('Core status is not confirmed');
  await expect(button(page, 'check-connection')).toBeVisible();
  await expect(page.locator('.core-starting-spinner')).toHaveCount(0);
});

test('startup recovery gates business entries until Core ready, including a direct Work route', async t => {
  let recovering = true;
  const { page, requests } = await fixture(
    t,
    r => {
      if (r.path === 'status')
        return {
          json: {
            health: { available: true },
            readiness: { available: true, value: { state: recovering ? 'RECOVERING' : 'READY', ready: !recovering } },
          },
        };
      if (r.path === 'works' && recovering)
        return { json: { works: [{ id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: 'starting' }] } };
    },
    false,
    true,
    async page => {
      try {
        await expect(page.locator('.core-startup-page')).toContainText('Core is starting');
        for (const hash of ['#/app/work-1/counter/8000', '#/works', '#/work/work-1']) {
          await page.evaluate(value => {
            location.hash = value;
          }, hash);
          await expect(page.locator('.core-startup-page')).toBeVisible();
        }
        await expect(button(page, 'new-work')).toHaveCount(0);
        await expect(button(page, 'work-menu')).toHaveCount(0);
        const result = await api(
          page,
          "try { await adapter.lifecycle('work-1','retry'); return 'submitted'; } catch(e) { return e.code; }",
        );
        assert.equal(result, 'CORE_NOT_READY');
      } finally {
        recovering = false;
      }
    },
  );
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible({ timeout: 10000 });
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('a recovered Work opens during default preparation while new default Work remains blocked', async t => {
  const { page, requests } = await fixture(t, r =>
    r.path === 'status'
      ? { json: { health: { available: true }, readiness: { available: true, value: { state: 'RECOVERING', ready: false } } } }
      : undefined,
  );
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
  await expect(page.locator('.core-startup-page')).toHaveCount(0);
  assert.ok(requests.some(r => r.path === 'works/work-1/sessions' && r.method === 'GET'));
  const result = await api(
    page,
    "try { await adapter.createWork('new default',{}); return 'submitted'; } catch(e) { return e.code; }",
  );
  assert.equal(result, 'CORE_NOT_READY');
  assert.equal(requests.filter(r => r.path === 'works' && r.method === 'POST').length, 0);
});

test('recovery banner account dropdown keeps its own focus anchor and blocks unsafe actions', requiresNavigation('Chat'), async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openSharedChat(page);
  await page.locator('#composer').fill('recovery draft');
  await api(
    page,
    "Object.defineProperty(adapter,'coreGate',{configurable:true,get:()=>({blocked:true,phase:'paused'})}); window.dispatchEvent(new Event('resize')); ",
  );
  const trigger = page.locator('#recovery-account-command-mount [data-action=account]');
  await expect(trigger).toBeVisible();
  await trigger.focus();
  await page.keyboard.press('Enter');
  const menu = page.locator('[data-menu-scope=global-account]');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await menu.locator('[data-action=about-piwork]').click();
  await expect(page.locator('#modal')).toBeVisible();
  await button(page, 'close-modal').click();
  await expect(trigger).toBeFocused();
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
  await api(page, "delete adapter.coreGate; window.dispatchEvent(new Event('resize'));");
  await expect(page.locator('#composer')).toHaveValue('recovery draft');
});

test('default recovery preserves an already verified Work composer without pausing it', requiresNavigation('Chat'), async t => {
  let recovering = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'status')
      return {
        json: {
          health: { available: true },
          readiness: { available: true, value: { state: recovering ? 'RECOVERING' : 'READY', ready: !recovering } },
        },
      };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('draft kept across Core recovery');
  await page.locator('#composer').evaluate(el => ((window as any).__preservedComposer = el));
  recovering = true;
  await api(page, 'await adapter.checkConnection();');
  await expect(page.locator('#core-recovery-banner')).toHaveCount(0);
  assert(await page.locator('#composer').evaluate(el => el.closest('[inert]') === null));
  assert(await page.locator('#composer').evaluate(el => el === (window as any).__preservedComposer));
  assert.equal(await page.locator('#composer').inputValue(), 'draft kept across Core recovery');
  recovering = false;
  await api(page, 'await adapter.checkConnection();');
  await expect(page.locator('#core-recovery-banner')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('draft kept across Core recovery');
  assert(await page.locator('#composer').evaluate(el => el === (window as any).__preservedComposer));
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('About opens from Work without leaving its Session or replacing Service input', requiresNavigation('Chat'), async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/services')) return { json: { services: [{
      serviceId: 'notes', name: 'Notes', enabled: true, observedState: 'ready',
      access: { hostname: 'notes.work', ports: [{ port: 8000, name: 'http', url: 'http://notes.work:8000' }] },
    }] } };
    if (r.path === 'service-entries') return { json: {
      entryId: 'entry-notes', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'allowed',
    } };
    if (r.path === 'service-entries/entry-notes') return { json: { embed: 'allowed' } };
    if (r.path === 'about' || r.path === 'core-about') return { json: {
      aboutApiVersion: 1, build: { program: r.path, version: 'fixture-v1', commit: 'fixture', os: 'linux', architecture: 'amd64' },
    } };
  });
  await openSharedChat(page);
  const composer = page.locator('#composer');
  await composer.fill('unsent draft');
  const session = await composer.getAttribute('data-draft-key');
  assert.ok(session);
  const frame = page.locator('iframe[data-service-key]');
  await expect(frame).toBeVisible();
  const original = await frame.evaluateHandle((el: HTMLIFrameElement) => {
    const doc = el.contentDocument!;
    doc.body.append(doc.createElement('textarea'));
    return doc;
  });
  const notes = frame.contentFrame().locator('textarea');
  await notes.fill('unsaved notes');
  const start = requests.length;
  const url = page.url();
  for (const width of [1440, 360]) {
    if (width === 360) {
      await setNarrowViewport(page, width, 720);
      await openSidebar(page);
    }
    const trigger = page.locator('#desktop-sidebar [data-action="account"]');
    await trigger.press('Enter');
    await page.getByRole('menuitem', { name: 'About Piwork', exact: true }).press('Enter');
    await expect(page.locator('#modal')).toContainText('fixture-v1');
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    assert.equal(page.url(), url);
    await expect(composer).toHaveAttribute('data-draft-key', session);
    await expect(composer).toHaveValue('unsent draft');
    assert.ok(await frame.evaluate((el: HTMLIFrameElement, doc) => el.contentDocument === doc, original));
    await expect(notes).toHaveValue('unsaved notes');
  }
  assert.deepEqual(requests.slice(start).filter(r => r.method !== 'GET').map(r => r.path), []);
});

test('default recovery keeps a verified Service iframe active without remounting', async t => {
  let recovering = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'status')
      return {
        json: {
          health: { available: true },
          readiness: { available: true, value: { state: recovering ? 'RECOVERING' : 'READY', ready: !recovering } },
        },
      };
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
      return {
        json: { entryId: 'core-continuity-entry', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'unknown' },
      };
    if (r.path === 'service-entries/core-continuity-entry') return { json: { embed: 'unknown' } };
  });
  await expect(page.locator('iframe')).toHaveCount(1);
  await page.locator('iframe').evaluate(el => ((window as any).__coreRecoveryFrame = el));
  const writes = requests.filter(r => r.method !== 'GET').length;
  recovering = true;
  await api(page, 'await adapter.checkConnection();');
  await expect(page.locator('#core-recovery-banner')).toHaveCount(0);
  assert(await page.locator('iframe').evaluate(el => el === (window as any).__coreRecoveryFrame && !el.closest('[inert]')));
  recovering = false;
  await api(page, 'await adapter.checkConnection();');
  await expect(page.locator('#core-recovery-banner')).toHaveCount(0);
  assert(await page.locator('iframe').evaluate(el => el === (window as any).__coreRecoveryFrame));
  assert.equal(requests.filter(r => r.method === 'POST' && /works\/.+\/(start|retry|stop)$/.test(r.path)).length, 0);
  assert(requests.filter(r => r.method !== 'GET').length >= writes);
});

for (const revocation of [
  'stopped',
  'deleted',
  'work-denied',
  'service-stopped',
  'service-failed',
  'service-disabled',
  'service-denied',
  'service-removed',
])
  test(`WARN-1 Core recovery revokes ${revocation} iframe without discarding the composer`, async t => {
    let recovering = false,
      revoked = false;
    const { page, requests } = await fixture(t, r => {
      if (r.path === 'status')
        return {
          json: {
            health: { available: true },
            readiness: { available: true, value: { state: recovering ? 'RECOVERING' : 'READY', ready: !recovering } },
          },
        };
      if (r.path === 'works/work-1' && revoked) {
        if (revocation === 'work-denied') return { status: 403, json: { code: 'FORBIDDEN' } };
        if (['stopped', 'deleted'].includes(revocation))
          return { json: { id: 'work-1', name: 'Recovery Work', desiredState: revocation, observedState: revocation } };
      }
      if (r.path.endsWith('/services')) {
        if (revoked && revocation === 'service-denied') return { status: 403, json: { code: 'FORBIDDEN' } };
        return {
          json: {
            services:
              revoked && revocation === 'service-removed'
                ? []
                : [
                    {
                      serviceId: 'counter',
                      name: 'Counter',
                      enabled: !(revoked && revocation === 'service-disabled'),
                      observedState:
                        revoked && revocation === 'service-stopped'
                          ? 'stopped'
                          : revoked && revocation === 'service-failed'
                            ? 'failed'
                            : 'ready',
                      access: {
                        hostname: 'counter.w-one.work',
                        ports: [{ port: 8000, url: 'http://counter.w-one.work:8000', name: 'http' }],
                      },
                    },
                  ],
          },
        };
      }
      if (r.path === 'service-entries')
        return {
          json: { entryId: 'warn-retained-entry', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'unknown' },
        };
      if (r.path === 'service-entries/warn-retained-entry') return { json: { embed: 'unknown' } };
    });
    await expect(page.locator('iframe')).toHaveCount(1);
    await page.locator('#composer').fill('draft survives runtime revocation');
    const composer = await page.locator('#composer').elementHandle();
    recovering = true;
    await api(page, 'await adapter.checkConnection();');
    await expect(page.locator('#core-recovery-banner')).toHaveCount(0);
    revoked = true;
    await api(
      page,
      revocation.startsWith('service-')
        ? "await adapter.loadServices('work-1').catch(()=>{});"
        : "await adapter.refreshWorkStatus('work-1',true).catch(()=>{});",
    );
    await expect(page.locator('iframe')).toHaveCount(0);
    assert(await composer!.evaluate(el => el.isConnected));
    await expect(page.locator('#composer')).toHaveValue('draft survives runtime revocation');
    assert.equal(requests.filter(r => r.method === 'POST' && /works\/.+\/(start|retry|stop)$/.test(r.path)).length, 0);
  });

for (const entry of ['login', 'logout', 'switch'] as const)
  test(`D01 ${entry} first paint uses current identity and does not claim remote revocation`, requiresNavigation(entry !== 'login' && 'Works'), async t => {
    const gate = deferred();
    t.after(async () => gate.resolve());
    let armed = false;
    const endpoint = entry === 'login' ? 'login' : entry === 'logout' ? 'logout' : 'connection';
    const { page, requests } = await fixture(
      t,
      async r => {
        if (armed && r.path === endpoint) {
          await gate.promise;
          if (entry === 'logout')
            return {
              json: {
                view: { state: 'signed-out', generation: 2, csrf: 'local-session-csrf', coreUrl: 'http://core.test' },
                remoteRevocationConfirmed: false,
              },
            };
        }
      },
      entry === 'login',
    );
    if (entry === 'login') {
      await page.locator('#auth-account').fill('owner');
      await page.locator('#auth-password').fill('test-password');
    } else {
      await backToWorks(page);
      await button(page, 'account').click();
      if (entry === 'switch') {
        await button(page, 'switch-core').click();
        await page.locator('#auth-core').fill('http://new-core.test');
      }
    }
    armed = true;
    const trigger = entry === 'login' ? 'sign-in' : entry === 'logout' ? 'sign-out' : 'confirm-switch-core';
    await button(page, trigger).click();
    await expect(button(page, trigger).locator('[role="status"]')).toContainText(
      entry === 'login' ? 'Signing in' : entry === 'logout' ? 'Signing out' : 'Switching Core',
    );
    await expect(button(page, trigger)).toBeDisabled();
    gate.resolve();
    if (entry === 'logout') {
      const warning = page
        .locator('.notice-host .notice-warning')
        .filter({ hasText: 'Remote revocation could not be confirmed' });
      await expect(warning).toHaveCount(1);
      await expect(warning).toContainText('Local identity and saved credential cleared.');
    } else await expect(page.locator('[data-action-status][aria-busy="true"]')).toHaveCount(0);
    assert.equal(requests.filter(r => r.path === endpoint && r.method !== 'GET').length, 1);
  });

test('unconfirmed session uses a neutral startup shell until its real state arrives', async t => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  try {
    await fixture(
      t,
      async r => {
        if (r.path === 'session') await gate;
      },
      true,
      true,
      async page => {
        await expect(page.locator('.startup-screen')).toContainText('Opening Piwork');
        await expect(page.getByRole('heading', { name: 'Connect to your Core' })).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Works', exact: true })).toHaveCount(0);
        release();
      },
    );
  } finally {
    release();
  }
});

test('default Core saving stays in its button without moving the sign-in fields', async t => {
  const { page } = await fixture(t, () => undefined, true);
  await api(page, "Object.assign(adapter.preferences,{phase:'idle',reading:false,error:'',notice:''}); adapter.emit()");
  const save = button(page, 'save-default-core'),
    account = page.locator('#auth-account');
  const before = await save.boundingBox(),
    accountBefore = await account.boundingBox();
  await api(page, "Object.assign(adapter.preferences,{phase:'saving',reading:false,error:'',notice:''}); adapter.emit()");
  await expect(save).toHaveAttribute('aria-busy', 'true');
  await expect(save.locator('.pending-dots')).toHaveCount(1);
  assert.deepEqual(await save.boundingBox(), before);
  assert.deepEqual(await account.boundingBox(), accountBefore);
  await api(page, "Object.assign(adapter.preferences,{phase:'idle',reading:false}); adapter.emit()");
  assert.deepEqual(await save.boundingBox(), before);
  assert.deepEqual(await account.boundingBox(), accountBefore);
});

test('Core check retains the Works connection trigger geometry during a delayed read', requiresNavigation('Works'), async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let armed = false;
  const { page } = await fixture(t, async r => {
    if (armed && r.path === 'status') await gate.promise;
  });
  await backToWorks(page);
  const connection = button(page, 'connection');
  const before = await connection.boundingBox();
  await connection.click();
  armed = true;
  await button(page, 'check-connection').click();
  await expect(connection).toHaveAttribute('aria-busy', 'true');
  assert.deepEqual(await connection.boundingBox(), before);
  gate.resolve();
  await expect(connection).not.toHaveAttribute('aria-busy', 'true');
  assert.deepEqual(await connection.boundingBox(), before);
});

test('standalone account menu retains Core and browser controls without hosted management links', requiresNavigation('Works'), async t => {
  const { page } = await fixture(t, () => undefined);
  await backToWorks(page);
  await button(page, 'account').click();
  const menu = page.getByRole('menu');
  for (const name of ['About Piwork', 'Switch Core', 'Sign out'])
    await expect(menu.getByRole('menuitem', { name, exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Known operations', exact: true })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Reset browser access', exact: true })).toHaveCount(0);
  for (const name of ['Administration', 'Quick setup'])
    await expect(menu.getByRole('menuitem', { name, exact: true })).toHaveCount(0);
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: 'Sign out', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(button(page, 'account')).toBeFocused();
});

for (const hosted of [false, true])
  for (const role of ['user', 'admin'])
    test(`DWUI-OPREC-001 ${hosted ? 'hosted' : 'standalone'} ${role} account has no global tasks entry`, requiresNavigation('Works'), async t => {
      const { page } = await fixture(t, () => undefined);
      await api(page, `adapter.hosted=${hosted}; adapter.state.core.role=${JSON.stringify(role)}; adapter.emit()`);
      await backToWorks(page);
      await button(page, 'account').click();
      const menu = page.getByRole('menu');
      await expect(menu.getByRole('menuitem', { name: 'Export logs', exact: true })).toHaveCount(role === 'admin' ? 1 : 0);
      await expect(menu.getByRole('menuitem', { name: 'Known operations', exact: true })).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: 'About Piwork', exact: true })).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: 'Sign out', exact: true })).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: 'Administration', exact: true })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Core settings', exact: true })).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: 'Settings', exact: true })).toHaveCount(hosted && role === 'admin' ? 1 : 0);
      await expect(menu.getByRole('menuitem', { name: 'Switch Core', exact: true })).toHaveCount(hosted ? 0 : 1);
    });

for (const width of [1920, 360])
  test(`Work Header keeps its check label visible during a pending read at ${width}px`, async t => {
    const gate = deferred();
    t.after(async () => gate.resolve());
    let armed = false;
    const raw = { id: 'work-1', name: 'Recovery Work', observedState: 'unknown', desiredState: 'running' };
    const { page, requests } = await fixture(
      t,
      async r => {
        if (r.path === 'works') return { json: { works: [raw] } };
        if (r.path === 'works/work-1') {
          if (armed) await gate.promise;
          return { json: raw };
        }
      },
      false,
      false,
    );
    await page.setViewportSize({ width, height: 900 });
    const control = page.locator('.work-header [data-action="check-work"]').first();
    await expect(control).toBeVisible();
    const before = await control.boundingBox();
    armed = true;
    await control.click();
    await expect(control).toHaveAttribute('aria-busy', 'true');
    await expect(control).toBeDisabled();
    await expect(control.locator('.action-pending-label')).toContainText('Check status');
    assert.equal(await control.locator('.action-pending-label').evaluate(node => getComputedStyle(node).opacity), '1');
    await expect(control.locator('.pending-dots')).toBeHidden();
    assert.deepEqual(await control.boundingBox(), before);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await mkdir('dist/work-header-warn', { recursive: true });
    await page.screenshot({ path: `dist/work-header-warn/check-pending-${width}.png` });
    const reads = requests.filter(r => r.path === 'works/work-1').length;
    await control.evaluate(node => (node as HTMLButtonElement).click());
    assert.equal(requests.filter(r => r.path === 'works/work-1').length, reads);
    gate.resolve();
    await expect(control).toBeEnabled();
  });
