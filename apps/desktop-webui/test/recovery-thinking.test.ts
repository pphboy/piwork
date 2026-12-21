import assert from 'node:assert/strict';
import test from 'node:test';

import { expect } from '@playwright/test';
import { requiresNavigation, openSharedChat, backToWorks } from './work-navigation.js';
import {
  base,
  mtime1,
  fixture,
  api,
  button,
  openResponseSettings,
  closeResponseSettings,
  expectThinkingEditable,
  chooseThinking,
  chooseModel,
  uiuxEvidence,
  chatWrites,
  chatModel,
  chatModels,
  chatOptions,
  focusFixture,
  controlRun,
} from './recovery-fixture.js';

test('Compact settings summary shares the confirmed pair across containers; inspection preserves draft, caret, reading anchor and iframe', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/chat-options')) return { json: chatOptions('high') };
    return focusFixture(r);
  });
  await expect(page.locator('.response-thinking')).toHaveText('High');
  await page.frameLocator('iframe').getByLabel('Application draft').fill('unsaved application input');
  await api(
    page,
    "adapter.getWork('work-1').sessions[0].messages=Array.from({length:30},(_,i)=>({id:'compact-message-'+i,role:'assistant',text:'Saved paragraph '+i+' '+ 'Conversation. '.repeat(25)}));await adapter.loadModels('work-1');",
  );
  await page.locator('#composer').fill('a draft kept while inspecting response settings');
  await page.evaluate(() => {
    (window as any).compactFrame = document.querySelector('iframe');
    (window as any).compactComposer = document.querySelector('#composer');
    (document.querySelector('#composer') as HTMLTextAreaElement).setSelectionRange(2, 8);
    document.querySelector('#messages')!.scrollTop = 180;
  });
  await expect(button(page, 'scroll-bottom')).toBeVisible();
  const scroll = await page.locator('#messages').evaluate(node => node.scrollTop);
  const writes = chatWrites(requests).length;
  for (const container of ['sidebar', 'focus', 'chat']) {
    if (container === 'chat') await openSharedChat(page);
    if (container === 'focus') await button(page, 'focus-chat').click();
    await expect(page.locator('#response-settings-trigger')).toHaveCount(1);
    await expect(page.locator('.composer [data-action=open-chat-settings]')).toHaveCount(1);
    await expect(page.locator('.composer [data-action=open-thinking-settings]')).toHaveCount(1);
    await expect(page.locator('.composer small,.composer #model-select,.composer #thinking-select')).toHaveCount(0);
    await expect(page.locator('#response-settings-trigger')).toHaveAccessibleName('Model: Default chat model (one)');
    await expect(page.locator('.composer-wrap > .options-status')).toBeEmpty();
    await openResponseSettings(page, 'model');
    await expect(page.locator('#response-model-options [aria-selected=true]')).toBeFocused();
    await expect(page.locator('#modal [role=listbox]')).toHaveCount(1);
    await expect(page.locator('#response-thinking-options')).toHaveCount(0);
    await expect(page.locator('#modal .response-setting-group,#modal .modal-footer')).toHaveCount(0);
    await closeResponseSettings(page);
    await expect(page.locator('#response-settings-trigger')).toBeFocused();
    await openResponseSettings(page, 'thinking');
    await expect(page.locator('#modal [role=listbox]')).toHaveAccessibleName('Thinking levels');
    await expect(page.locator('#response-model-options')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('#thinking-settings-trigger')).toBeFocused();
    assert.equal(chatWrites(requests).length, writes);
    await expect(page.locator('#composer')).toHaveValue('a draft kept while inspecting response settings');
    assert.deepEqual(
      await page.locator('#composer').evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd]),
      [2, 8],
    );
    if (container === 'sidebar')
      assert.ok(Math.abs((await page.locator('#messages').evaluate(node => node.scrollTop)) - scroll) < 2);
    if (container !== 'chat') {
      assert.equal(await page.evaluate(() => document.querySelector('iframe') === (window as any).compactFrame), true);
      await expect(page.frameLocator('iframe').getByLabel('Application draft')).toHaveValue('unsaved application input');
    }
    if (container === 'focus') await button(page, 'restore-layout').click();
  }
  assert.equal(await page.evaluate(() => document.querySelector('#composer') === (window as any).compactComposer), true);
  assert.equal(chatWrites(requests).length, writes);
});

test('Compact settings confirmed repeats consume matching web commands without PATCH or Run', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/chat-options')) return { json: chatOptions('high') };
  });
  await openSharedChat(page);
  await expect(page.locator('.response-thinking')).toHaveText('High');
  await chooseThinking(page, 'high', true);
  await expect(page.locator('#response-thinking-options [aria-selected=true]')).toBeFocused();
  await chooseModel(page, '', true);
  await expect(page.locator('#response-model-options [aria-selected=true]')).toBeFocused();
  await closeResponseSettings(page);
  for (const kind of ['model', 'thinking']) {
    await page.locator('#composer').fill(`/${kind}`);
    await page.locator('#composer').press('Escape');
    await button(page, 'send-message').click();
    await expect(page.locator(`#response-${kind}-options`)).toBeVisible();
    await expect(page.locator('#modal [aria-selected=true]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#composer')).toHaveValue('');
    await expect(page.locator('#modal [role=listbox]')).toHaveCount(0);
    await closeResponseSettings(page);
    await expect(page.locator('#composer')).toBeFocused();
  }
  assert.equal(chatWrites(requests).length, 0);
  await expect(page.locator('.composer [data-action-status]')).toHaveCount(0);
});

test('Compact settings saving survives close, reopen and same pending selection without replay', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let saved = 'off';
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        await gate;
        saved = JSON.parse(r.body).thinkingLevel;
      }
      return { json: chatOptions(saved) };
    }
    return focusFixture(r);
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('first draft');
  await chooseThinking(page, 'low', true);
  await expect(page.locator('#response-thinking-options [aria-selected=true]')).toBeFocused();
  await expect(page.locator('#modal .options-status')).toContainText('Saving');
  await expect(page.locator('.options-status[role=status]')).toHaveCount(1);
  await closeResponseSettings(page);
  await expect(button(page, 'send-message')).toBeDisabled();
  await expect(page.locator('.composer-wrap > .options-status')).toContainText('Saving');
  await expect(page.locator('.response-thinking')).toHaveText('Low');
  await uiuxEvidence(page, '13-saving-closed');
  await page.locator('#composer').fill('draft revised during saving');
  await openResponseSettings(page);
  await expect(page.locator('#modal .options-status')).toContainText('Saving');
  await chooseThinking(page, 'low', true);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  await closeResponseSettings(page);
  release();
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('.composer-wrap > .options-status')).toBeEmpty();
  await expect(page.locator('#composer')).toHaveValue('draft revised during saving');
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#modal [aria-selected=true]')).toHaveText('Low');
  await closeResponseSettings(page);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && /\/(runs|sessions)$/.test(r.path)).length, 0);
});

test('Compact settings rejected saves retain the pair and confirmed preference, with retry inside the panel', async t => {
  let reject = true,
    saved = 'off';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        if (reject) return { status: 400, json: { code: 'MODEL_NOT_SUPPORTED', message: 'Selected settings were rejected.' } };
        saved = JSON.parse(r.body).thinkingLevel;
      }
      return { json: chatOptions(saved) };
    }
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('draft retained after rejection');
  await chooseThinking(page, 'high');
  await expect(page.locator('.options-status')).toContainText('Not saved');
  await expect(page.locator('.options-status')).toContainText('rejected');
  await expect(page.locator('.response-thinking')).toHaveText('High');
  await expect(button(page, 'send-message')).toBeDisabled();
  assert.equal(await api(page, "return adapter.getWork('work-1').sessions[0].thinkingLevel;"), 'off');
  await page.setViewportSize({ width: 360, height: 800 });
  await uiuxEvidence(page, '14-not-saved-closed');
  await openResponseSettings(page);
  await expect(page.locator('#modal .options-status')).toContainText('Not saved');
  await expect(page.locator('.options-status[role=status]')).toHaveCount(1);
  reject = false;
  await page.locator('#modal [data-action=save-model]').click();
  await expect(page.locator('#modal .options-status')).not.toContainText('Update the Work Agent');
  await expect(page.locator('#modal .options-status')).not.toContainText('Not saved');
  await closeResponseSettings(page);
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('#composer')).toHaveValue('draft retained after rejection');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 2);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
});

