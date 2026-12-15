import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { fixture, api, button, deferred } from './feedback-fixture.js';

// Session chooser presentation uses the production renderer with synthetic API responses.
for (const width of [1440, 360])
  test(`Session chooser presentation stays readable at ${width}px`, async t => {
    let stress = false;
    const longTitle = 'release-notes-' + 'verylongunbrokentoken'.repeat(5);
    const { page, requests } = await fixture(t, r => {
      if (/\/sessions\/extra-.*\/history$/.test(r.path))
        return { json: { session: { workId: 'work-1', sessionId: r.path.split('/').at(-2) }, messages: [], runs: [] } };
      if (r.path.endsWith('/sessions') && r.method === 'GET')
        return {
          json: {
            sessions: (stress
              ? [
                  { sessionId: 'session-1', title: 'Release planning' },
                  { sessionId: 'session-2', title: longTitle },
                  ...Array.from({ length: 12 }, (_, i) => ({ sessionId: `extra-${i}`, title: `Conversation ${i + 3}` })),
                ]
              : [{ sessionId: 'session-1', title: 'Release planning' }]
            ).map(session => ({
              ...session,
              titleSource: 'manual',
              titleRevision: 1,
              manualTitleLock: true,
              deletedAt: null,
              autoNameState: 'completed',
            })),
          },
        };
    });
    await page.setViewportSize({ width, height: 900 });
    await button(page, 'sessions').click();
    await expect(page.locator('#modal [role=option]')).toHaveCount(1);
    await expect.poll(() => api(page, `return !!adapter.getWork('work-1').resourceLoading?.agent`)).toBe(false);
    await api(
      page,
      `adapter.getWork('work-1').run = { id: 'run-fixture', sessionId: 'session-1', status: 'running', text: '', cursor: 0 }; adapter.emit();`,
    );
    const selected = page.locator('#modal [aria-selected=true]');
    await expect(selected).toContainText('running');
    const phase = process.env.PIWORK_SESSION_EVIDENCE;
    const output = process.env.PIWORK_SESSION_SCREENSHOTS;
    if (output) {
      await mkdir(output, { recursive: true });
      await page.screenshot({ path: `${output}/sessions-${phase || 'after'}-${width}.png` });
    }
    if (phase !== 'before') {
      await expect(page.locator('#modal')).toHaveClass(/session-picker/);
      await expect(selected).toBeFocused();
      await expect(selected.locator('.session-choice-check')).toHaveCount(1);
      await expect(page.locator('#modal [data-action=close-modal]')).toHaveCount(1);
      await expect(page.locator('#modal .modal-footer')).toHaveCount(0);
      await expect(page.locator('#modal [data-action=new-session]')).not.toHaveClass(/primary/);
      const newButton = page.locator('#modal .modal-head [data-action=new-session]');
      await expect(newButton).toHaveCount(1);
      const newGeometry = await newButton.boundingBox(),
        pickerGeometry = await page.locator('#modal').boundingBox();
      assert.ok(newGeometry && pickerGeometry && newGeometry.width < pickerGeometry.width / 2, 'New is a compact header action');
      const spacing = await page.evaluate(() => {
        const a = document.querySelector('#modal [data-action=new-session]')!.getBoundingClientRect();
        const b = document.querySelector('#modal [role=listbox]')!.getBoundingClientRect();
        return b.top - a.bottom;
      });
      assert.ok(spacing >= 10, `command/list gap ${spacing}`);
    }
    await page.keyboard.press('Escape');
    if (phase !== 'before') await expect(button(page, 'sessions')).toBeFocused();
    stress = true;
    await button(page, 'sessions').click();
    await expect(page.locator('#modal [role=option]')).toHaveCount(14);
    if (output) await page.screenshot({ path: `${output}/sessions-${phase || 'after'}-long-${width}.png` });
    if (phase === 'before') return;
    await expect(page.locator('#modal .session-choice-title').nth(1)).toHaveText(longTitle);
    const geometry = await page.locator('#modal').evaluate(el => {
      const panel = el.getBoundingClientRect(),
        title = el.querySelectorAll('.session-choice-title')[1]!.getBoundingClientRect();
      const body = el.querySelector('.modal-body')!;
      return {
        left: panel.left,
        right: panel.right,
        width: innerWidth,
        titleLeft: title.left,
        titleRight: title.right,
        scrollWidth: body.scrollWidth,
        clientWidth: body.clientWidth,
      };
    });
    assert.ok(geometry.left >= 0 && geometry.right <= width);
    assert.ok(geometry.titleLeft >= geometry.left && geometry.titleRight <= geometry.right);
    assert.ok(geometry.scrollWidth <= geometry.clientWidth, 'long labels must not cause horizontal overflow');
    await page.setViewportSize({ width, height: 480 });
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await page.locator('#modal [role=option]').first().focus();
    await page.keyboard.press('End');
    const last = page.locator('#modal [role=option]').last();
    await expect(last).toBeFocused();
    await expect
      .poll(() =>
        last.evaluate(el => {
          const r = el.getBoundingClientRect(),
            body = el.closest('.modal-body')!.getBoundingClientRect();
          return {
            visible: r.top >= body.top - 1 && r.bottom <= body.bottom + 1,
            top: r.top,
            bottom: r.bottom,
            bodyTop: body.top,
            bodyBottom: body.bottom,
          };
        }),
      )
      .toMatchObject({ visible: true });
    if (output) await page.screenshot({ path: `${output}/sessions-${phase || 'after'}-short-${width}.png` });
    await page.keyboard.press('Enter');
    await expect(page.locator('#modal')).toHaveCount(0);
    await page.locator('#sessions-trigger').click();
    const reopened = page.locator('#modal [aria-selected=true]');
    await expect(reopened).toHaveAttribute('data-id', 'extra-11');
    await expect(reopened).toBeFocused();
    await expect
      .poll(() =>
        reopened.evaluate(el => {
          const r = el.getBoundingClientRect(),
            b = el.closest('.modal-body')!.getBoundingClientRect();
          return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
        }),
      )
      .toBe(true);
    await expect(page.locator('#sessions-trigger')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(page.locator('#sessions-trigger')).toBeFocused();
    await button(page, 'sessions').click();
    await page.keyboard.press('Home');
    await expect(page.locator('#modal [role=option]').first()).toBeFocused();
    await expect(button(page, 'sessions')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect
      .poll(() =>
        page.evaluate(() => ({
          id: document.activeElement?.id,
          tag: document.activeElement?.tagName,
          action: (document.activeElement as HTMLElement)?.dataset.action,
          modal: !!document.querySelector('#modal'),
        })),
      )
      .toEqual({ id: 'sessions-trigger', tag: 'BUTTON', action: 'sessions', modal: false });
    assert.equal(
      requests.filter(r => r.method === 'POST').length,
      0,
      'opening and keyboard navigation never mutate Sessions or Runs',
    );
  });

test('Session chooser delayed options respect focus and reopening', async t => {
  let gate: ReturnType<typeof deferred> | undefined;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions') && r.method === 'GET') {
      if (gate) await gate.promise;
      return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    }
  });
  t.after(async () => gate?.resolve());
  const startDelayed = async () => {
    gate = deferred();
    await api(page, `adapter.getWork('work-1').sessions = []; adapter.emit();`);
    const previous = requests.filter(r => r.path.endsWith('/sessions') && r.method === 'GET').length;
    await button(page, 'sessions').click();
    await expect
      .poll(() => requests.filter(r => r.path.endsWith('/sessions') && r.method === 'GET').length)
      .toBeGreaterThan(previous);
    await expect(button(page, 'new-session')).toBeFocused();
  };
  await startDelayed();
  gate!.resolve();
  await expect(page.locator('#modal [data-id=session-1]')).toBeFocused();
  await page.keyboard.press('Escape');
  await startDelayed();
  await button(page, 'close-modal').focus();
  gate!.resolve();
  await expect(page.locator('#modal [data-id=session-1]')).toBeVisible();
  await expect(button(page, 'close-modal')).toBeFocused();
  await page.keyboard.press('Escape');
  await startDelayed();
  await page.keyboard.press('Escape');
  await page.locator('#composer').focus();
  gate!.resolve();
  await expect(button(page, 'sessions')).toBeEnabled();
  await expect(page.locator('#composer')).toBeFocused();
  await startDelayed();
  gate!.resolve();
  await expect(page.locator('#modal [data-id=session-1]')).toBeFocused();
});

