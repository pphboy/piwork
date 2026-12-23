import test from 'node:test';
import assert from 'node:assert/strict';

const moduleURL = new URL('../browser/action-state.js', import.meta.url).href;
const { ActionState, renderActionStates } = await import(moduleURL);

type StatusNode = { textContent: string };
function withStatusDOM(t: import('node:test').TestContext) {
  const nodes: StatusNode[] = [], unrelated: StatusNode[] = [];
  const region = (target: StatusNode[]) => ({
    getClientRects: () => [{}], querySelector: () => null,
    prepend: (node: StatusNode) => target.push(node), append: (node: StatusNode) => target.push(node),
  });
  const slot = region(nodes), main = region(unrelated);
  const owner = { dataset: {}, getClientRects: () => [{}], closest: () => null, contains: () => false };
  const busy = { dataset: { pendingAction: 'confirm-folder', pendingKey: 'other' }, getClientRects: () => [{}] };
  const dialog = { dataset: { modalChoice: 'folder' }, getClientRects: () => [{}], querySelector: (selector: string) => selector === '[data-action-status-slot]' ? slot : null };
  const root = {
    textContent: '', contains: (node: unknown) => node === dialog || node === owner,
    querySelectorAll: (selector: string) => {
      if (selector === 'main, .main-panel, .agent-panel') return [main];
      if (selector === '[data-pending-action][aria-busy="true"]') return [busy];
      return [];
    },
  };
  const oldDocument = globalThis.document, oldStyle = globalThis.getComputedStyle;
  Object.assign(globalThis, { document: { createElement: () => ({ dataset: {}, setAttribute: () => {}, append: () => {} }) }, getComputedStyle: () => ({ visibility: 'visible' }) });
  t.after(() => Object.assign(globalThis, { document: oldDocument, getComputedStyle: oldStyle }));
  return {
    nodes, owner, busy, dialog,
    render(actions: InstanceType<typeof ActionState>, key?: string) {
      nodes.length = 0;
      renderActionStates(root, actions, '', () => undefined, undefined, (record: { key: string }) => record.key === key ? slot : null);
      assert.deepEqual(unrelated, [], 'never project an ownerless record into the unrelated main region');
    },
  };
}
const intent = (key: string, kind = 'files', work = 'one', resource = 'file') => ({ key, kind, work, resource, target: `${work}/${resource}`, label: 'Saving' });

test('actions publish before confirmation, use real elapsed time and release only their own lock', () => {
  let now = 0, renders = 0;
  const actions = new ActionState(() => renders++, () => now);
  const first = actions.begin(intent('save'));
  assert.ok(first.pending); assert.equal(renders, 1);
  assert.ok(actions.conflict(intent('delete')));
  assert.equal(actions.conflict(intent('other', 'files', 'two')), undefined);
  assert.equal(actions.conflict(intent('read', 'read')), undefined);
  now = 11000; assert.match(actions.message(first), /Still waiting \(11s\)/);
  actions.confirm(first, 'Saved'); assert.equal(actions.conflict(intent('delete')), undefined);
  const next = actions.begin(intent('save'));
  actions.finish(first); assert.equal(next.pending, true);
  actions.clear(); assert.equal(actions.records.size, 0);
});

test('lifecycle conflict is symmetric; acceptance allows Stop during Start observation', () => {
  const actions = new ActionState();
  const write = actions.begin(intent('write'));
  assert.ok(actions.conflict(intent('stop', 'lifecycle')));
  actions.finish(write);
  const start = actions.begin(intent('start', 'lifecycle'));
  assert.ok(actions.conflict(intent('write')));
  actions.confirm(start, 'Accepted op-start');
  assert.ok(actions.begin(intent('stop', 'lifecycle')));
  actions.clear();
});

test('different Services are independent and refresh failure retains confirmed mutation', async () => {
  const actions = new ActionState();
  const service = actions.begin(intent('start-a', 'service', 'one', 'a'));
  assert.equal(actions.conflict(intent('start-b', 'service', 'one', 'b')), undefined);
  actions.confirm(service, 'Accepted op-a');
  let release!: () => void;
  const waiting = actions.refresh(service, () => new Promise<void>((resolve) => { release = resolve; }));
  assert.equal(service.refresh, 'refreshing'); assert.equal(service.result, 'Accepted op-a');
  release(); await waiting;
  await actions.refresh(service, async () => { throw new Error('offline'); });
  assert.equal(service.result, 'Accepted op-a'); assert.equal(service.refresh, 'failed');
  assert.match(actions.message(service), /Confirmed result retained/); actions.clear();
});

