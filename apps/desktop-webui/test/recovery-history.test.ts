import { type Reply, fixture, api, beginExpiredRun, button, chatWrites, controlRun, controlFixture } from './recovery-fixture.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { openSharedChat } from './work-navigation.js';

test('R3 expired cursor terminal readback replaces history exactly once and never reconnects or resubmits', async t => {
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.path.endsWith('/events')) return { status: 410 };
    if (r.path.endsWith('/runs/original-run')) return { json: { run: { state: 4, finalText: 'final answer' } } };
    if (r.path.endsWith('/sessions/session-1/history'))
      return {
        json: {
          messages: [
            { entryId: 'original-user', runId: 'original-run', role: 'user', text: 'original prompt' },
            {
              entryId: 'original-answer',
              runId: 'original-run',
              role: 'assistant',
              blocks: [{ blockId: 'original-run-final', type: 'text', text: 'final answer' }],
            },
          ],
        },
      };
  });
  await beginExpiredRun(page);
  await page.waitForTimeout(2200);
  const value = await api(page, `return adapter.getWork('work-1');`);
  assert.equal(value.run.status, 'succeeded');
  assert.equal(value.run.error, undefined);
  assert.equal(value.sessions[0].messages.filter((m: any) => m.text === 'final answer').length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/events')).length, 1);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  assert(requests.some(r => r.path.endsWith('/sessions/session-1/history')));
});

test('R3 active history recovery polls serially with backoff, recovers network errors and stops at terminal', async t => {
  let reads = 0,
    historyReads = 0,
    active = 0,
    maxActive = 0;
  const times: number[] = [];
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/events')) return { status: 410 };
    if (r.path.endsWith('/runs/original-run')) {
      times.push(Date.now());
      maxActive = Math.max(maxActive, ++active);
      await new Promise(done => setTimeout(done, 100));
      active--;
      reads++;
      return reads === 1
        ? { status: 503, json: { message: 'offline' } }
        : { json: { run: { state: reads < 4 ? 2 : 4, finalText: 'recovered' } } };
    }
    if (r.path.endsWith('/sessions/session-1/history')) {
      historyReads++;
      return { json: { messages: [{ role: 'assistant', text: reads < 4 ? 'partial history' : 'recovered' }] } };
    }
  });
  await beginExpiredRun(page);
  await expect.poll(() => api(page, `return adapter.getWork('work-1').run.status;`), { timeout: 12000 }).toBe('succeeded');
  assert.equal(maxActive, 1);
  assert(times[1]! - times[0]! >= 1900);
  const count = reads;
  await page.waitForTimeout(2200);
  assert.equal(reads, count);
  assert(historyReads >= 3);
  assert.equal(requests.filter(r => r.path.endsWith('/events')).length, 1);
});

test('R3 terminal history failure is explicit and late responses after identity change are discarded', async t => {
  let failHistory = false,
    delayed = false;
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/events')) return { status: 410 };
    if (r.path.endsWith('/runs/original-run')) {
      if (delayed) await new Promise(done => setTimeout(done, 500));
      return { json: { run: { state: 4, finalText: 'final' } } };
    }
    if (r.path.endsWith('/sessions/session-1/history') && failHistory)
      return { status: 503, json: { message: 'history unavailable' } };
  });
  failHistory = true;
  await beginExpiredRun(page);
  const run = await api(page, `return adapter.getWork('work-1').run;`);
  assert.equal(run.status, 'succeeded');
  assert.match(run.error, /History recovery failed/);
  failHistory = false;
  await api(page, `return adapter.resumeRun('work-1');`);
  assert.equal(await api(page, `return adapter.getWork('work-1').run.error;`), undefined);
  delayed = true;
  await api(page, `adapter.getWork('work-1').run.status='running'; void adapter.resumeRun('work-1');`);
  await api(page, `await adapter.switchCore('http://another.test');`);
  await page.waitForTimeout(650);
  assert.deepEqual(await api(page, `return adapter.state.works;`), []);
});

