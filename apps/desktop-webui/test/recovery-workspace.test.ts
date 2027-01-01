import test from 'node:test';
import { expect } from '@playwright/test';
import { requiresNavigation, openWorkTab } from './work-navigation.js';
import {
  mtime1,
  fixture,
  button,
  listing,
  focusFixture,
  api,
  openResponseSettings,
  chatModels,
  openFullscreenOptions,
  base,
} from './recovery-fixture.js';
import assert from 'node:assert/strict';

test('Files unavailable Service focus remains transparent while Chat focus remains available', requiresNavigation('Files'), async t => {
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/services')) return { json: { services: [] } };
    return focusFixture(r);
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    await openWorkTab(page, 'Files');
    const focus = button(page, 'service-focus');
    await expect(focus).toBeDisabled();
    await expect(button(page, 'focus-chat')).toBeEnabled();
    const style = () => focus.evaluate(el => {
      const s = getComputedStyle(el);
      return [s.backgroundColor, s.borderTopWidth, getComputedStyle(el, '::before').backgroundColor];
    });
    assert.deepEqual(await style(), ['rgba(0, 0, 0, 0)', '0px', 'rgba(0, 0, 0, 0)']);
    await focus.hover({ force: true });
    await page.mouse.down();
    assert.deepEqual(await style(), ['rgba(0, 0, 0, 0)', '0px', 'rgba(0, 0, 0, 0)']);
    await page.mouse.up();
    await expect(page.locator('#app')).not.toHaveClass(/service-focused/);
    if (!attempt) await page.reload();
  }
});

test('Work, Agent and Files menus retain only their real open state', requiresNavigation('Files'), async t => {
  const { page } = await fixture(t, focusFixture);
  await openWorkTab(page, 'Files');
  for (const selector of ['#work-command-header-work-1 [data-action="work-menu"]', '#agent-command-mount [data-action="agent-menu"]', '#file-add-trigger']) {
    const trigger = page.locator(selector);
    await expect(trigger).toBeVisible();
    const background = () => trigger.evaluate(el => getComputedStyle(el, '::before').backgroundColor);
    await page.mouse.move(1, 1);
    const closed = await background();
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.mouse.move(1, 1);
    await expect.poll(background, { message: selector }).not.toBe(closed);
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    await expect.poll(background, { message: selector }).toBe(closed);
  }
});

test('expanded panels stay visually neutral while the selected Files tab remains selected', requiresNavigation('Files'), async t => {
  const { page } = await fixture(t, focusFixture);
  await openWorkTab(page, 'Files');
  const sidebar = page.locator('[data-shell-toggle]:visible').first();
  const chat = button(page, 'toggle-workspace-chat');
  const editor = button(page, 'toggle-composer-editor');
  await expect(sidebar).toHaveAttribute('aria-expanded', 'true');
  await expect(chat).toHaveAttribute('aria-expanded', 'true');
  await editor.click();
  await expect(editor).toHaveAttribute('aria-expanded', 'true');
  await page.mouse.move(1, 1);
  await page.waitForTimeout(180);
  for (const control of [sidebar, chat, editor]) {
    assert.deepEqual(await control.evaluate(el => [getComputedStyle(el).backgroundColor, getComputedStyle(el, '::before').backgroundColor]), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
  }
  await expect(button(page, 'tab-Files')).toHaveClass(/active/);
  await expect(button(page, 'tab-Services')).not.toHaveClass(/active/);
});

test('UX revision late Work defaults retain a chosen Service and focused Files draft', requiresNavigation('Files', 'Services'), async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const { page } = await fixture(
    t,
    async r => {
      if (r.path.endsWith('/configuration')) await gate;
      if (r.path.startsWith('/_desktop/files/'))
        return r.method === 'PROPFIND'
          ? { status: 207, body: listing('original file', mtime1), headers: { 'Content-Type': 'application/xml' } }
          : { body: 'original file', headers: { 'Last-Modified': mtime1 } };
      return focusFixture(r);
    },
    false,
    false,
  );
  await page.locator('#service-select').click();
  await page.locator('[data-action=select-service][data-id=service-b]').click();
  await openWorkTab(page, 'Files');
  await button(page, 'open-file').click();
  await page.locator('#file-editor').fill('edit made before Work finished opening');
  await button(page, 'focus-chat').click();
  release();
  await expect(page.locator('#response-settings-trigger')).toBeEnabled();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  await button(page, 'restore-layout').click();
  await expect(button(page, 'tab-Files')).toHaveClass(/active/);
  await expect(page.locator('#file-editor')).toHaveValue('edit made before Work finished opening');
  await page.locator('#file-editor').fill('original file');
  await openWorkTab(page, 'Services');
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-b');
});

