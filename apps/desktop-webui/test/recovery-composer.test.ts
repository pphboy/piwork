import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import {
  fixture,
  api,
  button,
  openResponseSettings,
  closeResponseSettings,
  expectThinkingEditable,
  chatModel,
  chatModels,
  chatOptions,
  focusFixture,
  uiuxEvidence,
  chatWrites,
  composerOutline,
  composerOutlineClipped,
  controlRun,
  controlFixture,
} from './recovery-fixture.js';
import { openSharedChat } from './work-navigation.js';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

test('UX revision slash Thinking opens the actual SDK choices and consumes only confirmed selections', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let saved = 'off';
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return { json: { ...chatModels(), defaultModel: { ...chatModel, thinkingLevels: ['off', 'low', 'high', 'max'] } } };
    if (r.path.endsWith('/commands')) return { json: { contractVersion: 1, commands: [], checkedAt: new Date().toISOString() } };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        saved = JSON.parse(r.body).thinkingLevel;
        await gate;
      }
      return { json: chatOptions(saved) };
    }
    return focusFixture(r);
  });
  await expectThinkingEditable(page);
  await button(page, 'service-focus').click();
  await button(page, 'focus-chat').click();
  await api(
    page,
    "adapter.getWork('work-1').run={id:'current-run',sessionId:'session-1',status:'running',actualModel:{label:'Previous model',model:'one'},thinkingLevel:'off'};await adapter.loadModels('work-1');",
  );
  const actual = await api(page, "return JSON.stringify(adapter.getWork('work-1').run);");
  await openResponseSettings(page, 'thinking');
  const direct = await page.locator('#modal [role=option]').allTextContents();
  await page.keyboard.press('Escape');
  await page.locator('#composer').fill('/thinking');
  await page.locator('#composer').press('Escape');
  await button(page, 'send-message').click();
  assert.deepEqual(await page.locator('#modal [role=option]').allTextContents(), direct);
  assert.deepEqual(direct, ['Off', 'Low', 'High', 'Max']);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
  await page.keyboard.press('End');
  await expect(page.locator('#modal [data-option-value=max]')).toBeFocused();
  await page.locator('#modal [data-option-value=max]').evaluate(node => {
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }));
  });
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.composer-wrap > .options-status')).toContainText('Saving');
  await expect(page.locator('#composer')).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('/thinking');
  release();
  await expect(page.locator('#composer')).toHaveValue('');
  await expect(page.locator('#composer')).toBeFocused();
  await expect(page.locator('.response-thinking')).toHaveText('Max');
  assert.equal(await api(page, "return JSON.stringify(adapter.getWork('work-1').run);"), actual);
  assert.equal(requests.filter(r => r.path.endsWith('/runs') && r.method === 'POST').length, 0);
  await closeResponseSettings(page);
  await page.locator('#composer').fill('/model');
  await page.locator('#composer').press('Escape');
  await button(page, 'send-message').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#composer')).toHaveValue('/model');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
});

test('Compact slash Thinking confirmation preserves a newer draft edited while the original pair is saving', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let saved = 'off';
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/commands')) return { json: { contractVersion: 1, commands: [], checkedAt: new Date().toISOString() } };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        await gate;
        saved = JSON.parse(r.body).thinkingLevel;
      }
      return { json: chatOptions(saved) };
    }
  });
  await openSharedChat(page);
  await expectThinkingEditable(page);
  await page.locator('#composer').fill('/thinking');
  await page.locator('#composer').press('Escape');
  await button(page, 'send-message').click();
  await page.locator('#modal [data-option-value=high]').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.composer-wrap > .options-status')).toContainText('Saving');
  await expect(page.locator('#composer')).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('/thinking');
  await page.locator('#composer').fill('New ordinary draft typed while the original settings save is pending');
  release();
  await expect(page.locator('.composer-wrap > .options-status')).toBeEmpty();
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('.response-thinking')).toHaveText('High');
  await expect(page.locator('#composer')).toHaveValue('New ordinary draft typed while the original settings save is pending');
  await expect(page.locator('#composer')).toBeFocused();
  const writes = requests.filter(r => r.method === 'PATCH');
  assert.equal(writes.length, 1);
  assert.equal(JSON.parse(writes[0]!.body).thinkingLevel, 'high');
  assert.equal(requests.filter(r => r.method === 'POST' && /\/(runs|sessions)$/.test(r.path)).length, 0);
});