test('R3 forbidden/deleted Runs stop automatic history reads; successive transient failures use 2/4 second backoff', async t => {
  let status = 503,
    reads = 0;
  const times: number[] = [];
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/events')) return { status: 410 };
    if (r.path.endsWith('/runs/original-run')) {
      reads++;
      times.push(Date.now());
      return reads <= 2
        ? { status: 503, json: { message: 'retryable' } }
        : { status, json: { code: status === 403 ? 'FORBIDDEN' : 'NOT_FOUND' } };
    }
  });
  status = 403;
  await beginExpiredRun(page);
  await expect.poll(() => reads, { timeout: 9000 }).toBe(3);
  assert(times[1]! - times[0]! >= 1900);
  assert(times[2]! - times[1]! >= 3900);
  await page.waitForTimeout(2200);
  assert.equal(reads, 3);
  status = 404;
  await api(page, `return adapter.resumeRun('work-1');`);
  await page.waitForTimeout(2200);
  assert.equal(reads, 4);
  assert.equal(requests.filter(r => r.path.endsWith('/events')).length, 1);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('Reconcile history: 410 readback remains bound to the original Run beside an active Service', async t => {
  let recovering = false,
    failRunRead = false,
    delayRunRead = false,
    historyReads = 0,
    entered = false,
    release!: () => void,
    releaseRetry!: () => void;
  const gate = new Promise<void>(done => (release = done));
  const retryGate = new Promise<void>(done => (releaseRetry = done));
  t.after(() => {
    release();
    releaseRetry();
  });
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/runs/active')) return { json: { run: controlRun() } };
    if (r.path.endsWith('/runs/run-original/events')) return { status: 410 };
    if (r.path.endsWith('/runs/run-original')) {
      if (delayRunRead) await retryGate;
      return failRunRead
        ? { status: 503, json: { message: 'Original Run read unavailable' } }
        : {
            json: {
              ...controlRun('run-original', 5, 'session-1', { kind: 'chat' }),
              error: { message: 'Original execution failed' },
            },
          };
    }
    if (recovering && r.path.endsWith('/sessions/session-1/history')) {
      if (++historyReads === 1) {
        entered = true;
        await gate;
        return { status: 503, json: { message: 'Original history unavailable' } };
      }
      return {
        json: {
          messages: [
            { role: 'user', text: 'original prompt' },
            { role: 'assistant', text: 'Original recovered reply' },
          ],
        },
      };
    }
    return controlFixture(r);
  });
  await expect(page.locator('iframe')).toBeVisible();
  await page.locator('#composer').fill('Preserve next message');
  await api(page, "window.reconcileFrame=document.querySelector('iframe');");
  recovering = true;
  await api(
    page,
    "adapter.getWork('work-1').run={id:'run-original',sessionId:'session-1',status:'running',cursor:77,created:'',source:{kind:'chat'}};window.reconcileRecovery=adapter.resumeRun('work-1');",
  );
  await expect.poll(() => entered).toBe(true);
  await api(page, "await adapter.loadActiveRun('work-1',true);");
  release();
  await api(page, 'await window.reconcileRecovery;');
  const original = page.locator('.message-execution').filter({
    has: page.locator('[data-run-id=run-original][data-session=session-1]'),
  });
  const originalReads = () => requests.filter(r => r.method === 'GET' && r.path.endsWith('/runs/run-original')).length;
  // The readback failure is different from the Run's already-confirmed failure.
  const first = await api(page, "return adapter.getWork('work-1').run;");
  assert.equal(first.id, 'run-original');
  assert.equal(first.status, 'failed');
  assert.equal(first.executionError, 'Original execution failed');
  assert.match(first.error, /History recovery failed.*Original history unavailable/s);
  await expect(original).toContainText('Original execution failed');
  await expect(original).toContainText('History recovery failed');
  const details = original.getByRole('button', { name: 'Run details', exact: true });
  await expect(details).toHaveAttribute('data-session', 'session-1');
  await expect(original.locator('[data-action=resume-run]')).toHaveCount(0);
  await expect(button(page, 'send-message')).toHaveAttribute('data-cancel-run-id', 'run-background');
  await details.click();
  const inspector = page.locator('#run-inspector');
  await expect(inspector).toContainText('Original execution failed');
  await expect(inspector).toContainText('Original history unavailable');
  const recheck = inspector.locator('[data-action=recheck-run-history][data-run-id=run-original][data-session=session-1]');
  await expect(recheck).toHaveAccessibleName('Check history');
  await expect(recheck).toBeEnabled();
  const beforeRecheck = originalReads();
  failRunRead = true;
  await recheck.click();
  await expect(inspector).toContainText('Original execution failed');
  await expect(inspector).toContainText('Original Run read unavailable');
  await expect(inspector.getByText(/History recovery failed/)).toHaveCount(1);
  assert.equal(originalReads(), beforeRecheck + 1);
  failRunRead = false;
  delayRunRead = true;
  const readStart = requests.length;
  await recheck.focus();
  await page.keyboard.press('Enter');
  await expect(recheck).toHaveAttribute('aria-busy', 'true');
  await expect(recheck).toBeDisabled();
  await expect(recheck).toBeFocused();
  await recheck.evaluate((el: HTMLButtonElement) => el.click());
  await expect.poll(originalReads).toBe(beforeRecheck + 2);
  await page.keyboard.press('Escape');
  await expect(inspector).toHaveCount(0);
  await expect(details).toBeFocused();
  await page.locator('#composer').evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(2, 8);
  });
  releaseRetry();
  await expect(page.locator('#messages')).toContainText('Original recovered reply');
  await expect(original).not.toContainText('History recovery failed');
  await expect(inspector).toHaveCount(0);
  await expect(page.locator('#composer')).toBeFocused();
  assert.deepEqual(await page.locator('#composer').evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]), [2, 8]);
  assert.equal(originalReads(), beforeRecheck + 2);
  const readback = requests.slice(readStart);
  assert.ok(readback.some(r => r.path.endsWith('/sessions/session-1/history') && new URLSearchParams(r.search).get('runId') === 'run-original'));
  assert.ok(readback.every(r => r.method === 'GET'));
  const facts = await api(
    page,
    "const w=adapter.getWork('work-1');return {run:w.run.id,status:w.run.status,error:w.run.error,replies:w.sessions[0].messages.filter(m=>m.text==='Original recovered reply').length,active:adapter.activeRuns.get('work-1').run.id,frame:window.reconcileFrame===document.querySelector('iframe')};",
  );
  assert.deepEqual(facts, {
    run: 'run-original',
    status: 'failed',
    error: 'Original execution failed',
    replies: 1,
    active: 'run-background',
    frame: true,
  });
  await expect(original).toContainText('Original execution failed');
  await expect(button(page, 'send-message')).toHaveAttribute('data-cancel-run-id', 'run-background');
  await details.click();
  await expect(inspector).toContainText('Original execution failed');
  await expect(inspector).not.toContainText('History recovery failed');
  await expect(recheck).toHaveCount(0);
  await expect(inspector.getByRole('button', { name: 'Cancel run', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#composer')).toHaveValue('Preserve next message');
  assert.equal(requests.filter(r => r.path.endsWith('/runs/run-original/events')).length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/sessions/session-auto/history')).length, 0);
  assert.equal(chatWrites(requests).length, 0);
});

test('Chat reload keeps a cancelled older turn before successful numeric messages', async t => {
  const segment = (runId: string, order: number, text: string) => ({
    entryId: `${runId}-user`,
    entryOrder: order,
    role: 'user',
    runId,
    blockId: `${runId}-user-0`,
    blockIndex: 0,
    blockCount: 1,
    type: 'text',
    text,
    byteOffset: 0,
    totalBytes: new TextEncoder().encode(text).length,
    complete: true,
  });
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/history-capabilities'))
      return { json: { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 } };
    if (r.path.endsWith('/history'))
      return {
        json: {
          contractVersion: 1,
          session: {
            workId: 'work-1',
            sessionId: 'session-1',
            modelPreference: null,
            thinkingLevel: 'off',
            source: { kind: 'chat' },
          },
          snapshotId: 'snapshot-new',
          segments: [segment('one', 10, '1'), segment('four', 11, '4')],
          runs: [controlRun('one', 4, 'session-1', { kind: 'chat' }), controlRun('four', 4, 'session-1', { kind: 'chat' })],
          nextCursor: null,
          hasMore: false,
        },
      };
    return controlFixture(r);
  });
  await openSharedChat(page);
  await api(
    page,
    `const w=adapter.getWork('work-1'),session=w.sessions.find(s=>s.id==='session-1');
  session.runs.push({id:'old',sessionId:session.id,status:'cancelled',cursor:0,created:''});
  session.messages=[{id:'old-user',runId:'old',role:'user',text:'Earlier request'},
   {id:'old-tool',runId:'old',role:'assistant',text:'',tool:{id:'old-tool',name:'read',status:'Completed',content:'Old result'}},
   {id:'one-user',runId:'one',role:'user',text:'1'},{id:'four-user',runId:'four',role:'user',text:'4'}];
  await adapter.loadEarlierHistory(w.id,session.id,true);`,
  );
  const order = await page.locator('#messages .message.user .message-text').allTextContents();
  assert.deepEqual(order, ['Earlier request', '1', '4']);
  const cancelled = page.locator('.message-execution').filter({ hasText: 'Run cancelled' });
  await expect(cancelled).toHaveCount(1);
  assert.equal(
    await cancelled.evaluate(
      el =>
        !!(
          el.compareDocumentPosition(document.querySelectorAll('#messages .message.user')[1]!) & Node.DOCUMENT_POSITION_FOLLOWING
        ),
    ),
    true,
  );
  assert.equal(chatWrites(requests).length, 0);
});

