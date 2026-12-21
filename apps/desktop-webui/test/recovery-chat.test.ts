import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { openSharedChat } from './work-navigation.js';
import {
  fixture,
  api,
  button,
  chooseModel,
  openResponseSettings,
  closeResponseSettings,
  chatModel,
  chatWrites,
  chatModels,
  chatOptions,
  expectThinkingEditable,
  chooseThinking,
  mtime1,
  focusFixture,
  controlRun,
  beginExpiredRun,
  controlFixture,
  controlRequest,
  deferred,
} from './recovery-fixture.js';

test('Brain model save lost reply blocks sending and reads the original Session without PATCH replay', async t => {
  const preference = {
    modelRef: 'model-test-0000000001',
    label: 'Test model',
    provider: 'fixture',
    model: 'one',
    availability: 'available',
  };
  let saved = false;
  const { page, requests } = await fixture(t, r => {
    if (r.method === 'GET' && r.path.endsWith('/chat-options') && saved)
      return {
        json: {
          sessionId: 'session-1',
          modelRef: preference.modelRef,
          thinkingLevel: 'off',
          model: preference,
          availability: 'available',
        },
      };
    if (r.method === 'PATCH' && r.path.endsWith('/sessions/session-1/chat-options')) {
      saved = true;
      return { abort: true };
    }
    if (r.path.endsWith('/sessions/session-1/history'))
      return {
        json: {
          session: {
            workId: 'work-1',
            sessionId: 'session-1',
            modelPreference: saved ? preference : null,
            source: { kind: 'chat' },
          },
          messages: [],
          runs: [],
        },
      };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('keep my message');
  await chooseModel(page, 'model-test-0000000001');
  await expect(button(page, 'send-message')).toBeDisabled();
  await expect(button(page, 'check-session-model')).toBeVisible();
  await expect(button(page, 'send-message')).toBeDisabled();
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/runs')).length, 0);
  await button(page, 'check-session-model').click();
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('#composer')).toHaveValue('keep my message');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  assert.equal(await api(page, "return adapter.getWork('work-1').sessions[0].modelPreference.modelRef"), preference.modelRef);
});

test('Brain saving preference survives a concurrent Session refresh and does not alter accepted Run metadata', async t => {
  let release!: () => void;
  const gate = new Promise<void>(r => (release = r));
  t.after(async () => release());
  const model = { modelRef: 'model-test-0000000001', label: 'Test model', provider: 'fixture', model: 'one' };
  const { page } = await fixture(t, async r => {
    if (r.method === 'PATCH' && r.path.endsWith('/sessions/session-1/chat-options')) {
      await gate;
      return {
        json: {
          workId: 'work-1',
          sessionId: 'session-1',
          modelRef: model.modelRef,
          model,
          thinkingLevel: 'off',
          availability: 'available',
        },
      };
    }
    if (r.path.endsWith('/sessions/session-1/history'))
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
          messages: [],
          runs: [
            {
              runId: 'run-original',
              sessionId: 'session-1',
              state: 4,
              actualModel: { ...model, model: 'original' },
              source: { kind: 'chat' },
            },
          ],
        },
      };
  });
  await api(
    page,
    "adapter.selectModel('work-1','session-1','model-test-0000000001'); window.modelSave=adapter.saveModel('work-1','session-1');",
  );
  await api(page, "await adapter.loadSessions('work-1')");
  release();
  await api(page, 'await window.modelSave');
  assert.equal(await api(page, "return adapter.modelSelection('work-1','session-1').phase"), 'clean');
  assert.equal(await api(page, "return adapter.getWork('work-1').sessions[0].modelPreference.modelRef"), model.modelRef);
  assert.equal(await api(page, "return adapter.getWork('work-1').sessions[0].runs[0].actualModel.model"), 'original');
});

test('Brain rejected preference preserves confirmed value and message; foreign Session reply cannot confirm', async t => {
  let foreign = false;
  const { page, requests } = await fixture(t, r => {
    if (r.method === 'PATCH' && r.path.endsWith('/sessions/session-1/chat-options'))
      return foreign
        ? {
            json: {
              workId: 'work-foreign',
              sessionId: 'another-session',
              modelRef: 'model-test-0000000001',
              thinkingLevel: 'off',
            },
          }
        : { status: 409, json: { code: 'MODEL_UNAVAILABLE', message: 'Model was disabled' } };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('draft survives');
  await chooseModel(page, 'model-test-0000000001');
  await expect(button(page, 'save-model')).toBeVisible();
  assert.equal(await api(page, "return adapter.getWork('work-1').sessions[0].modelPreference.modelRef"), null);
  await expect(page.locator('#composer')).toHaveValue('draft survives');
  await expect(button(page, 'send-message')).toBeDisabled();
  foreign = true;
  await button(page, 'save-model').click();
  await expect(button(page, 'check-session-model')).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 2);
});

test('multi-provider Chat keeps other models and Thinking selectable when the Work default is unavailable', async t => {
  const alternative = {
    ...chatModel,
    modelRef: 'model-provider-00000001',
    label: 'Other provider / Reasoning',
    provider: 'openai',
    model: 'gpt-5.1',
  };
  let ref: string | null = null,
    thinking = 'high';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return {
        json: {
          contractVersion: 2,
          models: [alternative],
          defaultModel: null,
          defaultUnavailableReason: 'Work default is disabled.',
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        const input = JSON.parse(r.body);
        ref = input.modelRef;
        thinking = input.thinkingLevel;
      }
      return {
        json: {
          sessionId: 'session-1',
          modelRef: ref,
          thinkingLevel: thinking,
          model: ref ? alternative : chatModel,
          availability: ref ? 'available' : 'unavailable',
          checkedAt: new Date().toISOString(),
        },
      };
    }
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('draft survives default revocation');
  await expect(button(page, 'send-message')).toBeDisabled();
  await openResponseSettings(page, 'model');
  await expect(page.locator('#modal')).toContainText('Work default is disabled');
  await page.locator(`[data-option-value="${alternative.modelRef}"]`).click();
  await expect.poll(() => ref).toBe(alternative.modelRef);
  await expect(page.locator('#thinking-settings-trigger')).toContainText('High');
  await closeResponseSettings(page);
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('#composer')).toHaveValue('draft survives default revocation');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
  assert.equal(thinking, 'high');
});

