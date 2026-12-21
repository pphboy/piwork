import { requiresNavigation, openSharedChat, openWorkTab } from './work-navigation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect, type Locator } from '@playwright/test';
import { fixture, button, deferred, api, base } from './feedback-fixture.js';
import { mkdir, readFile } from 'node:fs/promises';

async function assertSubmissionTip(target: Locator, label: string) {
  const page = target.page();
  await expect(target).toHaveAttribute('data-ui-tip', label);
  await expect(target).not.toHaveAttribute('title', /./);
  await page.mouse.move(0, 0);
  await target.hover();
  await page.waitForTimeout(180);
  await expect(target).not.toHaveAttribute('data-ui-tip-visible', '');
  await expect(target).toHaveAttribute('data-ui-tip-visible', '', { timeout: 1500 });
  await expect(page.locator('[data-ui-tip-visible]')).toHaveCount(1);
  await page.mouse.move(0, 0);
  await expect(target).not.toHaveAttribute('data-ui-tip-visible', '');
  await page.keyboard.press('Tab');
  await target.focus();
  await expect(target).toHaveAttribute('data-ui-tip-visible', '');
  await page.keyboard.press('Escape');
  await expect(target).not.toHaveAttribute('data-ui-tip-visible', '');
  await target.blur();
}

for (const method of ['mouse', 'keyboard'] as const)
  test(`D07 Send ${method} confirms original Run, retains newer draft, duplicate submission is blocked`, async t => {
    const gate = deferred(),
      events = deferred();
    t.after(async () => {
      gate.resolve();
      events.resolve();
    });
    const { page, requests } = await fixture(t, async r => {
      if (r.path === 'works/work-1/runs' && r.method === 'POST') {
        await gate.promise;
        return { json: { run: { runId: 'run-original', sessionId: 'session-1', state: 1 } } };
      }
      if (r.path.endsWith('/events')) {
        await events.promise;
        return { status: 503 };
      }
    });
    await page.locator('#composer').fill('submitted prompt');
    if (method === 'mouse') await button(page, 'send-message').click();
    else await page.locator('#composer').press('Enter');
    const original = page.locator('.message.user').filter({ hasText: 'submitted prompt' });
    await expect(original).toHaveCount(1);
    await expect(original.locator('.message-submission')).toHaveAttribute('aria-label', 'Sending');
    await expect(original.locator('.message-submission > svg')).toHaveCount(1);
    await expect(original.locator('.message-submission')).toHaveText('');
    await assertSubmissionTip(original.locator('.message-submission'), 'Sending');
    await expect(button(page, 'send-message')).toBeDisabled();
    await page.locator('#composer').fill('newer draft');
    await page.locator('#composer').press('Enter');
    assert.equal(requests.filter(r => r.method === 'POST').length, 1);
    gate.resolve();
    const accepted = page.locator('[data-action-status]').filter({ hasText: 'Message accepted' });
    await expect(accepted).toHaveCount(0);
    await expect(page.locator('#composer')).toHaveValue('newer draft');
    await expect(original).toHaveCount(1);
    await expect(original.locator('.message-submission')).toHaveCount(0);
    events.resolve();
    await expect(page.locator('.notice-host')).not.toContainText('Message accepted');
  });

test('Run feedback opens the same inspector for its original failed Run without replay', async t => {
  const original = { workId: 'work-1', runId: 'notice-run', sessionId: 'session-1', state: 5,
    source: { kind: 'chat' }, error: { message: 'Synthetic execution failure' } };
  const { page, requests } = await fixture(t, r => {
    if (r.method === 'POST' && r.path === 'works/work-1/runs') return { json: { run: { ...original, state: 1, error: undefined } } };
    if (r.path.endsWith('/runs/notice-run/events')) return { body: '', headers: { 'Content-Type': 'application/x-ndjson' } };
    if (r.path.endsWith('/runs/notice-run')) return { json: original };
    if (r.path.endsWith('/temporary-cleanups')) return { json: { items: [] } };
  });
  const composer = page.locator('#composer');
  await composer.fill('Prompt retained once');
  await button(page, 'send-message').click();
  const notice = page.locator('.notice-host').getByRole('button', { name: 'Run details', exact: true });
  await expect(notice).toBeVisible();
  await composer.fill('New draft while checking execution');
  await notice.click();
  const rail = page.locator('#workspace-chat #run-inspector');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(rail).toContainText(original.error.message);
  await rail.getByText('Technical details', { exact: true }).click();
  await expect(rail.getByText(original.runId, { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(composer).toHaveValue('New draft while checking execution');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/cancel')).length, 0);
});

test('pending Chat submission cannot reappear after identity is cleared', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let posted = false;
  const { page } = await fixture(t, async r => {
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      posted = true;
      await gate.promise;
      return { json: { run: { runId: 'old-identity-run', sessionId: 'session-1', state: 1 } } };
    }
  });
  await page.locator('#composer').fill('Private pending message');
  await button(page, 'send-message').click();
  await expect.poll(() => posted).toBe(true);
  await expect(page.locator('.message-submission.sending')).toBeVisible();
  await api(page, 'adapter.clearIdentity();');
  gate.resolve();
  await expect.poll(() => api(page, 'return adapter.state.works.length')).toBe(0);
  await expect(page.locator('#app')).not.toContainText('Private pending message');
});

for (const action of ['cancel', 'resume'] as const)
  test(`D07 ${action} original Run has visible request and never resends the prompt`, async t => {
    const gate = deferred();
    t.after(async () => gate.resolve());
    const { page, requests } = await fixture(t, async r => {
      if (r.path.endsWith('/cancel')) {
        await gate.promise;
        return { json: {} };
      }
      if (r.path.endsWith('/events')) {
        await gate.promise;
        return { body: '', headers: { 'Content-Type': 'application/x-ndjson' } };
      }
      if (r.path === 'works/work-1/runs/run-original')
        return { json: { run: { runId: 'run-original', sessionId: 'session-1', state: 2 } } };
    });
    await api(
      page,
      `adapter.getWork('work-1').run={id:'run-original',sessionId:'session-1',status:'${action === 'cancel' ? 'running' : 'interrupted'}',cursor:3,created:'',error:'Check the original Run'};`,
    );
    await button(page, 'focus-chat').click();
    await button(page, 'restore-layout').click();
    const owner = button(page, action === 'cancel' ? 'cancel-run' : 'resume-run');
    await owner.click();
    if (action === 'cancel') {
      await expect(owner).toHaveAttribute('aria-busy', 'true');
      await expect(owner).toBeDisabled();
      await expect(owner).toHaveAccessibleName('Cancel run');
      await expect(owner).toHaveText('');
      await expect.poll(() => requests.filter(r => r.path.endsWith('/cancel') && r.method === 'POST').length).toBe(1);
    } else await expect(owner.locator('[role="status"]')).toContainText('Reconnecting Run');
    gate.resolve();
    if (action === 'cancel') {
      await expect.poll(() => api(page, "return adapter.getWork('work-1').run.cancellationRequested")).toBe(true);
      await expect(button(page, 'cancel-run')).toBeDisabled();
      await expect(button(page, 'cancel-run')).toHaveAttribute('aria-busy', 'true');
      assert.equal(await api(page, "return adapter.getWork('work-1').run.status"), 'running');
      await expect(page.locator('.notice-host .notice-success')).toHaveCount(0);
    } else {
      await expect
        .poll(() =>
          requests.some(
            r =>
              r.method === 'GET' &&
              r.path === 'works/work-1/runs/run-original/events' &&
              new URLSearchParams(r.search).get('after') === '3',
          ),
        )
        .toBe(true);
      await expect(owner.locator('[role="status"]')).toHaveCount(0);
      await expect(page.locator('[data-action-status]').filter({ hasText: 'Reconnected' })).toHaveCount(0);
      await expect(page.locator('.notice-host .notice-success')).toHaveCount(0);
    }
    assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 0);
  });

