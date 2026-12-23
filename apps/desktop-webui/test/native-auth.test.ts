import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const binary = process.env.PIWORK_TEST_NATIVE_CLI || fileURLToPath(new URL('../../../../dist/go/piwork-cli', import.meta.url));
const packagePath = fileURLToPath(new URL('../../../../internal/workpackage/testdata/golden-native-pi-package.work', import.meta.url));
const recoveredImportID = 'operation-expiring-import-1234';
async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>(done => child.once('exit', () => done())); child.kill('SIGTERM'); await exited;
}
async function fixture(t: { after: (fn: () => Promise<void>) => void }, interruptImport = false, offline = false) {
  const calls: string[] = [];
  const authorization: string[] = [];
  let importUnavailable = interruptImport;
  const packageBytes = interruptImport ? await readFile(packagePath) : Buffer.alloc(0);
  const importBodies: Record<string, unknown>[] = [];
  const core = createServer(async (request, response) => {
    calls.push(`${request.method} ${request.url}`); response.setHeader('Content-Type', 'application/json');
    if (request.headers.authorization) authorization.push(request.headers.authorization);
    if (request.url === '/api/v1/me') {
      assert.equal(request.headers['x-piwork-core-client'], '2');
      if (offline) {
        response.writeHead(503);
        response.end('{}');
      }
      else response.end(JSON.stringify({ id: 'owner', account: 'owner', role: 'admin' }));
    }
    else if (request.url === '/healthz' || request.url === '/readyz') {
      // A disconnected Core is unavailable on /healthz too. Returning 200 with
      // a not_ready body there instead describes a reachable, not-ready Core.
      response.writeHead(offline ? 503 : 200);
      response.end(JSON.stringify(request.url === '/healthz'
        ? { status: offline ? 'unavailable' : 'healthy' }
        : { status: offline ? 'not_ready' : 'ready', state: offline ? 'RUNTIME_UNAVAILABLE' : 'READY', ready: !offline }));
    }
    else if (request.url === '/api/v1/works') response.end(JSON.stringify({ works: [] }));
    else if (request.url === '/api/v1/skills') response.end(JSON.stringify({ skills: [] }));
    else if (request.url === '/api/v1/packages') response.end(JSON.stringify({ packages: [] }));
    else if (interruptImport && request.url === '/api/v1/work-packages' && request.method === 'POST') {
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(chunk as Buffer);
      assert.deepEqual(Buffer.concat(chunks), packageBytes);
      response.writeHead(201); response.end(JSON.stringify({ packageId: 'package-original', digest: createHash('sha256').update(packageBytes).digest('hex'), size: packageBytes.length }));
    }
    else if (interruptImport && request.url === '/api/v1/work-imports' && request.method === 'POST') {
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(chunk as Buffer);
      importBodies.push(JSON.parse(Buffer.concat(chunks).toString()));
      response.writeHead(202);
      response.end(JSON.stringify({ operationId: recoveredImportID, workId: 'work-imported', name: 'Interrupted import' }));
    }
    else if (interruptImport && request.url === `/api/v1/operations/${recoveredImportID}`) {
      if (importUnavailable) {
        response.writeHead(503);
        response.end(JSON.stringify({ code: 'CORE_UNAVAILABLE' }));
      }
      else response.end(JSON.stringify({ operationId: recoveredImportID, workId: 'work-imported', state: 'succeeded' }));
    }
    else { response.writeHead(404); response.end('{}'); }
  });
  await new Promise<void>(done => core.listen(0, '127.0.0.1', done));
  const addr = core.address();
  assert(addr && typeof addr !== 'string');
  const coreUrl = `http://127.0.0.1:${addr.port}`;
  const portPicker = createServer(); await new Promise<void>(done => portPicker.listen(0, '127.0.0.1', done)); const local = portPicker.address(); assert(local && typeof local !== 'string'); const port = local.port; await new Promise<void>(done => portPicker.close(() => done()));
  const directory = await mkdtemp(join(tmpdir(), 'piwork-native-auth-'));
  const env = { ...process.env, PIWORK_CONFIG_PATH: join(directory, 'credentials', 'client.json'), PATH: '/nonexistent' };
  let child: ChildProcess;
  const start = async () => {
    child = spawn(binary, ['--core', coreUrl, 'desktop', '--port', String(port), '--no-open'], { env });
    return new Promise<string>((resolve, reject) => {
      let output = '', diagnostic = '';
      child.stdout?.on('data', chunk => { output += chunk; const launch = output.match(/http:\/\/desktop\.localhost:\d+\//); if (launch) resolve(launch[0]); });
      child.stderr?.on('data', chunk => { diagnostic += chunk; });
      child.once('exit', code => reject(new Error(`Native Desktop startup failed ${code}: ${diagnostic}`)));
      setTimeout(() => reject(new Error('Native Desktop launch timeout')), 5000).unref();
    });
  };
  const launch = await start();
  const browser = await chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN ? { headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { headless: true, channel: 'chromium' });
  const context = await browser.newContext(); const page = await context.newPage(); page.setDefaultTimeout(5000);
  t.after(async () => { await browser.close(); await stop(child); await new Promise<void>(done => core.close(() => done())); await rm(directory, { recursive: true, force: true }); });
  const helperArgs = (action: string) => ['desktop', action, '--port', String(port), ...(action === 'open' ? ['--no-open'] : [])];
  const helperEnv = { ...process.env, PIWORK_CONFIG_PATH: '/wrong/file', PIWORK_CORE_URL: 'bad-core', PATH: '/nonexistent' };
  const helper = (action: string) => new Promise<{ status: number | null; stdout: string; stderr: string }>(resolve => {
    const process = spawn(binary, helperArgs(action), { cwd: tmpdir(), env: helperEnv }); let stdout = '', stderr = '';
    process.stdout.on('data', chunk => { stdout += chunk; }); process.stderr.on('data', chunk => { stderr += chunk; });
    process.once('exit', status => resolve({ status, stdout, stderr }));
  });
  const reopen = () => { const result = spawnSync(binary, helperArgs('open'), { encoding: 'utf8', cwd: tmpdir(), env: helperEnv }); assert.equal(result.status, 0, result.stderr); return result.stdout.trim().replace('Piwork Desktop: ', ''); };
  const browserCookie = async (surface = context) => (await surface.cookies()).find(cookie => cookie.name.startsWith('__Host-piwork-desktop-'));
  return { browser, context, page, launch, port, calls, authorization, importBodies, helper, reopen, browserCookie, start, child: () => child, setOffline: (value: boolean) => { offline = value; }, restoreImport: () => { importUnavailable = false; }, coreUrl };
}

test('native Desktop: ordinary addresses, new browsers and desktop open reach the same private installation', async t => {
  const f = await fixture(t);
  const pid = f.child().pid;
  await f.page.goto(f.launch);
  await expect(f.page.locator('.works-page')).toBeVisible();
  await f.page.reload();
  await expect(f.page.locator('.works-page')).toBeVisible();
  const other = await f.browser.newContext();
  const tab = await other.newPage();
  await tab.goto(f.reopen());
  await expect(tab.locator('.works-page')).toBeVisible();
  assert.equal(f.child().pid, pid);
  assert.equal(new URL(tab.url()).port, String(f.port));
  const cookie = await f.browserCookie();
  const otherCookie = await f.browserCookie(other);
  assert(cookie && otherCookie && cookie.value !== otherCookie.value);
  await other.clearCookies();
  await tab.reload();
  await expect(tab.locator('.works-page')).toBeVisible();
  assert.notEqual((await f.browserCookie(other))?.value, otherCookie.value);
  assert.equal((await f.browserCookie())?.value, cookie.value);
  await f.page.locator('[data-action="account"]').click();
  await expect(f.page.locator('#modal [data-action="sign-out"], [data-action="reset-browser-access"]')).toHaveCount(0);
  assert.equal((await f.helper('logout')).status, 2);
  assert.equal(f.calls.some(call => /\/api\/v1\/(?:login|logout)$/.test(call)), false);
  assert.deepEqual(f.authorization, []);
  await other.close();
});

test('native Desktop: restart and reconnect renew the view without an account prompt', async t => {
  const f = await fixture(t);
  await f.page.goto(f.launch);
  await expect(f.page.locator('.works-page')).toBeVisible();
  await stop(f.child());
  assert.equal(await f.start(), f.launch);
  await f.page.goto(f.launch);
  await expect(f.page.locator('.works-page')).toBeVisible();
  f.setOffline(true);
  await f.page.reload();
  const startup = f.page.locator('.core-startup-page');
  await expect(startup.getByRole('heading', { name: 'Cannot reach Core', exact: true })).toBeVisible();
  await expect(startup.getByRole('button', { name: 'Check again', exact: true })).toBeEnabled();
  await expect(f.page.getByLabel('Password')).toHaveCount(0);
  f.setOffline(false);
  await f.page.goto(f.reopen());
  await expect(f.page.locator('.works-page')).toBeVisible();
  await expect(f.page.getByLabel('Password')).toHaveCount(0);
  assert.equal(f.child().exitCode, null);
  assert.equal(f.calls.some(call => /\/api\/v1\/(?:login|logout)$/.test(call)), false);
});

test('native Desktop: an accepted Import survives an unavailable Core without a second submission', async t => {
  const f = await fixture(t, true);
  await f.page.goto(f.launch);
  await expect(f.page.locator('.works-page')).toBeVisible();
  await f.page.getByRole('button', { name: 'Import Work', exact: true }).first().click();
  await f.page.locator('#work-file-input').setInputFiles(packagePath);
  await f.page.getByText('Package format and contents verified locally.', { exact: true }).waitFor();
  await f.page.locator('#import-name').fill('Interrupted import');
  await f.page.getByRole('button', { name: 'Import Work', exact: true }).last().click();
  await expect(f.page.locator('.import-name-feedback')).toContainText('Interrupted import');
  const observe = `GET /api/v1/operations/${recoveredImportID}`;
  await f.page.evaluate(async id => {
    const { adapter } = await import('/desktop/browser/' + 'adapter.js');
    await adapter.checkOperation(id).catch(() => undefined);
  }, recoveredImportID);
  assert(f.calls.includes(observe));
  const previousReads = f.calls.filter(call => call === observe).length;
  f.restoreImport();
  await f.page.reload();
  await expect(f.page.locator('.works-page')).toBeVisible();
  await expect.poll(() => f.page.evaluate(async id => {
    const { adapter } = await import('/desktop/browser/' + 'adapter.js');
    return adapter.getOperation(id)?.id;
  }, recoveredImportID)).toBe(recoveredImportID);
  const result = await f.page.evaluate(async id => {
    const { adapter } = await import('/desktop/browser/' + 'adapter.js');
    return (await adapter.checkOperation(id))?.state;
  }, recoveredImportID);
  assert.equal(result, 'succeeded');
  assert(f.calls.filter(call => call === observe).length > previousReads);
  assert.equal(f.calls.filter(call => call === 'POST /api/v1/work-packages').length, 1);
  assert.equal(f.calls.filter(call => call === 'POST /api/v1/work-imports').length, 1);
  assert.equal(f.importBodies[0]?.packageId, 'package-original');
  assert.deepEqual(f.authorization, []);
});

test('native Desktop: obsolete ticket fragments are ignored without a browser authorization flow',async t=>{
  const f=await fixture(t);
  await f.page.goto(f.launch+'#ticket=obsolete');
  await expect(f.page.locator('.works-page')).toBeVisible();
  assert.equal(new URL(f.page.url()).hash,'');
  assert.equal(f.calls.filter(call=>call.includes('/api/v1/login')).length,0);
});

test('native HTTP: offline default save/read/clear, connection switch and local guards use the real Desktop API', async t => {
  const f=await fixture(t, false, true);
  await f.page.goto(f.launch);
  await expect(f.page.getByRole('heading',{name:'Connect to your Core'})).toBeVisible();
  const packageBytes=await readFile(packagePath);
  const inspected=await f.page.evaluate(async bytes=>{
    const {adapter}=await import('/desktop/browser/'+'adapter.js');
    return adapter.inspectWork(new File([new Uint8Array(bytes)],'native.work'));
  },Array.from(packageBytes));
  const before=f.calls.length;
  await f.page.locator('#auth-core').fill('http://192.0.2.1:7171');
  await f.page.locator('[data-action="save-default-core"]').last().click();
  await expect(f.page.locator('.default-core-preferences')).toContainText('http://192.0.2.1:7171');
  await f.page.evaluate(async()=>{const {adapter}=await import('/desktop/browser/'+'adapter.js');await adapter.loadPreferences();});
  assert.equal(f.calls.length,before,'offline preferences contacted Core');
  assert.equal(await f.page.evaluate(async()=>{const {adapter}=await import('/desktop/browser/'+'adapter.js');return adapter.inspectionTransfer;}),inspected,'saving changed anonymous Inspect');
  assert.equal(await f.page.evaluate(async()=>{const {adapter}=await import('/desktop/browser/'+'adapter.js');return adapter.state.core.address;}),f.coreUrl);
  await f.page.locator('[data-action="clear-default-core"]').last().click();
  await expect(f.page.locator('.default-core-preferences')).toContainText('Not set');
  f.setOffline(false);
  await f.page.locator('#auth-core').fill(f.coreUrl);
  await f.page.locator('[data-action=confirm-switch-core]').click();
  await expect(f.page.locator('.works-page')).toBeVisible();
  const guardResults=await f.page.evaluate(async()=>{
    return Promise.all([
      fetch('/_desktop/api/preferences',{method:'PUT',headers:{'Content-Type':'application/json','X-Piwork-Csrf':'wrong'},body:JSON.stringify({coreUrl:'http://remote.example'})}).then(r=>r.status),
      fetch('/_desktop/api/connection',{method:'PUT',headers:{'Content-Type':'application/json','X-Piwork-Csrf':'wrong'},body:JSON.stringify({coreUrl:'http://remote.example'})}).then(r=>r.status)
    ]);
  });
  assert.deepEqual(guardResults,[403,403]);
  const anonymous=await f.browser.newContext();t.after(()=>anonymous.close());
  const tab=await anonymous.newPage();
  await tab.goto(`http://desktop.localhost:${f.port}/`);
  await expect(tab.locator('.works-page')).toBeVisible();
  assert.equal(await tab.evaluate(async()=> (await fetch('/_desktop/api/preferences')).status),200);
});