test('multi-provider empty catalog preserves draft and saved Thinking through disable and reenable', async t => {
  const alternative = {
    ...chatModel,
    modelRef: 'model-provider-00000001',
    label: 'Provider / Saved model',
    provider: 'openai',
    model: 'gpt-5.1',
  };
  let enabled = true,
    readFailure = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return readFailure
        ? { status: 503, json: { code: 'MODEL_LIST_UNAVAILABLE', message: 'Fixture read failed.' } }
        : {
            json: {
              contractVersion: 2,
              models: enabled ? [alternative] : [],
              defaultModel: null,
              defaultUnavailableReason:
                'No enabled models are available. Ask an administrator to enable a provider and model in AI models.',
              availability: 'available',
              checkedAt: new Date().toISOString(),
            },
          };
    if (r.path.endsWith('/chat-options'))
      return {
        json: {
          sessionId: 'session-1',
          modelRef: alternative.modelRef,
          thinkingLevel: 'high',
          model: alternative,
          availability: enabled ? 'available' : 'unavailable',
          checkedAt: new Date().toISOString(),
        },
      };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('preserved across all models disabled');
  await expect(button(page, 'send-message')).toBeEnabled();
  enabled = false;
  await api(page, "await adapter.loadModels('work-1');");
  await openResponseSettings(page);
  await expect(page.locator('#response-settings-status')).toContainText('No enabled models');
  await expect(page.locator('#response-settings-status')).not.toContainText('Models are unconfirmed');
  await expect(button(page, 'send-message')).toBeDisabled();
  const selection = await api(page, "return adapter.modelSelection('work-1','session-1');");
  assert.equal(selection.ref, alternative.modelRef);
  assert.equal(selection.thinking, 'high');
  await closeResponseSettings(page);
  await expect(page.locator('#composer')).toHaveValue('preserved across all models disabled');
  await expect(page.locator('#messages')).toContainText('original prompt');
  enabled = true;
  await api(page, "await adapter.loadModels('work-1');");
  await expect(button(page, 'send-message')).toBeEnabled();
  await openResponseSettings(page);
  await expect(page.locator('#thinking-settings-trigger')).toContainText('High');
  await closeResponseSettings(page);
  readFailure = true;
  await api(page, "await adapter.loadModels('work-1').catch(()=>{});");
  await openResponseSettings(page);
  await expect(page.locator('#response-settings-status')).toContainText('Models are unconfirmed');
  await closeResponseSettings(page);
  assert.equal(chatWrites(requests).length, 0);
  await expect(page.locator('#composer')).toHaveValue('preserved across all models disabled');
});

test('multi-provider Chat explains capability and SDK recovery without offering unsupported models', async t => {
  const unavailableModels = [
    {
      modelRef: 'model-custom-00000001',
      label: 'Provider / Custom',
      provider: 'openai',
      model: 'custom',
      reason: 'capabilities-unconfirmed',
      recovery: 'Capabilities unconfirmed. Ask an administrator to configure a compatible model definition in AI models.',
    },
    {
      modelRef: 'model-unsupported-00001',
      label: 'Provider / New model',
      provider: 'openai',
      model: 'new-model',
      reason: 'sdk-unsupported',
      recovery:
        'Unsupported by this Work Agent. Ask an administrator to check the model definition or update the Agent image, then Apply.',
    },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: { ...chatModels(), contractVersion: 2, unavailableModels } };
    if (r.path.endsWith('/chat-options')) return { json: chatOptions('high') };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('draft with compatibility hints');
  await openResponseSettings(page, 'model');
  await expect(page.locator('#response-settings-status')).toContainText('Provider / Custom: Capabilities unconfirmed');
  await expect(page.locator('#response-settings-status')).toContainText('AI models');
  await expect(page.locator('#response-settings-status')).toContainText('Agent image, then Apply');
  await expect(page.locator('[data-option-value="model-custom-00000001"]')).toHaveCount(0);
  await expect(page.locator('#thinking-settings-trigger')).toContainText('High');
  await closeResponseSettings(page);
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('#composer')).toHaveValue('draft with compatibility hints');
  assert.equal(chatWrites(requests).length, 0);
});

test('multi-provider Chat contract retains active resource commands and explicit text semantics', async t => {
  const submitted: Record<string, any>[] = [];
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/commands'))
      return {
        json: {
          contractVersion: 1,
          commands: [
            { kind: 'skill', command: '/skill:managed', name: 'managed', description: 'Active skill', sourceName: 'managed' },
          ],
          checkedAt: new Date().toISOString(),
        },
      };
    if (r.path.endsWith('/chat-options'))
      return {
        json: {
          sessionId: 'session-1',
          modelRef: null,
          thinkingLevel: 'off',
          model: chatModel,
          availability: 'available',
          checkedAt: new Date().toISOString(),
        },
      };
    if (r.path.endsWith('/runs') && r.method === 'POST') {
      submitted.push(JSON.parse(r.body));
      return { status: 409, json: { code: 'WORK_BUSY', message: 'Fixture rejected acceptance after checking the request.' } };
    }
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('/skill:managed preserved');
  await expect(button(page, 'send-message')).toBeEnabled();
  await page.locator('#composer').press('Escape');
  await button(page, 'send-message').click();
  await expect.poll(() => submitted.length).toBe(1);
  assert.equal(submitted[0]!.inputMode, 'command');
  assert.equal(submitted[0]!.prompt, '/skill:managed preserved');
  await page.locator('#composer').fill('ordinary text');
  await button(page, 'send-message').click();
  await expect.poll(() => submitted.length).toBe(2);
  assert.equal(submitted[1]!.inputMode, 'text');
});