test('pending independent: automatic model save ends on unknown while the draft and original lock remain', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/sessions/session-1/chat-options' && r.method === 'PATCH') {
      await gate.promise;
      return { abort: true };
    }
  });
  await page.locator('#composer').fill('Keep this new draft');
  await api(page, "adapter.selectModel('work-1', 'session-1', 'model-test-0000000001')");
  await expect(page.locator('.options-status .pending-dots')).toHaveCount(1);
  await expect(page.locator('.options-status')).toContainText('Saving');
  if (process.env.PIWORK_UI_EVIDENCE === '1') {
    await mkdir('dist/server-ui-core-flow/desktop', { recursive: true });
    await page.screenshot({ path: 'dist/server-ui-core-flow/desktop/chat-model-saving-fixture.png', fullPage: true });
  }
  gate.resolve();
  await expect(page.locator('.options-status')).toContainText('Unconfirmed');
  await expect(page.locator('.options-status .pending-dots')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('Keep this new draft');
  assert.equal(await api(page, "return adapter.modelSelection('work-1','session-1').phase"), 'unknown');
  assert.equal(requests.filter(r => r.path.endsWith('/chat-options') && r.method === 'PATCH').length, 1);
});

test('pending independent: Activity has one indicator only for the observed live Run and preserves expanded output', async t => {
  const { page } = await fixture(t, () => undefined);
  await api(
    page,
    `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    w.run = { id: 'run-active', sessionId: session.id, status: 'running', cursor: 1 };
    session.messages.push({ id: 'tool-current', role: 'tool', text: '', runId: 'run-active', tool: { id: 'tool-current', name: 'read', status: 'Running', content: 'Keep this output' } });
    adapter.emit();`,
  );
  await expect(page.locator('.reply-slot .pending-dots')).toHaveCount(1);
  await expect(page.locator('.activity .pending-dots')).toHaveCount(1);
  await page.locator('.activity > summary').click();
  await page.locator('.tool-event > summary').click();
  await page.locator('.tool-event .tool-result-preview').evaluate(el => {
    (window as any).originalToolOutput = el;
  });
  await api(page, "adapter.getWork('work-1').run.status = 'interrupted'; adapter.emit();");
  await expect(page.locator('.activity .pending-dots')).toHaveCount(0);
  assert.equal(
    await page.locator('.tool-event .tool-result-preview').evaluate(el => el === (window as any).originalToolOutput),
    true,
  );
  await expect(page.locator('.tool-event .tool-result-preview')).toBeVisible();
});