test('identity clear discards late failure/refresh and never releases a new identity lock', async () => {
  const actions = new ActionState(); const old = actions.begin(intent('save'));
  actions.clear(); const fresh = actions.begin(intent('save'));
  actions.fail(old, new Error('old')); actions.finish(old);
  assert.equal(fresh.pending, true); assert.equal(fresh.error, undefined);
  assert.ok(actions.conflict(intent('switch', 'identity', 'local')));
  actions.clear();
});

test('unknown submissions remain guarded until matching object and view readback; a new intent cannot erase them',()=>{
  const actions=new ActionState();const old=actions.begin({...intent('save-one','configuration','one'),view:'settings',anchor:'save'});
  actions.fail(old,Object.assign(new Error('response lost'),{code:'RESULT_UNKNOWN'}));
  actions.begin({...intent('save-two','configuration','two'),view:'settings',anchor:'save'});
  assert.ok(actions.conflict({...intent('save-one','configuration','one'),view:'settings',anchor:'save'}));
  actions.reviewed('one',['configuration'],'another');assert.equal(old.blocked,true);
  actions.reviewed('two',['configuration'],'settings');assert.equal(old.blocked,true);
  actions.reviewed('one',['configuration'],'settings');assert.equal(old.blocked,false);actions.clear();
});

test('reviewing one original record retains unrelated unknown locks and rejects an old identity record', () => {
  const actions = new ActionState();
  const start = actions.begin(intent('start', 'lifecycle'));
  actions.fail(start, Object.assign(new Error('lost Start'), { code: 'RESULT_UNKNOWN' }));
  const transfer = actions.begin(intent('download', 'transfer', 'one', 'snapshot'));
  actions.fail(transfer, Object.assign(new Error('lost transfer'), { code: 'RESULT_UNKNOWN' }));
  const agent = actions.begin(intent('send', 'agent', 'one', 'session'));
  actions.fail(agent, Object.assign(new Error('lost Run'), { code: 'RESULT_UNKNOWN' }));
  actions.review(start);
  assert.equal(start.blocked, false); assert.equal(transfer.blocked, true); assert.equal(agent.blocked, true);
  assert.match(String(start.phase), /Previous result unknown/);
  actions.clear();
  const fresh = actions.begin(intent('start', 'lifecycle'));
  actions.fail(fresh, Object.assign(new Error('lost new Start'), { code: 'RESULT_UNKNOWN' }));
  actions.review(start); assert.equal(fresh.blocked, true); actions.clear();
});

test('DWUI-019 successful navigation disappears; brief confirmation expiry preserves unknown lock and original ID', () => {
  let now = 0;
  const actions = new ActionState(() => {}, () => now);
  const read = actions.begin({ ...intent('directory', 'read'), action: 'file-path' });
  actions.finish(read); assert.equal(actions.visible(read), false);
  assert.doesNotMatch(actions.message(read), /1970-/);
  const check = actions.begin({ ...intent('check', 'read'), action: 'check-work' });
  actions.finish(check); assert.equal(actions.visible(check), true);
  now = 3000; assert.equal(actions.visible(check), false);
  const unknown = actions.begin(intent('lost', 'lifecycle'));
  unknown.businessId = 'original-id';
  actions.fail(unknown, Object.assign(new Error('lost reply'), { code: 'RESULT_UNKNOWN' }));
  now = 100000; assert.equal(actions.visible(unknown), true);
  assert.ok(actions.conflict(intent('lost', 'lifecycle'))); assert.equal(unknown.businessId, 'original-id'); actions.clear();
});

test('module-owned reads suppress ordinary progress but show errors in the owning slot', t => {
  const { nodes, render } = withStatusDOM(t);
  const actions = new ActionState();
  t.after(() => actions.clear());
  for (const action of ['open-work','retry-work-read','retry-works','tab-Files','refresh-files','file-path','open-file','open-source','sessions','select-session','retry-conversation','check-active-run']) {
    const record = actions.begin({ ...intent(action, 'read'), action });
    render(actions, record.key);
    assert.equal(nodes.length, 0, action);
    actions.fail(record, new Error('Read failed'));
    render(actions, record.key);
    assert.equal(nodes.length, 1);
    assert.match(nodes[0]?.textContent ?? '', /Read failed/);
    actions.clear();
  }
});