test('UX composer serializes complete pairs, retains latest revision, and defaults work with an empty catalog', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  let active = 0,
    max = 0;
  const pairs: any[] = [];
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/chat-options') && r.method === 'PATCH') {
      const pair = JSON.parse(r.body);
      pairs.push(pair);
      max = Math.max(max, ++active);
      if (pairs.length === 1) await gate;
      active--;
      return { json: chatOptions(pair.thinkingLevel) };
    }
  });
  await openSharedChat(page);
  await expectThinkingEditable(page);
  await page.locator('#composer').fill('draft survives');
  await expect(button(page, 'send-message')).toBeEnabled();
  await page.locator('#composer').fill('draft survives');
  await chooseThinking(page, 'low', true);
  await chooseThinking(page, 'high', true);
  await expect(page.locator('#thinking-settings-trigger')).toContainText('High');
  await expect(page.locator('#modal .options-status')).toContainText('Saving');
  await closeResponseSettings(page);
  await expect(button(page, 'send-message')).toBeDisabled();
  assert.equal(pairs.length, 1);
  release();
  await expect(button(page, 'send-message')).toBeEnabled();
  assert.deepEqual(pairs, [
    { modelRef: null, thinkingLevel: 'low', thinkingProfile: null },
    { modelRef: null, thinkingLevel: 'high', thinkingProfile: null },
  ]);
  assert.equal(max, 1);
  await expect(page.locator('#composer')).toHaveValue('draft survives');
  assert.equal(await button(page, 'save-model').count(), 0);
});

test('UX unknown options only read original pair and never resend PATCH', async t => {
  let saved = 'off';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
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
  await page.locator('#composer').fill('keep draft');
  await chooseThinking(page, 'high');
  await expect(button(page, 'check-session-model')).toBeVisible();
  await expect(button(page, 'send-message')).toBeDisabled();
  await button(page, 'check-session-model').click();
  await expect(button(page, 'send-message')).toBeEnabled();
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
  await expect(page.locator('.response-thinking')).toHaveText('High');
  await expect(page.locator('#composer')).toHaveValue('keep draft');
});

test('UX slash menu fills on Enter, executes on next submit, preserves arguments and excludes Service identity', async t => {
  const commands = [
    { kind: 'prompt', command: '/review', name: 'review', description: 'Review supplied files', sourceName: 'Work prompts' },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/commands')) return { json: { contractVersion: 1, commands, checkedAt: new Date().toISOString() } };
    if (r.path === 'works/work-1/runs' && r.method === 'POST')
      return { json: { run: { runId: 'run-command', sessionId: 'session-1', state: 1 } } };
    if (r.path.endsWith('/events')) return { abort: true };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('/rev');
  await expect(button(page, 'send-message')).toBeEnabled();
  await expect(page.locator('[role=option]').filter({ hasText: '/review' })).toBeVisible();
  await page.locator('#composer').press('Enter');
  await expect(page.locator('#composer')).toHaveValue('/review ');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  await page.locator('#composer').fill('/review "first argument"\tsecond');
  await button(page, 'chat-input-options').click();
  await page.locator('#include-identity').check();
  await button(page, 'close-modal').click();
  await page.locator('#composer').press('Enter');
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/runs').length).toBe(1);
  const body = JSON.parse(requests.find(r => r.path === 'works/work-1/runs')!.body);
  assert.equal(body.inputMode, 'command');
  assert.equal(body.prompt, '/review "first argument"\tsecond');
  assert.ok(body.submissionKey);
  assert.ok(!body.prompt.includes('Selected Service'));
});

test('UX web commands open controls without a Run, reject arguments and allow literal slash', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/commands')) return { json: { contractVersion: 1, commands: [], checkedAt: new Date().toISOString() } };
    if (r.path.endsWith('/runs') && r.method === 'POST')
      return { json: { run: { runId: 'run-literal', sessionId: 'session-1', state: 1 } } };
    if (r.path.endsWith('/events')) return { abort: true };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('/model');
  await expect(button(page, 'send-message')).toBeEnabled();
  await page.locator('#composer').press('Escape');
  await button(page, 'send-message').click();
  await expect(page.locator('#modal')).toHaveAccessibleName('Model');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  await expect(page.locator('#composer')).toHaveValue('/model');
  await page.keyboard.press('Escape');
  await expect(page.locator('#composer')).toBeFocused();
  await page.locator('#composer').fill('/new extra');
  await button(page, 'send-message').click();
  await expect(page.locator('#composer')).toHaveValue('/new extra');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  await page.locator('#composer').fill('/arbitrary extension');
  await button(page, 'toggle-slash-mode').click();
  await button(page, 'send-message').click();
  const body = JSON.parse(requests.find(r => r.path.endsWith('/runs') && r.method === 'POST')!.body);
  assert.equal(body.inputMode, 'text');
  assert.equal(body.prompt, '/arbitrary extension');
});

test('UX lost creation uses its original key; not-found stays unknown and recovery never submits a Run', async t => {
  let found = false,
    key = '';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/sessions')) {
      if (r.method === 'POST') {
        key = JSON.parse(r.body).idempotencyKey;
        return { abort: true };
      }
      return { json: { sessions: [] } };
    }
    if (r.path.includes('/sessions/submissions/'))
      return {
        json: found
          ? {
              kind: 'session',
              key,
              status: 'accepted',
              session: { workId: 'work-1', sessionId: 'session-recovered', modelPreference: null, thinkingLevel: 'off' },
            }
          : { kind: 'session', key, status: 'not-found' },
      };
    if (r.path.endsWith('/sessions/session-recovered/history'))
      return { json: { session: { workId: 'work-1', sessionId: 'session-recovered' }, messages: [], runs: [] } };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('original draft');
  await expect(button(page, 'send-message')).toBeEnabled();
  await chooseThinking(page, 'high');
  await button(page, 'send-message').click();
  await expect(button(page, 'check-session-creation')).toBeVisible();
  await button(page, 'check-session-creation').click();
  await expect(button(page, 'send-message')).toBeDisabled();
  found = true;
  await button(page, 'check-session-creation').click();
  await expect.poll(() => api(page, "return adapter.getWork('work-1').sessions.length")).toBe(1);
  await expect(page.locator('.response-thinking')).toHaveText('High');
  await expect(page.locator('#composer')).toHaveValue('original draft');
  await expect(page.locator('#messages .chat-welcome')).toBeVisible();
  assert.ok(requests.some(r => r.method === 'GET' && r.path.endsWith('/sessions/session-recovered/history')));
  await expect(button(page, 'send-message')).toBeDisabled();
  await expect(button(page, 'save-model')).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
  assert.equal(requests.filter(r => r.method === 'POST').length, 1);
  assert.ok(key);
  assert.equal(requests.filter(r => r.path.endsWith('/runs')).length, 0);
  assert.equal(await api(page, "return adapter.getWork('work-1').sessions[0].id"), 'session-recovered');
});