for (const previous of ['Failed', 'Result not confirmed'])
  test(`pending Activity: a running tool remains visible beside a ${previous} result`, async t => {
    const { page } = await fixture(t, () => undefined);
    await api(
      page,
      `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    w.run = { id: 'run-mixed', sessionId: session.id, status: 'running', cursor: 2 };
    session.messages.push(
      { id: 'tool-prior', role: 'tool', text: '', runId: 'run-mixed', tool: { id: 'tool-prior', name: 'prior', status: '${previous}', content: 'Keep the earlier diagnostic' } },
      { id: 'tool-current', role: 'tool', text: '', runId: 'run-mixed', tool: { id: 'tool-current', name: 'current', status: 'Running', content: 'Current output' } });
    adapter.emit();`,
    );
    await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
    await expect(page.locator('.activity')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.activity > summary')).toContainText('Running');
    await page.locator('.activity > summary').click();
    await expect(page.locator('.tool-event').first()).toContainText(previous);
    await page.locator('.tool-event > summary').first().click();
    await expect(page.locator('.tool-event .tool-result-preview').first()).toHaveText('Keep the earlier diagnostic');
    await api(page, "adapter.getWork('work-1').run.status = 'interrupted'; adapter.emit();");
    await expect(page.locator('#messages .pending-dots')).toHaveCount(0);
    await expect(page.locator('.tool-event .tool-result-preview').first()).toBeVisible();
  });

for (const withTool of [false, true])
  test(`pending active Run: failed observation stops ${withTool ? 'Activity' : 'execution'} dots while retaining the last Run`, async t => {
    const { page } = await fixture(t, () => undefined);
    await api(
      page,
      `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    w.run = undefined;
    adapter.activeRuns.set(w.id, { confirmed: true, loading: false, error: '', run: { id: 'run-observed', sessionId: session.id, status: 'running' } });
    adapter.cancelAndSendCapabilities.set(w.id, 1);
    session.messages.push({ id: 'observed-message', role: '${withTool ? 'tool' : 'assistant'}', text: '${withTool ? '' : 'Last confirmed output'}', runId: 'run-observed', ${withTool ? "tool: { id: 'observed-tool', name: 'read', status: 'Running', content: 'Last tool output' }" : ''} });
    adapter.emit();`,
    );
    await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
    await api(page, "adapter.activeRuns.get('work-1').error = 'Active Run observation unavailable'; adapter.emit();");
    await expect(page.locator('#messages .pending-dots')).toHaveCount(0);
    await expect(page.locator('.message-execution [data-action=run-details]')).toHaveAttribute('data-run-id', 'run-observed');
    assert.equal(await api(page, "return adapter.activeRuns.get('work-1').run.id"), 'run-observed');
    await api(page, "adapter.getWork('work-1').run = { ...adapter.activeRuns.get('work-1').run, cursor: 2 }; adapter.emit();");
    await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
    await api(page, "adapter.getWork('work-1').run.error = 'Live Run observation also interrupted'; adapter.emit();");
    await expect(page.locator('#messages .pending-dots')).toHaveCount(0);
  });

test('Run wait renders at the assistant reply position and real content replaces it in place', async t => {
  const { page } = await fixture(t, () => undefined);
  const before = await page.locator('#composer').boundingBox();
  await api(
    page,
    `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    w.run = undefined;
    adapter.activeRuns.set(w.id, { confirmed: true, loading: false, error: '', run: { id: 'run-slot', sessionId: session.id, status: 'running' } });
    adapter.cancelAndSendCapabilities.set(w.id, 1);
    session.messages.push({ id: 'slot-user', role: 'user', text: 'hello', runId: 'run-slot' });
    adapter.emit();`,
  );
  const slot = page.locator('#messages .reply-slot');
  await expect(slot).toHaveCount(1);
  await expect(slot.locator('.pending-dots')).toHaveCount(1);
  await expect(slot).toHaveAttribute('data-run-id', 'run-slot');
  // One primary wait: the execution summary must not animate a second set.
  await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
  // The original Cancel entry stays reachable, exactly once.
  await expect(page.getByRole('button', { name: 'Cancel run', exact: true })).toHaveCount(1);
  // The wait belongs to the messages flow, above the composer, which does not move.
  const after = await page.locator('#composer').boundingBox();
  for (const key of ['x', 'y', 'width', 'height'] as const)
    assert.ok(Math.abs(before![key] - after![key]) <= 1, `composer ${key} moved`);
  // Real content arriving ends the wait in place, leaving the reply readable.
  await api(
    page,
    `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    adapter.activeRuns.set(w.id, { confirmed: true, loading: false, error: '', run: { ...adapter.activeRuns.get(w.id).run, status: 'succeeded' } });
    session.messages.push({ id: 'slot-reply', role: 'assistant', text: 'The real answer', runId: 'run-slot' });
    adapter.emit();`,
  );
  await expect(page.locator('#messages .reply-slot')).toHaveCount(0);
  await expect(page.locator('#messages')).toContainText('The real answer');
  await expect(page.locator('#composer')).toHaveValue('');
});

test('Agent status follows the actual reply, uses shared aligned dots, and stops on unknown or terminal state', async t => {
  const { page } = await fixture(t, () => undefined);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await api(
    page,
    `const w=adapter.getWork('work-1'),session=w.sessions.find(s=>s.id==='session-1');
    w.run={id:'run-live-status',sessionId:session.id,status:'running',cursor:0,created:''};
    session.messages.push({id:'status-user',role:'user',text:'Hello',runId:w.run.id});adapter.emit();`,
  );
  const status = page.locator('.reply-slot[data-run-id="run-live-status"]');
  await expect(status).toHaveAttribute('aria-label', 'Waiting for the reply');
  await expect(status).toHaveText('');
  await api(
    page,
    `const w=adapter.getWork('work-1'),session=w.sessions.find(s=>s.id==='session-1');
    session.messages.push({id:'status-tool',role:'assistant',text:'',runId:w.run.id,tool:{id:'call',name:'read',status:'Running',content:''}});adapter.emit();`,
  );
  await expect(page.locator('.activity > summary .reply-slot')).toHaveCount(1);
  await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
  await api(
    page,
    `const w=adapter.getWork('work-1'),session=w.sessions.find(s=>s.id==='session-1');
    session.messages.at(-1).tool.status='Completed';session.messages.push({id:'status-reply',role:'assistant',text:'Partial answer',runId:w.run.id});adapter.emit();`,
  );
  await expect(page.locator('.message.assistant .message-text .reply-slot')).toHaveCount(1);
  const order = await status.evaluate(el => [...el.children].map(node => node.className));
  assert.deepEqual(order, ['pending-dots']);
  await expect(status).toHaveText('');
  await page.evaluate("import('/desktop/browser/locale.js').then(locale => locale.chooseLocale('zh-CN'))");
  await expect(status).toHaveAttribute('aria-label', '正在等待回复');
  await expect(status.locator('.pending-dots i').first()).toHaveCSS('animation-name', 'none');
  await api(page, "adapter.getWork('work-1').run.error='Observation unavailable';adapter.emit();");
  await expect(status).toHaveCount(0);
  await api(page, "const run=adapter.getWork('work-1').run;run.error=undefined;run.status='cancelling';adapter.emit();");
  await expect(status).toHaveAttribute('aria-label', '正在取消…');
  await api(page, "adapter.getWork('work-1').run.status='cancelled';adapter.emit();");
  await expect(status).toHaveCount(0);
});

// redesign-chat-interaction: request identity and interaction contracts, not mockup timers.
test('Chat redesign: icon-only feedback retries the original snapshot and keeps a newer draft', async t => {
  const accepted = deferred();
  t.after(() => accepted.resolve());
  let posts: any[] = [];
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      const body = JSON.parse(r.body);
      posts.push(body);
      if (posts.length === 1) return { status: 400, json: { code: 'INVALID_REQUEST', message: 'Rejected fixture' } };
      await accepted.promise;
      return { json: { run: { runId: 'retry-run', sessionId: 'session-1', state: 1 } } };
    }
  });
  await page.locator('#composer').fill('original retry prompt');
  await button(page, 'send-message').click();
  const message = page.locator('.message.user').filter({ hasText: 'original retry prompt' });
  await expect(message.locator('.message-submission.failed')).toBeVisible();
  await expect(message.locator('.message-submission')).toHaveText('');
  await assertSubmissionTip(message.locator('.message-submission.failed button'), 'Message not sent');
  await page.locator('#composer').fill('newer draft');
  await message.getByRole('button', { name: 'Message not sent', exact: true }).click();
  await button(page, 'retry-chat-submission').click();
  await expect(message.locator('.message-submission.sending')).toBeVisible();
  await expect(page.locator('[data-action-status]').filter({ hasText: 'Retry message' })).toHaveCount(0);
  assert.equal(posts.length, 2);
  assert.equal(posts[1].prompt, posts[0].prompt);
  assert.notEqual(posts[1].submissionKey, posts[0].submissionKey);
  await expect(message).toHaveCount(1);
  accepted.resolve();
  await expect(message.locator('.message-submission')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('newer draft');
  await expect(page.locator('[data-action-status]').filter({ hasText: 'Message accepted' })).toHaveCount(0);
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 2);
});

