import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Page, Route } from '@playwright/test';
import { chatReply, historyPage } from './work-chat.js';
import assert from 'node:assert/strict';
import { before, after } from 'node:test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

let browser: Awaited<ReturnType<typeof chromium.launch>>;

let base = '';

let nativeDownloadHandler: ((request: IncomingMessage, response: ServerResponse) => Promise<void>) | undefined;

const uploads: { handle: ((request: IncomingMessage, response: ServerResponse) => Promise<void>) | undefined } = {
  handle: undefined,
};

const server = createServer(async (request, response) => {
  if (uploads.handle && request.method === 'PUT' && request.url?.startsWith('/_desktop/files/')) {
    await uploads.handle(request, response);
    return;
  }
  if (request.method === 'GET' && (request.url === '/desktop/piwork-logo.svg' || request.url === '/desktop/piwork-favicon.png')) {
    const name = request.url.endsWith('.svg') ? 'piwork-logo.svg' : 'piwork-favicon.png';
    try {
      response.setHeader('Content-Type', name.endsWith('.svg') ? 'image/svg+xml' : 'image/png');
      response.end(await readFile(new URL('../public/' + name, import.meta.url)));
    } catch {
      response.writeHead(404);
      response.end();
    }
    return;
  }
  if (request.method === 'GET' && /^\/_desktop\/api\/(?:downloads|log-exports)\/[^/]+\/content$/.test(request.url || '')) {
    if (nativeDownloadHandler) await nativeDownloadHandler(request, response);
    else {
      response.writeHead(404);
      response.end();
    }
    return;
  }
  const urlPath = new URL(request.url || '/', 'http://localhost').pathname;
  if (urlPath === '/fixture-image-service') {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><h1>Image test service</h1>');
    return;
  }
  const path = urlPath.startsWith('/desktop/browser/')
    ? '../browser/' + urlPath.slice('/desktop/browser/'.length)
    : '../public/' + (/^\/[\w-]+\.css$/.test(urlPath) ? urlPath.slice(1) : 'index.html');
  try {
    response.setHeader(
      'Content-Type',
      path.endsWith('.js') ? 'application/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html',
    );
    response.end(await readFile(new URL(path, import.meta.url)));
  } catch {
    response.writeHead(404);
    response.end();
  }
});

before(async () => {
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  assert(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch(
    process.env.PIWORK_TEST_BROWSER_BIN
      ? { headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN }
      : { headless: true, channel: 'chromium' },
  );
});

after(async () => {
  await browser.close();
  await new Promise<void>(done => server.close(() => done()));
});

async function openWorkForRecovery(page: Page) {
  if (await page.locator('#modal').count()) await button(page, 'close-modal').click();
  if (!(await button(page, 'work-menu').count())) await page.locator('.work-name[data-action="open-work"]').first().click();
}

async function findPreviousExport(page: Page) {
  await openWorkForRecovery(page);
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'find-previous-export').click();
}

async function openWorksTasks(page: Page) {
  // Reload restores the original tasks asynchronously; wait for the fixed entry.
  const entry = page.locator('[data-action="works-tasks"]').first();
  await entry.waitFor({ state: 'attached', timeout: 10000 });
  // Closing a task detail keeps the disclosure; only reopen when it is shut.
  const open = page.locator('#modal[aria-labelledby="modal-title"]');
  const drawerOpen = (await open.count()) && ((await open.getAttribute('class')) || '').includes('inspector-drawer');
  if (!drawerOpen) await entry.click();
  // The tail of the list is collapsed behind "Show N more tasks".
  const more = page.locator('.recovery-tasks > details');
  if ((await more.count()) && !(await more.first().evaluate(node => (node as HTMLDetailsElement).open)))
    await more.first().locator('summary').click();
}

async function workTasks(page: Page) {
  await openWorkForRecovery(page);
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  await button(page, 'find-work-task').click();
}

async function exportDetails(page: Page) {
  const summary = page.locator('details.export-details > summary');
  if ((await summary.count()) && !(await page.locator('details.export-details').evaluate(el => el.hasAttribute('open'))))
    await summary.click();
}

type RequestRecord = {
  bytes?: Buffer | null;
  path: string;
  search?: string;
  method: string;
  headers: Record<string, string>;
  body: string;
};

type Reply = {
  passthrough?: boolean;
  status?: number;
  json?: unknown;
  body?: string | Buffer;
  headers?: Record<string, string>;
  abort?: boolean;
};

const mtime1 = 'Sat, 03 Oct 2026 01:00:00 GMT';

const mtime2 = 'Sat, 03 Oct 2026 01:00:02 GMT';