test('busy submission recovers the original Run and cancellation instead of presenting legacy rate limiting or replaying', async t => {
  let active = false;
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const run = {
    workId: 'work-1',
    sessionId: 'session-1',
    runId: 'run-existing',
    submissionKey: 'original',
    state: 2,
    acceptedAt: mtime1,
  };
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      active = true;
      return { status: 429, json: { code: 'RATE_LIMITED', message: 'rate limited' } };
    }
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, thinkingLevel: 'off' },
          messages: [],
          runs: active ? [run] : [],
        },
      };
    if (r.path === 'works/work-1/runs/run-existing/events') {
      await gate;
      return { body: '', headers: { 'Content-Type': 'application/x-ndjson' } };
    }
    if (r.path === 'works/work-1/runs/run-existing') return { json: run };
  });
  await openSharedChat(page);
  await api(page, "await adapter.loadModels('work-1');");
  const error = await api(
    page,
    "try{await adapter.send('work-1','session-1','new prompt',false);}catch(e){return {code:e.code,message:e.message};}",
  );
  assert.equal(error.code, 'WORK_BUSY');
  assert.match(error.message, /already active.*Cancel run/);
  await expect(button(page, 'cancel-run')).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 1);
});

test('late known default capabilities initialize only the untouched new-session draft to the confirmed SDK suggestion', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const model = {
    ...chatModel,
    model: 'claude-opus-5',
    label: 'Opus 5',
    thinkingLevels: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
    defaultThinkingLevel: 'minimal',
  };
  const { page, requests } = await fixture(
    t,
    async r => {
      if (r.path.endsWith('/sessions')) return { json: { sessions: [] } };
      if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
      if (r.path.endsWith('/chat-models')) {
        await gate;
        return {
          json: {
            contractVersion: 1,
            models: [],
            defaultModel: model,
            checkedAt: new Date().toISOString(),
            availability: 'available',
          },
        };
      }
      return focusFixture(r);
    },
    false,
    false,
  );
  await expect(page.locator('iframe')).toBeVisible();
  await openSharedChat(page);
  await page.locator('#composer').fill('new session draft');
  await api(page, "adapter.modelSelection('work-1','');");
  release();
  await expect.poll(async () => api(page, "return adapter.modelSelection('work-1','').thinking;")).toBe('minimal');
  await openResponseSettings(page);
  await expect(page.locator('#thinking-settings-trigger')).toContainText('Minimal');
  await closeResponseSettings(page);
  await expect(page.locator('#composer')).toHaveValue('new session draft');
  assert.equal(chatWrites(requests).length, 0);
});

test('explicit creation confirms an untouched SDK suggestion and lost acceptance retains it without replay', async t => {
  for (const lost of [false, true])
    await t.test(lost ? 'lost acceptance' : 'confirmed acceptance', async t => {
      const model = {
        ...chatModel,
        model: 'claude-opus-5',
        thinkingLevels: ['minimal', 'high'],
        defaultThinkingLevel: 'minimal',
      };
      let created = false,
        saved = 'off';
      const { page, requests } = await fixture(t, r => {
        if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
        if (r.path.endsWith('/chat-models'))
          return {
            json: {
              contractVersion: 1,
              models: [],
              defaultModel: model,
              checkedAt: new Date().toISOString(),
              availability: 'available',
            },
          };
        if (r.path === 'works/work-1/sessions') {
          if (r.method === 'POST') {
            created = true;
            return lost
              ? { abort: true }
              : { json: { workId: 'work-1', sessionId: 'session-new', thinkingLevel: 'off', modelPreference: null } };
          }
          return { json: { sessions: created ? [{ sessionId: 'session-new' }] : [] } };
        }
        if (r.path.includes('/sessions/submissions/'))
          return {
            json: {
              kind: 'session',
              key: r.path.split('/').at(-1),
              status: 'accepted',
              session: { workId: 'work-1', sessionId: 'session-new', thinkingLevel: 'off', modelPreference: null },
            },
          };
        if (r.path.endsWith('/session-new/chat-options')) {
          if (r.method === 'PATCH') saved = JSON.parse(r.body).thinkingLevel;
          return {
            json: {
              sessionId: 'session-new',
              modelRef: null,
              model,
              thinkingLevel: saved,
              availability: 'available',
              checkedAt: new Date().toISOString(),
            },
          };
        }
      });
      await openSharedChat(page);
      await api(page, "await adapter.loadModels('work-1');adapter.modelSelection('work-1','');");
      await api(page, "try{await adapter.newSession('work-1');}catch{};");
      if (lost) {
        await api(page, "await adapter.recoverSessionCreation('work-1');");
        const state = await api(page, "return adapter.modelSelection('work-1','session-new');");
        assert.equal(state.thinking, 'minimal');
        assert.equal(state.phase, 'dirty');
        assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
      }
      await api(page, "await adapter.saveModel('work-1','session-new');");
      assert.equal(saved, 'minimal');
      assert.equal((await api(page, "return adapter.modelSelection('work-1','session-new');")).phase, 'clean');
      assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'works/work-1/sessions').length, 1);
      assert.equal(requests.filter(r => r.method === 'PATCH').length, 1);
      assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
    });
});