test('Chat redesign: unknown submission checks the original key and never retries a missing mapping', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/runs' && r.method === 'POST') return { abort: true };
    if (r.path.includes('/runs/submissions/'))
      return { json: { kind: 'run', key: r.path.split('/').at(-1), status: 'not-found' } };
  });
  await page.locator('#composer').fill('unknown original');
  await button(page, 'send-message').click();
  const message = page.locator('.message.user').filter({ hasText: 'unknown original' });
  await expect(message.locator('.message-submission.unknown')).toBeVisible();
  await assertSubmissionTip(message.locator('.message-submission.unknown button'), 'Message status unconfirmed');
  await button(page, 'toggle-composer-editor').click();
  await expect(button(page, 'toggle-composer-editor')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#composer')).toHaveValue('unknown original');
  await expect(button(page, 'send-message')).toBeDisabled();
  await page.locator('#composer').press('Escape');
  await expect(button(page, 'toggle-composer-editor')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#composer')).toHaveValue('unknown original');
  await expect(button(page, 'send-message')).toBeDisabled();
  await message.locator('[data-action="chat-submission"]').click();
  await expect(button(page, 'retry-chat-submission')).toHaveCount(0);
  await button(page, 'check-chat-submission').click();
  await expect(message.locator('.message-submission.unknown')).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 1);
  await expect.poll(() => requests.filter(r => r.path.includes('/runs/submissions/') && r.method === 'GET').length).toBe(1);
});

for (const supported of [false, true])
  test(`Chat redesign: independent stop without a draft or valid model, capability=${supported}`, async t => {
    const cancel = deferred();
    t.after(() => cancel.resolve());
    const { page, requests } = await fixture(t, async r => {
      if (r.path === 'works/work-1/runs/live-stop/cancel') {
        await cancel.promise;
        return { json: {} };
      }
      if (r.path.endsWith('/chat-image-capabilities'))
        return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
    });
    await api(
      page,
      `const w=adapter.getWork('work-1');w.run={id:'live-stop',sessionId:'session-1',status:'running',cursor:0};adapter.cancelAndSendCapabilities.set(w.id,${supported ? 1 : 0});adapter.activeRuns.set(w.id,{confirmed:true,loading:false,error:'',run:w.run});adapter.modelSelection(w.id,'session-1').phase='unknown';adapter.emit();`,
    );
    await page.locator('#composer').fill('');
    const stop = page.locator('.chat-stop');
    await expect(stop).toBeEnabled();
    if (supported) {
      await page.locator('#composer').fill('Preserved while stopping');
      const bytes = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
      await page.locator('#chat-image-input').setInputFiles({ name: 'stop-draft.png', mimeType: 'image/png', buffer: bytes });
      await expect(page.locator('.chat-image-draft')).toHaveCount(1);
      await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
      await api(page, `adapter.imageCapabilities.get('work-1').value.defaultModel.availability='unsupported';adapter.emit();`);
      await expect(page.locator('[data-action=send-message]')).toBeDisabled();
      await expect(stop).toBeEnabled();
    }
    await stop.click();
    await expect(stop).toBeDisabled();
    await expect.poll(() => requests.filter(r => r.path.endsWith('/live-stop/cancel') && r.method === 'POST').length).toBe(1);
    assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 0);
    cancel.resolve();
    await expect(stop).toBeDisabled();
    await expect(page.locator('#composer')).toHaveValue(supported ? 'Preserved while stopping' : '');
    await expect(page.locator('.chat-image-draft')).toHaveCount(supported ? 1 : 0);
  });