test('UX revision Focus chat restores its prior layout or directly exits without reloading any ancestor', async t => {
  const { page, requests } = await fixture(t, focusFixture);
  await expect(page.locator('iframe')).toBeVisible();
  await page.frameLocator('iframe').getByLabel('Application draft').fill('unsaved application');
  await page.locator('#composer').fill('unsaved chat');
  const messages = Array.from({ length: 35 }, (_, i) => ({
    id: `focus-prose-${i}`,
    role: 'assistant',
    text: `Paragraph ${i} ${'Saved conversation. '.repeat(18)}`,
  }));
  messages.splice(10, 0, {
    id: 'focus-activity',
    runId: 'focus-run',
    role: 'assistant',
    text: '',
    tool: { id: 'focus-tool', name: 'read', status: 'Completed', content: 'saved tool result' },
  } as any);
  await api(
    page,
    `adapter.getWork('work-1').sessions[0].messages=${JSON.stringify(messages)};await adapter.loadModels('work-1');`,
  );
  await page.locator('.activity summary').first().click();
  await page.locator('#messages').evaluate(node => {
    node.scrollTop = node.scrollHeight / 2;
    node.dispatchEvent(new Event('scroll'));
  });
  await page.waitForTimeout(30);
  await page.evaluate(() => {
    const frame = document.querySelector('iframe')!;
    const ancestors: Node[] = [];
    for (let node: Node | null = frame; node; node = node.parentNode) ancestors.push(node);
    (window as any).focusOriginal = {
      frame,
      ancestors,
      composer: document.querySelector('#composer'),
      messages: document.querySelector('#messages'),
      loads: 0,
    };
    frame.addEventListener('load', () => {
      (window as any).focusOriginal.loads++;
    });
  });
  const anchor = await page.locator('#messages').evaluate(node => {
    const top = node.getBoundingClientRect().top;
    const first = [...node.querySelectorAll<HTMLElement>('[data-message-key]')].find(
      item => item.getBoundingClientRect().bottom > top,
    )!;
    return { key: first.dataset.messageKey, offset: first.getBoundingClientRect().top - top };
  });
  const entries = requests.filter(r => r.path === 'service-entries').length,
    mutations = requests.filter(r => ['POST', 'PATCH', 'PUT', 'DELETE'].includes(r.method)).length;
  const assertKept = async () => {
    assert.equal(
      await page.evaluate(() => {
        const saved = (window as any).focusOriginal;
        let node: Node | null = document.querySelector('iframe');
        return (
          saved.ancestors.every((ancestor: Node) => {
            const same = node === ancestor;
            node = node?.parentNode ?? null;
            return same;
          }) &&
          document.querySelector('#composer') === saved.composer &&
          document.querySelector('#messages') === saved.messages &&
          saved.loads === 0
        );
      }),
      true,
    );
    await expect(page.frameLocator('iframe').getByLabel('Application draft')).toHaveValue('unsaved application');
    await expect(page.locator('#composer')).toHaveValue('unsaved chat');
    assert.equal(await page.locator('.activity').evaluate((node: HTMLDetailsElement) => node.open), true);
    assert.equal(requests.filter(r => r.path === 'service-entries').length, entries);
    assert.equal(requests.filter(r => ['POST', 'PATCH', 'PUT', 'DELETE'].includes(r.method)).length, mutations);
  };
  await button(page, 'service-focus').click();
  await button(page, 'focus-chat').click();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  await expect(button(page, 'restore-layout')).toBeVisible();
  await expect(button(page, 'restore-layout')).toBeVisible();
  await expect(page.locator('iframe')).toBeHidden();
  await assertKept();
  await button(page, 'agent-menu').click();
  await expect(page.getByRole('menuitem', { name: 'Restore layout', exact: true })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Focus chat', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await expect(page.locator('#modal')).toHaveCount(0);
  await button(page, 'restore-layout').click();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'service-chat');
  await assertKept();
  const offset = await page.locator('#messages').evaluate((node, key) => {
    const item = [...node.querySelectorAll<HTMLElement>('[data-message-key]')].find(item => item.dataset.messageKey === key)!;
    return item.getBoundingClientRect().top - node.getBoundingClientRect().top;
  }, anchor.key);
  assert.ok(Math.abs(offset - anchor.offset) < 2, `Layout moved reading anchor ${offset - anchor.offset}px`);
  await button(page, 'exit-service-focus').click();
  await expect(page.locator('.work-header')).toBeVisible();
  await assertKept();
  await button(page, 'service-focus').click();
  await button(page, 'focus-chat').click();
  await button(page, 'restore-layout').click();
  await button(page, 'exit-service-focus').click();

  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'workspace');
  await expect(page.locator('.work-header')).toBeVisible();
  await assertKept();
  await button(page, 'service-focus').click();
  await button(page, 'focus-toggle-chat').click();
  await button(page, 'focus-toggle-chat').click();
  await button(page, 'focus-chat').click();

  await button(page, 'restore-layout').click();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'service-chat');
  await button(page, 'focus-toggle-chat').click();
  await expect(page.locator('#composer')).toBeHidden();

  await button(page, 'exit-service-focus').click();
  await assertKept();
});

