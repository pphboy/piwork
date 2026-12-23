// Isolate both the Core's 7172 and CLI's fixed /tmp control directory:
// unshare -Urnm bash -ec 'mount -t tmpfs -o mode=1777,size=256m tmpfs /tmp; ip link set lo up; exec node apps/desktop-webui/test/work-chrome-hosts.mjs'
// --recent-works checks reload; --run-acceptance checks both screenshots on both
// hosts. --preview-run exposes the Run fixture in the genuine hosted Desktop.
// --panels-feedback[-baseline] checks Work history and both exports; see host-validation.md in the matching OpenSpec change.
// Use a Unix socket across the isolated
// network namespace, e.g. PIWORK_PREVIEW_SOCKET=/path/to/review.sock inside
// unshare, then socat TCP-LISTEN:$PORT,bind=$HOST,reuseaddr,fork
// UNIX-CONNECT:/path/to/review.sock outside. Remove the temporary socket directory
// and stop socat on exit. PORT and HOST are supplied by the review environment.
// Core and CLI serve their real embedded assets and session/about endpoints. Only
// Work, WebDAV, Chat/Run data and the sample Service document are synthetic;
// the Desktop document, static resources and product build identities are real.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createServer as createHTTPServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { chatReply, historyPage } from './work-chat.ts';
import { openSharedChat, openWorkTab } from './work-navigation.ts';
import { checkPanelsHosts, panelsFixture, panelsMode, panelsPreview, panelsSafeRead } from './panels-feedback-hosts.mjs';

const root = await mkdtemp(join(tmpdir(), 'piwork-chrome-hosts-'));
const repo = resolve(import.meta.dirname, '../../..');
const binary = name => resolve(process.env[`PIWORK_TEST_NATIVE_${name.toUpperCase()}`] || join(repo, 'dist/go/piwork-' + name));
async function free() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function wait(fn, label) {
  for (let i = 0; i < 150; i++) {
    const value = await fn();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timeout: ${label}`);
}
const children = [];
function start(path, args, env) {
  const child = spawn(path, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  child.on('error', error => { output += error.message; });
  return { child, output: () => output };
}
const desired={skills:['saved'],packages:[{name:'pkg',enabled:true}],agentsMd:'saved agents',modelRef:'original',mcp:{servers:[]}};
const work={id:'work-1',name:'Recovery Work',observedState:'ready',desiredState:'running'};
const recentMode = process.argv.includes('--recent-works') || process.argv.includes('--preview-recent-works');
const transparent = 'rgba(0, 0, 0, 0)';
const previewRun = process.argv.includes('--preview-run');
const previewCheck = process.argv.includes('--check-preview-run');
const withRun = previewRun || panelsMode || process.argv.includes('--run-acceptance');
const recentWorks = [
  {id:'work-a',name:'Acceptance A',observedState:'ready',desiredState:'running'},
  {id:'work-b',name:'Acceptance B · 这是用于测试省略的较长工作区名称 Long workspace name for truncation',observedState:'ready',desiredState:'running'},
];
const xml='<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-1/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>7</d:getcontentlength><d:getlastmodified>Sat, 03 Oct 2026 01:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>';
const runSession = 'session-native-review';
const runId = 'run-native-review-current';
const servicePath = '/_fixture/native-review/notes/';
const workPath = 'works/work-1';
const runFacts = {
  workId: work.id, sessionId: runSession, runId, state: 4, latestSequence: '13',
  acceptedAt: '2026-12-21T07:18:10Z', finishedAt: '2026-12-21T07:18:15Z',
  thinkingLevel: 'off', source: { kind: 'chat' },
  actualModel: { modelRef: null, label: 'Native review fixture model', provider: 'fixture', model: 'notes' },
};
const earlierRun = { ...runFacts, runId: 'run-native-review-earlier', latestSequence: '8',
  acceptedAt: '2026-12-21T07:16:10Z', finishedAt: '2026-12-21T07:16:15Z' };
const fixtureTurns = [
  { role: 'user', text: 'Is the review workspace ready? · 验收工作区就绪了吗？', runId: earlierRun.runId },
  { role: 'assistant', text: 'The review workspace is ready. · 验收工作区已就绪。\n\n' +
    'Read-only review notes. · 合成验收记录。\n\n'.repeat(18), runId: earlierRun.runId },
  { role: 'user', text: 'Can I view this Run? · 能查看本轮 Run 吗？', runId },
  { role: 'assistant', text: 'Yes. Open the information icon below this reply. · 可以，点击回复下方的信息图标。', runId },
];
// Follow the actual host CSP: hosted embeds same-origin paths; CLI embeds
// its wildcard service subdomains. Never bypass or substitute either CSP.
function fixtureServiceOrigin(url) {
  return url.hostname === 'desktop.localhost' ? `http://notes.desktop.localhost:${url.port}` : url.origin;
}
function runReply(url, method, key) {
  if (key === 'service-entries' && method === 'POST') {
    const origin = fixtureServiceOrigin(url);
    return { entryId: 'fixture-notes', workId: work.id, serviceId: 'notes', port: 3000, origin,
      basePath: servicePath, entryUrl: origin + servicePath, embed: 'allowed' };
  }
  if (method !== 'GET') return;
  if (key === 'service-entries/fixture-notes') return { embed: 'allowed' };
  if (key === `${workPath}/services`) return { services: [{ serviceId: 'notes', name: 'Notes', enabled: true,
    observedState: 'ready', access: { ports: [{ port: 3000, url: new URL(servicePath, url).href }] } }] };
  if (key === `${workPath}/sessions`) return { sessions: [{ sessionId: runSession, workId: work.id,
    name: 'Review conversation · 验收对话', source: { kind: 'chat' } }] };
  if (key === `${workPath}/sessions/${runSession}/history`) return historyPage(key, url.search, {
    session: { workId: work.id, sessionId: runSession, source: { kind: 'chat' } }, messages: fixtureTurns,
    runs: [earlierRun, runFacts],
  });
  if (key === `${workPath}/runs/${runId}`) return runFacts;
  if (key === `${workPath}/runs/${earlierRun.runId}`) return earlierRun;
  if (key === `${workPath}/runs/active`) return { run: null };
  if ([`${workPath}/temporary-cleanups`, `${workPath}/agent-requests`].includes(key)) return { items: [], nextCursor: null };
  return chatReply(key, method);
}
function fixtureReply(path, method, url) {
  if (path.startsWith('/_desktop/files/') && method === 'PROPFIND') {
    const id = path.match(/\/works\/([^/]+)\/files/)?.[1];
    return { status: 207, contentType: 'application/xml', body: id ? xml.replace('works/work-1/', `works/${id}/`) : xml };
  }
  if (withRun && path === servicePath && method === 'GET') return { status: 200, contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><html><meta charset="utf-8"><title>Notes fixture</title><h1>Notes · 合成 Service</h1><p>Read-only acceptance data · 只读验收数据</p>' + (panelsMode ? '<label>Service fixture focus <input></label>' : '') + '</html>' };
  if (!path.startsWith('/_desktop/api/')) return;
  const key = path.slice('/_desktop/api/'.length);
  let data = withRun ? runReply(url, method, key) : undefined;
  if (data) return { status: 200, contentType: 'application/json', body: JSON.stringify(data) };
  if (method !== 'GET' && !(method === 'POST' && /^works\/work-(?:1|a|b)\/configuration\/editor\/read$/.test(key))) return;
  if (key === 'status') data = { health: { available: true }, readiness: { available: true, value: { ready: true } }, service: { available: true }, files: { available: true } };
  else if (key === 'works') data = { works: recentMode ? recentWorks : [work] };
  else if (recentMode && /^works\/work-[ab]$/.test(key)) data = recentWorks.find(item => key === `works/${item.id}`);
  else if (key === 'works/work-1') data = work;
  else if (key === 'skills') data = { skills: [{ name: 'saved' }] };
  else if (key === 'packages') data = { packages: [{ name: 'pkg' }] };
  else if (key === 'known-operations') data = { operations: [] };
  else if (/^works\/work-(?:1|a|b)\/configuration(?:\/editor\/read)?$/.test(key)) data = { desired, active: { ...desired, agentsMd: 'applied agents' }, pendingApply: true, skillFiles: [], files: [], runtime: { state: 'ready' } };
  else if (key.endsWith('/services')) data = { services: [] };
  else if (key.endsWith('/packages')) data = { packages: [] };
  else if (key.endsWith('/sessions')) data = { sessions: [] };
  else return;
  return { status: 200, contentType: 'application/json', body: JSON.stringify(data) };
}

// Optional managed review: the real hosted Desktop listens behind this local
// test gateway. Work data is the same fixture as in the browser checks.
function startReview(ui, { panelData = panelsPreview && panelsFixture(work).reply, cliHost = false, ephemeral = false, observe } = {}) {
  const readPaths = new Set(['/_desktop/api/session', '/_desktop/api/about', '/_desktop/api/core-about']);
  const server = createHTTPServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'review.invalid'}`);
    const path = url.pathname;
    observe?.({ path, method: req.method });
    if (req.method === 'GET' && path === '/' && !recentMode && !previewRun && !panelData) {
      res.writeHead(302, { Location: '/works/work-1' }).end();
      return;
    }
    const directoryRead = req.method === 'PROPFIND';
    const settingsRead = req.method === 'POST' && /^\/_desktop\/api\/works\/work-(?:1|a|b)\/configuration\/editor\/read$/.test(path);
    const serviceRead = (previewRun || panelData) && req.method === 'POST' && path === '/_desktop/api/service-entries';
    const synthetic = panelData && panelData(url, req.method, req.headers);
    if (req.method !== 'GET' && req.method !== 'HEAD' && !directoryRead && !settingsRead && !serviceRead && !synthetic) {
      res.writeHead(405).end();
      return;
    }
    const fixtureURL = new URL(url);
    if (cliHost && path === '/_desktop/api/service-entries') fixtureURL.port = String(ui);
    const reply = synthetic || fixtureReply(path, req.method, fixtureURL);
    if (reply) {
      req.resume();
      res.writeHead(reply.status, { 'Content-Type': reply.contentType, 'Cache-Control': 'no-store', ...reply.headers }).end(reply.body);
      return;
    }
    if ((panelData && !panelsSafeRead(path, req.method)) || (previewRun && path.startsWith('/_web/api/')) || (path.startsWith('/_desktop/') && !readPaths.has(path))) {
      res.writeHead(404, { 'Content-Type': 'application/json' }).end('{"code":"NOT_FOUND"}');
      return;
    }
    const upstream = request(`http://127.0.0.1:${ui}${path}`, {
      method: req.method,
      headers: { host: `${cliHost ? 'desktop.localhost' : '127.0.0.1'}:${ui}`, accept: req.headers.accept || '*/*', cookie: req.headers.cookie || '' },
    }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.on('error', () => res.writeHead(502).end());
    upstream.end();
  });
  if (ephemeral) return server.listen(0, '127.0.0.1');
  return process.env.PIWORK_PREVIEW_SOCKET
    ? server.listen(process.env.PIWORK_PREVIEW_SOCKET)
    : server.listen(Number(process.env.PORT), process.env.HOST || '127.0.0.1');
}