test('Compact settings unknown recovery reads only the original Session, including a failed check and actual differing pair', async t => {
  let saved = 'off',
    failCheck = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        saved = 'low';
        return { abort: true };
      }
      if (failCheck) return { status: 503, json: { code: 'CORE_UNAVAILABLE', message: 'Original settings cannot be read yet.' } };
      return { json: chatOptions(saved) };
    }
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('keep this draft on unknown outcome');
  await chooseThinking(page, 'high');
  await expect(page.locator('.options-status')).toContainText('Unconfirmed');
  await expect(page.locator('#response-settings-trigger')).toBeEnabled();
  await expect(button(page, 'send-message')).toBeDisabled();
  await page.setViewportSize({ width: 360, height: 800 });
  await uiuxEvidence(page, '15-unconfirmed-closed');
  const reads = requests.filter(r => r.method === 'GET' && r.path.endsWith('/chat-options')).length;
  await openResponseSettings(page);
  for (const kind of ['model', 'thinking'] as const) {
    await openResponseSettings(page, kind);
    await expect(page.locator('#modal [role=option]')).toHaveCount(0);
  }
  await expect(page.locator('#modal [data-action=check-session-model]')).toBeFocused();
  await expect(page.locator('#modal [role=option]')).toHaveCount(0);
  await expect(page.locator('.options-status[role=status]')).toHaveCount(1);
  assert.equal(requests.filter(r => r.method === 'GET' && r.path.endsWith('/chat-options')).length, reads);
  failCheck = true;
  await page.locator('#modal [data-action=check-session-model]').click();
  await expect(page.locator('#modal .options-status')).toContainText('Unconfirmed');
  await expect(page.locator('#modal [role=option]:not([disabled])')).toHaveCount(0);
  await expect(page.locator('#modal')).toContainText('Original settings cannot be read yet.');
  await expect(page.locator('#composer')).toHaveValue('keep this draft on unknown outcome');
  failCheck = false;
  await page.locator('#modal [data-action=check-session-model]').click();
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Low');
  await expect(page.locator('#response-thinking-options [role=option]').first()).toBeEnabled();
  await expect(page.locator('#modal .options-status')).not.toContainText('Update the Work Agent');
  await expect(page.locator('#modal .options-status')).not.toContainText('Unconfirmed');
  await expect(page.locator('#modal')).not.toContainText('Original settings cannot be read yet.');
  await closeResponseSettings(page);
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('.response-thinking')).toHaveText('Low');
  assert.equal(requests.filter(r => r.method === 'GET' && r.path.endsWith('/chat-options')).length, reads + 2);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
});

test('Compact settings first catalogue loading and failure remain inspectable without invented choices', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let available = false;
  const { page, requests } = await fixture(
    t,
    async r => {
      if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
      if (r.path.endsWith('/chat-models')) {
        if (!available) {
          await gate;
          return { status: 503, json: { code: 'MODEL_LIST_UNAVAILABLE', message: 'Models could not be confirmed.' } };
        }
        return { json: chatModels() };
      }
      if (r.path.endsWith('/chat-options')) return { json: chatOptions() };
      return focusFixture(r);
    },
    false,
    false,
  );
  await expect(page.locator('iframe')).toBeVisible();
  await openSharedChat(page);
  await expect(page.locator('#response-settings-trigger')).toHaveAttribute('aria-busy', 'true');
  // While the settings popover is closed the trigger keeps one glyph-sized box:
  // the wait takes the glyph's place and the name lives in the accessible label,
  // so the trigger cannot change width for the read.
  await expect(page.locator('#response-settings-trigger')).toHaveAttribute('aria-label', /Loading response settings/);
  await expect(page.locator('#response-settings-trigger .pending-dots')).toHaveCount(1);
  await expect(button(page, 'send-message')).toBeDisabled();
  await uiuxEvidence(page, '11-loading-models-closed');
  await openResponseSettings(page);
  await expect(page.locator('#response-settings-trigger .pending-dots')).toHaveCount(0);
  await expect(page.locator('#modal .options-status [aria-busy="true"] .pending-dots')).toHaveCount(1);
  await expect(page.locator('#modal [role=option]:not([disabled])')).toHaveCount(0);
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#response-thinking-options [role=option]:not([disabled])')).toHaveCount(0);
  await expect(page.locator('#modal [role=option]')).toHaveCount(0);
  await expect(page.locator('#modal')).toBeFocused();
  await closeResponseSettings(page);
  await page.locator('#composer').fill('typing continues while models are read');
  release();
  await expect(page.locator('.options-status')).toContainText('Models could not be confirmed');
  await expect(page.locator('.composer-wrap .pending-dots')).toHaveCount(0);
  await expect(page.locator('.options-status')).toContainText('last known settings');
  await expect(page.locator('.composer-wrap [role=status]').filter({ hasText: 'Models could not be confirmed' })).toHaveCount(1);
  await uiuxEvidence(page, '12-models-unconfirmed-closed');
  await openResponseSettings(page);
  await expect(page.locator('#modal [data-action=load-models]')).toBeFocused();
  await expect(page.locator('#modal [role=option]')).toHaveCount(0);
  available = true;
  await page.locator('#modal [data-action=load-models]').click();
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#response-thinking-options [role=option]').first()).toBeEnabled();
  await expect(page.locator('#modal .options-status')).not.toContainText('Update the Work Agent');
  await expect(page.locator('#modal .options-status')).not.toContainText('Models could not be confirmed');
  await closeResponseSettings(page);
  await expect(page.locator('#composer')).toHaveValue('typing continues while models are read');
  await expect(button(page, 'send-message')).toBeEnabled();
  await openResponseSettings(page, 'model');
  await expect(page.locator('#modal [role=option]')).toHaveText('Default chat model (one)Use Work default');
  await closeResponseSettings(page);
  assert.equal(chatWrites(requests).length, 0);
});

test('Compact settings distinguish SDK Off, a missing contract and an incomplete catalog', async t => {
  for (const mode of ['off', 'unsupported', 'unconfirmed']) {
    await t.test(mode, async subtest => {
      const { page, requests } = await fixture(subtest, r => {
        if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: mode === 'unsupported' ? 4 : 5 } };
        if (r.path.endsWith('/chat-models'))
          return {
            json: { ...chatModels(), defaultModel: { ...chatModel, thinkingLevels: mode === 'off' ? ['off'] : undefined } },
          };
        if (r.path.endsWith('/chat-options')) return { json: chatOptions() };
      });
      await openSharedChat(page);
      const value = mode === 'off' ? 'Off' : mode === 'unsupported' ? 'Unavailable' : 'Unconfirmed';
      const reason =
        mode === 'off'
          ? 'SDK Thinking options are limited to Off'
          : mode === 'unsupported'
            ? 'Thinking unavailable in this Work'
            : 'Model list is incomplete.';
      await expect(page.locator('.response-thinking')).toHaveText(`${value}`);
      await expect(page.locator('.options-status')).toContainText(reason);
      await page.locator('#composer').fill('/thinking');
      await page.locator('#composer').press('Escape');
      await button(page, 'send-message').click();
      await expect(page.locator('#modal')).toHaveAccessibleName('Thinking');
      await openResponseSettings(page, 'thinking');
      await expect(page.locator('#response-thinking-options [role=option]:not([disabled])')).toHaveCount(0);
      await expect(page.locator('#thinking-settings-trigger')).toContainText(value);
      await expect(page.locator('#modal .options-status')).toContainText(reason);
      await expect(page.locator('#modal [role=option]')).toHaveCount(0);
      assert.ok(await page.locator('#modal').evaluate(el => el.contains(document.activeElement)), 'focus remains in the dialog');
      await page.keyboard.press('Escape');
      await expect(page.locator('#composer')).toBeFocused();
      await expect(page.locator('#composer')).toHaveValue('/thinking');
      await page.locator('#composer').fill('ordinary message draft');
      if (mode !== 'off') {
        await expect(button(page, 'send-message')).toBeDisabled();
        await expect(page.locator('#composer')).toHaveValue('ordinary message draft');
        assert.equal(
          requests.some(r => r.path.endsWith('/models') || r.path.endsWith('/model')),
          false,
        );
      } else await expect(button(page, 'send-message')).toBeEnabled();
      await expect(page.locator('.composer [data-action-status]')).toHaveCount(0);
      if (mode === 'off') await uiuxEvidence(page, '16-off-unsupported-closed');
      assert.equal(chatWrites(requests).length, 0);
    });
  }
});