test('Session chooser reopening during a selected history read retains focus and stays open', async t => {
  const history = deferred();
  t.after(async () => history.resolve());
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions') && r.method === 'GET')
      return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    if (r.path.endsWith('/sessions/session-2/history')) {
      await history.promise;
      return { json: { session: { workId: 'work-1', sessionId: 'session-2' }, messages: [], runs: [] } };
    }
  });
  await button(page, 'sessions').click();
  await page.locator('#modal [data-id=session-2]').click();
  await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', /session-2$/);
  await button(page, 'sessions').click();
  const selected = page.locator('#modal [data-id=session-2]');
  await expect(selected).toHaveAttribute('aria-selected', 'true');
  await expect(selected).toBeDisabled();
  await expect(page.locator('#modal [data-id=session-1]')).toBeFocused();
  history.resolve();
  await expect(selected).toBeEnabled();
  await expect(selected).toBeFocused();
  await expect(page.locator('#modal')).toBeVisible();
});

test('Session chooser keyboard switching retains drafts and creating remains single pending action', async t => {
  const create = deferred();
  t.after(async () => create.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions') && r.method === 'POST') {
      await create.promise;
      return { json: { sessionId: 'session-new' } };
    }
    if (r.path.endsWith('/sessions')) return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    if (r.path.endsWith('/sessions/session-2/history') || r.path.endsWith('/sessions/session-new/history'))
      return { json: { session: { workId: 'work-1', sessionId: r.path.split('/').at(-2) }, messages: [], runs: [] } };
  });
  await page.locator('#composer').fill('Keep my session one draft');
  await button(page, 'sessions').click();
  await expect(page.locator('#modal [data-id=session-1]')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#modal [data-id=session-2]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', /session-2$/);
  await expect(page.locator('#composer')).toHaveValue('');
  await button(page, 'sessions').click();
  await expect(page.locator('#modal [data-id=session-2]')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.locator('#modal [data-id=session-1]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', /session-1$/);
  await expect(page.locator('#composer')).toHaveAttribute('data-draft-key', 'work-1:session-1');
  await expect(page.locator('#composer')).toHaveValue('Keep my session one draft');
  await button(page, 'sessions').click();
  await button(page, 'new-session').click();
  await expect(button(page, 'new-session')).toBeDisabled();
  await expect(page.locator('#modal .pending-dots')).not.toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/sessions')).length, 1);
  create.resolve();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', /session-new$/);
  await expect(page.locator('#messages .chat-welcome')).toBeVisible();
  assert.ok(
    requests.some(r => r.method === 'GET' && r.path.endsWith('/sessions/session-new/history')),
    'the accepted Session history is actually read',
  );
  assert.equal(requests.filter(r => r.method === 'POST' && !r.path.endsWith('/sessions')).length, 0);
});

