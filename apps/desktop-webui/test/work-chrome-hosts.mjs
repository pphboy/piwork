// Isolate both the Core's 7172 and CLI's fixed /tmp control directory:
// unshare -Urnm bash -ec 'mount -t tmpfs -o mode=1777,size=256m tmpfs /tmp; ip link set lo up; exec node apps/desktop-webui/test/work-chrome-hosts.mjs'
// --recent-works runs the two-host reload acceptance. --preview-recent-works
// exposes its hosted fixture for review; use a Unix socket across the isolated
// network namespace, e.g. PIWORK_PREVIEW_SOCKET=/path/to/review.sock inside
// unshare, then socat TCP-LISTEN:$PORT,bind=$HOST,reuseaddr,fork
// UNIX-CONNECT:/path/to/review.sock outside. Remove the temporary socket directory
// and stop socat on exit. PORT and HOST are supplied by the review environment.
// Core and CLI serve their real embedded assets and session/about endpoints. Only
// Work-related data and WebDAV below are synthetic; no static response is faked.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createServer as createHTTPServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';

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
const recentWorks = [
  {id:'work-a',name:'Acceptance A',observedState:'ready',desiredState:'running'},
  {id:'work-b',name:'Acceptance B',observedState:'ready',desiredState:'running'},
];
const xml='<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-1/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>7</d:getcontentlength><d:getlastmodified>Sat, 03 Oct 2026 01:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>';
function fixtureReply(path, method) {
  if (path.startsWith('/_desktop/files/') && method === 'PROPFIND') {
    const id = path.match(/\/works\/([^/]+)\/files/)?.[1];
    return { status: 207, contentType: 'application/xml', body: id ? xml.replace('works/work-1/', `works/${id}/`) : xml };
  }
  if (!path.startsWith('/_desktop/api/')) return;
  const key = path.slice('/_desktop/api/'.length);
  let data;
  if (key === 'status') data = { health: { available: true }, readiness: { available: true, value: { ready: true } }, service: { available: true }, files: { available: true } };
  else if (key === 'works') data = { works: recentMode ? recentWorks : [work] };
  else if (recentMode && /^works\/work-[ab]$/.test(key)) data = recentWorks.find(item => key === `works/${item.id}`);
  else if (key === 'works/work-1') data = work;
  else if (key === 'skills') data = { skills: [{ name: 'saved' }] };
  else if (key === 'packages') data = { packages: [{ name: 'pkg' }] };
  else if (key === 'known-operations') data = { operations: [] };
  else if (key === 'works/work-1/configuration' || key === 'works/work-1/configuration/editor/read') data = { desired, active: { ...desired, agentsMd: 'applied agents' }, pendingApply: true, skillFiles: [], files: [], runtime: { state: 'ready' } };
  else if (key.endsWith('/services')) data = { services: [] };
  else if (key.endsWith('/packages')) data = { packages: [] };
  else if (key.endsWith('/sessions')) data = { sessions: [] };
  else return;
  return { status: 200, contentType: 'application/json', body: JSON.stringify(data) };
}