test('Compact settings model transition shows the real fallback Thinking and saves one atomic pair without changing the current Run', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const plain = {
    ...chatModel,
    modelRef: 'model-plain-0001',
    label: 'Plain model',
    model: 'plain',
    thinkingLevels: ['off'],
    defaultThinkingLevel: 'off',
  };
  let saved = chatOptions('high');
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: { ...chatModels(), models: [plain] } };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        await gate;
        saved = { ...chatOptions('off'), modelRef: plain.modelRef, model: plain };
      }
      return { json: saved };
    }
  });
  await openSharedChat(page);
  await expect(page.locator('.response-thinking')).toHaveText('High');
  await api(
    page,
    "adapter.getWork('work-1').run={id:'already-accepted',sessionId:'session-1',status:'running',actualModel:{label:'Run model',model:'one'},thinkingLevel:'high'};await adapter.loadModels('work-1');",
  );
  const run = await api(page, "return JSON.stringify(adapter.getWork('work-1').run);");
  await chooseModel(page, plain.modelRef, true);
  await expect(page.locator('#response-settings-trigger')).toContainText('Plain model');
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Off');
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#response-thinking-options [role=option]:not([disabled])')).toHaveCount(0);
  await expect(page.locator('#modal .options-status')).toContainText('Saving');
  await expect(page.locator('#modal .options-status')).toContainText('Thinking adjusted');
  assert.deepEqual(JSON.parse(requests.find(r => r.method === 'PATCH')!.body), {
    modelRef: 'model-plain-0001',
    thinkingLevel: 'off',
    thinkingProfile: null,
  });
  await closeResponseSettings(page);
  await expect(button(page, 'send-message')).toBeDisabled();
  release();
  await expect.poll(() => api(page, "return adapter.modelSelection('work-1','session-1').phase;")).toBe('clean');
  await expect(page.locator('#response-settings-trigger')).toContainText('Plain model');
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Off');
  assert.equal(await api(page, "return JSON.stringify(adapter.getWork('work-1').run);"), run);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
});

test('Compact settings no-Session selections stay local until one explicit creation confirms the pair', async t => {
  let created = false,
    saved = 'off';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/sessions')) {
      if (r.method === 'POST') {
        created = true;
        return { json: { sessionId: 'session-1', thinkingLevel: 'off' } };
      }
      return { json: { sessions: created ? [{ sessionId: 'session-1' }] : [] } };
    }
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') saved = JSON.parse(r.body).thinkingLevel;
      return { json: chatOptions(saved) };
    }
  });
  await openSharedChat(page);
  await expect(page.locator('.session-identity')).toContainText('No Session yet');
  await page.locator('#composer').fill('new Session draft');
  await chooseThinking(page, 'high', true);
  await expect(page.locator('#modal')).toContainText('For new session');
  await chooseModel(page, '', true);
  await closeResponseSettings(page);
  await expect(page.locator('#response-settings-trigger')).toHaveAccessibleName('Model: Default chat model (one)');
  await expect(page.locator('.options-status')).toContainText('For new session');
  assert.equal(chatWrites(requests).length, 0);
  await button(page, 'sessions').click();
  await button(page, 'new-session').click();
  await expect.poll(() => api(page, "return adapter.modelSelection('work-1','session-1').phase;")).toBe('clean');
  await expect(page.locator('.response-thinking')).toHaveText('High');
  await expect(page.locator('#composer')).toHaveValue('new Session draft');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/sessions')).length, 1);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.deepEqual(JSON.parse(requests.find(r => r.method === 'PATCH')!.body), {
    modelRef: null,
    thinkingLevel: 'high',
    thinkingProfile: null,
  });
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
});

test('Compact settings context changes close the panel and late saves update only the original Session', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let saved = 'off';
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/sessions'))
      return {
        json: {
          sessions: [
            { sessionId: 'session-1', thinkingLevel: 'off' },
            { sessionId: 'session-2', thinkingLevel: 'low' },
          ],
        },
      };
    if (r.path.endsWith('/sessions/session-2/history'))
      return {
        json: {
          session: { sessionId: 'session-2', workId: 'work-1', thinkingLevel: 'low', modelPreference: null },
          messages: [],
          runs: [],
        },
      };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        await gate;
        saved = JSON.parse(r.body).thinkingLevel;
      }
      return { json: r.path.includes('/session-2/') ? { ...chatOptions('low'), sessionId: 'session-2' } : chatOptions(saved) };
    }
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('original Session draft');
  await chooseThinking(page, 'high', true);
  // External context changes can occur while the native modal is open.
  await page.evaluate(() => {
    const action = document.createElement('button');
    action.dataset.action = 'select-session';
    action.dataset.id = 'session-2';
    document.querySelector('#app')!.append(action);
    action.click();
  });
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.response-thinking')).toHaveText('Low');
  await page.locator('#composer').fill('new Session draft');
  await page.locator('#composer').focus();
  release();
  await expect.poll(() => api(page, "return adapter.modelSelection('work-1','session-1').phase;")).toBe('clean');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#composer')).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('new Session draft');
  await expect(page.locator('.response-thinking')).toHaveText('Low');
  assert.equal(await api(page, "return adapter.getWork('work-1').sessions.find(s=>s.id==='session-1').thinkingLevel;"), 'high');
  assert.equal(await api(page, "return adapter.modelSelection('work-1','session-2').thinking;"), 'low');
  await openResponseSettings(page);
  await page.evaluate(() => {
    const action = document.createElement('button');
    action.dataset.action = 'tab-Files';
    document.querySelector('#app')!.append(action);
    action.click();
  });
  await expect(page.locator('#modal')).toHaveCount(0);
  await openSharedChat(page);
  await openResponseSettings(page);
  await page.evaluate(() => {
    location.hash = '/works';
  });
  await expect(page.locator('#modal')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
});

test('Compact settings Core and account changes discard an open panel and ignore late results', async t => {
  for (const change of ['core', 'account']) {
    await t.test(change, async subtest => {
      let release!: () => void;
      const gate = new Promise<void>(done => (release = done));
      subtest.after(async () => release());
      const { page, requests } = await fixture(subtest, async r => {
        if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
        if (r.path.endsWith('/chat-models')) return { json: chatModels() };
        if (r.path.endsWith('/chat-options')) {
          if (r.method === 'PATCH') await gate;
          return { json: chatOptions(r.method === 'PATCH' ? 'high' : 'off') };
        }
      });
      await openSharedChat(page);
      await chooseThinking(page, 'high', true);
      const epoch = await api(page, 'return adapter.identityEpoch;');
      await api(page, change === 'core' ? "await adapter.switchCore('http://another.test');" : 'await adapter.signOut();');
      await expect(page.locator('#modal')).toHaveCount(0);
      assert.notEqual(await api(page, 'return adapter.identityEpoch;'), epoch);
      release();
      await expect(page.getByRole('heading', { name: 'Connect to your Core' })).toBeVisible();
      await page.waitForLoadState('networkidle');
      assert.deepEqual(await api(page, 'return adapter.state.works;'), []);
      assert.equal(await api(page, 'return adapter.models.size;'), 0);
      assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
      assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
    });
  }
});

test('Compact settings independent pickers keep list navigation, IME, Tab, focus return and response updates', async t => {
  let saved = 'off',
    levels = ['off', 'low', 'high'];
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return { json: { ...chatModels(), defaultModel: { ...chatModel, thinkingLevels: levels } } };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') saved = JSON.parse(r.body).thinkingLevel;
      return { json: chatOptions(saved) };
    }
    return focusFixture(r);
  });
  await button(page, 'focus-chat').click();
  await page.locator('#composer').fill('keyboard draft with a selected portion');
  await page.locator('#composer').evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(3, 9));
  await page.locator('#response-settings-trigger').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#response-model-options [aria-selected=true]')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#response-model-options [aria-selected=true]')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#response-settings-trigger')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#thinking-settings-trigger')).toBeFocused();
  const outline = await page.locator('#thinking-settings-trigger').evaluate(node => {
    const css = getComputedStyle(node);
    return { style: css.outlineStyle, width: css.outlineWidth };
  });
  assert.equal(outline.style, 'solid');
  assert.equal(outline.width, '2px');
  await uiuxEvidence(page, '17-keyboard-focus');
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal [data-option-value=off]')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#modal [data-option-value=high]')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.locator('#modal [data-option-value=off]')).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('#modal [data-option-value=high]')).toBeFocused();
  await api(page, "await adapter.loadModels('work-1');");
  await expect(page.locator('#modal [data-option-value=high]')).toBeFocused();
  await page
    .locator('#modal [data-option-value=high]')
    .evaluate(node => node.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
  await page.keyboard.press('Enter');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
  await expect(page.locator('#modal [role=listbox]')).toHaveCount(1);
  await page
    .locator('#modal [data-option-value=high]')
    .evaluate(node => node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#modal [data-option-value=low]')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#thinking-settings-trigger')).toBeFocused();
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Low');
  await expect.poll(() => api(page, "return adapter.modelSelection('work-1','session-1').phase;")).toBe('clean');
  await expect(page.locator('#thinking-settings-trigger')).toBeFocused();
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#modal')).toHaveAttribute('aria-modal', 'false');
  await page.keyboard.press('End');
  await expect(page.locator('#modal [role=option]').last()).toBeFocused();
  await page.keyboard.press('Tab');
  assert.equal(
    await page.evaluate(() => !!document.activeElement?.closest('#modal')),
    false,
    'Popover must not trap Tab after its last option',
  );
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#modal [role=option]').last()).toBeFocused();
  await closeResponseSettings(page);
  await openResponseSettings(page, 'thinking');
  await page.keyboard.press('Escape');
  await expect(page.locator('#thinking-settings-trigger')).toBeFocused();
  await expect(page.locator('#app')).toHaveAttribute('data-layout', 'chat-only');
  assert.deepEqual(
    await page.locator('#composer').evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd]),
    [3, 9],
  );
  await page.locator('#composer').fill('/thinking');
  await page.locator('#composer').press('Escape');
  await page.locator('#composer').press('Enter');
  await expect(page.locator('#modal [data-option-value=low]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#composer')).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('/thinking');
  assert.deepEqual(
    await page.locator('#composer').evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd]),
    [9, 9],
  );
  await page.locator('#composer').fill('draft remains after capability change');
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#response-thinking-options [aria-selected=true]')).toBeFocused();
  await api(page, "await adapter.loadModels('work-1');");
  await expect(page.locator('#response-thinking-options [aria-selected=true]')).toBeFocused();
  levels = ['off'];
  saved = 'off';
  await api(page, "await adapter.loadModels('work-1');");
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#response-thinking-options [role=option]:not([disabled])')).toHaveCount(0);
  await expect(page.locator('#modal')).toBeFocused();
  await api(page, "await adapter.loadModels('work-1');");
  await expect(page.locator('#modal')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#composer')).toHaveValue('draft remains after capability change');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
});