test('model authentication failure stays visible in Run history with role-appropriate guidance', async t => {
  for (const role of ['user', 'admin'] as const)
    await t.test(role, async t => {
      const failure = {
        code: 'MODEL_AUTHENTICATION_FAILED',
        message: 'Model authentication failed. Check the API Key.',
        retryable: false,
      };
      const run = { ...controlRun('run-auth', 5, 'session-1', { kind: 'chat' }), error: failure };
      const { page, requests } = await fixture(t, r => {
        if (r.path === 'session')
          return {
            json: {
              state: 'authenticated',
              generation: 1,
              csrf: 'local-session-csrf',
              coreUrl: 'http://core.test',
              user: { account: 'fixture', role },
            },
          };
        if (r.path === 'works/work-1/sessions/session-1/history')
          return {
            json: {
              session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
              messages: [
                {
                  entryId: 'user-auth',
                  runId: 'run-auth',
                  role: 'user',
                  blocks: [{ blockId: 'user-auth', type: 'text', text: 'Original prompt' }],
                },
              ],
              runs: [run],
            },
          };
        if (r.path === 'works/work-1/runs/run-auth') return { json: run };
        return focusFixture(r);
      });
      const execution = page.locator('.message-execution').filter({ hasText: 'Model authentication failed' });
      await expect(execution).toContainText(
        role === 'admin' ? 'Open Administration on the connected Core' : 'Ask an administrator',
      );
      await execution.locator('[data-action="run-details"]').click();
      await expect(page.locator('#run-inspector')).toContainText('Model authentication failed');
      await expect(page.locator('#run-inspector')).toContainText(role === 'admin' ? 'Open Administration' : 'Ask an administrator');
      assert.equal(requests.filter(r => r.path === 'logout' || (r.path.endsWith('/runs') && r.method === 'POST')).length, 0);
    });
});

test('model authentication classification survives live events and original Run readback', async t => {
  const failure = {
    code: 'MODEL_AUTHENTICATION_FAILED',
    message: 'Model authentication failed. Check the API Key.',
    retryable: false,
  };
  const run = { ...controlRun('run-auth-live', 5, 'session-1', { kind: 'chat' }), error: failure };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/runs/run-auth-live/events')
      return {
        body: JSON.stringify({ sequence: '1', kind: { $case: 'state', state: { state: 5, error: failure } } }) + '\n',
        headers: { 'Content-Type': 'application/x-ndjson' },
      };
    if (r.path === 'works/work-1/runs/run-auth-live') return { json: run };
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
          messages: [
            {
              entryId: 'user-live',
              runId: 'run-auth-live',
              role: 'user',
              blocks: [{ blockId: 'user-live', type: 'text', text: 'Original prompt' }],
            },
          ],
          runs: [run],
        },
      };
    return focusFixture(r);
  });
  await api(
    page,
    "adapter.getWork('work-1').run={id:'run-auth-live',sessionId:'session-1',status:'running',cursor:0,created:'',source:{kind:'chat'}};await adapter.resumeRun('work-1');",
  );
  assert.equal(await api(page, "return adapter.getWork('work-1').run.errorCode"), 'MODEL_AUTHENTICATION_FAILED');
  assert.equal(await api(page, "return adapter.getWork('work-1').run.errorRetryable"), false);
  await expect(page.locator('.message-execution').filter({ hasText: 'Model authentication failed' })).toContainText(
    'Ask an administrator',
  );
  assert.equal(requests.filter(r => r.path === 'logout' || (r.path.endsWith('/runs') && r.method === 'POST')).length, 0);
});

test('expired Run cursor restores model permission failure without resending', async t => {
  const failure = {
    code: 'MODEL_PERMISSION_DENIED',
    message: 'Model access was denied. Check model permissions.',
    retryable: false,
  };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/runs/original-run/events')) return { status: 410 };
    if (r.path.endsWith('/runs/original-run')) return { json: { run: { state: 5, error: failure } } };
    if (r.path.endsWith('/sessions/session-1/history'))
      return { json: { messages: [{ role: 'user', text: 'original prompt' }] } };
  });
  await beginExpiredRun(page);
  const run = await api(page, "return adapter.getWork('work-1').run");
  assert.equal(run.errorCode, 'MODEL_PERMISSION_DENIED');
  assert.equal(run.errorRetryable, false);
  assert.equal(run.executionError, failure.message);
  assert.equal(requests.filter(r => r.path === 'logout' || (r.path.endsWith('/runs') && r.method === 'POST')).length, 0);
});

test('legacy Run error is shown without inventing an authentication category', async t => {
  const run = {
    ...controlRun('run-old-agent', 5, 'session-1', { kind: 'chat' }),
    error: { code: 'MODEL_EXECUTION_FAILED', message: 'The model execution failed.', retryable: true },
  };
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
          messages: [
            {
              entryId: 'user-old',
              runId: 'run-old-agent',
              role: 'user',
              blocks: [{ blockId: 'user-old', type: 'text', text: 'Original prompt' }],
            },
          ],
          runs: [run],
        },
      };
    if (r.path === 'works/work-1/runs/run-old-agent') return { json: run };
    return focusFixture(r);
  });
  const execution = page.locator('.message-execution').filter({ hasText: 'The model execution failed.' });
  await expect(execution).toBeVisible();
  await expect(execution).not.toContainText('Ask an administrator');
  await expect(execution).not.toContainText('API Key');
});

