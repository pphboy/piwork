import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { fixture, api, button } from './feedback-fixture.js';

test('Chat history: consecutive Send completion and refresh keep confirmed turn order', async t => {
  const turns: { runId: string; prompt: string; key: string }[] = [];
  const session = { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } };
  const run = (n: number) => ({
    workId: 'work-1',
    sessionId: 'session-1',
    runId: `run-${n}`,
    submissionKey: turns[n - 1]?.key,
    state: 4,
  });
  const segments = () =>
    turns.flatMap((turn, index) => [
      {
        entryId: `${turn.runId}-user`,
        entryOrder: index * 2,
        role: 'user',
        runId: turn.runId,
        blockId: `${turn.runId}-user-0`,
        blockIndex: 0,
        blockCount: 1,
        type: 'text',
        text: turn.prompt,
        byteOffset: 0,
        totalBytes: Buffer.byteLength(turn.prompt),
        complete: true,
      },
      {
        entryId: `reply-${index}`,
        entryOrder: index * 2 + 1,
        role: 'assistant',
        runId: turn.runId,
        blockId: `reply-${index}-0`,
        blockIndex: 0,
        blockCount: 1,
        type: 'text',
        text: `Reply ${index + 1}`,
        byteOffset: 0,
        totalBytes: Buffer.byteLength(`Reply ${index + 1}`),
        complete: true,
        streamId: `${turn.runId}-text-1`,
        streamOffset: 0,
      },
    ]);
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/history-capabilities'))
      return { json: { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 } };
    if (r.path === 'works/work-1/runs/active') return { json: { run: null } };
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      const body = JSON.parse(r.body),
        n = turns.length + 1;
      turns.push({ runId: `run-${n}`, prompt: body.prompt, key: body.submissionKey });
      return { json: { run: { ...run(n), state: 1 } } };
    }
    const match = /\/runs\/run-(\d+)(\/events)?$/.exec(r.path);
    if (match) {
      const n = Number(match[1]);
      return match[2]
        ? {
            body: [
              { sequence: 1, kind: { $case: 'text', text: { delta: `Reply ${n}` } } },
              { sequence: 2, kind: { $case: 'state', state: { state: 4 } } },
            ]
              .map(e => JSON.stringify(e) + '\n')
              .join(''),
          }
        : { json: { run: run(n) } };
    }
    if (r.path.endsWith('/history')) {
      const query = new URLSearchParams(r.search),
        runId = query.get('runId');
      return {
        json: {
          contractVersion: 1,
          session,
          snapshotId: query.get('snapshot') || `snapshot-${turns.length}`,
          segments: segments().filter(part => !runId || part.runId === runId),
          runs: turns.map((_, index) => ({ ...run(index + 1), resultRef: null })),
          hasMore: false,
          nextCursor: null,
        },
      };
    }
  });
  for (let n = 1; n <= 3; n++) {
    await page.locator('#composer').fill(`Question ${n}`);
    await button(page, 'send-message').click();
    await expect
      .poll(() =>
        api(
          page,
          `const messages=adapter.getWork('work-1').sessions[0].messages;return messages.length===${n * 2}&&messages.every(m=>m.historyStored&&!m.historyOrderUnconfirmed&&!m.historyRecoveryUnconfirmed);`,
        ),
      )
      .toBe(true);
  }
  await expect(page.locator('.messages .message-text')).toHaveText([
    'Question 1',
    'Reply 1',
    'Question 2',
    'Reply 2',
    'Question 3',
    'Reply 3',
  ]);
  await expect(page.locator('.message-history-status')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.messages .message-text')).toHaveText([
    'Question 1',
    'Reply 1',
    'Question 2',
    'Reply 2',
    'Question 3',
    'Reply 3',
  ]);
  await expect(page.locator('.message-history-status')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/runs')).length, 3);
});