test('Chat redesign: a single inline wait follows prose and moves into the tool summary', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await api(
    page,
    `const w=adapter.getWork('work-1');w.run={id:'inline-run',sessionId:'session-1',status:'running',cursor:0};w.sessions[0].messages=[{id:'inline-user',role:'user',text:'Test flow',runId:w.run.id},{id:'inline-text',role:'assistant',text:'A long **safe** reply',runId:w.run.id}];adapter.emit();`,
  );
  await expect(page.locator('.message.assistant .message-text p .reply-slot')).toHaveCount(1);
  await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
  await api(
    page,
    `const w=adapter.getWork('work-1');w.sessions[0].messages.push({id:'inline-tool',runId:w.run.id,role:'assistant',text:'',tool:{id:'one',name:'read',status:'Running',content:'<script>unsafe</script>'}});adapter.emit();`,
  );
  await expect(page.locator('.activity > summary .reply-slot')).toHaveCount(1);
  await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
  await page.locator('.activity > summary').click();
  await page.locator('.tool-event > summary').click();
  await page.locator('.tool-result-preview').evaluate(node => ((window as any).__toolPreview = node));
  await page.locator('.tool-raw > summary').click();
  await api(
    page,
    `const w=adapter.getWork('work-1');w.sessions[0].messages.at(-1).tool.status='Completed';w.run.status='succeeded';adapter.emit();`,
  );
  await expect(page.locator('#messages .pending-dots')).toHaveCount(0);
  await expect(page.locator('.tool-raw pre')).toBeVisible();
  assert(await page.locator('.tool-result-preview').evaluate(node => node === (window as any).__toolPreview));
  await expect(page.locator('.tool-result-preview')).toHaveText('<script>unsafe</script>');
  assert.equal(await page.locator('#messages script').count(), 0);
  await expect(page.locator('.message-execution')).not.toContainText('Run succeeded');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('Chat redesign: retry retains images and original settings; unknown retry acceptance is read back once', async t => {
  const png = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
  const posts: any[] = [];
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-image-capabilities'))
      return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      posts.push(JSON.parse(r.body));
      return posts.length === 1 ? { status: 400, json: { code: 'INVALID_REQUEST', message: 'Rejected once' } } : { abort: true };
    }
    if (r.path.includes('/runs/submissions/'))
      return {
        json: {
          kind: 'run',
          key: posts.at(-1).submissionKey,
          status: 'accepted',
          run: {
            workId: 'work-1',
            sessionId: 'session-1',
            runId: 'retried-image',
            submissionKey: posts.at(-1).submissionKey,
            state: 4,
          },
        },
      };
  });
  await page.locator('#chat-image-input').setInputFiles({ name: 'retry.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
  await page.locator('#composer').fill('original image caption');
  await button(page, 'send-message').click();
  await expect(page.locator('.message-submission.failed')).toBeVisible();
  const key = posts[0].submissionKey;
  await api(page, `adapter.modelSelection('work-1','session-1').thinking='changed';`);
  assert.equal(
    await api(page, `try{await adapter.retryChatSubmission('work-1','session-1',${JSON.stringify(key)})}catch(e){return e.code}`),
    'MODEL_NOT_CONFIRMED',
  );
  assert.equal(posts.length, 1);
  await api(page, "adapter.modelSelection('work-1','session-1').thinking='off';adapter.emit();");
  await page.locator('#composer').fill('next text draft');
  await page.locator('.message-submission.failed button').click();
  await button(page, 'retry-chat-submission').click();
  await expect(page.locator('.message-submission.unknown')).toBeVisible();
  assert.equal(posts.length, 2);
  assert.deepEqual(posts[0].images, posts[1].images);
  assert.equal(posts[1].inputMode, 'text');
  await page.locator('.message-submission.unknown button').click();
  await button(page, 'check-chat-submission').click();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('next text draft');
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 2);
  assert.equal(requests.filter(r => r.path.includes('/runs/submissions/')).length, 1);
  await expect(page.locator('.message.user').filter({ hasText: 'original image caption' })).toHaveCount(1);
});

test('Chat redesign: failed retry uses the captured Service context and rejects late acceptance after identity change', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const posts: any[] = [];
  const { page } = await fixture(t, async r => {
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      posts.push(JSON.parse(r.body));
      if (posts.length === 1) return { status: 400, json: { code: 'INVALID_REQUEST', message: 'Rejected' } };
      await gate.promise;
      return { json: { run: { workId: 'work-1', sessionId: 'session-1', runId: 'old-identity', state: 1 } } };
    }
  });
  await api(
    page,
    `const w=adapter.getWork('work-1');w.services.push({id:'source-context',name:'Source',domain:'original.local',enabled:false,observed:'Stopped',ports:[]});adapter.selectedService='source-context';try{await adapter.send('work-1','session-1','Original context',true,'text')}catch{}`,
  );
  await api(page, `adapter.getWork('work-1').services.find(s=>s.id==='source-context').domain='changed.local';`);
  const key = posts[0].submissionKey;
  await api(
    page,
    `window.retryResult=adapter.retryChatSubmission('work-1','session-1',${JSON.stringify(key)}).catch(e=>e.code);`,
  );
  await expect.poll(() => posts.length).toBe(2);
  assert.equal(posts[1].prompt, posts[0].prompt);
  assert.match(posts[1].prompt, /original\.local/);
  await api(page, 'adapter.clearIdentity();');
  gate.resolve();
  assert.equal(await page.evaluate(() => (window as any).retryResult), 'CONNECTION_CHANGED');
  assert.equal(await api(page, 'return adapter.state.works.length'), 0);
});

test('Chat redesign: cancellation failure retains draft, error, and original target without creating a Run', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/cancel'))
      return { status: 503, json: { code: 'RUNTIME_UNAVAILABLE', message: 'Cancel observation unavailable' } };
  });
  await api(
    page,
    `const w=adapter.getWork('work-1');w.run={id:'stop-error',sessionId:'session-1',status:'running',cursor:0};adapter.emit();`,
  );
  await page.locator('#composer').fill('Keep draft');
  await page.locator('.chat-stop').click();
  await expect(page.locator('#app')).toContainText('Cancel observation unavailable');
  await expect(page.locator('#composer')).toHaveValue('Keep draft');
  assert.equal(await api(page, "return adapter.getWork('work-1').run.status"), 'running');
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 0);
});

for (const ending of [
  'A long plain paragraph.',
  '- first\n- second',
  '| A | B |\n| --- | --- |\n| one | two |',
  '```js\nconst value = 1;\n```',
])
  test(`Chat redesign: Markdown tail stays outside raw code and tables (${ending.slice(0, 12)})`, async t => {
    const { page } = await fixture(t, () => undefined);
    await api(
      page,
      `const w=adapter.getWork('work-1');w.run={id:'markdown-tail',sessionId:'session-1',status:'running',cursor:0};w.sessions[0].messages=[{id:'md-user',role:'user',text:'Read',runId:w.run.id},{id:'md-answer',role:'assistant',text:${JSON.stringify(ending)},runId:w.run.id}];adapter.emit();`,
    );
    await expect(page.locator('#messages .reply-slot')).toHaveCount(1);
    await expect(page.locator('pre .reply-slot,table .reply-slot')).toHaveCount(0);
    await expect(page.locator('.reply-slot')).toHaveText('');
    await api(page, "adapter.getWork('work-1').run.status='succeeded';adapter.emit();");
    await expect(page.locator('#messages .reply-slot')).toHaveCount(0);
  });