for (const target of [
  { session: 'session-1', source: { kind: 'chat' } },
  { session: 'session-other', source: { kind: 'chat' } },
  { session: 'session-auto', source: { kind: 'service', serviceName: 'Tool A' } },
])
  test(`Controls Stop and send binds ${target.session} and keeps the user Session and later edits`, async t => {
    let active: any = controlRun('old-run', 2, target.session, target.source),
      release!: () => void,
      submitted = false;
    const gate = new Promise<void>(resolve => (release = resolve));
    t.after(() => release());
    const { page, requests } = await fixture(t, async r => {
      if (r.path.endsWith('/runs/active')) return { json: { run: active } };
      if (r.path.endsWith('/runs') && r.method === 'POST') {
        submitted = true;
        await gate;
        const input = JSON.parse(r.body);
        active = null;
        return {
          status: 202,
          json: { run: { ...controlRun('new-run', 4, 'session-1', { kind: 'chat' }), submissionKey: input.submissionKey } },
        };
      }
      if (r.path.endsWith('/runs/new-run/events')) return { body: '', headers: { 'Content-Type': 'application/x-ndjson' } };
      if (r.path.endsWith('/runs/new-run')) return { json: controlRun('new-run', 4, 'session-1', { kind: 'chat' }) };
      return controlFixture(r);
    });
    await openSharedChat(page);
    await page.locator('#composer').fill('First message');
    await expect(page.getByRole('button', { name: 'Stop and send', exact: true })).toBeEnabled();
    await page.locator('#composer').fill('First message');
    await page.locator('#composer').press('Shift+Enter');
    assert.equal(chatWrites(requests).length, 0);
    await page.locator('#composer').fill('First message');
    if (target.session === 'session-1') await page.locator('#composer').press('Enter');
    else await button(page, 'send-message').click();
    await expect.poll(() => submitted).toBe(true);
    await expect(page.locator('.message-submission.sending')).toHaveAttribute('aria-label', /Stopping the previous Run/);
    await page.locator('#composer').fill('Later edit');
    release();
    await expect.poll(() => api(page, "return adapter.getWork('work-1').run?.id")).toBe('new-run');
    await expect(page.locator('#composer')).toHaveValue('Later edit');
    const posts = requests.filter(r => r.path.endsWith('/runs') && r.method === 'POST');
    assert.equal(posts.length, 1);
    assert.equal(JSON.parse(posts[0]!.body).cancelRunId, 'old-run');
    assert.equal(JSON.parse(posts[0]!.body).sessionId, 'session-1');
    assert.equal(JSON.parse(posts[0]!.body).prompt, 'First message');
    assert.equal(requests.filter(r => r.path.endsWith('/cancel')).length, 0);
    assert.equal(
      requests.filter(r => r.path.endsWith(`/sessions/${target.session}`) && target.session !== 'session-1').length,
      0,
    );
  });

test('Controls timeout preserves draft and late old completion cannot send; unknown acceptance uses original key GET', async t => {
  let mode = 'timeout',
    active: any = controlRun(),
    originalKey = '';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/runs/active')) return { json: { run: active } };
    if (r.path.endsWith('/runs') && r.method === 'POST') {
      originalKey = JSON.parse(r.body).submissionKey;
      return mode === 'timeout'
        ? {
            status: 409,
            json: {
              code: 'CANCEL_TIMEOUT',
              message: 'The previous Run has not stopped; your message was not sent. Check its status',
            },
          }
        : { abort: true };
    }
    if (r.path.includes('/runs/submissions/'))
      return {
        json: {
          kind: 'run',
          status: 'accepted',
          key: originalKey,
          run: { ...controlRun('recovered-run', 4, 'session-1', { kind: 'chat' }), submissionKey: originalKey },
        },
      };
    if (r.path.endsWith('/runs/recovered-run/events')) return { body: '', headers: { 'Content-Type': 'application/x-ndjson' } };
    if (r.path.endsWith('/runs/recovered-run')) return { json: controlRun('recovered-run', 4, 'session-1', { kind: 'chat' }) };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('Keep original');
  await expect(button(page, 'send-message')).toBeEnabled();
  await button(page, 'send-message').click();
  await page.locator('.message-submission.failed button').click();
  await expect(page.locator('#modal')).toContainText('your message was not sent');
  await page.keyboard.press('Escape');
  await expect(page.locator('#composer')).toHaveValue('Keep original');
  await expect(
    page.locator('.message.user').filter({ hasText: 'Keep original' }).locator('.message-submission.failed button'),
  ).toHaveAttribute('aria-label', 'Message not sent');
  active = null;
  await api(page, "await adapter.loadActiveRun('work-1',true)");
  assert.equal(requests.filter(r => r.path.endsWith('/runs') && r.method === 'POST').length, 1);
  await expect(button(page, 'send-message')).toHaveAttribute('aria-label', 'Send message');
  mode = 'lost';
  active = controlRun();
  await api(page, "await adapter.loadActiveRun('work-1',true)");
  await button(page, 'send-message').click();
  await page.locator('.message-submission.unknown button').click();
  await expect(button(page, 'check-chat-submission')).toBeVisible();
  await expect(page.locator('.message-submission.unknown button')).toHaveAttribute('aria-label', 'Message status unconfirmed');
  await page.keyboard.press('Escape');
  await page.locator('#composer').fill('Next draft');
  await page.locator('.message-submission.unknown button').click();
  await button(page, 'check-chat-submission').click();
  await expect(page.locator('#composer')).toHaveValue('Next draft');
  await expect.poll(() => api(page, "return adapter.getWork('work-1').run?.id")).toBe('recovered-run');
  assert.equal(requests.filter(r => r.path.endsWith('/runs') && r.method === 'POST').length, 2);
  assert.equal(requests.filter(r => r.path.includes('/runs/submissions/')).length, 1);
  assert.ok(requests.some(r => r.path.endsWith(`/runs/submissions/${originalKey}`)));
});

test('Controls historical Run information is on demand and never replaces the current observation or shows IDs in the body', async t => {
  const old = controlRun('historical-run', 4, 'session-1', { kind: 'chat' });
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/sessions/session-1/history'))
      return {
        json: {
          session: { sessionId: 'session-1', workId: 'work-1', modelPreference: null },
          messages: [{ role: 'user', text: 'Original prompt' }],
          runs: [old],
        },
      };
    if (r.path.endsWith('/runs/historical-run')) return { json: old };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await expect(page.locator('#messages .run-history')).toHaveCount(0);
  assert.ok(!(await page.locator('#messages').textContent())!.includes('historical-run'));
  const current = await api(page, "return adapter.getWork('work-1').run?.id || null");
  const details = page.locator('[data-action=run-details][data-run-id=historical-run]');
  await expect(details).toHaveCount(1);
  if (!(await details.isVisible())) await page.locator('.unmatched-executions > details > summary').click();
  await details.click();
  await expect(page.locator('#run-inspector')).toContainText('Actual model');
  await expect(page.locator('#run-inspector')).toContainText('High');
  assert.equal(await api(page, "return adapter.getWork('work-1').run?.id || null"), current);
  assert.equal(chatWrites(requests).length, 0);
});