async function fixture(
  t: { after: (fn: () => Promise<void>) => void },
  handler: (record: RequestRecord) => Reply | undefined | Promise<Reply | undefined>,
  anonymous = false,
  waitForInitialWork = true,
  duringInitial?: (page: Page) => Promise<void>,
  gatePage = false,
  workId = 'work-1',
  role: 'user' | 'admin' = 'user',
) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  const requests: RequestRecord[] = [];
  // Browser-managed attachment downloads do not reliably pass through page.route.
  // Serve content over HTTP and record it once at the server, never as the SPA fallback.
  nativeDownloadHandler = async (request, response) => {
    const url = new URL(request.url!, base);
    const r: RequestRecord = {
      path: url.pathname.replace('/_desktop/api/', ''),
      search: url.search,
      method: request.method!,
      headers: Object.fromEntries(
        Object.entries(request.headers).map(([name, value]) => [name, Array.isArray(value) ? value.join(', ') : value || '']),
      ),
      body: '',
    };
    requests.push(r);
    const reply = await handler(r);
    if (!reply || reply.passthrough) {
      response.writeHead(404);
      response.end();
      return;
    }
    if (reply.abort) {
      response.destroy();
      return;
    }
    response.writeHead(reply.status ?? 200, reply.headers);
    response.end(reply.json !== undefined ? JSON.stringify(reply.json) : (reply.body ?? ''));
  };
  t.after(async () => {
    nativeDownloadHandler = undefined;
  });
  let generation = 1,
    signedIn = !anonymous,
    core = 'http://core.test';
  let desired: Record<string, any> = {
    skills: ['saved'],
    packages: [{ name: 'pkg', enabled: true }],
    agentsMd: 'saved agents',
    modelRef: 'original',
    mcp: { servers: [] },
  };
  const session = () => ({
    state: signedIn ? 'authenticated' : 'signed-out',
    generation,
    csrf: 'local-session-csrf',
    coreUrl: core,
    ...(signedIn ? { user: { account: 'owner', role } } : {}),
  });
  await page.route('**/_desktop/**', async (route: Route) => {
    if (/\/_desktop\/api\/(?:downloads|log-exports)\/[^/]+\/content$/.test(new URL(route.request().url()).pathname)) {
      await route.continue();
      return;
    }
    const r: RequestRecord = {
      path: new URL(route.request().url()).pathname.replace('/_desktop/api/', ''),
      search: new URL(route.request().url()).search,
      method: route.request().method(),
      bytes: route.request().postDataBuffer(),
      headers: route.request().headers(),
      body: route.request().postData() ?? '',
    };
    requests.push(r);
    let reply = await handler(r);
    if (!reply) {
      const data = chatReply(r.path, r.method);
      if (data) reply = { json: data };
    }
    if (!reply) {
      if (r.path === 'session') reply = { json: session() };
      else if (r.path === 'preferences' && r.method === 'GET') reply = { json: { coreUrl: null } };
      else if (r.path === 'login') {
        signedIn = true;
        generation++;
        reply = { json: session() };
      } else if (r.path === 'connection') {
        core = JSON.parse(r.body).coreUrl;
        signedIn = false;
        generation++;
        reply = { json: session() };
      } else if (r.path === 'logout') {
        signedIn = false;
        generation++;
        reply = { json: { view: session(), remoteRevocationConfirmed: true } };
      } else if (r.path === 'status')
        reply = { json: { health: { available: true }, readiness: { available: true, value: { ready: true } } } };
      else if (r.path === 'works')
        reply = { json: { works: [{ id: workId, name: 'Recovery Work', observedState: 'ready', desiredState: 'running' }] } };
      else if (r.path === `works/${workId}`)
        reply = { json: { id: workId, name: 'Recovery Work', observedState: 'ready', desiredState: 'running' } };
      else if (r.path === 'skills') reply = { json: { skills: [{ name: 'saved' }, { name: 'new' }] } };
      else if (r.path === 'packages') reply = { json: { packages: [{ name: 'pkg' }, { name: 'new-pkg' }] } };
      else if (r.path === 'known-operations') reply = { json: { operations: [] } };
      else if (r.path === `works/${workId}/configuration`) {
        if (r.method === 'PUT') desired = JSON.parse(r.body).configuration;
        reply = { json: { desired, active: desired, pendingApply: false, runtime: { state: 'ready' } } };
      } else if (r.path === `works/${workId}/configuration/editor/read`)
        reply = { json: { desired, active: desired, pendingApply: false, skillFiles: [], files: [] } };
      else if (r.path === 'works/work-1/configuration/editor' && r.method === 'PATCH') {
        const patch = JSON.parse(r.body);
        if (Array.isArray(patch.addSkills)) {
          const skills = [...desired.skills];
          for (const name of patch.addSkills) if (!skills.includes(name)) skills.push(name);
          desired = { ...desired, skills };
        }
        if (Array.isArray(patch.removeSkills))
          desired = { ...desired, skills: desired.skills.filter((name: string) => !patch.removeSkills.includes(name)) };
        if (typeof patch.agentsMd === 'string') desired = { ...desired, agentsMd: patch.agentsMd };
        if (Array.isArray(patch.packageFlags))
          desired = {
            ...desired,
            packages: desired.packages.map((item: any) => ({
              ...item,
              enabled: patch.packageFlags.find((flag: any) => flag.name === item.name)?.enabled ?? item.enabled,
            })),
          };
        reply = { json: { desired, active: desired, pendingApply: true } };
      } else if (r.path.endsWith('/services')) reply = { json: { services: [] } };
      else if (r.path.endsWith('/packages')) reply = { json: { packages: [] } };
      else if (r.path.endsWith('/sessions')) reply = { json: { sessions: [{ sessionId: 'session-1' }] } };
      else if (r.path.startsWith('operations/')) reply = { json: { state: 'succeeded', operationId: r.path.split('/')[1] } };
      else reply = { status: 404, json: { code: 'NOT_FOUND' } };
    }
    if (reply.passthrough) await route.continue();
    else if (reply.abort) await route.abort('failed');
    else
      await route.fulfill({
        status: reply.status ?? 200,
        headers: reply.headers,
        ...(reply.json !== undefined
          ? { contentType: 'application/json', body: JSON.stringify(historyPage(r.path, r.search, reply.json)) }
          : { body: reply.body ?? '' }),
      });
  });
  await page.goto(base + (anonymous ? '/' : `/#/work/${workId}`));
  if (duringInitial) await duringInitial(page);
  if (gatePage) return { page, requests };
  await expect(
    page.getByRole('heading', { name: anonymous ? 'Connect to your Core' : 'Recovery Work', exact: true }),
  ).toBeVisible();
  if (!anonymous && waitForInitialWork)
    await expect
      .poll(() =>
        api(
          page,
          `
    const work = adapter.getWork(${JSON.stringify(workId)});
    if (!work || ['services', 'configuration', 'packages'].some(key => !work.resourceChecked?.[key] && !work.resourceErrors?.[key]) || Object.values(work.resourceLoading || {}).some(Boolean)) return false;
    if (['Ready', 'Degraded'].includes(work.status)) {
      const models = adapter.models.get(work.id), session = work.sessions[0];
      if (!work.resourceChecked?.agent || !models || models.loading || session && (!session.checkedAt && !session.error || session.loading)) return false;
    }
    return true;
  `,
        ),
      )
      .toBe(true);
  return { page, requests };
}