test('History pages: recent-only opening, earlier anchor, draft and partial Markdown remain safe', async t => {
  let pages = 0;
  const segment = (id: string, order: number, text: string, offset = 0, total = new TextEncoder().encode(text).length) => ({
    entryId: id,
    entryOrder: order,
    role: 'assistant',
    runId: '',
    blockId: `${id}-0`,
    blockIndex: 0,
    blockCount: 1,
    type: 'text',
    text,
    byteOffset: offset,
    totalBytes: total,
    complete: offset + new TextEncoder().encode(text).length === total,
  });
  const history = (segments: any[], cursor: string | null) => ({
    contractVersion: 1,
    session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, thinkingLevel: 'off', source: { kind: 'chat' } },
    snapshotId: 'snapshot',
    segments,
    runs: [],
    nextCursor: cursor,
    hasMore: !!cursor,
  });
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/history-capabilities'))
      return { json: { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 } };
    if (r.path.endsWith('/history')) {
      pages++;
      return {
        json: r.search.includes('cursor=')
          ? history([segment('older', 0, 'Earlier saved message')], null)
          : history(
              [
                segment('partial', 1, '[unfinished](https://example.test)', 3, 37),
                ...Array.from({ length: 30 }, (_, i) =>
                  segment(`recent-${i}`, i + 2, `Recent ${i}\n\n` + 'Saved line. '.repeat(20)),
                ),
              ],
              'older',
            ),
      };
    }
    return undefined;
  });
  await expect(page.locator('[data-action=load-earlier-history]')).toHaveCount(1);
  assert.ok(pages >= 1);
  assert.equal(
    requests.some(r => r.path.endsWith('/history') && r.search.includes('cursor=')),
    false,
  );
  assert.equal(
    requests.some(r => r.path.endsWith('/sessions/session-1')),
    false,
  );
  const initialPages = pages;
  await page.locator('#composer').fill('Keep this draft');
  await page.locator('#messages').evaluate(el => {
    el.scrollTop = 0;
    el.dispatchEvent(new Event('scroll'));
  });
  await expect(page.locator('#messages a[href="https://example.test"]')).toHaveCount(0);
  await expect(page.locator('.message-history-status').first()).toBeVisible();
  const anchor = page.locator('[data-message-key]').filter({ hasText: 'Recent 0' }).first();
  const before = (await anchor.boundingBox())!.y;
  await page.locator('[data-action=load-earlier-history]').click();
  await expect(page.locator('#messages')).toContainText('Earlier saved message');
  await expect(page.locator('#composer')).toHaveValue('Keep this draft');
  const after = (await anchor.boundingBox())!.y;
  assert.ok(Math.abs(after - before) < 5, `reading anchor moved ${after - before}`);
  assert.equal(pages, initialPages + 1);
});