test('UX revision Files and ordinary Chat remain distinct from Focus chat and preserve explicit selections', requiresNavigation('Files', 'Services'), async t => {
  const { page } = await fixture(t, r => {
    if (r.path.startsWith('/_desktop/files/'))
      return r.method === 'PROPFIND'
        ? { status: 207, body: listing('original file', mtime1), headers: { 'Content-Type': 'application/xml' } }
        : { body: 'original file', headers: { 'Last-Modified': mtime1 } };
    if (r.path.endsWith('/sessions')) return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    if (r.path.endsWith('/sessions/session-2/history'))
      return {
        json: {
          session: { sessionId: 'session-2', workId: 'work-1', modelPreference: null, source: { kind: 'chat' } },
          messages: [{ role: 'user', text: 'Other saved conversation' }],
          runs: [],
        },
      };
    return focusFixture(r);
  });
  await openWorkTab(page, 'Files');
  await button(page, 'open-file').click();
  await page.locator('#file-editor').fill('unsaved file edit');
  await page.evaluate(() => {
    (window as any).originalFileEditor = document.querySelector('#file-editor');
  });
  await button(page, 'focus-chat').click();
  await expect(page.locator('#file-editor')).toBeHidden();
  await button(page, 'restore-layout').click();
  await expect(page.locator('#file-editor')).toHaveValue('unsaved file edit');
  assert.equal(await page.evaluate(() => document.querySelector('#file-editor') === (window as any).originalFileEditor), true);
  await page.locator('#file-editor').fill('original file');
  await expect(page.locator('#composer')).toBeVisible();
  await button(page, 'focus-chat').click();
  await button(page, 'restore-layout').click();
  await expect(page.locator('#composer')).toBeVisible();
  await expect(button(page, 'tab-Files')).toHaveClass(/active/);
  await openWorkTab(page, 'Services');
  await button(page, 'service-focus').click();
  await page.locator('#service-select').click();
  await page.locator('[data-action=select-service][data-id=service-b]').click();
  await button(page, 'sessions').click();
  await page.locator('[data-action=select-session][data-id=session-2]').click();
  await button(page, 'focus-chat').click();
  await button(page, 'restore-layout').click();
  await button(page, 'exit-service-focus').click();

  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'service-b');
  assert.equal(
    await api(page, "return adapter.getWork('work-1').sessions.find(s=>s.id==='session-2').messages[0].text"),
    'Other saved conversation',
  );
  await expect(page.locator('.session-identity')).toContainText('Other saved conversation');
});