const api = (page: Page, code: string): Promise<any> =>
  page.evaluate(`(async () => { const { adapter } = await import('/desktop/browser/adapter.js'); ${code} })()`);

const button = (page: Page, action: string) => {
  if (action === 'back-works')
    return page.locator('#desktop-sidebar-slot a[href="#/works"]:visible, .work-header [data-action="back-works"]:visible');
  if (action === 'tab-Files' || action === 'tab-Services')
    return page
      .locator(`#desktop-sidebar [data-action="${action}"]:visible, .work-header .work-tabs [data-action="${action}"]:visible`)
      .first();
  return page.locator(`[data-action="${action}"]`).last();
};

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
  if (await page.locator('#pi-service-filter').isVisible()) await page.locator('#refresh-pi-requests').click();
  else {
    await button(page, 'agent-menu').click();
    await page.locator('[role="menu"][data-menu-scope="agent"] [data-action="pi-requests"]').click();
  }
  if (scope === 'service') await page.locator('#pi-service-filter').selectOption({ index: 1 });
}

function listing(body: string, modified: string) {
  return `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-1/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${Buffer.byteLength(body)}</d:getcontentlength><d:getlastmodified>${modified}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`;
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => {
    resolve = done;
  });
  return { promise, resolve };
}

function fs52Listing(names: string[]) {
  return `<d:multistatus xmlns:d="DAV:">${names.map(name => `<d:response><d:href>/_desktop/files/works/work-1/files/${name}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>8</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`;
}

function editorReadReply(body: any, text: string, pendingApply = true) {
  const desired = { skills: ['saved'], packages: [{ name: 'pkg', enabled: true }], agentsMd: 'saved agents' };
  return {
    json: {
      desired,
      active: desired,
      pendingApply,
      skillFiles: [
        { path: 'SKILL.md', size: 10, editable: true, reason: null },
        { path: 'references/note.txt', size: 10, editable: true, reason: null },
      ],
      files: (body.files ?? []).map((file: any) => ({ ...file, text: file.path === 'SKILL.md' ? text : 'support' })),
    },
  };
}

export {
  browser,
  base,
  uploads,
  server,
  openWorkForRecovery,
  findPreviousExport,
  openWorksTasks,
  workTasks,
  exportDetails,
  type Reply,
  mtime1,
  mtime2,
  fixture,
  api,
  button,
  addSkillFromCatalog,
  openRequests,
  listing,
  deferred,
  fs52Listing,
  editorReadReply,
};