test('UX revision truly nonreasoning and unavailable capabilities show distinct reasons without fabricated levels', async t => {
  let mode = 'plain';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return mode === 'plain'
        ? { json: { ...chatModels(), defaultModel: { ...chatModel, thinkingLevels: ['off'] } } }
        : { status: 503, json: { code: 'MODEL_NOT_SUPPORTED', message: 'Thinking capabilities could not be confirmed' } };
  });
  await openSharedChat(page);
  await openResponseSettings(page);
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#response-thinking-options [role=option]:not([disabled])')).toHaveCount(0);
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Off');
  await closeResponseSettings(page);
  await expect(page.locator('.options-status')).toContainText('SDK Thinking options are limited to Off');
  await page.locator('#composer').fill('A valid ordinary draft');
  await expect(button(page, 'send-message')).toBeEnabled();
  mode = 'unknown';
  await api(page, "await adapter.loadModels('work-1').catch(()=>undefined);");
  await expect(page.locator('.options-status')).toContainText('could not be confirmed');
  await expect(button(page, 'send-message')).toBeDisabled();
  await openResponseSettings(page);
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#response-thinking-options [role=option]:not([disabled])')).toHaveCount(0);
  await closeResponseSettings(page);
  assert.equal(await page.locator('#modal [role=option]').count(), 0);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
});

test('UX revision lost slash settings preserve edited drafts and recover with one readonly check', async t => {
  let saved = 'off';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/commands')) return { json: { contractVersion: 1, commands: [], checkedAt: new Date().toISOString() } };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        saved = JSON.parse(r.body).thinkingLevel;
        return { abort: true };
      }
      return { json: chatOptions(saved) };
    }
  });
  await openSharedChat(page);
  await expectThinkingEditable(page);
  await page.locator('#composer').fill('/thinking');
  await page.locator('#composer').press('Escape');
  await button(page, 'send-message').click();
  await page.locator('#modal [data-option-value=high]').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#modal [data-action=check-session-model]')).toBeVisible();
  await closeResponseSettings(page);
  await expect(page.locator('#composer')).toHaveValue('/thinking');
  await page.locator('#composer').fill('a revised draft made during recovery');
  const reads = requests.filter(r => r.path.endsWith('/chat-options') && r.method === 'GET').length;
  await button(page, 'check-session-model').click();
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('#composer')).toHaveValue('a revised draft made during recovery');
  await expect(page.locator('.response-thinking')).toHaveText('High');
  assert.equal(requests.filter(r => r.path.endsWith('/chat-options') && r.method === 'GET').length, reads + 1);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/runs') && r.method === 'POST').length, 0);
});