for (const destination of ['composer', 'close', 'replace', 'session', 'work', 'identity'])
  test(`Compact settings late capability update preserves ${destination} focus ownership`, async t => {
    let delayed = false,
      release!: () => void;
    const gate = new Promise<void>(done => (release = done));
    t.after(async () => release());
    const { page, requests } = await fixture(t, async r => {
      if (r.path === 'works')
        return {
          json: {
            works: ['1', '2'].map(id => ({
              id: `work-${id}`,
              name: id === '1' ? 'Recovery Work' : 'Other Work',
              observedState: 'ready',
              desiredState: 'running',
            })),
          },
        };
      if (r.path === 'works/work-2')
        return { json: { id: 'work-2', name: 'Other Work', observedState: 'ready', desiredState: 'running' } };
      if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
      if (r.path.endsWith('/chat-models')) {
        if (delayed && r.path.includes('work-1')) await gate;
        return {
          json: {
            ...chatModels(),
            defaultModel: {
              ...chatModel,
              thinkingLevels: delayed && r.path.includes('work-1') ? ['off'] : ['off', 'low', 'high'],
            },
          },
        };
      }
      if (r.path.endsWith('/sessions')) return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
      if (/\/sessions\/session-[12]$/.test(r.path))
        return {
          json: {
            session: {
              workId: r.path.split('/')[1],
              sessionId: r.path.split('/')[3],
              modelPreference: null,
              thinkingLevel: 'off',
            },
            messages: [],
            runs: [],
          },
        };
      if (r.path.endsWith('/chat-options'))
        return { json: { ...chatOptions('off'), workId: r.path.split('/')[1], sessionId: r.path.split('/')[3] } };
      return focusFixture(r);
    });
    await button(page, 'focus-chat').click();
    await page.locator('#composer').fill('draft kept across a capability read');
    await openResponseSettings(page, 'thinking');
    await expect(page.locator('#response-thinking-options [aria-selected=true]')).toBeFocused();
    delayed = true;
    const request = page.waitForRequest(r => new URL(r.url()).pathname.endsWith('/works/work-1/chat-models'));
    const pending = api(page, "try { await adapter.loadModels('work-1'); return ''; } catch (error) { return error.code; }");
    await request;
    if (destination === 'close' || destination === 'replace') await closeResponseSettings(page);
    if (destination === 'replace') {
      await button(page, 'agent-menu').click();
      await expect(page.locator('[role=menu][data-menu-scope=agent]')).toBeVisible();
    }
    if (destination === 'session') {
      await closeResponseSettings(page);
      await button(page, 'sessions').click();
      await page.locator('[data-action=select-session][data-id=session-2]').click();
      await expect(page.locator('#modal')).toHaveCount(0);
    }
    if (destination === 'work') {
      await closeResponseSettings(page);
      await page.evaluate(() => {
        location.hash = '/work/work-2';
      });
      await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
      await expect(page.locator('.work-read-feedback')).toHaveCount(0);
    }
    if (destination === 'identity') {
      await api(page, 'await adapter.signOut();');
      await page.getByLabel('Account', { exact: true }).focus();
    } else if (!['close', 'replace'].includes(destination)) await page.locator('#composer').focus();
    await page.evaluate(() => {
      (window as any).capabilityFocus = document.activeElement;
    });
    release();
    const error = await pending;
    if (destination !== 'identity') assert.equal(error, '');
    assert.equal(await page.evaluate(() => document.activeElement === (window as any).capabilityFocus), true);
    if (destination === 'composer') {
      await expect(page.locator('#modal')).toHaveCount(0);
      await expect(page.locator('#composer')).toHaveValue('draft kept across a capability read');
    } else if (destination === 'replace') await expect(page.locator('[role=menu][data-menu-scope=agent]')).toBeVisible();
    else await expect(page.locator('#modal')).toHaveCount(0);
    assert.equal(requests.filter(r => r.method === 'PATCH' || (r.method === 'POST' && r.path.endsWith('/runs'))).length, 0);
  });

test('Compact settings UIUX evidence covers content width, container roles, long names, 360px and low height', async t => {
  let longName = false;
  const label = 'Work model with a deliberately long descriptive name that remains readable in response settings';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return {
        json: {
          ...chatModels(),
          defaultModel: {
            ...chatModel,
            label: longName ? label : 'Work model',
            thinkingLevels: ['off', 'low', 'medium', 'high'],
          },
          models: Array.from({ length: 14 }, (_, i) => ({
            ...chatModel,
            modelRef: `model-option-000${i}`,
            label: `Available model ${i + 1}`,
            thinkingLevels: ['off', 'low', 'medium', 'high'],
          })),
        },
      };
    if (r.path.endsWith('/chat-options')) return { json: chatOptions('medium') };
    return focusFixture(r);
  });
  await expect(page.locator('.response-thinking')).toHaveText('Medium');
  await page.locator('#composer').fill('Build a notes app for this Work');
  await uiuxEvidence(page, '01-agent-sidebar');
  const geometry = () =>
    page.locator('#response-settings-trigger,[data-action=chat-input-options],[data-action=send-message]').evaluateAll(nodes =>
      nodes.map(node => {
        const box = node.getBoundingClientRect();
        return {
          action: node.getAttribute('data-action'),
          x: box.x,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
          width: box.width,
          height: box.height,
          center: box.y + box.height / 2,
        };
      }),
    );
  const aligned = async () => {
    const boxes = await geometry();
    assert.equal(boxes.length, 3);
    for (const box of boxes) assert.equal(box.height, 31, JSON.stringify(boxes));
    assert.ok(Math.abs(boxes[1]!.center - boxes[2]!.center) < 1, 'toolbar icons share a row');
    assert.ok(
      Math.abs(boxes[0]!.center - boxes[1]!.center) < 1 || boxes[0]!.bottom <= boxes[1]!.top,
      'settings align with the toolbar or wrap above it',
    );
    return boxes;
  };
  await aligned();
  await openSharedChat(page);
  const normal = await aligned();
  assert.ok(normal[0]!.width < 250);
  assert.ok(normal[1]!.x - normal[0]!.right >= 6);
  await uiuxEvidence(page, '02-chat-wide');
  await page.setViewportSize({ width: 2200, height: 1000 });
  const wider = await aligned();
  assert.ok(wider[0]!.width > 0 && wider[0]!.right <= 2200);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await button(page, 'focus-chat').click();
  await uiuxEvidence(page, '03-focus-chat');
  await openResponseSettings(page);
  await expect(page.locator('#response-model-options')).toBeVisible();
  assert.equal((await page.locator('#modal').boundingBox())?.width, 225);
  await uiuxEvidence(page, '04-response-settings');
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#modal [role=listbox]')).toHaveAccessibleName('Thinking levels');
  assert.equal((await page.locator('#modal').boundingBox())?.width, 180);
  await uiuxEvidence(page, '05-thinking-options');
  await closeResponseSettings(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await aligned();
  await uiuxEvidence(page, '06-chat-360');
  await openResponseSettings(page, 'thinking');
  await uiuxEvidence(page, '07-settings-360');
  await closeResponseSettings(page);
  longName = true;
  await api(page, "await adapter.loadModels('work-1');");
  await expect(page.locator('.response-model-name')).toHaveText(label + ' (one)');
  assert.ok(await page.locator('.response-model-name').evaluate(node => node.scrollWidth > node.clientWidth));
  const narrow = await aligned();
  for (const box of narrow) assert.ok(box.x >= 0 && box.right <= 360);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await uiuxEvidence(page, '08-long-model-360');
  await openResponseSettings(page, 'model');
  await expect(page.locator('#response-settings-trigger')).toContainText(label + ' (one)');
  await expect(page.locator('#modal [role=option]').first()).toHaveText(label + ' (one)Use Work default');
  assert.ok(
    await page
      .locator('#modal [role=option]')
      .first()
      .evaluate(node => node.scrollHeight <= node.clientHeight),
  );
  assert.ok(
    await page
      .locator('#modal .modal-body')
      .evaluate(node => node.scrollHeight > node.clientHeight && node.clientHeight < innerHeight),
  );
  await uiuxEvidence(page, '09-long-model-panel-360');
  // Failure-only geometry evidence: no model labels, draft text, URLs or credentials.
  const lowHeightState = () =>
    page.evaluate(() => {
      const element = (node: Element | null) =>
        node
          ? {
              id: node.id,
              action: node.getAttribute('data-action'),
              role: node.getAttribute('role'),
              rect: node.getBoundingClientRect().toJSON(),
            }
          : null;
      return {
        viewport: { width: innerWidth, height: innerHeight },
        anchor: element(document.querySelector('#response-settings-trigger')),
        active: element(document.activeElement),
        modal: element(document.querySelector('#modal')),
        lastOption: element(document.querySelector('#modal [role=option]:last-child')),
      };
    });
  const beforeLowHeight = await lowHeightState();
  await page.setViewportSize({ width: 800, height: 300 });
  const afterLowHeight = await lowHeightState();
  try {
    await expect(page.locator('#modal.chat-response-settings')).toBeVisible();
    await expect(page.locator('#modal')).toHaveAccessibleName('Model');
    await expect(page.locator('#modal [role=option]').first()).toBeInViewport();
    const bounds = await page.locator('#modal').boundingBox();
    assert(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 300);
    assert.ok(await page.locator('#modal .modal-body').evaluate(node => node.scrollHeight > node.clientHeight));
    await uiuxEvidence(page, '10-settings-low-height');
    await page.keyboard.press('End');
    await expect(page.locator('#modal [role=option]').last()).toBeFocused();
    await expect(page.locator('#modal [role=option]').last()).toBeInViewport();
    await uiuxEvidence(page, '10b-settings-low-height-scrolled');
    await page.keyboard.press('Escape');
    assert.equal(chatWrites(requests).length, 0);
  } catch (error) {
    const failureLowHeight = await lowHeightState().catch(() => null);
    t.diagnostic(JSON.stringify({ beforeLowHeight, afterLowHeight, failureLowHeight }));
    throw error;
  }
});