let browser;
try {
  if (previewCheck) await checkReview();
  else await runHosts();
} finally {
  await browser?.close();
  for (const child of children.reverse()) {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) continue;
    const exited = once(child, 'exit');
    const deadline = new Promise(resolve => setTimeout(resolve, 5000).unref());
    child.kill('SIGTERM');
    await Promise.race([exited, deadline]);
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await exited;
    }
  }
  await rm(root, { recursive: true, force: true });
}

async function runHosts() {
  const [ui, core, desktop] = await Promise.all([free(), free(), free()]);
  const coreUrl = `http://127.0.0.1:${core}`;
  const isolatedEnv = panelsMode ? {
    HOME: root, XDG_CONFIG_HOME: root, XDG_DATA_HOME: root, XDG_STATE_HOME: root, XDG_CACHE_HOME: root,
    DOCKER_HOST: `unix://${join(root, 'no-engine.sock')}`, DOCKER_CONTEXT: '', DOCKER_CONFIG: join(root, 'docker'),
  } : {};
  const server = start(binary('core'), ['--ui-port', String(ui), '--core-port', String(core), '--data-dir', join(root, 'core')], { ...isolatedEnv, PATH: '/nonexistent' });
  await wait(async () => {
    if (server.child.exitCode !== null) throw new Error(server.output());
    return fetch(coreUrl + '/healthz').then(response => response.ok, () => false);
  }, 'Core health');
  if (panelsPreview || previewRun || process.argv.includes('--preview') || process.argv.includes('--preview-recent-works')) {
    const server = startReview(ui);
    const stop = () => server.close();
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    await once(server, 'listening');
    console.log(`Hosted Desktop preview on ${process.env.HOST}:${process.env.PORT} (${panelsPreview ? 'synthetic data only; exports never contact Core' : 'read-only synthetic Work'})`);
    try { await once(server, 'close'); }
    finally {
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
    }
  } else {
    if (panelsMode) {
      const cli = start(binary('cli'), ['--core', coreUrl, 'desktop', '--port', String(desktop), '--no-open'], { ...isolatedEnv, PIWORK_CONFIG_PATH: join(root, 'config.json'), PATH: '/nonexistent' });
      const cliUrl = await wait(() => cli.output().match(/http:\/\/desktop\.localhost:\d+\//)?.[0], 'CLI Desktop URL');
      browser = await chromium.launch({ headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined });
      await checkPanelsHosts({ browser, ui, cliUrl, startReview, fixtureReply, work, servicePath, binary });
    } else if (process.argv.includes('--standalone-service-only')) await checkStandaloneHosts(ui, coreUrl, desktop);
    else if (withRun || process.argv.includes('--icon-acceptance')) await checkIconHosts(ui, coreUrl, desktop);
    else if (recentMode) await checkRecentHosts(ui, coreUrl, desktop);
    else await checkHosts(ui, coreUrl, desktop);
  }
}

async function checkReview() {
  const url = process.env.PIWORK_PREVIEW_URL;
  if (!url) throw new Error('PIWORK_PREVIEW_URL is required');
  browser = await chromium.launch({ headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined });
  const page = await browser.newPage({ viewport: { width: 1440, height: 850 }, locale: 'en' });
  await page.goto(url);
  await expect(page.locator('meta[name="piwork-mode"][content="hosted"]')).toHaveCount(1);
  const row = page.locator('#work-row-work-1');
  await expect(row).toBeVisible();
  await row.locator('a.work-open').click();
  await openSharedChat(page);
  await expect(page.locator('iframe[data-service-key]').contentFrame().getByRole('heading', { name: 'Notes · 合成 Service' })).toBeVisible();
  const details = page.locator(`[data-action="run-details"][data-run-id="${runId}"]`);
  await details.click();
  const rail = page.locator('#workspace-chat #run-inspector');
  await expect(rail).toBeVisible();
  await expect(rail).toContainText(runFacts.actualModel.label);
  await rail.getByRole('button', { name: 'Close Run details' }).click();
  await expect(details).toBeFocused();
  await details.press('Enter');
  await expect(rail).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details).toBeFocused();
  const about = await page.request.get(new URL('/_desktop/api/about', url).href);
  assert.equal(about.ok(), true);
  const { build } = await about.json();
  assert.equal(build.program, 'piwork-core');
  assert.ok(build.desktopUIHash);
  if (process.env.PIWORK_TEST_DESKTOP_HASH) assert.equal(build.desktopUIHash, process.env.PIWORK_TEST_DESKTOP_HASH);
  const denied = await page.request.post(new URL(`/_desktop/api/${workPath}/runs/${runId}/cancel`, url).href);
  assert.equal(denied.status(), 405, 'review fixture does not forward mutation requests');
  const output = process.env.PIDONE_DELIVERY_OUTPUT_DIR;
  if (output) {
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: join(output, 'preview-chat-restored.png') });
  }
  console.log(`Managed preview route passed on ${url}: ${build.desktopUIHash}`);
}