test('Chat redesign: narrow message feedback stays readable and keyboard accessible across Chat layouts', requiresNavigation('Services'), async t => {
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1/runs' && r.method === 'POST')
      return { status: 400, json: { code: 'INVALID_REQUEST', message: 'This message was explicitly rejected by the fixture.' } };
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: [
            {
              serviceId: 'service-a',
              name: 'Tool A',
              enabled: true,
              observedState: 'ready',
              access: { hostname: 'a.work.test', ports: [{ port: 80, url: 'http://a.work.test', name: 'web' }] },
            },
          ],
        },
      };
    if (r.path === 'service-entries')
      return {
        json: {
          entryId: 'entry-a',
          origin: base,
          basePath: '/_desktop/geometry-app/',
          entryUrl: base + '/_desktop/geometry-app/',
          embed: 'allowed',
        },
      };
    if (r.path === 'service-entries/entry-a') return { json: { embed: 'allowed' } };
    if (r.path === '/_desktop/geometry-app/')
      return {
        body: '<html><body style="font:14px system-ui;padding:32px;background:#f5f7fa;color:#34455b"><h2>Original Service</h2><p>Service state remains in the same frame.</p><input aria-label="Service draft" value="Unsaved service draft"></body></html>',
        headers: { 'Content-Type': 'text/html' },
      };
  });
  await openSharedChat(page);
  await page.locator('#composer').fill('A long message '.repeat(24));
  await button(page, 'send-message').click();
  await expect(page.locator('.message-submission.failed')).toBeVisible();
  await mkdir('dist/chat-interaction-ui', { recursive: true });
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await openSharedChat(page);
    await page.locator('.message-submission.failed button').click();
    await expect(page.locator('#modal')).toBeVisible();
    const box = await page.locator('#modal').boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= width + 1, 'Message popover exceeds viewport');
    await page.screenshot({ path: `dist/chat-interaction-ui/message-${width}.png` });
    await page.keyboard.press('Escape');
    await expect(page.locator('#modal')).toHaveCount(0);
    await expect(page.locator('.message-submission.failed button')).toBeFocused();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  const png = (await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url))).toString('base64');
  await api(
    page,
    `const s=adapter.getWork('work-1').sessions[0];s.messages.unshift({id:'geometry-image',role:'user',text:'',pendingImages:[{mimeType:'image/png',data:${JSON.stringify(png)}}]},{id:'geometry-tool',role:'assistant',text:'',tool:{id:'geometry-read',name:'read',status:'Completed',content:'Safe public result '.repeat(80)}});adapter.emit();`,
  );
  await page.locator('.activity > summary').click();
  await page.locator('.tool-event > summary').click();
  for (const layout of ['chat', 'focus', 'service']) {
    await page.setViewportSize({ width: 1440, height: 900 });
    if (layout === 'focus') await button(page, 'focus-chat').click();
    if (layout === 'service') {
      await button(page, 'restore-layout').click();
      await openWorkTab(page, 'Services');
      await expect(page.locator('iframe')).toBeVisible();
      await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Original Service' })).toBeVisible();
    }
    for (const width of [1440, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await openSharedChat(page);
      await expect(page.locator('#composer')).toHaveValue('A long message '.repeat(24));
      await expect(page.locator('.tool-result-preview')).toBeVisible();
      await page.locator('.message-submission.failed button').click();
      const box = await page.locator('#modal').boundingBox();
      assert(box && box.x >= 0 && box.x + box.width <= width + 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: `dist/chat-interaction-ui/${layout}-${width}.png` });
      await page.keyboard.press('Escape');
      await page.locator('.pending-chat-image').scrollIntoViewIfNeeded();
      await expect(page.locator('.pending-chat-image')).toBeVisible();
      await page.screenshot({ path: `dist/chat-interaction-ui/${layout}-${width}-content.png` });
    }
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await api(page, `const s=adapter.getWork('work-1').sessions[0];s.messages.at(-1).submission.phase='sending';adapter.emit();`);
  assert.equal(await page.locator('.message-submission.sending svg').evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.locator('.message-submission.sending').focus();
  assert.ok(await page.locator('.message-submission.sending').evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) >= 2));
});

test('Chat redesign: streamed output retains the reading anchor, selection and expanded tools', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await api(
    page,
    `const w=adapter.getWork('work-1');w.run={id:'reading-run',sessionId:'session-1',status:'running',cursor:0};w.sessions[0].messages=[...Array.from({length:30},(_,i)=>({id:'reading-'+i,role:'assistant',text:'Saved paragraph '+i+'\\n\\n'+'A long saved line. '.repeat(30)})),{id:'reading-tool',runId:w.run.id,role:'assistant',text:'',tool:{id:'reading-read',name:'read',status:'Running',content:'Public preview'}},{id:'reading-live',runId:w.run.id,role:'assistant',text:'Streaming prose'}];adapter.emit();`,
  );
  await page.locator('.activity > summary').click();
  await page.locator('.tool-event > summary').click();
  await page.locator('.tool-raw > summary').click();
  await page.locator('#composer').fill('Keep selected draft');
  await page.locator('#composer').evaluate((input: HTMLTextAreaElement) => {
    input.setSelectionRange(5, 13);
    (window as any).__readingInput = input;
    (window as any).__readingTool = document.querySelector('.tool-event');
  });
  await page.locator('#messages').evaluate(el => {
    el.scrollTop = 300;
    el.dispatchEvent(new Event('scroll'));
  });
  const anchor = page.locator('.message.assistant').filter({ hasText: 'Saved paragraph 2' }).first();
  const before = (await anchor.boundingBox())!.y;
  await api(
    page,
    `const w=adapter.getWork('work-1');w.sessions[0].messages.at(-1).text+=' More real output.'.repeat(40);w.sessions[0].messages.find(m=>m.tool).tool.status='Completed';w.run.status='succeeded';adapter.emit();`,
  );
  assert.ok(Math.abs((await anchor.boundingBox())!.y - before) < 3);
  assert.equal(
    await page.evaluate(
      () =>
        document.querySelector('#composer') === (window as any).__readingInput &&
        document.querySelector('.tool-event') === (window as any).__readingTool,
    ),
    true,
  );
  assert.deepEqual(
    await page.locator('#composer').evaluate((input: HTMLTextAreaElement) => [input.selectionStart, input.selectionEnd]),
    [5, 13],
  );
  assert.equal(await page.locator('.tool-raw').evaluate((el: HTMLDetailsElement) => el.open), true);
  await button(page, 'scroll-bottom').click();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  await expect(button(page, 'scroll-bottom')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('Keep selected draft');
});