test('UX revision Focus icons use their toolbar roles and Escape closes exactly one level', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    return focusFixture(r);
  });
  await expect(page.locator('#response-settings-trigger')).toBeEnabled();
  const shape = async (action: string) =>
    button(page, action).evaluate(node => {
      const box = node.getBoundingClientRect(),
        css = getComputedStyle(node);
      return { width: box.width, height: box.height, borderRadius: css.borderRadius, padding: css.padding };
    });
  assert.deepEqual(await shape('service-focus'), await shape('copy-local'));
  assert.deepEqual(await shape('service-focus'), await shape('open-app'));
  await expect(button(page, 'service-focus')).toHaveClass(/icon-button quiet/);
  await expect(button(page, 'service-focus')).toHaveAttribute('data-ui-tip', 'Focus');
  await expect(button(page, 'service-focus')).toHaveAttribute('aria-label', 'Focus');
  await button(page, 'service-focus').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'focus-toggle-chat')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'focus-chat').click();
  for (const action of ['restore-layout']) {
    const size = await shape(action);
    assert.ok(size.width >= 31 && size.height >= 31);
    await expect(button(page, action)).toHaveClass(/icon-button quiet/);
    await expect(button(page, action).locator('svg')).toHaveCount(1);
    assert.equal(await button(page, action).getAttribute('data-ui-tip'), await button(page, action).getAttribute('aria-label'));
    await expect(button(page, action)).not.toHaveAttribute('title', /.+/);
  }
  await expect(page.locator('.agent-header [data-action=service-fullscreen]')).toHaveCount(0);
  await openResponseSettings(page, 'thinking');
  await page.keyboard.press('Escape');
  await expect(page.locator('#thinking-settings-trigger')).toBeFocused();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
  await page.locator('#composer').fill('/mo');
  await expect(page.locator('.command-palette')).toBeVisible();
  await page.locator('#composer').press('Escape');
  await expect(page.locator('.command-palette')).toHaveCount(0);
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'service-chat');
  await expect(button(page, 'focus-chat')).toBeFocused();
  await page.setViewportSize({ width: 1080, height: 800 });
  await expect(button(page, 'focus-chat')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'workspace');
  await expect(button(page, 'service-focus')).toBeFocused();
  await button(page, 'service-focus').click();
  await button(page, 'focus-toggle-chat').click();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'service-only');
  await expect(page.locator('#composer')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'workspace');
  await expect(button(page, 'service-focus')).toBeFocused();
});

test('UX revision fullscreen failures keep Chat exits and browser exit preserves the Focus layout', async t => {
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    return focusFixture(r);
  });
  await expect(page.locator('iframe')).toBeVisible();
  await page.frameLocator('iframe').getByLabel('Application draft').fill('retained across fullscreen menus');
  await page.evaluate(() => {
    const frame = document.querySelector('iframe')!;
    (window as any).fullscreenFrame = frame;
    (window as any).fullscreenDocument = frame.contentDocument;
    (window as any).fullscreenAncestors = [];
    for (let node: Element | null = frame; node; node = node.parentElement) (window as any).fullscreenAncestors.push(node);
  });
  await button(page, 'service-focus').click();
  await button(page, 'focus-chat').click();
  await page.evaluate(() => {
    const root = document.querySelector('#app')!;
    (window as any).nativeFullscreen = root.requestFullscreen;
    Object.defineProperty(root, 'requestFullscreen', { configurable: true, value: () => Promise.reject(new Error('denied')) });
  });
  await openFullscreenOptions(page);
  await button(page, 'service-fullscreen').click();
  await expect(page.locator('.agent-panel')).toContainText('Focus remains available');
  await expect(button(page, 'restore-layout')).toBeVisible();
  await expect(page.locator('.agent-header [data-action=exit-service-focus]')).toHaveCount(0);

  await page.evaluate(() => {
    Object.defineProperty(document.querySelector('#app'), 'requestFullscreen', {
      configurable: true,
      value: (window as any).nativeFullscreen,
    });
  });
  await openFullscreenOptions(page);
  await button(page, 'service-fullscreen').click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await openResponseSettings(page, 'model');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#response-settings-trigger')).toBeFocused();
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), true);
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  await page.evaluate(() => document.exitFullscreen());
  await openFullscreenOptions(page);
  await expect(button(page, 'service-fullscreen')).toHaveAccessibleName('Browser full screen');
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  await openFullscreenOptions(page);
  await button(page, 'service-fullscreen').click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.evaluate(() => {
    (window as any).nativeExit = document.exitFullscreen;
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: () => Promise.reject(new Error('denied')) });
  });
  await openFullscreenOptions(page);
  await button(page, 'service-fullscreen').click();
  await expect(page.locator('.agent-panel')).toContainText('Full screen could not be closed');

  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), true);
  await page.evaluate(() => {
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: (window as any).nativeExit });
  });
  await openFullscreenOptions(page);
  await expect
    .poll(() => button(page, 'service-fullscreen').evaluate(node => document.fullscreenElement?.contains(node)))
    .toBe(true);
  await button(page, 'service-fullscreen').click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  assert.equal(
    await page.evaluate(() => {
      const frame = document.querySelector('iframe')!;
      return (
        frame === (window as any).fullscreenFrame &&
        frame.contentDocument === (window as any).fullscreenDocument &&
        (window as any).fullscreenAncestors.every((node: Element) => node.isConnected)
      );
    }),
    true,
  );
  await expect(page.frameLocator('iframe').getByLabel('Application draft')).toHaveValue('retained across fullscreen menus');

  await button(page, 'restore-layout').click();
  await button(page, 'exit-service-focus').click();

  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'workspace');
});