async function checkHosts(ui, coreUrl, desktop) {
  const cli=start(binary('cli'),['--core',coreUrl,'desktop','--port',String(desktop),'--no-open'],{PIWORK_CONFIG_PATH:join(root,'config.json'),PATH:'/nonexistent'});
  const cliUrl = await wait(() => {
    if (cli.child.exitCode !== null) throw new Error(cli.output());
    return cli.output().match(/http:\/\/desktop\.localhost:\d+\//)?.[0];
  }, 'CLI Desktop URL');
  browser=await chromium.launch({headless:true,executablePath:process.env.PIWORK_TEST_BROWSER_BIN || undefined});
  for (const [host,url] of [['hosted',`http://127.0.0.1:${ui}/#/works`],['cli',cliUrl+'#/works']]) {
    for (const width of [1440,360]) {
      const page = await browser.newPage({ viewport: { width, height: 850 }, locale: 'en' });
      page.setDefaultTimeout(10000);
      const observed = {};
      page.on('response', async response => {
        const pathname = new URL(response.url()).pathname;
        if (['/_desktop/api/session', '/_desktop/api/about', '/_desktop/api/core-about'].includes(pathname) && response.ok()) {
          try { observed[pathname] = await response.json(); } catch { /* A cancelled read isn't evidence. */ }
        }
      });
      await page.route('**/_desktop/**', route => {
        const req = route.request();
        const reply = fixtureReply(new URL(req.url()).pathname, req.method());
        return reply ? route.fulfill(reply) : route.continue();
      });
      await page.goto(url);
      // Hosted can initially show Quick Setup on a fresh installation.
      if(await page.locator('.workbench-link').isVisible().catch(()=>false)) await page.locator('.workbench-link').click();
      await expect(page.locator('.work-name[data-action="open-work"]').first()).toBeVisible();
      await page.locator('.work-name[data-action="open-work"]').first().click();
      await page.locator('.work-header [data-action="work-menu"]').click();
      await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
      const heading=page.locator('.settings-heading');
      await expect(heading).toBeVisible();
      await expect(heading.locator('[role=tab]')).toHaveCount(3);
      await expect(heading.locator('[data-action="back-work"]')).toHaveCount(0);
      const title = heading.getByRole('heading', { name: 'Work settings', exact: true });
      const clipped = () => title.evaluate(node => getComputedStyle(node).clipPath);
      await expect(title).toHaveCount(1);
      assert.equal(await clipped(), width === 360 ? 'none' : 'inset(50%)');
      if (width === 1440) {
        await page.locator('#desktop-sidebar [data-shell-toggle]').click();
        assert.equal(await clipped(), 'none');
        await page.locator('#desktop-canvas [data-shell-toggle]').click();
        assert.equal(await clipped(), 'inset(50%)');
      }
      const tabs = heading.getByRole('tab');
      await tabs.nth(0).focus();
      await page.keyboard.press('ArrowRight');
      await expect(tabs.nth(1)).toBeFocused();
      await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('Enter');
      await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
      await expect(heading.locator('.settings-status')).toHaveAttribute('data-application-state', 'pending');
      await expect(heading.locator('[data-action="apply-config"]')).toBeEnabled();
      await expect(heading.locator('[data-action="refresh-config"]')).toBeEnabled();
      const bounds = await heading.evaluate(node => {
        const box = node.getBoundingClientRect();
        const controls = [...node.querySelectorAll('[role="tab"], .settings-status-facts > span, [data-action="apply-config"], [data-action="refresh-config"]')].map(el => el.getBoundingClientRect());
        return controls.every((rect, i) => rect.width > 0 && rect.height > 0 && rect.left >= box.left && rect.right <= box.right && rect.top >= box.top && rect.bottom <= box.bottom && controls.slice(i + 1).every(other => rect.right <= other.left || rect.left >= other.right || rect.bottom <= other.top || rect.top >= other.bottom));
      });
      assert.equal(bounds, true, `${host} ${width}: all settings controls and status fit without overlap`);
      if (process.env.PIDONE_DELIVERY_OUTPUT_DIR) {
        await mkdir(process.env.PIDONE_DELIVERY_OUTPUT_DIR, { recursive: true });
        await page.screenshot({ path: join(process.env.PIDONE_DELIVERY_OUTPUT_DIR, `${host}-${width}-settings.png`) });
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no document overflow');
      if(await page.locator('#desktop-sidebar').getAttribute('inert')!==null) await page.locator('#desktop-canvas [data-shell-toggle]').click();
      await page.locator('#desktop-sidebar [data-action="tab-Files"]').click();
      if (width === 360) await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
      await expect(page.locator('.file-row')).toHaveCount(1);
      const fileColors = {};
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        const colors = await page.evaluate(() => ['.files-toolbar', '.file-head'].map(selector => getComputedStyle(document.querySelector(selector)).backgroundColor));
        assert.equal(colors[0], colors[1], `${host} ${width} ${colorScheme} file header`);
        fileColors[colorScheme] = colors[0];
      }
      assert.notEqual(fileColors.light, fileColors.dark, 'both color schemes were applied');
      if(await page.locator('#desktop-sidebar').getAttribute('inert')!==null) await page.locator('#desktop-canvas [data-shell-toggle]').click();
      await page.locator('[data-action="account"]:visible').first().click();
      await page.locator('[data-menu-scope="global-account"] [data-action="about-piwork"]').click();
      const modal = page.locator('#modal');
      await expect(modal.locator('.about-intro img')).toBeVisible();
      await wait(()=>observed['/_desktop/api/about'] && observed['/_desktop/api/core-about'],'genuine About responses');
      const infos = modal.locator('.product-info');
      await expect(infos).toHaveCount(2);
      for (const [index, endpoint] of ['about', 'core-about'].entries()) {
        const { build } = observed['/_desktop/api/' + endpoint];
        assert.equal(build.program, host === 'cli' && endpoint === 'about' ? 'piwork-cli' : 'piwork-core');
        const item = infos.nth(index);
        await expect(item.locator('.product-version')).toHaveText(build.version);
        const details = item.locator('.product-build');
        await expect(details).not.toHaveAttribute('open');
        await details.locator('summary').click();
        await expect(details.locator('code')).toBeVisible();
        await expect(details.locator('code')).toHaveText(build.commit);
      }
      await expect(modal.locator('a[href="https://github.com/pphboy/piwork/releases"]')).toHaveCount(1);
      assert.equal(observed['/_desktop/api/about'].build.desktopUIHash, observed['/_desktop/api/core-about'].build.desktopUIHash);
      if (process.env.PIDONE_DELIVERY_OUTPUT_DIR) {
        await page.screenshot({ path: join(process.env.PIDONE_DELIVERY_OUTPUT_DIR, `${host}-${width}-about.png`) });
      }
      console.log(JSON.stringify({ host, width, session: observed['/_desktop/api/session']?.state, desktop: observed['/_desktop/api/about'].build, core: observed['/_desktop/api/core-about'].build, fileColors }));
      await page.close();
    }
  }
}

async function checkRecentHosts(ui, coreUrl, desktop) {
  const cli = start(binary('cli'), ['--core', coreUrl, 'desktop', '--port', String(desktop), '--no-open'], { PIWORK_CONFIG_PATH: join(root, 'config.json'), PATH: '/nonexistent' });
  const cliUrl = await wait(() => {
    if (cli.child.exitCode !== null) throw new Error(cli.output());
    return cli.output().match(/http:\/\/desktop\.localhost:\d+\//)?.[0];
  }, 'CLI Desktop URL');
  browser = await chromium.launch({ headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined });
  for (const [host, url] of [['hosted', `http://127.0.0.1:${ui}/#/works`], ['cli', cliUrl + '#/works']]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 850 }, locale: 'en' });
    page.setDefaultTimeout(10000);
    const requests = [], observed = {};
    page.on('response', async response => {
      const path = new URL(response.url()).pathname;
      if (['/_desktop/api/session', '/_desktop/api/about', '/_desktop/api/core-about'].includes(path) && response.ok()) {
        try { observed[path] = await response.json(); } catch { /* Cancelled reads are not evidence. */ }
      }
    });
    await page.route('**/_desktop/**', route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      requests.push({ path, method: req.method() });
      const reply = fixtureReply(path, req.method());
      return reply ? route.fulfill(reply) : route.continue();
    });
    await page.goto(url);
    if (await page.locator('.workbench-link').isVisible().catch(() => false)) await page.locator('.workbench-link').click();
    const recent = page.locator('.works-recent-item');
    const hostedMarker = page.locator('meta[name="piwork-mode"][content="hosted"]');
    await expect(hostedMarker).toHaveCount(host === 'hosted' ? 1 : 0);
    await expect(page.locator('.work-name')).toHaveCount(2);
    await expect(recent).toHaveCount(0);
    assert.equal(requests.filter(r => /\/works\/[^/]+\/services$/.test(r.path)).length, 0, `${host}: no directory service prefetch`);
    const back = page.locator('#desktop-sidebar-slot a[href="#/works"]:visible, .work-header [data-action=back-works]:visible');
    for (const id of ['work-a', 'work-b']) {
      await page.locator(`.work-name[data-id="${id}"]`).click();
      await page.locator('#desktop-sidebar [data-action="tab-Files"]').click();
      await expect(page.locator('.file-row')).toHaveCount(1);
      await expect.poll(() => new URL(page.url()).hash).toContain(`/work/${id}`);
      await back.click();
      await expect(page.locator('.work-name')).toHaveCount(2);
    }
    await expect(recent).toHaveCount(2);
    const beforeReload = requests.length;
    await page.reload();
    assert.equal(await page.evaluate(() => (performance.getEntriesByType('navigation')[0])?.type), 'reload');
    await expect(page.locator('.work-name')).toHaveCount(2);
    assert.equal(requests.slice(beforeReload).filter(r => /\/works\/[^/]+\/services$/.test(r.path)).length, 0, `${host}: no reload directory service prefetch`);
    await expect(recent).toHaveCount(2);
    await expect(recent.nth(0)).toHaveAttribute('href', '#/work/work-b');
    await expect(recent.nth(1)).toHaveAttribute('href', '#/work/work-a');
    const weights = {};
    for (const [width, scheme, locale] of [[1440, 'light', 'en'], [360, 'dark', 'zh-CN'], [360, 'light', 'en'], [1440, 'dark', 'zh-CN']]) {
      await page.setViewportSize({ width, height: 850 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate(locale => import('/desktop/browser/locale.js').then(m => m.chooseLocale(locale)), locale);
      await expect(recent).toHaveCount(2);
      const values = await page.locator('.works-recent-item[data-id="work-b"] span:last-child, .work-name[data-id="work-b"] strong').evaluateAll(nodes => nodes.map(el => ({ text: el.textContent, weight: getComputedStyle(el).fontWeight, width: el.getBoundingClientRect().width, scrollWidth: el.scrollWidth })));
      assert.equal(values.length, 2);
      assert.equal(values[0].text, values[1].text);
      assert.deepEqual(values.map(v => v.weight), ['400', '400']);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${host} ${width} ${scheme}: no horizontal overflow`);
      weights[`${width}-${scheme}-${locale}`] = values;
      if (process.env.PIDONE_DELIVERY_OUTPUT_DIR) await page.screenshot({ path: join(process.env.PIDONE_DELIVERY_OUTPUT_DIR, `${host}-${width}-${scheme}-${locale}-directory.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 850 });
    await page.evaluate(() => import('/desktop/browser/locale.js').then(m => m.chooseLocale('en')));
    for (const selector of ['.directory-heading h1', '.desktop-sidebar-brand strong', '.works-filter', '.works-filter-count', '.works-recent h2', '.works-recent-item[data-id="work-b"] span:last-child', '.work-name[data-id="work-b"] strong', '.works-initial', '.work-table-head', '.work-row-id']) {
      weights[selector] = await page.locator(selector).first().evaluate(node => getComputedStyle(node).fontWeight);
      assert.equal(weights[selector], selector === '.directory-heading h1' ? '600' : '400', `${host}: ${selector}`);
    }
    if (process.env.PIDONE_DELIVERY_OUTPUT_DIR) {
      await mkdir(process.env.PIDONE_DELIVERY_OUTPUT_DIR, { recursive: true });
      await page.screenshot({ path: join(process.env.PIDONE_DELIVERY_OUTPUT_DIR, `${host}-recent-works-reload.png`) });
    }
    const readyFilter = page.locator('[data-action="filter-works"][data-filter="Ready"]');
    await readyFilter.click();
    assert.equal(await readyFilter.evaluate(el => getComputedStyle(el).fontWeight), '400');
    await page.locator('[data-action="filter-works"][data-filter="all"]').click();
    const rowMenu = page.locator('#work-row-work-b [data-action="work-menu"]');
    await rowMenu.click();
    const menuItem = page.locator('[role="menu"][data-menu-scope="work-row"] [role="menuitem"]').first();
    await expect(menuItem).toBeVisible();
    assert.equal(await menuItem.evaluate(el => getComputedStyle(el).fontWeight), '400');
    await page.keyboard.press('Escape');
    await page.locator('.works-recent-item[data-id="work-b"]').click();
    await page.locator('.work-header [data-action="work-menu"]').click();
    await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
    await expect(page.locator('.settings-heading h1')).toBeAttached();
    assert.equal(await page.locator('.settings-heading h1').evaluate(el => getComputedStyle(el).fontWeight), '600');
    assert.equal(await page.locator('.settings-tabs [role="tab"]').first().evaluate(el => getComputedStyle(el).fontWeight), '400');
    await back.click();
    for (const id of ['work-b', 'work-a']) {
      await page.locator(`.works-recent-item[data-id="${id}"]`).click();
      await expect.poll(() => new URL(page.url()).hash).toContain(`/work/${id}`);
      await page.locator('#desktop-sidebar [data-action="tab-Files"]').click();
      await expect(page.locator('.file-row')).toHaveCount(1);
      await back.click();
    }
    assert.deepEqual(requests.filter(r => /\/works\/[^/]+\/start$/.test(r.path)), [], `${host}: no implicit Start`);
    await page.locator('[data-action="account"]:visible').first().click();
    await page.locator('[data-menu-scope="global-account"] [data-action="about-piwork"]').click();
    await expect(page.locator('#modal .product-info')).toHaveCount(2);
    for (const [selector, expected] of [['#modal-title', '600'], ['#modal .about-intro strong', '400'], ['#modal .modal-footer button', '400']]) {
      weights[selector] = await page.locator(selector).first().evaluate(node => getComputedStyle(node).fontWeight);
      assert.equal(weights[selector], expected, `${host}: ${selector}`);
    }
    if (process.env.PIDONE_DELIVERY_OUTPUT_DIR) {
      await page.screenshot({ path: join(process.env.PIDONE_DELIVERY_OUTPUT_DIR, `${host}-recent-works-about.png`) });
      await writeFile(join(process.env.PIDONE_DELIVERY_OUTPUT_DIR, `${host}-recent-weights.json`), JSON.stringify({ host, weights }, null, 2) + '\n');
    }
    await wait(() => observed['/_desktop/api/session'] && observed['/_desktop/api/about'] && observed['/_desktop/api/core-about'], 'real session and build responses');
    assert.equal(observed['/_desktop/api/session'].state, 'authenticated');
    assert.ok(observed['/_desktop/api/session'].user?.id, `${host}: genuine identified session`);
    assert.equal(observed['/_desktop/api/about'].build.program, host === 'cli' ? 'piwork-cli' : 'piwork-core');
    assert.equal(observed['/_desktop/api/core-about'].build.program, 'piwork-core');
    assert.equal(observed['/_desktop/api/about'].build.desktopUIHash, observed['/_desktop/api/core-about'].build.desktopUIHash);
    console.log(JSON.stringify({ host, url, session: observed['/_desktop/api/session'].state, desktop: observed['/_desktop/api/about'].build, core: observed['/_desktop/api/core-about'].build, recentReload: ['work-b', 'work-a'], startRequests: 0 }));
    await page.close();
  }
}