test('UX revision Activity failures remain visible and secondary Service identity preserves its command boundary', async t => {
  const run = {
    ...controlRun('technical-run-id', 5, 'session-1', { kind: 'chat' }),
    actualModel: { ...chatModel, label: 'Runtime model revision 123', model: 'deepseek-flash' },
    thinkingLevel: 'off',
  };
  const { page } = await fixture(t, r => {
    if (r.path === `works/${run.workId}/runs/${run.runId}`) return { json: run };
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/commands'))
      return {
        json: {
          contractVersion: 1,
          commands: [
            {
              kind: 'prompt',
              command: '/review',
              name: 'review',
              description: 'Review supplied files',
              sourceName: 'Work prompts',
            },
          ],
          checkedAt: new Date().toISOString(),
        },
      };
    return focusFixture(r);
  });
  await expectThinkingEditable(page);
  await expect
    .poll(() => api(page, "return adapter.getWork('work-1').sessions.find(s=>s.id==='session-1')?.checkedAt || ''; "))
    .not.toBe('');
  await page.waitForLoadState('networkidle');
  await api(
    page,
    `const session=adapter.getWork('work-1').sessions.find(s=>s.id==='session-1');
    session.messages=[{id:'failed-tool',runId:'technical-run-id',role:'assistant',text:'',tool:{id:'technical-tool-id',name:'read',status:'Failed',content:'File could not be read. Choose another file.'}}];
    session.runs=[{id:'technical-run-id',sessionId:'session-1',status:'failed',thinkingLevel:'off',actualModel:${JSON.stringify(run.actualModel)}}];
    await adapter.loadModels('work-1');`,
  );
  await expect(page.locator('.activity > summary')).toContainText('1 failed');
  await expect(page.locator('.activity > summary')).toContainText('File could not be read');
  await expect(page.locator('.tool-event pre')).toBeHidden();
  assert.equal(await page.locator('.activity').evaluate((node: HTMLDetailsElement) => node.open), false);
  const visible = await page.locator('#messages').innerText();
  assert.ok(!visible.includes('technical-run-id') && !visible.includes('Runtime revision'));
  await button(page, 'chat-input-options').click();
  await page.locator('#include-identity').check();
  await button(page, 'close-modal').click();
  await expect(button(page, 'chat-input-options')).toHaveAttribute('aria-expanded', 'false');
  assert.equal(await page.locator('#include-identity').count(), 0);
  await page.locator('#composer').fill('/rev');
  await expect(page.locator('.command-palette')).toHaveClass(/menu-list/);
  await page.locator('#composer').press('Tab');
  await page.locator('#composer').fill('/review "unchanged argument"');
  await page.locator('#composer').press('Escape');
  await expect(page.locator('.composer-caption')).toContainText('Service identity is not added');
  await button(page, 'chat-input-options').click();
  await expect(page.locator('#include-identity')).toBeChecked();
  await expect(page.locator('#modal')).toContainText('Only command arguments are sent');
  await button(page, 'close-modal').click();
  await page.locator('#composer').fill('ordinary text');
  await expect(button(page, 'chat-input-options')).toHaveAttribute('aria-expanded', 'false');
  await button(page, 'chat-input-options').click();
  await expect(page.locator('#include-identity')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.locator('.run-history')).toHaveCount(0);
  await button(page, 'run-details').click();
  const inspector = page.locator('#run-inspector');
  await expect(inspector).toContainText('deepseek-flash');
  await inspector.getByText('Technical details', { exact: true }).click();
  await expect(inspector.locator('code', { hasText: /^technical-run-id$/ })).toBeVisible();
});