test('UX revision cross-origin keys and lost preview or Work qualification always retain an exit', async t => {
  let stopped = false,
    denied = false;
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1' && stopped)
      return { json: { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' } };
    if (r.path === 'service-entries')
      return {
        json: { entryId: 'entry-focus', origin: 'http://frame.work.test', entryUrl: 'http://frame.work.test/', embed: 'allowed' },
      };
    if (r.path === 'service-entries/entry-focus') return { json: { embed: denied ? 'denied' : 'allowed' } };
    return focusFixture(r);
  });
  await page.route('http://frame.work.test/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<input aria-label="Cross origin draft">' }),
  );
  // Explicitly reload the fixture document after installing its cross-origin route.
  await page.locator('iframe').evaluate((frame: HTMLIFrameElement) => (frame.src = 'http://frame.work.test/'));
  await page.frameLocator('iframe').getByLabel('Cross origin draft').fill('retained across layout');
  await button(page, 'service-focus').click();
  await page.frameLocator('iframe').getByLabel('Cross origin draft').press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'service-chat');
  await expect(button(page, 'exit-service-focus')).toBeVisible();
  denied = true;
  await api(page, "await adapter.serviceFrameLoaded('work-1','service-a',80);");
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(button(page, 'exit-service-focus')).toBeVisible();
  await button(page, 'focus-chat').click();
  stopped = true;
  await api(page, "await adapter.refreshWorkStatus('work-1');");
  await expect(page.locator('.focus-unavailable')).toBeVisible();
  await expect(button(page, 'exit-service-focus')).toBeVisible();
  await button(page, 'exit-service-focus').click();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'workspace');
  await expect(page.locator('.work-header')).toBeVisible();
});

test('UX revision standalone Service Focus never reads Chat settings or creates a conversation', async t => {
  let stopped = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1' && stopped)
      return { json: { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' } };
    return focusFixture(r);
  });
  await expect(page.locator('iframe')).toBeVisible();
  const before = requests.length;
  await page.goto(base + '/#/app/work-1/service-a/80');
  await expect(page.locator('.standalone-app')).toBeVisible();
  await button(page, 'service-focus').click();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'service-only');
  assert.equal(await page.locator('#composer').count(), 0);
  assert.equal(await button(page, 'focus-toggle-chat').count(), 0);
  await button(page, 'exit-service-focus').click();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'workspace');
  stopped = true;
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  stopped = false;
  await api(page, "await adapter.refreshVisibleWork('work-1');");
  await expect(page.locator('iframe')).toBeVisible();
  assert.equal(
    requests.slice(before).filter(r => /\/(sessions|runs|models|chat-models|chat-capabilities|commands)(\/|$)/.test(r.path))
      .length,
    0,
  );
  await page.getByRole('button', { name: 'Back to Work', exact: true }).click();
  await expect(page.locator('.work-header')).toBeVisible();
});