// Direct standalone route, with synthetic Work/Service data but genuine host assets.
async function checkStandaloneHosts(ui, coreUrl, desktop) {
  const cli = start(binary('cli'), ['--core', coreUrl, 'desktop', '--port', String(desktop), '--no-open'], { PIWORK_CONFIG_PATH: join(root, 'config.json'), PATH: '/nonexistent' });
  const cliUrl = await wait(() => {
    if (cli.child.exitCode !== null) throw new Error(cli.output());
    return cli.output().match(/http:\/\/desktop\.localhost:\d+\//)?.[0];
  }, 'CLI Desktop URL');
  const output = process.env.PIDONE_DELIVERY_OUTPUT_DIR;
  if (!output) throw new Error('PIDONE_DELIVERY_OUTPUT_DIR is required');
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined });
  for (const [host, base] of [['hosted', `http://127.0.0.1:${ui}/`], ['cli', cliUrl]]) {
    for (const [width, scheme] of [[1440, 'light'], [360, 'dark']]) {
      const page = await browser.newPage({ viewport: { width, height: 850 }, locale: 'en', colorScheme: scheme, reducedMotion: 'reduce' });
      const requests = [];
      const origin = fixtureServiceOrigin(new URL(base));
      const basePath = '/_desktop/focus-app/';
      await page.route('**/_desktop/**', route => {
        const req = route.request(), path = new URL(req.url()).pathname;
        requests.push({ path, method: req.method() });
        let reply;
        if (path === '/_desktop/api/works/work-1/services') reply = { services: [{ serviceId: 'service-a', name: 'Tool A', enabled: true, observedState: 'ready', access: { hostname: 'a.work.test', ports: [{ port: 80, url: 'http://a.work.test', name: 'web' }] } }] };
        else if (path === '/_desktop/api/service-entries') reply = { entryId: 'entry-focus', origin, basePath, entryUrl: origin + basePath, embed: 'allowed' };
        else if (path === '/_desktop/api/service-entries/entry-focus') reply = { embed: 'allowed' };
        else if (path === '/_desktop/focus-app/') return route.fulfill({ contentType: 'text/html', body: '<html><body><strong>Synthetic Service</strong></body></html>' });
        if (reply) return route.fulfill({ contentType: 'application/json', body: JSON.stringify(reply) });
        const fallback = fixtureReply(path, req.method());
        return fallback ? route.fulfill(fallback) : route.continue();
      });
      await page.goto(base + '#/app/work-1/service-a/80');
      await expect(page.locator('.standalone-app')).toBeVisible();
      await expect(page.locator('iframe').contentFrame().getByText('Synthetic Service')).toBeVisible();
      const focus = page.locator('[data-action=service-focus]');
      await expect(focus).toBeEnabled();
      const weights = {
        serviceName: await page.locator('.service-toolbar .service-name').evaluate(el => getComputedStyle(el).fontWeight),
        picker: await page.locator('.service-toolbar #service-select').evaluate(el => getComputedStyle(el).fontWeight),
        focus: await focus.evaluate(el => getComputedStyle(el).fontWeight),
        iframeStrong: await page.locator('iframe').contentFrame().getByText('Synthetic Service').evaluate(el => getComputedStyle(el).fontWeight),
      };
      assert.deepEqual(weights, { serviceName: '400', picker: '400', focus: '400', iframeStrong: '700' });
      await page.mouse.move(0, 0);
      const rest = (await iconSample(focus)).background;
      await focus.hover();
      const hover = (await iconSample(focus)).background;
      assert.notEqual(rest, hover, 'standalone focus hover');
      await focus.click();
      await expect(page.locator('#app')).toHaveAttribute('data-layout', 'service-only');
      await expect(page.locator('#composer, [data-action=focus-toggle-chat]')).toHaveCount(0);
      await page.screenshot({ path: join(output, `${host}-${width}-${scheme}-standalone-focus.png`) });
      await page.locator('[data-action=exit-service-focus]').click();
      await expect(page.locator('#app')).toHaveAttribute('data-layout', 'workspace');
      await expect(focus).toBeFocused();
      await expect(page.locator('#composer')).toHaveCount(0);
      assert.deepEqual(requests.filter(r => /\/(sessions|runs|models|chat-models|chat-capabilities|commands)(\/|$)/.test(r.path)), []);
      console.log(JSON.stringify({ host, width, scheme, route: '#/app/work-1/service-a/80', rest, hover, weights, focusReturned: true, requests: requests.length }));
      await page.close();
    }
  }
}