test('UX commands preserve existing parameters and IME/Shift Enter do not execute', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/commands'))
      return {
        json: {
          contractVersion: 1,
          commands: [{ kind: 'prompt', command: '/review', name: 'review', description: 'Review', sourceName: 'Work prompts' }],
          checkedAt: new Date().toISOString(),
        },
      };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('/rev keep\tthese arguments');
  await expect(button(page, 'send-message')).toBeEnabled();
  await page.locator('#composer').evaluate((input: HTMLTextAreaElement) => {
    input.setSelectionRange(4, 4);
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
  });
  await expect(page.locator('[role=option]').filter({ hasText: '/review' })).toBeVisible();
  await page.locator('#composer').press('Tab');
  await expect(page.locator('#composer')).toHaveValue('/review keep\tthese arguments');
  await page.locator('#composer').evaluate(input => {
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  });
  await page.locator('#composer').press('Shift+Enter');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('UX Activity and reading anchor survive a history refresh with new preceding messages', async t => {
  const { page } = await fixture(t, () => undefined);
  await openSharedChat(page);
  await page.locator('#composer').fill('Preserved reading draft');
  await expect(button(page, 'send-message')).toBeEnabled();
  const messages = Array.from({ length: 50 }, (_, i) => ({
    id: `prose-${i}`,
    runId: 'run-history',
    role: 'assistant',
    text: `Paragraph ${i}: ${'Saved conversation text. '.repeat(12)}`,
  }));
  messages.splice(20, 0, {
    id: 'activity-anchor',
    runId: 'run-history',
    role: 'assistant',
    text: '',
    tool: {
      id: 'tool-anchor',
      name: 'read',
      status: 'Completed',
      content: '<img src=x onerror="window.uxInjected=true">\n[Preview limited to 64 KiB]',
    },
  } as any);
  await api(
    page,
    `adapter.getWork('work-1').sessions[0].messages=${JSON.stringify(messages)};await adapter.loadModels('work-1');`,
  );
  await page.locator('.activity > summary').click();
  await page.locator('.tool-event > summary').click();
  await expect(page.locator('.tool-event pre')).toContainText('[Preview limited to 64 KiB]');
  assert.equal(await page.evaluate(() => (window as any).uxInjected), undefined);
  await page.locator('#messages').evaluate(node => {
    node.scrollTop = node.scrollHeight / 2;
    node.dispatchEvent(new Event('scroll'));
  });
  await page.waitForTimeout(50);
  const anchor = await page.locator('#messages').evaluate(node => {
    const top = node.getBoundingClientRect().top;
    const first = [...node.querySelectorAll<HTMLElement>('[data-message-key]')].find(
      item => item.getBoundingClientRect().bottom > top,
    )!;
    return { key: first.dataset.messageKey, offset: first.getBoundingClientRect().top - top };
  });
  await api(
    page,
    "adapter.getWork('work-1').sessions[0].messages.unshift({id:'earlier-prose',runId:'run-earlier',role:'assistant',text:'Newly recovered preceding paragraph. '.repeat(15)});await adapter.loadModels('work-1');",
  );
  const offset = await page.locator('#messages').evaluate((node, key) => {
    const item = [...node.querySelectorAll<HTMLElement>('[data-message-key]')].find(item => item.dataset.messageKey === key)!;
    return item.getBoundingClientRect().top - node.getBoundingClientRect().top;
  }, anchor.key);
  assert.ok(Math.abs(offset - anchor.offset) < 2, `Reading anchor moved ${offset - anchor.offset}px`);
  assert.equal(await page.locator('.activity').evaluate((node: HTMLDetailsElement) => node.open), true);
  assert.equal(await page.locator('.tool-event').evaluate((node: HTMLDetailsElement) => node.open), true);
});

test('UX runtime recovery rereads optional capabilities and replaces a stale command directory', async t => {
  let ready = false;
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities'))
      return ready ? { json: { contractVersion: 5 } } : { status: 409, json: { code: 'WORK_UNAVAILABLE' } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/commands'))
      return {
        json: {
          contractVersion: 1,
          commands: [
            {
              kind: 'skill',
              command: '/skill:restored',
              name: 'restored',
              description: 'Restored Skill',
              sourceName: 'Work skills',
            },
          ],
          checkedAt: new Date().toISOString(),
        },
      };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('Ordinary text');
  await expect(button(page, 'send-message')).toBeDisabled();
  assert.equal(await api(page, "return adapter.chatCapabilities.get('work-1')"), 0);
  ready = true;
  await api(page, "await adapter.loadModels('work-1');");
  await expectThinkingEditable(page);
  await page.locator('#composer').fill('/skill:res');
  await expect(page.locator('[role=option]').filter({ hasText: '/skill:restored' })).toBeVisible();
});

test('UX incompatible Session settings stay unavailable while web navigation remains reachable', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/chat-options')) return { json: { ...chatOptions(), availability: 'unavailable' } };
  });
  await openSharedChat(page);
  await expect(button(page, 'send-message')).toBeDisabled();
  await expect(page.locator('.options-status')).toContainText('environment or saved settings');
  await page.locator('#composer').fill('keep my earlier draft');
  await api(page, "await adapter.loadSession('work-1','session-1');");
  await expect(page.locator('#composer')).toHaveValue('keep my earlier draft');
  await page.locator('#composer').fill('/resume');
  await page.locator('#composer').press('Escape');
  await expect(button(page, 'send-message')).toBeEnabled();
  assert.equal(requests.filter(r => ['POST', 'PATCH'].includes(r.method)).length, 0);
});