test('UX Focus changes preserve Service document, Chat node, draft and expanded Activity on a compact desktop', requiresNavigation('Services'), async t => {
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'service-a',
              name: 'Tool A',
              enabled: true,
              observedState: 'ready',
              access: { hostname: 'a.w-one.work', ports: [{ port: 80, url: 'http://a.w-one.work', name: 'web' }] },
            },
          ],
        },
      };
    if (r.path === 'service-entries')
      return { json: { entryId: 'entry-a', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'allowed' } };
    if (r.path === 'service-entries/entry-a') return { json: { embed: 'allowed' } };
  });
  await openWorkTab(page, 'Services');
  await expect(page.locator('iframe')).toBeVisible();
  await page.locator('#composer').fill('unsaved draft');
  await api(
    page,
    "adapter.getWork('work-1').sessions[0].messages=[{id:'call-one',runId:'run-one',role:'assistant',text:'',tool:{id:'call-one',name:'read',status:'Completed',content:'result'}}];adapter.subscribe(()=>{});await adapter.loadModels('work-1');",
  );
  await page.locator('.activity summary').first().click();
  await page.evaluate(() => {
    (window as any).originalFrame = document.querySelector('iframe');
    (window as any).originalComposer = document.querySelector('#composer');
    (document.querySelector('iframe')!.contentDocument!.body as HTMLElement).dataset.unsaved = 'same';
  });
  await button(page, 'service-focus').click();
  await button(page, 'focus-toggle-chat').click();
  await expect(page.locator('#composer')).toBeHidden();
  await button(page, 'focus-toggle-chat').click();
  await expect(page.locator('#composer')).toHaveValue('unsaved draft');
  assert.equal(await page.locator('.activity').evaluate((node: HTMLDetailsElement) => node.open), true);
  await page.setViewportSize({ width: 1080, height: 800 });
  await expect(button(page, 'exit-service-focus')).toBeVisible();
  assert.equal(await page.evaluate(() => document.querySelector('iframe') === (window as any).originalFrame), true);
  assert.equal(await page.evaluate(() => document.querySelector('#composer') === (window as any).originalComposer), true);
  assert.equal(
    await page.locator('iframe').evaluate((node: HTMLIFrameElement) => node.contentDocument!.body.dataset.unsaved),
    'same',
  );
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => {
    Object.defineProperty(document.querySelector('#app'), 'requestFullscreen', {
      configurable: true,
      value: () => Promise.reject(new Error('denied')),
    });
  });
  await openFullscreenOptions(page);
  await button(page, 'service-fullscreen').click();
  const notice = page.locator('.fullscreen-error:visible');
  await expect(notice).toContainText('Focus remains available');
  await expect(notice).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'exit-service-focus')).toBeInViewport({ ratio: 1 });
  assert.equal(await page.evaluate(() => document.querySelector('iframe') === (window as any).originalFrame), true);
  await button(page, 'exit-service-focus').click();
  await expect(button(page, 'service-focus')).toBeVisible();
});

test('UX full screen is independent from Focus and browser exit keeps the original frame', requiresNavigation('Services'), async t => {
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'service-a',
              name: 'Tool A',
              enabled: true,
              observedState: 'ready',
              access: { hostname: 'a.w-one.work', ports: [{ port: 80, url: 'http://a.w-one.work', name: 'web' }] },
            },
          ],
        },
      };
    if (r.path === 'service-entries')
      return { json: { entryId: 'entry-a', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'allowed' } };
    if (r.path === 'service-entries/entry-a') return { json: { embed: 'allowed' } };
  });
  await openWorkTab(page, 'Services');
  await expect(page.locator('iframe')).toBeVisible();
  await page.evaluate(() => {
    (window as any).focusFrame = document.querySelector('iframe');
  });
  await button(page, 'service-focus').click();
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), false);
  await openFullscreenOptions(page);
  await button(page, 'service-fullscreen').click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  await expect(button(page, 'exit-service-focus')).toBeVisible();
  assert.equal(await page.evaluate(() => document.querySelector('iframe') === (window as any).focusFrame), true);
  await openFullscreenOptions(page);
  await button(page, 'service-fullscreen').click();
  await button(page, 'exit-service-focus').click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await expect(button(page, 'service-focus')).toBeVisible();
});

test('Focused Chat keeps keyboard focus across desktop resizes until the user hides it', async t => {
  const { page } = await fixture(t, focusFixture);
  await button(page, 'service-focus').click();
  const anchor = button(page, 'focus-chat');
  await anchor.focus();
  await expect(anchor).toBeFocused();
  for (const width of [1440, 1080, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('#workspace-chat')).toBeVisible();
    await expect(anchor).toBeFocused();
    await expect(page.locator('#app')).toHaveAttribute('data-layout', 'service-chat');
  }
  await button(page, 'focus-toggle-chat').click();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'service-only');
  await expect(page.locator('#workspace-chat')).toBeHidden();
});