test('new Session history failure keeps the created Session and retries only the read', async t => {
  let created = false,
    failRead = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/sessions' && r.method === 'POST') {
      created = true;
      return { json: { sessionId: 'session-new' } };
    }
    if (r.path === 'works/work-1/sessions' && r.method === 'GET')
      return {
        json: { sessions: created ? [{ sessionId: 'session-new' }, { sessionId: 'session-1' }] : [{ sessionId: 'session-1' }] },
      };
    if (r.path.endsWith('/sessions/session-new/history'))
      return failRead
        ? { status: 503, json: { code: 'UNAVAILABLE', message: 'Synthetic history failure' } }
        : { json: { session: { workId: 'work-1', sessionId: 'session-new' }, messages: [], runs: [] } };
  });
  await button(page, 'sessions').click();
  await button(page, 'new-session').click();
  await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', /session-new$/);
  await expect(button(page, 'retry-conversation')).toBeVisible();
  failRead = false;
  await button(page, 'retry-conversation').click();
  await expect(page.locator('#messages .chat-welcome')).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'works/work-1/sessions').length, 1);
});

test('late Session creation does not replace a newer explicit selection or its draft', async t => {
  const create = deferred();
  t.after(async () => create.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions') && r.method === 'POST') {
      await create.promise;
      return { json: { sessionId: 'session-late' } };
    }
    if (r.path.endsWith('/sessions') && r.method === 'GET')
      return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    if (r.path.endsWith('/sessions/session-2/history'))
      return { json: { session: { workId: 'work-1', sessionId: 'session-2' }, messages: [], runs: [] } };
  });
  await button(page, 'sessions').click();
  await button(page, 'new-session').click();
  await button(page, 'close-modal').click();
  await button(page, 'sessions').click();
  await page.locator('#modal [data-action=select-session][data-id=session-2]').click();
  await page.locator('#composer').fill('Draft on the selected Session');
  create.resolve();
  await expect.poll(() => api(page, "return adapter.getWork('work-1').sessions.some(s => s.id === 'session-late')")).toBe(true);
  await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', /session-2$/);
  await expect(page.locator('#composer')).toHaveValue('Draft on the selected Session');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/sessions')).length, 1);
});