// Optional managed review: the real hosted Desktop listens behind this local
// test gateway. Work data is the same fixture as in the browser checks.
function startReview(ui) {
  const readPaths = new Set(['/_desktop/api/session', '/_desktop/api/about', '/_desktop/api/core-about']);
  const server = createHTTPServer((req, res) => {
    const path = new URL(req.url, 'http://review.invalid').pathname;
    if (req.method === 'GET' && path === '/' && !recentMode) {
      res.writeHead(302, { Location: '/works/work-1' }).end();
      return;
    }
    const directoryRead = req.method === 'PROPFIND';
    const settingsRead = req.method === 'POST' && path === '/_desktop/api/works/work-1/configuration/editor/read';
    if (req.method !== 'GET' && req.method !== 'HEAD' && !directoryRead && !settingsRead) {
      res.writeHead(405).end();
      return;
    }
    const reply = fixtureReply(path, req.method);
    if (reply) {
      res.writeHead(reply.status, { 'Content-Type': reply.contentType, 'Cache-Control': 'no-store' }).end(reply.body);
      return;
    }
    if (path.startsWith('/_desktop/') && !readPaths.has(path)) {
      res.writeHead(404, { 'Content-Type': 'application/json' }).end('{"code":"NOT_FOUND"}');
      return;
    }
    const upstream = request(`http://127.0.0.1:${ui}${path}`, {
      method: req.method,
      headers: { accept: req.headers.accept || '*/*', cookie: req.headers.cookie || '' },
    }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.on('error', () => res.writeHead(502).end());
    upstream.end();
  });
  return process.env.PIWORK_PREVIEW_SOCKET
    ? server.listen(process.env.PIWORK_PREVIEW_SOCKET)
    : server.listen(Number(process.env.PORT), process.env.HOST || '127.0.0.1');
}

let browser;
try {
  const [ui, core, desktop] = await Promise.all([free(), free(), free()]);
  const coreUrl = `http://127.0.0.1:${core}`;
  const server = start(binary('core'), ['--ui-port', String(ui), '--core-port', String(core), '--data-dir', join(root, 'core')], { PATH: '/nonexistent' });
  await wait(async () => {
    if (server.child.exitCode !== null) throw new Error(server.output());
    return fetch(coreUrl + '/healthz').then(response => response.ok, () => false);
  }, 'Core health');
  if (process.argv.includes('--preview') || process.argv.includes('--preview-recent-works')) {
    const server = startReview(ui);
    const stop = () => server.close();
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    await once(server, 'listening');
    console.log(`Hosted Desktop preview on ${process.env.HOST}:${process.env.PORT} (read-only synthetic Work)`);
    await once(server, 'close');
  } else {
    if (process.argv.includes('--standalone-service-only')) await checkStandaloneHosts(ui, coreUrl, desktop);
    else if (process.argv.includes('--icon-acceptance')) await checkIconHosts(ui, coreUrl, desktop);
    else if (recentMode) await checkRecentHosts(ui, coreUrl, desktop);
    else await checkHosts(ui, coreUrl, desktop);
  }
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
    if (process.env.PIDONE_DELIVERY_OUTPUT_DIR) {
      await mkdir(process.env.PIDONE_DELIVERY_OUTPUT_DIR, { recursive: true });
      await page.screenshot({ path: join(process.env.PIDONE_DELIVERY_OUTPUT_DIR, `${host}-recent-works-reload.png`) });
    }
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
      await page.route('**/_desktop/**', route => {
        const req = route.request(), path = new URL(req.url()).pathname;
        requests.push({ path, method: req.method() });
        let reply;
        if (path === '/_desktop/api/works/work-1/services') reply = { services: [{ serviceId: 'service-a', name: 'Tool A', enabled: true, observedState: 'ready', access: { hostname: 'a.work.test', ports: [{ port: 80, url: 'http://a.work.test', name: 'web' }] } }] };
        else if (path === '/_desktop/api/service-entries') reply = { entryId: 'entry-focus', origin: new URL(base).origin, entryUrl: new URL('/_desktop/focus-app/', base).href, embed: 'allowed' };
        else if (path === '/_desktop/api/service-entries/entry-focus') reply = { embed: 'allowed' };
        else if (path === '/_desktop/focus-app/') return route.fulfill({ contentType: 'text/html', body: '<html><body>Synthetic Service</body></html>' });
        if (reply) return route.fulfill({ contentType: 'application/json', body: JSON.stringify(reply) });
        const fallback = fixtureReply(path, req.method());
        return fallback ? route.fulfill(fallback) : route.continue();
      });
      await page.goto(base + '#/app/work-1/service-a/80');
      await expect(page.locator('.standalone-app')).toBeVisible();
      await expect(page.locator('iframe')).toBeVisible();
      const focus = page.locator('[data-action=service-focus]');
      await expect(focus).toBeEnabled();
      await page.mouse.move(0, 0);
      const rest = await focus.evaluate(el => getComputedStyle(el).backgroundColor);
      await focus.hover();
      const hover = await focus.evaluate(el => getComputedStyle(el).backgroundColor);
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
      console.log(JSON.stringify({ host, width, scheme, route: '#/app/work-1/service-a/80', rest, hover, focusReturned: true, requests: requests.length }));
      await page.close();
    }
  }
}