test('Run rail: a late read for a previous selection cannot replace the current facts or reopen its rail', async t => {
  const old = controlRun('older-view', 4, 'session-1', { kind: 'chat' });
  const recent = { ...controlRun('recent-view', 5, 'session-1', { kind: 'chat' }), acceptedAt: '2026-10-12T00:10:00Z' };
  const held = deferred();
  const closePending = deferred();
  t.after(async () => {
    held.resolve();
    closePending.resolve();
  });
  let oldReads = 0, recentReads = 0;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions/session-1/history')) return { json: { session: { sessionId: 'session-1', workId: 'work-1' },
      messages: [old, recent].map(run => ({ runId: run.runId, role: 'assistant', text: run.runId === old.runId ? 'Earlier answer' : 'Recent answer' })), runs: [old, recent] } };
    if (r.path.endsWith(`/runs/${recent.runId}`)) {
      if (++recentReads === 1) {
        await held.promise;
        return { json: { ...recent, error: { message: 'Late recent error must not appear' } } };
      }
      await closePending.promise;
      return { status: 503, json: { message: 'Late failed read must not appear' } };
    }
    if (r.path.endsWith(`/runs/${old.runId}`)) {
      if (++oldReads === 1) return { status: 503, json: { message: 'Original Run read temporarily unavailable' } };
      return { json: { ...old, actualModel: { ...old.actualModel, label: 'Recovered original model' } } };
    }
    if (r.path.endsWith('/temporary-cleanups')) return { json: { items: [] } };
    return controlFixture(r);
  });
  await openSharedChat(page);
  const launch = page.locator(`.shared-chat [data-action="run-details"][data-run-id="${recent.runId}"]`);
  const rail = page.locator('#run-inspector');
  await launch.click();
  await expect(rail.getByRole('status').filter({ hasText: 'Reading Run details' })).toBeVisible();
  await expect.poll(() => recentReads).toBe(1);
  await rail.getByText('Earlier execution details', { exact: true }).click();
  await rail.locator(`[data-action="run-details"][data-run-id="${old.runId}"]`).click();
  await expect(rail).toContainText('Showing the last confirmed information');
  await expect(rail).toContainText('Original Run read temporarily unavailable');
  await expect(rail).toContainText('High');
  const firstResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith(`/runs/${recent.runId}`));
  held.resolve();
  await firstResponse;
  await rail.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(rail).toContainText('Recovered original model');
  await expect(rail).not.toContainText('Late recent error');
  assert.equal(await api(page, `return adapter.runDetails.has('work-1:${recent.runId}')`), false);
  await page.keyboard.press('Escape');
  await expect(launch).toBeFocused();

  await launch.click();
  await expect.poll(() => recentReads).toBe(2);
  await rail.getByRole('button', { name: 'Close Run details' }).click();
  await expect(launch).toBeFocused();
  const secondResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith(`/runs/${recent.runId}`));
  closePending.resolve();
  assert.equal((await secondResponse).status(), 503);
  await expect(rail).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText('Late failed read');
  assert.equal(chatWrites(requests).length, 0);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/cancel')).length, 0);
});

test('Run rail: refreshed metadata cannot hide a newer observation for the same Run', async t => {
  const running = controlRun('observed-chat', 2, 'session-1', { kind: 'chat' });
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/sessions/session-1/history')) return { json: { session: { sessionId: 'session-1', workId: 'work-1' },
      messages: [{ runId: running.runId, role: 'assistant', text: 'Observed reply' }], runs: [running] } };
    if (r.path.endsWith(`/runs/${running.runId}`)) return { json: { ...running, latestSequence: '3' } };
    if (r.path.endsWith('/temporary-cleanups')) return { json: { items: [] } };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await page.locator(`[data-action="run-details"][data-run-id="${running.runId}"]`).click();
  const rail = page.locator('#run-inspector');
  await expect.poll(() => api(page, `return adapter.runDetails.get('work-1:${running.runId}')?.cursor`)).toBe(3);
  await expect(rail.locator('dl dd').first()).toHaveText('running');
  await api(page, `const work = adapter.getWork('work-1');
    work.run = { ...adapter.runDetails.get('work-1:${running.runId}'), cursor: 4, status: 'failed', executionError: 'Newer observed failure' };
    adapter.emit();`);
  await expect(rail.locator('dl dd').first()).toHaveText('failed');
  await expect(rail).toContainText('Newer observed failure');
  await expect(rail).toContainText('Actual model');
});

test('Run rail: cancellation is explicit, only for the matching external active Run, and cannot be repeated', async t => {
  const running = controlRun();
  const old = controlRun('inactive-chat', 4, 'session-1', { kind: 'chat' });
  const held = deferred();
  t.after(async () => held.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions/session-1/history')) return { json: { session: { sessionId: 'session-1', workId: 'work-1' },
      messages: [{ runId: old.runId, role: 'assistant', text: 'Prior Chat result' }], runs: [old] } };
    if (r.path.endsWith('/runs/active')) return { json: { run: running } };
    if (r.path.endsWith(`/runs/${old.runId}`)) return { json: old };
    if (r.path.endsWith(`/runs/${running.runId}`)) return { json: running };
    if (r.path.endsWith('/temporary-cleanups')) return { json: { items: [] } };
    if (r.path.endsWith('/cancel')) {
      await held.promise;
      return { json: {} };
    }
    return controlFixture(r);
  });
  const cancellations = () => requests.filter(r => r.method === 'POST' && r.path.endsWith('/cancel')).map(r => r.path);
  await openSharedChat(page);
  const rail = page.locator('#run-inspector');
  const cancel = rail.locator('[data-action="cancel-run"]');
  await page.locator(`[data-action="run-details"][data-run-id="${old.runId}"]`).click();
  await expect(rail).toContainText('Actual model');
  await expect(cancel).toHaveCount(0);
  await page.keyboard.press('Escape');
  const external = button(page, 'active-run');
  await external.click();
  await expect(rail).toContainText('Tool A');
  await rail.getByText('Technical details', { exact: true }).click();
  await expect(rail.getByText('session-auto', { exact: true })).toBeVisible();
  await expect(rail.getByText(running.runId, { exact: true })).toBeVisible();
  assert.deepEqual(cancellations(), []);
  await cancel.click();
  await expect(cancel).toBeDisabled();
  await expect(cancel).toHaveAttribute('aria-busy', 'true');
  await page.keyboard.press('Escape');
  await expect(external).toBeFocused();
  await external.click();
  await expect(cancel).toBeDisabled();
  held.resolve();
  await expect.poll(() => api(page, "return adapter.activeRuns.get('work-1').run.cancellationRequested")).toBe(true);
  await expect(rail.locator('dl dd').first()).toHaveText('running');
  await expect(cancel).toBeDisabled();
  await page.keyboard.press('Escape');
  assert.deepEqual(cancellations(), [`works/work-1/runs/${running.runId}/cancel`]);
  assert.equal(chatWrites(requests).length, 0);
});