test('Chat redesign: failed message popovers keep independent anchors and keyboard return focus', async t => {
  const { page, requests } = await fixture(t, r =>
    r.path === 'works/work-1/runs' && r.method === 'POST'
      ? { status: 400, json: { code: 'INVALID_REQUEST', message: 'Explicit rejection' } }
      : undefined,
  );
  for (const text of ['First rejected message', 'Second rejected message']) {
    await page.locator('#composer').fill(text);
    await button(page, 'send-message').click();
    await expect(page.locator('.message.user').filter({ hasText: text }).locator('.message-submission.failed')).toBeVisible();
  }
  const second = page
    .locator('.message.user')
    .filter({ hasText: 'Second rejected message' })
    .locator('[data-action=chat-submission]');
  await second.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal')).toBeVisible();
  assert.deepEqual(
    await page.locator('[data-action=chat-submission]').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-expanded'))),
    ['false', 'true'],
  );
  await page.keyboard.press('Escape');
  await expect(second).toBeFocused();
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 2);
});

test('Chat redesign: late retry rejection cannot replace another message recovery or its retry target', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  const posts: any[] = [];
  const { page } = await fixture(t, async r => {
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      posts.push(JSON.parse(r.body));
      if (posts.length === 3) {
        await gate.promise;
        return { status: 400, json: { code: 'INVALID_REQUEST', message: 'Late A rejection' } };
      }
      return { status: 400, json: { code: 'INVALID_REQUEST', message: posts.length === 1 ? 'A rejection' : 'B rejection' } };
    }
  });
  for (const text of ['Message A', 'Message B']) {
    await page.locator('#composer').fill(text);
    await button(page, 'send-message').click();
    await expect(page.locator('.message.user').filter({ hasText: text }).locator('.message-submission.failed')).toBeVisible();
  }
  const a = page.locator('.message.user').filter({ hasText: 'Message A' }),
    b = page.locator('.message.user').filter({ hasText: 'Message B' });
  await a.locator('[data-action=chat-submission]').click();
  await button(page, 'retry-chat-submission').click();
  await expect.poll(() => posts.length).toBe(3);
  if (await page.locator('#modal').count()) await page.locator('#composer').focus();
  await b.locator('[data-action=chat-submission]').click();
  await expect(page.locator('#modal')).toContainText('B rejection');
  gate.resolve();
  await expect(a.locator('.message-submission.failed')).toBeVisible();
  await expect(page.locator('#modal')).toContainText('B rejection');
  await expect(page.locator('#modal')).not.toContainText('Late A rejection');
  assert.equal(posts.length, 3);
  await button(page, 'retry-chat-submission').click();
  await expect.poll(() => posts.length).toBe(4);
  assert.equal(posts[3].prompt, 'Message B');
  assert.equal(posts[2].prompt, 'Message A');
  await expect(a).toHaveCount(1);
  await expect(b).toHaveCount(1);
  await expect(page.locator('#composer')).toHaveValue('Message B');
});