test('Paged message identity: a fixed Agent without live coordinates shows one answer and one Run', async t => {
  const posts: any[] = [];
  const session = { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } };
  const run = (state = 4) => ({
    workId: 'work-1',
    sessionId: 'session-1',
    runId: 'run-1',
    submissionKey: posts[0]?.submissionKey,
    state,
    finalText: state === 4 ? 'Reply' : '',
  });
  const segments = () => [
    {
      entryId: 'run-1-user',
      entryOrder: 0,
      role: 'user',
      runId: 'run-1',
      blockId: 'run-1-user-0',
      blockIndex: 0,
      blockCount: 1,
      type: 'text',
      text: 'Question',
      byteOffset: 0,
      totalBytes: Buffer.byteLength('Question'),
      complete: true,
    },
    {
      entryId: 'saved-reply',
      entryOrder: 1,
      role: 'assistant',
      runId: 'run-1',
      blockId: 'saved-reply-0',
      blockIndex: 0,
      blockCount: 1,
      type: 'text',
      text: 'Reply',
      byteOffset: 0,
      totalBytes: Buffer.byteLength('Reply'),
      complete: true,
    },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/history-capabilities'))
      return { json: { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 } };
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      posts.push(JSON.parse(r.body));
      return { json: { run: run(1) } };
    }
    if (/^works\/work-1\/runs\/run-1$/.test(r.path)) return { json: { run: run() } };
    if (r.path === 'works/work-1/runs/run-1/events')
      return {
        body: [
          { sequence: 1, kind: { $case: 'text', text: { delta: 'Reply' } } },
          { sequence: 2, kind: { $case: 'state', state: { state: 4, finalText: 'Reply' } } },
        ]
          .map(event => JSON.stringify(event) + '\n')
          .join(''),
        headers: { 'Content-Type': 'application/x-ndjson' },
      };
    if (r.path.endsWith('/history'))
      return {
        json: {
          contractVersion: 1,
          session,
          snapshotId: 'frozen',
          segments: segments(),
          runs: posts.length ? [{ ...run(), resultRef: null }] : [],
          hasMore: false,
          nextCursor: null,
        },
      };
  });
  await page.locator('#composer').fill('Question');
  await button(page, 'send-message').click();
  await expect
    .poll(() =>
      api(
        page,
        `const messages=adapter.getWork('work-1').sessions[0].messages;return messages.length===2&&messages.every(m=>m.text&&!m.historyRecoveryUnconfirmed);`,
      ),
    )
    .toBe(true);
  await expect(page.locator('#messages .message.user')).toHaveCount(1);
  await expect(page.locator('#messages .message.assistant')).toHaveCount(1);
  await api(page, `await adapter.loadSession('work-1','session-1');await adapter.loadSession('work-1','session-1');`);
  await expect(page.locator('#messages .message.user')).toHaveCount(1);
  await expect(page.locator('#messages .message.assistant')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#messages .message.user')).toHaveCount(1);
  await expect(page.locator('#messages .message.assistant')).toHaveCount(1);
  assert.equal(posts.length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'works/work-1/runs').length, 1);
});