test('generic lock cleanup preserves module-owned read busy and still restores ordinary buttons',async()=>{
 const {renderActionStates}=await import(moduleURL);const actions=new ActionState();
 for(const moduleBusy of [true,false]) {
   const removed:string[]=[];const button:any={dataset:{actionLocked:'true',actionBaseDisabled:'true',...(moduleBusy?{readBusy:'true'}:{})},disabled:true,removeAttribute:(name:string)=>removed.push(name)};
   const root:any={querySelectorAll:(selector:string)=>selector==='button[data-action]'?[button]:[]};
   renderActionStates(root,actions,'',()=>undefined);assert.equal(button.disabled,true);assert.equal(removed.includes('aria-busy'),!moduleBusy);assert.equal(button.dataset.actionLocked,undefined);
 }
 actions.clear();
});

test('a detached file action reports unknown or failed results only in its original dialog', t => {
  const { nodes, dialog, render } = withStatusDOM(t);
  const actions = new ActionState();
  t.after(() => actions.clear());
  const request = { ...intent('mkdir'), action: 'confirm-folder', ownerDialog: dialog, ownerDialogChoice: 'folder' };
  const record = actions.begin(request);
  render(actions);
  assert.equal(nodes.length, 0, 'pending alone must not grow the dialog after its trigger disappears');
  actions.fail(record, Object.assign(new Error('Unknown write'), { code: 'RESULT_UNKNOWN' }));
  render(actions);
  assert.equal(nodes.length, 1);
  assert.match(nodes[0]?.textContent ?? '', /Unknown write/);
  dialog.dataset.modalChoice = 'rename';
  render(actions);
  assert.equal(nodes.length, 0, 'reused dialog is not the original object');
  assert.ok(actions.conflict(request));
  actions.review(record);
  dialog.dataset.modalChoice = 'folder';
  actions.fail(actions.begin(request), new Error('Write failed'));
  render(actions);
  assert.equal(nodes.length, 1);
  assert.match(nodes[0]?.textContent ?? '', /Write failed/);
});

test('only aria-disabled read refresh avoids native disabling while the action lock remains',async()=>{
 const {renderActionStates}=await import(moduleURL);const actions=new ActionState();
 for(const kind of ['read','files']){
  const request={...intent('refresh-files',kind),action:'refresh-files'};const record=actions.begin(request);const attrs:any={'aria-disabled':'true'};const button:any={dataset:{action:'refresh-files',readBusy:'true'},disabled:false,getAttribute:(name:string)=>attrs[name],setAttribute:(name:string,value:string)=>attrs[name]=value};
  const root:any={querySelectorAll:(selector:string)=>selector==='button[data-action]'?[button]:[]};record.view='different';renderActionStates(root,actions,'current',()=>request);assert.equal(button.disabled,kind!=='read');assert.ok(actions.conflict(request));actions.clear();
 }
});

test('retained local failure and confirmation render in the current language', async () => {
  const { chooseLocale, LocalizedMessage } = await import(new URL('../browser/locale.js', import.meta.url).href);
  const actions = new ActionState();
  chooseLocale('en');
  const read = actions.begin(intent('locale-read', 'read'));
  actions.fail(read, new Error('Synthetic backend detail'));
  assert.match(actions.message(read), /Could not read/);
  chooseLocale('zh-CN');
  assert.match(actions.message(read), /读取失败/);
  assert.match(actions.message(read), /Synthetic backend detail/);
  const save = actions.begin(intent('locale-save'));
  actions.confirm(save, new LocalizedMessage('save.saved'));
  assert.match(actions.message(save), /已保存/);
  chooseLocale('en');
  assert.match(actions.message(save), /File saved/);
  actions.clear();
});

test('discarding a detached read never confirms it or releases mutation unknown', () => {
  const actions = new ActionState();
  const read = actions.begin(intent('detached-read', 'read'));
  const write = actions.begin(intent('original-write'));
  actions.fail(write, Object.assign(new Error('Unconfirmed'), { code: 'RESULT_UNKNOWN' }));
  actions.discardRead(write);
  assert.equal(actions.current(write), true);
  assert.equal(write.blocked, true);
  actions.discardRead(read);
  actions.finish(read);
  assert.equal(actions.current(read), false);
  assert.equal(read.checkedAt, undefined);
  assert.equal(write.blocked, true);
  actions.clear();
});