// Uses genuine host documents and assets; only fixtureReply's API/DAV data is synthetic.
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
  const sample = locator => locator.evaluate(el => {
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    return { background: s.backgroundColor, border: s.borderTopColor, borderWidth: s.borderTopWidth, opacity: s.opacity, x: r.x, y: r.y, width: r.width, height: r.height };
  });
  for (const [host, url] of [['hosted', `http://127.0.0.1:${ui}/#/works`], ['cli', cliUrl + '#/works']]) {
    for (const width of [1440, 360]) for (const scheme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height: 850 }, locale: 'en', colorScheme: scheme, reducedMotion: 'reduce' });
      const observed = {};
      page.on('response', async response => {
        const path = new URL(response.url()).pathname;
        if (['/_desktop/api/about', '/_desktop/api/core-about'].includes(path) && response.ok()) {
          try { observed[path] = await response.json(); } catch { /* cancelled */ }
        }
      });
      await page.route('**/_desktop/**', route => {
        const req = route.request(), reply = fixtureReply(new URL(req.url()).pathname, req.method());
        return reply ? route.fulfill(reply) : route.continue();
      });
      await page.goto(url);
      if (await page.locator('.workbench-link').isVisible().catch(() => false)) await page.locator('.workbench-link').click();
      const row = page.locator('.work-row').first();
      await expect(row).toBeVisible();
      const copy = row.locator('[data-action=copy]');
      await expect(copy).toBeVisible();
      await page.mouse.move(0, 0);
      const copyRest = await sample(copy);
      await copy.hover();
      const copyHover = await sample(copy);
      await page.mouse.down();
      const copyActive = await sample(copy);
      await page.mouse.move(0, 0);
      await page.mouse.up();
      for (const state of [copyHover, copyActive]) {
        assert.deepEqual([state.x, state.y, state.width, state.height], [copyRest.x, copyRest.y, copyRest.width, copyRest.height], 'copy geometry stable');
      }
      assert.notEqual(copyRest.background, copyHover.background, 'copy hover differs');
      assert.notEqual(copyHover.background, copyActive.background, 'copy active differs');
      const menu = row.locator('[data-action=work-menu]');
      await menu.click();
      await expect(menu).toHaveAttribute('aria-expanded', 'true');
      await page.mouse.move(0, 0);
      const menuOpen = await sample(menu);
      assert.notEqual(menuOpen.background, copyRest.background, 'open menu remains highlighted');
      await page.keyboard.press('Escape');
      await expect(menu).toBeFocused();
      await row.locator('.work-name').click();
      const headerMenu = page.locator('.work-header [data-action="work-menu"]');
      await headerMenu.click();
      await expect(headerMenu).toHaveAttribute('aria-expanded', 'true');
      await page.mouse.move(0, 0);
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
      const focus = page.locator('[data-action=service-focus]:visible').first();
      await expect(focus).toBeDisabled();
      await page.mouse.move(0, 0);
      const disabledRest = await sample(focus);
      await focus.hover({ force: true });
      const disabledHover = await sample(focus);
      await page.mouse.down();
      const disabledActive = await sample(focus);
      await page.mouse.up();
      await page.mouse.move(0, 0);
      await page.screenshot({ path: join(output, `${host}-${width}-${scheme}-files.png`) });
      const fileMenu = page.locator('.file-row [data-action="file-menu"]').first();
      await fileMenu.click();
      await expect(fileMenu).toHaveAttribute('aria-expanded', 'true');
      await page.mouse.move(0, 0);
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
      const result = { host, width, scheme, desktopUIHash: build.desktopUIHash, copyRest, copyHover, copyActive, menuOpen, headerMenuOpen, fileMenuOpen, disabledRest, disabledHover, disabledActive };
      results.push(result);
      await writeFile(join(output, 'icon-states.json'), JSON.stringify(results, null, 2));
      assert.equal(disabledRest.background, 'rgba(0, 0, 0, 0)', 'disabled background transparent');
      assert.equal(disabledRest.border, 'rgba(0, 0, 0, 0)', 'disabled border transparent');
      assert.equal(disabledHover.background, disabledRest.background, 'disabled hover transparent');
      assert.equal(disabledActive.background, disabledRest.background, 'disabled active transparent');
      await page.close();
    }
  }
}
