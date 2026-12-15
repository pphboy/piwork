import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium, expect, type Page, type Route } from '@playwright/test';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

let browser: Awaited<ReturnType<typeof chromium.launch>>;
let base = '';
let nativeDownloadHandler: ((request: IncomingMessage, response: ServerResponse) => Promise<void>) | undefined;
let nativeUploadHandler: ((request: IncomingMessage, response: ServerResponse) => Promise<void>) | undefined;
const server = createServer(async (request, response) => {
  if (nativeUploadHandler && request.method === 'PUT' && request.url?.startsWith('/_desktop/files/')) { await nativeUploadHandler(request, response); return; }
  if (request.method === 'GET' && (request.url === '/desktop/piwork-logo.svg' || request.url === '/desktop/piwork-favicon.png')) {
    const name = request.url.endsWith('.svg') ? 'piwork-logo.svg' : 'piwork-favicon.png';
    try { response.setHeader('Content-Type', name.endsWith('.svg') ? 'image/svg+xml' : 'image/png'); response.end(await readFile(new URL('../public/' + name, import.meta.url))); }
    catch { response.writeHead(404); response.end(); }
    return;
  }
  if (request.method === 'GET' && /^\/_desktop\/api\/downloads\/[^/]+\/content$/.test(request.url || '')) {
    if (nativeDownloadHandler) await nativeDownloadHandler(request, response);
    else { response.writeHead(404); response.end(); }
    return;
  }
  const urlPath = new URL(request.url || '/', 'http://localhost').pathname;
  if (urlPath === '/fixture-image-service') { response.setHeader('Content-Type', 'text/html'); response.end('<!doctype html><h1>Image test service</h1>'); return; }
  const path = urlPath.startsWith('/desktop/browser/') ? '../browser/' + urlPath.slice('/desktop/browser/'.length) : '../public/' + (/^\/[\w-]+\.css$/.test(urlPath) ? urlPath.slice(1) : 'index.html');
  try { response.setHeader('Content-Type', path.endsWith('.js') ? 'application/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html'); response.end(await readFile(new URL(path, import.meta.url))); }
  catch { response.writeHead(404); response.end(); }
});
before(async () => { await new Promise<void>(done => server.listen(0, '127.0.0.1', done)); const address = server.address(); assert(address && typeof address !== 'string'); base = `http://127.0.0.1:${address.port}`; browser = await chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN ? { headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { headless: true, channel: 'chromium' }); });
after(async () => { await browser.close(); await new Promise<void>(done => server.close(() => done())); });

async function openWorkForRecovery(page: Page) {
  if (await page.locator('#modal').count()) await button(page, 'close-modal').click();
  if (!await button(page, 'work-menu').count()) await page.locator('.work-name[data-action="open-work"]').first().click();
}
async function findPreviousExport(page: Page) {
  await openWorkForRecovery(page);
  await button(page, 'work-menu').click(); await button(page, 'work-info').click();
  await button(page, 'find-previous-export').click();
}
async function openWorksTasks(page: Page) {
  // Reload restores the original tasks asynchronously; wait for the fixed entry.
  const entry = page.locator('[data-action="works-tasks"]').first();
  await entry.waitFor({ state: 'attached', timeout: 10000 });
  // Closing a task detail keeps the disclosure; only reopen when it is shut.
  const open = page.locator('#modal[aria-labelledby="modal-title"]');
  const drawerOpen = await open.count() && (await open.getAttribute('class') || '').includes('inspector-drawer');
  if (!drawerOpen) await entry.click();
  // The tail of the list is collapsed behind "Show N more tasks".
  const more = page.locator('.recovery-tasks > details');
  if (await more.count() && !(await more.first().evaluate(node => (node as HTMLDetailsElement).open))) await more.first().locator('summary').click();
}
async function workTasks(page: Page) {
  await openWorkForRecovery(page);
  await button(page, 'work-menu').click(); await button(page, 'work-info').click(); await button(page, 'find-work-task').click();
}
async function exportDetails(page: Page) {
  const summary = page.locator('details.export-details > summary');
  if (await summary.count() && !await page.locator('details.export-details').evaluate(el => el.hasAttribute('open'))) await summary.click();
}

type RequestRecord = { bytes?: Buffer | null; path: string; search?:string; method: string; headers: Record<string, string>; body: string };
type Reply = { passthrough?: boolean; status?: number; json?: unknown; body?: string | Buffer; headers?: Record<string, string>; abort?: boolean };
const mtime1 = 'Sat, 03 Oct 2026 01:00:00 GMT';
const mtime2 = 'Sat, 03 Oct 2026 01:00:02 GMT';
const mtime3 = 'Sat, 03 Oct 2026 01:00:04 GMT';
async function fixture(t: { after: (fn: () => Promise<void>) => void }, handler: (record: RequestRecord) => Reply | undefined | Promise<Reply | undefined>, anonymous = false, waitForInitialWork = true, duringInitial?: (page: Page) => Promise<void>, gatePage = false, workId = 'work-1') {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); t.after(() => page.close()); page.setDefaultTimeout(5000);
  const requests: RequestRecord[] = [];
  const baseline = process.env.PIWORK_SESSION_BASELINE_DIR;
  if (baseline) {
    await page.route('**/desktop/browser/app.js', async route => route.fulfill({ contentType: 'application/javascript', body: await readFile(`${baseline}/before-app.js`) }));
    await page.route('**/style.css', async route => route.fulfill({ contentType: 'text/css', body: await readFile(`${baseline}/before-style.css`) }));
  }
  // Browser-managed attachment downloads do not reliably pass through page.route.
  // Serve content over HTTP and record it once at the server, never as the SPA fallback.
  nativeDownloadHandler = async (request, response) => {
    const url = new URL(request.url!, base);
    const r: RequestRecord = { path: url.pathname.replace('/_desktop/api/', ''), search: url.search, method: request.method!, headers: Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, Array.isArray(value) ? value.join(', ') : value || ''])), body: '' };
    requests.push(r);
    const reply = await handler(r);
    if (!reply || reply.passthrough) { response.writeHead(404); response.end(); return; }
    if (reply.abort) { response.destroy(); return; }
    response.writeHead(reply.status ?? 200, reply.headers);
    response.end(reply.json !== undefined ? JSON.stringify(reply.json) : reply.body ?? '');
  };
  t.after(async () => { nativeDownloadHandler = undefined; });
  let generation = 1, signedIn = !anonymous, core = 'http://core.test';
  let desired: Record<string, any> = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents', modelRef: 'original', mcp: { servers: [] } };
  const session = () => ({ state: signedIn ? 'authenticated' : 'signed-out', generation, csrf: 'local-session-csrf', coreUrl: core, ...(signedIn ? { user: { account: 'owner', role: 'user' } } : {}) });
  await page.route('**/_desktop/**', async (route: Route) => {
    if (/\/_desktop\/api\/downloads\/[^/]+\/content$/.test(new URL(route.request().url()).pathname)) { await route.continue(); return; }
    const r: RequestRecord = { path: new URL(route.request().url()).pathname.replace('/_desktop/api/', ''), search:new URL(route.request().url()).search, method: route.request().method(), bytes: route.request().postDataBuffer(), headers: route.request().headers(), body: route.request().postData() ?? '' }; requests.push(r);
    let reply = await handler(r);
    if (!reply) {
      if (r.path === 'session') reply = { json: session() };
      else if (r.path === 'preferences' && r.method === 'GET') reply = { json: { coreUrl: null } };
      else if (r.path === 'login') { signedIn = true; generation++; reply = { json: session() }; }
      else if (r.path === 'connection') { core = JSON.parse(r.body).coreUrl; signedIn = false; generation++; reply = { json: session() }; }
      else if (r.path === 'logout') { signedIn = false; generation++; reply = { json: { view: session(), remoteRevocationConfirmed: true } }; }
      else if (r.path === 'status') reply = { json: { health: { available: true }, readiness: { available: true, value: { ready: true } } } };
      else if (r.path === 'works') reply = { json: { works: [{ id: workId, name: 'Recovery Work', observedState: 'ready', desiredState: 'running' }] } };
      else if (r.path === `works/${workId}`) reply = { json: { id: workId, name: 'Recovery Work', observedState: 'ready', desiredState: 'running' } };
      else if (r.path === 'skills') reply = { json: { skills: [{ name: 'saved' }, { name: 'new' }] } };
      else if (r.path === 'packages') reply = { json: { packages: [{ name: 'pkg' }, { name: 'new-pkg' }] } };
      else if (r.path === 'known-operations') reply = { json: { operations: [] } };
      else if (r.path === `works/${workId}/configuration`) {
        if (r.method === 'PUT') desired = JSON.parse(r.body).configuration;
        reply = { json: { desired, active: desired, pendingApply: false, runtime: { state: 'ready' } } };
      }
      else if (r.path === `works/${workId}/configuration/editor/read`) reply = { json: { desired, active: desired, pendingApply: false, skillFiles: [], files: [] } };
      else if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH') {
        const patch = JSON.parse(r.body);
        if (Array.isArray(patch.addSkills)) {
          const skills = [...desired.skills];
          for (const name of patch.addSkills) if (!skills.includes(name)) skills.push(name);
          desired = { ...desired, skills };
        }
        if (Array.isArray(patch.removeSkills)) desired = { ...desired, skills: desired.skills.filter((name: string) => !patch.removeSkills.includes(name)) };
        if (typeof patch.agentsMd === 'string') desired = { ...desired, agentsMd: patch.agentsMd };
        if (Array.isArray(patch.packageFlags)) desired = { ...desired, packages: desired.packages.map((item: any) => ({ ...item, enabled: patch.packageFlags.find((flag: any) => flag.name === item.name)?.enabled ?? item.enabled })) };
        reply = { json: { desired, active: desired, pendingApply: true } };
      }
      else if (r.path.endsWith('/services')) reply = { json: { services: [] } };
      else if (r.path.endsWith('/packages')) reply = { json: { packages: [] } };
      else if (r.path.endsWith('/models')) reply = {json:{models:[{modelRef:'model-test-0000000001',label:'Test model',provider:'fixture',model:'one'}],defaultModel:{modelRef:null,label:'Work model',provider:'fixture',model:'one'},availability:'available',checkedAt:new Date().toISOString()}};
      else if (r.path.endsWith('/sessions')) reply = { json: { sessions: [{ sessionId: 'session-1' }] } };
      else if (r.path.endsWith('/sessions/session-1')) reply = { json: {session:{workId:'work-1',sessionId:'session-1',modelPreference:null,source:{kind:'chat'}},messages:[{role:'user',text:'original prompt'}],runs:[]} };
      else if (r.path.startsWith('operations/')) reply = { json: { state: 'succeeded', operationId: r.path.split('/')[1] } };
      else reply = { status: 404, json: { code: 'NOT_FOUND' } };
    }
    if (reply.passthrough) await route.continue();
    else if (reply.abort) await route.abort('failed');
    else await route.fulfill({ status: reply.status ?? 200, headers: reply.headers, ...(reply.json !== undefined ? { contentType: 'application/json', body: JSON.stringify(reply.json) } : { body: reply.body ?? '' }) });
  });
  await page.goto(base + (anonymous ? '/' : `/#/work/${workId}`));
  if (duringInitial) await duringInitial(page);
  if (gatePage) return {page,requests};
  await expect(page.getByRole('heading', { name: anonymous ? 'Connect to your Core' : 'Recovery Work', exact: true })).toBeVisible();
  if (!anonymous && waitForInitialWork) await expect.poll(() => api(page, `
    const work = adapter.getWork(${JSON.stringify(workId)});
    if (!work || ['services', 'configuration', 'packages'].some(key => !work.resourceChecked?.[key] && !work.resourceErrors?.[key]) || Object.values(work.resourceLoading || {}).some(Boolean)) return false;
    if (['Ready', 'Degraded'].includes(work.status)) {
      const models = adapter.models.get(work.id), session = work.sessions[0];
      if (!work.resourceChecked?.agent || !models || models.loading || session && (!session.checkedAt && !session.error || session.loading)) return false;
    }
    return true;
  `)).toBe(true);
  return { page, requests };
}
test('unconfirmed session uses a neutral startup shell until its real state arrives', async t => {
  let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
  try {
    await fixture(t, async r => { if (r.path === 'session') await gate; }, true, true, async page => {
      await expect(page.locator('.startup-screen')).toContainText('Opening Piwork');
      await expect(page.getByRole('heading', { name: 'Connect to your Core' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Works', exact: true })).toHaveCount(0);
      release();
    });
  } finally { release(); }
});
test('default Core saving stays in its button without moving the sign-in fields', async t => {
  const { page } = await fixture(t, () => undefined, true);
  await api(page, "Object.assign(adapter.preferences,{phase:'idle',reading:false,error:'',notice:''}); adapter.emit()");
  const save = button(page, 'save-default-core'), account = page.locator('#auth-account');
  const before = await save.boundingBox(), accountBefore = await account.boundingBox();
  await api(page, "Object.assign(adapter.preferences,{phase:'saving',reading:false,error:'',notice:''}); adapter.emit()");
  await expect(save).toHaveAttribute('aria-busy', 'true'); await expect(save.locator('.pending-dots')).toHaveCount(1);
  assert.deepEqual(await save.boundingBox(), before); assert.deepEqual(await account.boundingBox(), accountBefore);
  await api(page, "Object.assign(adapter.preferences,{phase:'idle',reading:false}); adapter.emit()");
  assert.deepEqual(await save.boundingBox(), before); assert.deepEqual(await account.boundingBox(), accountBefore);
});
test('Core check retains the Works connection trigger geometry during a delayed read', async t => {
  const gate = deferred(); t.after(() => gate.resolve()); let armed = false;
  const { page } = await fixture(t, async r => { if (armed && r.path === 'status') await gate.promise; });
  await button(page, 'back-works').click(); const connection = button(page, 'connection');
  const before = await connection.boundingBox(); await connection.click(); armed = true; await button(page, 'check-connection').click();
  await expect(connection).toHaveAttribute('aria-busy', 'true'); assert.deepEqual(await connection.boundingBox(), before);
  gate.resolve(); await expect(connection).not.toHaveAttribute('aria-busy', 'true'); assert.deepEqual(await connection.boundingBox(), before);
});
const api = (page: Page, code: string): Promise<any> => page.evaluate(`(async () => { const { adapter } = await import('/desktop/browser/adapter.js'); ${code} })()`);
const button = (page: Page, action: string) => {
  if (action === 'back-works') return page.locator('#desktop-sidebar a[href="#/works"]:visible, [data-action="back-works"]:visible').first();
  if (action === 'tab-Files' || action === 'tab-Services') return page.locator(`#desktop-sidebar [data-action="${action}"]:visible, .work-header .work-tabs [data-action="${action}"]:visible`).first();
  return page.locator(`[data-action="${action}"]`).last();
};
async function setNarrowViewport(page: Page, width: number, height: number) {
  await page.evaluate(() => {
    const media = matchMedia('(max-width: 760px)');
    document.documentElement.dataset.testNarrowReady = String(media.matches);
    media.addEventListener('change', event => { document.documentElement.dataset.testNarrowReady = String(event.matches); }, { once: true });
  });
  await page.setViewportSize({ width, height });
  await expect(page.locator('html')).toHaveAttribute('data-test-narrow-ready', 'true');
  await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
}
async function openSidebar(page: Page) {
  if (await page.locator('#desktop-sidebar').getAttribute('inert') !== null) {
    await page.locator('#desktop-canvas [data-shell-toggle]').click();
    await expect(page.locator('#desktop-sidebar')).not.toHaveAttribute('inert', '');
  }
}
async function closeSidebarOnNarrow(page: Page) {
  if ((page.viewportSize()?.width ?? 1440) < 900 && await page.locator('#desktop-sidebar').getAttribute('inert') === null) {
    await page.locator('#desktop-sidebar [data-shell-toggle]').click();
    await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
  }
}
async function openSharedChat(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const canvas = document.querySelector<HTMLElement>('.desktop-canvas');
    const layout = document.querySelector<HTMLElement>('.work-layout');
    return !!canvas && !!layout && layout.classList.contains('canvas-narrow') === (canvas.clientWidth < 900);
  })).toBe(true);
  const composer = page.locator('#composer:visible');
  const toggle = page.locator('[data-action="toggle-workspace-chat"]:visible:not([disabled])').first();
  await expect(composer.or(toggle).first()).toBeVisible();
  if (!await composer.isVisible()) await toggle.click();
  await expect(page.locator('#composer')).toBeVisible();
}
async function openWorkSettings(page: Page) {
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
}
/** The v5 prototype adds through a selectable catalog dialog, not a persistent list. */
async function chooseAddSkill(page: Page, id: string) {
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.locator(`#modal input[data-add-skill="${id}"]`).check();
}
async function confirmAddSkill(page: Page) {
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
}
async function addSkillFromCatalog(page: Page, id: string) {
  await chooseAddSkill(page, id);
  await confirmAddSkill(page);
}
async function openRequests(page: Page, scope: 'work' | 'service' = 'work') {
  if (!await page.locator('#pi-service-filter').isVisible()) await button(page, 'agent-menu').click();
  await button(page, 'pi-requests').click();
  if (scope === 'service') await page.locator('#pi-service-filter').selectOption({ index: 1 });
}
function listing(body: string, modified: string) { return `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-1/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${Buffer.byteLength(body)}</d:getcontentlength><d:getlastmodified>${modified}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`; }

function deferred() { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done; }); return { promise, resolve }; }

test('standalone account menu retains Core and browser controls without hosted management links',async t=>{
 const {page}=await fixture(t,()=>undefined);
 await button(page,'back-works').click();await button(page,'account').click();const menu=page.getByRole('menu');
 for(const name of ['About Piwork','Switch Core','Sign out'])await expect(menu.getByRole('menuitem',{name,exact:true})).toBeVisible();
 await expect(menu.getByRole('menuitem',{name:'Known operations',exact:true})).toHaveCount(0);
 await expect(menu.getByRole('menuitem',{name:'Reset browser access',exact:true})).toHaveCount(0);
 for(const name of ['Administration','Quick setup'])await expect(menu.getByRole('menuitem',{name,exact:true})).toHaveCount(0);
 await page.keyboard.press('End');await expect(menu.getByRole('menuitem',{name:'Sign out',exact:true})).toBeFocused();await page.keyboard.press('Escape');await expect(menu).toHaveCount(0);await expect(button(page,'account')).toBeFocused();
});

for (const hosted of [false, true]) for (const role of ['user', 'admin']) test(`DWUI-OPREC-001 ${hosted ? 'hosted' : 'standalone'} ${role} account has no global tasks entry`, async t => {
  const { page } = await fixture(t, () => undefined);
  await api(page, `adapter.hosted=${hosted}; adapter.state.core.role=${JSON.stringify(role)}; adapter.emit()`);
  await button(page, 'back-works').click(); await button(page, 'account').click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Known operations', exact: true })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'About Piwork', exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Sign out', exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Administration', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Core settings', exact: true })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Settings', exact: true })).toHaveCount(hosted && role === 'admin' ? 1 : 0);
  await expect(menu.getByRole('menuitem', { name: 'Switch Core', exact: true })).toHaveCount(hosted ? 0 : 1);
});

for(const method of ['picker','paste','drop','stop-and-send'])test(`Chat images: ${method} adds without side effects and sends a pure image`,async t=>{
 const bytes=await readFile(new URL('../../../../fixtures/chat-images/png.png',import.meta.url));
 let accepted=false,submitted:any;
 const {page,requests}=await fixture(t,r=>{
  if(method==='stop-and-send' && r.path.endsWith('/chat-capabilities'))return{json:{contractVersion:0,cancelAndSendContractVersion:1}};
  if(method==='stop-and-send' && r.path.endsWith('/runs/active'))return{json:{run:{runId:'old-image-run',workId:'work-1',sessionId:'another-session',state:2}}};
  if(r.path.endsWith('/chat-image-capabilities'))return {json:{profile:'chat-images-v1',defaultModel:{modelRef:null,availability:'supported'},models:[]}};
  if(r.path==='works/work-1/runs' && r.method==='POST'){submitted=JSON.parse(r.body);accepted=true;return {json:{run:{workId:'work-1',sessionId:'session-1',runId:'run-images',submissionKey:submitted.submissionKey,state:4,finalText:'Seen'}}};}
  if(r.path==='works/work-1/runs/run-images')return {json:{run:{workId:'work-1',sessionId:'session-1',runId:'run-images',submissionKey:submitted?.submissionKey,state:4,finalText:'Seen'}}};
  if(r.path.endsWith('/sessions/session-1') && accepted)return {json:{session:{workId:'work-1',sessionId:'session-1'},messages:[{entryId:'accepted',role:'user',runId:'run-images',blocks:[{blockId:'image',type:'image',image:{imageIndex:0,mimeType:'image/png',byteSize:bytes.length,sha256:'unused'}}]}],runs:[]}};
 });
 await page.locator('#composer').waitFor();const before=requests.filter(r=>r.method==='POST').length;
 if(method==='picker'||method==='stop-and-send')await page.locator('#chat-image-input').setInputFiles({name:'image.png',mimeType:'image/png',buffer:bytes});
 else await page.evaluate(({data,method})=>{const file=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'image.png',{type:'image/png'}),transfer=new DataTransfer();transfer.items.add(file);if(method==='paste')document.querySelector('#composer')!.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));else document.querySelector('.composer')!.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));},{data:bytes.toString('base64'),method});
 await expect(page.locator('.chat-image-draft')).toHaveCount(1);await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
 await expect(page.locator('#app')).not.toContainText('This configuration file is not valid UTF-8');
 assert.equal(requests.filter(r=>r.method==='POST').length,before);
 await button(page,'send-message').click();await expect.poll(()=>submitted?.images?.length).toBe(1);
 if(method==='stop-and-send')assert.equal(submitted.cancelRunId,'old-image-run');
 assert.equal(submitted.prompt,'');assert.equal(submitted.inputMode,'text');assert.equal(submitted.images[0].data,bytes.toString('base64'));
 await expect(page.locator('.chat-image-draft')).toHaveCount(0);assert.equal(requests.filter(r=>r.path==='works/work-1/runs' && r.method==='POST').length,1);
});

test('a pending picked image follows automatic initial Session discovery and finishes checking',async t=>{
 const sessions=deferred();t.after(()=>sessions.resolve());const bytes=await readFile(new URL('../../../../fixtures/chat-images/png.png',import.meta.url));let submitted:any;
 const {page,requests}=await fixture(t,async r=>{
  if(r.path==='works/work-1/sessions'){await sessions.promise;return {json:{sessions:[{sessionId:'session-1'}]}};}
  if(r.path==='works/work-1/services')return {json:{services:[{serviceId:'web',name:'Web',enabled:true,observedState:'ready',access:{hostname:'web.work.test',ports:[{port:80,url:'http://web.work.test',name:'web'}]}}]}};
  if(r.path==='service-entries')return {json:{...JSON.parse(r.body),entryId:'image-entry',origin:base,basePath:'/fixture-image-service',entryUrl:base+'/fixture-image-service',embed:'allowed'}};
  if(r.path==='service-entries/image-entry')return {json:{embed:'allowed'}};
  if(r.path.endsWith('/chat-image-capabilities'))return {json:{profile:'chat-images-v1',defaultModel:{modelRef:null,availability:'supported'},models:[]}};
  if(r.path==='works/work-1/runs'&&r.method==='POST'){submitted=JSON.parse(r.body);return {json:{run:{workId:'work-1',sessionId:'session-1',runId:'run-discovered',submissionKey:submitted.submissionKey,state:4}}};}
 }, false, false);
 // The initial empty workspace may expose a different Chat toggle before service admission.
 // Wait for the actual application, then act on the final shared Chat, with sessions still gated.
 await expect(page.frameLocator('iframe[data-service-key]').getByRole('heading',{name:'Image test service'})).toBeVisible();
 await openSharedChat(page);
 await page.evaluate(()=>{const original=File.prototype.arrayBuffer;File.prototype.arrayBuffer=function(){const file=this;return new Promise<ArrayBuffer>(resolve=>{(window as any).releaseImageRead=()=>{File.prototype.arrayBuffer=original;resolve(original.call(file));};});};});
 const chooserPromise=page.waitForEvent('filechooser');
 await button(page,'add-chat-images').click();
 await (await chooserPromise).setFiles({name:'early.png',mimeType:'image/png',buffer:bytes});
 await expect(page.locator('.chat-image-draft')).toContainText('Checking');
 await expect(page.locator('.chat-image-draft .pending-dots')).toHaveCount(1);
 assert.equal(requests.filter(r=>r.path.startsWith('works/work-1/') && r.method!=='GET').length,0);
 sessions.resolve();
 await expect(page.locator('.messages')).toContainText('original prompt');
 await expect(page.locator('.chat-image-draft')).toContainText('Checking');
 await page.evaluate(()=>(window as any).releaseImageRead());
 await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
 await expect(page.locator('.chat-image-draft .pending-dots')).toHaveCount(0);
 await button(page,'send-message').click();
 await expect.poll(()=>submitted?.sessionId).toBe('session-1');
 assert.equal(submitted.images[0].data,bytes.toString('base64'));
 assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,1);
 assert.equal(requests.filter(r=>r.path==='works/work-1/sessions'&&r.method==='POST').length,0);
});

test('Create Work geometry stays stable while pending and long rejection stays reachable',async t=>{
 const gate=deferred();t.after(()=>gate.resolve());
 const {page,requests}=await fixture(t,async r=>{if(r.path==='works'&&r.method==='POST'){await gate.promise;return {status:400,json:{code:'INVALID_REQUEST',message:'A long rejected creation message '.repeat(30)}};}});
 await setNarrowViewport(page,360,800);await openSidebar(page);await button(page,'back-works').click();await closeSidebarOnNarrow(page);await button(page,'new-work').first().click();await page.locator('#create-name').fill('Long work name '.repeat(7));
 const before=await button(page,'create-work').boundingBox();await button(page,'create-work').click();await expect(button(page,'create-work').locator('[role="status"]')).toContainText('Creating Work');
 const waiting=await button(page,'create-work').boundingBox();for(const key of ['x','y','width','height'] as const)assert.ok(Math.abs(before![key]-waiting![key])<=1,`${key} moved`);
 await expect(button(page,'create-work').locator('[role="status"]')).toContainText('Still waiting',{timeout:12000});const longWait=await button(page,'create-work').boundingBox();for(const key of ['x','y','width','height'] as const)assert.ok(Math.abs(before![key]-longWait![key])<=1,`${key} moved on long wait`);
 gate.resolve();
 await expect(button(page,'create-work')).toBeEnabled();
 await expect(button(page,'create-work')).toBeInViewport();
 await expect(page.locator('.create-action-status')).toContainText('A long rejected creation message');
 const failed=await button(page,'create-work').boundingBox();
 for(const key of ['width','height'] as const) assert.ok(Math.abs(before![key]-failed![key])<=1,`${key} changed on error`);
 assert.ok(await page.locator('.create-action-status').evaluate(node => node.clientHeight <= 120 && node.scrollHeight > node.clientHeight));
 if (process.env.PIWORK_TEST_SCREENSHOT_DIR) {
   await mkdir(process.env.PIWORK_TEST_SCREENSHOT_DIR, { recursive: true });
   await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/new-work-long-rejection.png` });
 }
 assert.equal(requests.filter(r=>r.path==='works'&&r.method==='POST').length,1);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
});

for (const width of [1440, 360]) for (const locale of ['en', 'zh-CN']) for (const reducedMotion of ['no-preference', 'reduce'] as const) test(`Create Work pending keeps buttons fixed at ${width}px ${locale} ${reducedMotion}`, async t => {
 const gate=deferred();t.after(()=>gate.resolve());
 const {page}=await fixture(t,async r=>{if(r.path==='works'&&r.method==='POST'){await gate.promise;return {status:400,json:{code:'INVALID_REQUEST'}};}});
 if (width === 360) await setNarrowViewport(page, width, 900); else await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion});
 await page.evaluate(`import('/desktop/browser/locale.js').then(m => m.chooseLocale('${locale}'))`);
 await openSidebar(page);await button(page,'back-works').click();await closeSidebarOnNarrow(page);await button(page,'new-work').click();await page.locator('#create-name').fill('Synthetic');
 const submit=button(page,'create-work'),cancel=page.locator('#modal .modal-footer [data-action="close-modal"]').first();
 const before=await submit.boundingBox(),neighbor=await cancel.boundingBox();await submit.click();await expect(submit.locator('.pending-dots')).toHaveCount(1);
 assert.deepEqual(await submit.boundingBox(),before);assert.deepEqual(await cancel.boundingBox(),neighbor);
 if(reducedMotion==='reduce')assert.equal(await submit.locator('.pending-dots i').first().evaluate(el=>getComputedStyle(el).animationName),'none');
 gate.resolve();await expect(submit).toBeEnabled();
});

for (const width of [1440, 360]) for (const locale of ['en', 'zh-CN']) for (const reducedMotion of ['no-preference', 'reduce'] as const) test(`workspace refresh controls keep geometry at ${width}px ${locale} ${reducedMotion}`, async t => {
 let held = '', gate = deferred(); t.after(() => gate.resolve());
 const {page}=await fixture(t,async r=>{
   if(held && (held === 'files' ? r.method === 'PROPFIND' : held === 'sessions' ? r.path.endsWith('/sessions') && r.method === 'GET' : r.path === held)) await gate.promise;
   if(r.method === 'PROPFIND') return {status:207,body:listing('original',mtime1)};
   if(r.path.endsWith('/services')) return {json:{services:[{serviceId:'tool',name:'Tool',enabled:true,observedState:'ready',access:{ports:[]}}]}};
   if(r.path.includes('/logs')) return {json:{text:'fixture log',status:'collected'}};
   if(r.path.endsWith('/agent-requests')) return {json:{items:[],checkedAt:'2026-10-28T00:00:00Z'}};
 });
 if (width === 360) await setNarrowViewport(page, width, 900); else await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion});await page.evaluate(`import('/desktop/browser/locale.js').then(m => m.chooseLocale('${locale}'))`);
 await openSidebar(page);await button(page,'tab-Files').click();await closeSidebarOnNarrow(page);await expect(page.locator('.file-row')).toHaveCount(1);
 let trigger=button(page,'refresh-files');let before=await trigger.boundingBox();let neighbor=await page.locator('.file-row').first().boundingBox();held='files';gate=deferred();await trigger.click();await expect(trigger).toHaveAttribute('aria-busy','true');assert.deepEqual(await trigger.boundingBox(),before);assert.deepEqual(await page.locator('.file-row').first().boundingBox(),neighbor);gate.resolve();held='';await expect(trigger).not.toHaveAttribute('aria-busy','true');assert.deepEqual(await trigger.boundingBox(),before);
 await openWorkSettings(page);
  trigger=button(page,'check-catalog');
  before=await trigger.boundingBox();
  held='skills';
  gate=deferred();
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-busy','true');
  assert.deepEqual(await trigger.boundingBox(),before);
  gate.resolve();
  held='';
  await expect(trigger).not.toHaveAttribute('aria-busy','true');
  assert.deepEqual(await trigger.boundingBox(),before);
 await button(page,'back-work').click();
 await openSidebar(page);await button(page,'tab-Services').click();await closeSidebarOnNarrow(page);
 await button(page,'service-picker').click();
 await button(page,'service-details').click();
 trigger=button(page,'refresh-logs');
 before=await trigger.boundingBox();
 held='works/work-1/services/tool/logs';
 gate=deferred();
 await trigger.click();
 await expect(trigger).toHaveAttribute('aria-busy','true');
 assert.deepEqual(await trigger.boundingBox(),before);
 gate.resolve();
 held='';
 await expect(trigger).not.toHaveAttribute('aria-busy','true');
 assert.deepEqual(await trigger.boundingBox(),before);
 await button(page,'close-modal').click();

 if (!await page.locator('#composer').isVisible()) await button(page,'toggle-workspace-chat').click();await page.locator('#composer').fill('retained draft');trigger=button(page,'sessions');before=await trigger.boundingBox();held='sessions';gate=deferred();await trigger.click();await expect(page.locator('#modal .session-list')).toHaveAttribute('aria-busy','true');assert.deepEqual(await trigger.boundingBox(),before);gate.resolve();held='';await expect(page.locator('#modal .session-list')).toHaveAttribute('aria-busy','false');assert.deepEqual(await trigger.boundingBox(),before);await page.keyboard.press('Escape');await expect(page.locator('#composer')).toHaveValue('retained draft');
 await openRequests(page);
 await expect(page.locator('#modal .request-list')).toBeVisible();
 trigger=button(page,'pi-requests');
 before=await trigger.boundingBox();
 held='works/work-1/agent-requests';
 gate=deferred();
 await trigger.click();
 await expect(trigger).toHaveAttribute('aria-busy','true');
 assert.deepEqual(await trigger.boundingBox(),before);
 gate.resolve();
 held='';
 await expect(trigger).not.toHaveAttribute('aria-busy','true');
 assert.deepEqual(await trigger.boundingBox(),before);
 await page.keyboard.press('Escape');
 await openSidebar(page);await button(page,'back-works').click();await closeSidebarOnNarrow(page);trigger=button(page,'retry-works');before=await trigger.boundingBox();neighbor=await page.locator('.work-row').first().boundingBox();held='works';gate=deferred();await trigger.click();await expect(trigger).toHaveAttribute('aria-busy','true');assert.deepEqual(await trigger.boundingBox(),before);assert.deepEqual(await page.locator('.work-row').first().boundingBox(),neighbor);gate.resolve();held='';await expect(trigger).not.toHaveAttribute('aria-busy','true');assert.deepEqual(await trigger.boundingBox(),before);
});

test('Advanced Create Work keeps feedback and controls reachable when the result is unknown',async t=>{
 const gate=deferred();t.after(()=>gate.resolve());
 const {page,requests}=await fixture(t,async r=>{if(r.path==='works'&&r.method==='POST'){await gate.promise;return {abort:true};}});
 await button(page,'back-works').click();await button(page,'new-work').first().click();await page.locator('#create-name').fill('Advanced creation');await button(page,'toggle-create-advanced').click();await page.locator('#create-agents').fill('Long advanced instructions\n'.repeat(80));
 const before=await button(page,'create-work').boundingBox();await button(page,'create-work').click();await expect(button(page,'create-work').locator('[role="status"]')).toContainText('Creating Work');await expect(button(page,'create-work')).toBeInViewport();gate.resolve();await expect(page.locator('.create-action-status')).toContainText(/unknown|lost|not confirmed/i);
 const after=await button(page,'create-work').boundingBox();
 for(const key of ['width','height'] as const) assert.ok(Math.abs(before![key]-after![key])<=1,`${key} changed`);
 await expect(button(page,'create-work')).toBeInViewport();
 await expect(button(page,'create-work')).toBeDisabled();
 await expect(page.locator('.notice-host .notice').filter({ hasText: 'response was lost' })).toHaveCount(0);
 assert.equal(requests.filter(r=>r.path==='works'&&r.method==='POST').length,1);
 if (process.env.PIWORK_TEST_SCREENSHOT_DIR) {
   await mkdir(process.env.PIWORK_TEST_SCREENSHOT_DIR, { recursive: true });
   await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/new-work-expanded-unknown.png` });
 }
 await button(page,'close-modal').click();
 await expect(page.locator('.notice-host .notice').filter({ hasText: 'response was lost' })).toHaveCount(1);
 assert.equal(requests.filter(r=>r.path==='works'&&r.method==='POST').length,1);
});

test('About displays local version while Core is delayed and escapes embedded notes',async t=>{
 const gate=deferred();t.after(()=>gate.resolve());
 const about=(program:string,version:string)=>({aboutApiVersion:1,build:{program,version,commit:'fixture',modified:true,os:'linux',architecture:'amd64'},releaseNotes:{version,title:'Update',sections:[{title:'Fixes',items:['<script>window.notesExecuted=true</script>']}]},releasesUrl:'https://github.com/pphboy/piwork/releases'});
 const {page,requests}=await fixture(t,async r=>{if(r.path==='about')return {json:about('piwork-cli','client-test')};if(r.path==='core-about'){await gate.promise;return {json:about('piwork-core','core-test')};}});
 await button(page,'back-works').click();await button(page,'account').click();await button(page,'about-piwork').click();await expect(page.locator('#modal')).toContainText('client-test');await expect(page.locator('#modal')).not.toContainText('core-test');
 gate.resolve();await expect(page.locator('#modal')).toContainText('core-test');await page.locator('#modal details').first().locator('summary').click();await expect(page.locator('#modal')).toContainText('<script>');assert.equal(await page.evaluate(()=>(window as any).notesExecuted),undefined);
 await expect(page.locator('#modal a').first()).toHaveAttribute('href','https://github.com/pphboy/piwork/releases');assert.equal(requests.filter(r=>r.method==='POST').length,0);
});

test('image mixed batches retain valid files and let the user remove only one',async t=>{
 const png=await readFile(new URL('../../../../fixtures/chat-images/png.png',import.meta.url)),jpg=await readFile(new URL('../../../../fixtures/chat-images/jpeg.jpg',import.meta.url));
 const {page,requests}=await fixture(t,r=>r.path.endsWith('/chat-image-capabilities')?{json:{profile:'chat-images-v1',defaultModel:{modelRef:null,availability:'supported'},models:[]}}:undefined);
 await page.locator('#chat-image-input').setInputFiles([{name:'first.png',mimeType:'image/png',buffer:png},{name:'unsafe.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')},{name:'next.jpg',mimeType:'image/jpeg',buffer:jpg}]);
 await expect(page.locator('.chat-image-draft')).toHaveCount(2);await expect(page.locator('.composer')).toContainText('unsafe.svg');await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
 await page.getByRole('button',{name:'Remove first.png',exact:true}).click();await expect(page.locator('.chat-image-draft')).toHaveCount(1);await expect(page.locator('.chat-image-draft')).toContainText('next.jpg');assert.equal(requests.filter(r=>r.method==='POST').length,0);
});

for(const nextCaption of ['new caption','original caption'])test(`image acceptance consumes the original snapshot and preserves a revised ${nextCaption}`,async t=>{
 const gate=deferred();t.after(()=>gate.resolve());const png=await readFile(new URL('../../../../fixtures/chat-images/png.png',import.meta.url)),jpg=await readFile(new URL('../../../../fixtures/chat-images/jpeg.jpg',import.meta.url));let submitted:any;
 const {page,requests}=await fixture(t,async r=>{if(r.path.endsWith('/chat-image-capabilities'))return {json:{profile:'chat-images-v1',defaultModel:{modelRef:null,availability:'supported'},models:[]}};if(r.path==='works/work-1/runs'&&r.method==='POST'){submitted=JSON.parse(r.body);await gate.promise;return {json:{run:{runId:'run-snapshot',workId:'work-1',sessionId:'session-1',submissionKey:submitted.submissionKey,state:4}}};}});
 await page.locator('#chat-image-input').setInputFiles({name:'first.png',mimeType:'image/png',buffer:png});await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');await page.locator('#composer').fill('original caption');await button(page,'send-message').click();await expect.poll(()=>submitted?.images?.length).toBe(1);
 await expect(page.locator('.message.user').filter({hasText:'original caption'}).locator('.pending-chat-image')).toHaveCount(1);
 await expect(page.locator('.message.user').filter({hasText:'original caption'}).locator('.message-submission')).toHaveAttribute('aria-label','Sending');
 await page.locator('#composer').fill('');await page.locator('#composer').fill(nextCaption);await page.locator('#chat-image-input').setInputFiles({name:'next.jpg',mimeType:'image/jpeg',buffer:jpg});await expect(page.locator('.chat-image-draft')).toHaveCount(2);await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');gate.resolve();
 await expect(page.locator('.chat-image-draft')).toHaveCount(1);await expect(page.locator('.chat-image-draft')).toContainText('next.jpg');await expect(page.locator('#composer')).toHaveValue(nextCaption);assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,1);assert.equal(submitted.images[0].data,png.toString('base64'));
});

test('unknown image acceptance is recovered by the original key and history retries only the binary read',async t=>{
 const bytes=await readFile(new URL('../../../../fixtures/chat-images/png.png',import.meta.url));let submitted:any,failImage=true;const descriptor={mimeType:'image/png',byteSize:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),imageIndex:0};
 const run=()=>({workId:'work-1',sessionId:'session-1',runId:'run-original-image',submissionKey:submitted?.submissionKey,state:4,finalText:'Seen'});
 const {page,requests}=await fixture(t,r=>{
  if(r.path.endsWith('/chat-image-capabilities'))return {json:{profile:'chat-images-v1',defaultModel:{modelRef:null,availability:'supported'},models:[]}};
  if(r.path==='works/work-1/runs'&&r.method==='POST'){submitted=JSON.parse(r.body);return {abort:true};}
  if(r.path.includes('/runs/submissions/'))return {json:{kind:'run',key:submitted.submissionKey,status:'accepted',run:run()}};
  if(r.path.endsWith('/sessions/session-1')&&submitted)return {json:{session:{workId:'work-1',sessionId:'session-1'},messages:[{entryId:'saved',role:'user',runId:'run-original-image',blocks:[{blockId:'image-0',type:'image',image:descriptor}]}],runs:[run()]}};
  if(r.path.endsWith('/runs/run-original-image'))return {json:run()};
  if(r.path.endsWith('/images/0'))return failImage?{status:503,json:{code:'RUNTIME_UNAVAILABLE',message:'Image temporarily unavailable'}}:{body:bytes,headers:{'Content-Type':'image/png','Content-Length':String(bytes.length)}};
 });
 await page.locator('#chat-image-input').setInputFiles({name:'original.png',mimeType:'image/png',buffer:bytes});await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');await button(page,'send-message').click();await page.locator('.message-submission.unknown button').click();await expect(button(page,'check-chat-submission')).toBeVisible();await expect(page.locator('.chat-image-draft')).toHaveCount(1);
 await expect(page.locator('.message.user .message-submission button')).toHaveAttribute('aria-label','Message status unconfirmed');
 await expect(page.locator('.message.user .pending-chat-image')).toHaveCount(1);
 await button(page,'check-chat-submission').click();await expect(page.locator('.chat-image-draft')).toHaveCount(0);await expect(button(page,'retry-chat-image')).toBeVisible();failImage=false;await button(page,'retry-chat-image').click();await expect(page.locator('.chat-history-image img')).toBeVisible();await button(page,'preview-chat-image').click();await expect(page.getByRole('heading',{name:'Image preview',exact:true})).toBeVisible();assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,1);
});

test('slow image discovery leaves text usable and then upgrades history to image metadata',async t=>{
 const gate=deferred();t.after(()=>gate.resolve());const bytes=await readFile(new URL('../../../../fixtures/chat-images/png.png',import.meta.url)),sha256=createHash('sha256').update(bytes).digest('hex');
 const {page,requests}=await fixture(t,async r=>{
  if(r.path.endsWith('/chat-image-capabilities')){await gate.promise;return {json:{profile:'chat-images-v1',defaultModel:{modelRef:null,availability:'supported'},models:[]}};}
  if(r.path.endsWith('/sessions/session-1'))return {json:{session:{workId:'work-1',sessionId:'session-1'},messages:[{entryId:'old',role:'user',runId:'run-historical',blocks:r.search?.includes('imageProfile=')?[{blockId:'image',type:'image',image:{imageIndex:0,mimeType:'image/png',byteSize:bytes.length,sha256}}]:[{blockId:'text',type:'text',text:'Original caption'}]}],runs:[]}};
  if(r.path.endsWith('/images/0'))return {body:bytes,headers:{'Content-Type':'image/png','Content-Length':String(bytes.length)}};
 });
 await expect(page.locator('.messages')).toContainText('Original caption');await page.locator('#composer').fill('Text is still editable');gate.resolve();await expect(page.locator('.chat-history-image img')).toBeVisible();await expect(page.locator('#composer')).toHaveValue('Text is still editable');assert.equal(requests.filter(r=>r.method==='POST').length,0);
});

test('accepted image cleanup after navigation preserves the new modal and consumes only the original draft',async t=>{
 const gate=deferred();t.after(()=>gate.resolve());const bytes=await readFile(new URL('../../../../fixtures/chat-images/png.png',import.meta.url));let submitted:any;
 const run=()=>({workId:'work-1',sessionId:'session-1',runId:'run-left-view',submissionKey:submitted?.submissionKey,state:4});
 const {page,requests}=await fixture(t,async r=>{if(r.path.endsWith('/chat-image-capabilities'))return {json:{profile:'chat-images-v1',defaultModel:{modelRef:null,availability:'supported'},models:[]}};if(r.path==='works/work-1/runs'&&r.method==='POST'){submitted=JSON.parse(r.body);await gate.promise;return {json:{run:run()}};}if(r.path.endsWith('/runs/run-left-view'))return {json:run()};});
 await page.locator('#chat-image-input').setInputFiles({name:'original.png',mimeType:'image/png',buffer:bytes});await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');await page.locator('#composer').fill('Original image caption');await button(page,'send-message').click();await expect.poll(()=>submitted?.images?.length).toBe(1);
 await button(page,'back-works').click();await button(page,'new-work').first().click();await page.locator('#create-name').fill('Keep this new form');gate.resolve();await expect.poll(()=>api(page,"return adapter.chatSubmissions.has('work-1');")).toBe(false);await expect(page.locator('#create-name')).toHaveValue('Keep this new form');
 await button(page,'close-modal').click();await page.locator('.work-name[data-action="open-work"][data-id="work-1"]').click();await expect(page.locator('.chat-image-draft')).toHaveCount(0);await expect(page.locator('#composer')).toHaveValue('');assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,1);
});

test('DWUI-004 image-only drafts in another Session or Work trigger native beforeunload without uploads or persistence', async t => {
  const bytes = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
  const work = (id: string) => ({ id, name: id === 'work-1' ? 'Recovery Work' : 'Other Work', observedState: 'ready', desiredState: 'running' });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: [work('work-1'), work('work-2')] } };
    if (r.path === 'works/work-2') return { json: work('work-2') };
    if (r.path === 'works/work-2/configuration') return { json: { desired: { skills: [], packages: [], agentsMd: '', mcp: { servers: [] } }, active: {}, pendingApply: false, runtime: { state: 'ready' } } };
    if (r.path.endsWith('/sessions')) return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    const session = /^works\/(work-[12])\/sessions\/(session-[12])$/.exec(r.path);
    if (session) return { json: { session: { workId: session[1], sessionId: session[2], modelPreference: null, source: { kind: 'chat' } }, messages: [], runs: [] } };
    if (r.path.endsWith('/chat-image-capabilities')) return { json: { profile: 'chat-images-v1', defaultModel: { modelRef: null, availability: 'supported' }, models: [] } };
  });
  const auditPersistence = () => page.evaluate(() => {
    (window as any).draftPersistenceWrites = [];
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key: string, value: string) { (window as any).draftPersistenceWrites.push(key); return setItem.call(this, key, value); };
    const open = indexedDB.open;
    indexedDB.open = function(...args: Parameters<IDBFactory['open']>) { (window as any).draftPersistenceWrites.push(`indexedDB:${args[0]}`); return Reflect.apply(open, this, args); };
  });
  const expectNoPersistence = async () => { assert.deepEqual(await page.evaluate(() => (window as any).draftPersistenceWrites), []); };
  const addImage = async (name: string) => {
    await page.locator('#composer').click(); await expect(page.locator('#composer')).toHaveValue('');
    await page.locator('#chat-image-input').setInputFiles({ name, mimeType: 'image/png', buffer: bytes });
    await expect(page.locator('.chat-image-draft')).toHaveCount(1); await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
  };
  const cancelReload = async () => {
    const previous = page.url(), confirmation = page.waitForEvent('dialog', { timeout: 10000 });
    const navigation = page.reload({ waitUntil: 'commit' }).catch(() => null);
    const dialog = await confirmation; assert.equal(dialog.type(), 'beforeunload'); await dialog.dismiss(); await navigation;
    assert.equal(page.url(), previous);
  };
  const cleanReload = async () => {
    const dialogs: string[] = [];
    const onDialog = (dialog: import('@playwright/test').Dialog) => { dialogs.push(dialog.type()); void dialog.accept(); };
    page.on('dialog', onDialog); await page.reload({ waitUntil: 'load' }); page.off('dialog', onDialog);
    assert.deepEqual(dialogs, [], 'no drafts must mean no native leave confirmation');
  };
  await auditPersistence(); await addImage('private-image-draft.png');
  await button(page, 'sessions').click(); await page.locator('[data-action="select-session"][data-id="session-2"]').click();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0); await expect(page.locator('#composer')).toHaveValue('');
  await cancelReload(); await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', /session-2$/);
  await button(page, 'back-works').click(); await page.locator('.work-name[data-id="work-2"]').click();
  await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible(); await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await page.locator('#composer').click(); await cancelReload(); await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
  await button(page, 'back-works').click(); await page.locator('.work-name[data-id="work-1"]').click();
  await button(page, 'sessions').click(); await page.locator('[data-action="select-session"][data-id="session-1"]').click();
  await expect(page.locator('.chat-image-draft')).toContainText('private-image-draft.png'); await expect(page.locator('#composer')).toHaveValue('');
  await page.getByRole('button', { name: 'Remove private-image-draft.png', exact: true }).click(); await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await expectNoPersistence(); await cleanReload();
  await auditPersistence(); await addImage('identity-private-draft.png');
  await api(page, "await adapter.switchCore('http://other-core.test')"); await expect(page.getByRole('heading', { name: 'Connect to your Core', exact: true })).toBeVisible();
  await expect(page.locator('.chat-image-draft')).toHaveCount(0); await expect(page.locator('#app')).not.toContainText('identity-private-draft.png');
  await page.locator('#auth-core').fill('http://other-core.test'); await page.locator('#auth-account').fill('owner'); await page.locator('#auth-password').fill('synthetic-password'); await button(page, 'sign-in').click();
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
  await button(page, 'back-works').click(); await page.locator('.work-name[data-id="work-1"]').click();
  await expect(page.locator('#composer')).toHaveValue(''); await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  await expectNoPersistence(); await cleanReload(); await expect(page.locator('.chat-image-draft')).toHaveCount(0);
  assert.deepEqual(requests.filter(r => !['GET', 'HEAD', 'PROPFIND'].includes(r.method)).map(r => `${r.method} ${r.path}`), ['PUT connection', 'POST login']);
});

for (const width of [1920, 360]) test(`Work Header keeps its check label visible during a pending read at ${width}px`, async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  let armed = false;
  const raw = { id: 'work-1', name: 'Recovery Work', observedState: 'unknown', desiredState: 'running' };
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works') return { json: { works: [raw] } };
    if (r.path === 'works/work-1') {
      if (armed) await gate.promise;
      return { json: raw };
    }
  }, false, false);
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

for (const action of ['start', 'retry', 'stop', 'delete', 'create'] as const) test(`D02/D03 ${action}: first paint, duplicate prevention and acceptance before readback`, async t => {
  const submitting = deferred(), refreshing = deferred(); t.after(async () => { submitting.resolve(); refreshing.resolve(); });
  let armed = false, accepted = false;
  const status = action === 'start' ? 'stopped' : action === 'retry' ? 'failed' : 'ready';
  const raw = { id: 'work-1', name: 'Recovery Work', observedState: status, desiredState: status === 'stopped' ? 'stopped' : 'running' };
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works' && r.method === 'GET') { if (accepted) await refreshing.promise; return { json: { works: [raw] } }; }
    if (r.path === 'works/work-1') { if (accepted) await refreshing.promise; return { json: raw }; }
    if (r.method === 'POST' && (r.path === `works/work-1/${action}` || action === 'create' && r.path === 'works')) {
      await submitting.promise; accepted = true; return { json: { operationId: `op-${action}`, workId: 'work-1' } };
    }
  });
  if (action === 'create') { await button(page, 'back-works').click(); await button(page, 'new-work').click(); await page.locator('#create-name').fill('New tool'); }
  if (action === 'stop') { await button(page, 'work-menu').click(); await button(page, 'stop-work').click(); }
  if (action === 'delete') { await button(page, 'work-menu').click(); await button(page, 'delete-work').click(); await page.locator('#delete-confirm').check(); }
  armed = true;
  const trigger = action === 'create' ? 'create-work' : action === 'stop' ? 'confirm-stop' : action === 'delete' ? 'confirm-delete' : 'start-work';
  const tabsBefore = ['start','retry'].includes(action) ? await page.locator('.work-tabs').boundingBox() : null;
  await button(page, trigger).click();
  await expect(button(page, trigger).locator('[role="status"]')).toContainText(action === 'create' ? 'Creating' : action === 'stop' ? 'Stopping' : action === 'delete' ? 'Deleting' : 'Starting');
  if (tabsBefore) assert.deepEqual(await page.locator('.work-tabs').boundingBox(), tabsBefore);
  if (action === 'start' || action === 'retry') await expect(page.locator('[data-action="start-work"] .pending-dots')).toHaveCount(1);
  await expect(button(page, trigger)).toBeDisabled();
  await page.evaluate(action => document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.click(), trigger);
  assert.equal(requests.filter(r => r.method === 'POST' && (r.path.includes(`/${action}`) || action === 'create' && r.path === 'works')).length, 1);
  submitting.resolve();
  if (action === 'start' || action === 'retry') {
    // Accepted is visible in the object's existing status slot; the original
    // Operation ID is reachable on demand from that Work's own menu.
    await expect(page.locator('.object-control-state')).toContainText(action === 'retry' ? 'Retry Work' : 'Start Work');
    await expect(page.locator('.object-control-progress')).toHaveCount(0);
    await expect(page.locator('#modal')).toHaveCount(0);
  } else { await expect(page.locator('#modal')).toContainText(`op-${action}`); await expect(page.getByRole('button', { name: 'Close dialog' })).toBeEnabled(); }
  assert.equal(armed, true); refreshing.resolve();
});

test('D14 configuration confirms before failed refresh and preserves newer edits', async t => {
  const save = deferred(), readback = deferred();
  t.after(async () => {
    save.resolve();
    readback.resolve();
  });
  let submitted = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH') {
      await save.promise;
      submitted = true;
      return { json: { desired: { skills: [], packages: [], agentsMd: 'submitted' }, pendingApply: true } };
    }
    if (r.path === 'works/work-1/configuration' && submitted) { await readback.promise; return { status: 503, json: { message: 'readback offline' } }; }
  });
  await button(page, 'work-menu').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('submitted');
  await button(page, 'save-config').click();
  await expect(button(page, 'save-config').locator('[role="status"]')).toContainText('Saving settings');
  await expect(page.locator('[data-action="save-config"] .pending-dots')).toHaveCount(1);
  await page.locator('#agents-editor').fill('newer unsaved draft');
  save.resolve();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
  await expect(page.locator('.notice-success').filter({ hasText: 'Settings saved' })).toHaveCount(0);
  await expect(page.locator('[data-action-status]').filter({ hasText: 'Settings saved' })).toHaveCount(0);
  await expect(page.locator('#agents-editor')).toHaveValue('newer unsaved draft');
  readback.resolve();
  await expect(page.locator('[data-action-status]').filter({hasText:'refresh not confirmed'})).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'PATCH' && r.path === 'works/work-1/configuration/editor').length, 1);
});

test('D20 adding a Skill saves only the new name and preserves other drafts', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('keep this draft');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await addSkillFromCatalog(page, 'new');
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length).toBe(1);
  const patch = JSON.parse(requests.find(r => r.path === 'works/work-1/configuration/editor')!.body);
  assert.deepEqual(patch, { addSkills: ['new'] });
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep this draft');
  await expect(page.locator('[data-action="save-config"]')).toBeVisible();
});

test('D21 removing a Skill is a local draft with undo and no namespace deletion', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-skill"][data-skill="saved"]').click();
  await page.locator('.skill-menu > summary').click();
  await page.locator('[data-action="remove-skill"][data-id="saved"]').click();
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toHaveCount(0);
  await expect(page.locator('[data-action="undo-remove-skill"]')).toBeVisible();
  await page.locator('[data-action="undo-remove-skill"]').click();
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'DELETE' || r.path === 'works/work-1/configuration/editor').length, 0);
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 0);
});

test('D22 Skill menu keeps explicit target and Arrow/Home/End/Escape focus ownership', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-skill"][data-skill="saved"]').click();
  const summary = page.locator('.skill-menu > summary');
  await summary.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-action="skill-detail"]')).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('[data-action="remove-skill"]')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.locator('[data-action="skill-detail"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(summary).toBeFocused();
  assert.equal(await page.locator('.skill-menu').evaluate((node: HTMLDetailsElement) => node.open), false);
  await summary.press('Enter');
  await expect(page.locator('[data-action="skill-detail"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal')).toBeVisible();
  await expect(page.locator('.skill-menu')).not.toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(summary).toBeFocused();
  assert.equal(requests.filter(r => r.method === 'PATCH' || r.method === 'DELETE').length, 0);
});

test('D23 Skill file selector keeps per-file drafts and blocks non-text files', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (Array.isArray(body.files)) return { json: { files: body.files.map((file: any) => ({ ...file, text: '# Review' })) } };
      return { json: { skillFiles: [
        { skillName: 'saved', path: 'SKILL.md', size: 8, editable: true, reason: null },
        { skillName: 'saved', path: 'asset.bin', size: 3, editable: false, reason: 'binary' },
      ], files: [] } };
    }
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') return { json: { desired: { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' }, pendingApply: true } };
  });
  await openWorkSettings(page);
  await expect(page.locator('#settings-file-selector')).toHaveValue('SKILL.md');
  await expect(page.locator('#settings-file-selector option[value="asset.bin"]')).toBeDisabled();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Review');
  await page.locator('#skill-file-editor').fill('# Changed');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Changed');
  await button(page, 'save-config').click();
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length).toBe(1);
  const patch = JSON.parse(requests.find(r => r.path === 'works/work-1/configuration/editor')!.body);
  assert.deepEqual(patch.skillFiles, [{ skillName: 'saved', path: 'SKILL.md', text: '# Changed' }]);
});

test('D24 adding a Skill shows one local wait and keeps the background draft', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => { release = done; });
  t.after(() => release());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH') {
      await gate;
      return { json: { desired: { skills: ['saved', 'new'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' }, pendingApply: true } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('draft before add');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await addSkillFromCatalog(page, 'new');
  const dialog = page.locator('#modal:modal');
  await expect(dialog.locator('[data-action="confirm-add-skill"]')).toHaveAttribute('aria-busy', 'true');
  await expect(dialog.getByRole('status').filter({hasText: 'Adding Skill'})).toHaveCount(1);
  await expect(dialog.locator('.modal-head [data-action=close-modal]')).toBeDisabled();
  await expect(dialog.getByRole('button', {name: 'Cancel'})).toBeDisabled();
  await expect(dialog.locator('[data-action=choose-skill-directory]')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  release();
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length).toBe(1);
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('draft before add');
  assert.deepEqual(JSON.parse(requests.find(r => r.path === 'works/work-1/configuration/editor')!.body), { addSkills: ['new'] });
});

test('D25 failed Skill add keeps every local draft and target', async t => {
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH') return { status: 400, json: { code: 'INVALID_CONFIGURATION', message: 'Skill could not be added', field: 'skills' } };
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('keep on failure');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await addSkillFromCatalog(page, 'new');
  await expect(page.locator('#modal')).toContainText('Skill could not be added');
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toHaveCount(0);
  await button(page, 'close-modal').click();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep on failure');
});

for (const [width, height] of [[1440, 680], [360, 580]] as const) for (const colorScheme of ['light', 'dark'] as const) test(`Settings Add Skill stays centered over a scrolled page at ${width}px in ${colorScheme}`, async t => {
  const { page } = await fixture(t, r => r.path === 'skills'
    ? { json: { skills: Array.from({ length: 24 }, (_, i) => ({ name: `candidate-${i}` })) } } : undefined);
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme });
  await openWorkSettings(page);
  await page.addStyleTag({ content: '.settings-page { min-height: 140vh; padding-top: 140px; }' });
  const launcher = page.locator('[data-action="open-add-skill"]:visible').first();
  await launcher.scrollIntoViewIfNeeded();
  const scroller = page.locator('#desktop-canvas');
  await scroller.evaluate(el => { el.scrollTop = 100; });
  const scroll = await scroller.evaluate(el => el.scrollTop);
  assert(scroll > 0);
  await launcher.click();
  const dialog = page.locator('#modal:modal');
  await expect(dialog).toBeVisible();
  const bounds = (await dialog.boundingBox())!;
  const footer = (await dialog.locator('.modal-footer').boundingBox())!;
  assert(Math.abs(bounds.x + bounds.width / 2 - width / 2) <= 1);
  assert(Math.abs(bounds.y + bounds.height / 2 - height / 2) <= 1);
  assert(footer.y + footer.height <= height);
  assert(await dialog.locator('.modal-body').evaluate(el => el.scrollHeight > el.clientHeight));
  assert.equal(await scroller.evaluate(el => el.scrollTop), scroll);
  await dialog.getByRole('button', { name: 'Cancel' }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  assert(await dialog.evaluate(el => el.contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(launcher).toBeFocused();
  assert.equal(await scroller.evaluate(el => el.scrollTop), scroll);
});

test('Settings Package Details changes from a side panel to a full-screen modal', async t => {
  const { page } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  const launcher = page.locator('[data-action="package-detail"][data-id="pkg"]');
  await launcher.click();
  const dialog = page.locator('#modal');
  for (const width of [900, 899, 900, 360]) {
    await page.setViewportSize({ width, height: 580 });
    const narrow = width < 900;
    await expect(dialog).toHaveAttribute('aria-modal', String(narrow));
    assert.equal(await dialog.evaluate(el => el.matches(':modal')), narrow);
    const bounds = await dialog.boundingBox();
    assert.ok(bounds && Math.abs(bounds.x + bounds.width - width) < 2);
    assert.equal(await dialog.evaluate(el => getComputedStyle(el).borderRadius), narrow ? '0px' : '12px 0px 0px 12px');
    if (narrow) assert.deepEqual(bounds, { x: 0, y: 0, width, height: 580 });
    else assert.ok(bounds.width < width);
  }
  await dialog.locator('[data-action="refresh-package-detail"]').focus();
  await page.keyboard.press('Tab');
  assert(await dialog.evaluate(el => el.contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(launcher).toBeFocused();
});

test('D26 the add dialog imports one local Skill directory without a Core catalog', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'skills') return { json: { skills: [] } };
    if (r.path === 'works/work-1/configuration/skills/import' && r.method === 'POST') {
      return { json: { workId: 'work-1', desired: { skills: ['saved', 'code-review'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' }, active: null, pendingApply: true } };
    }
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (body.skillName === 'code-review') return { json: { skillFiles: ['README.md', 'SKILL.md'].map(path => ({ skillName: 'code-review', path, size: 8, editable: true, reason: null })), files: [] } };
      return { json: { skillFiles: [], files: (body.files ?? []).map((file: any) => ({ ...file, text: file.path === 'README.md' ? '# Readme' : '# Review' })), desired: { skills: ['saved', 'code-review'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' }, pendingApply: true } };
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('[data-action="add-skill"][data-id]')).toHaveCount(0);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await expect(page.locator('#modal')).toContainText('No Core Skills are available');
  await expect(page.locator('#modal [data-action="choose-skill-directory"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/skills/import')).length, 0);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const files: [string, string][] = [['code-review/README.md', '# Readme'], ['code-review/SKILL.md', '# Review'], ['code-review/references/checklist.md', 'check']];
    for (const [relative, text] of files) {
      const file = new File([text], relative.split('/').pop()!, { type: 'text/markdown' });
      Object.defineProperty(file, 'webkitRelativePath', { value: relative });
      transfer.items.add(file);
    }
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#modal')).toContainText('code-review · 3 files');
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect(page.locator('[data-action="settings-skill"][data-skill="code-review"]')).toBeVisible();
  await expect(page.locator('#settings-file-selector')).toHaveValue('SKILL.md');
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Review');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  const upload = requests.find(r => r.path === 'works/work-1/configuration/skills/import')!;
  const raw = upload.bytes?.toString('utf8') || upload.body;
  assert.equal(upload.method, 'POST');
  assert.match(raw, /name="directoryName"/);
  assert.match(raw, /code-review/);
  assert.match(raw, /references%2Fchecklist\.md/);
});

test('D27 the add dialog submits the selected Core candidates together', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'skills') return { json: { skills: [{ name: 'saved' }, { name: 'new' }, { name: 'other' }] } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (body.skillName === 'new') return { json: { skillFiles: [{ skillName: 'new', path: 'SKILL.md', size: 7, editable: true, reason: null }], files: [] } };
      return { json: { skillFiles: [], files: (body.files ?? []).map((file: any) => ({ ...file, text: '# File' })) } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await expect(page.locator('#modal input[data-add-skill="new"]')).toBeFocused();
  await page.locator('#modal input[data-add-skill="new"]').check();
  await page.locator('#modal input[data-add-skill="other"]').check();
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toHaveText('Add 2 Skills');
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length).toBe(1);
  assert.deepEqual(JSON.parse(requests.find(r => r.path === 'works/work-1/configuration/editor')!.body), { addSkills: ['new', 'other'] });
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await expect(page.locator('[data-action="settings-skill"][data-skill="other"]')).toBeVisible();
});

test('D28 a rejected directory import keeps the dialog and its selection', async t => {
  let imports = 0;
  const { page } = await fixture(t, r => {
    if (r.path === 'skills') return { json: { skills: [] } };
    if (r.path === 'works/work-1/configuration/skills/import' && r.method === 'POST') {
      imports++;
      return { status: 409, json: { code: 'SKILL_ALREADY_EXISTS' } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const file = new File(['# Saved'], 'SKILL.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'saved/SKILL.md' });
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect(page.locator('#modal')).toBeVisible();
  await expect(page.locator('#modal')).toContainText('saved · 1 file');
  await expect(page.locator('#modal').getByText('Skill directory upload failed.', { exact: true })).toHaveCount(1);
  assert.equal(imports, 1);
  await page.locator('#modal [data-action="close-modal"]').first().click();
  assert.equal(imports, 1);
});

test('D29 an invalid local directory is rejected before any upload', async t => {
  const { page, requests } = await fixture(t, r => r.path === 'skills' ? { json: { skills: [] } } : undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const file = new File(['note'], 'notes.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'code-review/notes.md' });
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#modal')).toContainText('must contain SKILL.md');
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toBeDisabled();
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/skills/import')).length, 0);
});

test('D30 a directory upload waits in place and keeps other drafts', async t => {
  const gate = deferred(); t.after(() => gate.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'skills') return { json: { skills: [] } };
    if (r.path === 'works/work-1/configuration/skills/import' && r.method === 'POST') {
      await gate.promise;
      return { json: { workId: 'work-1', desired: { skills: ['saved', 'code-review'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' }, active: null, pendingApply: true } };
    }
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (body.skillName === 'code-review') return { json: { skillFiles: [{ skillName: 'code-review', path: 'SKILL.md', size: 8, editable: true, reason: null }], files: [] } };
      return { json: { skillFiles: [], files: (body.files ?? []).map((file: any) => ({ ...file, text: '# Review' })) } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('keep during upload');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const file = new File(['# Review'], 'SKILL.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'code-review/SKILL.md' });
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toHaveAttribute('aria-busy', 'true');
  gate.resolve();
  await expect(page.locator('[data-action="settings-skill"][data-skill="code-review"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep during upload');
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/skills/import')).length, 1);
});

test('D31 an unknown directory upload stays unconfirmed when the current Skill name matches', async t => {
  let imports = 0;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'skills') return { json: { skills: [] } };
    if (r.path === 'works/work-1/configuration/skills/import' && r.method === 'POST') {
      imports++;
      return { abort: true };
    }
    if (imports && r.path === 'works/work-1/configuration/editor/read') {
      return { json: {
        workId: 'work-1',
        desired: { skills: ['saved', 'code-review'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' },
        active: null, pendingApply: true, skillFiles: [], files: [],
      } };
    }
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('keep my draft');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await page.locator('[data-action="open-add-skill"]').first().click();
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#skill-directory-input')!;
    const transfer = new DataTransfer();
    const file = new File(['# Review'], 'SKILL.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'code-review/SKILL.md' });
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#modal [data-action="confirm-add-skill"]').click();
  await expect(page.locator('#modal')).toContainText('add result was not confirmed');
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toBeDisabled();
  assert.equal(await page.locator('[data-action="settings-skill"][data-skill="code-review"]').count(), 0);
  await page.keyboard.press('Escape');
  const checked = requests.length;
  await button(page, 'refresh-config').click();
  await expect(page.getByText('This Work has a Skill named code-review. This import is still unconfirmed.')).toBeVisible();
  await expect(page.locator('[data-action="settings-skill"][data-skill="code-review"]')).toBeVisible();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unknown');
  await expect(button(page, 'save-config')).toBeDisabled();
  await expect(page.locator('[data-action="open-add-skill"]').first()).toBeDisabled();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep my draft');
  assert.equal(imports, 1);
  const readbacks = requests.slice(checked).filter(r => r.path === 'works/work-1/configuration/editor/read');
  assert.deepEqual(readbacks.map(r => [r.method, JSON.parse(r.body)]), [['POST', { files: [] }]]);
});

test('D32 Work object search and the narrow selector stay separate from the catalog', async t => {
  const desired = { skills: ['saved', 'other'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' };
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration') return { json: { desired, active: desired, pendingApply: false, runtime: { state: 'ready' } } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      return { json: { skillFiles: [{ path: 'SKILL.md', size: 5, editable: true, reason: null }], files: (body.files ?? []).map((file: any) => ({ ...file, text: '# File' })) } };
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toBeVisible();
  await expect(page.locator('[data-action="settings-skill"][data-skill="other"]')).toBeVisible();
  await page.locator('#settings-skill-search').fill('oth');
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toBeHidden();
  await expect(page.locator('[data-action="settings-skill"][data-skill="other"]')).toBeVisible();
  await page.locator('#settings-skill-search').fill('zzz');
  await expect(page.locator('[data-skill-no-match]')).toBeVisible();
  await expect(page.locator('[data-skill-objects] [data-skill-name]')).toHaveCount(0);
  await expect(page.locator('[data-skill-objects]')).not.toContainText('No Skills in this Work');
  await page.locator('#settings-skill-search').fill('');
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).toBeVisible();
  await page.setViewportSize({ width: 360, height: 720 });
  await expect(page.locator('#settings-skill-selector')).toBeVisible();
  await page.locator('#settings-skill-selector').selectOption('other');
  await expect(page.locator('.settings-editor .section-heading h2')).toHaveText('other');
});

test('D33 an empty Work keeps a clickable add action and the dialog', async t => {
  const empty = { skills: [], packages: [], agentsMd: '' };
  const { page } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration') return { json: { desired: empty, active: empty, pendingApply: false, runtime: { state: 'ready' } } };
    if (r.path === 'skills') return { json: { skills: [] } };
  });
  await openWorkSettings(page);
  await expect(page.locator('.empty [data-action="open-add-skill"]')).toBeVisible();
  await expect(page.locator('.empty')).toContainText('No Skills in this Work');
  await page.locator('.empty [data-action="open-add-skill"]').click();
  await expect(page.locator('#modal')).toContainText('No Core Skills are available');
  await expect(page.locator('#modal [data-action="confirm-add-skill"]')).toBeDisabled();
});

test('D19 close preserves one automatic original download and a manual same-transfer fallback', async t => {
  const preparation = deferred(); t.after(async () => preparation.resolve());
  const bytes = Buffer.alloc(1000, 'p'), digest = createHash('sha256').update(bytes).digest('hex');
  let id = '', ready = false, reads = 0, downloadEvents = 0;
  const metadata = { snapshotId: 'snap-1', operationId: 'op-export', workId: 'work-1', state: 'succeeded', size: bytes.length, digest, expiresAt: '2099-01-01T00:00:00Z' };
  const transfer = () => ({ transferId: id, workId: 'work-1', snapshotId: 'snap-1', size: bytes.length, digest, ready });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works' || r.path === 'works/work-1') { const work = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' }; return { json: r.path === 'works' ? { works: [work] } : work }; }
    if (r.path === 'work-snapshots/snap-1') return { json: metadata };
    if (r.path === 'operations/op-export') return { json: { operationId: 'op-export', workId: 'work-1', type: 'export_work', state: 'succeeded', result: { snapshotId: 'snap-1' } } };
    if (r.path === 'work-snapshots/snap-1/downloads' && r.method === 'POST') { id = r.headers['x-piwork-transfer-id']!; await preparation.promise; ready = true; return { json: transfer() }; }
    if (id && r.path === `downloads/${id}/content`) return { body: bytes, headers: { 'content-type': 'application/vnd.piwork.work-package', 'content-disposition': 'attachment; filename="original.work"' } };
    if (id && r.path === `downloads/${id}`) { reads++; return { json: { transferId: id, kind: 'download', phase: ready ? 'ready' : 'downloading', transferred: ready ? bytes.length : 400, total: bytes.length, ...(ready ? transfer() : {}) } }; }
  });
  page.on('download', () => { downloadEvents++; });
  await findPreviousExport(page);
  await page.locator('#snapshot-query').fill('snap-1'); await button(page, 'lookup-snapshot').click();
  await expect(page.locator('.export-snapshot')).toContainText('snap-1');
  await button(page, 'download-work').click(); await exportDetails(page);
  await expect(page.locator('#modal')).toContainText('400 / 1000 bytes'); assert.ok(reads > 0);
  assert.equal(downloadEvents, 0); assert.equal(requests.filter(r => r.path.endsWith('/content')).length, 0);
  await expect(button(page, 'close-modal')).toBeEnabled(); await button(page, 'close-modal').click();
  if (await button(page, 'back-works').count()) await button(page, 'back-works').click();
  const automaticDownload = page.waitForEvent('download'); preparation.resolve();
  const download = await automaticDownload;
  assert.equal(download.url(), `${base}/_desktop/api/downloads/${id}/content`);
  assert.equal(await download.failure(), null); assert.deepEqual(await readFile((await download.path())!), bytes); assert.equal(createHash('sha256').update(await readFile((await download.path())!)).digest('hex'), digest); assert.equal(download.suggestedFilename(), 'original.work');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.works-page')).toBeVisible();
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(downloadEvents, 1);
  assert.deepEqual(requests.filter(r => r.method === 'POST').map(r => r.path), ['work-snapshots/snap-1/downloads']);
  assert.deepEqual(requests.filter(r => r.path.endsWith('/content')).map(r => r.path), [`downloads/${id}/content`]);
  await findPreviousExport(page); await page.locator('#snapshot-query').fill('snap-1'); await button(page, 'lookup-snapshot').click();
  await exportDetails(page); await button(page, 'check-download').click(); await expect(button(page, 'save-export-file')).toBeEnabled();
  assert.equal(downloadEvents, 1, 'reopening and checking the original transfer must not auto-download again');
  const manualDownload = page.waitForEvent('download'); await button(page, 'save-export-file').click();
  const again = await manualDownload;
  assert.equal(again.url(), download.url()); assert.equal(await again.failure(), null);
  assert.deepEqual(await readFile((await again.path())!), bytes); assert.equal(createHash('sha256').update(await readFile((await again.path())!)).digest('hex'), digest);
  assert.equal(downloadEvents, 2);
  assert.deepEqual(requests.filter(r => r.method === 'POST').map(r => r.path), ['work-snapshots/snap-1/downloads']);
  assert.deepEqual(requests.filter(r => r.path.endsWith('/content')).map(r => r.path), [`downloads/${id}/content`, `downloads/${id}/content`]);
});

test('DWUI-OPREC-001 paused Export recovers interrupted transfer observation without another submission', async t => {
  const preparation = deferred(); t.after(async () => preparation.resolve());
  const bytes = Buffer.from('same original package'), digest = createHash('sha256').update(bytes).digest('hex');
  const snapshot = { snapshotId: 'snap-paused', operationId: 'op-export-paused', workId: 'work-1', state: 'succeeded', size: bytes.length, digest, expiresAt: '2099-01-01T00:00:00Z' };
  let transferId = '', ready = false, offline = true, downloads = 0;
  const transfer = () => ({ transferId, workId: 'work-1', snapshotId: 'snap-paused', size: bytes.length, digest, ready });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'work-snapshots/snap-paused') return { json: snapshot };
    if (r.path === 'operations/op-export-paused') return { json: { operationId: 'op-export-paused', workId: 'work-1', kind: 'export-work', state: 'succeeded', result: { snapshotId: 'snap-paused' } } };
    if (r.path === 'work-snapshots/snap-paused/downloads' && r.method === 'POST') { transferId = r.headers['x-piwork-transfer-id']!; await preparation.promise; ready = true; return { json: transfer() }; }
    if (transferId && r.path === `downloads/${transferId}`) return offline ? { status: 503, json: { message: 'Transfer status interrupted' } } : { json: { ...transfer(), kind: 'download', phase: ready ? 'ready' : 'downloading', transferred: ready ? bytes.length : 1, total: bytes.length } };
    if (transferId && r.path === `downloads/${transferId}/content`) return { body: bytes, headers: { 'content-type': 'application/vnd.piwork.work-package', 'content-disposition': 'attachment; filename="paused.work"' } };
  });
  page.on('download', () => { downloads++; });
  await findPreviousExport(page); await page.locator('#snapshot-query').fill('snap-paused'); await button(page, 'lookup-snapshot').click();
  await button(page, 'download-work').click(); await exportDetails(page);
  await expect(button(page, 'pause-export-flow')).toBeVisible(); await button(page, 'pause-export-flow').click();
  await button(page, 'check-download').click(); await expect(page.locator('#modal')).toContainText('Transfer status interrupted');
  offline = false; await button(page, 'check-download').click(); await expect(button(page, 'resume-export-flow')).toBeVisible();
  preparation.resolve(); await expect.poll(() => api(page, "return adapter.downloads.get('snap-paused')?.ready")).toBe(true);
  assert.equal(downloads, 0);
  const completed = page.waitForEvent('download'); await button(page, 'resume-export-flow').click();
  assert.deepEqual(await readFile((await (await completed).path())!), bytes);
  assert.equal(downloads, 1);
  assert.deepEqual(requests.filter(r => r.method === 'POST').map(r => r.path), ['work-snapshots/snap-paused/downloads']);
});

test('stopped Export delivers current content once despite a known old snapshot, and exact old selection stays old', async t => {
  const packages: Record<string, Buffer> = { 'snap-old': Buffer.from('old snapshot bytes'), 'snap-new': Buffer.from('current snapshot bytes') };
  const transfers = new Map<string, string>(); let downloadEvents = 0;
  const metadata = (id: string) => ({ snapshotId: id, operationId: `op-${id}`, workId: 'work-1', state: 'succeeded', size: packages[id]!.length, digest: createHash('sha256').update(packages[id]!).digest('hex'), expiresAt: '2099-01-01T00:00:00Z' });
  const ready = (snapshotId: string, transferId: string) => { const value = metadata(snapshotId); return { transferId, workId: value.workId, snapshotId, size: value.size, digest: value.digest, ready: true }; };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' || r.path === 'works/work-1') { const work = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' }; return { json: r.path === 'works' ? { works: [work] } : work }; }
    if (r.path === 'works/work-1/exports' && r.method === 'POST') return { json: { workId: 'work-1', operationId: 'op-snap-new', snapshotId: 'snap-new' } };
    for (const snapshotId of Object.keys(packages)) {
      if (r.path === `work-snapshots/${snapshotId}`) return { json: metadata(snapshotId) };
      if (r.path === `operations/op-${snapshotId}`) return { json: { operationId: `op-${snapshotId}`, workId: 'work-1', type: 'export_work', state: 'succeeded', result: { snapshotId } } };
      if (r.path === `work-snapshots/${snapshotId}/downloads` && r.method === 'POST') { const transferId = r.headers['x-piwork-transfer-id']!; transfers.set(snapshotId, transferId); return { json: ready(snapshotId, transferId) }; }
      const transferId = transfers.get(snapshotId);
      if (transferId && r.path === `downloads/${transferId}`) return { json: { ...ready(snapshotId, transferId), kind: 'download', phase: 'ready', transferred: packages[snapshotId]!.length, total: packages[snapshotId]!.length } };
      if (transferId && r.path === `downloads/${transferId}/content`) return { body: packages[snapshotId], headers: { 'content-type': 'application/vnd.piwork.work-package', 'content-disposition': `attachment; filename="${snapshotId}.work"` } };
    }
  });
  page.on('download', () => { downloadEvents++; });
  await findPreviousExport(page);
  await page.locator('#snapshot-query').fill('snap-old'); await button(page, 'lookup-snapshot').click();
  await expect(page.locator('.export-snapshot')).toContainText('snap-old');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0, 'looking up an old snapshot must be read-only');
  await button(page, 'close-modal').click(); await button(page, 'work-menu').click();
  const currentDownload = page.waitForEvent('download'); await button(page, 'export').click();
  const current = await currentDownload;
  assert.equal(await current.failure(), null); assert.deepEqual(await readFile((await current.path())!), packages['snap-new']);
  assert.equal(current.url(), `${base}/_desktop/api/downloads/${transfers.get('snap-new')}/content`);
  assert.equal(current.suggestedFilename(), 'snap-new.work'); assert.equal(createHash('sha256').update(await readFile((await current.path())!)).digest('hex'), metadata('snap-new').digest);
  await expect(page.locator('.export-snapshot')).toHaveCount(0);
  await expect(button(page, 'save-export-file')).toHaveAttribute('data-id', 'snap-new');
  await expect(button(page, 'prepare-export')).toHaveCount(0);
  await exportDetails(page);
  await expect(button(page, 'save-export-file')).toHaveText('Download again');
  await button(page, 'check-download').click(); assert.equal(downloadEvents, 1);
  await findPreviousExport(page);
  await button(page, 'show-export-progress').click();
  await expect(button(page, 'save-export-file')).toHaveAttribute('data-id', 'snap-new');
  assert.equal(downloadEvents, 1, 'reopening delivered progress does not create another delivery');
  await findPreviousExport(page);
  await page.locator('[data-action="view-snapshot"][data-id="snap-old"]').click();
  await expect(page.locator('.export-snapshot')).toContainText('snap-old');
  await expect(page.locator('.export-snapshot')).not.toContainText('snap-new');
  assert.equal(downloadEvents, 1, 'selecting an existing snapshot must not start a new delivery');
  const oldDownload = page.waitForEvent('download'); await button(page, 'download-work').click();
  const old = await oldDownload;
  assert.equal(await old.failure(), null); assert.deepEqual(await readFile((await old.path())!), packages['snap-old']);
  assert.equal(old.url(), `${base}/_desktop/api/downloads/${transfers.get('snap-old')}/content`);
  assert.equal(old.suggestedFilename(), 'snap-old.work'); assert.equal(createHash('sha256').update(await readFile((await old.path())!)).digest('hex'), metadata('snap-old').digest);
  assert.notEqual(transfers.get('snap-old'), transfers.get('snap-new')); assert.equal(downloadEvents, 2);
  assert.deepEqual(requests.filter(r => r.method === 'POST').map(r => r.path), ['works/work-1/exports', 'work-snapshots/snap-new/downloads', 'work-snapshots/snap-old/downloads']);
  assert.deepEqual(requests.filter(r => r.path.endsWith('/content')).map(r => r.path), [`downloads/${transfers.get('snap-new')}/content`, `downloads/${transfers.get('snap-old')}/content`]);
});

for (const race of ['close-switch-work', 'lost-preparation', 'ready-before-post'] as const) test(`D19 export relay ${race} delivers the original package exactly once across late reads`, async t => {
  const preparation = deferred(); t.after(async () => preparation.resolve());
  const bytes = Buffer.from(`verified original package for ${race}`), digest = createHash('sha256').update(bytes).digest('hex');
  const snapshotId = 'snap-current-race', oldSnapshotId = 'snap-older-race', operationId = 'export-original-race';
  let transferId = '', ready = false, downloadEvents = 0, observationFailure = race === 'lost-preparation';
  const snapshotResponses: string[] = [];
  const stopped = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
  const other = { id: 'work-2', name: 'Other Work', observedState: 'stopped', desiredState: 'stopped' };
  const packageMetadata = (id: string) => ({ snapshotId: id, operationId: id === snapshotId ? operationId : 'export-older-race', workId: 'work-1', state: 'succeeded', size: bytes.length, digest, expiresAt: '2099-01-01T00:00:00Z' });
  const transfer = () => ({ transferId, snapshotId, workId: 'work-1', size: bytes.length, digest, ready: true });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works') return { json: { works: [stopped, other] } };
    if (r.path === 'works/work-1') return { json: stopped };
    if (r.path === 'works/work-2') return { json: other };
    if (r.path === 'works/work-1/exports' && r.method === 'POST') return { json: { workId: 'work-1', operationId, snapshotId } };
    if (r.path === `operations/${operationId}`) return { json: { operationId, workId: 'work-1', kind: 'export-work', state: 'succeeded', result: { snapshotId } } };
    if (r.path === `work-snapshots/${snapshotId}` || r.path === `work-snapshots/${oldSnapshotId}`) return { json: packageMetadata(r.path.split('/')[1]!) };
    if (r.path === `work-snapshots/${snapshotId}/downloads` && r.method === 'POST') {
      transferId = r.headers['x-piwork-transfer-id']!;
      if (race === 'lost-preparation') return { abort: true };
      await preparation.promise; return { json: transfer() };
    }
    if (transferId && r.path === `downloads/${transferId}`) return observationFailure ? { status: 503, json: { message: 'Original transfer observation unavailable' } } : { json: { transferId, kind: 'download', phase: ready ? 'ready' : 'downloading', transferred: ready ? bytes.length : 1, total: bytes.length, ...(ready ? transfer() : {}) } };
    if (transferId && r.path === `downloads/${transferId}/content`) return { body: bytes, headers: { 'content-type': 'application/vnd.piwork.work-package', 'content-disposition': 'attachment; filename="original-race.work"', 'content-length': String(bytes.length) } };
  });
  page.on('download', () => { downloadEvents++; });
  page.on('response', response => { const match = /^\/_desktop\/api\/work-snapshots\/([^/]+)$/.exec(new URL(response.url()).pathname); if (match) snapshotResponses.push(match[1]!); });
  if (race !== 'ready-before-post') await api(page, `await adapter.fetchSnapshot('${oldSnapshotId}')`);
  await button(page, 'work-menu').click(); await button(page, 'export').click(); await exportDetails(page);
  await expect.poll(() => transferId).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.locator('.export-snapshot')).toHaveCount(0);
  assert.equal(await api(page, `return adapter.downloads.get('${snapshotId}')?.snapshotId`), snapshotId);
  if (race === 'ready-before-post') await api(page, `await adapter.fetchSnapshot('${oldSnapshotId}')`);
  // Assert actual browser response arrival, not the adapter's presentation order:
  // accepted Export may prepend its snapshot even when old metadata arrived first.
  assert.ok(snapshotResponses.includes(snapshotId)); assert.ok(snapshotResponses.includes(oldSnapshotId));
  assert.equal(snapshotResponses.indexOf(oldSnapshotId) < snapshotResponses.indexOf(snapshotId), race !== 'ready-before-post');
  assert.deepEqual(new Set(await api(page, "return adapter.state.snapshots.map(snapshot => snapshot.id)")), new Set([snapshotId, oldSnapshotId]));
  await expect(page.locator('.export-snapshot')).toHaveCount(0);
  assert.equal(await api(page, `return adapter.downloads.get('${snapshotId}')?.snapshotId`), snapshotId);
  assert.equal(downloadEvents, 0); assert.equal(requests.filter(r => r.path.endsWith('/content')).length, 0);
  const delivered = page.waitForEvent('download');
  if (race === 'close-switch-work') {
    await button(page, 'close-modal').click(); await button(page, 'back-works').click();
    await page.locator('.work-name[data-id="work-2"]').click(); await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
    ready = true; preparation.resolve();
  } else if (race === 'lost-preparation') {
    await expect.poll(() => api(page, `return !!adapter.downloads.get('${snapshotId}')?.error`)).toBe(true);
    await expect(page.locator('#modal')).toContainText('Original transfer observation unavailable');
    observationFailure = false; ready = true;
    const beforeCheck = requests.length; await button(page, 'check-export-flow').click();
    assert.ok(requests.slice(beforeCheck).every(r => r.method === 'GET'), 'Check must only read the original IDs');
  } else {
    ready = true; await button(page, 'check-download').click();
  }
  const download = await delivered, saved = await readFile((await download.path())!);
  assert.equal(await download.failure(), null); assert.equal(download.url(), `${base}/_desktop/api/downloads/${transferId}/content`);
  assert.equal(download.suggestedFilename(), 'original-race.work'); assert.deepEqual(saved, bytes); assert.equal(createHash('sha256').update(saved).digest('hex'), digest);
  if (race === 'ready-before-post') {
    assert.equal(await api(page, `return adapter.downloads.get('${snapshotId}').pending`), true, 'GET must deliver while the original POST is still pending');
    preparation.resolve();
  }
  await expect.poll(() => api(page, `return adapter.downloads.get('${snapshotId}').pending`)).toBe(false);
  await api(page, `await adapter.checkDownload('${snapshotId}'); await adapter.checkDownload('${snapshotId}');`);
  assert.equal(downloadEvents, 1, 'late POST and repeated original GETs cannot repeat delivery');
  assert.deepEqual(requests.filter(r => r.method === 'POST').map(r => r.path), ['works/work-1/exports', `work-snapshots/${snapshotId}/downloads`]);
  assert.deepEqual(requests.filter(r => r.path.endsWith('/content')).map(r => r.path), [`downloads/${transferId}/content`]);
  const snapshotReads = requests.filter(r => /^work-snapshots\/[^/]+$/.test(r.path));
  assert.equal(snapshotReads.filter(r => r.path === `work-snapshots/${oldSnapshotId}`).length, 1);
  assert.ok(snapshotReads.filter(r => r.path === `work-snapshots/${snapshotId}`).length >= 1);
  assert.ok(requests.filter(r => r.path.startsWith('downloads/')).every(r => r.path === `downloads/${transferId}` || r.path === `downloads/${transferId}/content`));
  assert.equal(requests.filter(r => r.path === `work-snapshots/${oldSnapshotId}/downloads`).length, 0);
  if (race === 'close-switch-work') { await expect(page).toHaveURL(/#\/work\/work-2$/); await expect(page.locator('#modal')).toHaveCount(0); }
  if (race === 'ready-before-post') {
    await findPreviousExport(page);
    await page.locator(`[data-action="view-snapshot"][data-id="${oldSnapshotId}"]`).click();
    await expect(page.locator('.export-snapshot')).toContainText(oldSnapshotId); await expect(page.locator('.export-snapshot')).not.toContainText(snapshotId);
    await expect(button(page, 'download-work')).toHaveAttribute('data-id', oldSnapshotId);
    assert.equal(downloadEvents, 1, 'selecting the late old snapshot is read-only');
    assert.equal(requests.filter(r => r.method === 'POST').length, 2);
  }
  t.diagnostic(JSON.stringify({ race, export: operationId, snapshotId, transferId, snapshotResponseOrder: snapshotResponses, requests: requests.filter(r => r.path.endsWith('/exports') || r.path.startsWith('work-snapshots/') || r.path.startsWith('downloads/')).map(r => `${r.method} ${r.path}`) }));
});

test('D10 unknown preview preserves iframe; popup blocking offers protected link and entry failure allows retry', async t => {
  let failed = true;
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/services')) return { json: { services: [{ serviceId: 'counter', name: 'Counter', enabled: true, observedState: 'ready', access: { hostname: 'counter.w-one.work', ports: [{ port: 8000, url: 'http://counter.w-one.work:8000', name: 'http' }] } }] } };
    if (r.path === 'service-entries') return failed ? { status: 503, json: { message: 'entry unavailable' } } : { json: { entryId: 'entry-1', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'unknown' } };
    if (r.path === 'service-entries/entry-1') return { json: { embed: 'unknown' } };
  });
  await expect(button(page, 'retry-service-entry')).toBeVisible(); failed = false; await button(page, 'retry-service-entry').click();
  await expect(page.locator('iframe')).toHaveCount(1); await page.locator('iframe').evaluate(frame => frame.setAttribute('data-test-retained', 'yes'));
  const frameTop = (await page.locator('iframe').boundingBox())!.y;
  await expect(button(page, 'check-preview')).toBeVisible();
  assert.equal((await page.locator('iframe').boundingBox())!.y, frameTop, 'Background preview feedback must not move the application');
  await button(page, 'check-preview').click();
  await expect(page.locator('iframe')).toHaveAttribute('data-test-retained', 'yes');
  await page.evaluate(() => { window.open = () => null; }); await button(page, 'open-app').click();
  await expect(page.locator('#app')).toContainText('browser blocked'); await expect(button(page, 'copy-local')).toBeVisible();
  assert.doesNotMatch(await button(page, 'copy-local').getAttribute('data-copy') || '', /ticket|token/);
});

for (const entry of ['connection', 'readiness', 'retry-works', 'open-work', 'settings', 'services', 'files', 'sessions', 'new-session', 'select-session', 'catalog', 'refresh-config', 'snapshot', 'check-operation', 'resume-operation'] as const) test(`D01/D04–D06/D14–D15/D20 ${entry} waits visibly for its own request`, async t => {
  const gate = deferred(); t.after(async () => gate.resolve()); let armed = false;
  const operation = { id: 'op-read', workId: 'work-1', kind: 'Operation', state: 'running', phase: 'running', scope: 'http://core.test · owner' };
  const endpoint: Record<string, string> = { connection:'status', readiness:'status', 'retry-works':'works', 'open-work':'works/work-1', settings:'works/work-1/configuration', services:'works/work-1/services', sessions:'works/work-1/sessions', 'new-session':'works/work-1/sessions', 'select-session':'works/work-1/sessions/session-2', catalog:'skills', 'refresh-config':'works/work-1/configuration', known:'known-operations', snapshot:'work-snapshots/snap-read', 'check-operation':'operations/op-read', 'resume-operation':'operations/op-read', clear:'known-operations/op-read', files:'/_desktop/files/works/work-1/files/' };
  const { page, requests } = await fixture(t, async r => {
    if (armed && r.path === endpoint[entry]) await gate.promise;
    if (r.path.startsWith('/_desktop/files/')) return { status:207, body:listing('original',mtime1) };
    if (r.path.endsWith('/sessions') && r.method==='POST') return { json:{sessionId:'session-new'} };
    if (r.path.endsWith('/sessions')) return { json:{sessions:[{sessionId:'session-1'},{sessionId:'session-2'}]} };
    if (r.path.endsWith('/sessions/session-2')) return {json:{session:{workId:'work-1',sessionId:'session-2',modelPreference:null,source:{kind:'chat'}},messages:[],runs:[]}};
    if (r.path === 'operations/op-read') return {json:{operationId:'op-read',state:'running',workId:'work-1'}};
    if (r.path === 'known-operations/op-read') return {json:{}};
    if (r.path === 'work-snapshots/snap-read') return {json:{snapshotId:'snap-read',workId:'work-1',operationId:'op-read',state:'succeeded'}};
  });
  let trigger = '';
  if (['connection','readiness','retry-works','open-work'].includes(entry)) {
    await button(page,'back-works').click();
    if (entry==='open-work') trigger='open-work';
    else if (entry==='retry-works') { await api(page,"adapter.state.scenario='list-error'; adapter.state.works=[]; adapter.state.lastChecked='previous'"); await button(page,'connection').click(); await button(page,'close-modal').click(); trigger='retry-works'; }
    else { await button(page,'connection').click(); trigger='check-connection'; }
  } else if (entry==='settings' || entry==='catalog' || entry==='refresh-config') {
    await button(page,'work-menu').click();
    if(entry==='settings') trigger='settings';
    else {await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click(); trigger=entry==='catalog'?'check-catalog':'refresh-config';}
  } else if (entry==='services' || entry==='files') trigger=entry==='services'?'tab-Services':'tab-Files';
  else if (entry==='sessions') trigger='sessions';
  else if (entry==='new-session') {await button(page,'sessions').click();
  trigger='new-session';
  }
  else if (entry==='select-session') {await button(page,'sessions').click();trigger='select-session';}
  else {
    await api(page,`adapter.state.operations.push(${JSON.stringify(operation)})`);
    if (entry==='snapshot') await findPreviousExport(page); else await workTasks(page);
    if(entry==='snapshot') {
      await page.locator('#snapshot-query').fill('snap-read');
      trigger='lookup-snapshot';
    }
    else {await button(page,'operation').click(); if(entry==='resume-operation') await button(page,'pause-operation').click(); trigger=entry;}
  }
  armed = true; const before = requests.filter(r=>r.path===endpoint[entry]).length;
  const catalogGeometry = entry === 'catalog' ? await button(page,trigger).boundingBox() : null;
  await button(page,trigger).click();
  if (entry==='retry-works') { await expect(page.locator('.works-toolbar [data-action="retry-works"]')).toHaveAttribute('aria-busy','true'); await expect(page.locator('.works-toolbar [data-action="retry-works"]')).toBeDisabled(); }
  else if (entry==='open-work') { await expect(page.locator('.work-header .work-read-feedback[role="status"][aria-busy="true"]')).toBeVisible(); await expect(page.getByRole('heading',{name:'Recovery Work',exact:true})).toBeVisible(); }
  else if (entry==='files') { await expect(button(page,'refresh-files')).toHaveAttribute('aria-busy','true'); await expect(page.locator('.main-panel .read-placeholder[aria-busy="true"]')).toBeVisible(); }
  else if (entry==='sessions'||entry==='select-session') await expect(page.locator('.agent-header [data-action="sessions"]')).toHaveAttribute('aria-busy','true');
  else if (entry==='connection'||entry==='readiness') { await expect(button(page,'check-connection')).toHaveAttribute('aria-busy','true'); await expect(page.locator('#modal .works-connection-note')).toBeVisible(); }
  else await expect(page.locator('[aria-busy="true"]').filter({ has: page.locator('.pending-dots') }).first()).toBeVisible();
  if(catalogGeometry) assert.deepEqual(await button(page,trigger).boundingBox(),catalogGeometry);
  await expect.poll(()=>requests.filter(r=>r.path===endpoint[entry]).length-before).toBe(1);
  // Input/keyboard paths share the same in-flight action, while closing remains legal.
  if (await button(page,trigger).count()) { if(entry!=='open-work') await expect(button(page,trigger)).toBeDisabled(); await page.evaluate(action=>document.querySelector<HTMLElement>(`[data-action="${action}"]`)?.click(),trigger); }
  assert.equal(requests.filter(r=>r.path===endpoint[entry]).length-before,1);
  gate.resolve();
});

for (const control of ['start','stop','restart','retry','remove'] as const) test(`D08 ${control} confirms its original Service Operation before readback`, async t=>{
  const mutation=deferred(),refresh=deferred();t.after(async()=>{mutation.resolve();refresh.resolve();});let accepted=false;
  const {page,requests}=await fixture(t,async r=>{
    if(r.path.endsWith('/services')&&r.method==='GET') {if(accepted)await refresh.promise;return {json:{services:[{serviceId:'service-a',name:'Tool A',enabled:control!=='start',observedState:control==='retry'?'failed':control==='start'?'stopped':'ready',access:{hostname:'a.w-one.work',ports:[]}}]}};}
    if(r.path.includes('/logs')) return {json:{text:'bounded logs',status:'collected',collectedAt:'2026-10-03T00:00:00Z'}};
    if(r.method==='POST'&&r.path.endsWith('/'+control)) {await mutation.promise;accepted=true;return{json:{operationId:'op-service-'+control,workId:'work-1'}};}
  });
  await button(page,'tab-Services').click();
  await button(page,'service-picker').click();
  await button(page,'service-details').click();

  await page.locator(`[data-action="service-action"][data-control="${control}"]`).click();
  if(control==='stop'||control==='remove') await button(page,'confirm-service-control').click();
  const owner = control==='stop'||control==='remove' ? button(page,'confirm-service-control') : page.locator(`[data-action="service-action"][data-control="${control}"]`);
  await expect(owner.locator('[role="status"]')).toContainText('service-a');
  mutation.resolve();await expect(page.locator(`#modal .object-control-progress [data-action=operation][data-id="op-service-${control}"]`)).toBeVisible();assert.equal(requests.filter(r=>r.method==='POST').length,1);refresh.resolve();
});

test('D02 acceptance allows Stop to supersede Start while Work readback is still pending',async t=>{
  const readback=deferred();t.after(async()=>readback.resolve());let accepted=false;
  const {page,requests}=await fixture(t,async r=>{
    if(r.path==='works'||r.path==='works/work-1'){if(accepted)await readback.promise;const raw={id:'work-1',name:'Recovery Work',observedState:'stopped',desiredState:'stopped'};return{json:r.path==='works'?{works:[raw]}:raw};}
    if(r.path.endsWith('/start')){accepted=true;return{json:{operationId:'op-start',workId:'work-1'}};}
    if(r.path.endsWith('/stop'))return{json:{operationId:'op-stop',workId:'work-1'}};
    if(r.path==='operations/op-start')return{json:{state:'superseded',operationId:'op-start',workId:'work-1'}};
  });
  await button(page,'start-work').click();await expect(page.locator('.object-control-state')).toContainText('Start Work');await expect(page.locator('.object-control-progress')).toHaveCount(0);await expect(page.locator('#modal')).toHaveCount(0);
  await button(page,'work-menu').click(); await button(page,'stop-work').click();await button(page,'confirm-stop').click();await expect(page.locator('#modal')).toContainText('op-stop');
  assert.equal(requests.filter(r=>r.path.endsWith('/start')).length,1);assert.equal(requests.filter(r=>r.path.endsWith('/stop')).length,1);readback.resolve();
});

for(const action of ['detail','refresh'] as const)test(`D09 ${action} reports logs read without inventing an empty snapshot`,async t=>{
  const gate=deferred();t.after(async()=>gate.resolve());let armed=false;
  const {page,requests}=await fixture(t,async r=>{
    if(r.path.endsWith('/services'))return{json:{services:[{serviceId:'tool',name:'Tool',enabled:true,observedState:'ready',access:{ports:[]}}]}};
    if(r.path.includes('/logs')){if(armed)await gate.promise;return{json:{text:'',status:'empty',collectedAt:'2026-10-03T01:00:00Z'}};}
  });
  await button(page,'tab-Services').click();
  await button(page,'service-picker').click();
  if(action==='refresh')await button(page,'service-details').click();

  armed=true;const before=requests.filter(r=>r.path.includes('/logs')).length;const geometry=action==='refresh'?await button(page,'refresh-logs').boundingBox():null;await button(page,action==='detail'?'service-details':'refresh-logs').click();
  if(action==='refresh'){await expect(button(page,'refresh-logs')).toHaveAttribute('aria-busy','true');await expect(button(page,'refresh-logs').locator('.pending-dots')).toHaveCount(1);assert.deepEqual(await button(page,'refresh-logs').boundingBox(),geometry);}
  else await expect(page.locator('[aria-busy="true"]').filter({has:page.locator('.pending-dots'),hasText:'tool'}).first()).toBeVisible();assert.equal(requests.filter(r=>r.path.includes('/logs')).length-before,1);gate.resolve();
});

test('Files row command menu keeps explicit path and keyboard focus', async t => {
  const { page } = await fixture(t, async r => {
    if (r.path.startsWith('/_desktop/files/') && r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1).replace('</d:multistatus>', '<d:response><d:href>/_desktop/files/works/work-1/files/archive/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>') };
  });
  await button(page, 'tab-Files').click();
  const trigger = page.locator('[data-action="file-menu"][data-path="/note.txt"]');
  await trigger.focus(); await page.keyboard.press('Enter');
  const menu = page.locator('[role="menu"][data-menu-scope="file-row"]');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[role="menuitem"]')).toHaveCount(6);
  await expect(menu.locator('[data-action="file-delete"]')).toHaveAttribute('data-path', '/note.txt');
  await page.keyboard.press('End'); await expect(menu.locator('[data-action="file-delete"]')).toBeFocused();
  await page.keyboard.press('Home'); await expect(menu.locator('[data-action="open-file"]')).toBeFocused();
  await page.keyboard.press('Escape'); await expect(trigger).toBeFocused();
  await trigger.click(); await menu.locator('[data-action="file-rename"]').click();
  await expect(page.locator('#form-name')).toHaveValue('note.txt');
  await button(page, 'close-modal').click(); await expect(trigger).toBeFocused();
  const directoryTrigger = page.locator('[data-action="file-menu"][data-path="/archive"]');
  await directoryTrigger.click();
  await expect(menu.locator('[data-action="download-file"]')).toHaveAttribute('data-disabled', '');
});

for (const action of ['read','path','refresh','save','folder','rename','move','copy','delete','upload'] as const) test(`D11–D13 ${action} keeps path feedback and confirms before directory refresh`, async t=>{
  const operation=deferred(),refresh=deferred();t.after(async()=>{operation.resolve();refresh.resolve();});let armed=false,confirmed=false;
  const listingWithDirectory=listing('original',mtime1).replace('</d:multistatus>','<d:response><d:href>/_desktop/files/works/work-1/files/archive/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>');
  const method=action==='folder'?'MKCOL':action==='rename'||action==='move'?'MOVE':action==='copy'?'COPY':action==='delete'?'DELETE':action==='save'||action==='upload'?'PUT':action==='read'?'GET':'PROPFIND';
  let uploadedBytes: Buffer | undefined;
  if (action === 'upload') { nativeUploadHandler = async (request, response) => { const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(chunk); uploadedBytes = Buffer.concat(chunks); await operation.promise; confirmed = true; response.writeHead(201, { 'Last-Modified': mtime2 }); response.end(); }; t.after(async () => { nativeUploadHandler = undefined; }); }
  const {page,requests}=await fixture(t,async r=>{
    if(r.path.startsWith('/_desktop/files/')){
      if (action === 'upload' && r.method === 'PUT') return { passthrough: true };
      if(armed&&r.method===method){await operation.promise;confirmed=true;}
      else if(confirmed&&r.method==='PROPFIND')await refresh.promise;
      if(r.method==='PROPFIND')return{status:207,body:listingWithDirectory};
      if(r.method==='HEAD')return{status:404};
      if(r.method==='GET')return{body:'original',headers:{'Last-Modified':mtime1}};
      return{status:201,headers:{'Last-Modified':mtime2}};
    }
  });
  await button(page,'tab-Files').click();
  let trigger='';
  if(action==='read')trigger='open-file';
  else if(action==='path')trigger='file-path';
  else if(action==='refresh')trigger='refresh-files';
  else if(action==='save'){await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();await page.locator('#file-editor').fill('submitted');trigger='save-file';}
  else if(action==='folder'){await button(page,'file-add').click();await button(page,'new-folder').click();await page.locator('#form-name').fill('research');trigger='confirm-folder';}
  else if(action!=='upload'){
    await page.locator('[data-action="file-menu"][data-path="/note.txt"]').click();await button(page,'file-'+action).click();
    if(action==='rename')await page.locator('#form-name').fill('renamed.txt');
    if(action==='move'||action==='copy')await page.locator('#form-destination').selectOption('/archive');
    trigger=action==='delete'?'confirm-file-delete':'confirm-transfer';
  }
  armed=true;const before=requests.filter(r=>r.method===method&&r.path.startsWith('/_desktop/files/')).length;
  if(action==='upload'){await button(page,'file-add').click();await page.locator('[data-action=upload]').click();await page.locator('#upload-input').setInputFiles({name:'binary.dat',mimeType:'application/octet-stream',buffer:Buffer.from([0,255,1,128])});}
  else if(action==='read')await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();else await button(page,trigger).click();
  if(action==='read') { await expect(page.locator('.file-target-toolbar')).toContainText('note.txt'); await expect(page.locator('.read-placeholder')).toHaveAttribute('aria-label','Reading note.txt…'); }
  else if(action==='path'||action==='refresh') { await expect(button(page,'refresh-files')).toHaveAttribute('aria-busy','true'); await expect(button(page,'refresh-files')).toHaveAccessibleName('Reading files…'); }
  else await expect(page.locator('[aria-busy="true"]').filter({has:page.locator('.pending-dots')}).first()).toBeVisible();
  if(action==='upload'){await button(page,'file-add').click();await page.locator('.file-upload-details summary').click();await expect(page.locator('#app')).toContainText('File 1 of 1');await expect(page.locator('#app')).toContainText('Waiting for confirmation');}
  await expect.poll(()=>requests.filter(r=>r.method===method&&r.path.startsWith('/_desktop/files/')).length-before).toBe(1);
  if(action==='save'){await page.locator('#file-editor').fill('newer unsaved');operation.resolve();await expect(page.locator('#file-editor')).toHaveValue('newer unsaved');await expect(page.locator('#app')).toContainText('Unsaved');}
  else {
    operation.resolve();
    if(['folder','rename','move','copy','delete','upload'].includes(action)) {
      const target = action === 'folder' ? '/research' : action === 'upload' ? 'binary.dat' : '/note.txt';
      const receipt = page.locator('.notice-host .notice-success').filter({ hasText: target });
      await expect(receipt).toHaveCount(1);
      await expect(receipt).toContainText('1 paths confirmed; 0 need review');
      await expect.poll(()=>confirmed).toBe(true);
      await expect(button(page,'refresh-files')).toHaveAttribute('aria-busy','true');
    }
  }
  if(action==='upload'){const put=requests.find(r=>r.method==='PUT')!;assert.deepEqual(uploadedBytes,Buffer.from([0,255,1,128]));assert.equal(put.headers['if-none-match'],'*');}
  refresh.resolve();
});

for (const source of ['Core','npm','Git','Local directory','ZIP'] as const) for (const update of [false,true]) test(`D16 ${source} ${update?'update':'install'} shows submission before original Operation`,async t=>{
  const gate=deferred(),readback=deferred();t.after(async()=>{gate.resolve();readback.resolve();});let accepted=false;
  const {page,requests}=await fixture(t,async r=>{
    if(r.path==='works/work-1/package-uploads')return{json:{uploadId:'upload-original'}};
    if(r.path===`works/work-1/packages${update?'/pkg/update':''}`&&r.method==='POST'){await gate.promise;accepted=true;return{json:{operationId:'op-package',workId:'work-1'}};}
    if(r.path==='operations/op-package')return{json:{operationId:'op-package',workId:'work-1',kind:update?'pi-package-update':'pi-package-install',state:'running'}};
    if(accepted&&r.path==='works/work-1/configuration')await readback.promise;
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  await button(page,update?'update-package':'install-package').click();await page.locator('#install-type').selectOption(source);
  if (source !== 'Core') await expect(button(page, 'confirm-install')).toBeDisabled();
  if(source==='npm'||source==='Git')await page.locator('#install-source').fill(source==='npm'?'pkg@1.0.0':'https://example.test/pkg.git');
  else if(source==='ZIP')await page.locator('#package-zip-input').setInputFiles({name:'pkg.zip',mimeType:'application/zip',buffer:Buffer.from('original ZIP fixture bytes')});
  else if(source==='Local directory')await page.evaluate(()=>{const transfer=new DataTransfer();const file=new File(['{"name":"pkg"}'],'package.json');Object.defineProperty(file,'webkitRelativePath',{value:'pkg/package.json'});transfer.items.add(file);const input=document.querySelector<HTMLInputElement>('#package-directory-input')!;input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));});
  await button(page,'confirm-install').click();await expect(button(page,'confirm-install').locator('[role="status"]')).toContainText('Submitting package');
  await expect(button(page,'confirm-install')).toBeDisabled();gate.resolve();await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.settings-page [data-action="operation"][data-id="op-package"]')).toBeVisible();
  assert.equal(requests.filter(r=>r.path===`works/work-1/packages${update?'/pkg/update':''}`&&r.method==='POST').length,1);
  if(source==='ZIP'||source==='Local directory')assert.equal(requests.filter(r=>r.path.endsWith('/package-uploads')).length,1);else assert.equal(requests.filter(r=>r.path.endsWith('/package-uploads')).length,0);
  readback.resolve();
});

for(const action of ['apply','remove-package'])test(`D14/D16 ${action} confirmation does not wait for configuration readback`,async t=>{
  const gate=deferred(),read=deferred();t.after(async()=>{gate.resolve();read.resolve();});let accepted=false;
  const endpoint=action==='apply'?'works/work-1/configuration/apply':action==='skill-copy'?'works/work-1/configuration/skills':'works/work-1/packages/pkg';
  const {page,requests}=await fixture(t,async r=>{
    if(r.path===endpoint&&r.method!=='GET'){await gate.promise;accepted=true;return{json:action==='skill-copy'?{}:{operationId:'op-'+action,workId:'work-1'}};}
    if(accepted&&r.path==='works/work-1/configuration')await read.promise;
    if(action==='apply'&&r.path==='works/work-1/configuration')return{json:{desired:{skills:[],packages:[],agentsMd:'saved',mcp:{servers:[]}},active:{},pendingApply:true,runtime:{state:'ready'}}};
  });
  await openWorkSettings(page);
  let trigger='apply-config';
  if(action==='skill-copy'){await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();await button(page,'core-skill-copy').click();trigger='confirm-core-skills';}
  if(action==='remove-package'){await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();await button(page,'remove-package').click();trigger='confirm-remove-package';}
  await button(page,trigger).click();await expect(page.locator('[aria-busy="true"]').filter({ has: page.locator('.pending-dots') }).filter({ hasText: action === 'apply' ? 'Submitting Apply' : action === 'skill-copy' ? 'Copying Skill' : 'Removing package' }).first()).toBeVisible();gate.resolve();
  if (action==='skill-copy') await expect(page.locator('body')).toContainText('Skill copy saved');
  else await expect(page.locator(`.settings-page [data-action="operation"][data-id="op-${action}"]`)).toBeVisible();
  assert.equal(requests.filter(r=>r.path===endpoint&&r.method!=='GET').length,1);read.resolve();
});

test('D19 lost preparation response and observation failure recover the original transfer without another POST',async t=>{
  let ready=false,readFailure=true,postID='';
  const digest='a'.repeat(64);
  const {page,requests}=await fixture(t,r=>{
    if(r.path==='work-snapshots/snap-recover')return{json:{snapshotId:'snap-recover',workId:'work-1',operationId:'op-recover',state:'succeeded',size:30,digest,expiresAt:'2099-01-01T00:00:00Z'}};
    if(r.path==='work-snapshots/snap-recover/downloads'&&r.method==='POST'){postID=r.headers['x-piwork-transfer-id']!;return{abort:true};}
    if(r.path===`downloads/${postID}`)return readFailure?{status:503,json:{message:'observation offline'}}:{json:{transferId:postID,kind:'download',phase:ready?'ready':'validating',transferred:30,total:30,...(ready?{workId:'work-1',snapshotId:'snap-recover',size:30,digest,ready:true}:{})}};
  });
  await api(page,"await adapter.fetchSnapshot('snap-recover'); await adapter.downloadSnapshot('snap-recover').catch(()=>{});");await expect.poll(()=>api(page,"return !!adapter.downloads.get('snap-recover').error")).toBe(true);
  await assert.rejects(api(page,"await adapter.checkDownload('snap-recover')"));
  readFailure=false;await api(page,"await adapter.checkDownload('snap-recover');adapter.observeDownload('snap-recover')");await expect.poll(()=>api(page,"return adapter.downloads.get('snap-recover').phase")).toBe('validating');
  ready=true;await expect.poll(()=>api(page,"return !!adapter.downloads.get('snap-recover').ready")).toBe(true);
  const url=await api(page,"return await adapter.downloadSnapshot('snap-recover')");assert.equal(url,`/_desktop/api/downloads/${postID}/content`);assert.equal(requests.filter(r=>r.method==='POST').length,1);
});

test('D10 user gesture reserves an opener-isolated window; failed async authorization closes only that window',async t=>{
  const gate=deferred();t.after(async()=>gate.resolve());let armed=false;
  const {page,requests}=await fixture(t,async r=>{
    if(r.path.endsWith('/services'))return{json:{services:[{serviceId:'secure',name:'Secure',enabled:true,observedState:'ready',access:{ports:[{port:80,url:'http://secure.work'}]}}]}};
    if(r.path==='service-entries'){if(armed){await gate.promise;return{status:403,json:{message:'authorization denied'}};}return{json:{entryId:'entry-secure',origin:'http://secure.test',entryUrl:'about:blank',embed:'blocked'}};}
    if(r.path==='service-entries/entry-secure')return{json:{embed:'blocked'}};
  });
  await expect(button(page,'open-app')).toBeVisible();await expect(page.locator('#app')).toContainText('security policy');
  await page.evaluate(()=>{(window as any).prepared={opener:'original',location:{href:'about:blank'},closed:false,close(){this.closed=true;}};window.open=()=>(window as any).prepared;});
  armed=true;await button(page,'open-app').click();assert.equal(await page.evaluate(()=>(window as any).prepared.opener),null);assert.equal(await page.evaluate(()=>(window as any).prepared.closed),false);
  gate.resolve();await expect.poll(()=>page.evaluate(()=>(window as any).prepared.closed)).toBe(true);await expect(page.locator('body')).toContainText('authorization denied');assert.equal(requests.filter(r=>r.path.endsWith('/stop')).length,0);
});

for(const type of ['agents-input','create-agents-input'])test(`D15 ${type} shows local read and discards a replaced selection or a closed view`,async t=>{
  const {page}=await fixture(t,()=>undefined);
  if(type==='create-agents-input'){await button(page,'back-works').click();await button(page,'new-work').click();await button(page,'toggle-create-advanced').click();}
  else{await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  }
  await page.evaluate(()=>{const read=File.prototype.arrayBuffer;(window as any).releaseRead=()=>{};File.prototype.arrayBuffer=function(){if(this.name==='slow.txt')return new Promise<ArrayBuffer>(resolve=>{(window as any).releaseRead=()=>resolve(new TextEncoder().encode('stale file').buffer)});return read.call(this);};});
  await page.locator('#'+type).setInputFiles({name:'slow.txt',mimeType:'text/plain',buffer:Buffer.from('old')});await expect(page.locator('[data-action-status][aria-busy="true"]')).toContainText('Reading selected file');
  const text='new file';
  await page.locator('#'+type).setInputFiles({name:'new.txt',mimeType:'text/plain',buffer:Buffer.from(text)});
  await page.evaluate(()=>(window as any).releaseRead());
  const field=type==='create-agents-input'?'#create-agents':'#agents-editor';
  await expect(page.locator(field)).toHaveValue(text);
});

for(const entry of ['login','logout','switch'] as const)test(`D01 ${entry} first paint uses current identity and does not claim remote revocation`,async t=>{
  const gate=deferred();t.after(async()=>gate.resolve());let armed=false;
  const endpoint=entry==='login'?'login':entry==='logout'?'logout':'connection';
  const {page,requests}=await fixture(t,async r=>{if(armed&&r.path===endpoint){await gate.promise;if(entry==='logout')return{json:{view:{state:'signed-out',generation:2,csrf:'local-session-csrf',coreUrl:'http://core.test'},remoteRevocationConfirmed:false}};}},entry==='login');
  if(entry==='login'){await page.locator('#auth-account').fill('owner');await page.locator('#auth-password').fill('test-password');}
  else {await button(page,'back-works').click();await button(page,'account').click();if(entry==='switch'){await button(page,'switch-core').click();await page.locator('#auth-core').fill('http://new-core.test');}}
  armed=true;const trigger=entry==='login'?'sign-in':entry==='logout'?'sign-out':'confirm-switch-core';await button(page,trigger).click();await expect(button(page,trigger).locator('[role="status"]')).toContainText(entry==='login'?'Signing in':entry==='logout'?'Signing out':'Switching Core');await expect(button(page,trigger)).toBeDisabled();
  gate.resolve();
  if(entry==='logout') {
    const warning = page.locator('.notice-host .notice-warning').filter({ hasText: 'Remote revocation could not be confirmed' });
    await expect(warning).toHaveCount(1);
    await expect(warning).toContainText('Local identity and saved credential cleared.');
  } else await expect(page.locator('[data-action-status][aria-busy="true"]')).toHaveCount(0);
  assert.equal(requests.filter(r=>r.path===endpoint&&r.method!=='GET').length,1);
});

for(const method of ['mouse','keyboard'] as const)test(`D07 Send ${method} confirms original Run, retains newer draft, duplicate submission is blocked`,async t=>{
  const gate=deferred(),events=deferred();t.after(async()=>{gate.resolve();events.resolve();});
  const {page,requests}=await fixture(t,async r=>{
    if(r.path==='works/work-1/runs'&&r.method==='POST'){await gate.promise;return{json:{run:{runId:'run-original',sessionId:'session-1',state:1}}};}
    if(r.path.endsWith('/events')){await events.promise;return{status:503};}
  });
  await page.locator('#composer').fill('submitted prompt');if(method==='mouse')await button(page,'send-message').click();else await page.locator('#composer').press('Enter');
  const original=page.locator('.message.user').filter({hasText:'submitted prompt'});
  await expect(original).toHaveCount(1);await expect(original.locator('.message-submission')).toHaveAttribute('aria-label','Sending');await expect(original.locator('.message-submission > svg')).toHaveCount(1);
  await expect(original.locator('.message-submission')).toHaveText('');
  await expect(button(page,'send-message')).toBeDisabled();await page.locator('#composer').fill('newer draft');await page.locator('#composer').press('Enter');assert.equal(requests.filter(r=>r.method==='POST').length,1);
  gate.resolve();const accepted=page.locator('[data-action-status]').filter({hasText:'Message accepted'});await expect(accepted).toHaveCount(0);await expect(page.locator('#composer')).toHaveValue('newer draft');await expect(original).toHaveCount(1);await expect(original.locator('.message-submission')).toHaveCount(0);events.resolve();
  await expect(page.locator('.notice-host')).not.toContainText('Message accepted');
});

test('pending Chat submission cannot reappear after identity is cleared',async t=>{
  const gate=deferred();t.after(()=>gate.resolve());let posted=false;
  const {page}=await fixture(t,async r=>{
    if(r.path==='works/work-1/runs'&&r.method==='POST'){posted=true;await gate.promise;return{json:{run:{runId:'old-identity-run',sessionId:'session-1',state:1}}};}
  });
  await page.locator('#composer').fill('Private pending message');await button(page,'send-message').click();
  await expect.poll(()=>posted).toBe(true);await expect(page.locator('.message-submission.sending')).toBeVisible();
  await api(page,'adapter.clearIdentity();');gate.resolve();
  await expect.poll(()=>api(page,'return adapter.state.works.length')).toBe(0);
  await expect(page.locator('#app')).not.toContainText('Private pending message');
});

for(const action of ['cancel','resume'] as const)test(`D07 ${action} original Run has visible request and never resends the prompt`,async t=>{
  const gate=deferred();t.after(async()=>gate.resolve());
  const {page,requests}=await fixture(t,async r=>{
    if(r.path.endsWith('/cancel')){await gate.promise;return{json:{}};}
    if(r.path.endsWith('/events')){await gate.promise;return{body:'',headers:{'Content-Type':'application/x-ndjson'}};}
    if(r.path==='works/work-1/runs/run-original')return{json:{run:{runId:'run-original',sessionId:'session-1',state:2}}};
  });
  await api(page,`adapter.getWork('work-1').run={id:'run-original',sessionId:'session-1',status:'${action==='cancel'?'running':'interrupted'}',cursor:3,created:'',error:'Check the original Run'};`);await button(page,'focus-chat').click();await button(page,'restore-layout').click();
  const owner=button(page,action==='cancel'?'cancel-run':'resume-run');await owner.click();
  if(action==='cancel'){
    await expect(owner).toHaveAttribute('aria-busy','true');await expect(owner).toBeDisabled();await expect(owner).toHaveAccessibleName('Cancel run');await expect(owner).toHaveText('');
    await expect.poll(()=>requests.filter(r=>r.path.endsWith('/cancel')&&r.method==='POST').length).toBe(1);
  }else await expect(owner.locator('[role="status"]')).toContainText('Reconnecting Run');
  gate.resolve();
  if(action==='cancel'){
    await expect.poll(()=>api(page,"return adapter.getWork('work-1').run.cancellationRequested")).toBe(true);
    await expect(button(page,'cancel-run')).toBeDisabled();await expect(button(page,'cancel-run')).toHaveAttribute('aria-busy','true');assert.equal(await api(page,"return adapter.getWork('work-1').run.status"),'running');
    await expect(page.locator('.notice-host .notice-success')).toHaveCount(0);
  } else {
    await expect.poll(()=>requests.some(r=>r.method==='GET'&&r.path==='works/work-1/runs/run-original/events'&&new URLSearchParams(r.search).get('after')==='3')).toBe(true);
    await expect(owner.locator('[role="status"]')).toHaveCount(0);
    await expect(page.locator('[data-action-status]').filter({hasText:'Reconnected'})).toHaveCount(0);
    await expect(page.locator('.notice-host .notice-success')).toHaveCount(0);
  }
  assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,0);
});

for(const action of ['inspect','import','query','cleanup','export'] as const)test(`D17/D18 ${action} retains original transfer or acceptance identity through delayed response`,async t=>{
  const gate=deferred(),read=deferred();t.after(async()=>{gate.resolve();read.resolve();});let armed=false,accepted=false,id='transfer-original';
  const {page,requests}=await fixture(t,async r=>{
    if(r.path==='works'||r.path==='works/work-1'){if(accepted)await read.promise;const raw={id:'work-1',name:'Recovery Work',observedState:'stopped',desiredState:'stopped'};return{json:r.path==='works'?{works:[raw]}:raw};}
    if(r.path==='work-packages'&&r.method==='POST'){id=r.headers['x-piwork-transfer-id']!;await gate.promise;return{json:{transferId:id,summary:{sourceName:'actual inspected'}}};}
    if(r.path===`work-packages/${id}`){if(armed)await gate.promise;return{json:{transferId:id,phase:action==='query'?'accepted':'ready',transferred:4}};}
    if(r.path==='work-imports'||r.path==='works/work-1/exports'){await gate.promise;accepted=true;return{json:{operationId:'op-'+action,workId:'work-1',...(action==='export'?{snapshotId:'snapshot-original'}:{})}};}
    if(action==='export'&&r.path==='operations/op-export')return{json:{operationId:'op-export',workId:'work-1',type:'export_work',state:'running',result:{snapshotId:'snapshot-original'}}};
    if(action==='export'&&r.path==='work-snapshots/snapshot-original'){await read.promise;return{json:{snapshotId:'snapshot-original',workId:'work-1',operationId:'op-export',state:'preparing',size:null,digest:null,expiresAt:null}};}
  });
  await button(page,'back-works').click();
  if(action==='export'){await button(page,'work-menu').click();armed=true;await button(page,'export').click();}
  else if(action==='cleanup'){
    await api(page,`adapter.cleanupPending.set('${id}',{message:'Cleanup not confirmed',localSession:'local-session-csrf'})`);await button(page,'connection').click();await button(page,'close-modal').click();armed=true;await button(page,'retry-inspection-cleanup').click();
  }else{
    await button(page,'import').click();
    if(action==='inspect'){armed=true;await page.locator('#work-file-input').setInputFiles({name:'fixture.work',mimeType:'application/vnd.piwork.work-package',buffer:Buffer.from('byte')});}
    else{
      await api(page,`adapter.inspection={sourceName:'fixture'};adapter.inspectionTransfer='${id}';adapter.inspectionContext={id:'${id}',nonce:1,core:'http://core.test',localSession:'local-session-csrf',ready:true,anonymous:false,importState:'${action==='query'?'unknown':'unsubmitted'}'};`);
      await api(page,"adapter['emit']()");
      if(action==='import'){armed=true;await button(page,'confirm-import').click();}
      else armed=true;
    }
  }
  if(action==='export'){await expect(page.locator('#modal')).toContainText('Starting export');await expect(button(page,'prepare-export')).toHaveCount(0);}
  else if(action==='inspect'){
    const transfer=page.locator('#modal [data-pending-action~="work-file-input"]');
    await expect(transfer).toHaveAttribute('aria-busy','true');await expect(transfer.locator('.pending-dots')).toHaveCount(1);
    await expect(transfer).toContainText('Uploading the package');await expect(page.locator('#modal')).toContainText('0 B / 4 B');
    await expect(page.locator('#modal progress[aria-label="Transfer bytes"]')).toHaveAttribute('max','4');
    await expect(page.locator('#modal progress[aria-label="Transfer bytes"]')).toHaveAttribute('value','0');
    await expect.poll(()=>requests.filter(r=>r.path==='work-packages'&&r.method==='POST').length).toBe(1);
    assert.equal(await api(page,'return adapter.inspectionTransfer'),id);assert.equal(await api(page,'return adapter.inspectionContext.id'),id);
  }
  else if(action==='query'){
    // An unknown import keeps its identity and offers no second submission.
    await expect(page.locator('#modal')).toContainText('not confirmed');
    await expect(button(page,'confirm-import')).toHaveCount(0);
    await expect(page.locator('#modal [data-action="check-inspection-import"]')).toHaveCount(0);
    assert.equal(requests.filter(r=>r.path==='work-imports').length,0);
    gate.resolve();
  }
  else if(action==='import') await expect(button(page,'confirm-import').locator('[role="status"]')).toHaveCount(1);
  else await expect(button(page,'retry-inspection-cleanup').locator('[role="status"]')).toHaveCount(1);
  gate.resolve();
  if(action==='export'||action==='import'){
    if(action==='export') {
      // The accepted original ID is proved by its actual read, not diagnostic text in progress Details.
      await expect.poll(()=>requests.some(r=>r.method==='GET'&&r.path==='operations/op-export')).toBe(true);
      assert.equal(requests.filter(r=>r.method==='POST'&&r.path==='works/work-1/exports').length,1);
      await exportDetails(page);
      await expect(page.locator('#modal.export-panel')).toContainText('Recovery Work');
      await expect(page.locator('#modal.export-panel')).not.toContainText('op-export');
      await expect(page.locator('#modal.export-panel')).not.toContainText('snapshot-original');
    }
    else { await expect(page.locator('#modal .import-name-feedback')).toBeVisible(); assert.equal(await api(page,"return adapter.inspectionContext.operationId"),'op-import'); }
    assert.equal(requests.filter(r=>r.path==='work-imports'||r.path.endsWith('/exports')).length,1);read.resolve();
  }
  else if(action==='inspect'){
    await expect(page.locator('#modal')).toContainText('verified locally');await expect(page.locator('#modal [data-pending-action~="work-file-input"]')).toHaveCount(0);
    await expect(page.locator('.import-result')).toContainText('actual inspected');
    await expect(page.locator('#modal progress')).toHaveCount(0);
    assert.equal(await api(page,'return adapter.inspectionTransfer'),id);
    assert.equal(requests.filter(r=>r.path==='work-packages'&&r.method==='POST').length,1);
  }
});

test('DWUI-012 pending Service A permits unrelated B; closing and reopening details rejects A late modal callback',async t=>{
  const gate=deferred();t.after(async()=>gate.resolve());
  const {page,requests}=await fixture(t,async r=>{
    if(r.path.endsWith('/services'))return{json:{services:['a','b'].map(id=>({serviceId:id,name:'Tool '+id,enabled:false,observedState:'stopped',access:{ports:[]}}))}};
    if(r.path.includes('/logs'))return{json:{text:'snapshot',status:'collected'}};
    if(r.path==='works/work-1/services/a/start'){await gate.promise;return{json:{operationId:'op-a',workId:'work-1'}};}
    if(r.path==='works/work-1/services/b/start')return{json:{operationId:'op-b',workId:'work-1'}};
  });
  await button(page,'tab-Services').click();
  await button(page,'service-picker').click();
  await page.locator('[data-action="service-details"][data-id="a"]').click();
  await page.locator('[data-action="service-action"][data-control="start"]').click();

  await expect(page.locator('[data-action="service-action"][data-id="a"][data-control="start"] [role="status"]')).toContainText('service:a');
  await button(page,'close-modal').click();
  await button(page,'service-picker').click();
  await page.locator('[data-action="service-details"][data-id="b"]').click();

  gate.resolve();await expect(page.locator('#modal-title')).toHaveText('Tool b');await page.locator('[data-action="service-action"][data-control="start"]').click();await expect(page.locator('#modal .object-control-progress [data-action=operation][data-id="op-b"]')).toBeVisible();
  assert.equal(requests.filter(r=>r.path==='works/work-1/services/a/start').length,1);assert.equal(requests.filter(r=>r.path==='works/work-1/services/b/start').length,1);
});

test('W1 Service control stays locked across port changes while another Service remains usable', async t => {
  const gate = deferred(); t.after(async () => gate.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/services')) return { json: { services: ['a', 'b'].map(id => ({ serviceId: id, name: 'Tool ' + id, enabled: true, observedState: 'ready', access: { hostname: `${id}.w-one.work`, ports: [80, 8080].map(port => ({ port, url: `http://${id}.w-one.work:${port}`, name: String(port) })) } })) } };
    if (r.path.includes('/logs')) return { json: { text: 'logs', status: 'collected' } };
    if (r.path === 'service-entries') return { json: { entryId: 'entry', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'allowed' } };
    if (r.path === 'service-entries/entry') return { json: { embed: 'allowed' } };
    if (r.path === 'works/work-1/services/a/restart') { await gate.promise; return { json: { operationId: 'op-a', workId: 'work-1' } }; }
    if (r.path === 'works/work-1/services/b/restart') return { json: { operationId: 'op-b', workId: 'work-1' } };
  });
  const details = async (id: string) => { await button(page, 'service-picker').click();
  await page.locator(`[data-action="service-details"][data-id="${id}"]`).click();
  };

  await details('a'); await page.locator('[data-control="restart"]').click();
  await expect(page.locator('[data-action="service-action"][data-id="a"][data-control="restart"] [role="status"]')).toContainText('service:a');
  await button(page, 'close-modal').click(); await details('a'); await page.getByRole('combobox', { name: 'Web entry', exact: true }).selectOption('8080'); await button(page, 'close-modal').click(); await details('a');
  await expect(page.locator('[data-control="restart"]')).toBeDisabled();
  await page.locator('[data-control="restart"]').evaluate((el: HTMLButtonElement) => el.click());
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/a/restart').length, 1);
  await expect(page.locator('[data-action="service-action"][data-id="a"][data-control="restart"] [role="status"]')).toContainText('service:a');
  await button(page, 'close-modal').click(); await details('b');
  await expect(page.locator('[data-control="restart"]')).toBeEnabled(); await page.locator('[data-control="restart"]').click();
  await expect(page.locator('#modal .object-control-progress [data-action=operation][data-id="op-b"]')).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/b/restart').length, 1);
  assert.ok(requests.some(r => r.path === 'service-entries' && JSON.parse(r.body).port === 8080));
});

test('DWUI-OPREC-001 recovered Service controls stay with the confirmed Service and preserve the mounted application', async t => {
  const records = [
    { operationId: 'service-a-op', workId: 'work-1', serviceId: 'a', type: 'Service action' },
    { operationId: 'service-gone-op', workId: 'work-1', serviceId: 'gone', type: 'Service action' },
    { operationId: 'service-unknown-op', workId: 'work-1', type: 'Service action' },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: records } };
    if (r.path.startsWith('operations/')) {
      const id = r.path.split('/')[1]!;
      return { json: { operationId: id, workId: 'work-1', kind: id === 'service-gone-op' ? 'remove-service' : 'restart-service', state: id === 'service-gone-op' ? 'failed' : 'running' } };
    }
    if (r.path.endsWith('/services')) return { json: { services: ['a', 'b'].map(id => ({ serviceId: id, name: `Tool ${id}`, enabled: true, observedState: 'ready', access: { hostname: `${id}.example`, ports: [{ port: 80, url: `http://${id}.example:80`, name: 'web' }] } })) } };
    if (r.path.includes('/logs')) return { json: { text: 'safe log', status: 'collected' } };
    if (r.path === 'service-entries') return { json: { entryId: 'entry', origin: 'http://service.test', entryUrl: 'about:blank', embed: 'allowed' } };
    if (r.path === 'service-entries/entry') return { json: { embed: 'allowed' } };
  });
  await page.reload();
  await api(page, "await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))");
  await expect(page.locator('iframe')).toHaveCount(1);
  await page.locator('iframe').evaluate(frame => { (window as any).recoveryFrame = frame; });
  await button(page, 'service-picker').click();
  await expect(page.locator('#modal')).toContainText('The original Service has not been confirmed.');
  await expect(page.locator('#modal')).toContainText('The Service is no longer in the current list.');
  await page.locator('#modal [data-action="service-details"][data-id="a"]').click();
  await expect(page.locator('#modal .object-control-progress [data-id="service-a-op"]')).toBeVisible();
  await expect(page.locator('#modal [data-control="restart"]')).toBeDisabled();
  await page.locator('#modal [data-action="check-service-progress"]').click();
  await button(page, 'service-picker').click();
  await page.locator('#modal [data-action="service-details"][data-id="b"]').click();

  await expect(page.locator('#modal .object-control-progress')).toHaveCount(0);
  await expect(page.locator('#modal [data-control="restart"]')).toBeEnabled();
  assert.equal(await page.locator('iframe').evaluate(frame => frame === (window as any).recoveryFrame), true);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.includes('/services/')).length, 0);
});

test('W2 unrelated or unidentified Operations cannot unlock unknown Start; only original Work facts restore its admission', async t => {
  let state = 'stopped', wrongWork = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' || r.path === 'works/work-1') { const work = { id: wrongWork && r.path !== 'works' ? 'work-2' : 'work-1', name: 'Recovery Work', observedState: state, desiredState: state === 'ready' ? 'running' : 'stopped' }; return { json: r.path === 'works' ? { works: [work] } : work }; }
    if (r.path === 'works/work-1/start') return { abort: true };
    if (r.path === 'operations/other-work') return { json: { operationId: 'other-work', workId: 'work-2', type: 'start', state: 'succeeded' } };
    if (r.path === 'operations/same-work') return { json: { operationId: 'same-work', workId: 'work-1', type: 'start', state: 'succeeded' } };
    if (r.path === 'operations/no-work') return { json: { operationId: 'no-work', state: 'succeeded' } };
  });
  await button(page, 'start-work').click(); await expect(button(page, 'start-work')).toBeDisabled();
  for (const id of ['other-work', 'same-work', 'no-work']) {
    const result = await api(page, `try { await adapter.checkOperation(${JSON.stringify(id)}, true, 'work-1'); return 'checked'; } catch (error) { return error.message; }`);
    if (id === 'same-work') assert.equal(result, 'checked');
    else assert.match(result, /belongs to another Work/);
    await expect(button(page, 'start-work')).toBeDisabled();
    await button(page, 'start-work').evaluate((el: HTMLButtonElement) => el.click());
    assert.equal(requests.filter(r => r.path === 'works/work-1/start').length, 1);
  }
  await expect(button(page, 'start-work')).toBeDisabled();
  await button(page, 'start-work').evaluate((el: HTMLButtonElement) => el.click());
  assert.equal(requests.filter(r => r.path === 'works/work-1/start').length, 1);
  await button(page, 'work-menu').click(); await button(page, 'work-info').click();
  wrongWork = true; await button(page, 'check-work').click(); await expect(page.locator('.work-inspector')).toContainText('does not match the original Work');
  wrongWork = false; await button(page, 'check-work').click(); await expect(button(page, 'check-work')).toBeEnabled();
  await page.keyboard.press('Escape'); await expect(button(page, 'start-work')).toBeDisabled();
  state = 'ready'; await button(page, 'work-menu').click(); await button(page, 'work-info').click(); await button(page, 'check-work').click();
  await expect(button(page, 'check-work')).toHaveCount(0);
  await expect(page.locator('[data-action-status]').filter({ hasText: 'Previous result unknown; current object checked' })).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works/work-1/start').length, 1);
});

test('DWUI-012 readonly file callback after Core switch cannot reopen a file or expose its contents',async t=>{
  const gate=deferred();t.after(async()=>gate.resolve());
  const {page}=await fixture(t,async r=>{
    if(r.path.startsWith('/_desktop/files/')){if(r.method==='GET'){await gate.promise;return{body:'original private file'};}return{status:207,body:listing('original private file',mtime1)};}
  });
  await button(page,'tab-Files').click();await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(page.locator('.file-target-toolbar')).toContainText('note.txt');await expect(page.locator('.read-placeholder')).toHaveAttribute('aria-label','Reading note.txt…');
  await api(page,"await adapter.switchCore('http://new-core.test')");gate.resolve();await expect(page.getByRole('heading',{name:'Connect to your Core'})).toBeVisible();await expect(page.locator('#app')).not.toContainText('original private file');await expect(page.locator('#file-editor')).toHaveCount(0);
});

test('DWUI-011/012 a timed-out configuration read preserves focus, draft and local retry',async t=>{
  const gate=deferred();t.after(async()=>gate.resolve());let armed=false;
  const {page,requests}=await fixture(t,async r=>{if(armed&&r.path==='works/work-1/configuration'){await gate.promise;return{status:503,json:{message:'Configuration readback unavailable. '+ 'A bounded diagnostic detail. '.repeat(8)}};}});
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('draft retained while checking');await page.locator('#agents-editor').evaluate((input:HTMLTextAreaElement)=>input.setSelectionRange(3,9));
  armed=true;await button(page,'refresh-config').click();await page.locator('#agents-editor').focus();await page.locator('#agents-editor').evaluate((input:HTMLTextAreaElement)=>input.setSelectionRange(3,9));
  await expect(button(page,'refresh-config')).toHaveAttribute('aria-busy','true');await expect(button(page,'refresh-config').locator('[role="status"]')).toHaveCount(1);
  await expect(page.locator('.settings-page')).toContainText('The read timed out',{timeout:12000});await expect(page.locator('#agents-editor')).toBeFocused();assert.deepEqual(await page.locator('#agents-editor').evaluate((input:HTMLTextAreaElement)=>[input.selectionStart,input.selectionEnd]),[3,9]);
  const screenshots='/tmp/piwork-feedback-screens';await mkdir(screenshots,{recursive:true});
  for(const width of [1440,360]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:`${screenshots}/desktop-wait-${width}.png`,fullPage:true});}
  gate.resolve();await expect(page.locator('.settings-page')).not.toContainText('Configuration readback unavailable');await expect(page.locator('[data-action-status]').filter({hasText:'The read timed out'})).toHaveCount(1);await expect(page.locator('#agents-editor')).toHaveValue('draft retained while checking');
  armed=false;await button(page,'refresh-config').click();await expect(page.locator('.settings-page')).not.toContainText('The read timed out');await expect(page.locator('#agents-editor')).toHaveValue('draft retained while checking');assert.equal(requests.filter(r=>r.method==='PUT').length,0);
});

test('DWUI-016/017 Create and Stop during preparation converge in list and detail without reload', async t => {
  let created = false, observed = 'provisioning', desired = 'running', version = 1;
  let state = 'running';
  const work = () => ({ id: 'work-1', name: 'Recovery Work', observedState: observed, desiredState: desired, controlVersion: version });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' && r.method === 'POST') { created = true; return { json: { operationId: 'op-created', workId: 'work-1', localRecordSaved: false } }; }
    if (r.path === 'works') return { json: { works: created ? [work()] : [] } };
    if (r.path === 'works/work-1') return { json: work() };
    if (r.path === 'works/work-1/stop') { desired = 'stopped'; version++; return { json: { operationId: 'op-stop', workId: 'work-1' } }; }
    if (r.path.startsWith('operations/')) return { json: { operationId: r.path.split('/')[1], workId: 'work-1', kind: r.path.endsWith('op-stop') ? 'stop-work' : 'create-work', state } };
  }, true);
  await page.getByLabel('Account', { exact: true }).fill('owner'); await page.getByLabel('Password').fill('password'); await button(page, 'sign-in').click();
  await button(page, 'new-work').first().click(); await page.locator('#create-name').fill('Recovery Work'); await button(page, 'create-work').click();
  await expect(page.locator('#modal')).toContainText('op-created');
  await expect(page.locator('#modal')).toContainText('recovery after reload is not guaranteed');
  await button(page, 'close-modal').click(); await expect(page.locator('.work-row')).toContainText('Preparing');
  await page.locator('[data-action="open-work"]').first().click(); await expect(page.locator('.work-state')).toContainText('Preparing');
  await button(page, 'work-menu').click(); await button(page, 'stop-work').click(); await button(page, 'confirm-stop').click(); await expect(page.locator('#modal')).toContainText('op-stop'); await button(page, 'close-modal').click();
  await expect(page.locator('.work-header-status')).toHaveAttribute('aria-label', 'Observed: Stop accepted');
  await expect(page.locator('.work-header-status')).toHaveAttribute('title', 'Observed: Stop accepted');
  await expect(page.locator('.work-header-status .object-control-state')).toContainText('Stop Work');
  await expect(page.locator('.work-header-status .object-control-state .pending-dots')).toHaveCount(1);
  await expect(page.locator('.work-header-status .object-control-state .pending-dots')).toBeHidden();
  await expect(page.locator('.work-header-status .object-control-state')).toHaveAttribute('aria-busy', 'true');
  assert.equal(await button(page, 'start-work').count(), 0);
  observed = 'stopping';
  await api(page, "await adapter.refreshWorkStatus('work-1')");
  await expect(page.locator('.work-header-status')).toHaveAttribute('aria-label', 'Observed: Stopping');
  await expect(page.locator('.work-header-status')).toHaveAttribute('title', 'Observed: Stopping');
  await expect(page.locator('.work-header-status .object-control-state')).toContainText('Stop Work');
  observed = 'stopped'; state = 'succeeded'; await api(page, "await adapter.checkOperation('op-stop'); await adapter.listWorks(); await adapter.refreshWorkStatus('work-1')");
  await expect(page.getByRole('heading', { name: 'This Work is stopped' })).toBeVisible(); await expect(button(page, 'start-work')).toBeEnabled();
  await button(page, 'back-works').click(); await expect(page.locator('.work-row')).toContainText('Stopped');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'works').length, 1);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/stop')).length, 1);
});

test('DWUI-016/017 Start to Ready, terminal readback failure and retry preserve original ID and drafts', async t => {
  let observed = 'stopped', desired = 'stopped', accepted = false, terminal = false, fail = false;
  const raw = () => ({ id: 'work-1', name: 'Recovery Work', observedState: observed, desiredState: desired, controlVersion: accepted ? 2 : 1 });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/start') { accepted = true; desired = 'running'; return { json: { operationId: 'original-start', workId: 'work-1' } }; }
    if (r.path === 'operations/original-start') return { json: { operationId: 'original-start', workId: 'work-1', kind: 'start-work', state: terminal ? 'succeeded' : 'running' } };
    if (r.path === 'works' || r.path === 'works/work-1') return fail ? { status: 503, json: { message: 'Work readback unavailable' } } : { json: r.path === 'works' ? { works: [raw()] } : raw() };
  });
  await button(page, 'start-work').click(); await expect(page.locator('.object-control-state')).toContainText('Start Work'); await expect(page.locator('.object-control-progress')).toHaveCount(0); await expect(page.locator('#modal')).toHaveCount(0);
  observed = 'starting';
  await api(page, "await adapter.refreshWorkStatus('work-1')");
  await expect(page.locator('.work-header-status')).toHaveAttribute('aria-label', 'Observed: Starting');
  await expect(page.locator('.work-header-status')).toHaveAttribute('title', 'Observed: Starting');
  await expect(page.locator('.work-header-status .object-control-state')).toContainText('Start Work');
  terminal = true; fail = true; await api(page, "await adapter.checkOperation('original-start'); await adapter.refreshWorkStatus('work-1').catch(()=>{}); await adapter.listWorks().catch(()=>{})");
  assert.equal(await api(page, "return adapter.state.operations[0].state"), 'succeeded');
  await expect(page.locator('.work-state')).toContainText('Work readback unavailable');
  fail = false; observed = 'ready'; await api(page, "await adapter.refreshWorkStatus('work-1'); await adapter.listWorks()");
  await expect(page.locator('.work-header')).toContainText('Ready'); await expect(page.locator('#composer')).toBeVisible();
  await page.locator('#composer').fill('keep my task'); await api(page, "await adapter.refreshWorkStatus('work-1')"); await expect(page.locator('#composer')).toHaveValue('keep my task');
  await button(page, 'back-works').click();
  await expect(page.locator('.work-row')).toContainText('Ready');
  await expect(page.locator('.work-row')).not.toContainText('Start Work');
  assert.equal(await api(page, "return adapter.getOperation('original-start')?.id"), 'original-start');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/start')).length, 1);
});

test('DWUI-019 Files navigation leaves no Checked/ISO stack and Refresh confirmation expires', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.method !== 'PROPFIND') return;
    const path = r.path.includes('/files/apps') ? r.path.includes('/child') ? '' : 'apps/child/' : 'apps/';
    return { body: `<d:multistatus xmlns:d="DAV:">${path ? `<d:response><d:href>/_desktop/files/works/work-1/files/${path}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>` : ''}</d:multistatus>` };
  });
  await button(page, 'tab-Files').click(); await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await page.locator('[data-action="open-file"][data-path="/apps"]').click(); await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await page.locator('[data-action="open-file"][data-path="/apps/child"]').click(); await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await page.locator('[data-action="file-path"][data-path="/"]').click(); await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await button(page, 'refresh-files').click(); await expect(page.locator('[data-action-status]')).toHaveCount(0, { timeout: 4000 });
  await button(page, 'tab-Services').click(); await expect(page.locator('[data-action-status]')).toHaveCount(0);
  assert.doesNotMatch(await page.locator('#app').innerText(), /· Checked · \d{4}-|Not confirmed.*Checked/);
});

test('DWUI-017 hidden page stops metadata, visible resumes, user Pause survives Close and Back', async t => {
  const { page, requests } = await fixture(t, r => r.path === 'operations/original' ? { json: { operationId: 'original', workId: 'work-1', kind: 'start-work', state: 'running' } } : undefined);
  await api(page, "adapter.accepted({ operationId: 'original', workId: 'work-1' }, 'work-1', 'Start Work'); adapter.pauseOperation('original'); adapter.observePage('work-1', false)");
  const before = requests.length;
  await api(page, "await adapter.pollOperations()"); assert.equal(requests.length, before);
  await api(page, "adapter.observePage('work-1', true); await adapter.pollOperations()");
  assert.equal(requests.filter(r => r.path === 'operations/original').length, 0);
  await button(page, 'work-operations').click(); await expect(button(page, 'resume-operation')).toBeVisible();
  await button(page, 'close-modal').click(); await button(page, 'back-works').click();
  assert.equal(await api(page, "return adapter.operationPaused('original')"), true);
  await api(page, "adapter.resumeOperation('original'); await adapter.pollOperations()");
  assert.ok(requests.some(r => r.path === 'operations/original'));
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-018 reload recovers original Stop through canonical kind and reaches Stopped in list', async t => {
  let stopped = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'persisted-stop', workId: 'work-1', type: 'Work action' }] } };
    if (r.path === 'operations/persisted-stop') return { json: { operationId: 'persisted-stop', workId: 'work-1', kind: 'stop-work', state: stopped ? 'succeeded' : 'running' } };
    if (r.path === 'works' || r.path === 'works/work-1') { const raw = { id: 'work-1', name: 'Recovery Work', desiredState: 'stopped', observedState: stopped ? 'stopped' : 'stopping', controlVersion: 3 }; return { json: r.path === 'works' ? { works: [raw] } : raw }; }
  });
  await page.reload(); await expect(page.locator('.work-header')).toContainText('Stopping');
  await button(page, 'work-operations').click(); await expect(page.locator('#modal')).toContainText('persisted-stop'); await button(page, 'close-modal').click();
  await button(page, 'back-works').click(); await expect(page.locator('.work-row')).toContainText('Stopping');
  stopped = true; await expect(page.locator('.work-row')).toContainText('Stopped', { timeout: 10000 });
  await expect(page.locator('.work-row [data-action="start-work"]')).toBeEnabled();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-001 recovered Work control is available on its own row and checks only the original task', async t => {
  const raw = { id: 'work-1', name: 'Recovery Work', desiredState: 'stopped', observedState: 'stopping', controlVersion: 3 };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'original-stop', workId: 'work-1', type: 'Work action' }] } };
    if (r.path === 'operations/original-stop') return { json: { operationId: 'original-stop', workId: 'work-1', kind: 'stop-work', state: 'running' } };
    if (r.path === 'works' || r.path === 'works/work-1') return { json: r.path === 'works' ? { works: [raw] } : raw };
  });
  await api(page, "await adapter.checkOperation('original-stop')");
  await button(page, 'back-works').click();
  const row = page.locator('.work-row').filter({ hasText: 'Recovery Work' });
  // The row keeps one compact state; original details and the read-only check
  // are on demand from that Work's own menu.
  await expect(row.locator('.object-control-state')).toContainText('Stop Work');
  await expect(row.locator('.object-control-progress')).toHaveCount(0);
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await row.locator('[data-action="work-menu"]').click();
    await button(page, 'work-current-tasks').click();
    await expect(page.locator('#modal.inspector-drawer')).toHaveAttribute('aria-modal', 'false');
    await expect(page.locator('#modal [data-filter="current"]')).toHaveAttribute('aria-pressed', 'true');
    const historyBounds = await page.locator('#modal').boundingBox();
    assert.ok(historyBounds && Math.abs(historyBounds.x + historyBounds.width - width) < 2);
    await expect(async () => {
      await page.locator('#search').focus();
      await expect(page.locator('#search')).toBeFocused({ timeout: 500 });
    }).toPass();
    await expect(page.locator('#modal.inspector-drawer')).toBeVisible();
    await button(page, 'close-modal').click();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await row.locator('.work-name').click();
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await button(page, 'work-history').click();
    await expect(page.locator('#modal.inspector-drawer')).toHaveAttribute('aria-modal', 'false');
    await expect(page.locator('#modal [data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
    const bounds = await page.locator('#modal').boundingBox();
    assert.ok(bounds && Math.abs(bounds.x + bounds.width - width) < 2);
    if (width === 1440) {
      await button(page, 'close-modal').click();
      await button(page, 'work-menu').click();
      await button(page, 'work-info').click();
    }
  }
  await page.locator('#modal [data-action="operation"][data-id="original-stop"]').click();
  await button(page,'check-operation').click();
  assert.ok(requests.some(r => r.method === 'GET' && r.path === 'operations/original-stop'));
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('Work history late operation read cannot replace another Work panel', async t => {
  const gate = deferred(); t.after(async () => gate.resolve());
  let received = false, hold = false;
  const a = { id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: 'ready' };
  const b = { id: 'work-b', name: 'Other Work', desiredState: 'running', observedState: 'ready' };
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works') return { json: { works: [a, b] } };
    if (r.path === 'works/work-b') return { json: b };
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'late-history-a', workId: 'work-1', type: 'Work action' }] } };
    if (r.path === 'operations/late-history-a') {
      if (hold) {
        received = true;
        await gate.promise;
      }
      return { json: { operationId: 'late-history-a', workId: 'work-1', kind: 'start-work', state: 'failed', error: { message: hold ? 'Old Work receipt' : 'Initial result' } } };
    }
  });
  await api(page, "await adapter.checkOperation('late-history-a')");
  hold = true;
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'work-history').click();
  await page.locator('#modal [data-action=operation][data-id=late-history-a]').click();
  await button(page, 'check-operation').click();
  await expect.poll(() => received).toBe(true);
  await button(page, 'back-works').click();
  await page.locator('.work-name[data-id="work-b"]').click();
  await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
  const response = page.waitForResponse(r => r.url().endsWith('/operations/late-history-a'));
  gate.resolve();
  await response;
  await expect.poll(() => api(page, "return JSON.stringify(adapter.getOperation('late-history-a'))")).toContain('Old Work receipt');
  assert.ok(requests.filter(r => r.path === 'operations/late-history-a').length >= 2);
  await expect(page.getByRole('heading', { name: 'Other Work', exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Old Work receipt');
  assert.equal(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length, 0);
});

test('DWUI-OPREC-001 a converged successful Work task leaves the row while its original details remain reachable', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'finished-start', workId: 'work-1', type: 'Work action' }] } };
    if (r.path === 'operations/finished-start') return { json: { operationId: 'finished-start', workId: 'work-1', kind: 'start-work', state: 'succeeded' } };
  });
  await api(page, "await adapter.checkOperation('finished-start'); await adapter.refreshWorkStatus('work-1'); await adapter.listWorks()");
  await button(page, 'back-works').click();
  await expect(page.locator('.work-row .object-control-progress')).toHaveCount(0);
  await expect(page.locator('.work-row .object-control-state')).toHaveCount(0);
  await workTasks(page);
  await page.locator('[data-action="operation"][data-id="finished-start"]').click();
  await page.locator('.operation-technical > summary').click(); await expect(page.locator('.operation-technical')).toContainText('finished-start');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-001 a newer Stop replaces the older Start in the Work progress area', async t => {
  const stopped = { id: 'work-1', name: 'Recovery Work', desiredState: 'stopped', observedState: 'stopped', controlVersion: 1 };
  const { page } = await fixture(t, r => {
    if (r.path === 'works' || r.path === 'works/work-1') return { json: r.path === 'works' ? { works: [stopped] } : stopped };
    if (r.path === 'works/work-1/start') return { json: { operationId: 'old-start', workId: 'work-1' } };
    if (r.path === 'works/work-1/stop') return { json: { operationId: 'new-stop', workId: 'work-1' } };
  });
  await button(page, 'back-works').click(); await button(page, 'start-work').click();
  await api(page, "await adapter.lifecycle('work-1', 'stop')");
  // One task shows one state in the row's existing status slot; the original
  // Operation details and the read-only check stay in that Work's own menu.
  const progress = page.locator('.work-row .object-control-state');
  await expect(progress).toContainText('Stop Work');
  await expect(page.locator('.work-row .object-control-progress')).toHaveCount(0);
  await page.locator('.work-row').filter({ hasText: 'Recovery Work' }).locator('[data-action="work-menu"]').click();
  await button(page,'work-current-tasks').click();
  await expect(page.locator('#modal')).toContainText('Stop Work');
  await expect(page.locator('#modal [data-id="new-stop"]')).toBeVisible();
  // The superseded Start is not the current target, so the menu does not present
  // it as the Work's outstanding task; its original result stays queryable.
  await expect(page.locator('#modal .operation-list [data-id="new-stop"]')).toHaveCount(1);
});

test('DWUI-OPREC-002 orphaned imports and deletions remain reachable after reload, search and an empty list', async t => {
  let empty = false;
  const records = [
    { operationId: 'import-original', workId: 'work-import', type: 'Import Work' },
    { operationId: 'delete-original', workId: 'work-deleted', type: 'Work action' },
    ...['2', '3', '4'].map(id => ({ operationId: `import-${id}`, workId: `work-import-${id}`, type: 'Import Work' })),
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: records } };
    if (r.path.startsWith('operations/')) {
      const id = r.path.split('/')[1]!;
      const record = records.find(item => item.operationId === id)!;
      return { json: { operationId: id, workId: record.workId, kind: id === 'delete-original' ? 'delete-work' : 'import-work', state: id === 'delete-original' ? 'failed' : 'running', ...(id === 'delete-original' ? { error: { message: 'Cleanup failed safely' } } : {}) } };
    }
    if (r.path === 'works') return { json: { works: empty ? [] : [{ id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' }] } };
  });
  await button(page, 'back-works').click();
  await api(page, "await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))");
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="import-original"]')).toContainText('Import Work');
  await expect(page.locator('.recovery-task[data-operation-id="import-original"]')).toContainText('Task 1');
  await expect(page.locator('.recovery-task[data-operation-id="delete-original"]')).toContainText('Cleanup failed safely');
  await expect(page.locator('.recovery-tasks > details')).toContainText('Show 2 more tasks');
  // The helper already expanded the tail; a second toggle would collapse it.
  await expect(page.locator('.recovery-task[data-operation-id="import-4"]')).toBeVisible();
  await expect(page.locator('.recovery-task[data-operation-id="import-4"]')).toContainText('Task 5');
  await page.locator('#search').fill('not-a-match');
  await expect(page.locator('.recovery-task[data-operation-id="import-original"]')).toBeVisible();
  empty = true; await api(page, 'await adapter.listWorks()');
  await expect(page.locator('.recovery-task[data-operation-id="delete-original"]')).toBeVisible();
  await page.reload();
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="import-original"]')).toBeVisible();
  await page.locator('.recovery-task[data-operation-id="import-original"] [data-action="check-task-operation"]').click();
  await page.locator('.recovery-task[data-operation-id="import-original"] [data-action="operation"]').click();
  await expect(page.locator('#modal')).toContainText('Import Work');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-002 an accepted Create remains on Works when its object cannot be read', async t => {
  let listFails = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' && listFails) return { status: 503, json: { message: 'List unavailable' } };
    if (r.path === 'operations/create-original') return { json: { operationId: 'create-original', workId: 'work-new', kind: 'create-work', state: 'running' } };
    if (r.path === 'works/work-new') return { status: 503, json: { message: 'Work unavailable' } };
  });
  await button(page, 'back-works').click();
  await api(page, "adapter.accepted({ operationId: 'create-original', workId: 'work-new' }, '', 'Create Work'); await adapter.checkOperation('create-original')");
  listFails = true; await api(page, 'await adapter.listWorks().catch(() => {})');
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="create-original"]')).toContainText('Create Work');
  await expect(page.locator('.works-error-cause, .feedback').filter({ hasText: 'List unavailable' }).first()).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-002 reload restores original tasks while the first Work list is delayed or fails', async t => {
  let listFails = false;
  const gate = deferred(); t.after(async () => gate.resolve());
  const records = [
    { operationId: 'reload-create', workId: 'work-new', type: 'Create Work', kind: 'create-work' },
    { operationId: 'reload-import', workId: 'work-import', type: 'Import Work', kind: 'import-work' },
    { operationId: 'reload-delete', workId: 'work-deleted', type: 'Work action', kind: 'delete-work' },
  ];
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'known-operations') return { json: { operations: records } };
    const task = records.find(item => r.path === `operations/${item.operationId}`);
    if (task) return { json: { operationId: task.operationId, workId: task.workId, kind: task.kind, state: 'running' } };
    if (r.path === 'works' && listFails) { await gate.promise; return { status: 503, json: { message: 'List unavailable' } }; }
  });
  await button(page, 'back-works').click();
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="reload-import"]')).toBeVisible();
  const previousReads = requests.filter(r => r.path === 'known-operations').length;
  listFails = true; await page.reload();
  await expect.poll(() => requests.filter(r => r.path === 'known-operations').length).toBeGreaterThan(previousReads);
  await openWorksTasks(page);
  for (const task of records) await expect(page.locator(`.recovery-task[data-operation-id="${task.operationId}"]`)).toBeVisible();
  gate.resolve(); await expect(page.locator('.works-error-cause')).toBeVisible();
  for (const task of records) await expect(page.locator(`.recovery-task[data-operation-id="${task.operationId}"]`)).toBeVisible();
  await page.locator('.recovery-task[data-operation-id="reload-import"] [data-action="operation"]').click();
  await expect(page.locator('#modal')).toContainText('Import Work');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-002 a confirmed created Work takes over its original task from the temporary hint', async t => {
  let published = false;
  const existing = { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
  const created = { id: 'work-new', name: 'New Work', observedState: 'starting', desiredState: 'running' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: published ? [existing, created] : [existing] } };
    if (r.path === 'operations/create-original') return { json: { operationId: 'create-original', workId: 'work-new', kind: 'create-work', state: 'running' } };
  });
  await button(page, 'back-works').click();
  await api(page, "adapter.accepted({ operationId: 'create-original', workId: 'work-new' }, '', 'Create Work'); await adapter.checkOperation('create-original')");
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-operation-id="create-original"]')).toBeVisible();
  published = true; await api(page, 'await adapter.listWorks()');
  await expect(page.locator('.recovery-task[data-operation-id="create-original"]')).toHaveCount(0);
  // The created Work takes the task over in its own status slot; the original
  // Operation ID stays reachable from that Work's menu.
  // The task left the temporary list even while the disclosure stays open.
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  const created_row = page.locator('.work-row').filter({ hasText: 'New Work' });
  await expect(created_row.locator('.object-control-state')).toContainText('Create Work');
  await created_row.locator('[data-action="work-menu"]').click();
  await button(page,'work-current-tasks').click();
  await expect(page.locator('#modal [data-action="operation"][data-id="create-original"]')).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

for (const suspended of [false, true]) test(`DWUI-OPREC-002 an unknown Import recovers acceptance with dialog observation ${suspended ? 'paused' : 'active'}`, async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'work-packages/transfer-original') return { json: { transferId: 'transfer-original', phase: 'accepted', operationId: 'import-recovered', workId: 'work-import', name: 'Imported name', localRecordSaved: true } };
    if (r.path === 'operations/import-recovered') return { json: { operationId: 'import-recovered', workId: 'work-import', kind: 'import-work', state: 'running' } };
  });
  await button(page, 'back-works').click();
  await api(page, "adapter.inspectionTransfer='transfer-original'; adapter.inspectionContext={id:'transfer-original',nonce:1,core:'http://core.test',localSession:'local-session-csrf',ready:true,anonymous:false,importState:'unknown'}; adapter.emit()");
  if (suspended) await api(page, 'adapter.suspendImportObservation()');
  await openWorksTasks(page);
  await expect(page.locator('.recovery-task[data-transfer-id="transfer-original"]')).toContainText('Result unknown');
  await page.locator('.recovery-task[data-transfer-id="transfer-original"] [data-action="check-inspection-import"]').click();
  await expect(page.locator('.recovery-task[data-operation-id="import-recovered"]')).toContainText('Imported name');
  assert.equal(await api(page, "return adapter.inspectionContext.operationId"), 'import-recovered');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === 'work-imports').length, 0);
});

test('DWUI-OPREC-002 New Work has no manual original-ID recovery entry', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await setNarrowViewport(page, 360, 900);
  await openSidebar(page); await button(page, 'back-works').click(); await closeSidebarOnNarrow(page); await button(page, 'new-work').click();
  await expect(page.locator('#operation-query,.original-task-lookup')).toHaveCount(0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-001 a previous snapshot is found only within the original Work', async t => {
  const bytes = Buffer.from('old!');
  let transferId = '';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'work-snapshots/snapshot-other') return { json: { snapshotId: 'snapshot-other', workId: 'work-other', operationId: 'op-other', state: 'succeeded', size: 4, digest: 'hash', expiresAt: '2099-01-01T00:00:00Z' } };
    if (r.path === 'work-snapshots/snapshot-original') return { json: { snapshotId: 'snapshot-original', workId: 'work-1', operationId: 'op-original', state: 'succeeded', size: 4, digest: 'hash', expiresAt: '2099-01-01T00:00:00Z' } };
    if (r.path === 'operations/op-original') return { json: { operationId: 'op-original', workId: 'work-1', kind: 'export-work', state: 'succeeded', result: { snapshotId: 'snapshot-original' } } };
    if (r.path === 'work-snapshots/snapshot-original/downloads' && r.method === 'POST') {
      transferId = r.headers['x-piwork-transfer-id']!;
      return { json: { transferId, workId: 'work-1', snapshotId: 'snapshot-original', size: 4, digest: 'hash', ready: true } };
    }
    if (transferId && r.path === `downloads/${transferId}`) return { json: { transferId, workId: 'work-1', snapshotId: 'snapshot-original', size: 4, digest: 'hash', ready: true, kind: 'download', phase: 'ready', transferred: 4, total: 4 } };
    if (transferId && r.path === `downloads/${transferId}/content`) return { body: bytes, headers: { 'content-type': 'application/vnd.piwork.work-package', 'content-disposition': 'attachment; filename="original.work"' } };
  });
  await button(page, 'work-menu').click(); await button(page, 'work-info').click();
  await button(page, 'find-previous-export').click();
  await expect(page.locator('#modal.export-recovery-panel')).toHaveAttribute('aria-modal', 'false');
  await expect(page.locator('.export-recovery-intro')).toBeVisible();
  await expect(page.locator('#snapshot-query')).toBeVisible();

  await page.locator('#snapshot-query').fill('snapshot-other'); await button(page, 'lookup-snapshot').click();
  await expect(page.locator('#modal')).toContainText('does not match');
  assert.equal(await api(page, "return !!adapter.getSnapshot('snapshot-other')"), false);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  await page.locator('#snapshot-query').fill('snapshot-original'); await button(page, 'lookup-snapshot').click();
  await expect(page.locator('.export-recovery')).toBeVisible();
  const lookupBox = await page.locator('#snapshot-query').boundingBox(), factsBox = await page.locator('.export-recovery-facts').boundingBox();
  assert.ok(lookupBox && factsBox && lookupBox.y < factsBox.y, 'snapshot lookup stays before the recovered facts');
  await expect(page.locator('.export-recovery-heading')).toHaveText('Work package');
  const facts = page.locator('.export-snapshot');
  await expect(facts).toContainText('snapshot-original');
  await expect(facts).toContainText('op-original');
  await expect(facts).toContainText('verified');
  await expect(facts).toContainText('4');
  await expect(facts).toContainText('2099-01-01T00:00:00Z');
  await expect(page.locator('[data-action=download-work]')).toHaveAttribute('data-id', 'snapshot-original');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/exports')).length, 0);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);

  const completed = page.waitForEvent('download');
  await button(page, 'download-work').click();
  assert.deepEqual(await readFile((await (await completed).path())!), bytes);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/exports')).length, 0);
  assert.deepEqual(requests.filter(r => r.method === 'POST').map(r => r.path), ['work-snapshots/snapshot-original/downloads']);
});

test('DWUI-016 create validation retains field and execution failure offers Retry only for running goal', async t => {
  let failed = false, stoppedGoal = false;
  const { page } = await fixture(t, r => {
    if (r.path === 'works' && r.method === 'POST') return { status: 400, json: { message: 'Image is unavailable. Choose a supported image.' } };
    if (r.path === 'works/work-1' && failed) return { json: { id: 'work-1', name: 'Recovery Work', observedState: 'failed', desiredState: stoppedGoal ? 'stopped' : 'running', controlVersion: stoppedGoal ? 3 : 2, lastError: { message: 'readiness failure' } } };
  });
  await button(page, 'back-works').click(); await button(page, 'new-work').first().click(); await page.locator('#create-name').fill('Do not lose this name'); await button(page, 'create-work').click();
  await expect(page.locator('#modal')).toContainText('Image is unavailable'); await expect(page.locator('#create-name')).toHaveValue('Do not lose this name'); await expect(button(page, 'create-work')).toBeEnabled();
  await button(page, 'close-modal').click(); await page.locator('[data-action="open-work"]').first().click();
  await expect(page.locator('#composer')).toBeVisible(); failed = true; await api(page, "await adapter.refreshWorkStatus('work-1')");
  await expect(page.locator('.work-state')).toContainText('readiness failure'); await expect(button(page, 'start-work')).toHaveText('Retry Work');
  stoppedGoal = true; await api(page, "await adapter.refreshWorkStatus('work-1')");
  await expect(button(page, 'check-work').first()).toBeEnabled(); assert.equal(await button(page, 'start-work').count(), 0);
});

test('DWUI-016 accepted Stop also prevents Apply while saved settings and editor remain available', async t => {
  let stoppedGoal = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/stop') { stoppedGoal = true; return { json: { operationId: 'stop-settings', workId: 'work-1' } }; }
    if (r.path === 'works/work-1' && stoppedGoal) return { json: { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'stopped' } };
    if (r.path === 'works/work-1/configuration') return { json: { desired: { skills: [], packages: [], agentsMd: 'saved instructions', mcp: { servers: [] } }, active: { skills: [], packages: [], agentsMd: '', mcp: { servers: [] } }, pendingApply: true, runtime: { state: 'ready' } } };
  });
  await openWorkSettings(page);
  await expect(button(page, 'apply-config')).toBeEnabled();
  await api(page, "await adapter.lifecycle('work-1', 'stop')"); await expect(button(page, 'apply-config')).toBeDisabled();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click(); await page.locator('#agents-editor').fill('settings preserved after accepted Stop');
  await expect(button(page, 'save-config').last()).toBeEnabled();
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply') && r.method === 'POST').length, 0);
});

test('DWUI-OPREC-001 Apply and Package recovery stay in Settings and preserve a draft on readback failure', async t => {
  let applyState = 'running', configFails = false;
  const records = [
    { operationId: 'original-apply', workId: 'work-1', type: 'Apply Work configuration' },
    { operationId: 'original-package', workId: 'work-1', type: 'Pi Package action' },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: records } };
    if (r.path === 'operations/original-apply') return { json: { operationId: 'original-apply', workId: 'work-1', kind: 'apply-work-configuration', state: applyState } };
    if (r.path === 'operations/original-package') return { json: { operationId: 'original-package', workId: 'work-1', kind: 'pi-package-install', state: 'failed', error: { message: 'Package preparation failed' } } };
    if (r.path === 'works/work-1/configuration') return configFails ? { status: 503, json: { message: 'Configuration read unavailable' } } : { json: { desired: { skills: [], packages: [], agentsMd: 'saved', mcp: { servers: [] } }, active: { skills: [], packages: [], agentsMd: '', mcp: { servers: [] } }, pendingApply: true, runtime: { state: 'ready' } } };
  });
  await api(page, "await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))");
  await openWorkSettings(page);
  await expect(page.locator('.configuration-state')).toContainText('Applying');
  await expect(page.locator('.configuration-state [data-action="operation"][data-id="original-apply"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  await expect(page.locator('.settings-task[data-operation-id="original-package"]')).toContainText('Package preparation failed');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('Keep my newer draft');
  applyState = 'succeeded'; configFails = true;
  await page.locator('.configuration-state [data-action="check-task-operation"][data-id="original-apply"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('Keep my newer draft');
  await expect(page.locator('.settings-page')).toContainText('Configuration read unavailable');
  assert.equal(await api(page, "return adapter.getOperation('original-apply').state"), 'succeeded');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-001 a new Apply remains in Settings after acceptance', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration') return { json: { desired: { skills: [], packages: [], agentsMd: 'saved', mcp: { servers: [] } }, active: { skills: [], packages: [], agentsMd: '', mcp: { servers: [] } }, pendingApply: true, runtime: { state: 'ready' } } };
    if (r.path === 'works/work-1/configuration/apply') return { json: { operationId: 'apply-new', workId: 'work-1' } };
    if (r.path === 'operations/apply-new') return { json: { operationId: 'apply-new', workId: 'work-1', kind: 'apply-work-configuration', state: 'running' } };
  });
  await openWorkSettings(page);
  await button(page, 'apply-config').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.configuration-state')).toContainText('Applying');
  await expect(page.locator('.configuration-state [data-action="operation"][data-id="apply-new"]')).toBeVisible();
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/configuration/apply')).length, 1);
});

test('DWUI-OPREC-001 an unsaved Apply record explains reload limits and retains its original details', async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration') return { json: { desired: { skills: [], packages: [], agentsMd: 'saved', mcp: { servers: [] } }, active: {}, pendingApply: true, runtime: { state: 'ready' } } };
    if (r.path === 'works/work-1/configuration/apply') return { json: { operationId: 'unsaved-apply', workId: 'work-1', localRecordSaved: false } };
    if (r.path === 'operations/unsaved-apply') return { json: { operationId: 'unsaved-apply', workId: 'work-1', kind: 'apply-work-configuration', state: 'running' } };
  });
  await openWorkSettings(page);
  await button(page, 'apply-config').click();
  await expect(page.locator('.settings-page')).toContainText('The record was not saved');
  await page.locator('.settings-page [data-action="operation"][data-id="unsaved-apply"]').click();
  await expect(page.locator('#modal')).toContainText('recovery after reload is not guaranteed');
  await page.locator('.operation-technical > summary').click(); await expect(page.locator('.operation-technical')).toContainText('unsaved-apply');
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/configuration/apply')).length, 1);
});

test('DWUI-OPREC-003 failure details present recorded facts, escape text and copy the full folded ID', async t => {
  const id = `op-${'long-identifier-'.repeat(12)}end`;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: id, workId: 'new-work', type: 'Create Work' }] } };
    if (r.path === `operations/${id}`) return { json: { operationId: id, workId: 'new-work', kind: 'create-work', state: 'failed', correlationId: 'corr-123', error: { code: 'AGENT_EXITED', stage: 'readiness', message: 'Agent <img src=x onerror=alert(1)> exited', remediation: 'Check the runtime', retryable: false, exitCode: 0, secret: 'not-for-display' }, diagnostics: { stages: [{ component: 'agent', stage: 'readiness', outcome: 'failed', message: 'Recorded <script>stage</script>' }], rollback: { state: 'failed', error: { code: 'ROLLBACK_FAILED', stage: 'rollback', message: 'Rollback failed', remediation: 'Check recovery' } }, diagnosticCollection: { state: 'unavailable', code: 'DIAGNOSTIC_COLLECTION_FAILED' } } } };
  });
  await api(page, `await adapter.checkOperation(${JSON.stringify(id)})`);
  await button(page, 'back-works').click(); await openWorksTasks(page); await page.locator('.recovery-task [data-action="operation"]').click();
  const dialog = page.locator('#modal'), technical = dialog.locator('.operation-technical');
  await expect(dialog).toContainText('Agent <img src=x onerror=alert(1)> exited');
  await expect(dialog).toContainText('Check the runtime');
  await expect(dialog).toContainText('A more specific cause was not recorded');
  await expect(dialog.locator('img, script')).toHaveCount(0);
  await expect(technical).not.toHaveAttribute('open');
  await expect(technical.locator('code').filter({ hasText: id })).toBeHidden();
  await technical.locator('summary').click();
  await expect(technical).toContainText('AGENT_EXITED'); await expect(technical).toContainText('readiness');
  await expect(technical).toContainText('corr-123'); await expect(technical).toContainText('Recorded <script>stage</script>');
  await expect(technical).toContainText('ROLLBACK_FAILED'); await expect(technical).toContainText('Check recovery'); await expect(technical).toContainText('DIAGNOSTIC_COLLECTION_FAILED');
  await expect(technical).not.toContainText('not-for-display');
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value: string) => { (window as any).copiedOperationId = value; } } }); });
  await technical.getByRole('button', { name: 'Copy Operation ID' }).click();
  assert.equal(await page.evaluate(() => (window as any).copiedOperationId), id);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-OPREC-003 missing or partial failure evidence never invents an underlying cause', async t => {
  const records = ['missing', 'generic'];
  const { page } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: records.map(id => ({ operationId: id, workId: `work-${id}`, type: 'Import Work' })) } };
    if (records.some(id => r.path === `operations/${id}`)) {
      const id = r.path.split('/')[1]!;
      return { json: { operationId: id, workId: `work-${id}`, kind: 'import-work', state: 'failed', error: id === 'generic' ? { code: 'WORK_OPERATION_FAILED', stage: 'create', message: 'The Work operation failed.' } : { message: {}, remediation: ['invalid'] } } };
    }
  });
  await api(page, 'await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))'); await button(page, 'back-works').click();
  await openWorksTasks(page);
  for (const id of records) {
    await openWorksTasks(page);
    await page.locator(`.recovery-task[data-operation-id="${id}"] [data-action="operation"]`).click();
    await expect(page.locator('#modal')).toContainText('A more specific cause was not recorded');
    await expect(page.locator('#modal')).not.toContainText('[object Object]');
    await expect(page.locator('#modal')).not.toContainText('credential conflict');
    await expect(page.locator('#modal [data-action="operation-service-logs"]')).toHaveCount(0);
    await button(page, 'close-modal').click();
  }
});

test('DWUI-OPREC-003 generic failure codes do not masquerade as an underlying cause', async t => {
  const records = [
    { id: 'mcp-symptom', code: 'MCP_INITIALIZATION_FAILED', message: 'A required Work MCP server could not be initialized.', expected: 'A more specific cause was not recorded' },
    { id: 'package-symptom', code: 'PACKAGE_LOAD_FAILED', message: 'A selected package could not be loaded.', expected: 'A more specific cause was not recorded' },
    { id: 'service-symptom', code: 'SERVICE_STATE_UNCONFIRMED', message: 'The service container state is not confirmed.', expected: 'A more specific cause was not recorded' },
    { id: 'future-code', code: 'FUTURE_FAILURE', message: 'A future failure was reported.', expected: 'The underlying cause has not been confirmed' },
    { id: 'specific-cause', code: 'WORK_BUSY', message: 'The Work has an active Run.', expected: '' },
  ];
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: records.map(item => ({ operationId: item.id, workId: `work-${item.id}`, type: 'Create Work' })) } };
    const item = records.find(entry => r.path === `operations/${entry.id}`);
    if (item) return { json: { operationId: item.id, workId: `work-${item.id}`, kind: 'create-work', state: 'failed', error: { code: item.code, stage: 'runtime-prepare', message: item.message } } };
  });
  await api(page, 'await Promise.all(adapter.state.operations.map(op => adapter.checkOperation(op.id)))');
  await button(page, 'back-works').click();
  await openWorksTasks(page);
  await page.locator('.recovery-tasks > details > summary').click();
  for (const item of records) {
    await openWorksTasks(page);
    await page.locator(`.recovery-task[data-operation-id="${item.id}"] [data-action="operation"]`).click();
    const dialog = page.locator('#modal'); await expect(dialog).toContainText(item.message);
    if (item.expected) await expect(dialog).toContainText(item.expected);
    else { await expect(dialog).not.toContainText('A more specific cause was not recorded'); await expect(dialog).not.toContainText('The underlying cause has not been confirmed'); }
    await button(page, 'close-modal').click();
  }
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

for (const source of ['service', 'apply'] as const) test(`DWUI-OPREC-003 ${source} diagnostic Service log link stays scoped and shows denied access`, async t => {
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'service-failed', workId: 'work-1', ...(source === 'service' ? { serviceId: 'svc-a' } : {}), type: source === 'service' ? 'Service action' : 'Apply Work configuration' }] } };
    if (r.path === 'operations/service-failed') return { json: { operationId: 'service-failed', workId: 'work-1', ...(source === 'service' ? { serviceId: 'svc-a' } : {}), kind: source === 'service' ? 'restart-service' : 'apply-work-configuration', state: 'failed', error: { code: 'SERVICE_START_FAILED', serviceId: 'svc-a', message: 'Service failed' } } };
    if (r.path === 'works/work-1/services') return { json: { services: [{ serviceId: 'svc-a', name: 'Service A', enabled: true, observedState: 'failed' }, { serviceId: 'svc-b', name: 'Service B', enabled: true, observedState: 'ready' }] } };
    if (r.path === 'works/work-1/services/svc-a/logs') return { status: 403, json: { message: 'Logs access denied' } };
  });
  await api(page, "await adapter.checkOperation('service-failed')");
  if (source === 'service') {
    await button(page, 'tab-Services').click();
    await button(page, 'service-picker').click();

    await page.locator('#modal [data-action="service-details"][data-id="svc-a"]').click();
    await page.locator('#modal [data-action="operation"][data-id="service-failed"]').click();
  } else {
    await openWorkSettings(page);
    await page.locator('.settings-page [data-action="operation"][data-id="service-failed"]').click();
  }
  await expect(button(page, 'operation-service-logs')).toBeVisible();
  await button(page, 'operation-service-logs').click();
  await expect(page.locator('#modal')).toContainText('Logs access denied');
  assert.ok(requests.some(r => r.method === 'GET' && r.path === 'works/work-1/services/svc-a/logs'));
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/svc-b/logs').length, 0);
  assert.equal(requests.filter(r => r.method === 'POST' && !r.path.endsWith('/configuration/editor/read')).length, 0);
});

for (const width of [360, 1440]) test(`DWUI-OPREC-004 task recovery remains usable at ${width}px with reduced motion and long values`, async t => {
  const id = `op-${'long-id-'.repeat(26)}`;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: id, workId: '', type: 'Import Work' }] } };
    if (r.path === `operations/${id}`) return { json: { operationId: id, workId: '', kind: 'import-work', state: 'failed', error: { message: 'A long task needs attention' } } };
  });
  if (width === 360) await setNarrowViewport(page, width, 900); else await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ reducedMotion: 'reduce' });
  await api(page, `await adapter.checkOperation(${JSON.stringify(id)}); adapter.getOperation(${JSON.stringify(id)}).importName='long-name-'.repeat(25); adapter.emit()`); await openSidebar(page); await button(page, 'back-works').click(); await closeSidebarOnNarrow(page);
  await openWorksTasks(page);
  const task = page.locator('.recovery-task').first(); await expect(task).toContainText('A long task needs attention');
  await expect(page.locator('.desktop-sidebar-head strong')).toHaveText('Piwork');
  assert.equal(await page.evaluate(async () => { const img = new Image(); img.src = '/desktop/piwork-logo.svg'; await img.decode(); return img.naturalWidth > 0; }), true);
  if (process.env.PIWORK_TEST_SCREENSHOT_DIR) { await mkdir(process.env.PIWORK_TEST_SCREENSHOT_DIR, { recursive: true }); await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/recovery-list-${width}.png`, fullPage: true }); }
  const details = task.locator('[data-action="operation"]'); await page.keyboard.press('Tab'); await details.focus();
  await expect(details).toBeFocused();
  assert.ok(await details.evaluate(el => parseFloat(getComputedStyle(el).outlineWidth)) >= 2);
  await page.keyboard.press('Enter'); await expect(page.locator('#modal')).toBeVisible();
  await page.locator('.operation-technical > summary').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('.operation-technical code').filter({ hasText: id })).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.PIWORK_TEST_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/recovery-details-${width}.png`, fullPage: true });
  await page.keyboard.press('Escape'); await expect(page.locator('#modal')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('DWUI-017 closed Start details still recover Ready and original details without reload or replay', async t => {
  let accepted = false, offline = false;
  const fact = () => ({ id: 'work-1', name: 'Recovery Work', desiredState: accepted ? 'running' : 'stopped', observedState: accepted ? 'ready' : 'stopped', controlVersion: accepted ? 2 : 1 });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/start') { accepted = true; offline = true; return { json: { operationId: 'cleared-start', workId: 'work-1' } }; }
    if (r.path === 'operations/cleared-start') return { json: { operationId: 'cleared-start', workId: 'work-1', kind: 'start-work', state: 'succeeded' } };
    if (r.path === 'known-operations/cleared-start' && r.method === 'DELETE') return { json: {} };
    if (r.path === 'works' || r.path === 'works/work-1') return offline ? { status: 503, json: { message: 'readback offline' } } : { json: r.path === 'works' ? { works: [fact()] } : fact() };
  });
  const navigations: string[] = []; page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations.push(request.url()); });
  await button(page, 'start-work').click(); await button(page, 'work-menu').click(); await button(page,'work-current-tasks').click(); await expect(page.locator('#modal .operation-list')).toContainText('Start Work');
  await page.locator('#modal [data-action="operation"][data-id="cleared-start"]').click(); await expect(page.locator('#modal')).toContainText('cleared-start');
  await api(page, "await adapter.checkOperation('cleared-start'); await adapter.refreshWorkStatus('work-1').catch(() => {}); await adapter.listWorks().catch(() => {})");
  await button(page, 'close-modal').click(); await workTasks(page);
  await page.locator('[data-action="operation"][data-id="cleared-start"]').click();
  await expect(page.locator('#modal')).toContainText('cleared-start'); await button(page, 'check-operation').click();
  await expect(page.locator('#modal')).toContainText('succeeded'); await button(page, 'close-modal').click();
  offline = false;
  await expect(page.locator('.work-header')).toContainText('Ready', { timeout: 10000 });
  await page.keyboard.press('Escape'); await expect(page.locator('#composer')).toBeVisible(); await button(page, 'work-menu').click(); await expect(button(page, 'stop-work')).toBeEnabled(); await page.keyboard.press('Escape');
  assert.equal(await api(page, "return adapter.getWork('work-1').lifecycleIntent"), undefined);
  assert.equal(requests.filter(r => r.path === 'works/work-1/start' && r.method === 'POST').length, 1);
  assert.deepEqual(navigations, []);
});

test('DWUI-017 browser B publishes multiple two-second updates while A response stays pending', async t => {
  const gate = deferred(); t.after(async () => gate.resolve());
  let observed = 'starting';
  const b = () => ({ id: 'work-b', name: 'Independent B', desiredState: 'running', observedState: observed, controlVersion: 2 });
  const a = { id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: 'ready', controlVersion: 2 };
  const times: number[] = [];
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works') return { json: { works: [a, b()] } };
    if (r.path === 'operations/hanging-a') { await gate.promise; return { json: { operationId: 'hanging-a', workId: 'work-1', kind: 'start-work', state: 'running' } }; }
    if (r.path === 'operations/active-b') { times.push(Date.now()); return { json: { operationId: 'active-b', workId: 'work-b', kind: 'start-work', state: 'running' } }; }
    if (r.path === 'works/work-b') return { json: b() };
  });
  await button(page, 'back-works').click();
  await api(page, "adapter.state.operations = [{ id: 'hanging-a', workId: 'work-1', kind: 'Start Work', action: 'start', state: 'running' }, { id: 'active-b', workId: 'work-b', kind: 'Start Work', action: 'start', state: 'running' }]; adapter.scheduleOperationPoll();");
  const row = page.locator('.work-row').filter({ hasText: 'Independent B' });
  await expect.poll(() => times.length, { timeout: 4000 }).toBe(1);
  observed = 'ready'; await expect(row).toContainText('Ready', { timeout: 3500 });
  observed = 'degraded'; await expect(row).toContainText('Degraded', { timeout: 3500 });
  assert.ok(times.length >= 3); for (const interval of times.slice(1).map((time, i) => time - times[i]!)) assert.ok(interval >= 1700 && interval < 3000, `B interval ${interval}ms`);
  assert.equal(requests.filter(r => r.path === 'operations/hanging-a').length, 1);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('C01 Work with no Services opens Chat and preserves it on reentry', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await expect(page.locator('#composer')).toBeVisible();
  await page.locator('#composer').fill('draft before reentry');
  await button(page, 'back-works').click(); await page.locator('.work-name[data-id="work-1"]').click();
  await expect(page.locator('#composer')).toBeVisible();
  await expect(page.locator('#composer')).toHaveValue('draft before reentry');
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('C01 Work reentry restores Files path and falls back only for a missing directory', async t => {
  let removed = false;
  const { page, requests } = await fixture(t, r => {
    if (r.method !== 'PROPFIND') return;
    const child = r.path.endsWith('/tree/');
    if (child && removed) return { status: 404 };
    return { status: 207, body: `<d:multistatus xmlns:d="DAV:">${!child && !removed ? '<d:response><d:href>/_desktop/files/works/work-1/files/tree/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' : ''}</d:multistatus>` };
  });
  await button(page, 'tab-Files').click(); await page.locator('[data-action=open-file][data-path="/tree"]').click();
  await expect(page.locator('.breadcrumbs')).toContainText('tree');
  await button(page, 'back-works').click(); await page.locator('.work-name[data-id="work-1"]').click();
  await expect(button(page, 'tab-Files')).toHaveClass(/active/); await expect(page.locator('.breadcrumbs')).toContainText('tree');
  await button(page, 'back-works').click(); removed = true; await page.locator('.work-name[data-id="work-1"]').click();
  await expect(button(page, 'tab-Files')).toHaveClass(/active/); await expect(page.locator('.main-panel')).toContainText('previous folder is no longer available');
  await expect(page.locator('.breadcrumbs [data-path="/tree"]')).toHaveCount(0);
  assert.equal(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length, 0);
});

test('C02 list Start keeps original local progress and gates Open Work on real readiness', async t => {
  let started = false, terminal = false, ready = false;
  const raw = () => ({ id: 'work-1', name: 'Recovery Work', observedState: !started || terminal && !ready ? 'stopped' : ready ? 'ready' : 'starting', desiredState: started ? 'running' : 'stopped', controlVersion: started ? 2 : 1 });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' || r.path === 'works/work-1') return { json: r.path === 'works' ? { works: [raw()] } : raw() };
    if (r.path === 'works/work-1/start') { started = true; return { json: { operationId: 'c02-start', workId: 'work-1' } }; }
    if (r.path === 'operations/c02-start') return { json: { operationId: 'c02-start', workId: 'work-1', kind: 'start-work', state: terminal ? 'succeeded' : 'running' } };
  });
  await button(page, 'back-works').click(); await button(page, 'start-work').click();
  await expect(page.locator('.work-row .object-control-state')).toContainText('Start Work');
  await expect(page.locator('.work-row .object-control-progress')).toHaveCount(0);
  await expect(page.locator('#modal')).toHaveCount(0); await expect(page.locator('.works-page')).toBeVisible();
  // The read-only check lives in the Work's own menu, next to its original task.
  const checkFromMenu = async () => { await page.locator('.work-row').filter({ hasText: 'Recovery Work' }).locator('[data-action="work-menu"]').click();
  await button(page,'work-info').click();
  await button(page,'work-history').click();
  await page.locator('#modal [data-action=operation][data-id=c02-start]').click();
  await button(page,'check-operation').click();
  await button(page,'close-modal').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  };

  terminal = true; await checkFromMenu();
  await expect(page.getByRole('link', { name: 'Open Work', exact: true })).toHaveCount(0);
  ready = true; await checkFromMenu();
  await expect(page.getByRole('link', { name: 'Open Work', exact: true })).toBeVisible();
  await expect(page.locator('.works-page')).toBeVisible();
  await page.getByRole('link', { name: 'Open Work', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
  assert.equal(requests.filter(r => r.path === 'works/work-1/start' && r.method === 'POST').length, 1);
});

for (const exit of ['close', 'view', 'start'] as const) test(`C03 Import ${exit} preserves explicit Start and original identities`, async t => {
  let imported = false, started = false, ready = false;
  const original = { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
  const restored = () => ({ id: 'imported', name: 'Imported sample', observedState: started ? ready ? 'ready' : 'starting' : 'stopped', desiredState: started ? 'running' : 'stopped', controlVersion: started ? 2 : 1 });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: imported ? [original, restored()] : [original] } };
    if (r.path === 'works/imported') return { json: restored() };
    if (r.path === 'work-packages' && r.method === 'POST') return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'sample package', integrityVerified: true } } };
    if (r.path === 'work-imports') { imported = true; return { json: { operationId: 'c03-import', workId: 'imported' } }; }
    if (r.path === 'operations/c03-import') return { json: { operationId: 'c03-import', workId: 'imported', kind: 'import-work', state: 'succeeded' } };
    if (r.path === 'works/imported/start') { started = true; return { json: { operationId: 'c03-start', workId: 'imported' } }; }
    if (r.path === 'operations/c03-start') return { json: { operationId: 'c03-start', workId: 'imported', kind: 'start-work', state: ready ? 'succeeded' : 'running' } };
  });
  await button(page, 'back-works').click(); await button(page, 'import').click();
  await page.locator('#work-file-input').setInputFiles({ name: 'sample.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('synthetic inspected package') });
  await expect(page.locator('.import-result')).toContainText('sample package');
  await button(page, 'confirm-import').click(); await button(page, 'check-operation').click();
  await expect(page.locator('#modal-title')).toHaveText('Imported · Not started');
  assert.equal(requests.filter(r => r.path.endsWith('/start') && r.method === 'POST').length, 0);
  if (exit === 'close') await button(page, 'close-modal').click();
  if (exit === 'view') { await page.getByRole('link', { name: 'View Work', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Imported sample', exact: true })).toBeVisible(); }
  if (exit === 'start') {
    await button(page, 'start-import-open').click();
    await expect(page.locator('#modal')).toContainText('c03-import'); await expect(page.locator('#modal')).toContainText('c03-start');
    await expect(button(page, 'start-import-open')).toHaveCount(0); await expect(page).toHaveURL(/#\/works$/);
    ready = true; await button(page, 'check-work-progress').click();
    await expect(page.getByRole('heading', { name: 'Imported sample', exact: true })).toBeVisible();
  }
  assert.equal(requests.filter(r => r.path === 'work-imports' && r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.path === 'works/imported/start' && r.method === 'POST').length, exit === 'start' ? 1 : 0);
});

for (const outcome of ['failed', 'observation-unknown', 'submission-unknown'] as const) test(`C03 Import Start ${outcome} preserves the original request and never opens before confirmed completion`, async t => {
  let imported = false, started = false, observed = 'stopped', startState = 'running', observationUnavailable = false;
  const importId = `c03-import-${outcome}`, startId = `c03-start-${outcome}`;
  const original = { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
  const restored = () => ({ id: 'imported', name: 'Imported recovery', observedState: observed, desiredState: started ? 'running' : 'stopped', controlVersion: started ? 2 : 1 });
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: imported ? [original, restored()] : [original] } };
    if (r.path === 'works/imported') return { json: restored() };
    if (r.path === 'work-packages' && r.method === 'POST') return { json: { transferId: r.headers['x-piwork-transfer-id'], summary: { sourceName: 'recovery package', integrityVerified: true } } };
    if (r.path === 'work-imports' && r.method === 'POST') { imported = true; return { json: { operationId: importId, workId: 'imported' } }; }
    if (r.path === `operations/${importId}`) return { json: { operationId: importId, workId: 'imported', kind: 'import-work', state: 'succeeded' } };
    if (r.path === 'works/imported/start' && r.method === 'POST') { started = true; observed = 'starting'; return outcome === 'submission-unknown' ? { abort: true } : { json: { operationId: startId, workId: 'imported' } }; }
    if (r.path === `operations/${startId}`) return observationUnavailable ? { status: 503, json: { message: 'Original Start observation temporarily unavailable' } } : { json: { operationId: startId, workId: 'imported', kind: 'start-work', state: startState } };
  });
  const submissions = () => requests.filter(r => r.method === 'POST' && ['work-imports', 'works/imported/start'].includes(r.path)).map(r => r.path);
  await button(page, 'back-works').click(); await button(page, 'import').click();
  await page.locator('#work-file-input').setInputFiles({ name: 'recovery.work', mimeType: 'application/vnd.piwork.work-package', buffer: Buffer.from('synthetic recovery package') });
  await expect(page.locator('.import-result')).toContainText('recovery package');
  await button(page, 'confirm-import').click(); await button(page, 'check-operation').click();
  await expect(page.locator('#modal-title')).toHaveText('Imported · Not started');
  assert.deepEqual(submissions(), ['work-imports']);
  await button(page, 'start-import-open').click();
  await expect(page.locator('#modal')).toContainText(importId); await expect(button(page, 'start-import-open')).toHaveCount(0);
  await expect(page).toHaveURL(/#\/works$/);
  const progress = page.locator('#modal [data-action="check-work-progress"][data-id="imported"]');
  if (outcome === 'submission-unknown') {
    await expect(page.locator('#modal .object-control-progress')).toContainText('Result unknown');
    await expect(page.locator('#modal .object-control-progress [data-action="operation"]')).toHaveCount(0);
    await progress.click(); await expect(progress).toBeEnabled(); await expect(page).toHaveURL(/#\/works$/);
    observed = 'ready'; await progress.click(); await expect(progress).toBeEnabled();
    await expect(page.locator('#modal .object-control-progress')).toContainText('Original outcome unknown · current target checked');
    await expect(page).toHaveURL(/#\/works$/);
    assert.equal(requests.filter(r => r.path === `operations/${startId}`).length, 0, 'a lost acceptance must not invent a Start Operation ID');
    await page.getByRole('link', { name: 'View Work', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Imported recovery', exact: true })).toBeVisible();
  } else {
    await expect(page.locator('#modal')).toContainText(startId);
    if (outcome === 'failed') { startState = 'failed'; observed = 'failed'; }
    else observationUnavailable = true;
    await progress.click(); await expect(progress).toBeEnabled();
    await expect(page.locator('#modal .object-control-progress')).toContainText(outcome === 'failed' ? 'failed' : 'Original Start observation temporarily unavailable');
    await expect(page).toHaveURL(/#\/works$/);
    await expect(page.locator('#modal')).toContainText(importId); await expect(page.locator('#modal')).toContainText(startId);
    await expect(page.locator('#modal').getByRole('button', { name: 'Open Work', exact: true })).toHaveCount(0);
    if (outcome === 'observation-unknown') {
      observationUnavailable = false; startState = 'succeeded';
      await progress.click(); await expect(progress).toBeEnabled(); await expect(page).toHaveURL(/#\/works$/);
      await expect(page.locator('#modal').getByRole('button', { name: 'Open Work', exact: true })).toHaveCount(0);
      assert.equal(await api(page, `return adapter.getOperation('${startId}').state`), 'succeeded');
      assert.equal(await api(page, "return adapter.getWork('imported').status"), 'Starting');
      observed = 'ready'; await progress.click();
      await expect(page.getByRole('heading', { name: 'Imported recovery', exact: true })).toBeVisible();
      await expect(page).toHaveURL(/#\/work\/imported$/);
    } else {
      observed = 'ready'; await progress.click(); await expect(progress).toBeEnabled(); await expect(page).toHaveURL(/#\/works$/);
      await expect(page.locator('#modal')).toContainText(startId);
    }
  }
  assert.deepEqual(submissions(), ['work-imports', 'works/imported/start']);
});

for (const width of [360, 500]) test(`Action hierarchy: narrow Files controls remain visible without selection row shifts at ${width}px`, async t => {
  const { page, requests } = await fixture(t, r => r.method === 'PROPFIND' ? { status: 207, body: listing('original', mtime1) } : undefined);
  await setNarrowViewport(page, width, 800);
  await expect(button(page, 'work-menu')).toBeVisible();
  await openSidebar(page); await button(page, 'tab-Files').click(); await closeSidebarOnNarrow(page);
  await expect(page.getByText('Select files for actions', { exact: true })).toHaveCount(0);
  const row = page.locator('.file-row').first(), select = row.locator('[data-file-select]');
  const before = await row.boundingBox(); assert.ok(before);
  for (const selected of [true, false]) {
    await select.setChecked(selected);
    const after = await row.boundingBox(); assert.ok(after); assert.ok(Math.abs(after.y - before.y) <= 1);
    const toolbar = await page.locator('.files-toolbar').boundingBox(), actions = await page.locator('.file-toolbar-actions').boundingBox();
    assert.ok(toolbar && actions); assert.ok(actions.y + actions.height <= toolbar.y + toolbar.height + 1, 'toolbar contains its actions');
    for (const action of selected ? ['file-copy', 'file-move', 'file-delete', 'clear-selection'] : ['refresh-files', 'file-add']) await expect(button(page, action)).toBeVisible();
    if (!selected) { await button(page,'file-add').click(); for (const action of ['upload','new-folder','webdav']) await expect(button(page,action)).toBeVisible(); await page.keyboard.press('Escape'); }
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.equal(requests.filter(request => request.method !== 'GET' && request.path.startsWith('/_desktop/files/') && !['PROPFIND','HEAD'].includes(request.method)).length, 0);
});

test('Files upload with unknown total keeps real bytes and stops animation at failure', async t => {
  const { page } = await fixture(t, r => r.method === 'PROPFIND' ? { status: 207, body: listing('original', mtime1) } : undefined);
  await button(page, 'tab-Files').click();
  await api(page, "adapter.uploadProgress.set('work-1',{scope:'files',path:'sample.txt',phase:'Uploading',transferred:42,index:1,count:1}); adapter.emit()");
  const trigger = button(page, 'file-add'); await expect(trigger.locator('.pending-dots')).toHaveCount(1);
  await expect(trigger).toHaveAttribute('aria-label', /42 bytes/); await trigger.click();
  await page.locator('.file-upload-details summary').focus(); await page.keyboard.press('Enter'); await expect(page.locator('.file-upload-details')).toContainText('42 bytes');
  await expect(page.locator('.file-upload-details progress')).toHaveCount(0);
  await api(page, "adapter.uploadProgress.set('work-1',{scope:'files',path:'sample.txt',phase:'failed',error:'failed',transferred:42,index:1,count:1}); adapter.emit()");
  await expect(trigger.locator('.pending-dots')).toHaveCount(0);
});

test('pending independent: automatic model save ends on unknown while the draft and original lock remain', async t => {
  const gate = deferred(); t.after(() => gate.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/sessions/session-1/model' && r.method === 'PATCH') { await gate.promise; return { abort: true }; }
  });
  await page.locator('#composer').fill('Keep this new draft');
  await api(page, "adapter.selectModel('work-1', 'session-1', 'model-test-0000000001')");
  await expect(page.locator('.options-status .pending-dots')).toHaveCount(1);
  await expect(page.locator('.options-status')).toContainText('Saving');
  if (process.env.PIWORK_UI_EVIDENCE === '1') { await mkdir('dist/server-ui-core-flow/desktop', { recursive: true }); await page.screenshot({ path: 'dist/server-ui-core-flow/desktop/chat-model-saving-fixture.png', fullPage: true }); }
  gate.resolve(); await expect(page.locator('.options-status')).toContainText('Unconfirmed');
  await expect(page.locator('.options-status .pending-dots')).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('Keep this new draft');
  assert.equal(await api(page, "return adapter.modelSelection('work-1','session-1').phase"), 'unknown');
  assert.equal(requests.filter(r => r.path.endsWith('/model') && r.method === 'PATCH').length, 1);
});

test('pending independent: Activity has one indicator only for the observed live Run and preserves expanded output', async t => {
  const { page } = await fixture(t, () => undefined);
  await api(page, `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    w.run = { id: 'run-active', sessionId: session.id, status: 'running', cursor: 1 };
    session.messages.push({ id: 'tool-current', role: 'tool', text: '', runId: 'run-active', tool: { id: 'tool-current', name: 'read', status: 'Running', content: 'Keep this output' } });
    adapter.emit();`);
  await expect(page.locator('.reply-slot .pending-dots')).toHaveCount(1);
  await expect(page.locator('.activity .pending-dots')).toHaveCount(1);
  await page.locator('.activity > summary').click(); await page.locator('.tool-event > summary').click();
  await page.locator('.tool-event .tool-result-preview').evaluate(el => { (window as any).originalToolOutput = el; });
  await api(page, "adapter.getWork('work-1').run.status = 'interrupted'; adapter.emit();");
  await expect(page.locator('.activity .pending-dots')).toHaveCount(0);
  assert.equal(await page.locator('.tool-event .tool-result-preview').evaluate(el => el === (window as any).originalToolOutput), true);
  await expect(page.locator('.tool-event .tool-result-preview')).toBeVisible();
});

for (const previous of ['Failed', 'Result not confirmed']) test(`pending Activity: a running tool remains visible beside a ${previous} result`, async t => {
  const { page } = await fixture(t, () => undefined);
  await api(page, `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    w.run = { id: 'run-mixed', sessionId: session.id, status: 'running', cursor: 2 };
    session.messages.push(
      { id: 'tool-prior', role: 'tool', text: '', runId: 'run-mixed', tool: { id: 'tool-prior', name: 'prior', status: '${previous}', content: 'Keep the earlier diagnostic' } },
      { id: 'tool-current', role: 'tool', text: '', runId: 'run-mixed', tool: { id: 'tool-current', name: 'current', status: 'Running', content: 'Current output' } });
    adapter.emit();`);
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

for (const withTool of [false, true]) test(`pending active Run: failed observation stops ${withTool ? 'Activity' : 'execution'} dots while retaining the last Run`, async t => {
  const { page } = await fixture(t, () => undefined);
  await api(page, `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    w.run = undefined;
    adapter.activeRuns.set(w.id, { confirmed: true, loading: false, error: '', run: { id: 'run-observed', sessionId: session.id, status: 'running' } });
    adapter.cancelAndSendCapabilities.set(w.id, 1);
    session.messages.push({ id: 'observed-message', role: '${withTool ? 'tool' : 'assistant'}', text: '${withTool ? '' : 'Last confirmed output'}', runId: 'run-observed', ${withTool ? "tool: { id: 'observed-tool', name: 'read', status: 'Running', content: 'Last tool output' }" : ''} });
    adapter.emit();`);
  await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
  await api(page, "adapter.activeRuns.get('work-1').error = 'Active Run observation unavailable'; adapter.emit();");
  await expect(page.locator('#messages .pending-dots')).toHaveCount(0);
  await expect(page.locator('.message-execution [data-action=run-details]')).toHaveAttribute('data-run-id','run-observed');
  assert.equal(await api(page, "return adapter.activeRuns.get('work-1').run.id"), 'run-observed');
  await api(page, "adapter.getWork('work-1').run = { ...adapter.activeRuns.get('work-1').run, cursor: 2 }; adapter.emit();");
  await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
  await api(page, "adapter.getWork('work-1').run.error = 'Live Run observation also interrupted'; adapter.emit();");
  await expect(page.locator('#messages .pending-dots')).toHaveCount(0);
});

test('Run wait renders at the assistant reply position and real content replaces it in place', async t => {
  const { page } = await fixture(t, () => undefined);
  const before = await page.locator('#composer').boundingBox();
  await api(page, `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    w.run = undefined;
    adapter.activeRuns.set(w.id, { confirmed: true, loading: false, error: '', run: { id: 'run-slot', sessionId: session.id, status: 'running' } });
    adapter.cancelAndSendCapabilities.set(w.id, 1);
    session.messages.push({ id: 'slot-user', role: 'user', text: 'hello', runId: 'run-slot' });
    adapter.emit();`);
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
  for (const key of ['x', 'y', 'width', 'height'] as const) assert.ok(Math.abs(before![key] - after![key]) <= 1, `composer ${key} moved`);
  // Real content arriving ends the wait in place, leaving the reply readable.
  await api(page, `const w = adapter.getWork('work-1'), session = w.sessions.find(s => s.id === 'session-1');
    adapter.activeRuns.set(w.id, { confirmed: true, loading: false, error: '', run: { ...adapter.activeRuns.get(w.id).run, status: 'succeeded' } });
    session.messages.push({ id: 'slot-reply', role: 'assistant', text: 'The real answer', runId: 'run-slot' });
    adapter.emit();`);
  await expect(page.locator('#messages .reply-slot')).toHaveCount(0);
  await expect(page.locator('#messages')).toContainText('The real answer');
  await expect(page.locator('#composer')).toHaveValue('');
});

test('Agent status follows the actual reply, uses shared aligned dots, and stops on unknown or terminal state', async t => {
  const { page } = await fixture(t, () => undefined);
  await page.setViewportSize({width:360,height:800});
  await page.emulateMedia({reducedMotion:'reduce'});
  await api(page, `const w=adapter.getWork('work-1'),session=w.sessions.find(s=>s.id==='session-1');
    w.run={id:'run-live-status',sessionId:session.id,status:'running',cursor:0,created:''};
    session.messages.push({id:'status-user',role:'user',text:'Hello',runId:w.run.id});adapter.emit();`);
  const status=page.locator('.reply-slot[data-run-id="run-live-status"]');
  await expect(status).toHaveAttribute('aria-label','Waiting for the reply');await expect(status).toHaveText('');
  await api(page, `const w=adapter.getWork('work-1'),session=w.sessions.find(s=>s.id==='session-1');
    session.messages.push({id:'status-tool',role:'assistant',text:'',runId:w.run.id,tool:{id:'call',name:'read',status:'Running',content:''}});adapter.emit();`);
  await expect(page.locator('.activity > summary .reply-slot')).toHaveCount(1);
  await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
  await api(page, `const w=adapter.getWork('work-1'),session=w.sessions.find(s=>s.id==='session-1');
    session.messages.at(-1).tool.status='Completed';session.messages.push({id:'status-reply',role:'assistant',text:'Partial answer',runId:w.run.id});adapter.emit();`);
  await expect(page.locator('.message.assistant .message-text .reply-slot')).toHaveCount(1);
  const order=await status.evaluate(el=>[...el.children].map(node=>node.className));assert.deepEqual(order,['pending-dots']);
  await expect(status).toHaveText('');
  await page.evaluate("import('/desktop/browser/locale.js').then(locale => locale.chooseLocale('zh-CN'))");
  await expect(status).toHaveAttribute('aria-label','正在等待回复');
  await expect(status.locator('.pending-dots i').first()).toHaveCSS('animation-name','none');
  await api(page,"adapter.getWork('work-1').run.error='Observation unavailable';adapter.emit();");await expect(status).toHaveCount(0);
  await api(page,"const run=adapter.getWork('work-1').run;run.error=undefined;run.status='cancelling';adapter.emit();");await expect(status).toHaveAttribute('aria-label','正在取消…');
  await api(page,"adapter.getWork('work-1').run.status='cancelled';adapter.emit();");await expect(status).toHaveCount(0);
});

test('pending independent: About aggregates version reads and keeps the known version during refresh', async t => {
  const gate = deferred(); t.after(() => gate.resolve()); let held = false;
  const about = (program: string) => ({ aboutApiVersion: 1, build: { program, version: 'fixture-v1', commit: 'synthetic', os: 'linux', architecture: 'amd64' } });
  const { page } = await fixture(t, async r => { if (r.path === 'about' || r.path === 'core-about') { if (held) await gate.promise; return { json: about(r.path) }; } });
  await button(page, 'back-works').click(); await button(page, 'account').click(); await button(page, 'about-piwork').click();
  await expect(page.locator('#modal')).toContainText('fixture-v1'); await expect(page.locator('#modal .pending-dots')).toHaveCount(0);
  const geometry=await button(page,'refresh-about').boundingBox();held = true; await button(page, 'refresh-about').click();
  await expect(page.locator('#modal .pending-dots')).toHaveCount(1); await expect(page.locator('#modal')).toContainText('fixture-v1');
  assert.deepEqual(await button(page,'refresh-about').boundingBox(),geometry);
  gate.resolve(); await expect(page.locator('#modal .pending-dots')).toHaveCount(0);
});

// Session chooser presentation uses the production renderer with synthetic API responses.
for (const width of [1440, 360]) test(`Session chooser presentation stays readable at ${width}px`, async t => {
  let stress = false;
  const longTitle = 'release-notes-' + 'verylongunbrokentoken'.repeat(5);
  const { page, requests } = await fixture(t, r => {
    if (/\/sessions\/extra-/.test(r.path)) return { json: { session: { workId: 'work-1', sessionId: r.path.split('/').at(-1) }, messages: [], runs: [] } };
    if (r.path.endsWith('/sessions') && r.method === 'GET') return { json: { sessions: (stress
      ? [{ sessionId: 'session-1', title: 'Release planning' }, { sessionId: 'session-2', title: longTitle }, ...Array.from({ length: 12 }, (_, i) => ({ sessionId: `extra-${i}`, title: `Conversation ${i + 3}` }))]
      : [{ sessionId: 'session-1', title: 'Release planning' }]).map(session => ({ ...session, titleSource: 'manual', titleRevision: 1, manualTitleLock: true, deletedAt: null, autoNameState: 'completed' })) } };
  });
  await page.setViewportSize({ width, height: 900 });
  await button(page, 'sessions').click();
  await expect(page.locator('#modal [role=option]')).toHaveCount(1);
  await expect.poll(() => api(page, `return !!adapter.getWork('work-1').resourceLoading?.agent`)).toBe(false);
  await api(page, `adapter.getWork('work-1').run = { id: 'run-fixture', sessionId: 'session-1', status: 'running', text: '', cursor: 0 }; adapter.emit();`);
  const selected = page.locator('#modal [aria-selected=true]');
  await expect(selected).toContainText('running');
  const phase = process.env.PIWORK_SESSION_EVIDENCE;
  const output = process.env.PIWORK_SESSION_SCREENSHOTS;
  if (output) { await mkdir(output, { recursive: true }); await page.screenshot({ path: `${output}/sessions-${phase || 'after'}-${width}.png` }); }
  if (phase !== 'before') {
    await expect(page.locator('#modal')).toHaveClass(/session-picker/);
    await expect(selected).toBeFocused();
    await expect(selected.locator('.session-choice-check')).toHaveCount(1);
    await expect(page.locator('#modal [data-action=close-modal]')).toHaveCount(1);
    await expect(page.locator('#modal .modal-footer')).toHaveCount(0);
    await expect(page.locator('#modal [data-action=new-session]')).not.toHaveClass(/primary/);
    const newButton = page.locator('#modal .modal-head [data-action=new-session]');
    await expect(newButton).toHaveCount(1);
    const newGeometry = await newButton.boundingBox(), pickerGeometry = await page.locator('#modal').boundingBox();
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
    const panel = el.getBoundingClientRect(), title = el.querySelectorAll('.session-choice-title')[1]!.getBoundingClientRect();
    const body = el.querySelector('.modal-body')!;
    return { left: panel.left, right: panel.right, width: innerWidth, titleLeft: title.left, titleRight: title.right, scrollWidth: body.scrollWidth, clientWidth: body.clientWidth };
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
  await expect.poll(() => last.evaluate(el => { const r = el.getBoundingClientRect(), body = el.closest('.modal-body')!.getBoundingClientRect(); return { visible: r.top >= body.top - 1 && r.bottom <= body.bottom + 1, top: r.top, bottom: r.bottom, bodyTop: body.top, bodyBottom: body.bottom }; })).toMatchObject({ visible: true });
  if (output) await page.screenshot({ path: `${output}/sessions-${phase || 'after'}-short-${width}.png` });
  await page.keyboard.press('Enter'); await expect(page.locator('#modal')).toHaveCount(0);
  await page.locator('#sessions-trigger').click();
  const reopened = page.locator('#modal [aria-selected=true]');
  await expect(reopened).toHaveAttribute('data-id', 'extra-11'); await expect(reopened).toBeFocused();
  await expect.poll(() => reopened.evaluate(el => { const r=el.getBoundingClientRect(), b=el.closest('.modal-body')!.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; })).toBe(true);
  await expect(page.locator('#sessions-trigger')).toBeEnabled();
  await page.keyboard.press('Escape'); await expect(page.locator('#sessions-trigger')).toBeFocused();
  await button(page, 'sessions').click();
  await page.keyboard.press('Home'); await expect(page.locator('#modal [role=option]').first()).toBeFocused();
  await expect(button(page, 'sessions')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => ({id:document.activeElement?.id, tag:document.activeElement?.tagName, action:(document.activeElement as HTMLElement)?.dataset.action, modal:!!document.querySelector('#modal')}))).toEqual({id:'sessions-trigger',tag:'BUTTON',action:'sessions',modal:false});
  assert.equal(requests.filter(r => r.method === 'POST').length, 0, 'opening and keyboard navigation never mutate Sessions or Runs');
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
    await expect.poll(() => requests.filter(r => r.path.endsWith('/sessions') && r.method === 'GET').length).toBeGreaterThan(previous);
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
  const history = deferred(); t.after(async () => history.resolve());
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions') && r.method === 'GET') return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    if (r.path.endsWith('/sessions/session-2')) { await history.promise; return { json: { session: { workId: 'work-1', sessionId: 'session-2' }, messages: [], runs: [] } }; }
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
  const create = deferred(); t.after(async () => create.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions') && r.method === 'POST') { await create.promise; return { json: { sessionId: 'session-new' } }; }
    if (r.path.endsWith('/sessions')) return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    if (r.path.endsWith('/sessions/session-2') || r.path.endsWith('/sessions/session-new')) return { json: { session: { workId: 'work-1', sessionId: r.path.split('/').at(-1) }, messages: [], runs: [] } };
  });
  await page.locator('#composer').fill('Keep my session one draft');
  await button(page, 'sessions').click();
  await expect(page.locator('#modal [data-id=session-1]')).toBeFocused();
  await page.keyboard.press('ArrowDown'); await expect(page.locator('#modal [data-id=session-2]')).toBeFocused();
  await page.keyboard.press('Enter'); await expect(page.locator('#modal')).toHaveCount(0);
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
  await button(page, 'sessions').click(); await button(page, 'new-session').click();
  await expect(button(page, 'new-session')).toBeDisabled();
  await expect(page.locator('#modal .pending-dots')).not.toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path.endsWith('/sessions')).length, 1);
  create.resolve(); await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', /session-new$/);
  await expect(page.locator('#messages .chat-welcome')).toBeVisible();
  assert.ok(requests.some(r => r.method === 'GET' && r.path.endsWith('/sessions/session-new')), 'the accepted Session history is actually read');
  assert.equal(requests.filter(r => r.method === 'POST' && !r.path.endsWith('/sessions')).length, 0);
});

test('new Session history failure keeps the created Session and retries only the read', async t => {
  let created = false, failRead = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/history-capabilities')) return { status: 501, json: { code: 'HISTORY_UNSUPPORTED' } };
    if (r.path === 'works/work-1/sessions' && r.method === 'POST') {
      created = true;
      return { json: { sessionId: 'session-new' } };
    }
    if (r.path === 'works/work-1/sessions' && r.method === 'GET') return { json: { sessions: created ? [{ sessionId: 'session-new' }, { sessionId: 'session-1' }] : [{ sessionId: 'session-1' }] } };
    if (r.path.endsWith('/sessions/session-new')) return failRead ? { status: 503, json: { code: 'UNAVAILABLE', message: 'Synthetic history failure' } } : { json: { session: { workId: 'work-1', sessionId: 'session-new' }, messages: [], runs: [] } };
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
  const create = deferred(); t.after(async () => create.resolve());
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions') && r.method === 'POST') {
      await create.promise;
      return { json: { sessionId: 'session-late' } };
    }
    if (r.path.endsWith('/sessions') && r.method === 'GET') return { json: { sessions: [{ sessionId: 'session-1' }, { sessionId: 'session-2' }] } };
    if (r.path.endsWith('/sessions/session-2')) return { json: { session: { workId: 'work-1', sessionId: 'session-2' }, messages: [], runs: [] } };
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

for (const width of [1440, 360]) test(`Session management targets a nonselected row at ${width}px`, async t => {
  let title = 'Second Session', revision = 0, deleted = false, autoKey = '', writes = 0;
  const state = (id: string) => ({ workId: 'work-1', sessionId: id, title: id === 'session-2' ? title : null,
    titleSource: id === 'session-2' ? revision ? 'manual' : 'auto' : 'default', titleRevision: id === 'session-2' ? revision || 1 : 0,
    manualTitleLock: id === 'session-2' && revision > 0, deletedAt: null, autoNameState: 'eligible' });
  // An existing generated title has revision 1.
  revision = 1;
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/session-management-capabilities')) return { json: { contractVersion: 1 } };
    if (r.path.endsWith('/history-capabilities') || r.path.endsWith('/chat-image-capabilities')) return { status: 501, json: { code: 'UNSUPPORTED' } };
    if (r.path === 'works/work-1/sessions' && r.method === 'GET') return { json: { sessions: [state('session-1'), ...(!deleted ? [state('session-2')] : [])] } };
    if (r.path.endsWith('/sessions/session-1') || r.path.endsWith('/sessions/session-2')) return { json: { session: state(r.path.split('/').at(-1)!), messages: [], runs: [] } };
    if (r.path.endsWith('/sessions/session-2/name') && r.method === 'PATCH') {
      const input = JSON.parse(r.body);
      assert.equal(input.expectedRevision, revision);
      title = input.title;
      revision++;
      writes++;
      return { json: { workId: 'work-1', sessionId: 'session-2', title, titleSource: 'manual', revision, manualLock: true, deletedAt: null, autoState: 'eligible' } };
    }
    if (r.path.endsWith('/sessions/session-2/auto-name') && r.method === 'POST') {
      const input = JSON.parse(r.body);
      assert.equal(input.expectedRevision, revision);
      autoKey = input.operationKey;
      writes++;
      return { json: { operationKey: autoKey, status: 'pending', kind: 'auto-name', state: { workId: 'work-1', sessionId: 'session-2', title, titleSource: 'manual', revision, manualLock: true, deletedAt: null, autoState: 'pending' } } };
    }
    if (r.path.endsWith('/sessions/session-2/management-operations/' + autoKey)) {
      title = 'Generated title';
      revision++;
      return { json: { operationKey: autoKey, status: 'accepted', kind: 'auto-name', state: { workId: 'work-1', sessionId: 'session-2', title, titleSource: 'auto', revision, manualLock: true, deletedAt: null, autoState: 'completed' } } };
    }
    if (r.path.endsWith('/sessions/session-2/delete') && r.method === 'POST') {
      const input = JSON.parse(r.body);
      assert.equal(input.expectedRevision, revision);
      revision++;
      deleted = true;
      writes++;
      return { json: { workId: 'work-1', sessionId: 'session-2', title, titleSource: 'auto', revision, manualLock: true, deletedAt: '2026-11-08T00:00:00Z', autoState: 'completed' } };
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

test('Session management degrades safely on an old Agent and blocks active deletion', async t => {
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
  let saved = false, key = '';
  const original = { workId: 'work-1', sessionId: 'session-1', title: null, titleSource: 'default', titleRevision: 0, manualTitleLock: false, deletedAt: null, autoNameState: 'eligible' };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/session-management-capabilities')) return { json: { contractVersion: 1 } };
    if (r.path.endsWith('/sessions') && r.method === 'GET') return { json: { sessions: [original] } };
    if (r.path.endsWith('/sessions/session-1') && r.method === 'GET') return { json: { session: original, messages: [], runs: [] } };
    if (r.path.endsWith('/sessions/session-1/name') && r.method === 'PATCH') {
      saved = true;
      key = JSON.parse(r.body).operationKey;
      return { abort: true };
    }
    if (r.path.endsWith('/management-operations/' + key) && saved) return { json: { operationKey: key, status: 'accepted', kind: 'rename', state: { workId: 'work-1', sessionId: 'session-1', title: 'Recovered title', titleSource: 'manual', revision: 1, manualLock: true, deletedAt: null, autoState: 'eligible' } } };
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
  const original = { workId: 'work-1', sessionId: 'session-1', title: null, titleSource: 'default', titleRevision: 0, manualTitleLock: false, deletedAt: null, autoNameState: 'eligible' };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/session-management-capabilities')) return { json: { contractVersion: 1 } };
    if (r.path.endsWith('/sessions') && r.method === 'GET') return { json: { sessions: [original] } };
    if (r.path.endsWith('/sessions/session-1') && r.method === 'GET') return { json: { session: original, messages: [], runs: [] } };
    if (r.path.endsWith('/sessions/session-1/delete') && r.method === 'POST') return { json: { workId: 'work-1', sessionId: 'session-1', title: null, titleSource: 'default', revision: 1, manualLock: false, deletedAt: '2026-11-08T00:00:00Z', autoState: 'eligible' } };
    if (r.path.endsWith('/sessions') && r.method === 'POST') return { json: { workId: 'work-1', sessionId: 'session-replacement' } };
    if (r.path.endsWith('/sessions/session-replacement') && r.method === 'GET') return { json: { session: { workId: 'work-1', sessionId: 'session-replacement' }, messages: [], runs: [] } };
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
  const read = deferred(); t.after(async () => read.resolve());
  let mode = 'ready';
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/sessions') && r.method === 'GET') {
      if (mode === 'pending') { await read.promise; return { status: 503, json: { code: 'UNAVAILABLE', message: 'Session list unavailable' } }; }
      if (mode === 'failed') return { status: 503, json: { code: 'UNAVAILABLE', message: 'Session list unavailable' } };
      if (mode === 'empty') return { json: { sessions: [] } };
    }
  });
  mode = 'pending'; await button(page, 'sessions').click();
  await expect(page.locator('#modal [role=option]')).toHaveCount(1);
  await expect(page.locator('#modal .session-list')).toHaveAttribute('aria-busy','true');await expect(page.locator('#modal .session-list .pending-dots')).toHaveCount(0);
  await expect(button(page, 'sessions')).toBeDisabled();
  await page.keyboard.press('Escape'); await expect(page.locator('#modal')).toHaveCount(0);
  assert.equal(await page.evaluate(() => { const el = document.activeElement as HTMLElement; return el !== document.body && !!el.getClientRects().length && !el.hasAttribute('disabled') && !el.closest('#modal'); }), true, 'a locked trigger falls back to another available workspace control');
  mode = 'failed'; read.resolve(); await expect(button(page, 'sessions')).toBeEnabled();
  await button(page, 'sessions').click();
  await expect(page.locator('#modal')).toContainText('Conversations could not be read');
  await expect(page.locator('#modal [role=option]')).toHaveCount(1);
  await expect(page.locator('#modal')).not.toContainText('No Sessions yet');
  mode = 'empty'; await page.locator('#modal [data-action=retry-conversation]').click();
  await expect(page.locator('#modal')).toContainText('No Sessions yet');
  await expect(page.locator('#modal')).not.toContainText('Conversations could not be read');
  await expect(page.locator('#modal [data-action=new-session]')).toBeEnabled();
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('paged replies expose Work file links only after the saved message is complete', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await api(page, `const session = adapter.getWork('work-1').sessions.find(s => s.id === 'session-1');
    session.messages.push({ id: 'paged-file-reply', role: 'assistant',
      text: '[report.txt](piwork-file:/output/report.txt)', historyIncomplete: true });
    adapter.emit();`);
  await expect(page.locator('#messages')).not.toContainText('Part of this message is not loaded.');
  await page.locator('[data-action=chat-history-status]').click();await expect(page.locator('#modal')).toContainText('Part of this message is not loaded.');await page.keyboard.press('Escape');
  await expect(page.locator('a.chat-file-link')).toHaveCount(0);
  await api(page, `const session = adapter.getWork('work-1').sessions.find(s => s.id === 'session-1');
    session.messages.find(message => message.id === 'paged-file-reply').historyIncomplete = false;
    adapter.emit();`);
  const link = page.locator('a.chat-file-link');
  await expect(link).toHaveCount(1);
  await expect(link).toHaveText('report.txt');
  await expect(link).toHaveAttribute('data-path', '/output/report.txt');
  await expect(link).toHaveAttribute('href', /#\/work\/work-1\//);
  await expect(page.locator('.history-partial')).toHaveCount(0);
  assert.equal(requests.filter(record => record.path.startsWith('/_desktop/files/')).length, 0);
  assert.equal(requests.filter(record => record.method === 'POST').length, 0);
});

test('delivered file links open current Files content, bounded image previews and explicit failure exits', async t => {
  const png = await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
  const jpeg = await readFile(new URL('../../../../fixtures/chat-images/jpeg.jpg', import.meta.url));
  const webp = await readFile(new URL('../../../../fixtures/chat-images/webp.webp', import.meta.url));
  const filesBase = '/_desktop/files/works/work-1/files/';
  const contents: Record<string, Buffer> = {
    'note.txt': Buffer.from('hello from chat\n'), 'image.png': png, 'photo.jpg': jpeg, 'pic.webp': webp,
    'fake.txt': png, 'broken.png': Buffer.concat([png.subarray(0, 8), Buffer.from('broken')]), 'large.png': Buffer.from('x'),
  };
  const sizes: Record<string, number> = Object.fromEntries(Object.entries(contents).map(([name, bytes]) => [name, bytes.length]));
  sizes['large.png'] = 11 * 1024 * 1024;
  let missingExists = false;
  const row = (name: string, size: number, href = `${filesBase}${encodeURIComponent(name)}`) =>
    `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${size}</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const text = 'Files: [报告.txt](piwork-file:/note.txt), [PNG](piwork-file:/image.png), [JPEG](piwork-file:/photo.jpg), '
    + '[WebP](piwork-file:/pic.webp), [fake](piwork-file:/fake.txt), [broken](piwork-file:/broken.png), '
    + '[large](piwork-file:/large.png), [missing](piwork-file:/missing.txt), [nested](piwork-file:/gone/note.txt).';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/sessions/session-1') return { json: { session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
      messages: [{ entryId: 'assistant-1', runId: 'run-1', role: 'assistant', blocks: [{ blockId: 'b1', type: 'text', text }] }], runs: [] } };
    if (!r.path.startsWith(filesBase)) return;
    const name = decodeURIComponent(r.path.slice(filesBase.length)).replace(/\/$/, '');
    if (name === 'gone' || name.startsWith('gone/')) return { status: 404 };
    const list = [...Object.keys(contents), ...(missingExists ? ['missing.txt'] : [])];
    if (r.method === 'PROPFIND') {
      if (!name) return { status: 207, body: `<d:multistatus xmlns:d="DAV:">${list.map(item => row(item, sizes[item]!)).join('')}</d:multistatus>` };
      if (name === 'missing.txt' && !missingExists) return { status: 404 };
      return { status: 207, body: `<d:multistatus xmlns:d="DAV:">${row(name, name === 'missing.txt' ? 8 : sizes[name] ?? 0)}</d:multistatus>` };
    }
    if (r.method === 'GET') {
      if (name === 'missing.txt') return missingExists ? { body: 'now here' } : { status: 404 };
      const bytes = contents[name];
      return bytes ? { body: bytes } : { status: 404 };
    }
  });
  await openSharedChat(page);
  const posts = () => requests.filter(record => record.method === 'POST').length;
  const beforePosts = posts();

  // Focus chat must exit before Files is truly visible.
  await page.locator('[data-action="focus-chat"]').click();
  await expect(page.locator('#workspace-chat [data-action="restore-layout"]')).toBeVisible();
  await page.locator('a.chat-file-link[data-path="/image.png"]').click();
  await expect(page.locator('.file-image-preview img')).toBeVisible();
  assert.equal(await page.locator('#workspace-main').getAttribute('inert'), null);
  await expect.poll(() => page.locator('.file-image-preview img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await expect(page.locator('[data-action="save-file"]')).toHaveCount(0);
  await expect(page.locator('.file-target-toolbar')).not.toContainText(/Saved|Unsaved/);

  // The same message link works from the Chat side panel of the Services layout.
  await button(page, 'tab-Services').click();
  await expect(page.locator('#workspace-chat')).toBeVisible();
  await page.locator('#workspace-chat a.chat-file-link[data-path="/photo.jpg"]').click();
  await expect(page.locator('.file-image-preview img')).toBeVisible();
  await expect(page.locator('#workspace-chat')).toBeVisible();
  await openSharedChat(page);

  // All three real image encodings decode; a fake suffix follows content, not its extension.
  for (const [label, path, bytes] of [['PNG', '/image.png', png], ['JPEG', '/photo.jpg', jpeg], ['WebP', '/pic.webp', webp], ['fake suffix', '/fake.txt', png]] as const) {
    await openSharedChat(page);
    await page.locator(`a.chat-file-link[data-path="${path}"]`).click();
    const image = page.locator('.file-image-preview img');
    await expect(image, label).toBeVisible();
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0), { message: label }).toBe(true);
    assert.ok(bytes.length > 0);
  }

  // 360px keeps the preview inside the page and Back to files is keyboard reachable.
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const back = page.locator('.file-target-toolbar [data-action="close-file"]');
  await back.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('.file-table')).toBeVisible();
  await expect(page.locator('.breadcrumbs')).toContainText('Workspace');
  // The Files list opens images through the same preview capability as a chat link.
  await page.locator('[data-action="open-file"][data-path="/image.png"]').click();
  await expect(page.locator('.file-image-preview img')).toBeVisible();
  await expect.poll(() => page.locator('.file-image-preview img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await page.locator('.file-target-toolbar [data-action="close-file"]').click();
  await expect(page.locator('.file-table')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });

  // Corrupt and over-budget images explain the limit and offer the real download only.
  await openSharedChat(page); await page.locator('a.chat-file-link[data-path="/broken.png"]').click();
  await expect(page.locator('.main-panel')).toContainText('not a valid PNG, JPEG or WebP');
  await expect(page.locator('.main-panel')).toContainText('Download file');
  await expect(page.locator('.file-image-preview img')).toHaveCount(0);
  await openSharedChat(page); await page.locator('a.chat-file-link[data-path="/large.png"]').click();
  await expect(page.locator('.main-panel')).toContainText('preview limits');
  assert.equal(requests.filter(record => record.method === 'GET' && record.path.endsWith('/large.png')).length, 0);

  // A missing target keeps its path and Retry resolves only after the file really exists.
  await openSharedChat(page); await page.locator('a.chat-file-link[data-path="/missing.txt"]').click();
  await expect(page.locator('.main-panel')).toContainText('File not found');
  await expect(page.locator('[data-action="retry-file-preview"]')).toBeVisible();
  missingExists = true;
  await page.locator('[data-action="retry-file-preview"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('now here');

  // A missing parent keeps the target explicit and Back lands on the nearest readable folder.
  await openSharedChat(page);
  await page.locator('a.chat-file-link[data-path="/gone/note.txt"]').click();
  await expect(page.locator('.main-panel')).toContainText('File not found');
  await page.locator('.file-target-toolbar [data-action="close-file"]').click();
  await expect(page.locator('.main-panel')).toContainText('folder is no longer available');
  await expect(page.locator('.breadcrumbs')).toContainText('Workspace');

  // The same hash works as a copied/reloaded current-login entry and creates no Run.
  const href = await page.locator('a.chat-file-link[data-path="/note.txt"]').getAttribute('href');
  await page.goto(`${base}/${href}`);
  await expect(page.locator('#file-editor')).toHaveValue('hello from chat\n');
  await page.reload();
  await expect(page.locator('.file-target-toolbar')).toContainText('note.txt');
  await expect(page.locator('#file-editor')).toHaveValue('hello from chat\n');
  await expect(page.locator('#workspace-main')).not.toHaveAttribute('inert');
  assert.equal(posts(), beforePosts, 'opening, retrying and reloading file targets submits no Run or control request');
});

test('a request reply file link returns to the original request inspector', async t => {
  const filesBase = '/_desktop/files/works/work-1/files/';
  const request = { requestId: 'request-file', goal: 'Publish the report', source: { kind: 'chat' }, state: 'completed',
    disposition: 'live', updatedAt: 'now', runIds: ['run-1'], result: 'Report ready' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/agent-requests') return { json: { items: [request], nextCursor: null, checkedAt: 'now' } };
    if (r.path === 'works/work-1/agent-requests/request-file') return { json: { request, evidence: { items: [], nextCursor: null } } };
    if (r.path === 'works/work-1/runs/run-1') return { json: { runId: 'run-1', workId: 'work-1', sessionId: 'session-1', state: 4,
      finalText: 'Current: [report.txt](piwork-file:/note.txt)' } };
    if (r.path === filesBase + 'note.txt' && r.method === 'PROPFIND') return { status: 207, body: listing('request reply file', mtime1) };
    if (r.path === filesBase + 'note.txt' && r.method === 'GET') return { body: 'request reply file', headers: { 'Last-Modified': mtime1 } };
  });
  await openRequests(page);
  await page.locator('[data-action="pi-request-detail"][data-id="request-file"]').click();
  await expect(page.locator('.request-overview')).toContainText('Publish the report');
  await page.locator('.request-executions > summary').click();
  await page.locator('.request-execution > summary').click();
  await page.locator('a.chat-file-link[data-path="/note.txt"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('request reply file');
  await expect(page.locator('[data-action="back-to-file-source"]')).toBeVisible();
  await page.locator('[data-action="back-to-file-source"]').click();
  await expect(page.locator('.request-overview')).toContainText('Publish the report');
  await expect(page.locator('#file-editor')).toHaveCount(0);
  assert.equal(requests.filter(record => record.method === 'POST').length, 0);
});

test('retrying a failed file read keeps the unsaved draft and its separate reread baseline', async t => {
  let failGet = false;
  const notePath = '/_desktop/files/works/work-1/files/note.txt';
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.method === 'PROPFIND' && (r.path === notePath || r.path === '/_desktop/files/works/work-1/files/')) return { status: 207, body: listing('server version', mtime1), headers: { 'Content-Type': 'application/xml' } };
    if (r.path === notePath && r.method === 'GET') return failGet ? { status: 503 } : { body: 'server version', headers: { 'Last-Modified': mtime1 } };
  });
  await button(page, 'tab-Files').click(); await button(page, 'open-file').click();
  await page.locator('#file-editor').fill('draft stays');
  failGet = true; await button(page, 'refresh-files').click();
  await expect(page.locator('.main-panel')).toContainText('503');
  failGet = false;
  await page.locator('[data-action="retry-file-preview"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('draft stays');
  await expect(page.locator('.file-reread pre')).toHaveText('server version');
  await expect(page.locator('.file-target-toolbar')).toContainText('Unsaved');
  assert.equal(requests.filter(record => record.method === 'PUT').length, 0);
});

test('a chat file link honors the dirty file guard and only navigates after an explicit discard', async t => {
  const root = '/_desktop/files/works/work-1/files/';
  const reply = 'Open [other.txt](piwork-file:/other.txt).';
  const row = (name: string, body: string) => `<d:response><d:href>${root}${name}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${Buffer.byteLength(body)}</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.path === 'works/work-1/sessions/session-1') return { json: { session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
      messages: [{ entryId: 'assistant-1', runId: 'run-1', role: 'assistant', blocks: [{ blockId: 'b1', type: 'text', text: reply }] }], runs: [] } };
    if (r.path === root && r.method === 'PROPFIND') return { status: 207, body: `<d:multistatus xmlns:d="DAV:">${row('note.txt', 'saved note')}${row('other.txt', 'other content')}</d:multistatus>` };
    if (r.path === root + 'note.txt' && r.method === 'PROPFIND') return { status: 207, body: `<d:multistatus xmlns:d="DAV:">${row('note.txt', 'saved note')}</d:multistatus>` };
    if (r.path === root + 'other.txt' && r.method === 'PROPFIND') return { status: 207, body: `<d:multistatus xmlns:d="DAV:">${row('other.txt', 'other content')}</d:multistatus>` };
    if (r.path === root + 'note.txt' && r.method === 'GET') return { body: 'saved note', headers: { 'Last-Modified': mtime1 } };
    if (r.path === root + 'other.txt' && r.method === 'GET') return { body: 'other content', headers: { 'Last-Modified': mtime1 } };
  });
  await button(page, 'tab-Files').click();
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await page.locator('#file-editor').fill('dirty draft');
  const link = page.locator('#workspace-chat a.chat-file-link[data-path="/other.txt"]');
  await link.click();
  await expect(page.locator('#modal')).toContainText('Save your file changes?');
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(page.locator('#file-editor')).toHaveValue('dirty draft');
  assert.equal(new URL(page.url()).hash, '#/work/work-1');
  await link.click();
  await page.locator('#modal').getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page.locator('#file-editor')).toHaveValue('other content');
  assert.equal(requests.filter(record => record.method === 'PUT').length, 0);
});

test('a streamed reply only becomes a link when complete and opens the current file', async t => {
  const root = '/_desktop/files/works/work-1/files/';
  const finalText = '[report](piwork-file:/note.txt)';
  let completed = false;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.path === 'works/work-1/sessions/session-1') return { json: { session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' } },
      messages: completed ? [{ entryId: 'user-1', role: 'user', text: 'produce a file' },
        { entryId: 'assistant-1', runId: 'run-live', role: 'assistant', blocks: [{ blockId: 'b1', type: 'text', text: finalText }] }]
        : [{ entryId: 'user-1', role: 'user', text: 'start' }], runs: [] } };
    if (r.path === 'works/work-1/runs' && r.method === 'POST') return { status: 202, json: { run: { sessionId: 'session-1', runId: 'run-live', state: 1 }, reused: false } };
    if (r.path === 'works/work-1/runs/run-live/events') { completed = true; return { status: 200, body: `${JSON.stringify({ sequence: '1', kind: { $case: 'text', text: { delta: '[report](piwork-file:/not' } } })}\n${JSON.stringify({ sequence: '2', kind: { $case: 'text', text: { delta: 'e.txt)' } } })}\n${JSON.stringify({ sequence: '3', kind: { $case: 'state', state: { state: 4, finalText } } })}\n`, headers: { 'Content-Type': 'application/x-ndjson' } }; }
    if (r.path === 'works/work-1/runs/run-live') return { json: { run: { runId: 'run-live', workId: 'work-1', sessionId: 'session-1', state: 4, finalText } } };
    if (r.method === 'PROPFIND' && (r.path === root || r.path === root + 'note.txt')) return { status: 207, body: listing('streamed file', mtime1), headers: { 'Content-Type': 'application/xml' } };
    if (r.path === root + 'note.txt' && r.method === 'GET') return { body: 'streamed file', headers: { 'Last-Modified': mtime1 } };
  });
  await page.locator('#composer').fill('produce a file');
  await button(page, 'send-message').click();
  // Legacy history and the live stream lack a shared event identity. They can
  // both remain visible while their relationship is explicitly unconfirmed.
  const link = page.locator('a.chat-file-link[data-path="/note.txt"]').first();
  await expect(link).toBeVisible();
  assert.equal(requests.filter(record => record.path.startsWith('/_desktop/files/')).length, 0, 'rendering a reply must not read the workspace');
  await link.click();
  await expect(page.locator('#file-editor')).toHaveValue('streamed file');
  assert.equal(requests.filter(record => record.method === 'POST' && record.path === 'works/work-1/runs').length, 1);
});


test('a revoked file session clears the preview and returns to sign-in', async t => {
  const root = '/_desktop/files/works/work-1/files/';
  let signedOut = false, revoked = false;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (r.path === 'session') return { json: signedOut
      ? { state: 'signed-out', generation: 2, csrf: 'revoked-csrf', coreUrl: 'http://core.test' }
      : { state: 'authenticated', generation: 1, csrf: 'local-session-csrf', coreUrl: 'http://core.test', user: { id: 'owner', account: 'owner', role: 'user' } } };
    if (r.method === 'PROPFIND' && (r.path === root || r.path === root + 'note.txt')) return { status: 207, body: listing('secret file', mtime1), headers: { 'Content-Type': 'application/xml' } };
    if (r.path === root + 'note.txt' && r.method === 'GET') return revoked ? { status: 401, headers: { 'X-Piwork-File-Error': 'AUTH_REQUIRED' } } : { body: 'secret file', headers: { 'Last-Modified': mtime1 } };
  });
  await button(page, 'tab-Files').click();
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('secret file');
  signedOut = true; revoked = true;
  await button(page, 'refresh-files').click();
  await expect(page.getByRole('heading', { name: 'Connect to your Core', exact: true })).toBeVisible();
  await expect(page.locator('#file-editor')).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText('secret file');
  assert.ok(requests.some(record => record.path === 'session'), 'file auth reuses the session readback');
});

test('Core recovery uses a startup gate, relay animation and automatic Work readback', async t => {
  let recovering = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'status') return { json: { health: { available: true }, readiness: { available: true, value: { state: recovering ? 'RECOVERING' : 'READY', ready: !recovering } } } };
    if (r.path === 'works') return { json: { works: [{ id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: recovering ? 'starting' : 'ready' }] } };
  }, false, false, undefined, true);
  await expect(page.locator('.core-startup-page')).toContainText('Core is starting');
  await expect(page.locator('.core-startup-blocks i')).toHaveCount(4);
  await expect(page.locator('.works-toolbar')).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await page.locator('.core-startup-symbol').evaluate(e => getComputedStyle(e).animationName), 'none');
  assert.equal(await page.locator('.core-startup-blocks i').first().evaluate(e => getComputedStyle(e).animationName), 'core-block-relay');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await page.locator('.core-startup-blocks i').first().evaluate(e => getComputedStyle(e).animationName), 'none');
  assert.equal(await page.locator('.core-startup-wait .core-starting-spinner').evaluate(e => getComputedStyle(e).animationName), 'none');
  await page.evaluate(async () => { const locale = await import('/desktop/browser/' + 'locale.js'); locale.chooseLocale('zh-CN'); });
  await expect(page.locator('#core-startup-title')).toHaveText('Core 正在启动');
  recovering = false;
  await page.goto(base + '/#/works');
  await expect(page.locator('.work-row')).toContainText('就绪', { timeout: 8000 });
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('Core readiness failure is a static recoverable startup state', async t => {
  const { page } = await fixture(t, r => r.path === 'status' ? { json: { health: { available: true }, readiness: { available: true, value: { state: 'RUNTIME_UNAVAILABLE', ready: false } } } } : r.path === 'works' ? {json:{works:[]}} : undefined, false, false, undefined, true);
  await expect(page.locator('#core-startup-title')).toHaveText('Core could not become ready');
  await expect(page.locator('.core-startup-blocks,.core-starting-spinner')).toHaveCount(0);
  await expect(button(page,'check-connection')).toBeVisible();
  await button(page, 'connection').click();
  await expect(page.locator('.connection-status-list')).toContainText('Runtime unavailable');
});

test('automatic Work recovery stays observable after one failed attempt and becomes Ready', async t => {
  let observed = 'unknown';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'status') return { json: { health: { available: true }, readiness: { available: true, value: { state: 'READY', ready: true } } } };
    if (r.path === 'works') return { json: { works: [{ id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: observed }] } };
  });
  await page.goto(base + '/#/works');
  await page.evaluate(async () => { const { adapter } = await import('/desktop/browser/' + 'adapter.js'); await adapter.checkConnection(); });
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
  const { page } = await fixture(t, r => r.path === 'status' ? { json: { health: { available: true }, readiness: { available: false, error: 'invalid response' } } } : undefined, false, false, undefined, true);
  await expect(page.locator('#core-startup-title')).toHaveText('Core status is not confirmed');
  await expect(button(page,'check-connection')).toBeVisible();
  await expect(page.locator('.core-starting-spinner')).toHaveCount(0);
});
test('startup recovery gates business entries until Core ready, including a direct Work route', async t => {
  let recovering = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'status') return { json: { health: { available: true }, readiness: { available: true, value: { state: recovering ? 'RECOVERING' : 'READY', ready: !recovering } } } };
    if (r.path === 'works' && recovering) return {json:{works:[{id:'work-1',name:'Recovery Work',desiredState:'running',observedState:'starting'}]}};
  }, false, true, async page => {
    try {
      await expect(page.locator('.core-startup-page')).toContainText('Core is starting');
      for (const hash of ['#/app/work-1/counter/8000','#/works','#/work/work-1']) { await page.evaluate(value=>{location.hash=value},hash); await expect(page.locator('.core-startup-page')).toBeVisible(); }
      await expect(button(page, 'new-work')).toHaveCount(0);
      await expect(button(page, 'work-menu')).toHaveCount(0);
      const result = await api(page, "try { await adapter.lifecycle('work-1','retry'); return 'submitted'; } catch(e) { return e.code; }");
      assert.equal(result, 'CORE_NOT_READY');
    } finally { recovering = false; }
  });
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible({timeout:10000});
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('a recovered Work opens during default preparation while new default Work remains blocked', async t => {
  const {page,requests}=await fixture(t,r=>r.path==='status' ? {json:{health:{available:true},readiness:{available:true,value:{state:'RECOVERING',ready:false}}}} : undefined);
  await expect(page.getByRole('heading',{name:'Recovery Work',exact:true})).toBeVisible();
  await expect(page.locator('.core-startup-page')).toHaveCount(0);
  assert.ok(requests.some(r=>r.path==='works/work-1/sessions' && r.method==='GET'));
  const result=await api(page,"try { await adapter.createWork('new default',{}); return 'submitted'; } catch(e) { return e.code; }");
  assert.equal(result,'CORE_NOT_READY');
  assert.equal(requests.filter(r=>r.path==='works' && r.method==='POST').length,0);
});

test('recovered Work keeps five failed retries in history, never as menu progress rows after reload', async t => {
  const ids = Array.from({length:5},(_,i)=>`retry-history-${i}`);
  const { page, requests } = await fixture(t, r => {
    if(r.path === 'known-operations') return {json:{operations:ids.map(operationId=>({operationId,workId:'work-1',type:'Retry Work',recordedAt:'2026-10-28T10:00:00Z',terminal:true,terminalState:'failed',terminalCheckedAt:'2026-10-28T10:00:01Z'}))}};
    if(r.path.startsWith('operations/retry-history-')) return {json:{operationId:r.path.split('/')[1],workId:'work-1',kind:'retry-work',state:'failed',createdAt:'2026-10-28T10:00:00Z',error:{message:'synthetic old failure'}}};
  });
  for(let pass=0;pass<2;pass++){
    if(pass)await page.reload();
    await expect(button(page,'work-menu')).toBeVisible();await button(page,'work-menu').click();
    await expect(page.locator('.work-menu-task')).toHaveCount(0);
    await button(page,'work-info').click();
    await button(page,'work-history').click();
    await expect(page.locator('#modal.inspector-drawer')).toHaveAttribute('aria-modal', 'false');
    await expect(page.locator('#modal [data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
    const bounds = await page.locator('#modal').boundingBox();
    assert.ok(bounds && Math.abs(bounds.x + bounds.width - 1440) < 2);

    await expect(page.locator('.operation-list > button')).toHaveCount(5);
    await page.locator('[data-action=operation][data-id=retry-history-0]').click();
    await expect(page.locator('.phase-track')).toContainText('failed');
    assert.equal(requests.filter(r=>r.path==='operations/work-1').length,0);
    await button(page,'close-modal').click();
  }
  assert.equal(requests.filter(r=>r.method!=='GET').length,0);
});


test('recovery banner account dropdown keeps its own focus anchor and blocks unsafe actions',async t=>{
 const {page,requests}=await fixture(t,()=>undefined);
 await openSharedChat(page);
 await page.locator('#composer').fill('recovery draft');
 await api(page,"Object.defineProperty(adapter,'coreGate',{configurable:true,get:()=>({blocked:true,phase:'paused'})}); window.dispatchEvent(new Event('resize')); ");
 const trigger=page.locator('#recovery-account-command-mount [data-action=account]');
 await expect(trigger).toBeVisible();
 await trigger.focus(); await page.keyboard.press('Enter');
 const menu=page.locator('[data-menu-scope=global-account]');
 await expect(menu).toBeVisible();
 await page.keyboard.press('Escape'); await expect(trigger).toBeFocused();
 await trigger.click(); await menu.locator('[data-action=about-piwork]').click();
 await expect(page.locator('#modal')).toBeVisible();
 await button(page,'close-modal').click(); await expect(trigger).toBeFocused();
 assert.equal(requests.filter(r=>r.method!=='GET').length,0);
 await api(page,"delete adapter.coreGate; window.dispatchEvent(new Event('resize'));");
 await expect(page.locator('#composer')).toHaveValue('recovery draft');
});

test('default recovery preserves an already verified Work composer without pausing it',async t=>{
 let recovering=false;
 const {page,requests}=await fixture(t,r=>{
  if(r.path==='status')return{json:{health:{available:true},readiness:{available:true,value:{state:recovering?'RECOVERING':'READY',ready:!recovering}}}};
 });
 await openSharedChat(page);await page.locator('#composer').fill('draft kept across Core recovery');
 await page.locator('#composer').evaluate(el=>(window as any).__preservedComposer=el);
 recovering=true;await api(page,'await adapter.checkConnection();');
 await expect(page.locator('#core-recovery-banner')).toHaveCount(0);
 assert(await page.locator('#composer').evaluate(el=>(el.closest('[inert]')===null)));
 assert(await page.locator('#composer').evaluate(el=>el===(window as any).__preservedComposer));
 assert.equal(await page.locator('#composer').inputValue(),'draft kept across Core recovery');
 recovering=false;await api(page,'await adapter.checkConnection();');
 await expect(page.locator('#core-recovery-banner')).toHaveCount(0);
 await expect(page.locator('#composer')).toHaveValue('draft kept across Core recovery');
 assert(await page.locator('#composer').evaluate(el=>el===(window as any).__preservedComposer));
 assert.equal(requests.filter(r=>r.method!=='GET').length,0);
});

test('default recovery keeps a verified Service iframe active without remounting',async t=>{
 let recovering=false;
 const {page,requests}=await fixture(t,r=>{
  if(r.path==='status')return {json:{health:{available:true},readiness:{available:true,value:{state:recovering?'RECOVERING':'READY',ready:!recovering}}}};
  if(r.path.endsWith('/services'))return {json:{services:[{serviceId:'counter',name:'Counter',enabled:true,observedState:'ready',access:{hostname:'counter.w-one.work',ports:[{port:8000,url:'http://counter.w-one.work:8000',name:'http'}]}}]}};
  if(r.path==='service-entries')return {json:{entryId:'core-continuity-entry',origin:'http://service.test',entryUrl:'about:blank',embed:'unknown'}};
  if(r.path==='service-entries/core-continuity-entry')return {json:{embed:'unknown'}};
 });
 await expect(page.locator('iframe')).toHaveCount(1);await page.locator('iframe').evaluate(el=>(window as any).__coreRecoveryFrame=el);
 const writes=requests.filter(r=>r.method!=='GET').length;
 recovering=true;await api(page,'await adapter.checkConnection();');
 await expect(page.locator('#core-recovery-banner')).toHaveCount(0);assert(await page.locator('iframe').evaluate(el=>el===(window as any).__coreRecoveryFrame&&!el.closest('[inert]')));
 recovering=false;await api(page,'await adapter.checkConnection();');await expect(page.locator('#core-recovery-banner')).toHaveCount(0);
 assert(await page.locator('iframe').evaluate(el=>el===(window as any).__coreRecoveryFrame));
 assert.equal(requests.filter(r=>r.method==='POST'&&/works\/.+\/(start|retry|stop)$/.test(r.path)).length,0);
 assert(requests.filter(r=>r.method!=='GET').length>=writes);
});


for (const revocation of ['stopped','deleted','work-denied','service-stopped','service-failed','service-disabled','service-denied','service-removed']) test(`WARN-1 Core recovery revokes ${revocation} iframe without discarding the composer`,async t=>{
 let recovering=false,revoked=false;
 const {page,requests}=await fixture(t,r=>{
  if(r.path==='status')return{json:{health:{available:true},readiness:{available:true,value:{state:recovering?'RECOVERING':'READY',ready:!recovering}}}};
  if(r.path==='works/work-1'&&revoked){
   if(revocation==='work-denied')return{status:403,json:{code:'FORBIDDEN'}};
   if(['stopped','deleted'].includes(revocation))return{json:{id:'work-1',name:'Recovery Work',desiredState:revocation,observedState:revocation}};
  }
  if(r.path.endsWith('/services')){
   if(revoked&&revocation==='service-denied')return{status:403,json:{code:'FORBIDDEN'}};
   return{json:{services:revoked&&revocation==='service-removed'?[]:[{serviceId:'counter',name:'Counter',enabled:!(revoked&&revocation==='service-disabled'),observedState:revoked&&revocation==='service-stopped'?'stopped':revoked&&revocation==='service-failed'?'failed':'ready',access:{hostname:'counter.w-one.work',ports:[{port:8000,url:'http://counter.w-one.work:8000',name:'http'}]}}]}};
  }
  if(r.path==='service-entries')return{json:{entryId:'warn-retained-entry',origin:'http://service.test',entryUrl:'about:blank',embed:'unknown'}};
  if(r.path==='service-entries/warn-retained-entry')return{json:{embed:'unknown'}};
 });
 await expect(page.locator('iframe')).toHaveCount(1);
 await page.locator('#composer').fill('draft survives runtime revocation');
 const composer=await page.locator('#composer').elementHandle();
 recovering=true;await api(page,'await adapter.checkConnection();');
 await expect(page.locator('#core-recovery-banner')).toHaveCount(0);
 revoked=true;
 await api(page,revocation.startsWith('service-')?"await adapter.loadServices('work-1').catch(()=>{});":"await adapter.refreshWorkStatus('work-1',true).catch(()=>{});");
 await expect(page.locator('iframe')).toHaveCount(0);
 assert(await composer!.evaluate(el=>el.isConnected));
 await expect(page.locator('#composer')).toHaveValue('draft survives runtime revocation');
 assert.equal(requests.filter(r=>r.method==='POST'&&/works\/.+\/(start|retry|stop)$/.test(r.path)).length,0);
});

test('WARN-2 failed current Service stays current with Ready Work and becomes history only after Service recovery',async t=>{
 let observed='stopped';
 const {page,requests}=await fixture(t,r=>{
  if(r.path.endsWith('/services'))return{json:{services:[{serviceId:'counter',name:'Counter',enabled:true,observedState:observed,access:{hostname:'counter.w-one.work',ports:[{port:8000,url:'http://counter.w-one.work:8000',name:'http'}]}}]}};
  if(r.path==='works/work-1/services/counter/restart'){observed='failed';return{status:202,json:{operationId:'current-service-restart',workId:'work-1',serviceId:'counter'}};}
  if(r.path==='operations/current-service-restart')return{json:{operationId:'current-service-restart',workId:'work-1',serviceId:'counter',kind:'restart-service',state:'failed',error:{message:'Current restart failed',serviceId:'counter'}}};
 });
 await api(page,"await adapter.operateService('work-1','counter','restart');await adapter.checkOperation('current-service-restart');await adapter.refreshWorkStatus('work-1',true);await adapter.listWorks();await adapter.loadServices('work-1');");
 assert.equal(await api(page,"return adapter.workSynchronizationPending('work-1');"),false);
 await button(page,'work-menu').click();await expect(button(page,'work-current-tasks')).toHaveCount(1);
 await button(page,'work-info').click();
 await button(page,'work-history').click();
 await page.locator('[data-action="history-filter"][data-filter="current"]').click();

 await expect(page.locator('.operation-list [data-id="current-service-restart"]')).toHaveCount(1);
 observed='ready';await api(page,"await adapter.loadServices('work-1');");
 await expect(page.locator('.operation-list [data-id="current-service-restart"]')).toHaveCount(0);
 await page.locator('[data-action="history-filter"][data-filter="history"]').click();
 await expect(page.locator('.operation-list [data-id="current-service-restart"]')).toContainText('failed');
 assert.equal(await api(page,"return adapter.getOperation('current-service-restart').state;"),'failed');
 assert.equal(requests.filter(r=>r.path==='works/work-1/services/counter/restart'&&r.method==='POST').length,1);
});

// redesign-chat-interaction: request identity and interaction contracts, not mockup timers.
test('Chat redesign: icon-only feedback retries the original snapshot and keeps a newer draft',async t=>{
 const accepted=deferred();t.after(()=>accepted.resolve());let posts:any[]=[];
 const {page,requests}=await fixture(t,async r=>{
  if(r.path==='works/work-1/runs'&&r.method==='POST'){const body=JSON.parse(r.body);posts.push(body);if(posts.length===1)return{status:400,json:{code:'INVALID_REQUEST',message:'Rejected fixture'}};await accepted.promise;return{json:{run:{runId:'retry-run',sessionId:'session-1',state:1}}};}
 });
 await page.locator('#composer').fill('original retry prompt');await button(page,'send-message').click();
 const message=page.locator('.message.user').filter({hasText:'original retry prompt'});
 await expect(message.locator('.message-submission.failed')).toBeVisible();await expect(message.locator('.message-submission')).toHaveText('');
 await page.locator('#composer').fill('newer draft');await message.getByRole('button',{name:'Message not sent',exact:true}).click();
 await button(page,'retry-chat-submission').click();await expect(message.locator('.message-submission.sending')).toBeVisible();
 await expect(page.locator('[data-action-status]').filter({hasText:'Retry message'})).toHaveCount(0);
 assert.equal(posts.length,2);assert.equal(posts[1].prompt,posts[0].prompt);assert.notEqual(posts[1].submissionKey,posts[0].submissionKey);
 await expect(message).toHaveCount(1);accepted.resolve();await expect(message.locator('.message-submission')).toHaveCount(0);await expect(page.locator('#composer')).toHaveValue('newer draft');
 await expect(page.locator('[data-action-status]').filter({hasText:'Message accepted'})).toHaveCount(0);
 assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,2);
});

test('Chat redesign: unknown submission checks the original key and never retries a missing mapping',async t=>{
 const {page,requests}=await fixture(t,r=>{
  if(r.path==='works/work-1/runs'&&r.method==='POST')return{abort:true};
  if(r.path.includes('/runs/submissions/'))return{json:{kind:'run',key:r.path.split('/').at(-1),status:'not-found'}};
 });
 await page.locator('#composer').fill('unknown original');await button(page,'send-message').click();
 const message=page.locator('.message.user').filter({hasText:'unknown original'});await expect(message.locator('.message-submission.unknown')).toBeVisible();
 await button(page, 'toggle-composer-editor').click();
 await expect(button(page, 'toggle-composer-editor')).toHaveAttribute('aria-expanded', 'true');
 await expect(page.locator('#composer')).toHaveValue('unknown original');
 await expect(button(page, 'send-message')).toBeDisabled();
 await page.locator('#composer').press('Escape');
 await expect(button(page, 'toggle-composer-editor')).toHaveAttribute('aria-expanded', 'false');
 await expect(page.locator('#composer')).toHaveValue('unknown original');
 await expect(button(page, 'send-message')).toBeDisabled();
 await message.locator('[data-action="chat-submission"]').click();await expect(button(page,'retry-chat-submission')).toHaveCount(0);
 await button(page,'check-chat-submission').click();await expect(message.locator('.message-submission.unknown')).toBeVisible();
 assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,1);
 await expect.poll(()=>requests.filter(r=>r.path.includes('/runs/submissions/')&&r.method==='GET').length).toBe(1);
});

for(const supported of [false,true])test(`Chat redesign: independent stop without a draft or valid model, capability=${supported}`,async t=>{
 const cancel=deferred();t.after(()=>cancel.resolve());
 const {page,requests}=await fixture(t,async r=>{if(r.path==='works/work-1/runs/live-stop/cancel'){await cancel.promise;return{json:{}};}if(r.path.endsWith('/chat-image-capabilities'))return{json:{profile:'chat-images-v1',defaultModel:{modelRef:null,availability:'supported'},models:[]}};});
 await api(page,`const w=adapter.getWork('work-1');w.run={id:'live-stop',sessionId:'session-1',status:'running',cursor:0};adapter.cancelAndSendCapabilities.set(w.id,${supported?1:0});adapter.activeRuns.set(w.id,{confirmed:true,loading:false,error:'',run:w.run});adapter.modelSelection(w.id,'session-1').phase='unknown';adapter.emit();`);
 await page.locator('#composer').fill('');const stop=page.locator('.chat-stop');await expect(stop).toBeEnabled();
 if(supported){
  await page.locator('#composer').fill('Preserved while stopping');
  const bytes=await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url));
  await page.locator('#chat-image-input').setInputFiles({name:'stop-draft.png',mimeType:'image/png',buffer:bytes});
  await expect(page.locator('.chat-image-draft')).toHaveCount(1);await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
  await api(page,`adapter.imageCapabilities.get('work-1').value.defaultModel.availability='unsupported';adapter.emit();`);
  await expect(page.locator('[data-action=send-message]')).toBeDisabled();await expect(stop).toBeEnabled();
 }
 await stop.click();await expect(stop).toBeDisabled();
 await expect.poll(()=>requests.filter(r=>r.path.endsWith('/live-stop/cancel')&&r.method==='POST').length).toBe(1);
 assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,0);cancel.resolve();await expect(stop).toBeDisabled();
 await expect(page.locator('#composer')).toHaveValue(supported?'Preserved while stopping':'');await expect(page.locator('.chat-image-draft')).toHaveCount(supported?1:0);
});

test('Chat redesign: a single inline wait follows prose and moves into the tool summary',async t=>{
 const {page,requests}=await fixture(t,()=>undefined);
 await api(page,`const w=adapter.getWork('work-1');w.run={id:'inline-run',sessionId:'session-1',status:'running',cursor:0};w.sessions[0].messages=[{id:'inline-user',role:'user',text:'Test flow',runId:w.run.id},{id:'inline-text',role:'assistant',text:'A long **safe** reply',runId:w.run.id}];adapter.emit();`);
 await expect(page.locator('.message.assistant .message-text p .reply-slot')).toHaveCount(1);await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
 await api(page,`const w=adapter.getWork('work-1');w.sessions[0].messages.push({id:'inline-tool',runId:w.run.id,role:'assistant',text:'',tool:{id:'one',name:'read',status:'Running',content:'<script>unsafe</script>'}});adapter.emit();`);
 await expect(page.locator('.activity > summary .reply-slot')).toHaveCount(1);await expect(page.locator('#messages .pending-dots')).toHaveCount(1);
 await page.locator('.activity > summary').click();await page.locator('.tool-event > summary').click();
 await page.locator('.tool-result-preview').evaluate(node=>(window as any).__toolPreview=node);
 await page.locator('.tool-raw > summary').click();
 await api(page,`const w=adapter.getWork('work-1');w.sessions[0].messages.at(-1).tool.status='Completed';w.run.status='succeeded';adapter.emit();`);
 await expect(page.locator('#messages .pending-dots')).toHaveCount(0);await expect(page.locator('.tool-raw pre')).toBeVisible();
 assert(await page.locator('.tool-result-preview').evaluate(node=>node===(window as any).__toolPreview));
 await expect(page.locator('.tool-result-preview')).toHaveText('<script>unsafe</script>');assert.equal(await page.locator('#messages script').count(),0);
 await expect(page.locator('.message-execution')).not.toContainText('Run succeeded');
 assert.equal(requests.filter(r=>r.method==='POST').length,0);
});

test('Chat redesign: retry retains images and original settings; unknown retry acceptance is read back once',async t=>{
 const png=await readFile(new URL('../../../../fixtures/chat-images/png.png',import.meta.url));const posts:any[]=[];
 const {page,requests}=await fixture(t,r=>{
  if(r.path.endsWith('/chat-image-capabilities'))return{json:{profile:'chat-images-v1',defaultModel:{modelRef:null,availability:'supported'},models:[]}};
  if(r.path==='works/work-1/runs'&&r.method==='POST'){posts.push(JSON.parse(r.body));return posts.length===1?{status:400,json:{code:'INVALID_REQUEST',message:'Rejected once'}}:{abort:true};}
  if(r.path.includes('/runs/submissions/'))return{json:{kind:'run',key:posts.at(-1).submissionKey,status:'accepted',run:{workId:'work-1',sessionId:'session-1',runId:'retried-image',submissionKey:posts.at(-1).submissionKey,state:4}}};
 });
 await page.locator('#chat-image-input').setInputFiles({name:'retry.png',mimeType:'image/png',buffer:png});await expect(page.locator('.chat-image-drafts')).not.toContainText('Checking');
 await page.locator('#composer').fill('original image caption');await button(page,'send-message').click();await expect(page.locator('.message-submission.failed')).toBeVisible();
 const key=posts[0].submissionKey;await api(page,`adapter.modelSelection('work-1','session-1').thinking='changed';`);
 assert.equal(await api(page,`try{await adapter.retryChatSubmission('work-1','session-1',${JSON.stringify(key)})}catch(e){return e.code}`),'MODEL_NOT_CONFIRMED');assert.equal(posts.length,1);
 await api(page,"adapter.modelSelection('work-1','session-1').thinking='off';adapter.emit();");
 await page.locator('#composer').fill('next text draft');await page.locator('.message-submission.failed button').click();await button(page,'retry-chat-submission').click();
 await expect(page.locator('.message-submission.unknown')).toBeVisible();assert.equal(posts.length,2);assert.deepEqual(posts[0].images,posts[1].images);assert.equal(posts[1].inputMode,'text');
 await page.locator('.message-submission.unknown button').click();await button(page,'check-chat-submission').click();await expect(page.locator('.chat-image-draft')).toHaveCount(0);await expect(page.locator('#composer')).toHaveValue('next text draft');
 assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,2);assert.equal(requests.filter(r=>r.path.includes('/runs/submissions/')).length,1);await expect(page.locator('.message.user').filter({hasText:'original image caption'})).toHaveCount(1);
});

test('Chat redesign: failed retry uses the captured Service context and rejects late acceptance after identity change',async t=>{
 const gate=deferred();t.after(()=>gate.resolve());const posts:any[]=[];
 const {page}=await fixture(t,async r=>{if(r.path==='works/work-1/runs'&&r.method==='POST'){posts.push(JSON.parse(r.body));if(posts.length===1)return{status:400,json:{code:'INVALID_REQUEST',message:'Rejected'}};await gate.promise;return{json:{run:{workId:'work-1',sessionId:'session-1',runId:'old-identity',state:1}}};}});
 await api(page,`const w=adapter.getWork('work-1');w.services.push({id:'source-context',name:'Source',domain:'original.local',enabled:false,observed:'Stopped',ports:[]});adapter.selectedService='source-context';try{await adapter.send('work-1','session-1','Original context',true,'text')}catch{}`);
 await api(page,`adapter.getWork('work-1').services.find(s=>s.id==='source-context').domain='changed.local';`);
 const key=posts[0].submissionKey;
 await api(page,`window.retryResult=adapter.retryChatSubmission('work-1','session-1',${JSON.stringify(key)}).catch(e=>e.code);`);
 await expect.poll(()=>posts.length).toBe(2);assert.equal(posts[1].prompt,posts[0].prompt);assert.match(posts[1].prompt,/original\.local/);
 await api(page,'adapter.clearIdentity();');gate.resolve();
 assert.equal(await page.evaluate(()=>(window as any).retryResult),'CONNECTION_CHANGED');assert.equal(await api(page,'return adapter.state.works.length'),0);
});

test('Chat redesign: cancellation failure retains draft, error, and original target without creating a Run',async t=>{
 const {page,requests}=await fixture(t,r=>{if(r.path.endsWith('/cancel'))return{status:503,json:{code:'RUNTIME_UNAVAILABLE',message:'Cancel observation unavailable'}};});
 await api(page,`const w=adapter.getWork('work-1');w.run={id:'stop-error',sessionId:'session-1',status:'running',cursor:0};adapter.emit();`);
 await page.locator('#composer').fill('Keep draft');await page.locator('.chat-stop').click();await expect(page.locator('#app')).toContainText('Cancel observation unavailable');await expect(page.locator('#composer')).toHaveValue('Keep draft');
 assert.equal(await api(page,"return adapter.getWork('work-1').run.status"),'running');assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,0);
});

for(const ending of ['A long plain paragraph.','- first\n- second','| A | B |\n| --- | --- |\n| one | two |','```js\nconst value = 1;\n```'])test(`Chat redesign: Markdown tail stays outside raw code and tables (${ending.slice(0,12)})`,async t=>{
 const {page}=await fixture(t,()=>undefined);
 await api(page,`const w=adapter.getWork('work-1');w.run={id:'markdown-tail',sessionId:'session-1',status:'running',cursor:0};w.sessions[0].messages=[{id:'md-user',role:'user',text:'Read',runId:w.run.id},{id:'md-answer',role:'assistant',text:${JSON.stringify(ending)},runId:w.run.id}];adapter.emit();`);
 await expect(page.locator('#messages .reply-slot')).toHaveCount(1);await expect(page.locator('pre .reply-slot,table .reply-slot')).toHaveCount(0);await expect(page.locator('.reply-slot')).toHaveText('');
 await api(page,"adapter.getWork('work-1').run.status='succeeded';adapter.emit();");await expect(page.locator('#messages .reply-slot')).toHaveCount(0);
});

test('Chat redesign: narrow message feedback stays readable and keyboard accessible across Chat layouts',async t=>{
 const {page}=await fixture(t,r=>{
  if(r.path==='works/work-1/runs'&&r.method==='POST')return{status:400,json:{code:'INVALID_REQUEST',message:'This message was explicitly rejected by the fixture.'}};
  if(r.path.endsWith('/services'))return{json:{services:[{serviceId:'service-a',name:'Tool A',enabled:true,observedState:'ready',access:{hostname:'a.work.test',ports:[{port:80,url:'http://a.work.test',name:'web'}]}}]}};
  if(r.path==='service-entries')return{json:{entryId:'entry-a',origin:base,basePath:'/_desktop/geometry-app/',entryUrl:base+'/_desktop/geometry-app/',embed:'allowed'}};
  if(r.path==='service-entries/entry-a')return{json:{embed:'allowed'}};
  if(r.path==='/_desktop/geometry-app/')return{body:'<html><body style="font:14px system-ui;padding:32px;background:#f5f7fa;color:#34455b"><h2>Original Service</h2><p>Service state remains in the same frame.</p><input aria-label="Service draft" value="Unsaved service draft"></body></html>',headers:{'Content-Type':'text/html'}};
 });
 await openSharedChat(page);
 await page.locator('#composer').fill('A long message '.repeat(24));await button(page,'send-message').click();await expect(page.locator('.message-submission.failed')).toBeVisible();
 await mkdir('dist/chat-interaction-ui',{recursive:true});
 for(const width of [1440,360]){
  await page.setViewportSize({width,height:900});await openSharedChat(page);await page.locator('.message-submission.failed button').click();await expect(page.locator('#modal')).toBeVisible();
  const box=await page.locator('#modal').boundingBox();assert(box&&box.x>=0&&box.x+box.width<=width+1,'Message popover exceeds viewport');
  await page.screenshot({path:`dist/chat-interaction-ui/message-${width}.png`});await page.keyboard.press('Escape');await expect(page.locator('#modal')).toHaveCount(0);await expect(page.locator('.message-submission.failed button')).toBeFocused();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 }
 const png=(await readFile(new URL('../../../../fixtures/chat-images/png.png', import.meta.url))).toString('base64');
 await api(page,`const s=adapter.getWork('work-1').sessions[0];s.messages.unshift({id:'geometry-image',role:'user',text:'',pendingImages:[{mimeType:'image/png',data:${JSON.stringify(png)}}]},{id:'geometry-tool',role:'assistant',text:'',tool:{id:'geometry-read',name:'read',status:'Completed',content:'Safe public result '.repeat(80)}});adapter.emit();`);
 await page.locator('.activity > summary').click();await page.locator('.tool-event > summary').click();
 for(const layout of ['chat','focus','service']){
  await page.setViewportSize({width:1440,height:900});
  if(layout==='focus')await button(page,'focus-chat').click();
  if(layout==='service'){await button(page,'restore-layout').click();await button(page,'tab-Services').click();await expect(page.locator('iframe')).toBeVisible();await expect(page.frameLocator('iframe').getByRole('heading',{name:'Original Service'})).toBeVisible();}
  for(const width of [1440,360]){
   await page.setViewportSize({width,height:900});
   await openSharedChat(page);
   await expect(page.locator('#composer')).toHaveValue('A long message '.repeat(24));
   await expect(page.locator('.tool-result-preview')).toBeVisible();
   await page.locator('.message-submission.failed button').click();
   const box=await page.locator('#modal').boundingBox();assert(box&&box.x>=0&&box.x+box.width<=width+1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.screenshot({path:`dist/chat-interaction-ui/${layout}-${width}.png`});await page.keyboard.press('Escape');
   await page.locator('.pending-chat-image').scrollIntoViewIfNeeded();await expect(page.locator('.pending-chat-image')).toBeVisible();
   await page.screenshot({path:`dist/chat-interaction-ui/${layout}-${width}-content.png`});
  }
 }
 await page.emulateMedia({reducedMotion:'reduce'});
 await api(page,`const s=adapter.getWork('work-1').sessions[0];s.messages.at(-1).submission.phase='sending';adapter.emit();`);
 assert.equal(await page.locator('.message-submission.sending svg').evaluate(el=>getComputedStyle(el).animationName),'none');
 await page.locator('.message-submission.sending').focus();
 assert.ok(await page.locator('.message-submission.sending').evaluate(el=>parseFloat(getComputedStyle(el).outlineWidth)>=2));
});


test('Chat redesign: streamed output retains the reading anchor, selection and expanded tools',async t=>{
 const {page,requests}=await fixture(t,()=>undefined);
 await api(page,`const w=adapter.getWork('work-1');w.run={id:'reading-run',sessionId:'session-1',status:'running',cursor:0};w.sessions[0].messages=[...Array.from({length:30},(_,i)=>({id:'reading-'+i,role:'assistant',text:'Saved paragraph '+i+'\\n\\n'+'A long saved line. '.repeat(30)})),{id:'reading-tool',runId:w.run.id,role:'assistant',text:'',tool:{id:'reading-read',name:'read',status:'Running',content:'Public preview'}},{id:'reading-live',runId:w.run.id,role:'assistant',text:'Streaming prose'}];adapter.emit();`);
 await page.locator('.activity > summary').click();await page.locator('.tool-event > summary').click();await page.locator('.tool-raw > summary').click();
 await page.locator('#composer').fill('Keep selected draft');
 await page.locator('#composer').evaluate((input:HTMLTextAreaElement)=>{input.setSelectionRange(5,13);(window as any).__readingInput=input;(window as any).__readingTool=document.querySelector('.tool-event');});
 await page.locator('#messages').evaluate(el=>{el.scrollTop=300;el.dispatchEvent(new Event('scroll'));});
 const anchor=page.locator('.message.assistant').filter({hasText:'Saved paragraph 2'}).first();const before=(await anchor.boundingBox())!.y;
 await api(page,`const w=adapter.getWork('work-1');w.sessions[0].messages.at(-1).text+=' More real output.'.repeat(40);w.sessions[0].messages.find(m=>m.tool).tool.status='Completed';w.run.status='succeeded';adapter.emit();`);
 assert.ok(Math.abs((await anchor.boundingBox())!.y-before)<3);
 assert.equal(await page.evaluate(()=>document.querySelector('#composer')===(window as any).__readingInput&&document.querySelector('.tool-event')===(window as any).__readingTool),true);
 assert.deepEqual(await page.locator('#composer').evaluate((input:HTMLTextAreaElement)=>[input.selectionStart,input.selectionEnd]),[5,13]);
 assert.equal(await page.locator('.tool-raw').evaluate((el:HTMLDetailsElement)=>el.open),true);
 await button(page,'scroll-bottom').click();assert.equal(requests.filter(r=>r.method==='POST').length,0);
 await expect(button(page,'scroll-bottom')).toHaveCount(0);await expect(page.locator('#composer')).toHaveValue('Keep selected draft');
});

test('Chat redesign: failed message popovers keep independent anchors and keyboard return focus',async t=>{
 const {page,requests}=await fixture(t,r=>r.path==='works/work-1/runs'&&r.method==='POST'?{status:400,json:{code:'INVALID_REQUEST',message:'Explicit rejection'}}:undefined);
 for(const text of ['First rejected message','Second rejected message']){
  await page.locator('#composer').fill(text);await button(page,'send-message').click();await expect(page.locator('.message.user').filter({hasText:text}).locator('.message-submission.failed')).toBeVisible();
 }
 const second=page.locator('.message.user').filter({hasText:'Second rejected message'}).locator('[data-action=chat-submission]');
 await second.focus();await page.keyboard.press('Enter');await expect(page.locator('#modal')).toBeVisible();
 assert.deepEqual(await page.locator('[data-action=chat-submission]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-expanded'))),['false','true']);
 await page.keyboard.press('Escape');await expect(second).toBeFocused();
 assert.equal(requests.filter(r=>r.path==='works/work-1/runs'&&r.method==='POST').length,2);
});

test('Chat redesign: late retry rejection cannot replace another message recovery or its retry target',async t=>{
 const gate=deferred();t.after(()=>gate.resolve());const posts:any[]=[];
 const {page}=await fixture(t,async r=>{
  if(r.path==='works/work-1/runs'&&r.method==='POST'){
   posts.push(JSON.parse(r.body));if(posts.length===3){await gate.promise;return{status:400,json:{code:'INVALID_REQUEST',message:'Late A rejection'}};}
   return{status:400,json:{code:'INVALID_REQUEST',message:posts.length===1?'A rejection':'B rejection'}};
  }
 });
 for(const text of ['Message A','Message B']){await page.locator('#composer').fill(text);await button(page,'send-message').click();await expect(page.locator('.message.user').filter({hasText:text}).locator('.message-submission.failed')).toBeVisible();}
 const a=page.locator('.message.user').filter({hasText:'Message A'}),b=page.locator('.message.user').filter({hasText:'Message B'});
 await a.locator('[data-action=chat-submission]').click();await button(page,'retry-chat-submission').click();await expect.poll(()=>posts.length).toBe(3);
 if(await page.locator('#modal').count())await page.locator('#composer').focus();
 await b.locator('[data-action=chat-submission]').click();await expect(page.locator('#modal')).toContainText('B rejection');
 gate.resolve();await expect(a.locator('.message-submission.failed')).toBeVisible();
 await expect(page.locator('#modal')).toContainText('B rejection');await expect(page.locator('#modal')).not.toContainText('Late A rejection');assert.equal(posts.length,3);
 await button(page,'retry-chat-submission').click();await expect.poll(()=>posts.length).toBe(4);assert.equal(posts[3].prompt,'Message B');assert.equal(posts[2].prompt,'Message A');
 await expect(a).toHaveCount(1);await expect(b).toHaveCount(1);await expect(page.locator('#composer')).toHaveValue('Message B');
});

test('Chat redesign: earlier adjacent calls keep the original tool nodes, expanded layers and focus',async t=>{
 const {page,requests}=await fixture(t,()=>undefined);
 await api(page,"const w=adapter.getWork('work-1');w.sessions[0].messages=[{id:'later-call',runId:'same-run',role:'assistant',text:'',tool:{id:'later',name:'read',status:'Completed',content:'Later public result'}}];adapter.emit();");
 await page.locator('#composer').fill('Preserved tool reading draft');await page.locator('#composer').evaluate((input:HTMLTextAreaElement)=>input.setSelectionRange(3,13));
 await page.locator('.activity > summary').click();await page.locator('.tool-event > summary').click();await page.locator('.tool-raw > summary').click();
 const tool=page.locator('.tool-event').filter({hasText:'Later public result'}),raw=tool.locator('.tool-raw > summary');
 await tool.evaluate(n=>{(window as any).__originalTool=n;(window as any).__originalRaw=n.querySelector('.tool-raw');});await expect(raw).toBeFocused();
 await api(page,"adapter.getWork('work-1').sessions[0].messages.unshift({id:'earlier-call',runId:'same-run',role:'assistant',text:'',tool:{id:'earlier',name:'read',status:'Completed',content:'Earlier public result'}});adapter.emit();");
 assert.equal(await tool.evaluate(n=>n===(window as any).__originalTool&&n.querySelector('.tool-raw')===(window as any).__originalRaw),true);
 for(const detail of [page.locator('.activity'),tool,tool.locator('.tool-raw')])assert.equal(await detail.evaluate((n:HTMLDetailsElement)=>n.open),true);
 await expect(raw).toBeFocused();await expect(page.locator('#composer')).toHaveValue('Preserved tool reading draft');assert.deepEqual(await page.locator('#composer').evaluate((input:HTMLTextAreaElement)=>[input.selectionStart,input.selectionEnd]),[3,13]);
 await api(page,"adapter.getWork('work-1').sessions[0].messages.push({id:'newer-call',runId:'same-run',role:'assistant',text:'',tool:{id:'newer',name:'read',status:'Completed',content:'Newer public result'}});adapter.emit();");
 assert.equal(await tool.evaluate(n=>n===(window as any).__originalTool),true);await expect(raw).toBeFocused();assert.equal(requests.filter(r=>r.method==='POST').length,0);
});

test('Chat redesign: a later successful retry consumes its snapshot after repeated explicit rejection',async t=>{
 let posts=0;
 const {page}=await fixture(t,r=>r.path==='works/work-1/runs'&&r.method==='POST'?(++posts<3?{status:400,json:{code:'INVALID_REQUEST',message:'Explicit rejection'}}:{json:{run:{workId:'work-1',sessionId:'session-1',runId:'accepted-third',state:1}}}):undefined);
 await page.locator('#composer').fill('The original message');await button(page,'send-message').click();
 for(let i=0;i<2;i++){await page.locator('.message-submission.failed button').click();await button(page,'retry-chat-submission').click();if(i===0)await expect(page.locator('.message-submission.failed')).toBeVisible();}
 await expect(page.locator('.message-submission')).toHaveCount(0);await expect(page.locator('#composer')).toHaveValue('');assert.equal(posts,3);
});

for(const width of [1440,360])test(`Chat redesign: tool and raw reading anchors survive earlier calls at ${width}px`,async t=>{
 const {page,requests}=await fixture(t,()=>undefined);
 await openSharedChat(page);await page.setViewportSize({width,height:900});await openSharedChat(page);
 const prose=(side:string)=>Array.from({length:12},(_,i)=>({id:`${side}-${i}`,role:'assistant',text:`${side} ${i} `+'Saved prose. '.repeat(25)}));
 const messages=[...prose('before'),{id:'target-call',runId:'reading-run',role:'assistant',text:'',tool:{id:'target',name:'read',status:'Completed',content:'Public tool line.\n'.repeat(120)}},...prose('after')];
 await api(page,`adapter.getWork('work-1').sessions[0].messages=${JSON.stringify(messages)};adapter.emit();`);
 await page.locator('#composer').fill('Keep this reading draft');await page.locator('#composer').evaluate((input:HTMLTextAreaElement)=>input.setSelectionRange(5,12));
 await page.locator('.activity > summary').click();await page.locator('.tool-event > summary').click();await page.locator('.tool-raw > summary').click();
 const tool=page.locator('.tool-event').filter({hasText:'Public tool line.'}),raw=tool.locator('.tool-raw');
 await tool.evaluate(n=>{(window as any).__anchorTool=n;(window as any).__anchorRaw=n.querySelector('.tool-raw');});
 for(const [index,target] of [tool,raw].entries()){
  await raw.locator('summary').focus();
  await target.evaluate((n,index)=>{const pane=document.querySelector<HTMLElement>('#messages')!;pane.scrollTop+=n.getBoundingClientRect().top-pane.getBoundingClientRect().top-(index===0?20:-80);pane.dispatchEvent(new Event('scroll'));},index);
  const before=(await target.boundingBox())!.y;
  await api(page,`const s=adapter.getWork('work-1').sessions[0],at=s.messages.findIndex(m=>m.id==='target-call');s.messages.splice(at,0,{id:'older-${index}',runId:'reading-run',role:'assistant',text:'',tool:{id:'older-${index}',name:'read',status:'Completed',content:'Earlier public result'}});s.messages.find(m=>m.id==='target-call').tool.content+='New public result tail.';adapter.emit();`);
  const after=(await target.boundingBox())!.y;
  assert.ok(Math.abs(after-before)<2,`Visible ${index===0?'tool':'raw'} anchor moved ${after-before}px at ${width}px`);
  assert.equal(await tool.evaluate(n=>n===(window as any).__anchorTool&&n.querySelector('.tool-raw')===(window as any).__anchorRaw),true);
  for(const detail of [page.locator('.activity'),tool,raw])assert.equal(await detail.evaluate((n:HTMLDetailsElement)=>n.open),true);
  await expect(raw.locator('summary')).toBeFocused();await expect(page.locator('#composer')).toHaveValue('Keep this reading draft');
  assert.deepEqual(await page.locator('#composer').evaluate((input:HTMLTextAreaElement)=>[input.selectionStart,input.selectionEnd]),[5,12]);
 }
 await button(page,'scroll-bottom').click();await expect(button(page,'scroll-bottom')).toHaveCount(0);assert.equal(requests.filter(r=>r.method==='POST').length,0);
});

test('Chat history: consecutive Send completion and refresh keep confirmed turn order',async t=>{
 const turns:{runId:string;prompt:string;key:string}[]=[];
 const session={workId:'work-1',sessionId:'session-1',modelPreference:null,source:{kind:'chat'}};
 const run=(n:number)=>({workId:'work-1',sessionId:'session-1',runId:`run-${n}`,submissionKey:turns[n-1]?.key,state:4});
 const segments=()=>turns.flatMap((turn,index)=>[
  {entryId:`${turn.runId}-user`,entryOrder:index*2,role:'user',runId:turn.runId,blockId:`${turn.runId}-user-0`,blockIndex:0,blockCount:1,type:'text',text:turn.prompt,byteOffset:0,totalBytes:Buffer.byteLength(turn.prompt),complete:true},
  {entryId:`reply-${index}`,entryOrder:index*2+1,role:'assistant',runId:turn.runId,blockId:`reply-${index}-0`,blockIndex:0,blockCount:1,type:'text',text:`Reply ${index+1}`,byteOffset:0,totalBytes:Buffer.byteLength(`Reply ${index+1}`),complete:true,streamId:`${turn.runId}-text-1`,streamOffset:0},
 ]);
 const {page,requests}=await fixture(t,r=>{
  if(r.path.endsWith('/history-capabilities'))return{json:{contractVersion:1,profile:'session-history-v1',pageBytes:524288}};
  if(r.path==='works/work-1/runs/active')return{json:{run:null}};
  if(r.path==='works/work-1/runs'&&r.method==='POST'){
   const body=JSON.parse(r.body),n=turns.length+1;turns.push({runId:`run-${n}`,prompt:body.prompt,key:body.submissionKey});return{json:{run:{...run(n),state:1}}};
  }
  const match=/\/runs\/run-(\d+)(\/events)?$/.exec(r.path);
  if(match){const n=Number(match[1]);return match[2]?{body:[{sequence:1,kind:{$case:'text',text:{delta:`Reply ${n}`}}},{sequence:2,kind:{$case:'state',state:{state:4}}}].map(e=>JSON.stringify(e)+'\n').join('')}:{json:{run:run(n)}};}
  if(r.path.endsWith('/history')){
   const query=new URLSearchParams(r.search),runId=query.get('runId');
   return{json:{contractVersion:1,session,snapshotId:query.get('snapshot')||`snapshot-${turns.length}`,segments:segments().filter(part=>!runId||part.runId===runId),runs:turns.map((_,index)=>({...run(index+1),resultRef:null})),hasMore:false,nextCursor:null}};
  }
 });
 for(let n=1;n<=3;n++){
  await page.locator('#composer').fill(`Question ${n}`);await button(page,'send-message').click();
  await expect.poll(()=>api(page,`const messages=adapter.getWork('work-1').sessions[0].messages;return messages.length===${n*2}&&messages.every(m=>m.historyStored&&!m.historyOrderUnconfirmed&&!m.historyRecoveryUnconfirmed);`)).toBe(true);
 }
 await expect(page.locator('.messages .message-text')).toHaveText(['Question 1','Reply 1','Question 2','Reply 2','Question 3','Reply 3']);
 await expect(page.locator('.message-history-status')).toHaveCount(0);
 await page.reload();await expect(page.locator('.messages .message-text')).toHaveText(['Question 1','Reply 1','Question 2','Reply 2','Question 3','Reply 3']);
 await expect(page.locator('.message-history-status')).toHaveCount(0);
 assert.equal(requests.filter(r=>r.method==='POST'&&r.path.endsWith('/runs')).length,3);
});

test('Paged message identity: a fixed Agent without live coordinates shows one answer and one Run', async t => {
 const posts:any[]=[];
 const session={workId:'work-1',sessionId:'session-1',modelPreference:null,source:{kind:'chat'}};
 const run=(state=4)=>({workId:'work-1',sessionId:'session-1',runId:'run-1',submissionKey:posts[0]?.submissionKey,state,finalText:state===4?'Reply':''});
 const segments=()=>[
  {entryId:'run-1-user',entryOrder:0,role:'user',runId:'run-1',blockId:'run-1-user-0',blockIndex:0,blockCount:1,type:'text',text:'Question',byteOffset:0,totalBytes:Buffer.byteLength('Question'),complete:true},
  {entryId:'saved-reply',entryOrder:1,role:'assistant',runId:'run-1',blockId:'saved-reply-0',blockIndex:0,blockCount:1,type:'text',text:'Reply',byteOffset:0,totalBytes:Buffer.byteLength('Reply'),complete:true},
 ];
 const {page,requests}=await fixture(t,r=>{
  if(r.path.endsWith('/history-capabilities'))return{json:{contractVersion:1,profile:'session-history-v1',pageBytes:524288}};
  if(r.path==='works/work-1/runs'&&r.method==='POST'){posts.push(JSON.parse(r.body));return{json:{run:run(1)}};}
  if(/^works\/work-1\/runs\/run-1$/.test(r.path))return{json:{run:run()}};
  if(r.path==='works/work-1/runs/run-1/events')return{body:[{sequence:1,kind:{$case:'text',text:{delta:'Reply'}}},{sequence:2,kind:{$case:'state',state:{state:4,finalText:'Reply'}}}].map(event=>JSON.stringify(event)+'\n').join(''),headers:{'Content-Type':'application/x-ndjson'}};
  if(r.path.endsWith('/history'))return{json:{contractVersion:1,session,snapshotId:'frozen',segments:segments(),runs:posts.length?[{...run(),resultRef:null}]:[],hasMore:false,nextCursor:null}};
 });
 await page.locator('#composer').fill('Question');await button(page,'send-message').click();
 await expect.poll(()=>api(page,`const messages=adapter.getWork('work-1').sessions[0].messages;return messages.length===2&&messages.every(m=>m.text&&!m.historyRecoveryUnconfirmed);`)).toBe(true);
 await expect(page.locator('#messages .message.user')).toHaveCount(1);await expect(page.locator('#messages .message.assistant')).toHaveCount(1);
 await api(page,`await adapter.loadSession('work-1','session-1');await adapter.loadSession('work-1','session-1');`);
 await expect(page.locator('#messages .message.user')).toHaveCount(1);await expect(page.locator('#messages .message.assistant')).toHaveCount(1);
 await page.reload();await expect(page.locator('#messages .message.user')).toHaveCount(1);await expect(page.locator('#messages .message.assistant')).toHaveCount(1);
 assert.equal(posts.length,1);
 assert.equal(requests.filter(r=>r.method==='POST'&&r.path==='works/work-1/runs').length,1);
});

test('Paged message identity: saved prefixes, split blocks and final takeover keep the reading prose', async t => {
 const paragraphs=Array.from({length:180},(_,index)=>`Paragraph ${String(index).padStart(3,'0')} ${'Reading prose. '.repeat(6)}`),text=paragraphs.join('\n\n');
 const session={workId:'work-1',sessionId:'session-1',modelPreference:null,source:{kind:'chat'}};
 let stage=0,savedSegments:any[]=[];
 const encoder=new TextEncoder();
 const block=(entryId:string,blockId:string,value:string,index:number,count:number,order=2)=>({entryId,entryOrder:order,role:'assistant',runId:'run-1',blockId,blockIndex:index,blockCount:count,type:'text',text:value,byteOffset:0,totalBytes:encoder.encode(value).length,complete:true});
 const {page}=await fixture(t,r=>{
  if(r.path.endsWith('/history-capabilities'))return{json:{contractVersion:1,profile:'session-history-v1',pageBytes:524288}};
  if(/^works\/work-1\/runs\/run-1$/.test(r.path))return{json:{run:{workId:'work-1',sessionId:'session-1',runId:'run-1',state:4,finalText:text}}};
  if(r.path.endsWith('/history'))return{json:{contractVersion:1,session,snapshotId:`frozen-${stage}`,segments:[{entryId:'run-1-user',entryOrder:0,role:'user',runId:'run-1',blockId:'run-1-user-0',blockIndex:0,blockCount:1,type:'text',text:'Question',byteOffset:0,totalBytes:8,complete:true},...savedSegments],runs:[],hasMore:false,nextCursor:null}};
 });
 await api(page,`const s=adapter.getWork('work-1').sessions[0],sources=adapter.liveSources('work-1','session-1');
  sources.acceptInput({id:'run-1-user',runId:'run-1',role:'user',text:'Question'});sources.begin('run-1',0);sources.text('run-1',1,${JSON.stringify(text)});
  s.messages=[{id:'run-1-user',runId:'run-1',role:'user',text:'Question'},{id:'run-1-text-1',runId:'run-1',role:'assistant',text:${JSON.stringify(text)}},{id:'run-1-tool-live',runId:'run-1',role:'assistant',text:'',tool:{id:'call-1',name:'read',status:'Completed',content:'Public tool output.\\n'.repeat(40)}}];adapter.emit();`);
 await page.locator('#composer').fill('Keep this reading draft');await page.locator('#composer').evaluate((input:HTMLTextAreaElement)=>input.setSelectionRange(4,11));
 await page.locator('.activity > summary').click();await page.locator('.tool-event > summary').click();
 const visible=()=>page.evaluate(()=>{const pane=document.querySelector<HTMLElement>('#messages')!,box=pane.getBoundingClientRect(),range=document.caretRangeFromPoint?.(box.left+24,box.top+2),node=range?.startContainer;
  return node?(node.textContent||'').slice(range!.startOffset,range!.startOffset+32):undefined;});
 const stmt=()=>api(page,`const s=adapter.getWork('work-1').sessions[0];return {draft:document.querySelector('#composer').value,selection:[document.querySelector('#composer').selectionStart,document.querySelector('#composer').selectionEnd],open:[...document.querySelectorAll('details')].filter(d=>d.open).length,joined:s.messages.filter(m=>m.role==='assistant'&&!m.tool).map(m=>m.text).join('')};`);
 await page.evaluate(()=>{const pane=document.querySelector<HTMLElement>('#messages')!,node=document.querySelector<HTMLElement>('[data-message-key$=":run-1-text-1"]')!;pane.scrollTop+=node.getBoundingClientRect().top-pane.getBoundingClientRect().top+520;pane.dispatchEvent(new Event('scroll'));});
 const before=await visible();assert.ok(before);
 for(const [next,cuts] of [[900,[900]],[1800,[900,1800]],[text.length,[900,1800,text.length]]] as const){
  stage++;
  savedSegments=cuts.length===1&&next<text.length
   ?[block('saved-live','saved-live-0',text.slice(0,next),0,1)]
   :cuts.map((cut,index)=>block('saved-final',`saved-final-${index}`,text.slice(index?cuts[index-1]:0,cut),index,cuts.length));
  await api(page,`adapter.historyProjection('work-1','session-1').clear();await adapter.loadSavedRun('work-1',{id:'run-1',sessionId:'session-1',status:'succeeded',cursor:9,created:'2026-10-30T00:00:00Z'});`);
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const afterMeasure=await visible(),state=await stmt();
  assert.equal(afterMeasure,before,`same reading prose after stage ${stage}`);
  assert.equal(state.draft,'Keep this reading draft');assert.deepEqual(state.selection,[4,11]);
  assert.ok(state.open>=2,'Activity and raw tool stay expanded');
  assert.equal(state.joined,text,`saved prefix and one uncovered tail never duplicate content at stage ${stage}`);
 }
 await expect(page.locator('#composer')).toHaveValue('Keep this reading draft');
});

test('Paged message identity: failed output keeps a saved prefix and one uncovered tail', async t => {
 const posts:any[]=[];
 const session={workId:'work-1',sessionId:'session-1',modelPreference:null,source:{kind:'chat'}};
 let finished=false;
 const run=()=>({workId:'work-1',sessionId:'session-1',runId:'run-1',submissionKey:posts[0]?.submissionKey,state:finished?5:1,finalText:'',...(finished?{error:{code:'INTERNAL_ERROR',message:'Synthetic failure'}}:{})});
 const segments=()=>[
  {entryId:'run-1-user',entryOrder:0,role:'user',runId:'run-1',blockId:'run-1-user-0',blockIndex:0,blockCount:1,type:'text',text:'Question',byteOffset:0,totalBytes:Buffer.byteLength('Question'),complete:true},
  {entryId:'saved-prefix',entryOrder:1,role:'assistant',runId:'run-1',blockId:'saved-prefix-0',blockIndex:0,blockCount:1,type:'text',text:'Rep',byteOffset:0,totalBytes:3,complete:true},
 ];
 const {page,requests}=await fixture(t,r=>{
  if(r.path.endsWith('/history-capabilities'))return{json:{contractVersion:1,profile:'session-history-v1',pageBytes:524288}};
  if(r.path==='works/work-1/runs'&&r.method==='POST'){posts.push(JSON.parse(r.body));return{json:{run:run()}};}
  if(/^works\/work-1\/runs\/run-1$/.test(r.path))return{json:{run:run()}};
  if(r.path==='works/work-1/runs/run-1/events'){finished=true;return{body:[{sequence:1,kind:{$case:'text',text:{delta:'Reply'}}},{sequence:2,kind:{$case:'state',state:{state:5,finalText:''}}}].map(event=>JSON.stringify(event)+'\n').join(''),headers:{'Content-Type':'application/x-ndjson'}};}
  if(r.path.endsWith('/history'))return{json:{contractVersion:1,session,snapshotId:'frozen',segments:finished?segments():[],runs:finished?[{...run(),resultRef:null}]:[],hasMore:false,nextCursor:null}};
 });
 await page.locator('#composer').fill('Question');await button(page,'send-message').click();
 const assistant=()=>api(page,`return adapter.getWork('work-1').sessions[0].messages.filter(m=>m.role==='assistant'&&!m.tool).map(m=>m.text).join('')`);
 await expect.poll(assistant).toBe('Reply');
 await expect.poll(()=>api(page,`return adapter.getWork('work-1').sessions[0].messages.some(m=>m.id==='saved-prefix-0');`)).toBe(true);
 assert.equal(await assistant(),'Reply');
 await api(page,`await adapter.loadSession('work-1','session-1');await adapter.loadSession('work-1','session-1');`);
 assert.equal(await assistant(),'Reply');
 await expect(page.locator('#messages .message.user')).toHaveCount(1);
 assert.equal(posts.length,1);
 assert.equal(requests.filter(r=>r.method==='POST'&&r.path==='works/work-1/runs').length,1);
});

for(const [width,locale]of [[1440,'en'],[360,'zh-CN']]as const)test(`Chat history: real uncertainty uses message icons and scoped read-only recovery at ${width}px`,async t=>{
 const runId='run-original',userId=`${runId}-user`,toolId=`${runId}-tool-call-1`;
 const session={workId:'work-1',sessionId:'session-1',modelPreference:null,source:{kind:'chat'}};
 const segment=(entryId:string,role:string,text:string,entryOrder:number,extra:Record<string,unknown>={})=>({entryId,role,text,entryOrder,runId,blockId:`${entryId}-0`,blockIndex:0,blockCount:1,type:'text',byteOffset:0,totalBytes:Buffer.byteLength(text),complete:true,...extra});
 const {page,requests}=await fixture(t,r=>r.path.endsWith('/history')?{json:{contractVersion:1,session,snapshotId:'confirmed',segments:[segment(userId,'user','User content',0),segment('reply','assistant','Reply content',1),segment('tool','toolResult','done',2,{type:'tool-result',toolCallId:'call-1',toolName:'read',resultKind:'text',truncated:false,isError:false})],runs:[],hasMore:false,nextCursor:null}}:undefined);
 await page.setViewportSize({width,height:1000});
 await api(page,`const {chooseLocale}=await import('/desktop/browser/locale.js');chooseLocale('${locale}');const s=adapter.getWork('work-1').sessions[0];s.messages=[{id:'${userId}',runId:'${runId}',role:'user',text:'User content',historyOrderUnconfirmed:true},{id:'reply-0',runId:'${runId}',role:'assistant',text:'Reply content',historyIncomplete:true,historyRecoveryUnconfirmed:true},{id:'${toolId}',runId:'${runId}',role:'assistant',text:'',historyOrderUnconfirmed:true,tool:{id:'call-1',name:'read',status:'Completed',content:'done'}}];adapter.emit();`);
 await page.locator('#composer').fill('Keep my new draft');
 await expect(page.locator('.message-text')).toHaveText(['User content','Reply content']);
 await expect(page.locator('.activity > summary')).not.toContainText(/Message order|消息顺序/);
 const icons=page.locator('.message-history-status');await expect(icons).toHaveCount(3);await expect(icons).toHaveText(['','','']);
 const user=icons.filter({has:page.locator('svg')}).first();await user.focus();await page.keyboard.press('Enter');
 await expect(page.locator('#modal')).toContainText(locale==='en'?'Message order is not confirmed.':'消息顺序尚未确认。');
 await page.keyboard.press('Escape');await expect(user).toBeFocused();
 await page.locator('.message.assistant .message-history-status').click();
 await expect(page.locator('#modal')).toContainText(locale==='en'?'Part of this message is not loaded.':'此消息的一部分尚未加载。');
 const box=await page.locator('#modal').boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=width+1);
 await button(page,'reload-history').click();await expect(icons).toHaveCount(0);
 await expect(page.locator('#composer')).toHaveValue('Keep my new draft');
 assert.equal(requests.filter(r=>r.path.endsWith('/history')).length,1);assert.equal(requests.filter(r=>r.method==='POST').length,0);
});

test('Legacy message identity: actual send, stream and SDK readback stay single across equal consecutive turns', async t => {
 const posts:any[]=[],completed:number[]=[];
 const run=(n:number,state=4)=>({workId:'work-1',sessionId:'session-1',runId:`legacy-${n}`,submissionKey:posts[n-1]?.submissionKey,state,finalText:state===4?'Stable answer':'',acceptedAt:`2026-10-30T00:00:0${n}Z`});
 const sdk=(n:number,role:string,text:string)=>({entryId:`sdk-${role}-${n}`,runId:`legacy-${n}`,role,text,blocks:[{blockId:`sdk-${role}-${n}-0`,type:'text',text}]});
 const {page,requests}=await fixture(t,r=>{
  if(r.path.endsWith('/history-capabilities'))return{status:501,json:{code:'HISTORY_UNSUPPORTED'}};
  if(r.path.endsWith('/chat-capabilities'))return{json:{contractVersion:1}};
  if(r.path.endsWith('/chat-models'))return{json:{models:[],defaultModel:{modelRef:null,label:'Work model',provider:'fixture',model:'one',thinkingLevels:['off'],defaultThinkingLevel:'off'},availability:'available',checkedAt:new Date().toISOString()}};
  if(r.path.endsWith('/chat-options'))return{json:{sessionId:'session-1',modelRef:null,thinkingLevel:'off',availability:'available',model:{modelRef:null,label:'Work model',provider:'fixture',model:'one'}}};
  if(r.path==='works/work-1/sessions/session-1')return{json:{session:{workId:'work-1',sessionId:'session-1',modelPreference:null,thinkingLevel:'off'},messages:completed.flatMap(n=>[sdk(n,'user',posts[n-1].prompt),sdk(n,'assistant','Stable answer')]),runs:completed.map(n=>run(n))}};
  if(r.path==='works/work-1/runs'&&r.method==='POST'){posts.push(JSON.parse(r.body));return{json:{run:run(posts.length,1)}};}
  const match=/^works\/work-1\/runs\/legacy-(\d+)(\/events)?$/.exec(r.path);
  if(match){const n=Number(match[1]);if(!match[2])return{json:{run:run(n)}};if(!completed.includes(n))completed.push(n);return{body:[{sequence:9,kind:{$case:'text',text:{delta:'Stable answer'}}},{sequence:40,kind:{$case:'state',state:{state:4,finalText:'Stable answer'}}}].map(e=>JSON.stringify(e)+'\n').join(''),headers:{'Content-Type':'application/x-ndjson'}};}
 });
 for(let n=1;n<=2;n++){
  await page.locator('#composer').fill('Same input');await button(page,'send-message').click();
  await expect.poll(()=>api(page,`return adapter.getWork('work-1').sessions[0].messages.some(m=>m.id==='sdk-assistant-${n}-0')`)).toBe(true);
  await expect(page.locator('#messages .message.user')).toHaveCount(n);await expect(page.locator('#messages .message.assistant')).toHaveCount(n);
  await api(page,`await adapter.loadSession('work-1','session-1');await adapter.loadSession('work-1','session-1');`);
  await expect(page.locator('#messages .message.user')).toHaveCount(n);await expect(page.locator('#messages .message.assistant')).toHaveCount(n);
 }
 await page.reload();await expect(page.locator('#composer')).toBeVisible();await expect(page.locator('#messages .message.user')).toHaveCount(2);await expect(page.locator('#messages .message.assistant')).toHaveCount(2);
 assert.equal(posts.length,2);assert.notEqual(posts[0].submissionKey,posts[1].submissionKey);
 assert.equal(requests.filter(r=>r.method==='POST'&&r.path==='works/work-1/runs').length,2);
 assert.equal(requests.filter(r=>r.path.endsWith('/history')).length,0);
});

for(const state of [5,6])test(`Legacy message identity: partial output remains once after terminal state ${state}`,async t=>{
 let accepted:any,finished=false;
 const run=()=>({workId:'work-1',sessionId:'session-1',runId:'legacy-partial',state:finished?state:1,finalText:'',...(state===5?{error:{code:'INTERNAL_ERROR',message:'Synthetic failure'}}:{})});
 const sdk=(id:string,role:string,text:string)=>({entryId:id,runId:'legacy-partial',role,text,blocks:[{blockId:id+'-0',type:'text',text}]});
 const {page,requests}=await fixture(t,r=>{
  if(r.path.endsWith('/history-capabilities'))return{status:501,json:{code:'HISTORY_UNSUPPORTED'}};
  if(r.path==='works/work-1/sessions/session-1')return{json:{session:{workId:'work-1',sessionId:'session-1',modelPreference:null},messages:finished?[sdk('user','user',accepted.prompt),sdk('prefix','assistant','Known ')]:[],runs:finished?[run()]:[]}};
  if(r.path==='works/work-1/runs'&&r.method==='POST'){accepted=JSON.parse(r.body);return{json:{run:run()}};}
  if(r.path==='works/work-1/runs/legacy-partial/events'){finished=true;return{body:[{sequence:9,kind:{$case:'text',text:{delta:'Known tail'}}},{sequence:40,kind:{$case:'state',state:{state,finalText:''}}}].map(e=>JSON.stringify(e)+'\n').join(''),headers:{'Content-Type':'application/x-ndjson'}};}
  if(r.path==='works/work-1/runs/legacy-partial')return{json:{run:run()}};
 });
 await page.locator('#composer').fill('Question');await button(page,'send-message').click();
 const body=()=>api(page,`return adapter.getWork('work-1').sessions[0].messages.filter(m=>m.role==='assistant'&&!m.tool).map(m=>m.text).join('')`);
 await expect.poll(body).toBe('Known tail');
 await expect.poll(()=>api(page,`return adapter.getWork('work-1').sessions[0].messages.some(m=>m.id==='prefix-0')`)).toBe(true);
 await api(page,`await adapter.loadSession('work-1','session-1');await adapter.loadSession('work-1','session-1');`);
 assert.equal(await body(),'Known tail');await expect(page.locator('#messages .message.user')).toHaveCount(1);await expect(page.locator('#messages .message.assistant')).toHaveCount(2);
 assert.equal(requests.filter(r=>r.method==='POST'&&r.path==='works/work-1/runs').length,1);
});

test('Requests first-read failure is not empty and refresh failure retains the original Work rows', async t => {
  const held = deferred();
  t.after(() => held.resolve());
  let phase: 'initial' | 'empty' | 'rows' | 'failed-refresh' = 'initial';
  const request = { requestId: 'retained-request', goal: 'Retained original request', source: { kind: 'chat' }, state: 'waiting_apply', disposition: 'live', updatedAt: 'now', runIds: [] };
  const { page, requests } = await fixture(t, async r => {
    if (r.path !== 'works/work-1/agent-requests') return;
    if (phase === 'initial') {
      await held.promise;
      return { status: 503, json: { message: 'Synthetic request read failed' } };
    }
    if (phase === 'failed-refresh') return { status: 503, json: { message: 'Synthetic refresh failed' } };
    return { json: { items: phase === 'rows' ? [request] : [], nextCursor: null, checkedAt: '2026-11-01T08:00:00Z' } };
  });
  await openRequests(page);
  await expect(page.locator('#modal .request-list .skeleton-fill').first()).toBeVisible();
  held.resolve();
  await expect(page.locator('#modal')).toContainText('Synthetic request read failed');
  await expect(page.locator('#modal .request-list')).not.toContainText('No requests');
  phase = 'empty';
  await openRequests(page);
  await expect(page.locator('#modal .request-list')).toContainText('No requests');
  phase = 'rows';
  await openRequests(page);
  await expect(page.locator('#modal .request-list')).toContainText('Retained original request');
  phase = 'failed-refresh';
  await openRequests(page);
  await expect(page.locator('#modal')).toContainText('Synthetic refresh failed');
  await expect(page.locator('#modal .request-list')).toContainText('Retained original request');
  assert.equal(requests.filter(r => r.path.includes('agent-requests') && r.method !== 'GET').length, 0);
});


test('Clipboard denial retains the original value and persistent recovery without a business write', async t => {
  const network = 'network-' + 'denied-'.repeat(6) + 'edge';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/services') return { json: { services: [{ serviceId: 'web', name: 'Web', enabled: true, observedState: 'stopped', access: { hostname: `app.${network}.test`, ports: [{ port: 80, url: `http://app.${network}.test` }] } }] } };
  });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new DOMException('Synthetic denial', 'NotAllowedError'); } },
    });
  });
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await expect(page.locator('.work-inspector')).toBeVisible();
  await expect(page.locator('.work-inspector[aria-modal=true]')).toHaveCount(0);
  await expect(page.locator('.work-inspector details')).toHaveCount(0);
  await expect(button(page, 'work-history')).toBeVisible();
  await expect(button(page, 'find-previous-export')).toBeVisible();
  await expect(button(page, 'find-work-task')).toBeVisible();
  await page.locator('[data-action="copy"][data-copy="work-1"]').click();
  const notice = page.locator('.notice-host .notice-message').filter({ hasText: 'Clipboard unavailable' });
  await expect(notice).toContainText('work-1');
  await page.waitForTimeout(3200);
  await expect(notice).toBeVisible();
  await notice.locator('..').locator('.notice-close').click();
  await expect(page.locator('.work-inspector')).toContainText('work-1');
  await expect(page.locator('.work-inspector-properties code').nth(1)).toHaveText(network);
  await page.locator(`[data-action="copy"][data-copy="${network}"]`).click();
  const networkNotice = page.locator('.notice-host .notice-message').filter({ hasText: 'Clipboard unavailable' });
  await expect(networkNotice).toContainText(network);
  assert.equal(requests.filter(record => record.method !== 'GET').length, 0, JSON.stringify(requests.filter(record => record.method !== 'GET').map(record => `${record.method} ${record.path}`)));
});

test('Work info keeps a long ID copyable and outside action fires once', async t => {
  const longId = 'work-' + 'long-identifier-'.repeat(8);
  const { page, requests } = await fixture(t, () => undefined, false, true, undefined, false, longId);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { (window as any).copiedWorkId = text; } },
    });
  });
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  const popover = page.locator('.work-inspector');
  await expect(popover).toBeVisible();
  await expect(popover.locator('code').first()).toHaveText(longId);
  const bounds = await popover.boundingBox();
  assert(bounds && bounds.width >= 300 && bounds.x + bounds.width <= 1440);
  await popover.locator('[data-action=copy]').first().click();
  assert.equal(await page.evaluate(() => (window as any).copiedWorkId), longId);
  await expect(popover.locator('details')).toHaveCount(0);
  await expect(popover.locator('.work-info-actions > button')).toHaveCount(3);
  await expect(button(page, 'work-history')).toBeVisible();
  await expect(button(page, 'find-work-task')).toBeVisible();
  await page.evaluate(() => {
    (window as any).outsideActions = 0;
    document.addEventListener('pointerdown', event => {
      if ((event.target as Element).closest('#desktop-sidebar a[href="#/works"], [data-action=back-works]')) (window as any).outsideActions++;
    }, true);
  });
  await button(page, 'back-works').click();
  await expect(page.locator('.work-row')).toBeVisible();
  assert.equal(await page.evaluate(() => (window as any).outsideActions), 1);
  await expect(popover).toHaveCount(0);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('A v2 Work info binds both menu sources to one Work and opens read-only defaults', async t => {
  const currentId = 'work-' + 'current-scope-'.repeat(6) + 'end';
  const otherId = 'work-' + 'other-scope-'.repeat(7) + 'end';
  const network = 'network-' + 'scope-'.repeat(8) + 'edge';
  const failedId = 'operation-' + 'current-failure-'.repeat(4) + 'end';
  const runningId = 'operation-' + 'current-running-'.repeat(4) + 'end';
  const otherFailedId = 'operation-' + 'other-failure-'.repeat(4) + 'end';
  const current = { id: currentId, name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
  const other = { id: otherId, name: 'Other Work', observedState: 'ready', desiredState: 'running' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: [current, other] } };
    if (r.path === `works/${currentId}`) return { json: current };
    if (r.path === `works/${otherId}`) return { json: other };
    if (r.path === `works/${currentId}/services`) return { json: { services: [{ serviceId: 'web', name: 'Web', enabled: true, observedState: 'stopped', access: { hostname: `app.${network}.test`, ports: [{ port: 80, url: `http://app.${network}.test` }] } }] } };
    if (r.path === `works/${currentId}/sessions/session-1`) return { json: { session: { workId: currentId, sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' }, messages: [], runs: [] } } };
    if (r.path === 'known-operations') return { json: { operations: [
      { operationId: failedId, workId: currentId, type: 'Start Work', recordedAt: '2026-01-01T00:00:00Z', terminal: true, terminalState: 'failed', terminalCheckedAt: '2026-01-01T00:00:02Z' },
      { operationId: runningId, workId: currentId, type: 'Start Work', recordedAt: '2026-01-02T00:00:00Z' },
      { operationId: otherFailedId, workId: otherId, type: 'Stop Work', recordedAt: '2026-01-03T00:00:00Z', terminal: true, terminalState: 'failed', terminalCheckedAt: '2026-01-03T00:00:02Z' },
    ] } };
    if (r.path === `operations/${failedId}`) return { json: { operationId: failedId, workId: currentId, kind: 'start-work', state: 'failed' } };
    if (r.path === `operations/${runningId}`) return { json: { operationId: runningId, workId: currentId, kind: 'start-work', state: 'running' } };
    if (r.path === `operations/${otherFailedId}`) return { json: { operationId: otherFailedId, workId: otherId, kind: 'stop-work', state: 'failed' } };
  }, false, true, undefined, false, currentId);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { (window as any).copied = text; } } }));
  await button(page, 'back-works').click();
  await expect(page.locator('.works-page')).toBeVisible();
  const otherRow = page.locator('.work-row').filter({ hasText: 'Other Work' });
  await otherRow.locator('[data-action="work-menu"]').click();
  await button(page, 'work-info').click();
  const info = page.locator('.work-inspector');
  await expect(info).toBeVisible();
  await expect(info.locator('.work-info-name')).toHaveText('Other Work');
  await expect(info.locator('.work-inspector-properties code').first()).toHaveText(otherId);
  await expect(info.locator('details')).toHaveCount(0);
  await expect(info.locator('.work-info-actions > button')).toHaveCount(3);
  for (const action of ['work-history', 'find-previous-export', 'find-work-task']) {
    await expect(info.locator(`.work-info-actions [data-action="${action}"]`)).toHaveAttribute('data-id', otherId);
    await expect(info.locator(`.work-info-actions [data-action="${action}"]`)).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(info).toHaveCount(0);
  await expect(page.locator(`[data-work-command="row"][data-work-id="${otherId}"] [data-action="work-menu"]`)).toBeFocused();

  await otherRow.locator('[data-action="work-menu"]').click();
  await button(page, 'work-info').click();
  await button(page, 'work-history').click();
  const otherHistory = page.locator('#modal.operation-list-inspector');
  await expect(otherHistory).toHaveAttribute('aria-modal', 'false');
  await expect(otherHistory.locator('.operation-history-work')).toHaveText('Other Work');
  await expect(otherHistory.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(otherHistory.locator(`[data-action="operation"][data-id="${otherFailedId}"]`)).toBeVisible();
  await expect(otherHistory.locator(`[data-action="operation"][data-id="${failedId}"]`)).toHaveCount(0);
  await expect(otherHistory.locator(`[data-action="operation"][data-id="${otherFailedId}"] code`)).toHaveText(otherFailedId);
  await button(page, 'close-modal').click();

  await otherRow.locator('[data-action="work-menu"]').click();
  await button(page, 'work-info').click();
  await button(page, 'find-work-task').click();
  const otherTasks = page.locator('#modal.operation-list-inspector');
  await expect(otherTasks.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(otherTasks).toContainText('Other Work');
  await expect(otherTasks.locator(`[data-action="operation"][data-id="${otherFailedId}"]`)).toBeVisible();
  await button(page, 'close-modal').click();

  const currentRow = page.locator('.work-row').filter({ hasText: 'Recovery Work' });
  await currentRow.locator('.work-name').click();
  await expect(page.getByRole('heading', { name: 'Recovery Work', exact: true })).toBeVisible();
  await button(page, 'work-menu').click(); await button(page, 'work-info').click();
  const headerInfo = page.locator('.work-inspector');
  await expect(headerInfo.locator('.work-info-name')).toHaveText('Recovery Work');
  await expect(headerInfo.locator('.work-inspector-properties code').first()).toHaveText(currentId);
  await expect(headerInfo.locator('.work-inspector-properties code').nth(1)).toHaveText(network);
  await expect(headerInfo.locator('[data-action="work-history"]')).toHaveAttribute('data-id', currentId);
  await headerInfo.locator(`[data-action="copy"][data-copy="${currentId}"]`).click();
  assert.equal(await page.evaluate(() => (window as any).copied), currentId);
  await headerInfo.locator(`[data-action="copy"][data-copy="${network}"]`).click();
  assert.equal(await page.evaluate(() => (window as any).copied), network);
  await page.keyboard.press('Escape');
  await expect(headerInfo).toHaveCount(0);
  await expect(page.locator(`[data-work-command="header"][data-work-id="${currentId}"] [data-action="work-menu"]`)).toBeFocused();

  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'work-history').click();
  const currentHistory = page.locator('#modal.operation-list-inspector');
  await expect(currentHistory.locator('.operation-history-work')).toHaveText('Recovery Work');
  await expect(currentHistory.locator('.operation-record')).toHaveCount(2);
  await currentHistory.locator('[data-filter="history"]').click();
  await expect(currentHistory.locator(`[data-action="operation"][data-id="${failedId}"]`)).toBeVisible();
  await expect(currentHistory.locator(`[data-action="operation"][data-id="${runningId}"]`)).toHaveCount(0);
  await currentHistory.locator('[data-filter="current"]').click();
  await expect(currentHistory.locator(`[data-action="operation"][data-id="${runningId}"]`)).toBeVisible();
  await expect(currentHistory.locator(`[data-action="operation"][data-id="${failedId}"]`)).toHaveCount(0);
  await button(page, 'close-modal').click();
  await button(page, 'work-menu').click();
  await button(page, 'work-current-tasks').click();
  const currentTasks = page.locator('#modal.operation-list-inspector');
  await expect(currentTasks.locator('[data-filter="current"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(currentTasks.locator(`[data-action="operation"][data-id="${runningId}"]`)).toBeVisible();
  await expect(currentTasks.locator(`[data-action="operation"][data-id="${failedId}"]`)).toHaveCount(0);
  await button(page, 'close-modal').click();
  assert.equal(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length, 0);
});

test('A v2 Work history keeps a failed original result and checks without replaying a Start', async t => {
  const failedId = 'operation-' + 'failed-original-'.repeat(5) + 'end';
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [
      { operationId: failedId, workId: 'work-1', type: 'Start Work', recordedAt: '2026-01-01T00:00:00Z', terminal: true, terminalState: 'failed', terminalCheckedAt: '2026-01-01T00:00:02Z' },
      { operationId: 'running-task', workId: 'work-1', type: 'Start Work', recordedAt: '2026-01-02T00:00:00Z' },
      { operationId: 'completed-task', workId: 'work-1', type: 'Stop Work', recordedAt: '2026-01-03T00:00:00Z', terminal: true, terminalState: 'succeeded', terminalCheckedAt: '2026-01-03T00:00:02Z' },
    ] } };
    if (r.path === `operations/${failedId}`) return { json: { operationId: failedId, workId: 'work-1', kind: 'start-work', state: 'failed', createdAt: '2026-01-01T00:00:00Z', correlationId: 'corr-original', checkedWorkId: 'work-1', checkedKind: 'start-work', error: { message: 'Original failed result', code: 'START_FAILED', stage: 'readiness', remediation: 'Check the Work then retry' } } };
    if (r.path === 'operations/running-task') return { json: { operationId: 'running-task', workId: 'work-1', kind: 'start-work', state: 'running' } };
    if (r.path === 'operations/completed-task') return { json: { operationId: 'completed-task', workId: 'work-1', kind: 'stop-work', state: 'succeeded' } };
  });
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'work-history').click();
  const history = page.locator('#modal.operation-list-inspector');
  await expect(history.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(history.locator('.operation-record')).toHaveCount(3);
  const failed = history.locator(`[data-action="operation"][data-id="${failedId}"]`);
  await expect(failed).toContainText('failed');
  await expect(failed.locator('code')).toHaveText(failedId);
  await history.locator('[data-filter="history"]').click();
  await expect(failed).toBeVisible();
  await expect(history.locator('[data-action="operation"][data-id="running-task"]')).toHaveCount(0);
  await history.locator('[data-filter="current"]').click();
  await expect(history.locator('[data-action="operation"][data-id="running-task"]')).toBeVisible();
  await expect(failed).toHaveCount(0);
  await history.locator('[data-filter="all"]').click();
  await failed.click();
  const detail = page.locator('#modal.operation-detail-inspector');
  await expect(detail).toHaveAttribute('aria-modal', 'false');
  await expect(detail.locator('.operation-failure')).toContainText('Original failed result');
  await expect(detail.locator('.operation-failure')).toContainText('Check the Work then retry');
  const technical = detail.locator('.operation-technical');
  await expect(technical).not.toHaveAttribute('open');
  await expect(technical.locator('code').filter({ hasText: failedId })).toBeHidden();
  await technical.locator('summary').click();
  await expect(technical).toContainText(failedId);
  await expect(technical).toContainText('START_FAILED');
  await expect(technical).toContainText('readiness');
  await expect(technical).toContainText('corr-original');
  const opened = requests.filter(r => r.path === `operations/${failedId}` && r.method === 'GET').length;
  await button(page, 'check-operation').click();
  await expect(detail.locator('.operation-failure')).toContainText('Original failed result');
  await expect.poll(() => requests.filter(r => r.path === `operations/${failedId}` && r.method === 'GET').length).toBe(opened + 1);
  assert.equal(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length, 0);
});

test('A v2 four-panel matrix stays compact, readable and right-aligned at desktop and 360px short viewports', async t => {
  const workId = 'work-' + 'matrix-identifier-'.repeat(6) + 'end';
  const operationId = 'operation-' + 'matrix-failure-'.repeat(6) + 'end';
  const snapshotId = 'snapshot-' + 'matrix-package-'.repeat(6) + 'end';
  const network = 'network-' + 'matrix-region-'.repeat(8) + 'edge';
  const shortId = 'op-short';
  const work = { id: workId, name: 'Recovery Work', observedState: 'ready', desiredState: 'running' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: [work] } };
    if (r.path === `works/${workId}`) return { json: work };
    if (r.path === `works/${workId}/services`) return { json: { services: [{ serviceId: 'web', name: 'Web', enabled: true, observedState: 'stopped', access: { hostname: `app.${network}.test`, ports: [{ port: 80, url: `http://app.${network}.test` }] } }] } };
    if (r.path === `works/${workId}/sessions/session-1`) return { json: { session: { workId, sessionId: 'session-1', modelPreference: null, source: { kind: 'chat' }, messages: [], runs: [] } } };
    if (r.path === 'known-operations') return { json: { operations: [{ operationId, workId, type: 'Start Work', recordedAt: '2026-01-01T00:00:00Z', terminal: true, terminalState: 'failed', terminalCheckedAt: '2026-01-01T00:00:02Z' }, { operationId: shortId, workId, type: 'Stop Work', recordedAt: '2026-01-02T00:00:00Z', terminal: true, terminalState: 'succeeded', terminalCheckedAt: '2026-01-02T00:00:02Z' }] } };
    if (r.path === `operations/${shortId}`) return { json: { operationId: shortId, workId, kind: 'stop-work', state: 'succeeded' } };
    if (r.path === `operations/${operationId}`) return { json: { operationId, workId, kind: 'start-work', state: 'failed', createdAt: '2026-01-01T00:00:00Z', correlationId: 'corr-matrix', error: { message: 'Synthetic matrix failure', code: 'START_FAILED', stage: 'readiness', remediation: 'Check the Work then retry' } } };
    if (r.path === `work-snapshots/${snapshotId}`) return { json: { snapshotId, workId, operationId: 'export-matrix', state: 'succeeded', size: 42, digest: 'a'.repeat(64), expiresAt: '2099-01-01T00:00:00Z' } };
  }, false, true, undefined, false, workId);
  const shots = fileURLToPath(new URL('../../../../dist/a1/feedback-last-two-final/shots/', import.meta.url));
  await mkdir(shots, { recursive: true });
  const openInfo = async () => {
    await button(page, 'work-menu').click();
    await button(page, 'work-info').click();
  };
  const noHorizontalOverflow = async (label: string) => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label}: no page horizontal overflow`);
    const body = page.locator('#modal .modal-body');
    assert.equal(await body.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, `${label}: no internal horizontal overflow`);
  };
  for (const [width, height] of [[1440, 900], [360, 450]] as const) for (const locale of ['en', 'zh-CN'] as const) for (const colorScheme of ['light', 'dark'] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    await page.evaluate(async value => (await import('/desktop/browser/' + 'locale.js')).chooseLocale(value), locale);
    assert.equal(await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), colorScheme === 'dark');
    const tag = `${width}x${height}-${locale}-${colorScheme}`;

    await openInfo();
    const info = page.locator('.work-inspector');
    await expect(info).toBeVisible();
    await expect(info).not.toHaveAttribute('aria-modal', 'true');
    assert.equal(await info.evaluate(node => node.matches(':modal')), false, `${tag}: Work info stays non-modal without a backdrop`);
    await expect(info).toContainText(locale === 'en' ? 'Work information' : 'Work 信息');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${tag}: no page horizontal overflow`);
    const idCode = info.locator('.work-inspector-properties code').first();
    await expect(idCode).toHaveText(workId);
    assert.equal(await idCode.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, `${tag}: full Work ID wraps inside its cell`);
    const networkCode = info.locator('.work-inspector-properties code').nth(1);
    await expect(networkCode).toHaveText(network);
    assert.equal(await networkCode.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, `${tag}: full network identifier wraps inside its cell`);
    await expect(info.locator('.work-info-actions')).toHaveCSS('flex-wrap', 'wrap');
    for (const action of ['work-history', 'find-previous-export', 'find-work-task']) {
      const target = info.locator(`.work-info-actions [data-action="${action}"]`);
      await target.scrollIntoViewIfNeeded();
      await expect(target).toBeVisible();
      const box = await target.boundingBox();
      assert.ok(box && box.y >= -1 && box.y + box.height <= height + 1, `${tag}: ${action} stays reachable`);
    }
    const close = info.locator('[data-action="close-work-inspector"]');
    await expect(close).toBeVisible();
    await page.screenshot({ path: `${shots}work-info-${tag}.png` });
    await page.keyboard.press('Escape');
    await expect(info).toHaveCount(0);

    await openInfo();
    await button(page, 'work-history').click();
    const history = page.locator('#modal.operation-list-inspector');
    await expect(history).toHaveAttribute('aria-modal', 'false');
    assert.equal(await history.evaluate(node => node.matches(':modal')), false, `${tag}: history stays non-modal without a backdrop`);
    await expect(history.locator('#modal-title')).toHaveText(locale === 'en' ? 'Operation history' : '操作记录');
    const historyBounds = await history.boundingBox();
    assert.ok(historyBounds && Math.abs(historyBounds.x + historyBounds.width - width) < 2, `${tag}: history hugs the right edge`);
    await noHorizontalOverflow(`${tag} operation history`);
    await expect(history.locator('.operation-history-work')).toHaveText('Recovery Work');
    await expect(history.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
    assert.ok(parseFloat(await history.locator('.modal-head h2').evaluate(node => getComputedStyle(node).fontSize)) <= 14, `${tag}: history title stays short`);
    const record = history.locator(`[data-action="operation"][data-id="${operationId}"]`);
    await record.scrollIntoViewIfNeeded();
    await expect(record).toBeVisible();
    await expect(record.locator('code')).toHaveText(operationId);
    assert.equal(await record.locator('code').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, `${tag}: original Operation ID wraps`);
    const recordBox = await record.boundingBox();
    assert.ok(recordBox && recordBox.height <= 120, `${tag}: long-ID history row wraps without exploding (${recordBox?.height})`);
    const shortRecordBox = await history.locator(`[data-action="operation"][data-id="${shortId}"]`).boundingBox();
    assert.ok(shortRecordBox && shortRecordBox.height <= (width <= 480 ? 84 : 72), `${tag}: history rows stay compact (${shortRecordBox?.height})`);
    const historyFooter = history.locator('.modal-footer');
    const historyFooterBox = await historyFooter.boundingBox();
    assert.ok(historyFooterBox && historyFooterBox.y + historyFooterBox.height <= height + 1, `${tag}: history footer stays reachable`);
    await expect(page.locator('#workspace-chat .shared-chat')).toHaveAttribute('inert', '');
    await expect(page.locator('#composer')).not.toBeVisible();
    const writesBefore = requests.filter(r => r.method !== 'GET').length;
    if (width >= 900) {
      const shellToggle = page.locator('#desktop-sidebar [data-shell-toggle]');
      await shellToggle.click();
      await expect(history).toBeVisible();
      await page.locator('#desktop-canvas [data-shell-toggle]').click();
    }
    await expect(history).toBeVisible();
    assert.equal(requests.filter(r => r.method !== 'GET').length, writesBefore);
    await page.screenshot({ path: `${shots}operation-history-${tag}.png` });
    await button(page, 'close-modal').click();

    await openInfo();
    await button(page, 'work-history').click();
    await page.locator(`[data-action="operation"][data-id="${operationId}"]`).click();
    const detail = page.locator('#modal.operation-detail-inspector');
    await expect(detail).toHaveAttribute('aria-modal', 'false');
    assert.equal(await detail.evaluate(node => node.matches(':modal')), false, `${tag}: original Operation stays non-modal`);
    const detailBounds = await detail.boundingBox();
    assert.ok(detailBounds && Math.abs(detailBounds.x + detailBounds.width - width) < 2, `${tag}: original Operation hugs the right edge`);
    await noHorizontalOverflow(`${tag} original Operation`);
    await expect(detail.locator('.operation-failure')).toContainText('Synthetic matrix failure');
    const technical = detail.locator('.operation-technical');
    await expect(technical).not.toHaveAttribute('open');
    const technicalSummary = technical.locator('> summary');
    await technicalSummary.scrollIntoViewIfNeeded();
    await technicalSummary.click();
    const technicalId = technical.locator('code').filter({ hasText: operationId });
    await expect(technicalId).toBeVisible();
    assert.equal(await technicalId.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, `${tag}: technical Operation ID wraps`);
    const check = detail.locator('.modal-footer [data-action="check-operation"]');
    await check.scrollIntoViewIfNeeded();
    await expect(check).toBeVisible();
    const checkBox = await check.boundingBox();
    assert.ok(checkBox && checkBox.y + checkBox.height <= height + 1, `${tag}: read-only check stays reachable`);
    await page.screenshot({ path: `${shots}operation-detail-${tag}.png` });
    await button(page, 'close-modal').click();

    await openInfo();
    await button(page, 'find-previous-export').click();
    const recovery = page.locator('#modal.export-recovery-panel');
    await expect(recovery).toHaveAttribute('aria-modal', 'false');
    assert.equal(await recovery.evaluate(node => node.matches(':modal')), false, `${tag}: export recovery stays non-modal`);
    await expect(recovery.locator('#modal-title')).toHaveText(locale === 'en' ? 'Find a previous export' : '查找以前的导出');
    const recoveryBounds = await recovery.boundingBox();
    assert.ok(recoveryBounds && Math.abs(recoveryBounds.x + recoveryBounds.width - width) < 2, `${tag}: export recovery hugs the right edge`);
    await noHorizontalOverflow(`${tag} export recovery`);
    await page.locator('#snapshot-query').scrollIntoViewIfNeeded();
    await page.locator('#snapshot-query').fill(snapshotId);
    await button(page, 'lookup-snapshot').click();
    await expect(recovery.locator('.export-recovery-facts')).toBeVisible();
    const snapshotFacts = recovery.locator('.export-snapshot');
    await expect(snapshotFacts).toContainText(snapshotId);
    await expect(snapshotFacts).toContainText('42');
    await expect(snapshotFacts).toContainText('2099-01-01T00:00:00Z');
    const snapshotCode = snapshotFacts.locator('code').filter({ hasText: snapshotId });
    assert.equal(await snapshotCode.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, `${tag}: recovered snapshot ID wraps`);
    const download = recovery.locator('.modal-footer [data-action="download-work"]');
    await download.scrollIntoViewIfNeeded();
    await expect(download).toBeVisible();
    const downloadBox = await download.boundingBox();
    assert.ok(downloadBox && downloadBox.y + downloadBox.height <= height + 1, `${tag}: legal original download stays reachable`);
    await page.screenshot({ path: `${shots}export-recovery-${tag}.png` });
    await page.keyboard.press('Escape');
    await expect(recovery).toHaveCount(0);
  }
  assert.equal(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).length, 0, JSON.stringify(requests.filter(r => !['GET', 'PROPFIND'].includes(r.method)).map(r => `${r.method} ${r.path}`)));
});

test('Requests remain right aligned and change modality at 900px', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openSharedChat(page);
  await page.locator('#composer').fill('inspector draft');
  for (const width of [900, 899]) {
    await page.setViewportSize({ width, height: 800 });
    await openRequests(page);
    const panel = page.locator('#modal.request-inspector');
    await expect(panel).toHaveAttribute('aria-modal', width === 900 ? 'false' : 'true');
    assert.equal(await panel.evaluate(el => el.matches(':modal')), width < 900);
    assert.equal(await panel.evaluate(el => getComputedStyle(el).borderRadius), width < 900 ? '0px' : '12px 0px 0px 12px');
    const bounds = await panel.boundingBox();
    assert.ok(bounds && Math.abs(bounds.x + bounds.width - width) < 2);
    await button(page, 'close-modal').click();
    await expect(page.locator('#composer')).toHaveValue('inspector draft');
  }
  assert.equal(requests.filter(r => r.path.includes('agent-requests') && r.method !== 'GET').length, 0);
});

test('Requests filter failure and retry share one recoverable read owner', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/services')) return { json: { services: [
      { serviceId: 'tool', name: 'Tool', enabled: true, observedState: 'ready', access: { ports: [] } },
    ] } };
    if (r.path !== 'works/work-1/agent-requests') return;
    const serviceName = new URLSearchParams(r.search).get('serviceName');
    if (serviceName === 'Tool' && failed) return { status: 503, json: { message: 'Synthetic Tool filter unavailable' } };
    return { json: { items: [], nextCursor: null, checkedAt: '2026-11-01T08:00:00Z' } };
  });
  await openRequests(page);
  await expect(page.locator('#modal .request-list')).toContainText('No requests');
  await page.locator('#pi-service-filter').selectOption('Tool');
  const notice = page.locator('.notice-host .notice-message').filter({ hasText: 'Synthetic Tool filter unavailable' });
  await expect(notice).toHaveCount(1);
  await expect(page.locator('#modal .request-read-error')).toContainText('Synthetic Tool filter unavailable');
  await page.waitForTimeout(3200);
  await expect(notice).toBeVisible();
  failed = false;
  await page.locator('#modal .request-read-error [data-action="pi-requests"]').click();
  await expect(page.locator('#modal .request-list')).toContainText('No requests');
  await expect(page.locator('#modal .request-read-error')).toHaveCount(0);
  await expect(notice).toHaveCount(0);
  await expect(page.locator('#pi-service-filter')).toHaveValue('Tool');
  assert.equal(requests.filter(r => r.path.includes('agent-requests') && r.method !== 'GET').length, 0);
});

test('Requests stale filter rejection cannot replace the selected page or publish a notice', async t => {
  const held = deferred();
  t.after(() => held.resolve());
  let oldFilterStarted = false;
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/services')) return { json: { services: [
      { serviceId: 'tool', name: 'Tool', enabled: true, observedState: 'ready', access: { ports: [] } },
    ] } };
    if (r.path !== 'works/work-1/agent-requests') return;
    if (new URLSearchParams(r.search).get('serviceName') === 'Tool') {
      oldFilterStarted = true;
      await held.promise;
      return { status: 503, json: { message: 'Stale Tool filter failed' } };
    }
    return { json: { items: [], nextCursor: null, checkedAt: '2026-11-01T08:00:00Z' } };
  });
  await openRequests(page);
  await page.locator('#pi-service-filter').selectOption('Tool');
  await expect.poll(() => oldFilterStarted).toBe(true);
  await page.locator('#pi-service-filter').selectOption('');
  await expect(page.locator('#modal .request-list')).toContainText('No requests');
  held.resolve();
  await expect.poll(() => api(page, "return adapter.requests.get('work-1:Tool')?.loading")).toBe(false);
  await expect(page.locator('#pi-service-filter')).toHaveValue('');
  await expect(page.locator('#modal .request-list')).toContainText('No requests');
  await expect(page.locator('.notice-host')).not.toContainText('Stale Tool filter failed');
});

test('Requests first read rejection after closing its inspector is retained locally without a late notice', async t => {
  const held = deferred();
  t.after(() => held.resolve());
  let first = true;
  const { page, requests } = await fixture(t, async r => {
    if (r.path !== 'works/work-1/agent-requests') return;
    if (first) {
      first = false;
      await held.promise;
      return { status: 503, json: { message: 'Closed inspector read failed' } };
    }
    return { json: { items: [], nextCursor: null, checkedAt: '2026-11-01T08:00:00Z' } };
  });
  await openRequests(page);
  await expect(page.locator('#modal .request-list .skeleton-fill').first()).toBeVisible();
  await button(page, 'close-modal').click();
  held.resolve();
  await expect.poll(() => api(page, "return adapter.requests.get('work-1:')?.loading")).toBe(false);
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.notice-host')).not.toContainText('Closed inspector read failed');
  assert.match(await api(page, "return String(adapter.requests.get('work-1:')?.error)"), /Closed inspector read failed/);
  await openRequests(page);
  await expect(page.locator('#modal .request-list')).toContainText('No requests');
  assert.equal(requests.filter(r => r.path === 'works/work-1/agent-requests').length, 2);
  assert.equal(requests.filter(r => r.path.includes('agent-requests') && r.method !== 'GET').length, 0);
});

test('accepted Chat Run failure is sticky while its original message and recovery remain local', async t => {
  const events = deferred();
  t.after(() => events.resolve());
  let accepted = false;
  let failed = false;
  const failure = { code: 'MODEL_AUTHENTICATION_FAILED', message: 'Synthetic original Run model failure', retryable: false };
  const run = () => ({ workId: 'work-1', sessionId: 'session-1', runId: 'run-late-failure', state: failed ? 5 : 1, ...(failed ? { error: failure } : {}) });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      accepted = true;
      return { json: { run: run() } };
    }
    if (r.path === 'works/work-1/runs/run-late-failure/events') {
      await events.promise;
      failed = true;
      return { body: JSON.stringify({ sequence: 1, kind: { $case: 'state', state: { state: 5, error: failure } } }) + '\n', headers: { 'Content-Type': 'application/x-ndjson' } };
    }
    if (r.path === 'works/work-1/runs/run-late-failure') return { json: { run: run() } };
    if (accepted && r.path === 'works/work-1/sessions/session-1') return { json: {
      session: { workId: 'work-1', sessionId: 'session-1', modelPreference: null },
      messages: [{ entryId: 'accepted-user', runId: 'run-late-failure', role: 'user', blocks: [{ blockId: 'accepted-text', type: 'text', text: 'Original failing prompt' }] }],
      runs: [run()],
    } };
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

test('Export progress permits Account opening and restores its actual expanded/focus state', async t => {
  const stopped = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: [stopped] } };
    if (r.path === 'works/work-1') return { json: stopped };
    if (r.path === 'works/work-1/exports' && r.method === 'POST') return { json: { workId: 'work-1', operationId: 'export-original', snapshotId: 'snapshot-original' } };
    if (r.path === 'operations/export-original') return { json: { operationId: 'export-original', workId: 'work-1', kind: 'export-work', state: 'running', result: { snapshotId: 'snapshot-original' } } };
    if (r.path === 'work-snapshots/snapshot-original') return { json: { snapshotId: 'snapshot-original', workId: 'work-1', operationId: 'export-original', state: 'preparing' } };
  });
  await button(page, 'back-works').click();
  await expect(page.locator('.works-page')).toBeVisible();
  await page.locator('.work-row [data-action="work-menu"][data-id="work-1"]').click();
  await expect(page.locator('#modal [data-action="pi-requests"]')).toHaveCount(0);
  await button(page, 'export').click();
  await expect(page.locator('#modal.export-panel')).toBeVisible();
  await expect.poll(() => requests.some(r => r.path === 'operations/export-original' && r.method === 'GET')).toBe(true);
  await expect(page.locator('#modal.export-panel')).toContainText('Recovery Work');
  await expect(page.locator('#modal.export-panel')).not.toContainText('export-original');
  assert.equal(await page.locator('#modal').evaluate(dialog => dialog.matches(':modal')), false);
  await expect(page.locator('.notice-success')).toHaveCount(0);
  const account = button(page, 'account');
  await account.click();
  await expect(account).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(account).toHaveAttribute('aria-expanded', 'false');
  await expect(account).toBeFocused();
  assert.equal(requests.filter(r => r.path === 'works/work-1/exports' && r.method === 'POST').length, 1);
  assert.equal(requests.filter(r => r.method !== 'GET' && (r.path.endsWith('/stop') || r.path.endsWith('/start') || r.path.endsWith('/apply') || r.path.endsWith('/cancel'))).length, 0);
});

test('first configuration failure remains retry-only despite the Work default config placeholder', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => {
    if (failed && r.path === 'works/work-1/configuration' && r.method === 'GET') return { status: 503, json: { message: 'Original configuration read unavailable' } };
  });
  await button(page, 'work-menu').click();
  await button(page, 'settings').click();
  await expect(page.locator('.settings-page')).toContainText('Original configuration read unavailable');
  await expect(page.locator('.settings-page textarea')).toHaveCount(0);
  await expect(button(page, 'save-config')).toHaveCount(0);
  await expect(page.locator('.notice-error').filter({ hasText: 'Original configuration read unavailable' })).toHaveCount(1);
  await api(page, "const work = adapter.getWork('work-1'); work.resourceErrors = {}; adapter.emit();");
  await expect(page.locator('.notice-error').filter({ hasText: 'Original configuration read unavailable' })).toHaveCount(1);
  failed = false;
  await api(page, "await adapter.loadConfiguration('work-1')");
  await expect(page.locator('.notice-error').filter({ hasText: 'Original configuration read unavailable' })).toHaveCount(0);
  assert.equal(requests.filter(r => r.path === 'works/work-1/configuration' && r.method === 'PUT').length, 0);
});

test('package metadata read recovery preserves the saved selection and unsaved config draft', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => {
    if (failed && r.path === 'works/work-1/packages') return { status: 503, json: { message: 'Original package metadata unavailable' } };
  });
  await button(page, 'work-menu').click();
  await button(page, 'settings').click();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('Retained original unsaved draft');
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  await expect(page.locator('.package-list')).toContainText('pkg');
  await expect(page.locator('.settings-page')).toContainText('Original package metadata unavailable');
  await expect(page.locator('.notice-error').filter({ hasText: 'Original package metadata unavailable' })).toHaveCount(1);
  const before = requests.filter(r => r.path === 'works/work-1/packages').length;
  failed = false;
  await button(page, 'refresh-packages').click();
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/packages').length).toBe(before + 1);
  await expect(page.locator('.notice-error').filter({ hasText: 'Original package metadata unavailable' })).toHaveCount(0);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('Retained original unsaved draft');
  assert.equal(requests.filter(r => r.method === 'PUT').length, 0);
});

test('Service log first read uses a skeleton and cleanup refresh retains original diagnostics', async t => {
  const first = deferred(), refresh = deferred();
  t.after(async () => {
    first.resolve();
    refresh.resolve();
  });
  let refreshing = false;
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/services')) return { json: { services: [{ serviceId: 'tool', name: 'Tool', enabled: true, observedState: 'ready', temporary: { mode: 'once', state: 'running' }, access: { ports: [] } }] } };
    if (r.path.includes('/logs')) {
      await first.promise;
      return { json: { text: 'Original log snapshot', status: 'collected' } };
    }
    if (r.path === 'works/work-1/temporary-cleanups/tool') {
      if (refreshing) {
        await refresh.promise;
        return { status: 503, json: { message: 'Original cleanup read unavailable' } };
      }
      await first.promise;
      return { json: { workId: 'work-1', serviceId: 'tool', runId: 'original-run', createOperationId: 'original-create', state: 'running', stage: 'stop', trigger: 'work-stop', events: [] } };
    }
  });
  await button(page, 'tab-Services').click();
  await button(page, 'service-picker').click();
  await button(page, 'service-details').click();
  await expect(page.locator('#modal .read-placeholder').first()).toBeVisible();
  await expect(page.locator('#modal pre.logs')).toHaveCount(0);
  first.resolve();
  await expect(page.locator('#modal pre.logs')).toContainText('Original log snapshot');
  await expect(page.locator('.service-explanation article')).toContainText('tool');
  refreshing = true;
  await button(page, 'refresh-temporary-cleanups').click();
  await expect(button(page, 'refresh-temporary-cleanups').locator('.pending-dots')).toHaveCount(1);
  await expect(page.locator('.service-explanation article')).toContainText('tool');
  refresh.resolve();
  await expect(page.locator('.notice-error').filter({ hasText: 'Original cleanup read unavailable' })).toHaveCount(1);
  await expect(page.locator('.service-explanation article')).toContainText('tool');
});

test('file preview failure has one original read notice and successful retry retires it silently', async t => {
  let failRead = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path.startsWith('/_desktop/files/')) {
      if (r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1) };
      if (r.method === 'GET') return failRead ? { status: 503 } : { body: 'original', headers: { 'Last-Modified': mtime1 } };
    }
  });
  await button(page, 'tab-Files').click();
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(button(page, 'retry-file-preview')).toBeVisible();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(1);
  await expect(page.locator('.notice-host .notice-error')).toContainText('/note.txt');
  await page.locator('.notice-host .notice-recovery').click();
  await expect(button(page, 'retry-file-preview')).toBeFocused();
  failRead = false;
  await button(page, 'retry-file-preview').click();
  await expect(page.locator('#file-editor')).toHaveValue('original');
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(0);
  await expect(page.locator('.notice-host .notice-success')).toHaveCount(0);
  // Recovery is observable in the original preview, without importing entry-private action state.
  await expect(button(page, 'retry-file-preview')).toHaveCount(0);
  await expect(page.locator('#file-editor')).toBeEditable();
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'GET' && r.path.endsWith('/note.txt')).length, 2);
});

test('failed directory prerequisite never leaves an existing dirty preview loading', async t => {
  let failDirectory = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path.startsWith('/_desktop/files/')) {
      if (r.method === 'PROPFIND') return failDirectory ? { status: 503 } : { status: 207, body: listing('original', mtime1) };
      if (r.method === 'GET') return { body: 'original', headers: { 'Last-Modified': mtime1 } };
    }
  });
  await button(page, 'tab-Files').click();
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await page.locator('#file-editor').fill('keep this unsaved draft');
  const reads = requests.filter(r => r.method === 'GET' && r.path.endsWith('/note.txt')).length;
  failDirectory = true;
  await button(page, 'refresh-files').click();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(1);
  await expect(page.locator('#file-editor')).toHaveValue('keep this unsaved draft');
  await expect(button(page, 'refresh-files')).not.toHaveAttribute('aria-busy', 'true');
  // A failed directory prerequisite leaves the existing editor usable, not a loading replacement.
  await expect(page.locator('#file-editor')).toBeEditable();
  await expect(button(page, 'retry-file-preview')).toHaveCount(0);
  await expect(page.locator('.file-reread')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'GET' && r.path.endsWith('/note.txt')).length, reads);
  assert.equal(requests.filter(r => ['PUT', 'COPY', 'MOVE', 'DELETE'].includes(r.method) && r.path.startsWith('/_desktop/files/')).length, 0);
});


test('narrow response settings retain native body scroll and allow the second model choice', async t => {
  const model = (modelRef: string | null) => ({ modelRef, label: modelRef ? 'Second supported model with a long visible label' : 'Work model', provider: 'fixture', model: 'supported', thinkingLevels: ['off', 'high'], defaultThinkingLevel: 'off' });
  let selected: string | null = null;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 4 } };
    if (r.path.endsWith('/chat-models')) return { json: { defaultModel: model(null), models: [...Array.from({ length: 10 }, (_, index) => model(`other-${index}`)), model('second-model')], availability: 'available' } };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') selected = JSON.parse(r.body).modelRef;
      return { json: { sessionId: 'session-1', modelRef: selected, model: model(selected), thinkingLevel: 'off', thinkingProfile: null, availability: 'available' } };
    }
  });
  await page.setViewportSize({ width: 360, height: 480 });
  await button(page, 'open-chat-settings').click();
  await expect(page.locator('#response-model-options')).toBeVisible();
  assert.equal((await page.locator('#modal').boundingBox())?.width, 225);
  const body = page.locator('#modal .modal-body');
  await expect.poll(() => body.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
  const box = await body.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + 3, box.y + box.height / 2);
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => body.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  const offset = await body.evaluate(node => node.scrollTop);
  await page.waitForTimeout(250);
  assert.ok(await body.evaluate(node => node.scrollTop) >= offset);
  await page.locator('[data-action="choose-chat-setting"][data-option-value="second-model"]').click();
  await expect.poll(() => requests.filter(r => r.path.endsWith('/chat-options') && r.method === 'PATCH').length).toBe(1);
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#response-settings-trigger')).toContainText('Second supported model');
});

test('startup status failure has one original actionable notice and retained connection recovery', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => failed && r.path === 'status' ? { status: 503, json: { message: 'Original startup status unavailable' } } : undefined, false, false, undefined, true);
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
  assert.equal(requests.some(r => r.method === 'POST' || r.method === 'PUT'), false);
});

test('deep Work bootstrap collection failure recovers through the canonical Works owner only', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => failed && r.path === 'works' ? { status: 503, json: { message: 'Original bootstrap Works unavailable' } } : undefined, false, false, undefined, true);
  const notice = page.locator('.notice-error').filter({ hasText: 'Original bootstrap Works unavailable' });
  await expect(notice).toHaveCount(1);
  await expect(page.locator('.notice-error')).toContainText('Original bootstrap Works unavailable');
  await notice.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(page).toHaveURL(/#\/works$/);
  await expect(notice).toHaveCount(1);
  failed = false;
  await button(page, 'retry-works').click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator('.work-name')).toContainText('Recovery Work');
  assert.equal(requests.some(r => r.method === 'POST' || r.method === 'PUT'), false);
});

test('startup original-record failure retains record recovery without manual ID input and never claims an empty confirmed list', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => failed && r.path === 'known-operations' ? { status: 503, json: { message: 'Original record read unavailable' } } : undefined, false, false, undefined, true);
  const notice = page.locator('.notice-error').filter({ hasText: 'Original record read unavailable' });
  await expect(notice).toHaveCount(1);
  await notice.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(page.locator('#operation-query')).toHaveCount(0);
  await expect(page.locator('#modal')).toContainText('Original record read unavailable');
  await expect(page.locator('#modal .operation-list')).toBeEmpty();
  failed = false;
  await button(page, 'retry-known-operations').click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator('#operation-query')).toHaveCount(0);
  assert.equal(requests.some(r => r.method === 'POST' || r.method === 'PUT'), false);
});

test('zero-Work original-record failure remains recoverable after its notice is dismissed', async t => {
  let failed = true;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: [] } };
    if (r.path === 'known-operations' && failed) return { status: 503, json: { message: 'Original record collection unavailable' } };
  }, false, false, undefined, true);
  const notice = page.locator('.notice-error').filter({ hasText: 'Original record collection unavailable' });
  await expect(notice).toHaveCount(1);
  await notice.locator('.notice-close').click();
  await page.goto(base + '/#/works');
  await expect(notice).toHaveCount(0);
  const entry = button(page, 'works-tasks');
  await expect(entry).toBeVisible();
  await expect(entry).not.toContainText('(0)');
  await entry.click();
  await expect(page.locator('#modal')).toContainText('Original record collection unavailable');
  await expect(button(page, 'retry-known-operations')).toBeVisible();
  failed = false;
  await button(page, 'retry-known-operations').click();
  await expect(page.locator('#modal')).not.toContainText('Original record collection unavailable');
  assert.equal(requests.some(r => r.method === 'POST' || r.method === 'PUT'), false);
});

function fs52Listing(names: string[]) {
  return `<d:multistatus xmlns:d="DAV:">${names.map(name => `<d:response><d:href>/_desktop/files/works/work-1/files/${name}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>8</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`;
}
async function fs52Settings(page: Page) {
  await button(page, 'work-menu').click();
  await button(page, 'settings').click();
}

test('FS52-A obsolete file refresh cannot publish an error into a newer selection', async t => {
  const gate = deferred();
  t.after(async () => gate.resolve());
  let holdNextListing = false;
  const { page, requests } = await fixture(t, async r => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') {
      if (holdNextListing) {
        holdNextListing = false;
        await gate.promise;
      }
      return { status: 207, body: fs52Listing(['note.txt', 'other.txt']) };
    }
    if (r.method === 'GET') return { body: r.path.endsWith('/note.txt') ? 'note body' : 'other body', headers: { 'Last-Modified': mtime1 } };
  });
  await button(page, 'tab-Files').click();
  await page.locator('[data-action="open-file"][data-path="/other.txt"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('other body');
  const reads = requests.filter(r => r.method === 'PROPFIND').length;
  holdNextListing = true;
  const originalRequest = page.waitForRequest(request => request.method() === 'PROPFIND');
  await button(page, 'refresh-files').click();
  const heldRequest = await originalRequest;
  await expect.poll(() => requests.filter(r => r.method === 'PROPFIND').length).toBe(reads + 1);
  await button(page, 'close-file').click();
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(page.locator('#file-editor')).toHaveValue('note body');
  gate.resolve();
  const response = await heldRequest.response();
  await response?.finished();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  await expect(button(page, 'refresh-files')).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(0);
  await expect(page.locator('#file-editor')).toHaveValue('note body');
  assert.equal(requests.filter(r => ['PUT', 'DELETE', 'COPY', 'MOVE'].includes(r.method)).length, 0);
});

test('FS52-ZH acknowledged versioned Save does not become a translated readback error', async t => {
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1) };
    if (r.method === 'GET') return { body: 'original', headers: { 'Last-Modified': mtime1 } };
    if (r.method === 'PUT') return { status: 204, headers: { 'Last-Modified': mtime2 } };
  });
  await page.evaluate(async () => (await import(new URL('/desktop/browser/locale.js', location.href).href)).chooseLocale('zh-CN'));
  await button(page, 'tab-Files').click();
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await page.locator('#file-editor').fill('新的已提交正文');
  await expect(page.locator('.file-target-toolbar')).toContainText('未保存');
  const acknowledged = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/note.txt') && response.status() === 204);
  await button(page, 'save-file').click();
  assert.equal((await acknowledged).status(), 204);
  await expect(page.locator('.file-target-toolbar')).toContainText('已保存');
  await expect(button(page, 'save-file')).not.toHaveAttribute('aria-busy', 'true');
  await expect(button(page, 'save-file').locator('.pending-dots')).toHaveCount(0);
  await expect(button(page, 'save-file')).toBeDisabled();
  await expect(page.locator('#file-editor')).toHaveValue('新的已提交正文');
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(0);
  await expect(page.locator('[data-action-status]').filter({ hasText: '刷新未确认' })).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'PUT').length, 1);
});

test('FS52-E-save fresh configuration GET retires only the confirmed Save readback error', async t => {
  let failRead = false;
  let desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'original', mcp: { servers: [] } };
  const active = structuredClone(desired);
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH') {
      const patch = JSON.parse(r.body);
      if (typeof patch.agentsMd === 'string') desired = { ...desired, agentsMd: patch.agentsMd };
      failRead = true;
      return { json: { desired, active, pendingApply: true } };
    }
    if (r.path !== 'works/work-1/configuration') return;
    return failRead ? { status: 503, json: { message: 'FS52 original configuration read unavailable' } }
      : { json: { desired, active, pendingApply: desired.agentsMd !== active.agentsMd, runtime: { state: 'ready' } } };
  });
  await fs52Settings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('saved new instructions');
  await button(page, 'save-config').click();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(1);
  await expect(page.locator('.notice-host .notice-error')).toContainText('FS52 original configuration read unavailable');
  await expect(page.locator('#agents-editor')).toHaveValue('saved new instructions');
  failRead = false;
  await button(page, 'refresh-config').click();
  await expect(button(page, 'apply-config')).toBeEnabled();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(0);
  await expect(page.locator('[data-action-status]').filter({ hasText: 'FS52 original configuration read unavailable' })).toHaveCount(0);
  assert.equal(requests.filter(r => r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH').length, 1);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply')).length, 0);
});

test('FS52-E-apply failed configuration read cannot authorize Apply from stale pendingApply', async t => {
  let failRead = false, applied = false;
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved', mcp: { servers: [] } };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration/apply') {
      applied = true;
      failRead = true;
      return { status: 202, json: { workId: 'work-1', operationId: 'fs52-apply' } };
    }
    if (r.path === 'operations/fs52-apply') return { json: { operationId: 'fs52-apply', workId: 'work-1', kind: 'apply-configuration', state: 'succeeded' } };
    if (r.path === 'works/work-1/configuration') return failRead ? { status: 503, json: { message: 'FS52 Apply read unavailable' } }
      : { json: { desired, active: applied ? desired : { ...desired, agentsMd: 'old' }, pendingApply: !applied, runtime: { state: 'ready' } } };
  });
  await fs52Settings(page);
  await button(page, 'apply-config').click();
  await expect(page.locator('.notice-host .notice-error')).toContainText('FS52 Apply read unavailable');
  await expect(button(page, 'apply-config')).toHaveCount(0);
  await expect(page.locator('.configuration-state')).toContainText('Not confirmed');
  failRead = false;
  await button(page, 'refresh-config').click();
  await expect(page.locator('.configuration-compact')).toContainText('Applied');
  await expect(button(page, 'apply-config')).toHaveCount(0);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply') && r.method === 'POST').length, 1);
});

test('FS52-selection current rows reconcile separately from original partial and unknown results', async t => {
  let names = ['note.txt', 'success.txt', 'blocked.txt', 'unknown.txt'];
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') return { status: 207, body: fs52Listing(names) };
    if (r.method === 'DELETE') {
      const name = r.path.split('/').pop()!;
      if (name === 'blocked.txt') return { status: 403, json: { message: 'Original explicit rejection' } };
      names = names.filter(item => item !== name);
      return name === 'unknown.txt' ? { status: 502, json: { message: 'Original write receipt unavailable' } } : { status: 204 };
    }
  });
  await button(page, 'tab-Files').click();
  for (const name of ['success.txt', 'blocked.txt', 'unknown.txt']) await page.locator(`[data-file-select="/${name}"]`).check();
  await button(page, 'file-delete').click();
  await button(page, 'confirm-file-delete').click();
  const originalUnknown = page.locator('#modal .transfer-results .transfer-row').filter({ has: page.locator('code', { hasText: /^\/unknown\.txt$/ }) });
  await expect(originalUnknown).toHaveCount(1);
  await expect(originalUnknown).toContainText('unknown · Result not confirmed (502).');
  await expect(page.locator('#modal [data-retry-source="/unknown.txt"]')).toHaveCount(0);
  await expect(page.locator('#modal [data-retry-source="/blocked.txt"]')).toHaveCount(1);
  await expect(page.locator('#modal [data-retry-source="/success.txt"]')).toHaveCount(0);
  await page.locator('#modal .modal-head [data-action=close-modal]').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('.selection-count')).toContainText('1');
  await expect(page.locator('[data-file-select="/blocked.txt"]')).toBeChecked();
  await expect(page.locator('[data-file-select="/note.txt"]')).not.toBeChecked();
  await expect(page.locator('.main-panel .transfer-results')).toContainText('/unknown.txt');
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 3);
});

test('sticky file read failure leaves narrow Work options and Settings pointer-accessible', async t => {
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1) };
    if (r.method === 'GET') return { status: 503, json: { message: 'Original file unavailable' } };
  });
  await setNarrowViewport(page, 455, 772);
  await openSidebar(page); await button(page, 'tab-Files').click(); await closeSidebarOnNarrow(page);
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(1);
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await expect(page.locator('[role="menu"][data-menu-scope="work-header"]')).toBeVisible();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
  await expect(page.locator('.settings-page')).toBeVisible();
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(1);
  assert.equal(requests.filter(r => ['POST', 'PUT', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method) && !r.path.endsWith('/configuration/editor/read')).length, 0);
});

test('sticky directory read failure leaves narrow File More and New folder pointer-accessible', async t => {
  let failed = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path.startsWith('/_desktop/files/') && r.method === 'PROPFIND') return failed
      ? { status: 503, json: { message: 'Original directory unavailable' } }
      : { status: 207, body: listing('original', mtime1) };
  });
  await setNarrowViewport(page, 455, 772);
  await openSidebar(page); await button(page, 'tab-Files').click(); await closeSidebarOnNarrow(page);
  await expect(page.locator('.file-row')).toHaveCount(1);
  failed = true;
  await button(page, 'refresh-files').click();
  await expect(page.locator('.notice-host .notice-error').filter({ hasText: '/ · Workspace cannot be read (503).' })).toHaveCount(1);
  await button(page, 'file-add').click();
  await expect(page.locator('.file-actions-menu')).toBeVisible();
  await page.locator('.file-actions-menu [data-action="new-folder"]').click();
  await expect(page.locator('#modal #form-name')).toBeVisible();
  await page.locator('#modal [data-action="confirm-folder"]').click();
  await expect(page.locator('#modal')).toContainText('Enter a name without path separators.');
  await expect(page.locator('#modal #form-name')).toHaveValue('');
  assert.equal(requests.filter(r => r.method === 'MKCOL').length, 0);
  await expect(page.locator('.notice-host .notice-error').filter({ hasText: '/ · Workspace cannot be read (503).' })).toHaveCount(1);
  await expect(page.locator('.notice-host .notice-error').filter({ hasText: 'Enter a name without path separators.' })).toHaveCount(1);
  await expect(page.locator('.notice-host .notice-error')).toHaveCount(2);
  await expect(page.locator('#app')).not.toContainText('Original directory unavailable');
  await expect(page.locator('.notice-host')).not.toContainText('Original directory unavailable');
  assert.equal(requests.filter(r => ['POST', 'PUT', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
});

test('FS52 native XHR mixed uploads preserve 201 and 502 while retrying only the original 403 file', async t => {
  const directory = '/_desktop/files/works/work-1/files/';
  const files = ['success.bin', 'blocked.bin', 'unknown.bin'].map((name, index) => ({
    name, mimeType: 'application/octet-stream', buffer: Buffer.from([0, 255, index, 128]),
  }));
  const puts: { path: string; bytes: Buffer; condition: string | undefined; status: number }[] = [];
  const previousUploadHandler = nativeUploadHandler;
  t.after(async () => { nativeUploadHandler = previousUploadHandler; });
  nativeUploadHandler = async (request, response) => {
    const path = new URL(request.url!, base).pathname;
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const previous = puts.filter(put => put.path === path).length;
    const status = path === directory + 'blocked.bin' && previous === 0 ? 403
      : path === directory + 'unknown.bin' ? 502 : 201;
    puts.push({ path, bytes: Buffer.concat(chunks), condition: request.headers['if-none-match'], status });
    response.writeHead(status, { 'Content-Type': 'application/json', 'Last-Modified': mtime2 });
    response.end(status === 201 ? '' : JSON.stringify({ message: status === 403 ? 'Synthetic upload denied' : 'Synthetic upload acknowledgement unavailable' }));
  };
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(directory)) return;
    if (r.method === 'PUT') return { passthrough: true };
    if (r.method === 'HEAD') return { status: 404 };
    if (r.method === 'PROPFIND') return { status: 207, body: listing('original', mtime1) };
  });
  await button(page, 'tab-Files').click();
  await button(page, 'file-add').click();
  await page.locator('#file-actions [data-action=upload]').click();
  await page.locator('#upload-input').setInputFiles(files);
  const rows = page.locator('#modal .transfer-results .transfer-row');
  const row = (name: string) => rows.filter({ has: page.locator('code', { hasText: '/' + name }) });
  await expect(rows).toHaveCount(3);
  await expect(row('success.bin')).toContainText('Confirmed');
  await expect(row('blocked.bin')).toContainText('Request failed (403)');
  await expect(row('unknown.bin')).toContainText(/unknown/i);
  await expect(row('unknown.bin')).toContainText('Result not confirmed (502)');
  await expect(page.locator('#modal .transfer-results')).not.toContainText('Synthetic upload denied');
  await expect(page.locator('#modal .transfer-results')).not.toContainText('Synthetic upload acknowledgement unavailable');
  assert.deepEqual(puts.map(put => put.status), [201, 403, 502]);
  for (const [index, put] of puts.entries()) {
    assert.equal(put.path, directory + files[index]!.name);
    assert.deepEqual(put.bytes, files[index]!.buffer);
    assert.equal(put.condition, '*');
  }
  const retry = page.locator('#modal [data-action=confirm-upload-overwrite][data-upload-mode=retry]');
  await expect(retry).toBeEnabled();
  await expect(page.locator('#modal [data-upload-mode=overwrite]')).toHaveCount(0);
  await retry.click();
  await expect(row('blocked.bin')).toContainText('Confirmed');
  await expect(row('success.bin')).toContainText('Confirmed');
  await expect(row('unknown.bin')).toContainText('Result not confirmed (502)');
  await expect(retry).toHaveCount(0);
  await expect(page.locator('#modal [data-upload-mode=overwrite]')).toHaveCount(0);
  assert.deepEqual(puts.map(put => [put.path, put.status]), [
    [directory + 'success.bin', 201], [directory + 'blocked.bin', 403],
    [directory + 'unknown.bin', 502], [directory + 'blocked.bin', 201],
  ]);
  assert.deepEqual(puts[3]!.bytes, files[1]!.buffer);
  assert.equal(puts[3]!.condition, '*');
  const heads = requests.filter(r => r.method === 'HEAD').map(r => r.path);
  assert.deepEqual(heads, [directory + 'success.bin', directory + 'blocked.bin', directory + 'unknown.bin', directory + 'blocked.bin']);
  await page.locator('#modal .modal-footer [data-action=close-modal]').click();
  await button(page, 'file-add').click();
  await page.locator('#file-actions [data-action=upload]').click();
  await page.locator('#upload-input').setInputFiles(files[2]!);
  await expect(page.locator('.notice-host')).toContainText('The earlier result for /unknown.bin is unknown');
  assert.deepEqual(requests.filter(r => r.method === 'HEAD').map(r => r.path), heads);
  assert.equal(puts.length, 4);
  assert.equal(requests.filter(r => r.method === 'PUT').length, 4);
  assert.equal(requests.filter(r => ['POST', 'PATCH', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
});

test('Save unknown HTTP receipt keeps the original draft locked without a false Confirmed result or replay', async t => {
  const path = '/_desktop/files/works/work-1/files/note.txt';
  let saved = 'original';
  const { page, requests } = await fixture(t, r => {
    if (r.method === 'PROPFIND') return { status: 207, body: listing(saved, mtime1) };
    if (r.path === path && r.method === 'GET') return { body: saved, headers: { 'Last-Modified': mtime1 } };
    if (r.path === path && r.method === 'PUT') {
      saved = r.body;
      return { status: 502, json: { message: 'Synthetic acknowledgement lost after write' } };
    }
  });
  await button(page, 'tab-Files').click();
  await page.locator('[data-action=open-file][data-path="/note.txt"]').click();
  await page.locator('#file-editor').fill('original submitted draft');
  await button(page, 'save-file').click();
  const notice = page.locator('.notice-host .notice-unknown').filter({ hasText: '/note.txt' });
  await expect(notice).toContainText('0 paths confirmed; 1 need review');
  await expect(page.locator('.notice-host .notice-success')).toHaveCount(0);
  await expect(page.locator('[data-action-status]').filter({ hasText: /^Confirmed$/ })).toHaveCount(0);
  await expect(page.locator('#workspace-main')).toContainText('The previous write needs review');
  await expect(page.locator('#file-editor')).toHaveValue('original submitted draft');
  await expect(button(page, 'save-file')).toBeDisabled();
  await notice.locator('.notice-close').click();
  await expect(notice).toHaveCount(0);
  await expect(button(page, 'save-file')).toBeDisabled();
  await expect(page.locator('#workspace-main')).toContainText('The previous write needs review');
  await button(page, 'refresh-files').click();
  await expect(page.locator('.file-reread')).toContainText('original submitted draft');
  await expect(page.locator('#file-editor')).toHaveValue('original submitted draft');
  assert.equal(requests.filter(r => r.path === path && r.method === 'PUT').length, 1);
  assert.equal(requests.filter(r => r.path === path && r.method === 'PUT')[0]?.body, 'original submitted draft');
  assert.equal(requests.filter(r => ['POST', 'PATCH', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
});

test('known Operation details shares an in-flight automatic observation without replaying a write', async t => {
  const operation = deferred();
  t.after(async () => { operation.resolve(); });
  let operationStarted = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'original-polled-start', workId: 'work-1', type: 'Start Work' }] } };
    if (r.path === 'operations/original-polled-start') {
      operationStarted = true;
      await operation.promise;
      return { json: { operationId: 'original-polled-start', workId: 'work-1', kind: 'start-work', state: 'succeeded' } };
    }
  }, false, false);
  await expect.poll(() => operationStarted).toBe(true);
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'find-work-task').click();
  await page.locator('[data-action="operation"][data-id="original-polled-start"]').click();
  operation.resolve();
  await expect(page.locator('#modal .operation-technical > summary')).toBeVisible();
  await page.locator('#modal .operation-technical > summary').click();
  await expect(page.locator('#modal .operation-technical')).toContainText('original-polled-start');
  assert.equal(requests.filter(r => r.path === 'operations/original-polled-start' && r.method === 'GET').length, 1);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('known Operation details survives late ready-Work Service hydration without replaying a write', async t => {
  const services = deferred(), operation = deferred();
  t.after(async () => {
    services.resolve();
    operation.resolve();
  });
  let servicesStarted = false, operationStarted = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'original-ready-start', workId: 'work-1', type: 'Start Work' }] } };
    if (r.path === 'works/work-1/services') {
      servicesStarted = true;
      await services.promise;
      return { json: { services: [] } };
    }
    if (r.path === 'operations/original-ready-start') {
      operationStarted = true;
      await operation.promise;
      return { json: { operationId: 'original-ready-start', workId: 'work-1', kind: 'start-work', state: 'succeeded' } };
    }
  }, false, false);
  await expect.poll(() => servicesStarted).toBe(true);
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="work-info"]').click();
  await expect(page.locator('.work-inspector')).toBeVisible();
  await button(page, 'find-work-task').click();
  await page.locator('[data-action="operation"][data-id="original-ready-start"]').click();
  await expect.poll(() => operationStarted).toBe(true);
  services.resolve();
  await expect(page.locator('#modal-title')).toBeVisible();
  await expect(page.locator('#operation-query')).toHaveCount(0);
  operation.resolve();
  await expect(page.locator('#modal .operation-technical > summary')).toBeVisible();
  await page.locator('#modal .operation-technical > summary').click();
  await expect(page.locator('#modal .operation-technical')).toContainText('original-ready-start');
  assert.equal(requests.filter(r => r.path === 'operations/original-ready-start' && r.method === 'GET').length, 1);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('known Operation details survives late stopped-Work Service hydration without replaying a write', async t => {
  const services = deferred(), operation = deferred();
  t.after(async () => {
    services.resolve();
    operation.resolve();
  });
  let servicesStarted = false, operationStarted = false;
  const work = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped', controlVersion: 2 };
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'original-stop', workId: 'work-1', type: 'Stop Work' }] } };
    if (r.path === 'works') return { json: { works: [work] } };
    if (r.path === 'works/work-1') return { json: work };
    if (r.path === 'works/work-1/services') {
      servicesStarted = true;
      await services.promise;
      return { json: { services: [{ serviceId: 'late-service', name: 'Original stopped Service', enabled: true, observedState: 'stopped', access: { hostname: 'synthetic.work.test', ports: [{ port: 80, url: 'http://synthetic.work.test' }] } }] } };
    }
    if (r.path === 'operations/original-stop') {
      operationStarted = true;
      await operation.promise;
      return { json: { operationId: 'original-stop', workId: 'work-1', kind: 'stop-work', state: 'succeeded' } };
    }
  }, false, false);
  await expect.poll(() => servicesStarted).toBe(true);
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="work-info"]').click();
  await expect(page.locator('.work-inspector')).toBeVisible();
  await button(page, 'find-work-task').click();
  await page.locator('[data-action="operation"][data-id="original-stop"]').click();
  await expect.poll(() => operationStarted).toBe(true);
  services.resolve();
  await expect(page.locator('.work-read-feedback')).toHaveCount(0);
  await expect(page.locator('#modal-title')).toBeVisible();
  await expect(page.locator('#operation-query')).toHaveCount(0);
  operation.resolve();
  await expect(page.locator('#modal .operation-technical > summary')).toBeVisible();
  await page.locator('#modal .operation-technical > summary').click();
  await expect(page.locator('#modal .operation-technical')).toContainText('original-stop');
  assert.equal(requests.filter(r => r.path === 'operations/original-stop' && r.method === 'GET').length, 1);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('original snapshot lookup survives late stopped-Work Service hydration without replaying a write', async t => {
  const services = deferred(), snapshot = deferred();
  t.after(async () => {
    services.resolve();
    snapshot.resolve();
  });
  let servicesStarted = false, snapshotStarted = false;
  const work = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped', controlVersion: 2 };
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works') return { json: { works: [work] } };
    if (r.path === 'works/work-1') return { json: work };
    if (r.path === 'works/work-1/services') {
      servicesStarted = true;
      await services.promise;
      return { json: { services: [{ serviceId: 'late-service', name: 'Original stopped Service', enabled: true, observedState: 'stopped', access: { hostname: 'synthetic.work.test', ports: [{ port: 80, url: 'http://synthetic.work.test' }] } }] } };
    }
    if (r.path === 'work-snapshots/original-snapshot') {
      snapshotStarted = true;
      await snapshot.promise;
      return { json: { snapshotId: 'original-snapshot', operationId: 'original-export', workId: 'work-1', state: 'succeeded', size: 42, digest: 'a'.repeat(64), expiresAt: '2099-01-01T00:00:00Z' } };
    }
  }, false, false);
  await expect.poll(() => servicesStarted).toBe(true);
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="work-info"]').click();
  await expect(page.locator('.work-inspector')).toBeVisible();
  await button(page, 'find-previous-export').click();
  await page.locator('#snapshot-query').fill('original-snapshot');
  await button(page, 'lookup-snapshot').click();
  await expect.poll(() => snapshotStarted).toBe(true);
  services.resolve();
  await expect(page.locator('.work-read-feedback')).toHaveCount(0);
  await expect(page.locator('#modal #snapshot-query')).toHaveValue('original-snapshot');
  snapshot.resolve();
  await expect(page.locator('#modal .export-snapshot')).toBeVisible();
  await expect(page.locator('#modal .export-snapshot')).toContainText('original-snapshot');
  await expect(page.locator('#modal .export-snapshot')).toContainText('original-export');
  assert.equal(requests.filter(r => r.path === 'work-snapshots/original-snapshot' && r.method === 'GET').length, 1);
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0);
});

test('V14 Works home keeps compact rows and ordered controls at desktop and mobile widths', async t => {
  const works = [
    { id: 'work-1', name: 'Recovery Work', description: 'An existing Work', observedState: 'ready', desiredState: 'running' },
    { id: 'work-2', name: 'A very long existing Work name 保留原始工作名称 without overflow', description: 'Retained stopped Work', observedState: 'stopped', desiredState: 'stopped' },
  ];
  const { page, requests } = await fixture(t, r => r.path === 'works' ? { json: { works } } : undefined);
  await button(page, 'back-works').click();
  await expect(page.locator('.work-row')).toHaveCount(2);
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    const content = await page.locator('.works-page').boundingBox();
    const row = await page.locator('.work-row').first().boundingBox();
    assert(content && row);
    assert.ok(content.width > 0 && content.x >= 0);
    assert.ok(row.height >= 40 && row.height <= 120, `compact confirmed row at ${width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await expect(button(page, 'retry-works')).toBeVisible();
    await expect(button(page, 'new-work')).toBeVisible();
    await expect(button(page, 'account')).toBeVisible();
    await expect(page.locator('[data-action=filter-works][data-filter=all]')).toHaveAttribute('aria-pressed', 'true');
    if (width === 1440) {
      const toolbar = await page.locator('.works-toolbar').boundingBox();
      const heading = await page.locator('.works-toolbar .directory-heading').boundingBox();
      const search = await page.locator('#search').boundingBox();
      assert(toolbar && heading && search);
      assert.ok(row.y > toolbar.y && heading.x < search.x, 'directory controls precede the rows');
      const rowColumns = await page.locator('.work-row').evaluateAll(rows => rows.map(item => Array.from(item.children, child => Math.round(child.getBoundingClientRect().x))));
      assert.equal(rowColumns.length, 2);
      assert.ok(rowColumns[0]!.every((x, index) => Math.abs(x - rowColumns[1]![index]!) <= 4), 'row columns remain aligned');
    }
    const directory = process.env.PIWORK_TEST_SCREENSHOT_DIR;
    if (directory) {
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/06-works-home-${width}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.work-row').first().click({ position: { x: 5, y: 5 } });
  await expect(page.locator('.work-row')).toHaveCount(2);
  await page.locator('#search').fill('Recovery');
  await expect(page.locator('.work-row')).toHaveCount(1);
  await button(page, 'clear-search').click();
  await expect(page.locator('.work-row')).toHaveCount(2);
  await page.locator('.work-name[data-action="open-work"][data-id="work-1"]').click();
  await expect(page.locator('.work-header')).toBeVisible();
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    const header = await page.locator('.work-header').boundingBox();
    assert(header);
    assert.ok(header.height <= 48, `single compact Work bar at ${width}`);
    const tabs = page.locator('.work-header > .work-tabs');
    if (await tabs.isVisible()) {
      const bounds = await tabs.boundingBox();
      assert.ok(bounds && bounds.y >= header.y && bounds.y + bounds.height <= header.y + header.height + 1, 'Work controls remain in the single bar');
    }
    await expect(page.locator('#composer')).toHaveCount(1);
    await expect(page.locator('[data-action=tab-Chat]')).toHaveCount(0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0, 'layout and search must not mutate a Work');
});

test('V13 composer preserves the draft while compact sizing and editor expansion remain view-only', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkForRecovery(page);
  await openSharedChat(page);
  const editor = page.locator('#composer');
  await editor.fill('Preserve this draft 草稿');
  await expect(button(page, 'send-message')).toBeEnabled();
  // The shared control transition is 120ms; read the settled send fill.
  await page.waitForTimeout(180);
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await openSharedChat(page);
    await expect(page.locator('#composer')).toHaveCount(1);
    const chatToggle = button(page, 'toggle-workspace-chat');
    if (await chatToggle.count()) {
      await expect(chatToggle).toHaveAttribute('aria-label', /chat/i);
      await expect(chatToggle).toHaveAttribute('aria-expanded', 'true');
    }
    const geometry = await page.locator('.composer').evaluate(box => {
      const input = box.querySelector('textarea')!;
      const send = box.querySelector<HTMLElement>('[data-action=send-message]')!;
      const upload = box.querySelector<HTMLElement>('[data-action=add-chat-images]')!;
      const model = box.querySelector<HTMLElement>('#response-settings-trigger')!;
      const expand = box.querySelector<SVGElement>('.composer-expand svg')!;
      return { background: getComputedStyle(box).backgroundColor, composerHeight: box.getBoundingClientRect().height, height: input.getBoundingClientRect().height,
        resize: getComputedStyle(input).resize, uploadWidth: upload.getBoundingClientRect().width, expandWidth: expand.getBoundingClientRect().width,
        sendWidth: send.getBoundingClientRect().width, sendHeight: send.getBoundingClientRect().height,
        sendColor: getComputedStyle(send).backgroundColor, uploadX: upload.getBoundingClientRect().x, modelX: model.getBoundingClientRect().x };
    });
    assert.equal(geometry.background, 'rgb(255, 255, 255)');
    assert.equal(geometry.resize, 'none');
    assert.equal(geometry.uploadWidth, 28);
    assert.equal(geometry.expandWidth, 16);
    assert.ok(geometry.composerHeight >= 83);
    assert.equal(geometry.height, 42);
    assert.equal(geometry.sendWidth, 31);
    assert.equal(geometry.sendHeight, 31);
    assert.equal(geometry.sendColor, 'rgb(59, 98, 82)');
    assert.ok(geometry.uploadX < geometry.modelX);
    await button(page, 'toggle-composer-editor').click();
    await expect(button(page, 'toggle-composer-editor')).toHaveAttribute('aria-expanded', 'true');
    assert.ok((await editor.boundingBox())!.height >= 180);
    await expect(editor).toBeFocused();
    await editor.press('Escape');
    await expect(button(page, 'toggle-composer-editor')).toHaveAttribute('aria-expanded', 'false');
    await expect(editor).toHaveValue('Preserve this draft 草稿');
    assert.equal((await editor.boundingBox())!.height, 42);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const directory = process.env.PIWORK_TEST_SCREENSHOT_DIR;
    if (directory) {
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/07-composer-${width}.png`, fullPage: true });
    }
  }
  await editor.fill('/literal');
  await expect(page.locator('.composer-caption.slash-mode')).toBeVisible();
  await expect(button(page, 'toggle-slash-mode')).toBeVisible();
  assert.equal(requests.filter(r => r.method !== 'GET').length, 0, 'editor presentation must not submit a Run or change preferences');
});

test('independent Model and Thinking entries retain paired autosave and unknown admission', async t => {
  const model = (modelRef: string | null) => ({ modelRef, label: modelRef ? 'Second model' : 'Work model', provider: 'fixture', model: 'supported', thinkingLevels: ['off', 'high'], defaultThinkingLevel: 'off' });
  let selected: string | null = null;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 4 } };
    if (r.path.endsWith('/chat-models')) return { json: { defaultModel: model(null), models: [model('second-model')], availability: 'available' } };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        const pair = JSON.parse(r.body);
        if (pair.thinkingLevel === 'high') return { abort: true };
        selected = pair.modelRef;
      }
      return { json: { sessionId: 'session-1', modelRef: selected, model: model(selected), thinkingLevel: 'off', thinkingProfile: null, availability: 'available' } };
    }
  });
  await page.locator('#composer').fill('Keep /thinking as draft text');
  await button(page, 'open-chat-settings').click();
  await expect(page.locator('#response-model-options [aria-selected=true]')).toBeFocused();
  await expect(page.locator('#modal .modal-head, #modal .modal-footer, #modal .response-setting-group')).toHaveCount(0);
  await page.locator('[data-option-value="second-model"]').click();
  await expect.poll(() => requests.filter(r => r.method === 'PATCH').length).toBe(1);
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#response-settings-trigger')).toBeFocused();
  await button(page, 'open-thinking-settings').click();
  await expect(page.locator('#response-thinking-options')).toBeVisible();
  assert.equal((await page.locator('#modal').boundingBox())?.width, 180);
  await expect(page.locator('#thinking-settings-trigger')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#response-settings-trigger')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('[data-kind="thinking"][data-option-value="high"]').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(button(page, 'send-message')).toBeDisabled();
  await button(page, 'open-thinking-settings').click();
  await expect(page.locator('#response-settings-status')).toContainText('Unconfirmed.');
  await expect(page.locator('#response-settings-status')).toContainText('Check original settings before sending.');
  await expect(page.locator('#response-settings-status')).toContainText('No change will be resent.');
  await page.keyboard.press('Escape');
  await expect(page.locator('#thinking-settings-trigger')).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('Keep /thinking as draft text');
  await expect(button(page, 'send-message')).toBeDisabled();
  await button(page, 'open-thinking-settings').click();
  await expect(page.locator('#modal [role=option]')).toHaveCount(0);
  await expect(page.locator('#modal [data-action=check-session-model]')).toBeFocused();
  const writes = requests.filter(r => r.method === 'PATCH').map(r => JSON.parse(r.body));
  assert.deepEqual(writes, [
    { modelRef: 'second-model', thinkingLevel: 'off', thinkingProfile: null },
    { modelRef: 'second-model', thinkingLevel: 'high', thinkingProfile: null },
  ]);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('compact Desktop surfaces preserve targets, unique entries and native chrome', async t => {
  const services = [
    { serviceId: 'a', name: 'Application A', enabled: true, observedState: 'ready', access: { hostname: 'a.work.test', ports: [{ name: 'web', port: 8000, url: 'http://a.work.test:8000/' }] } },
    { serviceId: 'b', name: 'Application B with a longer name', enabled: true, observedState: 'stopped', access: { hostname: 'b.work.test', ports: [{ name: 'web', port: 8001, url: 'http://b.work.test:8001/' }] } },
    { serviceId: 'worker', name: 'Background worker', enabled: false, observedState: 'stopped' },
  ];
  let empty = false;
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works' && empty) return { json: { works: [] } };
    if (r.method === 'PROPFIND') return { status: 207, body: listing('\noriginal file\n', mtime1) };
    if (r.path === '/_desktop/files/works/work-1/files/note.txt') return { body: '\noriginal file\n', headers: { 'Last-Modified': mtime1 } };
    if (r.path.endsWith('/services')) return { json: { services } };
    if (r.path === 'service-entries') return { json: { entryId: 'a-entry', entryUrl: 'about:blank', origin: 'http://a.work.test', embed: 'allowed' } };
    if (r.path === 'service-entries/a-entry') return { json: { embed: 'allowed' } };
    if (r.path.endsWith('/logs')) return { status: 503, json: { message: 'Logs temporarily unavailable' } };
  });
  await mkdir('dist/ui-apply', { recursive: true });
  await expect(page.locator('iframe')).toBeVisible();
  await page.locator('#composer').fill('\nKeep the original draft\n');
  // The transparent native editor sits on the themed composer surface with readable text.
  assert.equal(await page.locator('#composer').evaluate(element => element.tagName), 'TEXTAREA');
  for (const [scheme, background, color] of [
    ['light', 'rgb(255, 255, 255)', 'rgb(17, 24, 21)'],
    ['dark', 'rgb(30, 37, 48)', 'rgb(238, 242, 247)'],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator('#composer')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.agent-panel .composer')).toHaveCSS('background-color', background);
    await expect(page.locator('#composer')).toHaveCSS('color', color);
    await expect(page.locator('#composer')).toHaveValue('\nKeep the original draft\n');
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(button(page, 'send-message')).toHaveCSS('border-radius', '8px');
  await page.evaluate(() => { (window as any).compactFrame = document.querySelector('iframe');
  (window as any).compactComposer = document.querySelector('#composer');
  });

  await expect(page.locator('.agent-header [data-action=sessions]')).toHaveCount(1);
  await expect(page.locator('[data-action=sessions]')).toHaveCount(1);
  await expect(page.locator('.agent-title')).not.toContainText('Agent');
  await expect(page.locator('.work-header')).toHaveCSS('height', '44px');
  await expect(page.locator('.service-toolbar')).toHaveCount(0);
  await expect(page.locator('.work-header [data-action=service-picker]')).toHaveCount(1);
  await expect(page.locator('.agent-header')).toHaveCSS('height', '39px');
  await button(page, 'service-picker').click();
  await expect(page.locator('.service-picker-row')).toHaveCount(3);
  const columns = await page.locator('.service-choice').evaluateAll(rows => rows.map(row => {
    const status = row.querySelector('.status')!.getBoundingClientRect();
    const check = row.querySelector('.choice-check')!.getBoundingClientRect();
    return [status.x, check.x];
  }));
  assert.deepEqual(columns[0], columns[1]);
  assert.deepEqual(columns[1], columns[2]);
  await page.screenshot({ path: 'dist/ui-apply/service-picker-wide.png' });
  await page.locator('[data-action=service-details][data-id=b]').click();
  await expect(page.locator('#modal h2')).toHaveText('Application B with a longer name');
  await expect(page.locator('#service-select')).toHaveAttribute('data-service-id', 'a');
  await expect(page.locator('[data-action=service-action][data-control=start]')).toHaveAttribute('data-id', 'b');
  await expect(page.locator('[data-action=service-action][data-control=start]')).toBeEnabled();
  await expect(page.locator('#modal')).toContainText('Logs temporarily unavailable');
  await expect(page.locator('#composer')).toHaveValue('\nKeep the original draft\n');
  assert.equal(requests.filter(r => r.path.includes('/services/') && r.method === 'POST').length, 0);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.locator('#modal')).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'dist/ui-apply/service-management-narrow.png' });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await button(page, 'service-menu').click();
  const serviceMenu = page.locator('[role=menu][data-menu-scope=service]');
  await expect(serviceMenu).toBeVisible();
  await expect(serviceMenu.locator('[data-action=open-app],[data-action=open-window],[data-action=manage-services],[data-action=service-requests]')).toHaveCount(0);
  await expect(serviceMenu.locator('[data-action=copy-local]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await button(page, 'agent-menu').click();
  await expect(page.locator('[role=menu][data-menu-scope=agent] [data-action=sessions],[role=menu][data-menu-scope=agent] [data-action=new-session],[role=menu][data-menu-scope=agent] [data-action=focus-chat],[role=menu][data-menu-scope=agent] [data-action=restore-layout]')).toHaveCount(0);
  await expect(page.locator('[role=menu][data-menu-scope=agent] [data-action=pi-requests]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await button(page, 'focus-chat').click();
  await expect(button(page, 'restore-layout')).toBeVisible();
  await expect(page.locator('.agent-header [data-action=exit-service-focus]')).toHaveCount(0);
  await button(page, 'restore-layout').click();
  assert.equal(await page.evaluate(() => (window as any).compactFrame === document.querySelector('iframe')), true);
  assert.equal(await page.evaluate(() => (window as any).compactComposer === document.querySelector('#composer')), true);
  await button(page, 'tab-Files').click();
  await expect(page.locator('.files-toolbar')).toHaveCSS('height', '44px');
  await expect(button(page, 'file-add')).toHaveCSS('border-radius', '5px');
  const fileSelection = page.locator('[data-file-select]').first();
  await expect(fileSelection).toHaveClass(/accent-accent/);
  await fileSelection.check();
  await expect(button(page, 'file-copy')).toBeVisible();
  await button(page, 'clear-selection').click();
  await expect(fileSelection).not.toBeChecked();
  await button(page, 'open-file').click();
  await expect(page.locator('.file-target-toolbar')).toHaveCSS('height', '44px');
  await expect(page.locator('#file-editor')).toHaveValue('\noriginal file\n');
  await expect(page.locator('#file-editor')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(button(page, 'save-file')).toBeDisabled();
  await expect(page.locator('.editor-toolbar')).toHaveCount(0);
  await expect(page.locator('.file-refresh > svg')).toHaveAttribute('width', '16');
  await page.screenshot({ path: 'dist/ui-apply/file-detail-wide.png' });
  await button(page, 'work-menu').click();
  await button(page, 'settings').click();
  await expect(page.locator('.settings-layout > .settings-tabs')).toBeVisible();
  await expect(page.locator('.settings-language')).toHaveCount(0);
  await page.screenshot({ path: 'dist/ui-apply/settings-wide.png' });
  await page.locator('[data-action=settings-section][data-tab="AGENTS.md"]').click();
  const leadingDraft = '\nKeep the first empty line.\n';
  await page.locator('#agents-editor').fill(leadingDraft);
  await page.locator('[data-action=settings-section][data-tab="Skills"]').click();
  await page.locator('[data-action=settings-section][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue(leadingDraft);
  await button(page, 'back-works').click();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(page.locator('#agents-editor')).toHaveValue(leadingDraft);
  await button(page, 'discard-config').click();
  await button(page, 'back-works').click();
  const writes = requests.filter(r => r.method !== 'GET').length;
  await page.locator('[data-action=filter-works][data-filter=Ready]').click();
  await expect(page.locator('.work-row')).toHaveCount(1);
  await page.locator('#search').fill('Recovery');
  await page.locator('[data-action=filter-works][data-filter=all]').click();
  await expect(page.locator('#search')).toHaveValue('Recovery');
  assert.equal(requests.filter(r => r.method !== 'GET').length, writes);
  await button(page, 'account').click();
  await page.locator('[data-language-trigger=menu]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[role=menuitemradio][data-locale]')).toHaveCount(3);
  await expect(page.locator('[role=menu][data-menu-scope=global-account]')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-language-trigger=menu]')).toBeFocused();
  await expect(page.locator('[role=menu][data-menu-scope=global-account]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role=menu][data-menu-scope=global-account]')).toHaveCount(0);
  await button(page, 'connection').click();
  await expect(page.locator('.works-connection-result')).toHaveCount(4);
  await expect(page.locator('#modal .core-check-slot')).toHaveCount(0);
  await page.screenshot({ path: 'dist/ui-apply/core-pop-wide.png' });
  await page.keyboard.press('Escape');
  await page.locator('#search').fill('no-such-work');
  await expect(page.getByText('No matching Works', { exact: true })).toBeVisible();
  await expect(page.locator('.works-empty')).toContainText('No matching Works');
  await page.locator('#search').fill('');
  empty = true;
  await button(page, 'retry-works').click();
  const emptyState = page.locator('.works-empty');
  await expect(emptyState.getByText('Start with your first Work')).toBeVisible();
  await expect(button(page, 'new-work')).toBeVisible();
  await expect(page.locator('[data-action=new-work]:visible')).toHaveCount(1);
  await page.screenshot({ path: 'dist/ui-apply/empty-wide.png' });
  await button(page, 'import').click();
  await expect(page.locator('#modal').getByRole('heading', { name: 'Import Work' })).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'new-work').click();
  await expect(page.locator('#modal')).not.toHaveClass(/compact-menu/);
  await expect(page.locator('#create-name')).toBeVisible();
});

function editorReadReply(body: any, text: string, pendingApply = true) {
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' };
  return { json: { desired, active: desired, pendingApply,
    skillFiles: [{ path: 'SKILL.md', size: 10, editable: true, reason: null }, { path: 'references/note.txt', size: 10, editable: true, reason: null }],
    files: (body.files ?? []).map((file: any) => ({ ...file, text: file.path === 'SKILL.md' ? text : 'support' })) } };
}

test('Settings shows unsaved plus Core pending even with equal active JSON, independently of current file', async t => {
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1/configuration') return { json: { desired, active: desired, pendingApply: true } };
    if (r.path.endsWith('/configuration/editor/read')) return editorReadReply(JSON.parse(r.body), '# Original');
  });
  await openWorkSettings(page);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'pending');
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  assert.equal(requests.filter(r => r.path.endsWith('/editor/read') && JSON.parse(r.body).files?.some((file: any) => file.path === 'references/note.txt')).length, 0);
  await page.locator('#settings-file-selector').selectOption('references/note.txt');
  await expect(page.locator('#skill-file-editor')).toHaveValue('support');
  await page.locator('#skill-file-editor').fill('support draft');
  await page.locator('#settings-file-selector').selectOption('SKILL.md');
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await expect(page.locator('[data-file-state]')).toHaveAttribute('data-file-state', 'saved');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'pending');
  await expect(button(page, 'apply-config')).toBeDisabled();
  await expect(page.locator('[data-action="settings-skill"] .dirty-dot')).toHaveCount(1);
  await page.locator('#settings-file-selector').selectOption('references/note.txt');
  await expect(page.locator('#skill-file-editor')).toHaveValue('support draft');
});

for (const mode of ['matching-bytes', 'different-bytes', 'read-failed'] as const) test(`unknown Settings save reads original bytes without replay: ${mode}`, async t => {
  let saved = '# Original';
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      if (mode === 'matching-bytes') saved = JSON.parse(r.body).skillFiles[0].text;
      return { abort: true };
    }
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (mode === 'read-failed' && body.files && saved === '# check') return { status: 503, json: { code: 'RUNTIME_UNAVAILABLE', message: 'Original file read unavailable' } };
      return editorReadReply(body, saved);
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await page.locator('#skill-file-editor').fill('# Submitted');
  await button(page, 'save-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unknown');
  await page.locator('#skill-file-editor').fill('# Later draft');
  if (mode === 'read-failed') saved = '# check';
  await button(page, 'refresh-config').click();
  const lastRead = () => requests.filter(r => r.path.endsWith('/configuration/editor/read')).at(-1)!;
  await expect.poll(() => JSON.parse(lastRead().body).files).toEqual([{ skillName: 'saved', path: 'SKILL.md' }]);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Later draft');
  if (mode === 'matching-bytes') {
    await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
    await expect(button(page, 'save-config')).toBeEnabled();
    await expect(page.locator('.notice-unknown')).toHaveCount(0);
    await button(page, 'discard-config').click();
    await expect(page.locator('#skill-file-editor')).toHaveValue('# Submitted');
  } else {
    await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unknown');
    await expect(button(page, 'save-config')).toBeDisabled();
    await expect(button(page, 'apply-config')).toHaveCount(0);
  }
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH').length, 1);
});

test('withdrawing a rejected file save retires its feedback while preserving unrelated drafts', async t => {
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/configuration/editor/read')) return editorReadReply(JSON.parse(r.body), '# Original');
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') return { status: 400, json: { code: 'INVALID_CONFIGURATION', message: 'Rejected file edit' } };
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await page.locator('#skill-file-editor').fill('# Rejected');
  await button(page, 'save-config').click();
  await expect(page.locator('.notice-host')).toContainText('Rejected file edit');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('unrelated draft');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await page.locator('#skill-file-editor').fill('# Original');
  await expect(page.locator('[data-action-status]').filter({ hasText: 'Rejected file edit' })).toHaveCount(0);
  await expect(page.locator('.notice-host')).not.toContainText('Rejected file edit');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('unrelated draft');
});

for (const locale of ['en', 'zh-CN']) for (const width of [1440, 360]) test(`Settings compact states and menu remain stable at ${width}px ${locale}`, async t => {
  const { page } = await fixture(t, r => {
    if (r.path.endsWith('/configuration/editor/read')) return editorReadReply(JSON.parse(r.body), '# Original');
  });
  await page.setViewportSize({ width, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(`import('/desktop/browser/locale.js').then(locale => locale.chooseLocale('${locale}'))`);
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await expect(page.locator('.configuration-compact')).toHaveCount(1);
  await expect(page.locator('.configuration-state')).toHaveCount(0);
  await expect(page.locator('.settings-heading h1')).toHaveCount(1);
  await expect(page.locator('.settings-heading [data-action="back-work"]')).toHaveCount(1);
  await expect(page.locator('.settings-savebar')).toHaveCount(1);
  await expect(button(page, 'apply-config')).toHaveCount(0);
  await expect(button(page, 'save-config')).toBeDisabled();
  const saveBox = await button(page, 'save-config').boundingBox();
  assert.ok(saveBox && saveBox.width > 0 && saveBox.height > 0);
  await page.locator('#skill-file-editor').scrollIntoViewIfNeeded();
  const before = await page.locator('.settings-layout').evaluate(node => (node as HTMLElement).offsetTop);
  await page.locator('#skill-file-editor').fill('# Changed');
  const after = await page.locator('.settings-layout').evaluate(node => (node as HTMLElement).offsetTop);
  assert.equal(after, before, 'status change moved settings content');
  await page.locator('.skill-menu > summary').click();
  await expect(page.locator('.settings-menu-target')).toContainText('saved');
  await expect(page.locator('.settings-menu-target')).toContainText('Recovery Work');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const shots = process.env.PIWORK_TEST_SCREENSHOT_DIR;
  if (shots) {
    await mkdir(shots, { recursive: true });
    await page.screenshot({ path: `${shots}/settings-${width}-${locale}.png`, fullPage: true });
  }
});


test('unknown Skill add checks only its original name and retains the AGENTS draft', async t => {
  let added = false;
  const desired = () => ({ skills: added ? ['saved', 'new'] : ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' });
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      added = true;
      return { abort: true };
    }
    if (r.path.endsWith('/configuration/editor/read')) return { json: { desired: desired(), active: { ...desired(), skills: ['saved'] }, pendingApply: added, files: [], skillFiles: [] } };
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('keep after unknown add');
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await addSkillFromCatalog(page, 'new');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unknown');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  await button(page, 'refresh-config').click();
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'unsaved');
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'pending');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep after unknown add');
  const writes = requests.filter(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH');
  assert.equal(writes.length, 1);
  assert.deepEqual(JSON.parse(writes[0]!.body), { addSkills: ['new'] });
});

test('confirmed stopped Work allows validation Apply while old runtime loaded flags stay unavailable', async t => {
  const desired = { skills: ['saved'], packages: [], agentsMd: 'saved agents' };
  const raw = { id: 'work-1', name: 'Recovery Work', observedState: 'stopped', desiredState: 'stopped' };
  const { page } = await fixture(t, r => {
    if (r.path === 'works') return { json: { works: [raw] } };
    if (r.path === 'works/work-1') return { json: raw };
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: true,
      runtime: { state: 'ready', skills: [{ name: 'saved', loaded: true, modelVisible: true }] } } };
  });
  await openWorkSettings(page);
  await expect(button(page, 'apply-config')).toBeEnabled();
  await expect(page.locator('.settings-editor > .section-heading')).toContainText('Work stopped');
  await expect(page.locator('.settings-editor > .section-heading')).not.toContainText('Loaded');
});

test('configuration refresh cannot release an unknown original Apply', async t => {
  const desired = { skills: [], packages: [], agentsMd: 'saved' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'old-finished', workId: 'work-1', type: 'Apply Work configuration' }] } };
    if (r.path === 'operations/old-finished') return { json: { operationId: 'old-finished', workId: 'work-1', kind: 'apply-work-configuration', state: 'succeeded' } };
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: true, runtime: { state: 'ready' } } };
    if (r.path.endsWith('/configuration/apply')) return { abort: true };
  });
  await openWorkSettings(page);
  await button(page, 'apply-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'unknown');
  await expect(page.locator('.settings-status [data-action="check-task-operation"]')).toHaveCount(0);
  await expect(page.locator('.settings-status [data-action="operation"]')).toHaveCount(0);
  await button(page, 'refresh-config').click();
  await expect.poll(() => requests.filter(r => r.path.endsWith('/configuration') && r.method === 'GET').length).toBeGreaterThan(1);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'unknown');
  await expect(button(page, 'apply-config')).toBeDisabled();
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply') && r.method === 'POST').length, 1);
});

test('saving removal retires Undo and detached file dirtiness after the atomic save', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let saving = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/configuration/editor/read')) return editorReadReply(JSON.parse(r.body), '# Original');
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      saving = true;
      await gate.promise;
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await page.locator('#skill-file-editor').fill('# Detached draft');
  await page.locator('.skill-menu > summary').click();
  await page.locator('[data-action="remove-skill"]').click();
  await expect(button(page, 'undo-remove-skill')).toBeEnabled();
  await button(page, 'save-config').click();
  await expect.poll(() => saving).toBe(true);
  await expect(button(page, 'undo-remove-skill')).toBeDisabled();
  gate.resolve();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  await expect(button(page, 'undo-remove-skill')).toHaveCount(0);
  await expect(button(page, 'save-config')).toBeDisabled();
  const patch = JSON.parse(requests.find(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH')!.body);
  assert.deepEqual(patch, { removeSkills: ['saved'] });
});

test('valid constructor Skill and special file paths remain isolated editable text', async t => {
  const desired = { skills: ['constructor'], packages: [], agentsMd: '' };
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: false } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      return { json: { desired, active: desired, pendingApply: false,
        skillFiles: ['SKILL.md', 'constructor', '__proto__'].map(path => ({ path, size: 12, editable: true, reason: null })),
        files: (body.files ?? []).map((file: any) => ({ ...file, text: 'body ' + file.path })) } };
    }
    if (r.path.endsWith('/configuration/editor')) return { json: { desired, active: desired, pendingApply: true } };
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('body SKILL.md');
  await page.locator('#settings-file-selector').selectOption('constructor');
  await expect(page.locator('#skill-file-editor')).toHaveValue('body constructor');
  await page.locator('#skill-file-editor').fill('edited constructor');
  await page.locator('#settings-file-selector').selectOption('__proto__');
  await expect(page.locator('#skill-file-editor')).toHaveValue('body __proto__');
  await page.locator('#skill-file-editor').fill('edited proto');
  await button(page, 'save-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  const patch = JSON.parse(requests.find(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH')!.body);
  assert.deepEqual(patch.skillFiles.map((file: any) => file.path).sort(), ['__proto__', 'constructor']);
  assert.equal(await page.evaluate(() => Object.hasOwn(Object, 'SKILL.md')), false);
});


test('Settings keeps the latest accepted Apply in its own status controls with older failures reachable', async t => {
  let accepted = false;
  const desired = { skills: [], packages: [], agentsMd: 'saved' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'old-apply', workId: 'work-1', type: 'Apply Work configuration' }] } };
    if (r.path === 'operations/old-apply') return { json: { operationId: 'old-apply', workId: 'work-1', kind: 'apply-work-configuration', state: 'failed', error: { message: 'Older Apply failure' } } };
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: true, runtime: { state: 'ready' } } };
    if (r.path.endsWith('/configuration/apply')) {
      accepted = true;
      return { json: { workId: 'work-1', operationId: 'latest-apply' } };
    }
    if (r.path === 'operations/latest-apply') return { json: { operationId: 'latest-apply', workId: 'work-1', kind: 'apply-work-configuration', state: 'running' } };
  });
  await api(page, "await adapter.checkOperation('old-apply')");
  await openWorkSettings(page);
  await button(page, 'apply-config').click();
  await expect.poll(() => accepted).toBe(true);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'applying');
  await expect(page.locator('.settings-status [data-action="operation"]')).toHaveAttribute('data-id', 'latest-apply');
  await expect(page.locator('.settings-status')).not.toContainText('Older Apply failure');
  await expect(page.locator('.settings-task[data-operation-id="old-apply"]')).toContainText('Older Apply failure');
  const oldReads = requests.filter(r => r.path === 'operations/old-apply').length;
  await page.locator('.settings-status [data-action="check-task-operation"]').click();
  await expect.poll(() => requests.filter(r => r.path === 'operations/latest-apply').length).toBeGreaterThan(0);
  assert.equal(requests.filter(r => r.path === 'operations/old-apply').length, oldReads);
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/apply') && r.method === 'POST').length, 1);
});

for (const kind of ['Apply Work configuration', 'apply-work-configuration']) test(`Settings recovers ${kind} through the actual page`, async t => {
  const desired = { skills: [], packages: [], agentsMd: 'saved' };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'known-operations') return { json: { operations: [{ operationId: 'recovered-apply', workId: 'work-1', type: kind }] } };
    if (r.path === 'operations/recovered-apply') return { json: { operationId: 'recovered-apply', workId: 'work-1', kind, state: 'running' } };
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: true } };
  });
  await api(page, "await adapter.checkOperation('recovered-apply')");
  await openWorkSettings(page);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-application-state', 'applying');
  await expect(page.locator('.settings-status [data-action="operation"]')).toHaveAttribute('data-id', 'recovered-apply');
  await expect(button(page, 'apply-config')).toBeDisabled();
  const before = requests.filter(r => r.path === 'operations/recovered-apply').length;
  await page.locator('.settings-status [data-action="check-task-operation"]').click();
  await expect.poll(() => requests.filter(r => r.path === 'operations/recovered-apply').length).toBeGreaterThan(before);
  assert.equal(requests.filter(r => r.method === 'POST' && !r.path.endsWith('/configuration/editor/read')).length, 0);
});


test('delayed Skill selection retires the previous editor before any further input', async t => {
  const metadata = deferred(), text = deferred();
  t.after(() => {
    metadata.resolve();
    text.resolve();
  });
  const desired = { skills: ['saved', 'other'], packages: [], agentsMd: 'saved agents' };
  let otherTextRequested = false;
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: false } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body);
      if (body.skillName === 'other') await metadata.promise;
      if (body.files?.[0]?.skillName === 'other') {
        otherTextRequested = true;
        await text.promise;
      }
      return { json: { skillFiles: [{ path: 'SKILL.md', size: 10, editable: true, reason: null }],
        files: (body.files ?? []).map((file: any) => ({ ...file, text: 'body ' + file.skillName })) } };
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('body saved');
  await page.locator('#skill-file-editor').fill('keep saved draft');
  const state = await page.locator('[data-action="settings-skill"][data-skill="other"]').evaluate(node => {
    (node as HTMLElement).focus();
    (node as HTMLElement).click();
    return { editor: !!document.querySelector('#skill-file-editor'), selected: document.querySelector<HTMLElement>('.object-item[aria-current="true"]')?.dataset.skill };
  });
  assert.deepEqual(state, { editor: false, selected: 'other' });
  await expect(page.locator('[data-action="settings-skill"][data-skill="other"]')).toBeDisabled();
  await expect(page.locator('[data-action="settings-skill"][data-skill="saved"]')).not.toBeFocused();
  metadata.resolve();
  await expect.poll(() => otherTextRequested).toBe(true);
  await expect(page.locator('#skill-file-editor')).toHaveCount(0);
  text.resolve();
  await expect(page.locator('#skill-file-editor')).toHaveValue('body other');
  await page.locator('[data-action="settings-skill"][data-skill="saved"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('keep saved draft');
  assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
});

test('a late file read cannot replace the confirmed saved cache used by Discard', async t => {
  const gate = deferred();
  t.after(() => gate.resolve());
  let saved = '# Original', reads = 0;
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' };
  const { page } = await fixture(t, async r => {
    if (r.path.endsWith('/configuration')) return { json: { desired, active: desired, pendingApply: false } };
    if (r.path.endsWith('/configuration/editor/read')) {
      const body = JSON.parse(r.body), captured = saved;
      if (body.files && ++reads === 2) await gate.promise;
      return editorReadReply(body, captured);
    }
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      saved = JSON.parse(r.body).skillFiles[0].text;
      return { json: { desired, active: desired, pendingApply: true } };
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Original');
  await api(page, "window.settingsLateRead = adapter.readWorkSkillTexts('work-1', [{skillName:'saved',path:'SKILL.md'}]); return true");
  await expect.poll(() => reads).toBe(2);
  await page.locator('#skill-file-editor').fill('# Confirmed new');
  await button(page, 'save-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  gate.resolve();
  await api(page, 'await window.settingsLateRead');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('discard this only');
  await button(page, 'discard-config').click();
  await page.locator('[data-action="settings-section"][data-tab="Skills"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Confirmed new');
});

test('confirmed Skill addition stays saved when its subsequent file read fails', async t => {
  let added = false, readFails = true;
  const desired = () => ({ skills: added ? ['saved', 'new'] : ['saved'], packages: [], agentsMd: 'saved agents' });
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration')) return { json: { desired: desired(), active: desired(), pendingApply: added } };
    if (r.path.endsWith('/configuration/editor') && r.method === 'PATCH') {
      added = true;
      return { json: { desired: desired(), active: desired(), pendingApply: true } };
    }
    if (readFails && r.path.endsWith('/configuration/editor/read') && JSON.parse(r.body).skillName === 'new') return { status: 503, json: { code: 'RUNTIME_UNAVAILABLE', message: 'Added Skill file read unavailable' } };
    if (r.path.endsWith('/configuration/editor/read')) return { json: { skillFiles: [{path:'SKILL.md',size:12,editable:true,reason:null}], files: (JSON.parse(r.body).files ?? []).map((file: any) => ({...file,text:'# Added copy'})) } };
  });
  await openWorkSettings(page);
  await addSkillFromCatalog(page, 'new');
  await expect(page.locator('[data-action="settings-skill"][data-skill="new"]')).toBeVisible();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state', 'saved');
  await expect(page.locator('[data-action-status]').filter({ hasText: 'refresh not confirmed' })).toBeVisible();
  readFails = false;
  await page.locator('.settings-file-empty [data-action="settings-file"]').click();
  await expect(page.locator('#skill-file-editor')).toHaveValue('# Added copy');
  await expect(page.locator('[data-action-status]').filter({ hasText: 'refresh not confirmed' })).toHaveCount(0);
  await expect(page.locator('.notice-host')).not.toContainText('Added Skill file read unavailable');
  assert.equal(requests.filter(r => r.path.endsWith('/configuration/editor') && r.method === 'PATCH').length, 1);
});


test('refreshing a dirty Settings form preserves external untouched fields on Save all', async t => {
  let current = { skills:['saved'], packages:[{name:'pkg',enabled:true}], agentsMd:'original instructions' };
  let submitted: any;
  const {page} = await fixture(t,r => {
    if (r.path==='works/work-1/configuration') return {json:{desired:current,active:current,pendingApply:false,runtime:{state:'ready'}}};
    if (r.path.endsWith('/configuration/editor/read')) {
      const body=JSON.parse(r.body);
      return {json:{desired:current,active:current,pendingApply:false,
        skillFiles:[{path:'SKILL.md',size:12,editable:true,reason:null}],
        files:(body.files??[]).map((file: any)=>({...file,text:'# original'}))}};
    }
    if (r.path.endsWith('/configuration/editor')&&r.method==='PATCH') {
      submitted=JSON.parse(r.body);
      current={ ...current, agentsMd:submitted.agentsMd ?? current.agentsMd,
        packages:current.packages.map(item=>({...item,enabled:submitted.packageFlags?.find((flag: any)=>flag.name===item.name)?.enabled ?? item.enabled})) };
      return {json:{desired:current,active:current,pendingApply:true}};
    }
  });
  await openWorkSettings(page);
  await expect(page.locator('#skill-file-editor')).toHaveValue('# original');
  await page.locator('#skill-file-editor').fill('# local edit');
  current={...current,agentsMd:'external instructions',packages:[{name:'pkg',enabled:false}]};
  const refreshed=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/configuration'));
  await button(page,'refresh-config').click();
  await refreshed;
  await expect(page.locator('#skill-file-editor')).toHaveValue('# local edit');
  await button(page,'save-config').click();
  await expect.poll(()=>!!submitted).toBe(true);
  assert.deepEqual(Object.keys(submitted),['skillFiles']);
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state','saved');
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('external instructions');
  assert.equal(current.packages[0]!.enabled,false);
});


test('keyboard Settings entry preserves editor focus during delayed loading in the normal layout', async t => {
  const gate=deferred();
  t.after(()=>gate.resolve());
  let reading=false;
  const {page,requests}=await fixture(t,async r=>{
    if(r.path.endsWith('/configuration/editor/read') && JSON.parse(r.body).skillName){
      reading=true;
      await gate.promise;
    }
  });
  await page.locator('.work-header [data-action="work-menu"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').focus();
  await page.keyboard.press('Enter');
  await expect.poll(()=>reading).toBe(true);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('#agents-editor').fill('keyboard draft');
  gate.resolve();
  await expect(page.locator('#agents-editor')).toBeFocused();
  await expect(page.locator('#agents-editor')).toHaveValue('keyboard draft');
  await expect(page.locator('#app')).not.toHaveClass(/service-focused/);
  assert.equal(requests.filter(r=>r.method==='PATCH'||r.path.endsWith('/configuration/apply')).length,0);
});


test('Core package catalog opens the existing explicit install flow and preserves other drafts', async t => {
  const gate=deferred();
  t.after(()=>gate.resolve());
  const desired={skills:['saved'],packages:[{name:'pkg',enabled:true}],agentsMd:'saved agents'};
  const {page,requests}=await fixture(t,async r=>{
    if(r.path==='works/work-1/packages'&&r.method==='POST'){
      await gate.promise;
      return {json:{workId:'work-1',operationId:'core-catalog-install'}};
    }
    if(r.path==='operations/core-catalog-install')return {json:{operationId:'core-catalog-install',workId:'work-1',kind:'pi-package-install',state:'running'}};
    if(r.path==='works/work-1/configuration')return {json:{desired,active:desired,pendingApply:false}};
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('keep this local draft');
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  await expect(page.locator('[data-action="install-core-package"][data-id="pkg"]')).toHaveCount(0);
  await button(page,'install-package').click();
  await page.locator('#install-type').selectOption('Git');
  await button(page,'close-modal').click();
  const entry=page.locator('[data-action="install-core-package"][data-id="new-pkg"]');
  await expect(entry).toHaveAttribute('data-work-id','work-1');
  await entry.click();
  await expect(page.locator('#install-type')).toHaveValue('Core');
  await expect(page.locator('#install-name')).toHaveValue('new-pkg');
  assert.equal(requests.filter(r=>r.method==='PATCH'||r.path==='works/work-1/packages'&&r.method==='POST').length,0);
  await button(page,'confirm-install').click();
  await expect(button(page,'confirm-install')).toBeDisabled();
  const install=requests.filter(r=>r.path==='works/work-1/packages'&&r.method==='POST');
  assert.equal(install.length,1);
  assert.deepEqual(JSON.parse(install[0]!.body),{source:{kind:'core',name:'new-pkg'}});
  gate.resolve();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('[data-operation-id="core-catalog-install"]')).toBeVisible();
  await page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('keep this local draft');
  assert.equal(requests.filter(r=>r.path.endsWith('/configuration/editor')||r.path.endsWith('/configuration/apply')).length,0);
});

test('Packages exposes supported per-package edits without the obsolete selection controls', async t => {
  const {page,requests}=await fixture(t,()=>undefined);
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  for(const action of ['clear-packages','select-package','unselect-package'])await expect(page.locator(`[data-action="${action}"]`)).toHaveCount(0);
  await expect(page.locator('.package-capability')).toHaveCount(1);
  await page.locator('[data-action="toggle-package"][data-id="pkg"]').click();
  await button(page,'save-config').click();
  await expect(page.locator('.settings-status')).toHaveAttribute('data-save-state','saved');
  await expect(page.locator('.package-capability')).toHaveCount(1);
  const patches=requests.filter(r=>r.path.endsWith('/configuration/editor')&&r.method==='PATCH');
  assert.equal(patches.length,1);
  assert.deepEqual(JSON.parse(patches[0]!.body),{packageFlags:[{name:'pkg',enabled:false}]});
  assert.equal(await api(page,"return adapter.getWork('work-1').config.packages[0].enabled"),false);
});

test('DUL-013 B v2: inspecting B/C keeps A mounted and localizes slow, failed and retried log reads', async t => {
  const appEntry = base + '/_desktop/focused-app-a/';
  const appHtml = '<!doctype html><html><head><title>Focused Service A</title></head><body data-focused-app="A" style="margin:0;background:#dfe9e0;color:#20352c;min-height:100vh"><h1 style="padding:24px">Focused Service A</h1></body></html>';
  const web = (id: string, port: number) => ({ hostname: `${id}.focused.test`, ports: [{ port, url: `http://${id}.focused.test:${port}/`, name: 'web' }] });
  const services = [
    { serviceId: 'a', name: 'Application A', enabled: true, observedState: 'ready', access: web('a', 80) },
    { serviceId: 'b', name: 'Inspection B with a deliberately long name', enabled: true, observedState: 'ready', access: web('b', 81) },
    { serviceId: 'c', name: 'Disabled worker without a Web entry', enabled: false, observedState: 'stopped', access: { hostname: 'c.focused.test', ports: [] } },
    ...Array.from({ length: 14 }, (_, index) => ({ serviceId: `filler-${index}`, name: `Background service ${index}`, enabled: true, observedState: 'starting', access: web(`filler-${index}`, 9000 + index) })),
  ];
  let bReads = 0, failNext = false, rootRequests = 0, mainNavigations = 0;
  const firstB = deferred(), narrowB = deferred();
  t.after(() => { firstB.resolve(); narrowB.resolve(); });
  const { page, requests } = await fixture(t, async r => {
    if (r.path.endsWith('/services')) return { json: { services } };
    if (r.path === 'service-entries' && r.method === 'POST') {
      const target = JSON.parse(r.body);
      if (target.serviceId === 'a' && Number(target.port) === 80) return { json: { ...target, entryId: 'entry-a', origin: base, entryUrl: appEntry, embed: 'allowed' } };
      return { status: 404, json: { message: 'No entry for this inspection target' } };
    }
    if (r.path === 'service-entries/entry-a') return { json: { embed: 'allowed' } };
    if (r.path === '/_desktop/focused-app-a/') return { body: appHtml, headers: { 'Content-Type': 'text/html; charset=utf-8' } };
    if (r.path === 'works/work-1/services/b/logs') {
      bReads += 1;
      if (bReads === 1) { await firstB.promise; return { json: { text: 'B snapshot one', status: 'collected', collectedAt: '2026-10-03T01:00:00Z' } }; }
      if (failNext) { failNext = false; return { status: 503, json: { message: 'Synthetic log snapshot failure' } }; }
      if (bReads === 5) { await narrowB.promise; }
      return { json: { text: `B snapshot ${bReads}`, status: 'collected', collectedAt: `2026-10-03T01:0${Math.min(bReads, 9)}:00Z` } };
    }
    if (r.path === 'works/work-1/services/c/logs') return { json: { text: 'C snapshot', status: 'collected', collectedAt: '2026-10-03T02:00:00Z' } };
  }, false, true, async probe => {
    probe.on('request', request => { if (request.url() === appEntry) rootRequests += 1; });
    probe.on('framenavigated', frame => { if (frame === probe.mainFrame()) mainNavigations += 1; });
  });
  const panel = page.locator('#modal');
  const geometry = () => page.evaluate(() => {
    const rect = (element: Element | null) => { if (!element) return null; const r = element.getBoundingClientRect(); return { x: +r.x.toFixed(2), y: +r.y.toFixed(2), width: +r.width.toFixed(2), height: +r.height.toFixed(2) }; };
    const dialog = document.querySelector('#modal'), list = dialog ? dialog.querySelector('.service-picker-list') : null;
    const query = (selector: string) => dialog ? dialog.querySelector(selector) : null;
    const details = query('[data-action="service-details"][data-id="b"]');
    return {
      dialog: rect(dialog), list: rect(list), detail: rect(query('.service-inspector-detail')),
      logBody: rect(query('.service-log-body')), notice: rect(query('.service-log-notice')),
      meta: rect(query('.log-meta')), refresh: rect(query('.logs-heading [data-action="refresh-logs"]')),
      detailsButton: rect(details),
      detailsContent: details ? { text: details.textContent?.trim() || '', icons: details.querySelectorAll('svg').length, className: details.className } : null,
      listVisible: !!list && list.getClientRects().length > 0,
      listScroll: list ? (list as HTMLElement).scrollTop : null,
      horizontalScroll: document.documentElement.scrollWidth > innerWidth,
      modalFeedback: dialog ? dialog.querySelectorAll('.modal-body > .feedback, .modal-action-status .feedback').length : 0,
    };
  });
  const sameGeometry = (before: any, after: any, label: string) => {
    for (const key of ['dialog', 'list', 'detail', 'logBody', 'notice', 'meta', 'refresh', 'detailsButton'] as const) {
      if (!before[key] || !after[key]) continue;
      for (const field of ['x', 'y', 'width', 'height'] as const) assert.ok(Math.abs(before[key][field] - after[key][field]) <= 0.6, `${label}: ${key}.${field} moved ${before[key][field]} -> ${after[key][field]}`);
    }
    assert.deepEqual(after.detailsContent, before.detailsContent, `${label}: the list details action changed content`);
  };
  const appState = () => page.evaluate(() => {
    const composer = document.querySelector('#composer') as HTMLTextAreaElement | null, messages = document.querySelector('#messages');
    const trigger = document.querySelector('#service-select');
    return { hash: location.hash, trigger: trigger?.getAttribute('data-service-id') || '', triggerName: trigger?.querySelector('.service-name')?.textContent?.trim() || '', draft: composer?.value, selection: composer ? [composer.selectionStart, composer.selectionEnd] : null, session: document.querySelector('.session-identity')?.textContent?.trim() || '', reading: messages?.scrollTop ?? null };
  });
  const frameState = () => page.evaluate(() => {
    const frame = document.querySelector('iframe') as HTMLIFrameElement | null, doc = frame?.contentDocument;
    return { count: document.querySelectorAll('iframe').length, sameNode: frame === (window as any).focusedFrame, sameWindow: frame?.contentWindow === (window as any).focusedWindow, sameDocument: doc === (window as any).focusedDocument, app: doc?.body?.getAttribute('data-focused-app') || '', marker: doc?.body?.getAttribute('data-focused-marker') || '' };
  });

  await page.setViewportSize({ width: 1280, height: 720 });
  if (!(await page.locator('iframe').count())) await button(page, 'tab-Services').click();
  await expect(page.locator('iframe')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (document.querySelector('iframe') as HTMLIFrameElement | null)?.contentDocument?.body?.getAttribute('data-focused-app') || '')).toBe('A');
  await page.locator('#composer').fill('Keep this unsaved draft');
  await page.locator('#composer').evaluate((el: HTMLTextAreaElement) => { el.focus(); el.setSelectionRange(5, 12); });
  await page.evaluate(() => {
    const frame = document.querySelector('iframe') as HTMLIFrameElement;
    (window as any).focusedFrame = frame; (window as any).focusedWindow = frame.contentWindow; (window as any).focusedDocument = frame.contentDocument;
    frame.contentDocument!.body.dataset.focusedMarker = 'original-a-document';
  });
  const opened = await appState(), openedFrame = await frameState();

  await page.locator('#service-select').click();
  await expect(panel.locator('.service-picker-list')).toBeVisible();
  await panel.locator('.service-picker-list').evaluate((node: HTMLElement) => { node.scrollTop = 36; });
  const listScrollWide = await panel.locator('.service-picker-list').evaluate((node: HTMLElement) => node.scrollTop);
  assert.ok(listScrollWide > 0, 'the wide list must be scrollable for this check');
  await panel.locator('[data-action="service-details"][data-id="b"]').click();
  await expect(panel.locator('#modal-title')).toHaveText('Inspection B with a deliberately long name');
  await expect(panel.locator('.service-log-notice.is-loading')).toBeVisible();
  await expect(panel.locator('.service-inspection-detail')).toHaveAttribute('data-service-id', 'b');
  await expect(panel.locator('[data-action="service-action"][data-control="stop"]')).toBeEnabled();
  await expect(panel.locator('.service-picker-row[data-current="true"] [data-action="service-details"]')).toHaveAttribute('data-id', 'a');
  await expect(panel.locator('.service-picker-row[data-inspected="true"] [data-action="service-details"]')).toHaveAttribute('data-id', 'b');
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).toHaveAttribute('aria-current', 'true');
  // The adapter deduplicates reads without locking the inspection trigger or
  // changing its content or box.
  await expect(panel.locator('[data-action="service-details"][data-id="b"] .pending-dots, [data-action="service-details"][data-id="b"] .action-pending-content')).toHaveCount(0);
  const waitingB = await geometry();

  await panel.locator('[data-action="service-details"][data-id="c"]').click();
  await expect(panel.locator('#modal-title')).toHaveText('Disabled worker without a Web entry');
  await expect(panel.locator('.service-inspection-detail')).toHaveAttribute('data-service-id', 'c');
  await expect(panel.locator('pre.logs')).toContainText('C snapshot');
  await expect(panel.locator('[data-control="stop"]')).toBeDisabled();
  await expect(panel.locator('.service-picker-row[data-current="true"] [data-action="service-details"]')).toHaveAttribute('data-id', 'a');
  assert.ok((await geometry()).listScroll! >= listScrollWide - 1, 'inspecting C keeps the list position');
  const cBeforeLateB = await geometry();
  firstB.resolve();
  await expect.poll(() => api(page, "return adapter.serviceLogs('work-1', 'b')?.value?.text || ''")).toBe('B snapshot one');
  await expect(panel.locator('#modal-title')).toHaveText('Disabled worker without a Web entry');
  await expect(panel.locator('pre.logs')).toContainText('C snapshot');
  await expect(panel.locator('.service-picker-row[data-inspected="true"] [data-action="service-details"]')).toHaveAttribute('data-id', 'c');
  sameGeometry(cBeforeLateB, await geometry(), 'a late B log result must not move or reopen C');

  await panel.locator('[data-action="service-details"][data-id="b"]').click();
  await expect(panel.locator('#modal-title')).toHaveText('Inspection B with a deliberately long name');
  await expect(panel.locator('pre.logs')).toContainText('B snapshot 2');
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).not.toHaveAttribute('aria-busy', 'true');
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).toBeEnabled();
  sameGeometry(waitingB, await geometry(), 'B waits and then confirms its own log in one stable panel');
  const metaBeforeFailure = (await panel.locator('.log-meta').textContent()) || '';
  const beforeFailure = await geometry();
  failNext = true;
  await panel.locator('.logs-heading [data-action="refresh-logs"]').click();
  await expect(panel.locator('.service-log-notice.has-error')).toContainText('Synthetic log snapshot failure');
  await expect(panel.locator('.service-log-notice.has-error')).toHaveCount(1);
  await expect(page.locator('.notice-host .notice').filter({ hasText: 'Synthetic log snapshot failure' })).toHaveCount(0);
  await expect(page.locator('.notice-host')).not.toContainText('Synthetic log snapshot failure');
  await expect(panel.locator('pre.logs')).toContainText('B snapshot 2');
  assert.equal((await panel.locator('.log-meta').textContent()) || '', metaBeforeFailure, 'a refresh failure keeps the confirmed collection time');
  const failed = await geometry();
  sameGeometry(beforeFailure, failed, 'a refresh failure stays inside the log area');
  assert.equal(failed.modalFeedback, 0, 'a log failure must not become modal-level feedback');
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).not.toHaveAttribute('aria-busy', 'true');
  await expect(panel.locator('[data-action="service-details"][data-id="b"]')).toBeEnabled();
  const bGetsBeforeRetry = requests.filter(r => r.path === 'works/work-1/services/b/logs').length;
  await panel.locator('.service-log-retry').click();
  await expect(panel.locator('pre.logs')).toContainText('B snapshot 4');
  await expect(panel.locator('.service-log-notice.has-error')).toHaveCount(0);
  sameGeometry(beforeFailure, await geometry(), 'a successful in-place retry does not resize the panel');
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/b/logs').length, bGetsBeforeRetry + 1);
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/b/logs').every(r => r.method === 'GET'), true);

  await panel.locator('[data-action="close-modal"]').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#service-select')).toBeFocused();
  await page.setViewportSize({ width: 390, height: 420 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#service-select').click();
  await expect(panel.locator('.service-picker-list')).toBeVisible();
  const narrowWidth = (await geometry()).dialog!.width;
  await panel.locator('.service-picker-list').evaluate((node: HTMLElement) => { node.scrollTop = 36; });
  const narrowScroll = (await geometry()).listScroll!;
  assert.ok(narrowScroll > 0, 'the narrow list must retain its own scroll position');
  await panel.locator('[data-action="service-details"][data-id="b"]').focus();
  await page.keyboard.press('Enter');
  await expect(panel.locator('#modal-title')).toHaveText('Inspection B with a deliberately long name');
  await expect(panel.locator('.service-inspector-detail')).toBeVisible();
  // This inspection's log read is still in flight (narrowB): Back must return
  // focus and the list position right away, without waiting for the read.
  await expect(panel.locator('.service-log-notice.is-loading')).toBeVisible();
  const narrowDetail = await geometry();
  assert.equal(narrowDetail.listVisible, false, 'the narrow inspection uses the same pop instead of two squeezed columns');
  assert.equal(narrowDetail.dialog!.width, narrowWidth, 'narrow inspection keeps the list width');
  assert.equal(narrowDetail.horizontalScroll, false);
  const bDetails = panel.locator('[data-action="service-details"][data-id="b"]');
  await panel.locator('[data-action="back-service-list"]').focus();
  await page.keyboard.press('Enter');
  await expect(panel.locator('#modal-title')).toHaveText('Services');
  await expect(bDetails).toBeFocused();
  assert.equal((await geometry()).listScroll, narrowScroll, 'keyboard back restores the original row and list scroll while the log read is pending');
  narrowB.resolve();
  await expect.poll(() => api(page, "return adapter.serviceLogs('work-1', 'b')?.value?.text || ''")).toBe('B snapshot 5');
  await expect(panel.locator('#modal-title')).toHaveText('Services');
  await expect(panel.locator('.service-inspector-detail')).toHaveCount(0);
  assert.equal((await geometry()).listScroll, narrowScroll, 'a late log result does not move the restored list');
  assert.equal((await geometry()).listVisible, true);
  await expect(bDetails).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel.locator('#modal-title')).toHaveText('Inspection B with a deliberately long name');
  await expect(panel.locator('pre.logs')).toContainText('B snapshot 6');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#service-select')).toBeFocused();

  const closed = await appState(), closedFrame = await frameState();
  assert.equal(closed.hash, opened.hash);
  assert.equal(closed.trigger, 'a');
  assert.equal(closed.draft, opened.draft);
  assert.deepEqual(closed.selection, opened.selection);
  assert.equal(closed.session, opened.session);
  assert.equal(closed.reading, opened.reading);
  assert.deepEqual(closedFrame, openedFrame, 'inspection, retry and viewport changes keep the same A iframe, window and document');
  assert.equal(rootRequests, 1, 'the A application document is requested once');
  assert.equal(mainNavigations, 0, 'the Desktop main frame never navigates or reloads');
  assert.equal(bReads, 6, 'B reads are the slow initial, reopen, failed refresh, retry, pending narrow inspection and its late retry-less reopen');
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/b/logs').length, 6);
  assert.equal(requests.filter(r => r.path === 'works/work-1/services/c/logs').length, 1);
  assert.equal(requests.filter(r => r.path === 'service-entries' && r.method === 'POST').length, 1, 'only the initial A entry preparation writes');
  assert.equal(requests.filter(r => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method) && /^works\/work-1\/services\/[^/]+\/(?:start|stop|restart|retry|remove)$/.test(r.path)).length, 0, 'read-only inspection never writes a Service control');
});