for (const width of [1440, 360])
  test(`Session management targets a nonselected row at ${width}px`, async t => {
    let title = 'Second Session',
      revision = 0,
      deleted = false,
      autoKey = '',
      writes = 0;
    const state = (id: string) => ({
      workId: 'work-1',
      sessionId: id,
      title: id === 'session-2' ? title : null,
      titleSource: id === 'session-2' ? (revision ? 'manual' : 'auto') : 'default',
      titleRevision: id === 'session-2' ? revision || 1 : 0,
      manualTitleLock: id === 'session-2' && revision > 0,
      deletedAt: null,
      autoNameState: 'eligible',
    });
    // An existing generated title has revision 1.
    revision = 1;
    const { page } = await fixture(t, r => {
      if (r.path.endsWith('/session-management-capabilities')) return { json: { contractVersion: 1 } };
      if (r.path.endsWith('/chat-image-capabilities')) return { status: 501, json: { code: 'UNSUPPORTED' } };
      if (r.path === 'works/work-1/sessions' && r.method === 'GET')
        return { json: { sessions: [state('session-1'), ...(!deleted ? [state('session-2')] : [])] } };
      if (r.path.endsWith('/sessions/session-1/history') || r.path.endsWith('/sessions/session-2/history'))
        return { json: { session: state(r.path.split('/').at(-2)!), messages: [], runs: [] } };
      if (r.path.endsWith('/sessions/session-2/name') && r.method === 'PATCH') {
        const input = JSON.parse(r.body);
        assert.equal(input.expectedRevision, revision);
        title = input.title;
        revision++;
        writes++;
        return {
          json: {
            workId: 'work-1',
            sessionId: 'session-2',
            title,
            titleSource: 'manual',
            revision,
            manualLock: true,
            deletedAt: null,
            autoState: 'eligible',
          },
        };
      }
      if (r.path.endsWith('/sessions/session-2/auto-name') && r.method === 'POST') {
        const input = JSON.parse(r.body);
        assert.equal(input.expectedRevision, revision);
        autoKey = input.operationKey;
        writes++;
        return {
          json: {
            operationKey: autoKey,
            status: 'pending',
            kind: 'auto-name',
            state: {
              workId: 'work-1',
              sessionId: 'session-2',
              title,
              titleSource: 'manual',
              revision,
              manualLock: true,
              deletedAt: null,
              autoState: 'pending',
            },
          },
        };
      }
      if (r.path.endsWith('/sessions/session-2/management-operations/' + autoKey)) {
        title = 'Generated title';
        revision++;
        return {
          json: {
            operationKey: autoKey,
            status: 'accepted',
            kind: 'auto-name',
            state: {
              workId: 'work-1',
              sessionId: 'session-2',
              title,
              titleSource: 'auto',
              revision,
              manualLock: true,
              deletedAt: null,
              autoState: 'completed',
            },
          },
        };
      }
      if (r.path.endsWith('/sessions/session-2/delete') && r.method === 'POST') {
        const input = JSON.parse(r.body);
        assert.equal(input.expectedRevision, revision);
        revision++;
        deleted = true;
        writes++;
        return {
          json: {
            workId: 'work-1',
            sessionId: 'session-2',
            title,
            titleSource: 'auto',
            revision,
            manualLock: true,
            deletedAt: '2026-11-08T00:00:00Z',
            autoState: 'completed',
          },
        };
      }
    });
    await page.setViewportSize({ width, height: 900 });
    await button(page, 'sessions').click();
    const selected = page.locator('#modal [data-action=select-session][data-id=session-1]');
    await expect(selected).toHaveAttribute('aria-selected', 'true');
    const menu = page.locator('#modal [data-action=toggle-session-menu][data-session=session-2]');
    await expect(menu).toBeEnabled();
    await menu.click();
    await page.locator('#modal [data-action=rename-session]').click();
    const input = page.locator('#session-name');
    await expect(input).toHaveValue('Second Session');
    await input.fill('Renamed Session');
    await input.press('Enter');
    await expect(page.locator('#modal [data-action=select-session][data-id=session-2]')).toContainText('Renamed Session');
    await expect(page.locator('#modal [data-action=select-session][data-id=session-1]')).toHaveAttribute('aria-selected', 'true');
    await page.locator('#modal [data-action=auto-name-session]').click();
    await expect(page.locator('#modal [data-action=check-session-operation]')).toBeVisible();
    await page.locator('#modal [data-action=check-session-operation]').click();
    await expect(page.locator('#modal [data-action=select-session][data-id=session-2]')).toContainText('Generated title');
    await page.locator('#modal [data-action=delete-session]').click();
    await expect(page.locator('#modal')).toContainText('Conversation history');
    await button(page, 'close-modal').click();
    assert.equal(writes, 2, 'cancel does not delete');
    await expect(page.locator('#modal [data-action=select-session][data-id=session-2]')).toContainText('Generated title');
    await expect(page.locator('#modal [data-action=select-session][data-id=session-1]')).toHaveAttribute('aria-selected', 'true');
    await page.locator('#modal [data-action=delete-session]').click();
    await button(page, 'confirm-delete-session').click();
    await expect(page.locator('#modal [data-action=select-session][data-id=session-2]')).toHaveCount(0);
    await expect(page.locator('#modal [data-action=select-session][data-id=session-1]')).toHaveAttribute('aria-selected', 'true');
    assert.equal(writes, 3);
  });