test('Paged message identity: saved prefixes, split blocks and final takeover keep the reading prose', async t => {
  const paragraphs = Array.from(
      { length: 180 },
      (_, index) => `Paragraph ${String(index).padStart(3, '0')} ${'Reading prose. '.repeat(6)}`,
    ),
    text = paragraphs.join('\n\n');
  const session = { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } };
  let stage = 0,
    savedSegments: any[] = [];
  const encoder = new TextEncoder();
  const block = (entryId: string, blockId: string, value: string, index: number, count: number, order = 2) => ({
    entryId,
    entryOrder: order,
    role: 'assistant',
    runId: 'run-1',
    blockId,
    blockIndex: index,
    blockCount: count,
    type: 'text',
    text: value,
    byteOffset: 0,
    totalBytes: encoder.encode(value).length,
    complete: true,
  });
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/history-capabilities'))
      return { json: { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 } };
    if (/^works\/work-1\/runs\/run-1$/.test(r.path))
      return { json: { run: { workId: 'work-1', sessionId: 'session-1', runId: 'run-1', state: 4, finalText: text } } };
    if (r.path.endsWith('/history'))
      return {
        json: {
          contractVersion: 1,
          session,
          snapshotId: `frozen-${stage}`,
          segments: [
            {
              entryId: 'run-1-user',
              entryOrder: 0,
              role: 'user',
              runId: 'run-1',
              blockId: 'run-1-user-0',
              blockIndex: 0,
              blockCount: 1,
              type: 'text',
              text: 'Question',
              byteOffset: 0,
              totalBytes: 8,
              complete: true,
            },
            ...savedSegments,
          ],
          runs: [],
          hasMore: false,
          nextCursor: null,
        },
      };
  });
  await api(
    page,
    `const s=adapter.getWork('work-1').sessions[0],sources=adapter.liveSources('work-1','session-1');
  sources.acceptInput({id:'run-1-user',runId:'run-1',role:'user',text:'Question'});sources.begin('run-1',0);sources.text('run-1',1,${JSON.stringify(text)});
  s.messages=[{id:'run-1-user',runId:'run-1',role:'user',text:'Question'},{id:'run-1-text-1',runId:'run-1',role:'assistant',text:${JSON.stringify(text)}},{id:'run-1-tool-live',runId:'run-1',role:'assistant',text:'',tool:{id:'call-1',name:'read',status:'Completed',content:'Public tool output.\\n'.repeat(40)}}];adapter.emit();`,
  );
  await page.locator('#composer').fill('Keep this reading draft');
  await page.locator('#composer').evaluate((input: HTMLTextAreaElement) => input.setSelectionRange(4, 11));
  await page.locator('.activity > summary').click();
  await page.locator('.tool-event > summary').click();
  const visible = () =>
    page.evaluate(() => {
      const pane = document.querySelector<HTMLElement>('#messages')!,
        box = pane.getBoundingClientRect(),
        range = document.caretRangeFromPoint?.(box.left + 24, box.top + 2),
        node = range?.startContainer;
      return node ? (node.textContent || '').slice(range!.startOffset, range!.startOffset + 32) : undefined;
    });
  const stmt = () =>
    api(
      page,
      `const s=adapter.getWork('work-1').sessions[0];return {draft:document.querySelector('#composer').value,selection:[document.querySelector('#composer').selectionStart,document.querySelector('#composer').selectionEnd],open:[...document.querySelectorAll('details')].filter(d=>d.open).length,joined:s.messages.filter(m=>m.role==='assistant'&&!m.tool).map(m=>m.text).join('')};`,
    );
  await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>('#messages')!,
      node = document.querySelector<HTMLElement>('[data-message-key$=":run-1-text-1"]')!;
    pane.scrollTop += node.getBoundingClientRect().top - pane.getBoundingClientRect().top + 520;
    pane.dispatchEvent(new Event('scroll'));
  });
  const before = await visible();
  assert.ok(before);
  for (const [next, cuts] of [
    [900, [900]],
    [1800, [900, 1800]],
    [text.length, [900, 1800, text.length]],
  ] as const) {
    stage++;
    savedSegments =
      cuts.length === 1 && next < text.length
        ? [block('saved-live', 'saved-live-0', text.slice(0, next), 0, 1)]
        : cuts.map((cut, index) =>
            block('saved-final', `saved-final-${index}`, text.slice(index ? cuts[index - 1] : 0, cut), index, cuts.length),
          );
    await api(
      page,
      `adapter.historyProjection('work-1','session-1').clear();await adapter.loadSavedRun('work-1',{id:'run-1',sessionId:'session-1',status:'succeeded',cursor:9,created:'2026-10-30T00:00:00Z'});`,
    );
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const afterMeasure = await visible(),
      state = await stmt();
    assert.equal(afterMeasure, before, `same reading prose after stage ${stage}`);
    assert.equal(state.draft, 'Keep this reading draft');
    assert.deepEqual(state.selection, [4, 11]);
    assert.ok(state.open >= 2, 'Activity and raw tool stay expanded');
    assert.equal(state.joined, text, `saved prefix and one uncovered tail never duplicate content at stage ${stage}`);
  }
  await expect(page.locator('#composer')).toHaveValue('Keep this reading draft');
});

test('Paged message identity: failed output keeps a saved prefix and one uncovered tail', async t => {
  const posts: any[] = [];
  const session = { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } };
  let finished = false;
  const run = () => ({
    workId: 'work-1',
    sessionId: 'session-1',
    runId: 'run-1',
    submissionKey: posts[0]?.submissionKey,
    state: finished ? 5 : 1,
    finalText: '',
    ...(finished ? { error: { code: 'INTERNAL_ERROR', message: 'Synthetic failure' } } : {}),
  });
  const segments = () => [
    {
      entryId: 'run-1-user',
      entryOrder: 0,
      role: 'user',
      runId: 'run-1',
      blockId: 'run-1-user-0',
      blockIndex: 0,
      blockCount: 1,
      type: 'text',
      text: 'Question',
      byteOffset: 0,
      totalBytes: Buffer.byteLength('Question'),
      complete: true,
    },
    {
      entryId: 'saved-prefix',
      entryOrder: 1,
      role: 'assistant',
      runId: 'run-1',
      blockId: 'saved-prefix-0',
      blockIndex: 0,
      blockCount: 1,
      type: 'text',
      text: 'Rep',
      byteOffset: 0,
      totalBytes: 3,
      complete: true,
    },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/history-capabilities'))
      return { json: { contractVersion: 1, profile: 'session-history-v1', pageBytes: 524288 } };
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      posts.push(JSON.parse(r.body));
      return { json: { run: run() } };
    }
    if (/^works\/work-1\/runs\/run-1$/.test(r.path)) return { json: { run: run() } };
    if (r.path === 'works/work-1/runs/run-1/events') {
      finished = true;
      return {
        body: [
          { sequence: 1, kind: { $case: 'text', text: { delta: 'Reply' } } },
          { sequence: 2, kind: { $case: 'state', state: { state: 5, finalText: '' } } },
        ]
          .map(event => JSON.stringify(event) + '\n')
          .join(''),
        headers: { 'Content-Type': 'application/x-ndjson' },
      };
    }
    if (r.path.endsWith('/history'))
      return {
        json: {
          contractVersion: 1,
          session,
          snapshotId: 'frozen',
          segments: finished ? segments() : [],
          runs: finished ? [{ ...run(), resultRef: null }] : [],
          hasMore: false,
          nextCursor: null,
        },
      };
  });
  await page.locator('#composer').fill('Question');
  await button(page, 'send-message').click();
  const assistant = () =>
    api(
      page,
      `return adapter.getWork('work-1').sessions[0].messages.filter(m=>m.role==='assistant'&&!m.tool).map(m=>m.text).join('')`,
    );
  await expect.poll(assistant).toBe('Reply');
  await expect
    .poll(() => api(page, `return adapter.getWork('work-1').sessions[0].messages.some(m=>m.id==='saved-prefix-0');`))
    .toBe(true);
  assert.equal(await assistant(), 'Reply');
  await api(page, `await adapter.loadSession('work-1','session-1');await adapter.loadSession('work-1','session-1');`);
  assert.equal(await assistant(), 'Reply');
  await expect(page.locator('#messages .message.user')).toHaveCount(1);
  assert.equal(posts.length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'works/work-1/runs').length, 1);
});