test('Chat composer owns the input focus outline while toolbar controls keep their own focus', async t => {
  const label = 'DeepSeek Flash with a deliberately long model name for a narrow composer';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return { json: { ...chatModels(), defaultModel: { ...chatModel, label, thinkingLevels: ['off', 'low', 'high', 'max'] } } };
  });
  const accent = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--accent)';
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  });
  const check = async (name: string, width: number) => {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('#composer')).toBeVisible();
    await page.locator('#composer').click();
    assert.deepEqual(await composerOutline(page), { style: 'solid', width: '2px', offset: '2px', color: accent });
    assert.equal(await page.locator('#composer').evaluate(node => getComputedStyle(node).outlineStyle), 'none');
    assert.equal(await composerOutlineClipped(page), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.keyboard.press('Tab');
    await expect(button(page, 'toggle-composer-editor')).toBeFocused();
    assert.equal((await composerOutline(page)).style, 'none');
    assert.equal(await button(page, 'toggle-composer-editor').evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
    await page.keyboard.press('Tab');
    await expect(button(page, 'add-chat-images')).toBeFocused();
    assert.equal((await composerOutline(page)).style, 'none');
    assert.equal(await button(page, 'add-chat-images').evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
    await page.keyboard.press('Tab');
    await expect(page.locator('#response-settings-trigger')).toBeFocused();
    assert.equal((await composerOutline(page)).style, 'none');
    assert.equal(await page.locator('#response-settings-trigger').evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
    await page.keyboard.press('Shift+Tab');
    await expect(button(page, 'add-chat-images')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(button(page, 'toggle-composer-editor')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#composer')).toBeFocused();
    assert.equal((await composerOutline(page)).style, 'solid');
    await uiuxEvidence(page, `composer-focus-${name}-${width}`);
    assert.equal(chatWrites(requests).length, 0);
    assert.equal(requests.filter(r => r.method !== 'GET' && r.path.includes('configuration')).length, 0);
  };
  await check('workspace', 1440);
  await check('workspace', 360);
  await openSharedChat(page);
  await check('chat', 1440);
  await check('chat', 360);
  await page.setViewportSize({ width: 1440, height: 900 });
  await button(page, 'focus-chat').click();
  await check('focus', 1440);
  await check('focus', 360);
});

for (const width of [1440, 360])
  test(`Chat linear stop acceptance at ${width}px`, async t => {
    let releaseCancel!: () => void, releaseEvents!: () => void;
    const cancelGate = new Promise<void>(done => (releaseCancel = done));
    const eventGate = new Promise<void>(done => (releaseEvents = done));
    t.after(async () => {
      releaseCancel();
      releaseEvents();
    });
    let ended = false;
    const run = () => controlRun('run-original', ended ? 6 : 2, 'session-1', { kind: 'chat' });
    const { page, requests } = await fixture(t, async r => {
      if (r.path.endsWith('/runs/active')) return { json: { run: ended ? null : run() } };
      if (r.path === 'works/work-1/sessions/session-1/history')
        return {
          json: {
            session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
            messages: [],
            runs: [run()],
          },
        };
      if (r.path.endsWith('/run-original/events')) {
        await eventGate;
        return {
          body: JSON.stringify({ sequence: '1', kind: { $case: 'state', state: { state: 6 } } }) + '\n',
          headers: { 'Content-Type': 'application/x-ndjson' },
        };
      }
      if (r.path.endsWith('/run-original/cancel')) {
        await cancelGate;
        return { json: run() };
      }
      if (r.path.endsWith('/run-original')) return { json: run() };
      return controlFixture(r);
    });
    await page.setViewportSize({ width, height: 900 });
    await openSharedChat(page);
    const stop = button(page, 'cancel-run'),
      send = button(page, 'send-message'),
      composer = page.locator('#composer');
    await expect(stop).toBeVisible();
    await expect(stop).toHaveAccessibleName('Cancel run');
    await expect(stop).toHaveAttribute('data-ui-tip', 'Cancel run');
    await expect(stop).toHaveText('');
    await expect(stop).toHaveAttribute('data-run-id', 'run-original');
    await expect(stop.locator('svg rect[rx]')).toHaveCount(1);
    const style = await stop.evaluate(node => {
      const s = getComputedStyle(node);
      return { background: s.backgroundColor, border: s.borderTopWidth, color: s.color };
    });
    assert.equal(style.background, 'rgba(0, 0, 0, 0)');
    assert.equal(style.border, '0px');
    assert.notEqual(style.color, 'rgba(0, 0, 0, 0)');
    await expect(send).toBeDisabled();
    await expect(send).toHaveAccessibleName('Send message');
    await expect(send.locator('svg path')).toHaveCount(1);
    await expect(send.locator('svg rect')).toHaveCount(0);
    assert.notEqual(await send.evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
    const evidence = async (state: string) => {
      if (process.env.PIWORK_LINEAR_STOP_EVIDENCE) {
        await mkdir(process.env.PIWORK_LINEAR_STOP_EVIDENCE, { recursive: true });
        await page.screenshot({ path: join(process.env.PIWORK_LINEAR_STOP_EVIDENCE, `${width}-${state}.png`) });
      }
    };
    const noOverflow = async () => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const node of [stop, send]) {
        const box = await node.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width);
      }
    };
    await noOverflow();
    await evidence('empty');
    await button(page, 'chat-input-options').focus();
    await page.keyboard.press('Tab');
    await expect(stop).toBeFocused();
    assert.notEqual(await stop.evaluate(node => getComputedStyle(node).outlineStyle), 'none');
    await composer.fill('Draft kept while cancelling');
    await expect(send).toBeEnabled();
    await expect(send).toHaveAccessibleName('Stop and send');
    await expect(send.locator('svg rect[fill="currentColor"]')).toHaveCount(1);
    await noOverflow();
    await evidence('draft');
    await stop.click();
    await expect.poll(() => requests.filter(r => r.path.endsWith('/run-original/cancel') && r.method === 'POST').length).toBe(1);
    await expect(stop).toBeDisabled();
    await expect(stop).toHaveAttribute('aria-busy', 'true');
    await expect(composer).toHaveValue('Draft kept while cancelling');
    await expect(send).toHaveAccessibleName('Send message');
    await expect(send.locator('svg rect')).toHaveCount(0);
    assert.equal(requests.filter(r => r.path.endsWith('/runs') && r.method === 'POST').length, 0);
    await evidence('cancelling');
    ended = true;
    releaseCancel();
    releaseEvents();
    await expect(stop).toHaveCount(0);
    await expect(composer).toHaveValue('Draft kept while cancelling');
    await expect(send).toHaveAccessibleName('Send message');
    await expect(send).toBeEnabled();
    await evidence('ended');
  });

test('Chat unsupported image draft does not advertise Stop and send', async t => {
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/chat-image-capabilities'))
      return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'unsupported' }, models: [] } };
    if (r.path.endsWith('/runs/active')) return { json: { run: controlRun('old-run', 2, 'session-1', { kind: 'chat' }) } };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await expect(button(page, 'cancel-run')).toBeVisible();
  await page
    .locator('#chat-image-input')
    .setInputFiles(new URL('../../../../fixtures/chat-images/png.png', import.meta.url).pathname);
  await expect(page.locator('.chat-image-draft')).toHaveCount(1);
  await expect(button(page, 'send-message')).toHaveAccessibleName('Send message');
  await expect(button(page, 'send-message').locator('svg rect')).toHaveCount(0);
});