test('Session management reports missing optional capabilities and blocks active deletion', async t => {
  let supported = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/session-management-capabilities')) return { json: { contractVersion: supported ? 1 : 0 } };
    if (r.path.endsWith('/sessions') && r.method === 'GET') return { json: { sessions: [{ sessionId: 'session-1' }] } };
  });
  await button(page, 'sessions').click();
  await expect(page.locator('#modal .session-capability-note')).toContainText('unavailable');
  await expect(page.locator('#modal [data-action=toggle-session-menu]')).toBeDisabled();
  await button(page, 'close-modal').click();
  supported = true;
  await api(page, "adapter.sessionManagement.capabilities.delete('work-1')");
  await button(page, 'sessions').click();
  await expect(page.locator('#modal [data-action=toggle-session-menu]')).toBeEnabled();
  await api(page, "adapter.getWork('work-1').run={id:'run-active',sessionId:'session-1',status:'running'};adapter.emit()");
  await page.locator('#modal [data-action=toggle-session-menu]').click();
  await expect(page.locator('#modal [data-action=delete-session]')).toBeDisabled();
  await expect(page.locator('#modal .session-menu-hint')).toContainText('Stop the task');
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('unknown Session rename checks its original key without replaying the write', async t => {
  let saved = false,
    key = '';
  const original = {
    workId: 'work-1',
    sessionId: 'session-1',
    title: null,
    titleSource: 'default',
    titleRevision: 0,
    manualTitleLock: false,
    deletedAt: null,
    autoNameState: 'eligible',
  };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/session-management-capabilities')) return { json: { contractVersion: 1 } };
    if (r.path.endsWith('/sessions') && r.method === 'GET') return { json: { sessions: [original] } };
    if (r.path.endsWith('/sessions/session-1/history') && r.method === 'GET')
      return { json: { session: original, messages: [], runs: [] } };
    if (r.path.endsWith('/sessions/session-1/name') && r.method === 'PATCH') {
      saved = true;
      key = JSON.parse(r.body).operationKey;
      return { abort: true };
    }
    if (r.path.endsWith('/management-operations/' + key) && saved)
      return {
        json: {
          operationKey: key,
          status: 'accepted',
          kind: 'rename',
          state: {
            workId: 'work-1',
            sessionId: 'session-1',
            title: 'Recovered title',
            titleSource: 'manual',
            revision: 1,
            manualLock: true,
            deletedAt: null,
            autoState: 'eligible',
          },
        },
      };
  });
  await button(page, 'sessions').click();
  const menu = page.locator('#modal [data-action=toggle-session-menu]');
  await expect(menu).toBeEnabled();
  await menu.click();
  await page.locator('#modal [data-action=rename-session]').click();
  await page.locator('#session-name').fill('Recovered title');
  await page.locator('#session-name').press('Enter');
  await expect(page.locator('#modal [data-action=check-session-operation]')).toBeVisible();
  await page.locator('#modal [data-action=check-session-operation]').click();
  await expect(page.locator('#modal [data-action=select-session][data-id=session-1]')).toContainText('Recovered title');
  assert.equal(requests.filter(r => r.method === 'PATCH' && r.path.endsWith('/sessions/session-1/name')).length, 1);
  assert.ok(requests.some(r => r.method === 'GET' && r.path.endsWith('/management-operations/' + key)));
});

