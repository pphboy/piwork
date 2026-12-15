import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Page, Route } from '@playwright/test';
import { chatReply, historyPage } from './work-chat.js';
import assert from 'node:assert/strict';
import { before, after } from 'node:test';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { backToWorks } from './work-navigation.js';

let browser: Awaited<ReturnType<typeof chromium.launch>>;

let base = '';

let nativeDownloadHandler: ((request: IncomingMessage, response: ServerResponse) => Promise<boolean>) | undefined;

const server = createServer(async (request, response) => {
  if (nativeDownloadHandler && (await nativeDownloadHandler(request, response))) return;
  const path = request.url?.startsWith('/desktop/browser/')
    ? '../browser/' + request.url.slice('/desktop/browser/'.length)
    : '../public/' +
      (request.url?.match(/^\/[\w-]+\.css$/)
        ? request.url.slice(1)
        : request.url?.endsWith('/piwork-logo.svg')
          ? 'piwork-logo.svg'
          : request.url?.endsWith('/piwork-favicon.png')
            ? 'piwork-favicon.png'
            : 'index.html');
  try {
    response.setHeader(
      'Content-Type',
      path.endsWith('.js')
        ? 'application/javascript'
        : path.endsWith('.css')
          ? 'text/css'
          : path.endsWith('.svg')
            ? 'image/svg+xml'
            : path.endsWith('.png')
              ? 'image/png'
              : 'text/html',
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
  browser = await chromium.launch({
    headless: process.env.PIWORK_TEST_NATIVE_DRAG !== '1',
    ...(process.env.PIWORK_TEST_BROWSER_BIN ? { executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { channel: 'chromium' }),
    ...(process.env.PIWORK_TEST_NATIVE_DRAG === '1' ? { args: ['--ozone-platform=x11', '--window-position=0,0'] } : {}),
  });
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    if (server.listening) await new Promise<void>(done => server.close(() => done()));
  }
});

type RequestRecord = {
  search: string;
  bytes?: Buffer | null;
  path: string;
  method: string;
  headers: Record<string, string>;
  body: string;
};

type Reply = { status?: number; json?: unknown; body?: string; headers?: Record<string, string>; abort?: boolean };

const mtime1 = 'Sat, 03 Oct 2026 01:00:00 GMT';

const mtime2 = 'Sat, 03 Oct 2026 01:00:02 GMT';

const mtime3 = 'Sat, 03 Oct 2026 01:00:04 GMT';

async function fixture(
  t: { after: (fn: () => Promise<void>) => void },
  handler: (record: RequestRecord) => Reply | undefined | Promise<Reply | undefined>,
  anonymous = false,
  waitForInitialRead = true,
  beforeNavigation?: (page: Page) => Promise<void>,
) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  t.after(() => page.close());
  // These protocol/fake-clock tests use the supported immediate presentation path.
  // Real motion/race behavior has its own modal-presentation and GUI acceptance coverage.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const requests: RequestRecord[] = [];
  nativeDownloadHandler = async (request, response) => {
    const url = new URL(request.url || '/', base);
    if (request.method !== 'GET' || !url.pathname.startsWith('/_desktop/files/')) return false;
    const r: RequestRecord = {
      search: url.search,
      path: url.pathname,
      method: 'GET',
      headers: request.headers as Record<string, string>,
      body: '',
    };
    requests.push(r);
    const reply = await handler(r);
    if (!reply || reply.abort) {
      response.writeHead(404);
      response.end();
      return true;
    }
    response.writeHead(reply.status ?? 200, reply.headers);
    response.end(reply.json === undefined ? (reply.body ?? '') : JSON.stringify(reply.json));
    return true;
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
    ...(signedIn ? { user: { account: 'owner', role: 'user' } } : {}),
  });
  await page.route('**/_desktop/**', async (route: Route) => {
    const r: RequestRecord = {
      search: new URL(route.request().url()).search,
      path: new URL(route.request().url()).pathname.replace('/_desktop/api/', ''),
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
        reply = { json: { works: [{ id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' }] } };
      else if (r.path === 'works/work-1')
        reply = { json: { id: 'work-1', name: 'Recovery Work', observedState: 'ready', desiredState: 'running' } };
      else if (r.path === 'skills') reply = { json: { skills: [{ name: 'saved' }, { name: 'new' }] } };
      else if (r.path === 'packages') reply = { json: { packages: [{ name: 'pkg' }, { name: 'new-pkg' }] } };
      else if (r.path === 'known-operations') reply = { json: { operations: [] } };
      else if (r.path === 'works/work-1/configuration') {
        if (r.method === 'PUT') desired = JSON.parse(r.body).configuration;
        reply = { json: { desired, active: desired, pendingApply: false, runtime: { state: 'ready' } } };
      } else if (r.path === 'works/work-1/configuration/editor/read')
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
    if (reply.abort) await route.abort('failed');
    else
      await route.fulfill({
        status: reply.status ?? 200,
        headers: reply.headers,
        ...(reply.json !== undefined
          ? { contentType: 'application/json', body: JSON.stringify(historyPage(r.path, r.search, reply.json)) }
          : { body: reply.body ?? '' }),
      });
  });
  await beforeNavigation?.(page);
  await page.goto(base + (anonymous ? '/' : '/#/work/work-1'));
  await expect(
    page.getByRole('heading', { name: anonymous ? 'Connect to your Core' : 'Recovery Work', exact: true }),
  ).toBeVisible();
  if (!anonymous && waitForInitialRead) {
    await expect
      .poll(() =>
        api(page, "const w=adapter.getWork('work-1');return !!(w?.resourceChecked?.services || w?.resourceErrors?.services);"),
      )
      .toBe(true);
    await expect(page.locator('.work-read-feedback')).toHaveCount(0);
  }
  return { page, requests };
}

const api = (page: Page, code: string): Promise<any> =>
  page.evaluate(`(async () => { const { adapter } = await import('/desktop/browser/adapter.js'); ${code} })()`);

const button = (page: Page, action: string) => page.locator(`[data-action="${action}"]:visible`).first();

type DragFixture = { name: string; content?: string; directory?: boolean; unrecognized?: boolean };

async function fileDrag(
  page: Page,
  type: string,
  selector: string,
  files: DragFixture[] = [{ name: 'dropped.txt', content: 'example' }],
  related?: string,
) {
  return page.evaluate(
    ({ type, selector, files, related }) => {
      const transfer = new DataTransfer();
      const items = files.map(spec => {
        const file = new File([spec.content ?? ''], spec.name);
        transfer.items.add(file);
        return {
          kind: 'file',
          getAsFile: () => file,
          webkitGetAsEntry: () => (spec.unrecognized ? null : { isFile: !spec.directory, isDirectory: !!spec.directory }),
        };
      });
      Object.defineProperty(transfer, 'items', { value: items });
      const target = document.querySelector(selector);
      if (!target) throw new Error(`Missing drag target ${selector}`);
      const event = new DragEvent(type, {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
        relatedTarget: related ? document.querySelector(related) : null,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    },
    { type, selector, files, related },
  );
}

function dropListing(path = '/', withFolder = true) {
  const basePath = '/_desktop/files/works/work-1/files/';
  const parent = path === '/' ? '' : path.slice(1) + '/';
  const folder = withFolder
    ? `<d:response><d:href>${basePath}${parent}folder/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
    : '';
  return `<d:multistatus xmlns:d="DAV:">${folder}</d:multistatus>`;
}

async function openFullscreenOptions(page: Page) {
  if (await button(page, 'service-fullscreen').isVisible()) return;
  const serviceMenu = page.locator('.service-toolbar [data-action="service-menu"]:visible').first();
  if (await serviceMenu.isVisible()) await serviceMenu.click();
  else await button(page, 'agent-menu').click();
  await expect(button(page, 'service-fullscreen')).toBeVisible();
}

async function openResponseSettings(page: Page, kind: 'model' | 'thinking' = 'model') {
  const trigger = page.locator(kind === 'thinking' ? '#thinking-settings-trigger' : '#response-settings-trigger');
  if (await page.locator('#modal').count()) {
    await expect(page.locator('#modal')).toHaveClass(/chat-response-settings/);
    if (await page.locator(`#modal #response-${kind}-options`).count()) return;
    await closeResponseSettings(page);
  }
  await trigger.click();
  await expect(page.locator('#modal')).toHaveClass(/chat-response-settings/);
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
}

async function closeResponseSettings(page: Page) {
  if (await page.locator('#modal').count()) {
    await expect(page.locator('#modal')).toHaveClass(/chat-response-settings/);
    await page.keyboard.press('Escape');
  }
  await expect(page.locator('#modal')).toHaveCount(0);
}

async function expectThinkingEditable(page: Page) {
  await openResponseSettings(page, 'thinking');
  await expect(page.locator('#response-thinking-options [role=option]:not([disabled])').first()).toBeEnabled();
  await closeResponseSettings(page);
}

async function chooseThinking(page: Page, level: string, keepOpen = false) {
  await openResponseSettings(page, 'thinking');
  await page.locator(`#modal [data-action=choose-chat-setting][data-kind=thinking][data-option-value="${level}"]`).click();
  await expect(page.locator('#modal')).toHaveCount(0);
  if (keepOpen) await openResponseSettings(page, 'thinking');
}

async function chooseModel(page: Page, ref: string, keepOpen = false) {
  await openResponseSettings(page, 'model');
  await page.locator(`#modal [data-action=choose-chat-setting][data-kind=model][data-option-value="${ref}"]`).click();
  await expect(page.locator('#modal')).toHaveCount(0);
  if (keepOpen) await openResponseSettings(page, 'model');
}

async function uiuxEvidence(page: Page, name: string) {
  const directory = process.env.PIWORK_UIUX_EVIDENCE_DIR;
  if (directory) {
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: resolve(directory, `${name}.png`) });
  }
}

const chatWrites = (requests: RequestRecord[]) =>
  requests.filter(r => r.method === 'PATCH' || (r.method === 'POST' && /\/(sessions|runs)$/.test(r.path)));

function listing(body: string, modified: string) {
  return `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-1/files/note.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${Buffer.byteLength(body)}</d:getcontentlength><d:getlastmodified>${modified}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`;
}

async function beginExpiredRun(page: Page) {
  await api(
    page,
    `const w=adapter.getWork('work-1'); w.run={id:'original-run',sessionId:'session-1',status:'running',cursor:77,created:''}; return adapter.resumeRun('work-1');`,
  );
}

const brainCandidate = {
  source: 'Work files',
  operationId: 'operation-candidate-original',
  requestId: 'req-original',
  preparation: 'succeeded',
  desired: true,
  active: false,
  adoption: 'not-confirmed',
  baseline: { activeSelected: true, desiredSelected: true, activeMatchesCurrent: true, desiredMatchesCurrent: false },
  verification: {
    goal: 'Verify the personal review export',
    toolName: 'package:piwork-brain:review_probe',
    inputSummary: '{"mode":"review"}',
    checkNames: ['review-success', 'export-present'],
  },
  apply: { availability: 'not-applied' },
};

const chatModel = {
  modelRef: null as string | null,
  label: 'Default chat model',
  provider: 'fixture',
  model: 'one',
  thinkingLevels: ['off', 'low', 'high'],
  defaultThinkingLevel: 'off',
};

const chatModels = () => ({
  contractVersion: 1,
  models: [],
  defaultModel: chatModel,
  availability: 'available',
  checkedAt: new Date().toISOString(),
});

const chatOptions = (
  thinkingLevel = 'off',
  model: Pick<typeof chatModel, 'modelRef' | 'label' | 'provider' | 'model'> = chatModel,
) => ({
  sessionId: 'session-1',
  modelRef: model.modelRef,
  model: { modelRef: model.modelRef, label: model.label, provider: model.provider, model: model.model },
  thinkingLevel,
  availability: 'available',
  checkedAt: new Date().toISOString(),
});

function focusFixture(r: RequestRecord): Reply | undefined {
  if (r.path.endsWith('/services'))
    return {
      json: {
        services: ['a', 'b'].map(id => ({
          serviceId: `service-${id}`,
          name: `Tool ${id.toUpperCase()}`,
          enabled: true,
          observedState: 'ready',
          access: { hostname: `${id}.work.test`, ports: [{ port: 80, url: `http://${id}.work.test`, name: 'web' }] },
        })),
      },
    };
  if (r.path === 'service-entries')
    return { json: { entryId: 'entry-focus', origin: base, entryUrl: base + '/_desktop/focus-app/', embed: 'allowed' } };
  if (r.path === 'service-entries/entry-focus') return { json: { embed: 'allowed' } };
  if (r.path === '/_desktop/focus-app/')
    return {
      body: '<html><body><input aria-label="Application draft"><p>Original application</p></body></html>',
      headers: { 'Content-Type': 'text/html' },
    };
}

async function inspectedNamingWork(page: Page, sourceName?: string) {
  await backToWorks(page);
  await button(page, 'import').click();
  await api(
    page,
    `adapter.inspection=${JSON.stringify({ ...(sourceName ? { sourceName } : {}), integrityVerified: true })};adapter.inspectionTransfer='transfer-name';adapter.inspectionContext={id:'transfer-name',nonce:1,core:'http://core.test',localSession:'local-session-csrf',ready:true,anonymous:false,importState:'unsubmitted'};adapter.emit();`,
  );
  await expect(page.locator('#import-name-help')).toContainText('Core adds a suffix');
}

const controlRun = (
  id = 'run-background',
  state = 2,
  sessionId = 'session-auto',
  source: any = { kind: 'service', serviceName: 'Tool A', requestId: 'request-a' },
) => ({
  workId: 'work-1',
  sessionId,
  runId: id,
  submissionKey: 'original-key',
  state,
  acceptedAt: '2026-10-12T00:00:00Z',
  actualModel: chatModel,
  thinkingLevel: 'high',
  source,
  finalText: state === 4 ? 'Original associated reply' : '',
});

const controlRequest = (state = 'waiting_result', disposition = 'live') => ({
  requestId: 'request-a',
  goal: 'Build the requested report',
  source: { kind: 'service', serviceName: 'Tool A' },
  state,
  disposition,
  createdAt: '2026-10-12T00:00:00Z',
  updatedAt: '2026-10-12T00:01:00Z',
  runIds: ['run-background'],
  result: null,
  error: null,
  waitRef: state === 'waiting_result' ? { kind: 'job', id: 'job-original', deadlineAt: '2026-10-12T00:05:00Z' } : null,
});

function controlFixture(r: RequestRecord): Reply | undefined {
  if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5, cancelAndSendContractVersion: 1 } };
  if (r.path.endsWith('/chat-models')) return { json: chatModels() };
  if (r.path.endsWith('/sessions/session-1/chat-options'))
    return {
      json: {
        workId: 'work-1',
        sessionId: 'session-1',
        modelRef: null,
        model: chatModel,
        availability: 'available',
        thinkingLevel: 'off',
        source: { kind: 'chat' },
      },
    };
  if (r.path.endsWith('/runs/active')) return { json: { run: null } };
  return focusFixture(r);
}

const degradedWork = { json: { id: 'work-1', name: 'Recovery Work', desiredState: 'running', observedState: 'degraded' } };

const webPort = (hostname: string) => ({ hostname, ports: [{ port: 80, url: `http://${hostname}`, name: 'web' }] });

const noServiceControls = (requests: RequestRecord[]) =>
  requests.filter(r => /\/(start|stop|restart|retry|remove)$/.test(r.path)).length;

const composerOutline = (page: Page) =>
  page.locator('.composer').evaluate(node => {
    const style = getComputedStyle(node);
    return { style: style.outlineStyle, width: style.outlineWidth, offset: style.outlineOffset, color: style.outlineColor };
  });

const composerOutlineClipped = (page: Page) =>
  page.locator('.composer').evaluate(node => {
    const box = node.getBoundingClientRect(),
      style = getComputedStyle(node);
    const margin = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    for (let ancestor: Element | null = node.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const overflow = getComputedStyle(ancestor);
      if (overflow.overflowX === 'visible' && overflow.overflowY === 'visible') continue;
      const clip = ancestor.getBoundingClientRect();
      return (
        box.left - margin < clip.left ||
        box.right + margin > clip.right ||
        box.top - margin < clip.top ||
        box.bottom + margin > clip.bottom
      );
    }
    return false;
  });

// C fixture remains native-shaped synthetic HTTP; browser events, geometry and bytes are asserted separately.
const cFileRoot = '/_desktop/files/works/work-1/files/';

function cFilesReply(r: RequestRecord): Reply | undefined {
  if (r.method === 'PROPFIND')
    return {
      status: 207,
      body: `<d:multistatus xmlns:d="DAV:">${['note.txt', 'archive.tar.gz', '.env'].map(name => `<d:response><d:href>${cFileRoot}${name}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>14</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`,
    };
  if (r.method === 'GET' && r.path.startsWith(cFileRoot))
    return { body: 'saved version\n', headers: { 'Content-Type': 'text/plain', 'Last-Modified': mtime1 } };
}

async function serviceViewFixture(t: { after: (fn: () => Promise<void>) => void }) {
  let number = 0;
  let eventWait: Promise<void> | undefined;
  let probeWait: Promise<void> | undefined;
  let command = { action: 'select', serviceId: 'service-b', port: 80 };
  const loads: Record<string, number> = {};
  const handler = (r: RequestRecord): Reply | undefined | Promise<Reply | undefined> => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: chatModels() };
    if (r.path.endsWith('/services'))
      return {
        json: {
          services: ['a', 'b', 'c'].map(id => ({
            serviceId: `service-${id}`,
            name: `Tool ${id.toUpperCase()}`,
            enabled: id !== 'c',
            observedState: id === 'c' ? 'stopped' : 'ready',
            access: {
              hostname: `${id}.work.test`,
              ports: [80, 8080].map(port => ({ port, name: `web-${port}`, url: `http://${id}.work.test:${port}` })),
            },
          })),
        },
      };
    if (r.path === 'service-entries') {
      const target = JSON.parse(r.body),
        path = `/_desktop/asvc/${target.serviceId}/${target.port}/`;
      return {
        json: {
          ...target,
          entryId: `entry-${target.serviceId}-${target.port}`,
          origin: base,
          basePath: path,
          entryUrl: base + path,
          embed: 'allowed',
        },
      };
    }
    if (r.path.startsWith('service-entries/')) {
      if (probeWait) return probeWait.then(() => handler(r));
      return { json: { embed: 'allowed' } };
    }
    if (r.path.startsWith('/_desktop/asvc/')) {
      loads[r.path] = (loads[r.path] || 0) + 1;
      return {
        body: `<html><body data-document="${loads[r.path]}"><input aria-label="Application draft"><p>${r.path}</p></body></html>`,
        headers: { 'Content-Type': 'text/html' },
      };
    }
    if (r.path === 'works/work-1/runs' && r.method === 'POST') {
      const input = JSON.parse(r.body);
      number++;
      command = JSON.parse(input.prompt);
      return {
        json: {
          run: {
            workId: 'work-1',
            sessionId: 'session-1',
            runId: `asvc-${number}`,
            submissionKey: input.submissionKey,
            state: 1,
          },
        },
      };
    }
    if (r.path.endsWith('/events')) {
      if (eventWait) return eventWait.then(() => handler(r));
      const common = { workId: 'work-1', sessionId: 'session-1', runId: `asvc-${number}` };
      const result = { kind: 'piwork.service-view', version: 1, status: 'requested', ...command };
      const tool = {
        ...common,
        sequence: '1',
        kind: {
          $case: 'tool',
          tool: {
            toolName: `service_${command.action}`,
            toolCallId: 'view|call',
            phase: 'tool-end',
            isError: false,
            result: { kind: 'text', text: JSON.stringify(result), truncated: false, isError: false },
          },
        },
      };
      return {
        body:
          [
            tool,
            { ...tool, sequence: '2' },
            { ...common, sequence: '3', kind: { $case: 'state', state: { state: 4, finalText: 'View request generated.' } } },
          ]
            .map(value => JSON.stringify(value))
            .join('\n') + '\n',
      };
    }
    if (/\/runs\/asvc-/.test(r.path))
      return { json: { workId: 'work-1', sessionId: 'session-1', runId: `asvc-${number}`, state: 4 } };
  };
  const f = await fixture(t, handler);
  const send = async (action: string, serviceId: string, port = 80) => {
    await f.page.locator('#composer').fill(JSON.stringify({ action, serviceId, port }));
    await expect(button(f.page, 'send-message')).toBeEnabled();
    await button(f.page, 'send-message').click();
    await expect.poll(() => api(f.page, "return adapter.getWork('work-1')?.run?.status;")).toBe('succeeded');
  };
  const pause = (kind: 'events' | 'probe') => {
    let release!: () => void;
    const wait = new Promise<void>(done => {
      release = done;
    });
    if (kind === 'events') eventWait = wait;
    else probeWait = wait;
    const resume = () => {
      if (kind === 'events') eventWait = undefined;
      else probeWait = undefined;
      release();
    };
    t.after(async () => resume());
    return resume;
  };
  return { ...f, send, loads, handler, pause };
}

export {
  browser,
  base,
  server,
  type Reply,
  mtime1,
  mtime2,
  mtime3,
  fixture,
  api,
  button,
  fileDrag,
  dropListing,
  openFullscreenOptions,
  openResponseSettings,
  closeResponseSettings,
  expectThinkingEditable,
  chooseThinking,
  chooseModel,
  uiuxEvidence,
  chatWrites,
  listing,
  beginExpiredRun,
  brainCandidate,
  chatModel,
  chatModels,
  chatOptions,
  focusFixture,
  inspectedNamingWork,
  controlRun,
  controlRequest,
  controlFixture,
  degradedWork,
  webPort,
  noServiceControls,
  composerOutline,
  composerOutlineClipped,
  cFileRoot,
  cFilesReply,
  serviceViewFixture,
};
