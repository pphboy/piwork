import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium, expect, type Page, type Route } from '@playwright/test';

let browser: Awaited<ReturnType<typeof chromium.launch>>;
let base = '';
let nativeDownloadHandler: ((request: IncomingMessage, response: ServerResponse) => Promise<boolean>) | undefined;
const server = createServer(async (request, response) => {
  if (nativeDownloadHandler && await nativeDownloadHandler(request, response)) return;
  const asset = request.url === '/desktop/piwork-logo.svg' ? 'piwork-logo.svg' : request.url === '/desktop/piwork-favicon.png' ? 'piwork-favicon.png' : '';
  const path = request.url?.startsWith('/desktop/browser/') ? '../browser/' + request.url.slice('/desktop/browser/'.length) : '../public/' + (request.url?.match(/^\/[\w-]+\.css$/) ? request.url.slice(1) : asset || 'index.html');
  try {
    response.setHeader('Content-Type', path.endsWith('.js') ? 'application/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.svg') ? 'image/svg+xml' : path.endsWith('.png') ? 'image/png' : 'text/html');
    response.end(await readFile(new URL(path, import.meta.url)));
  }
  catch { response.writeHead(404); response.end(); }
});
before(async () => { await new Promise<void>(done => server.listen(0, '127.0.0.1', done)); const address = server.address(); assert(address && typeof address !== 'string'); base = `http://127.0.0.1:${address.port}`; browser = await chromium.launch({ headless: true, ...(process.env.PIWORK_TEST_BROWSER_BIN?{executablePath:process.env.PIWORK_TEST_BROWSER_BIN}:{channel:'chromium'}) }); });
after(async () => {
  try { await browser?.close(); }
  finally { if (server.listening) await new Promise<void>(done => server.close(() => done())); }
});