test('Chat composer keeps a long model name and Stop and send reachable at 360px', async t => {
  const label = 'DeepSeek Flash with a deliberately long model name for a narrow composer';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5, cancelAndSendContractVersion: 1 } };
    if (r.path.endsWith('/chat-models'))
      return { json: { ...chatModels(), defaultModel: { ...chatModel, label, thinkingLevels: ['off', 'low', 'high', 'max'] } } };
    if (r.path.endsWith('/runs/active')) return { json: { run: controlRun('old-run', 2, 'session-1', { kind: 'chat' }) } };
    return controlFixture(r);
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await openSharedChat(page);
  await page.locator('#composer').fill('A valid replacement');
  await expect(page.getByRole('button', { name: 'Stop and send', exact: true })).toBeEnabled();
  const stopSend = page.getByRole('button', { name: 'Stop and send', exact: true });
  await expect(stopSend).toHaveAttribute('data-ui-tip', 'Stop and send');
  await expect(stopSend.locator('svg rect[fill="currentColor"]')).toHaveCount(1);
  const alignment = await stopSend.evaluate(node => {
    const b = node.getBoundingClientRect(),
      i = node.querySelector('svg')!.getBoundingClientRect();
    return { x: i.left + i.width / 2 - b.left - b.width / 2, y: i.top + i.height / 2 - b.top - b.height / 2 };
  });
  assert.ok(Math.abs(alignment.x) < 1 && Math.abs(alignment.y) < 1);
  await expect(page.locator('#response-settings-trigger')).toContainText(label);
  const boxes = await page
    .locator('#composer, #response-settings-trigger, [data-action="chat-input-options"], [data-action="send-message"]')
    .evaluateAll(nodes =>
      nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { left: rect.left, right: rect.right, height: rect.height };
      }),
    );
  assert.equal(boxes.length, 4);
  for (const box of boxes) assert.ok(box.left >= 0 && box.right <= 360, `control must stay inside 360px: ${JSON.stringify(box)}`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator('#composer').click();
  assert.equal((await composerOutline(page)).style, 'solid');
  assert.equal(await composerOutlineClipped(page), false);
  await uiuxEvidence(page, 'composer-stop-and-send-360');
  assert.equal(chatWrites(requests).length, 0);
});