test('Compact settings independent pickers serialize the latest complete pair using model supplied levels', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const other = {
    ...chatModel,
    modelRef: 'model-special-001',
    label: 'Special model',
    model: 'special',
    thinkingLevels: ['off', 'medium', 'max'],
    defaultThinkingLevel: 'medium',
  };
  const pairs: { modelRef: string | null; thinkingLevel: string }[] = [];
  let active = 0,
    max = 0,
    saved = chatOptions('high');
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: { ...chatModels(), models: [other] } };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        const pair = JSON.parse(r.body);
        pairs.push(pair);
        max = Math.max(max, ++active);
        if (pairs.length === 1) await gate;
        saved = chatOptions(pair.thinkingLevel, other);
        active--;
      }
      return { json: saved };
    }
  });
  await openSharedChat(page);
  await expect(page.locator('.response-thinking')).toHaveText('High');
  await page.locator('#composer').fill('draft while editing both response settings');
  await chooseModel(page, other.modelRef, true);
  await expect(page.locator('#response-model-options [aria-selected=true]')).toBeFocused();
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Medium');
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#modal [role=option]')).toHaveText(['Off', 'Medium', 'Max']);
  await page.locator('#modal [data-option-value=max]').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#thinking-settings-trigger')).toBeFocused();
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#response-model-options')).toHaveCount(0);
  await expect(page.locator('#modal .options-status')).toContainText('Saving');
  assert.deepEqual(pairs, [{ modelRef: other.modelRef, thinkingLevel: 'medium', thinkingProfile: null }]);
  await closeResponseSettings(page);
  await expect(page.locator('#response-settings-trigger')).toContainText('Special model');
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Max');
  await expect(button(page, 'send-message')).toBeDisabled();
  release();
  await expect(button(page, 'send-message')).toBeEnabled();
  assert.deepEqual(pairs, [
    { modelRef: other.modelRef, thinkingLevel: 'medium', thinkingProfile: null },
    { modelRef: other.modelRef, thinkingLevel: 'max', thinkingProfile: null },
  ]);
  assert.equal(max, 1);
  await expect(page.locator('#composer')).toHaveValue('draft while editing both response settings');
  assert.equal(requests.filter(r => r.method === 'POST' && /\/(runs|sessions)$/.test(r.path)).length, 0);
});

test('Compact settings switching Work closes the original panel and late saves preserve the new Work pair and draft', requiresNavigation('Works'), async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let saved = 'off';
  const other = { ...chatModel, label: 'Other Work model' };
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works')
      return {
        json: {
          works: ['1', '2'].map(id => ({
            id: `work-${id}`,
            name: id === '1' ? 'Recovery Work' : 'Other Work',
            observedState: 'ready',
            desiredState: 'running',
          })),
        },
      };
    if (r.path === 'works/work-2')
      return { json: { id: 'work-2', name: 'Other Work', observedState: 'ready', desiredState: 'running' } };
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return { json: { ...chatModels(), defaultModel: r.path.includes('work-2') ? other : chatModel } };
    if (r.path === 'works/work-2/sessions') return { json: { sessions: [{ sessionId: 'session-other', thinkingLevel: 'low' }] } };
    if (r.path === 'works/work-2/sessions/session-other/history')
      return {
        json: {
          session: { sessionId: 'session-other', workId: 'work-2', modelPreference: null, thinkingLevel: 'low' },
          messages: [],
          runs: [],
        },
      };
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { sessionId: 'session-1', workId: 'work-1', modelPreference: null, thinkingLevel: saved },
          messages: [],
          runs: [],
        },
      };
    if (r.path.endsWith('/chat-options')) {
      if (r.path.includes('work-2')) return { json: { ...chatOptions('low', other), sessionId: 'session-other' } };
      if (r.method === 'PATCH') {
        await gate;
        saved = JSON.parse(r.body).thinkingLevel;
      }
      return { json: chatOptions(saved) };
    }
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('first Work draft');
  await chooseThinking(page, 'high', true);
  await page.evaluate(() => {
    location.hash = '/work/work-2';
  });
  await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#response-settings-trigger')).toContainText('Other Work model (one)');
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Low');
  await page.locator('#composer').fill('second Work draft');
  await page.locator('#composer').focus();
  release();
  await expect.poll(() => api(page, "return adapter.modelSelection('work-1','session-1').phase;")).toBe('clean');
  await expect(page.locator('#composer')).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('second Work draft');
  await expect(page.locator('#response-settings-trigger')).toContainText('Other Work model (one)');
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Low');
  await expect(page.locator('#modal')).toHaveCount(0);
  await backToWorks(page);
  await page.locator('[data-action=open-work][data-id=work-1]').first().click();
  await expect(page.locator('#response-settings-trigger')).toContainText('Default chat model (one)');
  await expect(page.locator('#thinking-settings-trigger')).toContainText('High');
  await expect(page.locator('#composer')).toHaveValue('first Work draft');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.ok(requests.find(r => r.method === 'PATCH')!.path.includes('work-1/sessions/session-1/chat-options'));
  assert.equal(requests.filter(r => r.method === 'POST' && /\/(runs|sessions)$/.test(r.path)).length, 0);
});