test('retained request and readback errors use their narrow display formatter at render time', async () => {
  let language = 'en';
  const format = (error: unknown) => `${language === 'en' ? 'Read failed' : '读取失败'}: ${(error as Error).message}`;
  const actions = new ActionState(() => {}, () => Date.now(), format);
  const read = actions.begin(intent('localized-error', 'read'));
  actions.fail(read, new Error('RAW_CODE'));
  assert.match(actions.message(read), /Read failed: RAW_CODE/);
  language = 'zh';
  assert.match(actions.message(read), /读取失败: RAW_CODE/);
  const write = actions.begin(intent('localized-readback'));
  actions.confirm(write, 'Saved');
  await actions.refresh(write, async () => { throw new Error('READBACK_CODE'); });
  assert.match(actions.message(write), /读取失败: READBACK_CODE/);
  language = 'en';
  assert.match(actions.message(write), /Read failed: READBACK_CODE/);
  assert.equal(write.result, 'Saved');
  assert.equal(write.blocked, undefined);
  actions.clear();
});

test('confirmed Save readback projects only failure into the owning slot', async t => {
  const { nodes, render } = withStatusDOM(t);
  const actions = new ActionState();
  let release!: () => void;
  try {
    const record = actions.begin({ ...intent('save-config', 'configuration'), action: 'save-config' });
    actions.confirm(record, 'Settings saved');
    const readback = actions.refresh(record, () => new Promise<void>(resolve => { release = resolve; }));
    render(actions, record.key);
    assert.equal(nodes.length, 0, 'ordinary readback must not duplicate confirmed Save feedback');
    assert.equal(record.result, 'Settings saved');
    assert.equal(record.refresh, 'refreshing');
    release();
    await readback;
    await actions.refresh(record, async () => { throw new Error('Original readback offline'); });
    render(actions, 'unrelated-save');
    assert.equal(nodes.length, 0);
    render(actions, record.key);
    assert.equal(nodes.length, 1, 'failed readback must retain its local recovery');
    assert.match(nodes[0]?.textContent ?? '', /Original readback offline/);
    assert.equal(record.result, 'Settings saved');
  } finally {
    release?.();
    actions.clear();
  }
});

test('readback suppression never hides a partial or unconfirmed result in its owning slot', t => {
  const { nodes, render } = withStatusDOM(t);
  const actions = new ActionState();
  t.after(() => actions.clear());
  for (const tone of ['unknown', 'error'] as const) {
    const record = actions.begin({ ...intent(tone), action: 'confirm-transfer' });
    actions.confirm(record, 'Original paths need review');
    record.refresh = 'refreshing';
    record.resultTone = tone;
    render(actions, record.key);
    assert.equal(nodes.length, 1, tone);
    assert.match(nodes[0]?.textContent ?? '', /Original paths need review/);
    actions.clear();
  }
});

test('only a pending indicator for the same owner deduplicates progress', t => {
  const { nodes, owner, busy, render } = withStatusDOM(t);
  const actions = new ActionState();
  t.after(() => actions.clear());
  const request = { ...intent('mkdir'), action: 'confirm-folder', owner };
  const record = actions.begin(request);
  render(actions, record.key);
  assert.equal(nodes.length, 1, 'another object cannot suppress this progress');
  busy.dataset.pendingKey = record.key;
  render(actions, record.key);
  assert.equal(nodes.length, 0, 'the owning progress must not be duplicated');
  assert.ok(actions.conflict(request));
});

test('owner-confirmed current state retires only the checked unknown action', () => {
  const actions = new ActionState();
  const original = actions.begin(intent('save', 'configuration', 'one'));
  actions.fail(original, Object.assign(new Error('response lost'), { code: 'RESULT_UNKNOWN' }));
  const unrelated = actions.begin(intent('other', 'configuration', 'two'));
  actions.fail(unrelated, Object.assign(new Error('another response lost'), { code: 'RESULT_UNKNOWN' }));
  actions.review(original, 'Current saved contents confirmed');
  assert.equal(original.blocked, false);
  assert.equal(original.error, undefined);
  assert.equal(original.result, 'Current saved contents confirmed');
  assert.equal(unrelated.blocked, true);
  assert.equal(unrelated.error, 'another response lost');
  actions.clear();
});