type RequestRecord = { search: string; bytes?: Buffer | null; path: string; method: string; headers: Record<string, string>; body: string };
type Reply = { status?: number; json?: unknown; body?: string; headers?: Record<string, string>; abort?: boolean };
const mtime1 = 'Sat, 03 Oct 2026 01:00:00 GMT';
async function fixture(t: { after: (fn: () => Promise<void>) => void }, handler: (record: RequestRecord) => Reply | undefined | Promise<Reply | undefined>, anonymous = false, waitForInitialRead = true, beforeNavigation?: (page: Page) => Promise<void>) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); t.after(() => page.close());
  // Shared synthetic HTTP shape copied with the recovery fixture owner's agreement.
  // Cases that compare normal/reduced motion override this before opening overlays.
  await page.emulateMedia({reducedMotion:'reduce'});
  const requests: RequestRecord[] = [];
  nativeDownloadHandler = async (request, response) => {
    const url = new URL(request.url || '/', base);
    if (request.method !== 'GET' || !url.pathname.startsWith('/_desktop/files/')) return false;
    const r: RequestRecord = {search:url.search,path:url.pathname,method:'GET',headers:request.headers as Record<string,string>,body:''};
    requests.push(r);const reply=await handler(r);
    if(!reply || reply.abort){response.writeHead(404);response.end();return true;}
    response.writeHead(reply.status ?? 200,reply.headers);response.end(reply.json === undefined ? reply.body ?? '' : JSON.stringify(reply.json));return true;
  };
  t.after(async()=>{nativeDownloadHandler=undefined;});

  let generation = 1, signedIn = !anonymous, core = 'http://core.test';
  let desired: Record<string, any> = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents', modelRef: 'original', mcp: { servers: [] } };
  const session = () => ({ state: signedIn ? 'authenticated' : 'signed-out', generation, csrf: 'local-session-csrf', coreUrl: core, ...(signedIn ? { user: { account: 'owner', role: 'user' } } : {}) });
  await page.route('**/_desktop/**', async (route: Route) => {
    const r: RequestRecord = { search: new URL(route.request().url()).search, path: new URL(route.request().url()).pathname.replace('/_desktop/api/', ''), method: route.request().method(), bytes: route.request().postDataBuffer(), headers: route.request().headers(), body: route.request().postData() ?? '' }; requests.push(r);
    let reply = await handler(r);
    if (!reply) {
      if (r.path === 'session') reply = { json: session() };
      else if (r.path === 'preferences' && r.method === 'GET') reply = { json: { coreUrl: null } };
      else if (r.path === 'login') { signedIn = true; generation++; reply = { json: session() }; }
      else if (r.path === 'connection') { core = JSON.parse(r.body).coreUrl; signedIn = false; generation++; reply = { json: session() }; }
      else if (r.path === 'logout') { signedIn = false; generation++; reply = { json: { view: session(), remoteRevocationConfirmed: true } }; }
      else if (r.path === 'status') reply = { json: { health: { available: true }, readiness: { available: true, value: { ready: true } } } };
      else if (r.path === 'works') reply = { json: { works: [{ id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' }] } };
      else if (r.path === 'works/work-1') reply = { json: { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' } };
      else if (r.path === 'skills') reply = { json: { skills: [{ name: 'saved' }, { name: 'new' }] } };
      else if (r.path === 'packages') reply = { json: { packages: [{ name: 'pkg' }, { name: 'new-pkg' }] } };
      else if (r.path === 'known-operations') reply = { json: { operations: [] } };
      else if (/^works\/[^/]+\/configuration$/.test(r.path)) { if (r.method === 'PUT') desired = JSON.parse(r.body).configuration; reply = { json: { desired, active: desired, pendingApply: false, runtime: { state: 'ready' } } }; }
      else if (r.path.endsWith('/services')) reply = { json: { services: [] } };
      else if (r.path.endsWith('/packages')) reply = { json: { packages: [] } };
      else if (r.path.endsWith('/models')) reply = { json: {models:[{modelRef:'model-test-0000000001',label:'Test model',provider:'fixture',model:'one'}],defaultModel:{modelRef:null,label:'Work model',provider:'fixture',model:'one'},checkedAt:new Date().toISOString(),availability:'available'} };
      else if (r.path.endsWith('/sessions')) reply = { json: { sessions: [{ sessionId: 'session-1' }] } };
      else if (r.path.endsWith('/sessions/session-1')) reply = { json: {session:{sessionId:'session-1',workId:r.path.split('/')[1],modelPreference:null,source:{kind:'chat'}}, messages: [{ role: 'user', text: 'original prompt' }],runs:[] } };
      else if (r.path.startsWith('operations/')) reply = { json: { state: 'succeeded', operationId: r.path.split('/')[1] } };
      else reply = { status: 404, json: { code: 'NOT_FOUND' } };
    }
    if (reply.abort) await route.abort('failed');
    else await route.fulfill({ status: reply.status ?? 200, headers: reply.headers, ...(reply.json !== undefined ? { contentType: 'application/json', body: JSON.stringify(reply.json) } : { body: reply.body ?? '' }) });
  });
  await beforeNavigation?.(page);
  await page.goto(base + (anonymous ? '/' : '/#/work/work-1'));
  await expect(page.getByRole('heading', { name: anonymous ? 'Connect to your Core' : 'Recovery Work', exact: true })).toBeVisible();
  if (!anonymous && waitForInitialRead) {
    await expect.poll(()=>api(page, "const w=adapter.getWork('work-1');return !!(w?.resourceChecked?.services || w?.resourceErrors?.services);")).toBe(true);
    await expect(page.locator('.work-read-feedback')).toHaveCount(0);
    await expect.poll(() => api(page, "const w=adapter.getWork('work-1');return !!w?.resourceChecked?.agent && !Object.values(w.resourceLoading || {}).some(Boolean) && !!w.sessions[0]?.checkedAt;")).toBe(true);
  }
  return { page, requests };
}
const api = (page: Page, code: string): Promise<any> => page.evaluate(`(async () => { const { adapter } = await import('/desktop/browser/adapter.js'); ${code} })()`);
const button = (page: Page, action: string) => page.locator(`[data-action="${action}"]:visible`).first();
async function openFiles(page: Page) {
  const sidebar = page.locator('#desktop-sidebar');
  if (await sidebar.getAttribute('inert') !== null) await page.locator('.desktop-shell-open [data-shell-toggle]').click();
  await sidebar.locator('[data-action=tab-Files]').click();
  if ((page.viewportSize()?.width ?? 1440) <= 760 && await sidebar.getAttribute('inert') === null) {
    await sidebar.locator('[data-shell-toggle]').click();
  }
}

// Viewport resizing resolves before Chromium dispatches the media-query change.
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

const davRoot = '/_desktop/files/works/work-1/files/';
const longDirectory = '很长的中文目录名称用于验证局部滚动long-english-directory-name';
const listing = (paths: string[]) => `<d:multistatus xmlns:d="DAV:">${paths.map(path => `<d:response><d:href>${davRoot}${encodeURI(path)}</d:href><d:propstat><d:prop><d:resourcetype>${path.endsWith('/') ? '<d:collection/>' : ''}</d:resourcetype><d:getcontentlength>8</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`;

for (const [width, height] of [[390, 450], [360, 640]] as const) for (const colorScheme of ['light', 'dark'] as const) test(`Files long path ${width}x${height} ${colorScheme}`, async t => {
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(r.path === davRoot ? [longDirectory + '/'] : [longDirectory + '/long-很长的文件名称.txt']) };
    if (r.method === 'GET') return { body: 'original content', headers: { 'Last-Modified': mtime1 } };
  });
  await setNarrowViewport(page, width, height); await page.emulateMedia({ colorScheme });
  await openFiles(page);
  await expect(page.locator('[data-file-select="/"]')).toHaveCount(0);
  await expect(page.locator('[data-action="file-delete"]')).toHaveCount(0);
  const hit = page.locator('.file-select-hit').first(); await expect(hit).toBeVisible();
  const box = await hit.boundingBox(); assert.ok(box && box.width >= 32 && box.height >= 32);
  await page.locator('.file-name').first().click();
  await expect(page.locator('.breadcrumbs')).toContainText(longDirectory);
  const geometry = await page.locator('.breadcrumbs').evaluate(el => ({ client: el.clientWidth, scroll: el.scrollWidth, overflow: getComputedStyle(el).overflowX }));
  assert.ok(geometry.scroll > geometry.client); assert.ok(['auto', 'scroll'].includes(geometry.overflow));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('.file-name').first().click(); await expect(page.locator('#file-editor')).toHaveValue('original content');
  await button(page, 'close-file').click(); await expect(page.locator('.breadcrumbs')).toContainText(longDirectory);
  await expect(page.locator('.file-name').first()).toContainText('long-很长的文件名称.txt');
  assert.equal(requests.filter(r => ['PUT','DELETE','COPY','MOVE','MKCOL'].includes(r.method)).length, 0);
});

test('Files editor return retains the actual list reading offset', async t => {
  const names = Array.from({ length: 80 }, (_, i) => `entry-${String(i).padStart(2, '0')}.txt`);
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(names) };
    if (r.method === 'GET') return { body: 'original content', headers: { 'Last-Modified': mtime1 } };
  });
  await setNarrowViewport(page, 390, 450);
  await openFiles(page);
  await expect(page.locator('.file-row')).toHaveCount(80);
  const panel = page.locator('#workspace-main');
  const target = page.locator('[data-action="open-file"][data-path="/entry-30.txt"]');
  await target.scrollIntoViewIfNeeded();
  const before = await panel.evaluate(el => el.scrollTop);
  assert.ok(before > 0, `expected actual panel scroll, got ${before}`);
  await target.click();
  await expect(page.locator('#file-editor')).toHaveValue('original content');
  await button(page, 'close-file').click();
  await expect(page.locator('.file-row')).toHaveCount(80);
  const after = await panel.evaluate(el => el.scrollTop);
  const fileRequests = requests.filter(r => r.path.startsWith(davRoot));
  console.log('Files return evidence', JSON.stringify({ path: '/entry-30.txt', before, after, requests: fileRequests.map(r => `${r.method} ${r.path}`) }));
  assert.equal(fileRequests.filter(r => r.method === 'GET').length, 1);
  assert.equal(fileRequests.filter(r => r.method === 'PROPFIND').length, 3);
  assert.equal(fileRequests.filter(r => ['PUT', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
  assert.equal(after, before, 'return must restore the list reading offset');
});

test('Files preview return restores its list but not a different directory', async t => {
  const names = Array.from({ length: 80 }, (_, i) => `entry-${String(i).padStart(2, '0')}.pdf`);
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(r.path.startsWith(davRoot + 'sub') ? ['sub/', ...names.map(name => `sub/${name}`)] : [...names, 'sub/']) };
    if (r.method === 'GET') return { body: '%PDF-1.4', headers: { 'Content-Type': 'application/pdf', 'Last-Modified': mtime1 } };
  });
  await setNarrowViewport(page, 390, 450);
  await openFiles(page);
  const panel = page.locator('#workspace-main');
  const target = page.locator('[data-action="open-file"][data-path="/entry-30.pdf"]');
  await target.scrollIntoViewIfNeeded();
  const before = await panel.evaluate(el => el.scrollTop);
  assert.ok(before > 0);
  await target.click();
  await expect(page.locator('.file-target-toolbar')).toBeVisible();
  await expect.poll(() => api(page, "return adapter.getWork('work-1')?.files.find(f => f.path === '/entry-30.pdf')?.preview?.kind;")).toBe('download-only');
  await button(page, 'close-file').click();
  await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBe(before);
  await page.locator('[data-action="open-file"][data-path="/sub"]').click();
  await expect(page.locator('.breadcrumbs')).toContainText('sub');
  await expect(page.locator('.file-row')).toHaveCount(80);
  assert.notEqual(await panel.evaluate(el => el.scrollTop), before);
  const fileRequests = requests.filter(r => r.path.startsWith(davRoot));
  console.log('Files preview scope evidence', JSON.stringify({ before, afterDirectory: await panel.evaluate(el => el.scrollTop), requests: fileRequests.map(r => `${r.method} ${r.path}`) }));
  assert.equal(fileRequests.filter(r => r.method === 'GET').length, 1);
  assert.equal(fileRequests.filter(r => ['PUT', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
});

test('Files partial result overlay does not shift the list', async t => {
  let names = ['blocked.txt', 'success.txt'];
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(names) };
    if (r.method === 'DELETE') {
      if (r.path.endsWith('blocked.txt')) return { status: 403 };
      names = ['blocked.txt'];
      return { status: 204 };
    }
  });
  await setNarrowViewport(page, 390, 450);
  await openFiles(page);
  for (const name of names) await page.locator(`[data-file-select="/${name}"]`).check();
  const top = () => page.locator('.file-table').evaluate(el => el.getBoundingClientRect().top);
  const before = await top();
  await button(page, 'file-delete').click();
  assert.equal(await top(), before, 'confirmation must not shift the list');
  await button(page, 'confirm-file-delete').click();
  await expect(page.locator('#modal .transfer-results')).toContainText('/blocked.txt');
  const during = await top();
  assert.equal(during, before, 'result dialog must not shift the list');
  await button(page, 'close-modal').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  const after = await top();
  console.log('Files partial result evidence', JSON.stringify({ before, during, after, deletes: requests.filter(r => r.method === 'DELETE').map(r => r.path) }));
  assert.equal(after, before, 'closing result must not shift the list');
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 2);
});

test('partial delete keeps the failed result and does not retry it implicitly', async t => {
  let names = ['success.txt', 'blocked.txt'];
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(names) };
    if (r.method === 'DELETE') { if (r.path.endsWith('blocked.txt')) return { status: 403 }; names = ['blocked.txt']; return { status: 204 }; }
  });
  await setNarrowViewport(page, 390, 450); await openFiles(page);
  for (const name of names) await page.locator(`[data-file-select="/${name}"]`).check();
  await button(page,'file-delete').click(); await button(page,'confirm-file-delete').click();
  await expect(page.locator('#modal .transfer-results')).toContainText('/blocked.txt');
  await expect(page.locator('#modal [data-retry-source="/blocked.txt"]')).toHaveCount(1);
  await expect(page.locator('#modal [data-retry-source="/success.txt"]')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 2);
});