test('History pages: mixed final result readback preserves complete Markdown and one tool', async t => {
  const runId = 'mixed-run',
    entryId = 'mixed-final';
  const part = (index: number, text: string, type = 'text') => ({
    entryId,
    entryOrder: 0,
    role: 'assistant',
    runId,
    blockId: `${entryId}-${index}`,
    blockIndex: index,
    blockCount: 3,
    type,
    text,
    byteOffset: 0,
    totalBytes: new TextEncoder().encode(text).length,
    complete: true,
  });
  const first = part(0, '**Before**'),
    tool = { ...part(1, '', 'tool-call'), toolCallId: 'call-1', toolName: 'read' },
    last = part(2, '**After**');
  const ref = { workId: 'work-1', sessionId: 'session-1', runId, content: 'result', entryId };
  const summary = { workId: 'work-1', sessionId: 'session-1', runId, state: 6, resultRef: ref };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/history-capabilities'))
      return { json: { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 } };
    if (r.path.endsWith('/history'))
      return {
        json: {
          contractVersion: 1,
          session: {
            workId: 'work-1',
            sessionId: 'session-1',
            modelPreference: null,
            thinkingLevel: 'off',
            source: { kind: 'chat' },
          },
          snapshotId: 'snapshot',
          segments: r.search.includes('content=result') ? [first, last] : [first, tool, last],
          runs: [summary],
          nextCursor: null,
          hasMore: false,
        },
      };
    return undefined;
  });
  await expect(page.locator('.message-text strong')).toHaveCount(2);
  await page.locator('#composer').fill('Keep my draft');
  await api(
    page,
    `return adapter.loadSavedRun('work-1',{id:'mixed-run',sessionId:'session-1',status:'cancelled',cursor:0,created:'',resultRef:${JSON.stringify(ref)}});`,
  );
  await expect(page.locator('.history-partial')).toHaveCount(0);
  await expect(page.locator('.message-text strong')).toHaveCount(2);
  await expect(page.locator('.tool-event')).toHaveCount(1);
  await expect(page.locator('#composer')).toHaveValue('Keep my draft');
  assert.ok(requests.some(r => r.path.endsWith('/history') && r.search.includes('content=result')));
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  assert.equal(
    requests.some(r => r.path.endsWith('/sessions/session-1')),
    false,
  );
});