test('Chat redesign: earlier adjacent calls keep the original tool nodes, expanded layers and focus', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await api(
    page,
    "const w=adapter.getWork('work-1');w.sessions[0].messages=[{id:'later-call',runId:'same-run',role:'assistant',text:'',tool:{id:'later',name:'read',status:'Completed',content:'Later public result'}}];adapter.emit();",
  );
  await page.locator('#composer').fill('Preserved tool reading draft');
  await page.locator('#composer').evaluate((input: HTMLTextAreaElement) => input.setSelectionRange(3, 13));
  await page.locator('.activity > summary').click();
  await page.locator('.tool-event > summary').click();
  await page.locator('.tool-raw > summary').click();
  const tool = page.locator('.tool-event').filter({ hasText: 'Later public result' }),
    raw = tool.locator('.tool-raw > summary');
  await tool.evaluate(n => {
    (window as any).__originalTool = n;
    (window as any).__originalRaw = n.querySelector('.tool-raw');
  });
  await expect(raw).toBeFocused();
  await api(
    page,
    "adapter.getWork('work-1').sessions[0].messages.unshift({id:'earlier-call',runId:'same-run',role:'assistant',text:'',tool:{id:'earlier',name:'read',status:'Completed',content:'Earlier public result'}});adapter.emit();",
  );
  assert.equal(
    await tool.evaluate(
      n => n === (window as any).__originalTool && n.querySelector('.tool-raw') === (window as any).__originalRaw,
    ),
    true,
  );
  for (const detail of [page.locator('.activity'), tool, tool.locator('.tool-raw')])
    assert.equal(await detail.evaluate((n: HTMLDetailsElement) => n.open), true);
  await expect(raw).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('Preserved tool reading draft');
  assert.deepEqual(
    await page.locator('#composer').evaluate((input: HTMLTextAreaElement) => [input.selectionStart, input.selectionEnd]),
    [3, 13],
  );
  await api(
    page,
    "adapter.getWork('work-1').sessions[0].messages.push({id:'newer-call',runId:'same-run',role:'assistant',text:'',tool:{id:'newer',name:'read',status:'Completed',content:'Newer public result'}});adapter.emit();",
  );
  assert.equal(await tool.evaluate(n => n === (window as any).__originalTool), true);
  await expect(raw).toBeFocused();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('Chat redesign: a later successful retry consumes its snapshot after repeated explicit rejection', async t => {
  let posts = 0;
  const { page } = await fixture(t, r =>
    r.path === 'works/work-1/runs' && r.method === 'POST'
      ? ++posts < 3
        ? { status: 400, json: { code: 'INVALID_REQUEST', message: 'Explicit rejection' } }
        : { json: { run: { workId: 'work-1', sessionId: 'session-1', runId: 'accepted-third', state: 1 } } }
      : undefined,
  );
  await page.locator('#composer').fill('The original message');
  await button(page, 'send-message').click();
  for (let i = 0; i < 2; i++) {
    await page.locator('.message-submission.failed button').click();
    await button(page, 'retry-chat-submission').click();
    if (i === 0) await expect(page.locator('.message-submission.failed')).toBeVisible();
  }
  await expect(page.locator('.message-submission')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('');
  assert.equal(posts, 3);
});

for (const width of [1440, 360])
  test(`Chat redesign: tool and raw reading anchors survive earlier calls at ${width}px`, async t => {
    const { page, requests } = await fixture(t, () => undefined);
    await openSharedChat(page);
    await page.setViewportSize({ width, height: 900 });
    await openSharedChat(page);
    const prose = (side: string) =>
      Array.from({ length: 12 }, (_, i) => ({
        id: `${side}-${i}`,
        role: 'assistant',
        text: `${side} ${i} ` + 'Saved prose. '.repeat(25),
      }));
    const messages = [
      ...prose('before'),
      {
        id: 'target-call',
        runId: 'reading-run',
        role: 'assistant',
        text: '',
        tool: { id: 'target', name: 'read', status: 'Completed', content: 'Public tool line.\n'.repeat(120) },
      },
      ...prose('after'),
    ];
    await api(page, `adapter.getWork('work-1').sessions[0].messages=${JSON.stringify(messages)};adapter.emit();`);
    await page.locator('#composer').fill('Keep this reading draft');
    await page.locator('#composer').evaluate((input: HTMLTextAreaElement) => input.setSelectionRange(5, 12));
    await page.locator('.activity > summary').click();
    await page.locator('.tool-event > summary').click();
    await page.locator('.tool-raw > summary').click();
    const tool = page.locator('.tool-event').filter({ hasText: 'Public tool line.' }),
      raw = tool.locator('.tool-raw');
    await tool.evaluate(n => {
      (window as any).__anchorTool = n;
      (window as any).__anchorRaw = n.querySelector('.tool-raw');
    });
    for (const [index, target] of [tool, raw].entries()) {
      await raw.locator('summary').focus();
      await target.evaluate((n, index) => {
        const pane = document.querySelector<HTMLElement>('#messages')!;
        pane.scrollTop += n.getBoundingClientRect().top - pane.getBoundingClientRect().top - (index === 0 ? 20 : -80);
        pane.dispatchEvent(new Event('scroll'));
      }, index);
      const before = (await target.boundingBox())!.y;
      await api(
        page,
        `const s=adapter.getWork('work-1').sessions[0],at=s.messages.findIndex(m=>m.id==='target-call');s.messages.splice(at,0,{id:'older-${index}',runId:'reading-run',role:'assistant',text:'',tool:{id:'older-${index}',name:'read',status:'Completed',content:'Earlier public result'}});s.messages.find(m=>m.id==='target-call').tool.content+='New public result tail.';adapter.emit();`,
      );
      const after = (await target.boundingBox())!.y;
      assert.ok(
        Math.abs(after - before) < 2,
        `Visible ${index === 0 ? 'tool' : 'raw'} anchor moved ${after - before}px at ${width}px`,
      );
      assert.equal(
        await tool.evaluate(
          n => n === (window as any).__anchorTool && n.querySelector('.tool-raw') === (window as any).__anchorRaw,
        ),
        true,
      );
      for (const detail of [page.locator('.activity'), tool, raw])
        assert.equal(await detail.evaluate((n: HTMLDetailsElement) => n.open), true);
      await expect(raw.locator('summary')).toBeFocused();
      await expect(page.locator('#composer')).toHaveValue('Keep this reading draft');
      assert.deepEqual(
        await page.locator('#composer').evaluate((input: HTMLTextAreaElement) => [input.selectionStart, input.selectionEnd]),
        [5, 12],
      );
    }
    await button(page, 'scroll-bottom').click();
    await expect(button(page, 'scroll-bottom')).toHaveCount(0);
    assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  });

test('accepted Chat Run failure is sticky while its original message and recovery remain local', async t => {
  const events = deferred();
  t.after(() => events.resolve());
  let accepted = false;
  let failed = false;
  const failure = { code: 'MODEL_AUTHENTICATION_FAILED', message: 'Synthetic original Run model failure', retryable: false };
  const run = () => ({
    workId: 'work-1',
    sessionId: 'session-1',
    runId: 'run-late-failure',
    state: failed ? 5 : 1,
    ...(failed ? { error: failure } : {}),
  });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      accepted = true;
      return { json: { run: run() } };
    }
    if (r.path === 'works/work-1/runs/run-late-failure/events') {
      await events.promise;
      failed = true;
      return {
        body: JSON.stringify({ sequence: 1, kind: { $case: 'state', state: { state: 5, error: failure } } }) + '\n',
        headers: { 'Content-Type': 'application/x-ndjson' },
      };
    }
    if (r.path === 'works/work-1/runs/run-late-failure') return { json: { run: run() } };
    if (accepted && r.path === 'works/work-1/sessions/session-1/history')
      return {
        json: {
          session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null },
          messages: [
            {
              entryId: 'run-late-failure-user',
              runId: 'run-late-failure',
              role: 'user',
              blocks: [{ blockId: 'accepted-text', type: 'text', text: 'Original failing prompt' }],
            },
          ],
          runs: [run()],
        },
      };
  });
  await page.locator('#composer').fill('Original failing prompt');
  await button(page, 'send-message').click();
  await expect(page.locator('.message.user').filter({ hasText: 'Original failing prompt' })).toHaveCount(1);
  await expect(page.locator('.notice-host .notice-success')).toHaveCount(0);
  events.resolve();
  const notice = page.locator('.notice-host .notice-error').filter({ hasText: 'Synthetic original Run model failure' });
  await expect(notice).toHaveCount(1);
  await page.waitForTimeout(3200);
  await expect(notice).toBeVisible();
  await expect(page.locator('.message-execution')).toContainText('Synthetic original Run model failure');
  await notice.locator('.notice-close').click();
  await expect(page.locator('.message-execution')).toContainText('Synthetic original Run model failure');
  await expect(page.locator('.message.user').filter({ hasText: 'Original failing prompt' })).toHaveCount(1);
  assert.equal(requests.filter(r => r.path === 'works/work-1/runs' && r.method === 'POST').length, 1);
});