function iconColors(scheme) {
  return scheme === 'light'
    ? { hover: 'rgb(242, 244, 243)', active: 'rgb(233, 236, 234)', ink: 'rgb(82, 93, 87)' }
    : { hover: 'rgb(48, 59, 74)', active: 'rgb(59, 71, 87)', ink: 'rgb(184, 196, 211)' };
}
function iconSample(locator) {
  return locator.evaluate(el => {
    const s = getComputedStyle(el), layer = getComputedStyle(el, '::before'), r = el.getBoundingClientRect();
    const svg = el.querySelector('svg'), glyph = svg?.getBoundingClientRect();
    return { background: layer.backgroundColor, boxBackground: s.backgroundColor, boxShadow: s.boxShadow,
      borderWidth: s.borderTopWidth, opacity: s.opacity, x: r.x, y: r.y, width: r.width, height: r.height,
      ink: s.color, outline: [s.outlineStyle, s.outlineWidth], transform: s.transform,
      transition: [layer.transitionDuration, layer.transitionTimingFunction],
      feedbackSize: [layer.width, layer.height], feedbackOffset: [layer.marginLeft, layer.marginTop],
      glyphSize: glyph && [glyph.width, glyph.height], stroke: glyph && Number(svg.getAttribute('stroke-width')) * glyph.width / 24 };
  });
}
async function measureIcon(page, target, scheme, press = true) {
  await target.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await expect.poll(async () => (await iconSample(target)).background).toBe(transparent);
  const rest = await iconSample(target);
  assert.deepEqual(rest.feedbackSize, ['32px', '32px']);
  assert.deepEqual(rest.feedbackOffset, [`${(rest.width - 32) / 2}px`, `${(rest.height - 32) / 2}px`]);
  assert.deepEqual(rest.glyphSize, [16, 16]);
  assert.equal(rest.stroke, 1.45);
  assert.equal(rest.ink, iconColors(scheme).ink);
  assert.equal(rest.transform, 'none');
  const edge = { x: 1, y: rest.height / 2 };
  await target.hover({ position: edge });
  await expect.poll(async () => (await iconSample(target)).background).toBe(iconColors(scheme).hover);
  const hover = await iconSample(target);
  let active;
  if (press) {
    await page.mouse.down();
    await expect.poll(async () => (await iconSample(target)).background).toBe(iconColors(scheme).active);
    active = await iconSample(target);
  }
  await page.mouse.move(0, 0);
  if (press) await page.mouse.up();
  await expect.poll(async () => (await iconSample(target)).background).toBe(transparent);
  for (const state of active ? [hover, active] : [hover]) {
    assert.deepEqual([state.x, state.y, state.width, state.height, state.transform], [rest.x, rest.y, rest.width, rest.height, rest.transform]);
  }
  return { rest, hover, active };
}
async function checkDirectoryActions(page, row, requests, { locale, scheme, output, prefix, reducedMotion }) {
  const toolbar = page.locator('.works-toolbar');
  const refresh = toolbar.locator('[data-action="retry-works"]'), more = toolbar.locator('[data-action="account"]');
  const copy = row.locator('[data-action="copy"]'), open = row.locator('a.work-open'), rowMenu = row.locator('[data-action="work-menu"]');
  const samples = {};
  for (const [name, target] of Object.entries({ refresh, more, copy, open, rowMenu })) {
    samples[name] = await measureIcon(page, target, scheme, name !== 'more' && name !== 'rowMenu');
    assert.equal(samples[name].rest.transition[0], reducedMotion === 'reduce' ? '0s' : '0.12s');
  }
  const refreshBox = await refresh.boundingBox();
  const worksReads = () => requests.filter(r => r.path === '/_desktop/api/works' && r.method === 'GET').length;
  const readsBefore = worksReads();
  await refresh.click();
  await expect.poll(worksReads).toBe(readsBefore + 1);
  await expect(refresh.locator('svg')).toHaveClass(/icon-refresh/);
  assert.deepEqual(await refresh.boundingBox(), refreshBox);
  await more.click();
  await expect(page.locator('[role="menu"][data-menu-scope="global-account"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await copy.click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), work.id);
  await expect(page.locator('.notice-message').filter({ hasText: locale === 'en' ? 'Copied to clipboard.' : '已复制到剪贴板。' })).toBeVisible();
  await expect(open).toHaveAttribute('href', `#/work/${work.id}`);
  await expect(open).toHaveRole('link');
  await open.hover();
  await expect(open).toHaveAttribute('data-ui-tip-visible', '');
  await page.screenshot({ path: join(output, `${prefix}-works-actions.png`) });
  await open.click();
  await expect.poll(() => new URL(page.url()).hash).toContain(`/work/${work.id}`);
  return { samples, refreshReads: worksReads() - readsBefore, clipboard: work.id, href: `#/work/${work.id}` };
}
async function checkRunRail(page, requests, { locale, width, scheme, output, prefix }) {
  const frame = page.locator('iframe[data-service-key]');
  const serviceReads = () => requests.filter(r => r.path === servicePath && r.method === 'GET').length;
  try {
    await expect(frame.contentFrame().getByRole('heading', { name: 'Notes · 合成 Service' })).toBeVisible();
  } catch (error) {
    await page.screenshot({ path: join(output, `${prefix}-service-failure.png`) });
    console.error('Service fixture did not render', requests.filter(r => /service|fixture/.test(r.path)));
    throw error;
  }
  const frameHeading = frame.contentFrame().getByRole('heading');
  const frameDocument = await frameHeading.evaluateHandle(el => el.ownerDocument);
  const selected = page.locator('[data-file-select="/note.txt"]');
  if (width === 360) {
    await openWorkTab(page, 'Files');
    await selected.check();
  }
  const readsBefore = serviceReads();
  await openSharedChat(page);
  const composer = page.locator('#composer'), messages = page.locator('#messages');
  await composer.fill('Review draft · 验收草稿');
  const draft = await composer.inputValue();
  await composer.evaluate(el => el.setSelectionRange(2, 8, 'backward'));
  const readingKey = await messages.getAttribute('data-reading-key');
  assert.ok(readingKey?.endsWith(runSession));
  const current = page.locator(`#workspace-chat [data-action="run-details"][data-run-id="${runId}"]`);
  const name = locale === 'en' ? 'Run details' : 'Run 详情';
  const earlier = locale === 'en' ? 'Earlier execution details' : '更早的执行详情';
  await expect(current).toHaveAccessibleName(name);
  await expect(current).toHaveAttribute('data-ui-tip', name);
  await expect(current.locator('svg')).toHaveClass(/icon-info/);
  await current.hover();
  await expect(current).toHaveAttribute('data-ui-tip-visible', '');
  if (width === 1440) await page.screenshot({ path: join(output, `${prefix}-chat-trigger.png`) });
  const icon = await measureIcon(page, current, scheme);
  await page.keyboard.press('Tab');
  const keyTip = await current.evaluate(el => {
    el.blur();
    el.focus({ preventScroll: true });
    return el.hasAttribute('data-ui-tip-visible');
  });
  assert.equal(keyTip, true, 'keyboard focus reveals the tip synchronously');
  assert.deepEqual((await iconSample(current)).outline, ['solid', '2px']);
  const scroll = await messages.evaluate(el => el.scrollTop);
  assert.ok(scroll > 0, 'the seeded conversation must actually scroll');
  const frameBox = width === 1440 ? await frame.boundingBox() : null;
  const rail = page.locator('#workspace-chat #run-inspector');
  const title = rail.getByRole('heading', { name, exact: true });
  const close = rail.getByRole('button', { name: locale === 'en' ? 'Close Run details' : '关闭 Run 详情' });
  if (width === 360) await current.press('Enter');
  else await current.click();
  await expect(title).toBeFocused();
  await expect(page.locator('#modal, .modal-backdrop')).toHaveCount(0);
  await expect(page.locator('#workspace-chat .work-inspector')).toHaveCount(1);
  await expect(composer).toBeHidden();
  await expect(rail).toContainText(runFacts.actualModel.label);
  await expect(rail.locator('dd').getByText(locale === 'en' ? 'Chat' : '对话', { exact: true })).toBeVisible();
  await expect(rail.locator('dd').getByText(locale === 'en' ? 'Off' : '关闭', { exact: true })).toBeVisible();
  await expect(rail.getByText(runFacts.finishedAt, { exact: true })).toBeVisible();
  await rail.getByText(locale === 'en' ? 'Technical details' : '技术详情', { exact: true }).click();
  await expect(rail.getByText(runId, { exact: true })).toBeVisible();
  await expect(rail.getByText(runSession, { exact: true })).toBeVisible();
  await expect(rail.getByText('13', { exact: true })).toBeVisible();
  await page.screenshot({ path: join(output, `${prefix}-run-details.png`) });
  if (width === 1440) {
    assert.deepEqual(await frame.boundingBox(), frameBox);
    await rail.getByText(earlier, { exact: true }).click();
    await rail.locator(`[data-action="run-details"][data-run-id="${earlierRun.runId}"]`).click();
    const tech = rail.getByText(locale === 'en' ? 'Technical details' : '技术详情', { exact: true });
    if (await tech.evaluate(el => !el.parentElement.open)) await tech.click();
    await expect(rail.getByText(earlierRun.runId, { exact: true })).toBeVisible();
    await expect(rail.getByText(runId, { exact: true })).toHaveCount(0);
  }
  if (width === 360) await close.click();
  else await page.keyboard.press('Escape');
  await expect(current).toBeFocused();
  await expect(composer).toHaveValue(draft);
  await expect(messages).toHaveAttribute('data-reading-key', readingKey);
  assert.deepEqual(await composer.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection]), [2, 8, 'backward']);
  assert.ok(Math.abs(await messages.evaluate(el => el.scrollTop) - scroll) <= 2, 'reading position is restored');
  const sharedPanels = [];
  if (width === 1440 && locale === 'en') {
    const slot = page.locator('#workspace-chat');
    await slot.locator('[data-action="agent-menu"]').click();
    await page.locator('[role="menu"] [data-action="pi-requests"]').click();
    await expect(slot.locator('#request-inspector')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(composer).toBeVisible();
    sharedPanels.push('request-inspector');
    await current.click();
    await expect(rail).toBeVisible();
    await page.locator('.work-header [data-action="work-menu"]').click();
    await page.locator('[role="menu"] [data-action="work-info"]').click();
    await expect(slot.locator('#work-inspector')).toBeVisible();
    await expect(rail).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(composer).toBeVisible();
    sharedPanels.push('work-inspector');
  }
  if (width === 360) {
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-action="toggle-workspace-chat"]')).toBeFocused();
    await expect(selected).toBeChecked();
    await expect(page.locator('.breadcrumbs [data-path="/"]')).toBeVisible();
  }
  if (width === 1440) assert.equal(await frameHeading.evaluate((el, original) => el.ownerDocument === original, frameDocument), true, 'same Service document');
  assert.equal(serviceReads(), readsBefore, 'inspection did not load a Service document');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  return { icon, keyTip, selectedRun: runId, earlierRun: width === 1440 ? earlierRun.runId : null, readingKey,
    serviceReads: readsBefore, unchangedDocument: width === 1440 ? true : null, sharedPanels, filesSelection: width === 360 ? '/note.txt' : null,
    close: width === 360 ? 'button then Escape' : 'Escape', selection: [2, 8, 'backward'], scroll };
}