test('deleting the current last Session removes its draft and creates one replacement', async t => {
  const original = {
    workId: 'work-1',
    sessionId: 'session-1',
    title: null,
    titleSource: 'default',
    titleRevision: 0,
    manualTitleLock: false,
    deletedAt: null,
    autoNameState: 'eligible',
  };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/session-management-capabilities')) return { json: { contractVersion: 1 } };
    if (r.path.endsWith('/sessions') && r.method === 'GET') return { json: { sessions: [original] } };
    if (r.path.endsWith('/sessions/session-1/history') && r.method === 'GET')
      return { json: { session: original, messages: [], runs: [] } };
    if (r.path.endsWith('/sessions/session-1/delete') && r.method === 'POST')
      return {
        json: {
          workId: 'work-1',
          sessionId: 'session-1',
          title: null,
          titleSource: 'default',
          revision: 1,
          manualLock: false,
          deletedAt: '2026-11-08T00:00:00Z',
          autoState: 'eligible',
        },
      };
    if (r.path.endsWith('/sessions') && r.method === 'POST')
      return { json: { workId: 'work-1', sessionId: 'session-replacement' } };
    if (r.path.endsWith('/sessions/session-replacement/history') && r.method === 'GET')
      return { json: { session: { workId: 'work-1', sessionId: 'session-replacement' }, messages: [], runs: [] } };
  });
  await page.locator('#composer').fill('Draft to discard');
  await button(page, 'sessions').click();
  const menu = page.locator('#modal [data-action=toggle-session-menu]');
  await expect(menu).toBeEnabled();
  await menu.click();
  await page.locator('#modal [data-action=delete-session]').click();
  await expect(page.locator('#modal')).toContainText('unsent draft');
  await page.locator('#modal [data-action=confirm-delete-session]').click();
  await expect(page.locator('#modal [data-action=select-session][data-id=session-replacement]')).toBeVisible();
  await button(page, 'close-modal').click();
  await expect(page.locator('#composer')).toHaveValue('');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/sessions')).length, 1);
});

test('Session chooser retains rows during a failed refresh and retries to a confirmed empty list', async t => {
  const read = deferred();
  t.after(async () => read.resolve());
  let mode = 'ready';
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions') && r.method === 'GET') {
      if (mode === 'pending') {
        await read.promise;
        return { status: 503, json: { code: 'UNAVAILABLE', message: 'Session list unavailable' } };
      }
      if (mode === 'failed') return { status: 503, json: { code: 'UNAVAILABLE', message: 'Session list unavailable' } };
      if (mode === 'empty') return { json: { sessions: [] } };
    }
  });
  mode = 'pending';
  await button(page, 'sessions').click();
  await expect(page.locator('#modal [role=option]')).toHaveCount(1);
  await expect(page.locator('#modal .session-list')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#modal .session-list .pending-dots')).toHaveCount(0);
  await expect(button(page, 'sessions')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  assert.equal(
    await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      return el !== document.body && !!el.getClientRects().length && !el.hasAttribute('disabled') && !el.closest('#modal');
    }),
    true,
    'a locked trigger falls back to another available workspace control',
  );
  mode = 'failed';
  read.resolve();
  await expect(button(page, 'sessions')).toBeEnabled();
  await button(page, 'sessions').click();
  await expect(page.locator('#modal')).toContainText('Conversations could not be read');
  await expect(page.locator('#modal [role=option]')).toHaveCount(1);
  await expect(page.locator('#modal')).not.toContainText('No Sessions yet');
  mode = 'empty';
  await page.locator('#modal [data-action=retry-conversation]').click();
  await expect(page.locator('#modal')).toContainText('No Sessions yet');
  await expect(page.locator('#modal')).not.toContainText('Conversations could not be read');
  await expect(page.locator('#modal [data-action=new-session]')).toBeEnabled();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});