test('UX revision composer geometry aligns all controls and long model names remain usable at 360px', async t => {
  const label = 'DeepSeek Flash with a deliberately long model name for a narrow composer';
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return { json: { ...chatModels(), defaultModel: { ...chatModel, label, thinkingLevels: ['off', 'low', 'high', 'max'] } } };
  });
  await openSharedChat(page);
  await expectThinkingEditable(page);
  const boxes = await page
    .locator('#response-settings-trigger,[data-action=send-message],[data-action=chat-input-options]')
    .evaluateAll(nodes =>
      nodes.map(node => {
        const r = node.getBoundingClientRect();
        return {
          action: node.getAttribute('data-action'),
          top: r.top,
          height: r.height,
          center: r.top + r.height / 2,
          width: r.width,
        };
      }),
    );
  assert.equal(boxes.length, 3);
  for (const rect of boxes) {
    assert.equal(rect.height, 31, JSON.stringify(boxes));
    assert.ok(Math.abs(rect.center - boxes[0]!.center) < 1);
  }
  assert.ok(boxes[0]!.width <= 320);
  await expect(page.locator('#response-settings-trigger')).toHaveAttribute(
    'data-ui-tip',
    label + ' (one) · Work default · Thinking Off',
  );
  await expect(page.locator('#response-settings-trigger')).not.toHaveAttribute('title');
  await page.setViewportSize({ width: 360, height: 800 });
  await openResponseSettings(page, 'model');
  await expect(page.locator('#modal [role=option]')).toHaveText(label + ' (one)Use Work default');
  await expect(page.locator('#response-settings-trigger')).toContainText(label + ' (one)');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(await page.locator('#modal [role=option]').evaluate(node => node.scrollWidth <= node.clientWidth));
  await page.keyboard.press('Escape');
  await expect(button(page, 'send-message')).toBeVisible();
  await api(
    page,
    "const state=adapter.modelSelection('work-1','session-1');state.phase='unknown';state.error='Chat settings could not be confirmed. Your draft is kept.';await adapter.loadModels('work-1');",
  );
  await expect(button(page, 'check-session-model')).toBeVisible();
  await expect(page.locator('.options-status')).toContainText('could not be confirmed');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const send = await button(page, 'send-message').boundingBox(),
    retry = await button(page, 'check-session-model').boundingBox();
  assert(send && retry && send.x >= 0 && send.x + send.width <= 360 && retry.x >= 0 && retry.x + retry.width <= 360);
});

test('B unsent Chat text participates in native beforeunload and cancelling keeps the draft', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await page.locator('#composer').click();
  await page.locator('#composer').fill('unsent text stays in this page');
  const dialog = page.waitForEvent('dialog');
  const navigation = page.evaluate(() => location.reload());
  const confirmation = await dialog;
  assert.equal(confirmation.type(), 'beforeunload');
  await confirmation.dismiss();
  await navigation;
  await expect(page.locator('#composer')).toHaveValue('unsent text stays in this page');
  assert.equal(requests.filter(r => r.method === 'POST' && /\/(sessions|runs)$/.test(r.path)).length, 0);
});