test('Controls active read failure stays unconfirmed; empty, unknown commands and IME cannot cancel', async t => {
  let fail = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/runs/active'))
      return fail ? { status: 503, json: { message: 'Active status unavailable' } } : { json: { run: controlRun() } };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await expect(button(page, 'send-message')).toBeDisabled();
  await expect(button(page, 'check-active-run')).toBeVisible();
  fail = false;
  await button(page, 'check-active-run').click();
  await expect(button(page, 'send-message')).toHaveAttribute('aria-label', 'Send message');
  await page.locator('#composer').fill('');
  await expect(button(page, 'send-message')).toBeDisabled();
  await page.locator('#composer').press('Enter');
  await page.locator('#composer').fill('/unknown');
  await page.locator('#composer').press('Escape');
  await expect(button(page, 'send-message')).toHaveAccessibleName('Send message');
  await button(page, 'send-message').click();
  await page.locator('#composer').fill('A valid message');
  await page.locator('#composer').evaluate(input => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }));
  });
  assert.equal(chatWrites(requests).length, 0);
  assert.equal(requests.filter(r => r.path.endsWith('/cancel')).length, 0);
  for (const command of ['model', 'thinking', 'resume', 'settings']) {
    await page.locator('#composer').fill('/' + command);
    await page.locator('#composer').press('Escape');
    await expect(button(page, 'send-message')).toHaveAttribute('aria-label', 'Send message');
  }
});

test('older Agent keeps ordinary Send and does not offer Stop and send', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await api(
    page,
    "adapter.getWork('work-1').run={id:'old-run',sessionId:'session-1',status:'running',cursor:0,created:''};await adapter.loadModels('work-1');",
  );
  await expect(button(page, 'send-message')).toHaveAttribute('aria-label', 'Send message');
  await expect(button(page, 'send-message')).toBeDisabled();
  assert.equal(requests.filter(r => r.path.endsWith('/cancel') || (r.path.endsWith('/runs') && r.method === 'POST')).length, 0);
});

test('Controls recovery: failed reread retains a confirmed Agent reply', async t => {
  let fail = false;
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/agent-requests')) return { json: { items: [controlRequest('completed')], nextCursor: null } };
    if (r.path.endsWith('/agent-requests/request-a'))
      return { json: { request: controlRequest('completed'), evidence: { items: [], nextCursor: null } } };
    if (r.path.endsWith('/runs/run-background'))
      return fail
        ? { status: 503, json: { message: 'Run read temporarily unavailable' } }
        : { json: controlRun('run-background', 4) };
    return controlFixture(r);
  });
  await expect(page.locator('.service-toolbar [data-action="service-requests"]')).toHaveCount(0);
  await expect(button(page, 'copy-local')).toBeVisible();
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]')).toHaveCount(1);
  await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  await page.locator('#pi-service-filter').selectOption('Tool A');
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool A');
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('Original associated reply');
  fail = true;
  await button(page, 'pi-request-detail').click();
  await expect(page.locator('#request-inspector')).toContainText('reply refresh failed');
  await expect(page.locator('#request-inspector')).toContainText('Original associated reply');
});

test('Controls recovery: another active Run does not hide the current Chat failure', async t => {
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/runs/active')) return { json: { run: controlRun('background-active', 2) } };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await expect(button(page, 'send-message')).toHaveAttribute('aria-label', 'Send message');
  await api(
    page,
    "const w=adapter.getWork('work-1');w.run={id:'failed-manual',sessionId:'session-1',status:'failed',created:'2026-10-12T00:00:00Z',cursor:0,error:'The manual answer failed',source:{kind:'chat'}};w.sessions[0].runs=[w.run];await adapter.loadModels('work-1');",
  );
  await expect(page.locator('.message-execution').filter({ has: page.locator('[data-run-id=failed-manual]') })).toContainText(
    'The manual answer failed',
  );
});

test('Controls recovery: original interrupted observer actions stay bound while another Session is active', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/runs/active')) return { json: { run: controlRun('background-active', 2) } };
    if (r.path.endsWith('/runs/interrupted-manual'))
      return {
        json: {
          ...controlRun('interrupted-manual', 2, 'session-1', { kind: 'chat' }),
          error: { message: 'Observer interrupted' },
        },
      };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await expect(button(page, 'send-message')).toHaveAttribute('data-cancel-run-id', 'background-active');
  await api(
    page,
    "const w=adapter.getWork('work-1');w.run={id:'interrupted-manual',sessionId:'session-1',status:'running',created:'2026-10-12T00:00:00Z',cursor:7,error:'Observer interrupted',source:{kind:'chat'}};w.sessions[0].runs=[w.run];await adapter.loadModels('work-1');",
  );
  await expect(
    page.locator('.message-execution').filter({ has: page.locator('[data-run-id=interrupted-manual]') }),
  ).toContainText('Observer interrupted');
  const original = page.locator('[data-action=run-details][data-run-id=interrupted-manual]');
  await expect(original).toHaveAttribute('data-run-id', 'interrupted-manual');
  await original.click();
  const rail = page.locator('#run-inspector');
  await rail.getByText('Technical details', { exact: true }).click();
  await expect(rail.getByText('interrupted-manual', { exact: true })).toBeVisible();
  await expect(rail.getByRole('button', { name: 'Cancel run', exact: true })).toHaveCount(0);
  await expect.poll(() => requests.some(r => r.path.endsWith('/runs/interrupted-manual') && r.method === 'GET')).toBe(true);
  assert.equal(await api(page, "return adapter.activeRuns.get('work-1').run.id"), 'background-active');
  assert.equal(await api(page, "return adapter.getWork('work-1').run.id"), 'interrupted-manual');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 0);
});