for (const [width, locale] of [
  [1440, 'en'],
  [360, 'zh-CN'],
] as const)
  test(`Chat history: real uncertainty uses message icons and scoped read-only recovery at ${width}px`, async t => {
    const runId = 'run-original',
      userId = `${runId}-user`,
      toolId = `${runId}-tool-call-1`;
    const session = { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } };
    const segment = (entryId: string, role: string, text: string, entryOrder: number, extra: Record<string, unknown> = {}) => ({
      entryId,
      role,
      text,
      entryOrder,
      runId,
      blockId: `${entryId}-0`,
      blockIndex: 0,
      blockCount: 1,
      type: 'text',
      byteOffset: 0,
      totalBytes: Buffer.byteLength(text),
      complete: true,
      ...extra,
    });
    const { page, requests } = await fixture(t, r =>
      r.path.endsWith('/history')
        ? {
            json: {
              contractVersion: 1,
              session,
              snapshotId: 'confirmed',
              segments: [
                segment(userId, 'user', 'User content', 0),
                segment('reply', 'assistant', 'Reply content', 1),
                segment('tool', 'toolResult', 'done', 2, {
                  type: 'tool-result',
                  toolCallId: 'call-1',
                  toolName: 'read',
                  resultKind: 'text',
                  truncated: false,
                  isError: false,
                }),
              ],
              runs: [],
              hasMore: false,
              nextCursor: null,
            },
          }
        : undefined,
    );
    await page.setViewportSize({ width, height: 1000 });
    await api(
      page,
      `const {chooseLocale}=await import('/desktop/browser/locale.js');chooseLocale('${locale}');const s=adapter.getWork('work-1').sessions[0];s.messages=[{id:'${userId}',runId:'${runId}',role:'user',text:'User content',historyOrderUnconfirmed:true},{id:'reply-0',runId:'${runId}',role:'assistant',text:'Reply content',historyIncomplete:true,historyRecoveryUnconfirmed:true},{id:'${toolId}',runId:'${runId}',role:'assistant',text:'',historyOrderUnconfirmed:true,tool:{id:'call-1',name:'read',status:'Completed',content:'done'}}];adapter.emit();`,
    );
    await page.locator('#composer').fill('Keep my new draft');
    await expect(page.locator('.message-text')).toHaveText(['User content', 'Reply content']);
    await expect(page.locator('.activity > summary')).not.toContainText(/Message order|消息顺序/);
    const icons = page.locator('.message-history-status');
    await expect(icons).toHaveCount(3);
    await expect(icons).toHaveText(['', '', '']);
    const user = icons.filter({ has: page.locator('svg') }).first();
    await user.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#modal')).toContainText(
      locale === 'en' ? 'Message order is not confirmed.' : '消息顺序尚未确认。',
    );
    await page.keyboard.press('Escape');
    await expect(user).toBeFocused();
    await page.locator('.message.assistant .message-history-status').click();
    await expect(page.locator('#modal')).toContainText(
      locale === 'en' ? 'Part of this message is not loaded.' : '此消息的一部分尚未加载。',
    );
    const box = await page.locator('#modal').boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1);
    const beforeReload = requests.length;
    await button(page, 'reload-history').click();
    await expect(icons).toHaveCount(0);
    await expect(page.locator('#composer')).toHaveValue('Keep my new draft');
    assert.equal(requests.slice(beforeReload).filter(r => r.path.endsWith('/history')).length, 1);
    assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  });