test('History pages: tool-only cancelled Run recovers its complete empty result without a blank reply', async t => {
  const runId = 'original-run',
    entryId = 'sdk-tool',
    resultId = `${runId}-final`;
  const basePart = {
    entryOrder: 0,
    role: 'assistant',
    runId,
    blockIndex: 0,
    blockCount: 1,
    text: '',
    byteOffset: 0,
    totalBytes: 0,
    complete: true,
  };
  const tool = { ...basePart, entryId, blockId: `${entryId}-0`, type: 'tool-call', toolCallId: 'call-1', toolName: 'read' };
  const result = { ...basePart, entryId: resultId, entryOrder: 1, blockId: `${resultId}-0`, type: 'run-result' };
  const ref = { workId: 'work-1', sessionId: 'session-1', runId, content: 'result', entryId: resultId };
  const summary = { workId: 'work-1', sessionId: 'session-1', runId, state: 6, resultRef: ref };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/history-capabilities'))
      return { json: { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 } };
    if (r.path.endsWith('/history'))
      return {
        json: {
          contractVersion: 1,
          session: {
            workId: 'work-1',
            sessionId: 'session-1',
            modelPreference: null,
            thinkingLevel: 'off',
            source: { kind: 'chat' },
          },
          snapshotId: 'snapshot',
          segments: r.search.includes('content=result') ? [result] : [tool, result],
          runs: [summary],
          nextCursor: null,
          hasMore: false,
        },
      };
    if (r.path.endsWith('/events')) return { status: 410, json: { code: 'CURSOR_EXPIRED' } };
    if (r.path.endsWith('/runs/original-run')) return { json: summary };
    return undefined;
  });
  await expect(page.locator('.tool-event')).toHaveCount(1);
  await page.locator('#composer').fill('Keep my draft');
  await page.clock.install();
  await beginExpiredRun(page);
  await page.clock.runFor(7000);
  const run = await api(page, `return adapter.getWork('work-1').run;`);
  assert.equal(run.status, 'cancelled');
  assert.equal(run.error, undefined);
  assert.equal(await api(page, `return adapter.readRunResult('work-1',adapter.getWork('work-1').run);`), '');
  await expect(page.locator('.history-partial')).toHaveCount(0);
  await expect(page.locator('.tool-event')).toHaveCount(1);
  await expect(page.locator('.message.assistant')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('Keep my draft');
  assert.equal(requests.filter(r => r.path.endsWith('/events')).length, 1);
  assert.equal(
    requests.some(r => r.path.endsWith('/sessions/session-1')),
    false,
  );
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});