test('unknown model stays selectable and requires explicit Normal before replacing saved High', async t => {
  const unknown = {
    modelRef: 'model-unknown-0000001',
    label: 'Custom model',
    provider: 'anthropic',
    model: 'custom-unknown',
    thinkingAvailability: 'unknown',
    thinkingLevels: [],
    defaultThinkingLevel: null,
  };
  let ref: string | null = null,
    thinking: string | null = 'high';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return {
        json: {
          contractVersion: 3,
          models: [unknown],
          defaultModel: chatModel,
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        const v = JSON.parse(r.body);
        ref = v.modelRef;
        thinking = v.thinkingLevel;
      }
      return {
        json: {
          sessionId: 'session-1',
          modelRef: ref,
          thinkingLevel: thinking,
          model: ref ? unknown : chatModel,
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    }
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('draft kept through explicit ordinary confirmation');
  await chooseModel(page, unknown.modelRef, true);
  assert.equal(chatWrites(requests).length, 0);
  assert.equal(thinking, 'high');
  await expect(page.locator('#response-settings-status')).toContainText('Choose Normal');
  await expect(button(page, 'send-message')).toBeDisabled();
  await openResponseSettings(page, 'thinking');
  await page.locator('[data-option-value="normal"]').click();
  await expect.poll(() => ref).toBe(unknown.modelRef);
  assert.equal(thinking, null);
  await closeResponseSettings(page);
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('#composer')).toHaveValue('draft kept through explicit ordinary confirmation');
  const writes = requests.filter(r => r.method === 'PATCH');
  assert.equal(writes.length, 1);
  assert.deepEqual(JSON.parse(writes[0]!.body), { modelRef: unknown.modelRef, thinkingLevel: null, thinkingProfile: null });
  await api(page, "await adapter.loadModels('work-1');");
  assert.equal((await api(page, "return adapter.modelSelection('work-1','session-1');")).thinking, null);
});

test('reopening Chat restores the original active Run, its cancel button and event cursor without submitting again', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let cancelled = false;
  const run = () => ({
    workId: 'work-1',
    sessionId: 'session-1',
    runId: 'run-original',
    submissionKey: 'original-key',
    state: cancelled ? 6 : 2,
    acceptedAt: mtime1,
    latestSequence: '1',
    actualModel: null,
  });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, thinkingLevel: 'off' },
          messages: [
            {
              entryId: 'original-user',
              runId: 'run-original',
              role: 'user',
              blocks: [{ blockId: 'original-user', type: 'text', text: 'Original user request' }],
            },
          ],
          runs: [run()],
        },
      };
    if (r.path === 'works/work-1/runs/run-original/events') {
      await gate;
      return {
        body: JSON.stringify({ sequence: '1', kind: { $case: 'state', state: { state: 6 } } }) + '\n',
        headers: { 'Content-Type': 'application/x-ndjson' },
      };
    }
    if (r.path === 'works/work-1/runs/run-original/cancel') {
      cancelled = true;
      release();
      return { json: run() };
    }
    if (r.path === 'works/work-1/runs/run-original') return { json: run() };
  });
  await openSharedChat(page);
  await expect(button(page, 'cancel-run')).toBeVisible();
  await expect(button(page, 'send-message')).toBeDisabled();
  assert.equal((await api(page, "return adapter.getWork('work-1').run;")).id, 'run-original');
  await page.locator('#composer').fill('Draft kept while cancelling');
  await button(page, 'cancel-run').click();
  await expect.poll(() => requests.filter(r => r.path.endsWith('/run-original/cancel') && r.method === 'POST').length).toBe(1);
  assert.equal(requests.filter(r => r.path.endsWith('/runs') && r.method === 'POST').length, 0);
  await expect(page.locator('#composer')).toHaveValue('Draft kept while cancelling');
});

test('unknown model exposes each plain Thinking level once and keeps the draft', async t => {
  const model = {
    modelRef: null,
    label: 'New model',
    provider: 'anthropic',
    model: 'unknown-model',
    thinkingAvailability: 'unknown',
    thinkingLevels: [],
    defaultThinkingLevel: null,
    compatibleThinkingProfiles: [
      { profile: 'messages-adaptive-v1', levels: ['off', 'high', 'max'] },
      { profile: 'messages-budget-v1', levels: ['off', 'high'], budgets: { high: 6144 } },
    ],
  };
  let level: string | null = null,
    profile: string | undefined;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return {
        json: {
          contractVersion: 4,
          models: [],
          defaultModel: model,
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        const input = JSON.parse(r.body);
        level = input.thinkingLevel;
        profile = input.thinkingProfile ?? undefined;
      }
      return {
        json: {
          sessionId: 'session-1',
          modelRef: null,
          model,
          thinkingLevel: level,
          ...(profile ? { thinkingProfile: profile } : {}),
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    }
  });
  await page.setViewportSize({ width: 360, height: 900 });
  await openSharedChat(page);
  await expectThinkingEditable(page);
  await page.locator('#composer').fill('draft survives');
  await openResponseSettings(page, 'thinking');
  const options = page.locator('#modal [role=listbox]');
  assert.deepEqual(await options.locator('[role=option]').allTextContents(), ['Normal', 'Off', 'High', 'Max']);
  await expect(options).not.toContainText(/Compatible|Adaptive|Budget|tokens|unconfirmed/);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
  await page.locator('#modal [data-option-value="high"]').click();
  await closeResponseSettings(page);
  await expect.poll(() => requests.filter(r => r.method === 'PATCH').length).toBe(1);
  const sent = JSON.parse(requests.find(r => r.method === 'PATCH')!.body);
  assert.equal(sent.thinkingProfile, 'messages-adaptive-v1');
  assert.equal(sent.thinkingLevel, 'high');
  await chooseModel(page, '', true);
  const repeated = await api(page, "return adapter.modelSelection('work-1','session-1');");
  assert.equal(repeated.profile, 'messages-adaptive-v1');
  assert.equal(repeated.thinking, 'high');
  assert.equal(repeated.phase, 'clean');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  await closeResponseSettings(page);
  await expect(page.locator('#composer')).toHaveValue('draft survives');
  await expect(page.locator('.response-thinking')).not.toContainText('Compatible');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => {
    const path = '/desktop/browser/locale.js';
    const locale = await import(path);
    locale.chooseLocale('zh-CN');
  });
  await expect(page.locator('.response-thinking')).toContainText('高');
  await expect(page.locator('.response-thinking')).not.toContainText(/兼容|预算/);
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#modal [role=listbox]')).not.toContainText(/自适应|预算|兼容/);
  await page.locator('#modal [data-option-value="high"]').focus();
  await expect(page.locator('#modal [data-option-value="high"]')).toBeFocused();
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
});

test('known SDK Off-only model keeps its protocol compatibility entry editable', async t => {
  const model = {
    modelRef: null,
    label: 'Known Off',
    provider: 'openai',
    model: 'gpt-4.1-mini',
    thinkingLevels: ['off'],
    defaultThinkingLevel: 'off',
    compatibleThinkingProfiles: [{ profile: 'responses-effort-v1', levels: ['off', 'high', 'max'] }],
  };
  let thinking = 'off',
    profile: string | undefined;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return {
        json: {
          contractVersion: 5,
          models: [],
          defaultModel: model,
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        const input = JSON.parse(r.body);
        thinking = input.thinkingLevel;
        profile = input.thinkingProfile ?? undefined;
      }
      return {
        json: {
          sessionId: 'session-1',
          modelRef: null,
          model,
          thinkingLevel: thinking,
          ...(profile ? { thinkingProfile: profile } : {}),
          availability: 'available',
        },
      };
    }
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openSharedChat(page);
  await expectThinkingEditable(page);
  await page.locator('#composer').fill('known-model draft');
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#modal [data-option-value="off"]')).toBeVisible();
  await expect(page.locator('#modal [data-option-value="max"]')).toBeVisible();
  await page.locator('#modal [data-option-value="max"]').click();
  await closeResponseSettings(page);
  await expect.poll(() => requests.filter(r => r.method === 'PATCH').length).toBe(1);
  await expect(page.locator('.response-thinking')).not.toContainText('Compatible');
  await openResponseSettings(page, 'thinking');
  await page.locator('#modal [data-option-value="off"]').click();
  await expect.poll(() => requests.filter(r => r.method === 'PATCH').length).toBe(2);
  await openResponseSettings(page, 'thinking');
  await page.locator('#modal [data-option-value="off"]').click();
  await closeResponseSettings(page);
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 2);
  assert.deepEqual(
    requests.filter(r => r.method === 'PATCH').map(r => JSON.parse(r.body).thinkingProfile),
    ['responses-effort-v1', null],
  );
  await expect(page.locator('#composer')).toHaveValue('known-model draft');
  for (const width of [1920, 390, 360]) {
    await page.setViewportSize({ width, height: width === 1920 ? 1080 : 844 });
    await openResponseSettings(page, 'thinking');
    await expect(page.locator('#modal [data-option-value="max"]')).toBeVisible();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: `/tmp/piwork-thinking-known-off-${width}.png` });
    await closeResponseSettings(page);
    await expect(page.locator('#composer')).toHaveValue('known-model draft');
  }
});