// Uses genuine host documents and assets; only fixtureReply's business data is synthetic.
async function checkIconHosts(ui, coreUrl, desktop) {
  const cli = start(binary('cli'), ['--core', coreUrl, 'desktop', '--port', String(desktop), '--no-open'], { PIWORK_CONFIG_PATH: join(root, 'config.json'), PATH: '/nonexistent' });
  const cliUrl = await wait(() => {
    if (cli.child.exitCode !== null) throw new Error(cli.output());
    return cli.output().match(/http:\/\/desktop\.localhost:\d+\//)?.[0];
  }, 'CLI Desktop URL');
  const output = process.env.PIDONE_DELIVERY_OUTPUT_DIR;
  if (!output) throw new Error('PIDONE_DELIVERY_OUTPUT_DIR is required');
  await mkdir(output, { recursive: true });
  const results = [];
  browser = await chromium.launch({ headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined });
  const sample = iconSample;
  let desktopUIHash;
  for (const [host, url] of [['hosted', `http://127.0.0.1:${ui}/#/works`], ['cli', cliUrl + '#/works']]) {
    for (const width of [1440, 360]) for (const scheme of ['light', 'dark']) {
      const locale = withRun && scheme === 'dark' ? 'zh-CN' : 'en';
      const reducedMotion = !withRun || width === 360 ? 'reduce' : 'no-preference';
      const page = await browser.newPage({ viewport: { width, height: 850 }, locale, colorScheme: scheme,
        reducedMotion, permissions: withRun ? ['clipboard-read', 'clipboard-write'] : [] });
      page.setDefaultTimeout(10000);
      const observed = {}, requests = [];
      const prefix = `${host}-${width}-${scheme}`;
      page.on('response', async response => {
        const path = new URL(response.url()).pathname;
        if (['/_desktop/api/about', '/_desktop/api/core-about'].includes(path) && response.ok()) {
          try { observed[path] = await response.json(); } catch { /* cancelled */ }
        }
      });
      await page.route(/\/(?:_desktop|_fixture)\//, route => {
        const req = route.request(), target = new URL(req.url());
        const reply = fixtureReply(target.pathname, req.method(), target);
        requests.push({ path: target.pathname, method: req.method() });
        return reply ? route.fulfill(reply) : route.continue();
      });
      if (withRun && host === 'hosted') {
        await page.goto(new URL('/#/core/setup', url).href);
        const back = page.locator('.workbench-link');
        await expect(back).toBeVisible();
        await expect(back).toHaveRole('link');
        await expect(back).toHaveAttribute('href', '/#/works');
        const actions = page.locator('#model-form .form-actions button');
        await expect(actions).toHaveCount(2);
        const boxes = await actions.evaluateAll(nodes => nodes.map(node => {
          const bounds = node.getBoundingClientRect();
          return [bounds.x, bounds.y, bounds.width, bounds.height];
        }));
        assert.ok(boxes[0][2] > 0 && boxes[0][3] > 0);
        assert.deepEqual([boxes[0][1], boxes[0][3]], [boxes[1][1], boxes[1][3]], 'Quick Setup primary and secondary align');
        if (scheme === 'light') await page.screenshot({ path: join(output, `${prefix}-quick-setup.png`) });
        await back.click();
      } else await page.goto(url);
      const row = page.locator('.work-row').first();
      await expect(row).toBeVisible();
      const copy = row.locator('[data-action=copy]');
      await expect(copy).toBeVisible();
      await page.mouse.move(0, 0);
      const copyRest = await sample(copy);
      await copy.hover();
      if (withRun) await expect.poll(async () => (await sample(copy)).background).toBe(iconColors(scheme).hover);
      const copyHover = await sample(copy);
      await page.mouse.down();
      if (withRun) await expect.poll(async () => (await sample(copy)).background).toBe(iconColors(scheme).active);
      const copyActive = await sample(copy);
      await page.mouse.move(0, 0);
      await page.mouse.up();
      for (const state of [copyHover, copyActive]) {
        assert.deepEqual([state.x, state.y, state.width, state.height], [copyRest.x, copyRest.y, copyRest.width, copyRest.height], 'copy geometry stable');
      }
      assert.deepEqual(copyRest.feedbackSize, ['32px', '32px']);
      assert.deepEqual(copyRest.glyphSize, [16, 16]);
      assert.deepEqual([copyRest.width, copyRest.height], width === 1440 ? [40, 40] : [32, 32]);
      assert.equal(copyRest.boxBackground, 'rgba(0, 0, 0, 0)');
      assert.notEqual(copyRest.background, copyHover.background, 'copy hover differs');
      assert.notEqual(copyHover.background, copyActive.background, 'copy active differs');
      const menu = row.locator('[data-action=work-menu]');
      await menu.click();
      await expect(menu).toHaveAttribute('aria-expanded', 'true');
      await page.mouse.move(0, 0);
      if (withRun) await expect.poll(async () => (await sample(menu)).background).not.toBe(copyRest.background);
      const menuOpen = await sample(menu);
      assert.notEqual(menuOpen.background, copyRest.background, 'open menu remains highlighted');
      await page.keyboard.press('Escape');
      await expect(menu).toBeFocused();
      const directory = withRun ? await checkDirectoryActions(page, row, requests, { locale, scheme, output, prefix, reducedMotion }) : undefined;
      if (!withRun) await row.locator('.work-name').click();
      const run = withRun ? await checkRunRail(page, requests, { locale, width, scheme, output, prefix }) : undefined;
      const headerMenu = page.locator('.work-header [data-action="work-menu"]');
      await headerMenu.click();
      await expect(headerMenu).toHaveAttribute('aria-expanded', 'true');
      await page.mouse.move(0, 0);
      if (withRun) await expect.poll(async () => (await sample(headerMenu)).background).not.toBe(copyRest.background);
      const headerMenuOpen = await sample(headerMenu);
      assert.notEqual(headerMenuOpen.background, copyRest.background, 'work header menu stays highlighted');
      await page.keyboard.press('Escape');
      await expect(headerMenu).toBeFocused();
      if (await page.locator('#desktop-sidebar').getAttribute('inert') !== null) await page.locator('#desktop-canvas [data-shell-toggle]').click();
      await page.locator('#desktop-sidebar [data-action="tab-Files"]').click();
      await expect(page.locator('.file-row')).toHaveCount(1);
      await page.reload();
      if (await page.locator('#desktop-sidebar').getAttribute('inert') !== null) await page.locator('#desktop-canvas [data-shell-toggle]').click();
      await page.locator('#desktop-sidebar [data-action="tab-Files"]').click();
      await expect(page.locator('.file-row')).toHaveCount(1);
      // The legacy no-Service matrix retains the disabled control assertion.
      const focus = page.locator('[data-action=service-focus]:visible').first();
      let disabledRest, disabledHover, disabledActive;
      if (!withRun) {
        await expect(focus).toBeDisabled();
        await page.mouse.move(0, 0);
        disabledRest = await sample(focus);
        await focus.hover({ force: true });
        disabledHover = await sample(focus);
        await page.mouse.down();
        disabledActive = await sample(focus);
        await page.mouse.up();
        await page.mouse.move(0, 0);
      }
      await page.screenshot({ path: join(output, `${host}-${width}-${scheme}-files.png`) });
      const fileMenu = page.locator('.file-row [data-action="file-menu"]').first();
      await fileMenu.click();
      await expect(fileMenu).toHaveAttribute('aria-expanded', 'true');
      await page.mouse.move(0, 0);
      if (withRun) await expect.poll(async () => (await sample(fileMenu)).background).not.toBe(copyRest.background);
      const fileMenuOpen = await sample(fileMenu);
      assert.notEqual(fileMenuOpen.background, copyRest.background, 'file menu stays highlighted');
      await page.keyboard.press('Escape');
      await expect(fileMenu).toBeFocused();
      if (await page.locator('#desktop-sidebar').getAttribute('inert') !== null) await page.locator('#desktop-canvas [data-shell-toggle]').click();
      await page.locator('[data-action="account"]:visible').first().click();
      await page.locator('[data-menu-scope="global-account"] [data-action="about-piwork"]').click();
      await expect(page.locator('#modal .about-intro img')).toBeVisible();
      await wait(() => observed['/_desktop/api/about'] && observed['/_desktop/api/core-about'], 'genuine About responses');
      const build = observed['/_desktop/api/about'].build;
      assert.equal(build.program, host === 'cli' ? 'piwork-cli' : 'piwork-core');
      assert.ok(build.desktopUIHash);
      assert.equal(build.desktopUIHash, observed['/_desktop/api/core-about'].build.desktopUIHash);
      desktopUIHash ??= build.desktopUIHash;
      assert.equal(build.desktopUIHash, desktopUIHash, 'all host contexts serve the same input');
      if (process.env.PIWORK_TEST_DESKTOP_HASH) assert.equal(build.desktopUIHash, process.env.PIWORK_TEST_DESKTOP_HASH);
      if (!withRun) {
        assert.equal(disabledRest.background, 'rgba(0, 0, 0, 0)', 'disabled background transparent');
        assert.equal(disabledRest.borderWidth, '0px', 'disabled has no border');
        assert.equal(disabledRest.boxShadow, 'none', 'disabled has no shadow');
        assert.equal(disabledHover.background, disabledRest.background, 'disabled hover transparent');
        assert.equal(disabledActive.background, disabledRest.background, 'disabled active transparent');
      } else {
        if (width === 1440) await page.screenshot({ path: join(output, `${prefix}-about.png`) });
        assert.deepEqual(requests.filter(r => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method)
          && r.path !== '/_desktop/api/service-entries'), [], 'inspection and refresh never submit, cancel or write');
      }
      const result = { host, width, scheme, locale, reducedMotion, desktopUIHash: build.desktopUIHash,
        copyRest, copyHover, copyActive, menuOpen, headerMenuOpen, fileMenuOpen, disabledRest, disabledHover, disabledActive,
        directory, run, build, coreBuild: observed['/_desktop/api/core-about'].build };
      results.push(result);
      await writeFile(join(output, withRun ? 'run-and-icon-states.json' : 'icon-states.json'), JSON.stringify(results, null, 2));
      console.log(`${prefix}: ${build.program} ${build.desktopUIHash}`);
      await page.close();
    }
  }
}