for (const level of ['high', 'off'] as const)
  test(`saved compatible ${level} survives SDK recognition and same-model confirmation`, async t => {
    const unknown = {
      modelRef: null,
      label: 'Future model',
      provider: 'anthropic',
      model: 'future',
      thinkingAvailability: 'unknown',
      thinkingLevels: [],
      defaultThinkingLevel: null,
      compatibleThinkingProfiles: [{ profile: 'messages-adaptive-v1', levels: ['off', 'high'] }],
    };
    const known = {
      modelRef: null,
      label: 'Future model',
      provider: 'anthropic',
      model: 'future',
      thinkingLevels: ['off'],
      defaultThinkingLevel: 'off',
    };
    let recognized = false,
      thinking: string | null = null,
      profile: string | undefined;
    const { page, requests } = await fixture(t, r => {
      const model = recognized ? known : unknown;
      if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
      if (r.path.endsWith('/chat-models'))
        return {
          json: {
            contractVersion: 4,
            models: [],
            defaultModel: model,
            availability: 'available',
            checkedAt: new Date().toISOString(),
          },
        };
      if (r.path.endsWith('/chat-options')) {
        if (r.method === 'PATCH') {
          const value = JSON.parse(r.body);
          thinking = value.thinkingLevel;
          profile = value.thinkingProfile ?? undefined;
        }
        return {
          json: {
            sessionId: 'session-1',
            modelRef: null,
            model,
            thinkingLevel: thinking,
            ...(profile ? { thinkingProfile: profile } : {}),
            availability: 'available',
          },
        };
      }
    });
    await openSharedChat(page);
    await expectThinkingEditable(page);
    await chooseThinking(page, level);
    await expect.poll(() => requests.filter(r => r.method === 'PATCH').length).toBe(1);
    recognized = true;
    await api(page, "await adapter.loadModels('work-1');");
    await page.locator('#composer').fill('Use the saved compatible Thinking preference');
    await expect(button(page, 'send-message')).toBeEnabled();
    await chooseModel(page, '', true);
    const state = await api(page, "return adapter.modelSelection('work-1','session-1');");
    assert.equal(state.profile, 'messages-adaptive-v1');
    assert.equal(state.thinking, level);
    assert.equal(state.phase, 'clean');
    assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
    await openResponseSettings(page, 'thinking');
    await expect(page.locator('#response-thinking-options [role=option]').first()).toBeEnabled();
    await chooseThinking(page, 'off', true);
    await expect.poll(() => requests.filter(r => r.method === 'PATCH').length).toBe(level === 'off' ? 1 : 2);
    const changed = JSON.parse(requests.filter(r => r.method === 'PATCH').at(-1)!.body);
    assert.equal(changed.thinkingLevel, 'off');
    assert.equal(changed.thinkingProfile, level === 'off' ? 'messages-adaptive-v1' : null);
    await closeResponseSettings(page);
  });

test('switching models during a compatible save requires explicit confirmation of the new model', async t => {
  const first = {
    modelRef: null,
    label: 'First',
    provider: 'openai',
    model: 'future-first',
    thinkingAvailability: 'unknown',
    thinkingLevels: [],
    defaultThinkingLevel: null,
    compatibleThinkingProfiles: [{ profile: 'responses-effort-v1', levels: ['high'] }],
  };
  const second = { ...first, modelRef: 'model-future-second', label: 'Second', model: 'future-second' };
  let release!: () => void;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  t.after(async () => release());
  let ref: string | null = null,
    thinking: string | null = null,
    profile: string | undefined;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return {
        json: {
          contractVersion: 4,
          models: [second],
          defaultModel: first,
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        const value = JSON.parse(r.body);
        if (!requests.filter(x => x.method === 'PATCH' && x.path.endsWith('/chat-options')).slice(1).length) await gate;
        ref = value.modelRef;
        thinking = value.thinkingLevel;
        profile = value.thinkingProfile ?? undefined;
      }
      return {
        json: {
          sessionId: 'session-1',
          modelRef: ref,
          model: ref ? second : first,
          thinkingLevel: thinking,
          ...(profile ? { thinkingProfile: profile } : {}),
          availability: 'available',
        },
      };
    }
  });
  await openSharedChat(page);
  await expectThinkingEditable(page);
  await page.locator('#composer').fill('Preserve this draft while changing models');
  await chooseThinking(page, 'high', true);
  await chooseModel(page, second.modelRef, true);
  release();
  await expect.poll(async () => (await api(page, "return adapter.modelSelection('work-1','session-1');")).phase).toBe('dirty');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  await expect(button(page, 'send-message')).toBeDisabled();
  await expect(page.locator('#modal [data-action=save-model]')).toHaveCount(0);
  await chooseThinking(page, 'high', true);
  await expect.poll(() => requests.filter(r => r.method === 'PATCH').length).toBe(2);
  const changed = JSON.parse(requests.filter(r => r.method === 'PATCH').at(-1)!.body);
  assert.deepEqual(
    [changed.modelRef, changed.thinkingLevel, changed.thinkingProfile],
    [second.modelRef, 'high', 'responses-effort-v1'],
  );
  await closeResponseSettings(page);
  await expect(button(page, 'send-message')).toBeEnabled();
});

test('a new-session model command remains until compatible Thinking is confirmed for the new model', async t => {
  const first = {
    modelRef: null,
    label: 'First',
    provider: 'openai',
    model: 'future-first',
    thinkingAvailability: 'unknown',
    thinkingLevels: [],
    defaultThinkingLevel: null,
    compatibleThinkingProfiles: [{ profile: 'responses-effort-v1', levels: ['high'] }],
  };
  const second = { ...first, modelRef: 'model-future-second', label: 'Second', model: 'future-second' };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/sessions')) return { json: { sessions: [] } };
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return {
        json: {
          contractVersion: 4,
          models: [second],
          defaultModel: first,
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
  });
  await openSharedChat(page);
  await expect(page.locator('.session-identity')).toContainText('No Session yet');

  await chooseThinking(page, 'high');
  await page.locator('#composer').fill('/model');
  await page.locator('#composer').press('Escape');
  await button(page, 'send-message').click();
  await chooseModel(page, second.modelRef, true);
  await expect(page.locator('#composer')).toHaveValue('/model');
  assert.equal(await api(page, "return adapter.modelReady('work-1','');"), false);
  assert.equal(chatWrites(requests).length, 0);
  await chooseThinking(page, 'high', true);
  await expect(page.locator('#composer')).toHaveValue('');
  assert.equal(chatWrites(requests).length, 0);
  await closeResponseSettings(page);
});

test('a rejected compatible request remains visible and the user can adjust settings without resending', async t => {
  const model = {
    modelRef: null,
    label: 'New model',
    provider: 'anthropic',
    model: 'unknown-model',
    thinkingAvailability: 'unknown',
    thinkingLevels: [],
    defaultThinkingLevel: null,
    compatibleThinkingProfiles: [
      { profile: 'messages-adaptive-v1', levels: ['off', 'high'] },
      { profile: 'messages-budget-v1', levels: ['off', 'high'], budgets: { high: 6144 } },
    ],
  };
  const failure = {
    code: 'MODEL_COMPATIBLE_REQUEST_REJECTED',
    message: 'The model provider rejected the request. Check the compatible Thinking settings.',
    retryable: false,
  };
  const run = {
    ...controlRun('run-compatible-rejected', 5, 'session-1', { kind: 'chat' }),
    actualModel: model,
    thinkingLevel: 'high',
    thinkingProfile: 'messages-adaptive-v1',
    error: failure,
  };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return {
        json: {
          contractVersion: 4,
          models: [],
          defaultModel: model,
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    if (r.path.endsWith('/chat-options'))
      return {
        json: {
          sessionId: 'session-1',
          modelRef: null,
          model,
          thinkingLevel: 'high',
          thinkingProfile: 'messages-adaptive-v1',
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: {
            workId: 'work-1',
            sessionId: 'session-1',
            modelPreference: { ...model, availability: 'available' },
            thinkingLevel: 'high',
            thinkingProfile: 'messages-adaptive-v1',
            source: { kind: 'chat' },
          },
          messages: [
            {
              entryId: 'user-rejected',
              runId: 'run-compatible-rejected',
              role: 'user',
              blocks: [{ blockId: 'user-rejected', type: 'text', text: 'Original prompt' }],
            },
          ],
          runs: [run],
        },
      };
    if (r.path === 'works/work-1/runs/run-compatible-rejected') return { json: run };
    return focusFixture(r);
  });
  await expect(page.locator('.message-execution').filter({ hasText: 'The model provider rejected the request' })).toBeVisible();
  await page.locator('#composer').fill('next draft');
  await openResponseSettings(page, 'thinking');
  assert.deepEqual(await page.locator('#modal [role=option]').allTextContents(), ['Normal', 'Off', 'High']);
  await closeResponseSettings(page);
  await expect(page.locator('#composer')).toHaveValue('next draft');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
  assert.equal(requests.filter(r => r.method === 'PATCH' && r.path.endsWith('/chat-options')).length, 0);
  await button(page, 'run-details').click();
  const facts = page.locator('#run-inspector dl').first();
  await expect(facts.locator('dt').filter({ hasText: /^Thinking$/ }).locator('xpath=following-sibling::dd[1]')).toHaveText(
    'High',
  );
  await expect(facts).not.toContainText(/Compatible|Adaptive|Budget/);
});

for (const language of ['en', 'zh-CN'])
  test(`refresh chooses sendable user Session and keeps explicit history (${language})`, async t => {
    const { page, requests } = await fixture(t, r => {
      if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
      if (r.path.endsWith('/chat-models')) return { json: { ...chatModels(), contractVersion: 4 } };
      if (r.path.endsWith('/sessions'))
        return {
          json: {
            sessions: ['session-1', 'session-2', 'session-service'].map(sessionId => ({
              sessionId,
              modelPreference: { ...chatModel, availability: 'available' },
              thinkingLevel: 'off',
              source: { kind: sessionId === 'session-service' ? 'service' : 'chat' },
            })),
          },
        };
      if (r.path.endsWith('/chat-options'))
        return {
          json: {
            sessionId: r.path.split('/')[3],
            modelRef: null,
            model: chatModel,
            thinkingLevel: 'off',
            availability: r.path.includes('/session-1/') ? 'unavailable' : 'available',
          },
        };
      const match = r.path.match(/\/sessions\/(session-[^/]+)\/history$/);
      if (match)
        return {
          json: {
            session: {
              workId: 'work-1',
              sessionId: match[1],
              modelPreference: { ...chatModel, availability: 'available' },
              thinkingLevel: 'off',
              source: { kind: 'chat' },
            },
            messages: [{ role: 'user', text: match[1] === 'session-1' ? 'Old preserved history' : 'New conversation' }],
            runs: [],
          },
        };
    });
    if (language === 'zh-CN') {
      await page.evaluate(() => localStorage.setItem('piwork.ui-locale', 'zh-CN'));
      await page.reload();
    }
    await expect(page.locator('.session-identity').last()).toContainText('New conversation');
    await page.locator('#composer').fill('unsent draft');
    await expect(button(page, 'send-message')).toBeEnabled();
    await page.locator('[data-action="sessions"]').last().click();
    await page.locator('[data-action="select-session"][data-id="session-1"]').click();
    await expect(page.locator('.options-status').first()).toContainText(
      language === 'en' ? 'environment or saved settings' : '环境或已保存设置',
    );
    await expect(page.locator('body')).toContainText('Old preserved history');
    await expect(button(page, 'send-message')).toBeDisabled();
    await expect(page.locator('body')).not.toContainText(language === 'en' ? 'Choose an available model.' : '请选择可用模型。');
    await page.reload();
    await expect(page.locator('.session-identity').last()).toContainText('New conversation');
    assert.equal(requests.filter(r => ['POST', 'PATCH', 'PUT', 'DELETE'].includes(r.method)).length, 0);
    assert.equal(requests.filter(r => r.path.includes('/session-service/chat-options')).length, 0);
  });

test('all unavailable Sessions retain history and expose Session recovery without creating or sending', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: { ...chatModels(), contractVersion: 4 } };
    if (r.path.endsWith('/chat-options'))
      return {
        json: { sessionId: 'session-1', modelRef: null, model: chatModel, thinkingLevel: 'off', availability: 'unavailable' },
      };
  });
  await expect(page.locator('.options-status').first()).toContainText('environment or saved settings');
  await page.locator('#composer').fill('keep this draft');
  await expect(button(page, 'send-message')).toBeDisabled();
  await button(page, 'sessions').click();
  await expect(button(page, 'new-session')).toBeVisible();

  await button(page, 'close-modal').click();
  await expect(page.locator('#composer')).toHaveValue('keep this draft');
  assert.equal(requests.filter(r => ['POST', 'PATCH', 'PUT', 'DELETE'].includes(r.method)).length, 0);
});

for (const code of ['MODEL_AUTHENTICATION_FAILED', 'MODEL_PERMISSION_DENIED']) {
  test(`hosted ${code} retains original Run recovery and Administration only in Account`, requiresNavigation('Works'), async t => {
    const failure = { code, message: 'Synthetic model access failure', retryable: false };
    const run = { ...controlRun('hosted-model-failure', 5, 'session-1', { kind: 'chat' }), error: failure };
    const { page, requests } = await fixture(
      t,
      r => {
        if (r.path === 'session')
          return {
            json: {
              state: 'authenticated',
              generation: 1,
              csrf: 'synthetic-hosted',
              coreUrl: 'http://core.test',
              user: { account: 'fixture', role: 'admin' },
            },
          };
        if (r.path === 'works/work-1/sessions/session-1/history')
          return {
            json: {
              session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
              messages: [
                {
                  entryId: 'hosted-original',
                  runId: 'hosted-model-failure',
                  role: 'user',
                  blocks: [{ blockId: 'hosted-text', type: 'text', text: 'Original hosted prompt' }],
                },
              ],
              runs: [run],
            },
          };
        if (r.path === 'works/work-1/runs/hosted-model-failure') return { json: run };
        return focusFixture(r);
      },
      false,
      true,
      async page => {
        await page.route(base + '/', async route => {
          const response = await route.fetch();
          await route.fulfill({
            response,
            body: (await response.text()).replace('<head>', '<head><meta name="piwork-mode" content="hosted">'),
          });
        });
      },
    );
    const execution = page.locator('.message-execution').filter({ hasText: 'Synthetic model access failure' });
    await expect(execution).toContainText('Works menu');
    await expect(execution).toContainText('Settings');
    await expect(page.locator('a[href="/admin"]')).toHaveCount(0);
    await execution.locator('[data-action="run-details"]').click();
    const inspector = page.locator('#run-inspector');
    await expect(inspector).toContainText('Synthetic model access failure');
    await expect(inspector).toContainText('Works menu');
    await expect(page.locator('a[href="/admin"]')).toHaveCount(0);
    await inspector.getByRole('button', { name: 'Close Run details', exact: true }).click();
    await expect(inspector).toHaveCount(0);
    await expect(page.locator('.work-header [data-action=account]')).toHaveCount(0);
    await expect(page.locator('.work-header').getByRole('link', { name: 'Core settings', exact: true })).toHaveCount(0);
    await backToWorks(page);
    await expect(page.locator('#desktop-sidebar')).toBeVisible();
    await button(page, 'account').click();
    await expect(page.getByRole('menuitem', { name: 'Settings', exact: true })).toBeVisible();
    const entryWrites = requests.filter(r => r.path === 'service-entries' && r.method === 'POST');
    assert.equal(entryWrites.length, 1);
    assert.deepEqual(JSON.parse(entryWrites[0]!.body), { workId: 'work-1', serviceId: 'service-a', port: 80 });
    assert.equal(requests.filter(r => r.method !== 'GET' && !(r.path === 'service-entries' && r.method === 'POST')).length, 0);
  });
}

for (const known of [false, true])
  test(`same Thinking level repairs an unavailable ${known ? 'SDK known' : 'unknown'} Session`, async t => {
    const model = {
      modelRef: null,
      label: 'Model',
      provider: 'anthropic',
      model: 'alias',
      thinkingLevels: known ? ['off', 'high'] : [],
      defaultThinkingLevel: known ? 'off' : null,
      ...(known ? {} : { thinkingAvailability: 'unknown' }),
      compatibleThinkingProfiles: [{ profile: 'messages-adaptive-v1', levels: ['off', 'high'] }],
    };
    let available = false,
      profile: string | undefined;
    const { page, requests } = await fixture(t, r => {
      if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
      if (r.path.endsWith('/chat-models'))
        return {
          json: {
            contractVersion: 5,
            models: [],
            defaultModel: model,
            availability: 'available',
            checkedAt: new Date().toISOString(),
          },
        };
      if (r.path.endsWith('/chat-options')) {
        if (r.method === 'PATCH') {
          const body = JSON.parse(r.body);
          assert.equal(body.thinkingLevel, 'high');
          assert.equal(body.thinkingProfile, known ? null : 'messages-adaptive-v1');
          available = true;
          profile = body.thinkingProfile ?? undefined;
        }
        return {
          json: {
            sessionId: 'session-1',
            modelRef: null,
            model,
            thinkingLevel: 'high',
            ...(profile ? { thinkingProfile: profile } : {}),
            availability: available ? 'available' : 'unavailable',
          },
        };
      }
      if (r.path === 'works/work-1/sessions/session-1/history')
        return {
          json: {
            session: {
              workId: 'work-1',
              sessionId: 'session-1',
              modelPreference: { ...model, availability: available ? 'available' : 'unavailable' },
              thinkingLevel: 'high',
              ...(profile ? { thinkingProfile: profile } : {}),
              source: { kind: 'chat' },
            },
            messages: [],
            runs: [],
          },
        };
    });
    await page.setViewportSize({ width: known ? 1920 : 390, height: known ? 1080 : 844 });
    await openSharedChat(page);
    await expectThinkingEditable(page);
    await page.locator('#composer').fill('Keep this repair draft');
    await expect(button(page, 'send-message')).toBeDisabled();
    await chooseThinking(page, 'high');
    await expect.poll(() => requests.filter(r => r.method === 'PATCH').length).toBe(1);
    await expect(button(page, 'send-message')).toBeEnabled();
    await chooseThinking(page, 'high');
    assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
    await expect(page.locator('#composer')).toHaveValue('Keep this repair draft');
    assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
  });
