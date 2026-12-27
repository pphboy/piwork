import { requiresNavigation } from './work-navigation.js';
import { chatReply, historyPage } from './work-chat.js';
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium, expect, type Locator, type Page } from "@playwright/test";
async function selectService(page: Page, id: string) {
  await page.getByRole('button', {name: /^Service: /}).click();
  await page.locator(`[role=option][data-action=select-service][data-id="${id}"]`).click();
}
const nativeCli = process.env.PIWORK_TEST_NATIVE_CLI || fileURLToPath(new URL("../../../../dist/go/piwork-cli", import.meta.url));
const workPackagePath = fileURLToPath(new URL("../../../../internal/workpackage/testdata/golden-native-pi-package.work", import.meta.url));
const WORK_PACKAGE_MIME = "application/vnd.piwork.work-package";
const FILE_ACCESS_PROFILE = "workspace-transfer-v1";
const FILE_ROOT_TEMPLATE = "/api/v1/works/{workId}/files/";
const FILE_LIMITS = {
  maxHeaderBytes: 32768, maxXmlBytes: 65536, maxXmlDepth: 32, maxProperties: 128,
  maxMetadataBytes: 16777216, maxDirectoryEntries: 10000, maxTreeEntries: 10000,
  maxFileBytes: 10737418240, maxTreeBytes: 10737418240, maxSegmentBytes: 255,
  maxPathBytes: 4096, maxPathDepth: 128, maxCoreRequests: 16, maxUserRequests: 8,
  maxWorkRequests: 4, maxWorkMutations: 1, connectTimeoutMs: 10000,
  helperTimeoutMs: 10000, idleTimeoutMs: 60000, requestTimeoutMs: 1800000,
  authorizationRecheckMs: 2000,
};
function spawnClient(args: string[], env: NodeJS.ProcessEnv) {
  return spawn(nativeCli, args, { env, cwd: tmpdir() });
}
async function saveTestCredential(path: string, value: Record<string, unknown>): Promise<void> {
  if (process.platform === 'win32') {
    const fixture = process.env.PIWORK_TEST_CREDENTIAL_FIXTURE;
    assert(fixture, 'required native credential fixture unavailable: build scripts/check-cli-credential-fixture.go');
    await new Promise<void>((resolve,reject)=>{
      const child=execFile(fixture,['--config',path],error=>error?reject(new Error('Native credential fixture failed')):resolve());
      child.stdin!.end(JSON.stringify(value));
    });
    return;
  }
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, JSON.stringify(value), { mode: 0o600 });
}
const browserLaunchOptions = process.env.PIWORK_TEST_BROWSER_BIN
  ? { headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN }
  : { headless: true, channel: "chromium" as const };

async function checkBrand(page: Page): Promise<void> {
  for (const width of [1440, 360]) {
    const narrow = width <= 760;
    const changed = await page.evaluate(() => matchMedia('(max-width: 760px)').matches) !== narrow;
    await page.setViewportSize({width, height:900});
    if (changed) await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
    const sidebar = page.locator('#desktop-sidebar-slot');
    if (await page.locator('#desktop-sidebar').evaluate(el => el.hasAttribute('inert'))) {
      await page.locator('#desktop-canvas [data-shell-toggle]').click();
    }
    const brand = page.locator('.desktop-sidebar-head').getByRole('link', { name: 'Piwork — Back to Works', exact: true });
    await expect(brand).toHaveText('Piwork');
    const allWorks = sidebar.locator('[data-action=filter-works][data-filter=all]');
    await expect(allWorks).toBeVisible();
    const toggle = page.locator('#desktop-sidebar [data-shell-toggle]');
    await toggle.focus();
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(allWorks).toBeFocused();
    assert.equal(await allWorks.evaluate(el=>getComputedStyle(el).outlineStyle), 'solid');
    await page.keyboard.press('Enter');
    await expect(allWorks).toHaveAttribute('aria-pressed', 'true');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), true);
  }
  await page.setViewportSize({width:1440,height:900});
}

test("browser connects without login and preserves Work checks without sending stored credentials", async () => {
  const workPackage = await readFile(workPackagePath);
  const workPackageDigest = createHash("sha256").update(workPackage).digest("hex");
  const createPayloads: Record<string, unknown>[] = [];
  let missingOperationReads = 0;
  let flakyOperationReads = 0;
  let importRequests = 0;
  const corePaths: string[] = [];
  const authorization: string[] = [];
  const core = createServer(async (request, response) => {
    corePaths.push(request.url ?? "");
    if (request.headers.authorization) authorization.push(request.headers.authorization);
    response.setHeader("content-type", "application/json");
    if (request.url === "/healthz") return response.end(JSON.stringify({status:"healthy"}));
    if (request.url === "/readyz") return response.end(JSON.stringify({status:"ready",state:"READY",ready:true}));
    if (request.url === "/api/v1/service-access") response.end(JSON.stringify({ version: 1, protocols: ["http", "ws"] }));
    else if (request.url === "/api/v1/file-access") response.end(JSON.stringify({ version: 1, protocol: "webdav",
      profile: FILE_ACCESS_PROFILE, rootTemplate: FILE_ROOT_TEMPLATE, limits: FILE_LIMITS, available: false, reason: "File helper unavailable" }));
    else if (request.url === "/api/v1/me") {
      response.end(JSON.stringify({ id: "browser-user", account: "owner", role: "admin" }));
    } else if (request.url === "/api/v1/works" && request.method === "GET")
      response.end(JSON.stringify({ works: [] }));
    else if (request.url === "/api/v1/works" && request.method === "POST") {
      const pieces: Buffer[] = []; for await (const piece of request) pieces.push(piece as Buffer);
      createPayloads.push(JSON.parse(Buffer.concat(pieces).toString()) as Record<string, unknown>);
      const name = createPayloads.at(-1)?.name;
      response.writeHead(202); response.end(JSON.stringify({ workId: "work-browser-create-1234",
        ...(name === "No ID Work" ? {} : { operationId: name === "Missing Operation" ? "operation-browser-missing-1234"
          : name === "Superseded Work" ? "operation-browser-superseded-1234"
            : name === "Flaky Work" ? "operation-browser-flaky-1234" : "operation-browser-create-1234" }) }));
    } else if (request.url === "/api/v1/work-packages" && request.method === "POST") {
      const pieces: Buffer[] = []; for await (const piece of request) pieces.push(piece as Buffer);
      assert.equal(request.headers["content-type"], WORK_PACKAGE_MIME);
      assert.deepEqual(Buffer.concat(pieces), workPackage);
      response.writeHead(201); response.end(JSON.stringify({ packageId: "package-browser-1234", digest: workPackageDigest,
        size: workPackage.length, expiresAt: "2099-01-01T00:00:00.000Z", bindingRequirements: { models: [], secrets: [] } }));
    } else if (request.url === "/api/v1/work-imports" && request.method === "POST") {
      importRequests++;
      const pieces: Buffer[] = []; for await (const piece of request) pieces.push(piece as Buffer);
      const input = JSON.parse(Buffer.concat(pieces).toString()) as { name?: string };
      if (input.name === "taken") { response.writeHead(409); response.end(JSON.stringify({ code: "WORK_NAME_CONFLICT", message: "That Work name is already in use" })); }
      else if (input.name === "denied") { response.writeHead(403); response.end(JSON.stringify({ code: "PERMISSION_DENIED", message: "Import permission denied" })); }
      else if (input.name === "requires-model") { response.writeHead(422); response.end(JSON.stringify({ code: "MODEL_BINDING_REQUIRED", message: "Model binding is required" })); }
      else {
        response.writeHead(202); response.end(JSON.stringify({ workId: "work-import-browser-1234", name: input.name ?? "golden",
        operationId: input.name === "expires-after-acceptance" ? "operation-expiring-import-1234" : "operation-import-browser-1234", correlationId: "correlation-import-browser-1234", reused: false })); }
    } else if (request.url === "/api/v1/operations/operation-expiring-import-1234")
      response.end(JSON.stringify({ operationId: "operation-expiring-import-1234", state: "succeeded", error: null }));
    else if (request.url === "/api/v1/operations/operation-import-browser-1234")
      response.end(JSON.stringify({ operationId: "operation-import-browser-1234", state: "succeeded", error: null }));
    else if (request.url === "/api/v1/works/work-import-browser-1234")
      response.end(JSON.stringify({ id: "work-import-browser-1234", name: "chosen", desiredState: "stopped", observedState: "stopped" }));
    else if (request.url === "/api/v1/works/work-import-browser-1234/start" && request.method === "POST") {
      response.writeHead(202); response.end(JSON.stringify({ workId: "work-import-browser-1234", operationId: "operation-import-start-browser-1234" }));
    } else if (request.url === "/api/v1/operations/operation-browser-create-1234")
      response.end(JSON.stringify({ operationId: "operation-browser-create-1234", state: "pending", error: null }));
    else if (request.url === "/api/v1/operations/operation-browser-missing-1234") {
      missingOperationReads++;
      response.writeHead(404); response.end(JSON.stringify({ code: "OPERATION_NOT_FOUND" }));
    }
    else if (request.url === "/api/v1/operations/operation-browser-superseded-1234")
      response.end(JSON.stringify({ operationId: "operation-browser-superseded-1234", state: "superseded", error: null }));
    else if (request.url === "/api/v1/operations/operation-browser-flaky-1234") {
      flakyOperationReads++;
      if (flakyOperationReads === 1) { response.writeHead(503); response.end(JSON.stringify({ code: "CORE_UNAVAILABLE" })); }
      else response.end(JSON.stringify({ operationId: "operation-browser-flaky-1234", state: "succeeded", error: null }));
    }
    else { response.writeHead(404); response.end("{}"); }
  });
  await new Promise<void>((done) => core.listen(0, "127.0.0.1", done));
  const address = core.address(); assert(address && typeof address !== "string");
  const directory = await mkdtemp(join(tmpdir(), "piwork-desktop-browser-"));
  const coreUrl = `http://127.0.0.1:${address.port}`;
  const config = join(directory, "credentials", "client.json");
  await saveTestCredential(config, { version: 1, coreUrl, token: "browser-private-core-token",
    expiresAt: "2099-01-01T00:00:00.000Z", user: { id: "browser-user", account: "owner", role: "admin" } });
  const listener = createServer();
  await new Promise<void>((done) => listener.listen(0, "127.0.0.1", done));
  const localAddress = listener.address(); assert(localAddress && typeof localAddress !== "string");
  const port = localAddress.port;
  await new Promise<void>((done) => listener.close(() => done()));
  const child = spawnClient(["--core", coreUrl, "desktop", "--port", String(port), "--no-open"],
    { ...process.env, PIWORK_CONFIG_PATH: config });
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const launchUrl = await new Promise<string>((done, fail) => {
      let stderr = "";
      child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
      child.stdout.on("data", (chunk: Buffer) => {
        const url = chunk.toString().match(/http:\/\/desktop\.localhost:\d+\//);
        if (url) done(url[0]);
      });
      child.once("exit", (code) => fail(new Error(`Desktop exited ${code}: ${stderr}`)));
      setTimeout(() => fail(new Error("Desktop did not start")), 4000).unref();
    });
    browser = await chromium.launch(browserLaunchOptions);
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(launchUrl);
    await page.locator('.works-page').waitFor();
    await checkBrand(page);
    await page.keyboard.press('Enter');
    await expect(page.locator('.works-page')).toBeVisible();
    assert.doesNotMatch(await page.locator('body').innerText(), /browser-private-core-token/);
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    const create = async (name: string) => { await page.getByRole('button', {name:'New Work',exact:true}).first().click(); await page.locator('#create-name').fill(name); await page.getByRole('button',{name:'Create Work',exact:true}).click(); };
    await create('Default Work');
    await page.getByRole('heading',{name:'Create Work',exact:true}).waitFor();
    assert.equal(createPayloads[0]?.name, 'Default Work'); assert.equal('skills' in createPayloads[0]!, false); assert.equal('packages' in createPayloads[0]!, false);
    await page.getByRole('button',{name:'Pause checking',exact:true}).click();
    const before = corePaths.filter(path => path === '/api/v1/operations/operation-browser-create-1234').length;
    await page.waitForTimeout(2300);
    assert.equal(corePaths.filter(path => path === '/api/v1/operations/operation-browser-create-1234').length, before);
    await page.locator('#task-inspector [data-action=close-task-inspector]').click();
    await create('Missing Operation');
    // Unknown server text stays a diagnostic beside the localized summary.
    await expect(page.locator('#task-inspector')).toContainText('Observation interrupted.');
    await expect(page.locator('#task-inspector')).toContainText('OPERATION_NOT_FOUND');
    await page.waitForTimeout(2400); assert.equal(missingOperationReads, 1, '404 operation was automatically polled again');
    await page.locator('#task-inspector [data-action=close-task-inspector]').click();
    await create('Superseded Work');
    await expect(page.locator('#task-inspector .phase-track')).toContainText('superseded');
    assert.equal(await page.getByRole('button',{name:'Pause checking',exact:true}).count(), 0);
    await page.locator('#task-inspector [data-action=close-task-inspector]').click();
    await page.getByRole('button',{name:'Import Work',exact:true}).first().click();
    await expect(page.getByRole('heading',{name:'Import Work',exact:true})).toBeVisible();
    await expect(page.locator('#modal.desktop-dialog-layout .desktop-dialog-body')).toBeVisible();
    await page.locator('#work-file-input').setInputFiles(workPackagePath);
    await page.getByText('Package format and contents verified locally.',{exact:true}).waitFor().catch(async error => { throw new Error(`${error}\nLocal inspection view: ${await page.locator('#modal').innerText()}`); });
    assert.equal(importRequests, 0, 'inspection submitted import without consent');
    await page.getByRole('button',{name:'Close dialog'}).click();
    await create('No ID Work');
    await page.getByText('The acceptance response has no Operation ID. Check the original task status.',{exact:true}).waitFor();
    assert.equal(createPayloads.filter(p => p.name === 'No ID Work').length, 1);
    await page.getByRole('button',{name:'Close dialog'}).click();
    const beforeUnknownRetry = createPayloads.length;
    await page.getByRole('button', {name:'New Work',exact:true}).first().click();
    await expect(page.locator('#modal.desktop-dialog-layout')).toBeVisible();
    await page.locator('#create-name').fill('Another name cannot bypass the unknown Create');
    await expect(page.getByRole('button',{name:'Create Work',exact:true})).toBeDisabled();
    await page.locator('#create-name').press('Enter');
    assert.equal(createPayloads.length, beforeUnknownRetry, 'an unknown Create must prevent another POST across names');
    await page.getByRole('button',{name:'Close dialog'}).click();
    await page.locator('[data-action=account]').click();
    await expect(page.locator('#modal [data-action=sign-out]')).toHaveCount(0);
    assert.equal(createPayloads.length, beforeUnknownRetry, 'unknown Create remained blocked through dismissal');
    assert.deepEqual(authorization, []);
    assert.equal(corePaths.some(path => ['/api/v1/login', '/api/v1/logout'].includes(path)), false);
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  } finally {
    await browser?.close();
    if (child.exitCode === null) { const exited = new Promise<void>((done) => child.once("exit", () => done())); child.kill("SIGINT"); await exited; }
    await new Promise<void>((done) => core.close(() => done()));
    await rm(directory, { recursive: true, force: true });
  }
});

test("browser Work lifecycle keeps stopped failures out of Retry and preserves Delete Operation", async () => {
  const workId = "work-lifecycle-12345678";
  const workPackage = await readFile(workPackagePath);
  const workPackageDigest = createHash("sha256").update(workPackage).digest("hex");
  const work = { id: workId, name: "Lifecycle Work", desiredState: "stopped", observedState: "stopped", controlVersion: 1 };
  const longWork = { id: "work-long-name-12345678", name: "A very long Work name that should wrap cleanly across lines without hiding its current state or actions in a narrow browser window", desiredState: "running", observedState: "ready" };
  let deleted = false;
  let showLong = false;
  const submitted: string[] = [];
  let exportCalls = 0;
  let snapshotDownloads = 0;
  const core = createServer(async (request, response) => {
    response.setHeader("content-type", "application/json");
    if (request.url === "/healthz") return response.end(JSON.stringify({status:"healthy"}));
    if (request.url === "/readyz") return response.end(JSON.stringify({status:"ready",state:"READY",ready:true}));
    if (request.url === "/api/v1/me") return response.end(JSON.stringify({ id: "owner", account: "owner", role: "user" }));
    if (request.url === "/api/v1/works") return response.end(JSON.stringify({ works: deleted ? showLong ? [longWork] : [] : [work] }));
    if (request.url === `/api/v1/works/${workId}`) return response.end(JSON.stringify(work));
    if (request.url === `/api/v1/works/${workId}/exports` && request.method === "POST") {
      exportCalls++;
      if (exportCalls === 1) { response.writeHead(409); return response.end(JSON.stringify({ code: "WORK_BUSY", message: "Snapshot lock is held by a writer" })); }
      response.writeHead(202); return response.end(JSON.stringify({ workId, operationId: "operation-export-browser-1234", snapshotId: "snapshot-export-browser-1234" }));
    }
    if (request.url === "/api/v1/operations/operation-export-browser-1234")
      return response.end(JSON.stringify({ operationId: "operation-export-browser-1234", workId, state: "succeeded", result: { snapshotId: "snapshot-export-browser-1234" }, error: null }));
    if (request.url === "/api/v1/work-snapshots/snapshot-export-browser-1234")
      return response.end(JSON.stringify({ workId, snapshotId: "snapshot-export-browser-1234", operationId: "operation-export-browser-1234",
        state: "succeeded", digest: workPackageDigest, size: workPackage.length, expiresAt: "2099-01-01T00:00:00Z", error: null }));
    if (request.url === "/api/v1/work-snapshots/snapshot-export-browser-1234/content") {
      snapshotDownloads++;
      response.writeHead(200, { "content-type": WORK_PACKAGE_MIME, "content-length": workPackage.length, "x-piwork-sha256": workPackageDigest });
      return response.end(workPackage);
    }
    if (request.url === "/api/v1/work-snapshots/expired-snapshot-1234") {
      response.writeHead(410); return response.end(JSON.stringify({ code: "SNAPSHOT_EXPIRED", message: "Snapshot expired" }));
    }
    if (request.url === "/api/v1/work-snapshots/bad-snapshot-1234")
      return response.end(JSON.stringify({ workId, snapshotId: "bad-snapshot-1234", operationId: "operation-export-browser-1234",
        state: "succeeded", digest: workPackageDigest, size: workPackage.length, expiresAt: "2099-01-01T00:00:00Z", error: null }));
    if (request.url === "/api/v1/work-snapshots/bad-snapshot-1234/content") {
      const bad = Buffer.from(workPackage); bad[bad.length - 1] = bad[bad.length - 1]! ^ 1;
      response.writeHead(200, { "content-type": WORK_PACKAGE_MIME, "content-length": bad.length, "x-piwork-sha256": workPackageDigest });
      return response.end(bad);
    }
    if (request.url === "/api/v1/work-snapshots/full-snapshot-1234")
      return response.end(JSON.stringify({ workId, snapshotId: "full-snapshot-1234", operationId: "operation-export-browser-1234",
        state: "succeeded", digest: workPackageDigest, size: 6 * 1024 ** 3, expiresAt: "2099-01-01T00:00:00Z", error: null }));
    if (request.url === `/api/v1/works/${workId}/start` && request.method === "POST") {
      submitted.push("start"); work.controlVersion++; work.desiredState = "running"; work.observedState = "starting";
      response.writeHead(202); return response.end(JSON.stringify({ workId, operationId: "start-superseded-1234" }));
    }
    if (request.url === `/api/v1/works/${workId}/stop` && request.method === "POST") {
      submitted.push("stop"); work.controlVersion++; work.desiredState = "stopped"; work.observedState = "failed";
      response.writeHead(202); return response.end(JSON.stringify({ workId, operationId: "stop-failed-1234" }));
    }
    if (request.url === `/api/v1/works/${workId}/delete` && request.method === "POST") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      assert.equal("purgeData" in (JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>), false);
      submitted.push("delete"); work.controlVersion++; deleted = true;
      response.writeHead(202); return response.end(JSON.stringify({ workId, operationId: "delete-succeeded-1234" }));
    }
    if (request.url === "/api/v1/operations/stop-failed-1234")
      return response.end(JSON.stringify({ operationId: "stop-failed-1234", workId, state: "failed", error: { message: "Stop failed" } }));
    if (request.url === "/api/v1/operations/start-superseded-1234")
      return response.end(JSON.stringify({ operationId: "start-superseded-1234", state: submitted.includes("stop") ? "superseded" : "pending", error: null }));
    if (request.url === "/api/v1/operations/delete-succeeded-1234")
      return response.end(JSON.stringify({ operationId: "delete-succeeded-1234", state: "succeeded", error: null }));
    if (request.method === "POST" && request.url?.startsWith(`/api/v1/works/${workId}/`)) submitted.push(request.url.slice(request.url.lastIndexOf("/") + 1));
    response.writeHead(404); response.end("{}");
  });
  await new Promise<void>((done) => core.listen(0, "127.0.0.1", done));
  const address = core.address(); assert(address && typeof address !== "string");
  const coreUrl = `http://127.0.0.1:${address.port}`;
  const directory = await mkdtemp(join(tmpdir(), "piwork-desktop-lifecycle-"));
  await saveTestCredential(join(directory, "credentials", "client.json"), { version: 1, coreUrl, token: "lifecycle-token",
    expiresAt: "2099-01-01T00:00:00Z", user: { id: "owner", account: "owner", role: "user" } });
  const listener = createServer();
  await new Promise<void>((done) => listener.listen(0, "127.0.0.1", done));
  const local = listener.address(); assert(local && typeof local !== "string");
  const port = local.port;
  await new Promise<void>((done) => listener.close(() => done()));
  const child = spawnClient(["--core", coreUrl, "desktop", "--port", String(port), "--no-open"],
    { ...process.env, PIWORK_CONFIG_PATH: join(directory, "credentials", "client.json") });
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const launchUrl = await new Promise<string>((done, fail) => {
      child.stdout.on("data", (chunk: Buffer) => { const match = chunk.toString().match(/http:\/\/desktop\.localhost:\d+\//);
        if (match) done(match[0]); });
      child.once("exit", (code) => fail(new Error(`Desktop exited ${code}`)));
      setTimeout(() => fail(new Error("Desktop did not start")), 4000).unref();
    });
    browser = await chromium.launch(browserLaunchOptions);
    const page = await browser.newPage();
    await page.goto(launchUrl);
    await page.locator('.works-page').waitFor();
    const row = page.locator('.work-row').filter({ hasText: 'Lifecycle Work' });
    const rowTrigger = row.locator('[data-action=work-menu]');
    await rowTrigger.focus();
    await page.keyboard.press('Enter');
    const rowMenu = page.locator('[role=menu][data-menu-scope=work-row]');
    await expect(rowMenu).toBeVisible();
    await expect(rowMenu.locator('[data-action=work-info]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(rowTrigger).toBeFocused();
    await page.keyboard.press('Enter');
    await rowMenu.locator('[data-action=work-info]').click();
    const rowInfo = page.locator('.work-inspector');
    await expect(rowInfo).toBeVisible();
    await expect(rowInfo.locator('.work-info-name')).toHaveText('Lifecycle Work');
    await expect(rowInfo.locator('details')).toHaveCount(0);
    const rowHistory = rowInfo.getByRole('button', { name: 'Operation history', exact: true });
    await expect(rowHistory).toHaveAttribute('data-id', workId);
    await expect(rowInfo.locator('.work-info-actions [data-action=find-previous-export]')).toBeVisible();
    await expect(rowInfo.locator('.work-info-actions [data-action=find-work-task]')).toBeVisible();
    await expect(rowInfo.locator('[data-action=find-previous-export]')).toHaveAttribute('data-id', workId);
    await expect(rowInfo.locator('[data-action=find-work-task]')).toHaveAttribute('data-id', workId);
    await expect(rowInfo.locator('.work-inspector-properties code').first()).toHaveText(workId);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const directoryUrl = page.url();
    await rowInfo.locator(`[data-action=copy][data-copy="${workId}"]`).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(workId);
    assert.equal(page.url(), directoryUrl, 'copying the ID must not navigate');
    await rowHistory.click();
    const taskInspector = page.locator('#task-inspector');
    await expect(taskInspector.getByRole('heading', { name: 'Operation history', exact: true })).toBeVisible();
    await expect(taskInspector.locator('.operation-history-work')).toHaveText('Lifecycle Work');
    await expect(page.locator('#modal')).toHaveCount(0);
    await taskInspector.locator('[data-action=close-task-inspector]').click();
    await expect(rowHistory).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(rowTrigger).toBeFocused();
    await page.locator('[data-action=open-work]').filter({hasText:'Lifecycle Work'}).click();
    await page.getByRole('heading', {name: 'Lifecycle Work', exact: true}).waitFor();
    await page.getByRole('button',{name:'Start Work',exact:true}).first().click();
    // The accepted task shows in the Work header's status slot; its original
    // Operation details and read-only check are on demand from the Work menu.
    await expect(page.locator('.object-control-state')).toContainText('Start Work');
    await expect(page.locator('.object-control-progress')).toHaveCount(0);
    const headerTrigger = page.getByRole('button',{name:'Work options'});
    await headerTrigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[role=menu][data-menu-scope=work-header]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(headerTrigger).toBeFocused();
    await headerTrigger.click();
    await page.locator('[role=menu] [data-action=work-current-tasks]').click();
    await page.locator('#task-inspector [data-action=operation]').first().click();
    await expect(page.locator('#task-inspector .phase-track')).toContainText('pending');
    await page.locator('#task-inspector [data-action=close-task-inspector]').click();
    await page.getByRole('button',{name:'Work options'}).click();
    await page.locator('[role=menu] [data-action=export]').click();
    assert.equal(exportCalls, 0, 'running Work export submitted implicitly');
    const stopDialog = page.locator('#modal[role=alertdialog]');
    await expect(stopDialog).toBeVisible();
    await expect(stopDialog.locator('[data-action=confirm-stop]')).toHaveAttribute('data-id', workId);
    await page.mouse.click(2, 2);
    await expect(stopDialog).toBeVisible();
    assert.deepEqual(submitted, ['start'], 'outside click must not submit Stop');
    assert.equal(exportCalls, 0);
    await stopDialog.getByRole('button',{name:'Cancel',exact:true}).click();
    await expect(stopDialog).toHaveCount(0);
    assert.deepEqual(submitted, ['start'], 'cancel must not submit Stop');
    assert.equal(exportCalls, 0, 'cancel must not start Export');
    await expect.poll(() => page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && el !== document.body && el.isConnected && !!el.getClientRects().length && !el.closest('[inert]') && !(el as HTMLButtonElement).disabled;
    })).toBe(true);
    await headerTrigger.click();
    await page.locator('[role=menu] [data-action=export]').click();
    await expect(stopDialog).toBeVisible();
    await expect(stopDialog.locator('[data-action=confirm-stop]')).toHaveAttribute('data-id', workId);
    await expect(stopDialog.getByRole('button',{name:'Stop and export',exact:true})).toBeEnabled();
    assert.deepEqual(submitted, ['start'], 'reopening must not retain a submitted Stop');
    assert.equal(exportCalls, 0);
    await stopDialog.getByRole('button',{name:'Stop and export',exact:true}).click();
    await expect(page.locator('#task-inspector')).toContainText('Stop failed');
    await expect(page.locator('#task-inspector .export-snapshot')).toHaveCount(0);
    await page.locator('#task-inspector [data-action=close-task-inspector]').click();
    await page.getByRole('button',{name:'Work options'}).click();
    await page.locator('[role=menu] [data-action=work-info]').click();
    const headerInfo = page.locator('.work-inspector');
    await expect(headerInfo).toBeVisible();
    await expect(headerInfo.locator('details')).toHaveCount(0);
    await expect(headerInfo.getByRole('button', { name: 'Operation history', exact: true })).toHaveAttribute('data-id', workId);
    await expect(headerInfo.locator('.work-info-actions [data-action=show-export-progress]')).toHaveAttribute('data-work-id', workId);
    await expect(headerInfo.locator('.work-info-actions [data-action=find-previous-export]')).toBeVisible();
    await expect(headerInfo.locator('.work-info-actions [data-action=find-work-task]')).toBeVisible();
    await expect(headerInfo.locator('[data-action=find-previous-export]')).toHaveAttribute('data-id', workId);
    await expect(headerInfo.locator('.work-inspector-properties code').first()).toHaveText(workId);
    await page.keyboard.press('Escape');
    await expect(headerTrigger).toBeFocused();
    await headerTrigger.click();
    await page.locator('[role=menu] [data-action=work-info]').click();
    await page.locator('.work-inspector [data-action=find-previous-export]').click();
    const originalStop = page.locator('#task-inspector [data-action="operation"][data-id="stop-failed-1234"]');
    await expect(originalStop).toBeVisible();
    assert.equal(exportCalls, 0, 'failed original Stop must never advance to Export');
    assert.equal(snapshotDownloads, 0, 'failed original Stop must never download a snapshot');
    await originalStop.click();
    await expect(page.locator('#task-inspector .phase-track')).toContainText('failed');
    await expect(page.locator('#task-inspector')).toContainText('Stop failed');
    await taskInspector.locator('.operation-technical > summary').click();
    await expect(taskInspector.locator('.operation-technical')).toContainText('stop-failed-1234');
    await page.locator('#task-inspector [data-action=close-task-inspector]').click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button',{name:'Retry Work',exact:true}).count(), 0, 'failed Stop offered a Start retry');
    assert.deepEqual(submitted, ['start','stop']);
    await page.getByRole('button',{name:'Work options'}).click();
    await page.locator('[role=menu] [data-action=delete-work]').click();
    const deleteDialog = page.locator('#modal');
    await expect(deleteDialog).toHaveClass(/desktop-dialog-layout/);
    await expect(deleteDialog.locator('.desktop-dialog-header')).toBeVisible();
    await expect(deleteDialog.locator('.desktop-dialog-footer [data-action=confirm-delete]')).toBeDisabled();
    const headerHeight = await deleteDialog.locator('.desktop-dialog-header').evaluate(el => el.getBoundingClientRect().height);
    assert.equal(headerHeight, 44);
    await page.locator('#delete-confirm').check();
    await page.getByRole('button',{name:'Delete Work',exact:true}).last().click();
    await expect(page.locator('#task-inspector .phase-track')).toContainText('succeeded');
    assert.deepEqual(submitted, ['start','stop','delete']);
    await page.locator('#task-inspector [data-action=close-task-inspector]').click();
    if (await page.locator('[data-action=back-works]').count()) await page.locator('[data-action=back-works]').click();
    // A task whose Work left the list lives behind the Works header entry.
    await page.locator('[data-action="works-tasks"]').click();
    const deletedTask = page.locator('.recovery-task[data-operation-id="delete-succeeded-1234"]');
    await expect(deletedTask).toBeVisible(); await deletedTask.locator('[data-action="operation"]').click();
    await page.locator('.operation-technical > summary').click();
    await expect(page.locator('.operation-technical')).toContainText('delete-succeeded-1234');
    assert.equal(exportCalls, 0);
  } finally {
    await browser?.close();
    if (child.exitCode === null) { const exited = new Promise<void>((done) => child.once("exit", () => done())); child.kill("SIGINT"); await exited; }
    await new Promise<void>((done) => core.close(() => done()));
    await rm(directory, { recursive: true, force: true });
  }
});

test("browser Work List keeps the header menu slot, aligned list columns and scoped menus", async () => {
  const ready = { id: "work-8a1f2c34-52d9-43ed-ac31-7cefa84cbe38", name: "Customer feedback archive with a deliberately long display name that must truncate inside a compact card", desiredState: "running", observedState: "ready", controlVersion: 1, updatedAt: "2026-01-01T00:00:00Z" };
  const stopped = { id: "work-2b3275e8-5c34-4a17-b307-4cee89b48f47", name: "Archive", desiredState: "stopped", observedState: "stopped", controlVersion: 2, updatedAt: "2026-01-01T00:00:00Z" };
  const checking = { id: "work-c3f47622-caa4-49c6-b942-8f4f80d771c2", name: "Status review", desiredState: "running", observedState: "unknown", controlVersion: 3, updatedAt: "2026-01-01T00:00:00Z" };
  const failed = { id: "work-d4a424e2-fa45-4333-a851-d753222b4ff0", name: "Runtime recovery", desiredState: "running", observedState: "failed", controlVersion: 4, updatedAt: "2026-01-01T00:00:00Z", lastError: { message: "Runtime failed to start" } };
  const works = [ready, stopped, checking, failed];
  const mutations: { method: string; path: string }[] = [];
  const operationWork = new Map<string, string>();
  const core = createServer(async (request, response) => {
    const path = request.url ?? "";
    const method = request.method ?? "GET";
    if (!["GET", "HEAD"].includes(method)) mutations.push({ method, path });
    response.setHeader("content-type", "application/json");
    if (path === "/healthz") return response.end(JSON.stringify({ status: "healthy" }));
    if (path === "/readyz") return response.end(JSON.stringify({ status: "ready", state: "READY", ready: true }));
    if (path === "/api/v1/me") return response.end(JSON.stringify({ id: "owner", account: "owner", role: "user" }));
    if (path === "/api/v1/works" && method === "GET") return response.end(JSON.stringify({ works }));
    if (method === "POST") {
      const lifecycle = path.match(/^\/api\/v1\/works\/([^/]+)\/(start|retry|stop)$/);
      if (!lifecycle) {
        response.writeHead(405);
        return response.end(JSON.stringify({ code: "METHOD_NOT_ALLOWED" }));
      }
      const id = decodeURIComponent(lifecycle[1]!);
      if (!works.some(work => work.id === id)) {
        response.writeHead(404);
        return response.end("{}");
      }
      const action = lifecycle[2]!;
      const operationId = `operation-${action}-${id.slice(-8)}`;
      operationWork.set(operationId, id);
      response.writeHead(202);
      return response.end(JSON.stringify({ workId: id, operationId }));
    }
    if (path.startsWith("/api/v1/operations/")) {
      const operationId = path.split("/").at(-1)!;
      return response.end(JSON.stringify({ operationId, workId: operationWork.get(operationId) ?? "", state: "pending", error: null }));
    }
    if (/^\/api\/v1\/works\/[^/]+$/.test(path) && method === "GET") {
      const id = decodeURIComponent(path.split("/").at(-1)!);
      const work = works.find(value => value.id === id);
      if (work) return response.end(JSON.stringify(work));
    }
    response.writeHead(404);
    response.end("{}");
  });
  await new Promise<void>((done) => core.listen(0, "127.0.0.1", done));
  const address = core.address(); assert(address && typeof address !== "string");
  const coreUrl = `http://127.0.0.1:${address.port}`;
  const directory = await mkdtemp(join(tmpdir(), "piwork-desktop-work-list-"));
  await saveTestCredential(join(directory, "credentials", "client.json"), { version: 1, coreUrl, token: "work-list-token",
    expiresAt: "2099-01-01T00:00:00Z", user: { id: "owner", account: "owner", role: "user" } });
  const listener = createServer();
  await new Promise<void>((done) => listener.listen(0, "127.0.0.1", done));
  const local = listener.address(); assert(local && typeof local !== "string");
  const port = local.port;
  await new Promise<void>((done) => listener.close(() => done()));
  const child = spawnClient(["--core", coreUrl, "desktop", "--port", String(port), "--no-open"],
    { ...process.env, PIWORK_CONFIG_PATH: join(directory, "credentials", "client.json") });
  const screenshotDirectory = fileURLToPath(new URL("../../../../dist/work-list-layout/", import.meta.url));
  await mkdir(screenshotDirectory, { recursive: true });
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const launchUrl = await new Promise<string>((done, fail) => {
      let stderr = "";
      child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
      child.stdout.on("data", (chunk: Buffer) => {
        const match = chunk.toString().match(/http:\/\/desktop\.localhost:\d+\//);
        if (match) done(match[0]);
      });
      child.once("exit", (code) => fail(new Error(`Desktop exited ${code}: ${stderr}`)));
      setTimeout(() => fail(new Error("Desktop did not start")), 4000).unref();
    });
    browser = await chromium.launch(browserLaunchOptions);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(launchUrl);
    await page.locator(".works-page").waitFor();
    const rows = page.locator(".work-row");
    await expect(rows).toHaveCount(4);
    const row = (id: string) => page.locator(`.work-row:has([data-work-command="row"][data-work-id="${id}"])`);
    const menuFor = (id: string) => page.locator(`[role="menu"][data-menu-scope="work-row"][data-menu-work="${id}"]`);
    // The directory renders icon-only controls; the accessible name is what stays stable.
    const expected: Record<string, { status: string; action: string; command: string; href?: string; canStop: boolean }> = {
      [ready.id]: { status: "Ready", action: "Open Work", command: "open-work", href: `#/work/${encodeURIComponent(ready.id)}`, canStop: true },
      [stopped.id]: { status: "Stopped", action: "Start Work", command: "start-work", canStop: false },
      [checking.id]: { status: "Work status not confirmed", action: "Check status", command: "check-work", canStop: false },
      [failed.id]: { status: "Failed", action: "Retry Work", command: "start-work", canStop: false },
    };
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(rows).toHaveCount(4);
        for (const work of works) {
          const item = row(work.id);
          await expect(item.locator('.work-row-id code')).toHaveText(work.id);
          await expect(item.locator('.work-status')).toContainText(expected[work.id]!.status);
          const action = item.getByRole(expected[work.id]!.href ? 'link' : 'button', { name: expected[work.id]!.action, exact: true });
          await expect(action).toHaveAttribute('data-action', expected[work.id]!.command);
          await expect(action).toHaveAttribute('data-id', work.id);
          if (expected[work.id]!.href) await expect(action).toHaveAttribute('href', expected[work.id]!.href!);
        }
        await expect(page.locator('[data-action="new-work"]')).toHaveCount(1);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        await page.screenshot({ path: join(screenshotDirectory, `works-${width}-${scheme}.png`), fullPage: true });
      }
    }
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1440, height: 900 });
    const openMenu = async (id: string) => {
      const trigger = row(id).locator('[data-action="work-menu"]');
      await trigger.focus();
      await page.keyboard.press("Enter");
      const menu = menuFor(id);
      await expect(menu).toBeVisible();
      const targets = await menu.locator('[role="menuitem"]').evaluateAll(items => items.map(item => item.getAttribute("data-id")));
      assert.ok(targets.length > 0 && targets.every(target => target === id), `menu commands crossed Work scope: ${JSON.stringify(targets)}`);
      return { trigger, menu };
    };
    const closeMenu = async (trigger: Locator, menu: Locator, context: string) => {
      const url = page.url();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      assert.equal(page.url(), url, `${context}: closing the menu navigated`);
      assert.equal(mutations.length, 0, `${context}: menu open/close wrote to Core`);
    };
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const id of [ready.id, stopped.id]) {
        const { trigger, menu } = await openMenu(id);
        await expect(menu.locator('[data-action="work-info"]')).toBeVisible();
        assert.equal(await menu.locator('[data-action="stop-work"]').count(), expected[id]!.canStop ? 1 : 0);
        await closeMenu(trigger, menu, `${width}`);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(row(checking.id).getByRole("button", { name: "Check status", exact: true })).toBeVisible();
    const searchUrl = page.url();
    await page.locator("#search").fill("Runtime recovery");
    await page.locator('[data-action="filter-works"][data-filter="Failed"]').click();
    await expect(rows).toHaveCount(1);
    await expect(row(failed.id)).toBeVisible();
    const { trigger, menu } = await openMenu(failed.id);
    assert.deepEqual(await menu.locator('[role="menuitem"]').evaluateAll(items => items.map(item => item.getAttribute("data-action"))),
      ["settings", "work-info", "export", "delete-work"]);
    await closeMenu(trigger, menu, "filtered search");
    await page.locator('[data-action="filter-works"][data-filter="all"]').click();
    await expect(page.locator('#search')).toHaveValue('Runtime recovery');
    assert.equal(mutations.length, 0, "search or filtering wrote to Core");
    assert.equal(page.url(), searchUrl, "search or filtering navigated");
    await page.locator("#search").fill("");
    await expect(rows).toHaveCount(4);
    await page.setViewportSize({ width: 390, height: 900 });
    await row(stopped.id).getByRole("button", { name: "Start Work", exact: true }).click();
    await expect.poll(() => mutations.filter(value => value.path === `/api/v1/works/${stopped.id}/start`).length).toBe(1);
    assert.equal(page.url().includes("#/work/"), false, "Start Work navigated to the Work");
    await expect(page.locator(".works-page")).toBeVisible();
    await row(failed.id).getByRole("button", { name: "Retry Work", exact: true }).click();
    await expect.poll(() => mutations.filter(value => value.path === `/api/v1/works/${failed.id}/retry`).length).toBe(1);
    assert.equal(page.url().includes("#/work/"), false, "Retry Work navigated to the Work");
    await expect(page.locator(".works-page")).toBeVisible();
    assert.deepEqual(mutations.map(value => value.path), [
      `/api/v1/works/${stopped.id}/start`,
      `/api/v1/works/${failed.id}/retry`,
    ]);
    // Open Work stays a real link to the original Work and never runs a lifecycle action.
    const openQuick = page.locator(`.work-row:has([data-work-command="row"][data-work-id="${ready.id}"]) [data-action="open-work"].work-open`);
    await expect(openQuick).toHaveAttribute("href", `#/work/${encodeURIComponent(ready.id)}`);
    await expect(openQuick).toHaveAttribute("aria-label", "Open Work");
    await openQuick.click();
    await expect.poll(() => page.url()).toContain(`#/work/${encodeURIComponent(ready.id)}`);
    assert.deepEqual(mutations.map(value => value.path), [
      `/api/v1/works/${stopped.id}/start`,
      `/api/v1/works/${failed.id}/retry`,
    ], "Open Work ran a lifecycle action");
  } finally {
    await browser?.close();
    if (child.exitCode === null) { const exited = new Promise<void>((done) => child.once("exit", () => done())); child.kill("SIGINT"); await exited; }
    await new Promise<void>((done) => core.close(() => done()));
    await rm(directory, { recursive: true, force: true });
  }
});

test("browser opens a running Work Service in an iframe and a separate local tab", requiresNavigation('Works'), async () => {
  const workId = "work-12345678-1234-1234-1234-123456789012";
  const hostname = "notes.w-a1b2c3d4.work";
  const serviceId = "notes";
  const serviceRecord = "service-record-42";
  const boardHostname = "boards.w-a1b2c3d4.work";
  const blockedHostname = "blocked.w-a1b2c3d4.work";
  const upstream: string[] = [];
  let appLoginRequests = 0;
  let appRootLoads = 0;
  const service = { workId, serviceId, name: "Notes", enabled: true, observedState: "ready", desiredRevision: 1,
    appliedRevision: 1, lastError: null, endpoints: [], createdAt: "2026-01-01T00:00:00Z",
    access: { hostname, defaultUrl: `http://${hostname}/`, defaultPortName: "web", status: "available",
      ports: [{ name: "alternate", port: 8080, url: `http://${hostname}:8080/` },
        { name: "web", port: 80, url: `http://${hostname}:80/` }] } };
  const board = { ...service, serviceId: "boards", name: "Boards", access: { hostname: boardHostname,
    defaultUrl: `http://${boardHostname}/`, defaultPortName: "web", status: "available",
    ports: [{ name: "web", port: 80, url: `http://${boardHostname}/` }] } };
  const blocked = { ...service, serviceId: "blocked", name: "Blocked", access: { hostname: blockedHostname,
    defaultUrl: `http://${blockedHostname}/`, defaultPortName: "web", status: "available",
    ports: [{ name: "web", port: 80, url: `http://${blockedHostname}/` }] } };
  const worker = { ...service, serviceId: "worker", name: "Worker", enabled: false, observedState: "failed",
    access: { hostname: "worker.w-a1b2c3d4.work", defaultUrl: null, defaultPortName: null,
      status: "no-default-port", ports: [] as { name: string; port: number; url: string }[] } };
  const work = { id: workId, name: "笔记工作", desiredState: "running", observedState: "ready",
    updatedAt: "2026-01-01T00:00:00Z" };
  let workspaceText = "\ufeffhello\r\n";
  let rejectNextNoteSave = false;
  let disconnectNextNoteSave = false;
  let notePutCalls = 0;
  const actionFiles = new Map<string, string>([["ops.txt", "ops"], ["partial.txt", "partial"]]);
  let folderCreated = false;
  let copyMutations = 0;
  let uploadedPackage = false;
  let installedUploadId = "";
  const packageSources: Record<string, unknown>[] = [];
  const packageActions: string[] = [];
  let packageRemoved = false;
  const installedPackage = { name: "@example/tools", desired: { version: "1.0.0", enabled: true },
    active: { version: "0.9.0", enabled: true }, runtime: { availability: "available", loaded: true }, pendingApply: true };
  const desiredConfiguration: Record<string, unknown> = { agentImage: { catalogId: "runtime-image-00000001" },
    modelRef: "runtime-model-00000001", skills: [], packages: [], agentsMd: "Saved instructions",
    mcpServers: [], resources: { memoryBytes: 1_073_741_824, cpuShares: 1024 }, tools: { allowed: [], denied: [] } };
  let activeConfiguration: Record<string, unknown> = { ...desiredConfiguration, agentsMd: "Active instructions" };
  let settingsPendingApply = false;
  const settingsWrites: { path: string; body: Record<string, unknown> }[] = [];
  let applyAttempts = 0;
  let releaseFailedApply!: () => void;
  const failedApplyReleased = new Promise<void>((done) => { releaseFailedApply = done; });
  let runSubmissions = 0;
  let runEventReads = 0;
  let runStateReads = 0;
  let runCancelRequests = 0;
  let finalRunResolved = false;
  let releaseFinalRun!: () => void;
  const finalRunReleased = new Promise<void>((done) => { releaseFinalRun = () => { finalRunResolved = true; done(); }; });
  let sessionFetches = 0;
  let sessionCreates = 0;
  let submittedPrompt = "";
  const textFrame = (delta: string) => ({ delta, byteOffset: 0, totalBytes: Buffer.byteLength(delta), complete: true });
  let runAnswer = "";
  const inspectorRequest = { requestId: 'request-second', goal: 'Inspect second page',
    source: { kind: 'service', serviceName: 'Notes' }, state: 'succeeded', disposition: 'live',
    updatedAt: '2026-10-28T00:00:00Z', runIds: [], result: 'Synthetic result' };
  const sessions = [{ sessionId: "session-12345678", title: "Analyze notes" }];
  let servicesAvailable = true;
  let workerRemoved = false;
  const workerActions: string[] = [];
  const boardActions: string[] = [];
  const upgradedSockets = new Set<import("node:stream").Duplex>();
  const coreRoot = `/api/v1/works/${workId}/files/`;
  let coreSessionRevoked = false;
  const core = createServer(async (request, response) => {
    if (request.url === "/healthz") return response.end(JSON.stringify({status:"healthy"}));
    if (request.url === "/readyz") return response.end(JSON.stringify({status:"ready",state:"READY",ready:true}));
    if (request.url === "/api/v1/me") {
      const secondUser = request.headers.authorization === "Bearer second-user-secret";
      if (coreSessionRevoked && !secondUser) { response.writeHead(401); return response.end(JSON.stringify({ code: "UNAUTHENTICATED", message: "Session revoked" })); }
      return response.end(JSON.stringify({ id: secondUser ? "second-user" : "owner",
        account: secondUser ? "second-user" : "owner", role: "user" }));
    }
    if (request.url === "/api/v1/login") return response.end(JSON.stringify({ token: "second-user-secret",
      expiresAt: "2099-01-01T00:00:00Z", user: { id: "second-user", account: "second-user", role: "user" } }));
    if (request.url === "/api/v1/logout") return response.end("{}");
    if (request.url === "/api/v1/works") return response.end(JSON.stringify({ works: [work] }));
    if (request.url === `/api/v1/works/${workId}`) return response.end(JSON.stringify(work));
    if (request.url === `/api/v1/works/${workId}/services`) return response.end(JSON.stringify({ services: servicesAvailable
      ? workerRemoved ? [service, board, blocked] : [service, board, blocked, worker] : [] }));
    if (request.url === `/api/v1/works/${workId}/services/${serviceId}`) return response.end(JSON.stringify(service));
    if (request.url === `/api/v1/works/${workId}/services/${serviceId}/logs?tailLines=100`)
      return response.end(JSON.stringify({ serviceId, status: "truncated", text: "recent output", truncated: true,
        collectedAt: "2026-09-29T00:00:00.000Z" }));
    if (request.url === `/api/v1/works/${workId}/services/boards`) return response.end(JSON.stringify(board));
    if (request.url === `/api/v1/works/${workId}/services/boards/enable` && request.method === "POST") {
      boardActions.push("enable"); board.enabled = true;
      response.writeHead(202);
      return response.end(JSON.stringify({ operationId: "board-enable-operation", serviceId: "boards", workId }));
    }
    if (request.url === "/api/v1/operations/board-enable-operation")
      return response.end(JSON.stringify({ operationId: "board-enable-operation", state: "succeeded", error: null }));
    if (request.url === `/api/v1/works/${workId}/services/blocked`) return response.end(JSON.stringify(blocked));
    if (request.url === `/api/v1/works/${workId}/services/worker` && request.method === "GET")
      return workerRemoved ? (response.writeHead(404), response.end("{}")) : response.end(JSON.stringify(worker));
    if (request.url === `/api/v1/works/${workId}/services/worker/logs?tailLines=100`)
      return response.end(JSON.stringify({ serviceId: "worker", status: "unavailable", text: "", truncated: false,
        collectedAt: "2026-09-29T00:00:00.000Z", reason: "service instance is unavailable" }));
    if (/^\/api\/v1\/works\/[^/]+\/services\/worker\/(enable|disable|remove)$/.test(request.url ?? "") && request.method === "POST") {
      const actual = request.url!.split("/").at(-1)!;
      const action = actual === "enable" ? "start" : actual === "disable" ? "stop" : "remove";
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(chunk as Buffer);
      assert.equal("purgeData" in (JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>), false);
      workerActions.push(action);
      if (action === "start") worker.enabled = true;
      if (action === "stop") worker.enabled = false;
      if (action === "remove") workerRemoved = true;
      response.writeHead(202);
      return response.end(JSON.stringify({ operationId: `worker-${action}-operation`, serviceId: "worker", workId }));
    }
    if (request.url?.startsWith("/api/v1/operations/worker-"))
      return response.end(JSON.stringify({ operationId: request.url.split("/").at(-1), state: "succeeded", error: null }));
    if (request.url?.startsWith(`/api/v1/works/${workId}/agent-requests`)) {
      const url = new URL(request.url, 'http://core');
      if (url.pathname.endsWith('/request-second'))
        return response.end(JSON.stringify({ request: inspectorRequest, evidence: { items: [], nextCursor: null } }));
      if (url.searchParams.get('cursor') === 'page-two')
        return response.end(JSON.stringify({ items: [inspectorRequest], nextCursor: null, checkedAt: '2026-10-28T00:00:00Z' }));
      return response.end(JSON.stringify({ items: [{ ...inspectorRequest, requestId: 'request-first',
        goal: 'Inspect first page', source: { kind: 'chat' } }], nextCursor: 'page-two', checkedAt: '2026-10-28T00:00:00Z' }));
    }
    const chatURL = new URL(request.url!, 'http://core');
    const chatPath = chatURL.pathname.replace('/api/v1/', '');
    const data = chatReply(chatPath, request.method!, '');
    if (data) return response.end(JSON.stringify(historyPage(chatPath, chatURL.search, data)));
    if (chatURL.searchParams.get('responseProfile') === 'history-v1') {
      chatURL.searchParams.delete('responseProfile');
      request.url = chatURL.pathname + chatURL.search;
    }
    if (request.url === `/api/v1/works/${workId}/sessions` && request.method === "GET") {
      sessionFetches++;
      return response.end(JSON.stringify({ sessions }));
    }
    if (request.url === `/api/v1/works/${workId}/sessions` && request.method === "POST") {
      sessionCreates++;
      sessions.push({ sessionId: "session-new-1234", title: "Fresh analysis" });
      response.writeHead(201);
      return response.end(JSON.stringify({ sessionId: "session-new-1234" }));
    }
    if (request.url === `/api/v1/works/${workId}/runs` && request.method === "POST") {
      runSubmissions++;
      const pieces: Buffer[] = []; for await (const piece of request) pieces.push(piece as Buffer);
      submittedPrompt = (JSON.parse(Buffer.concat(pieces).toString()) as { prompt: string }).prompt;
      if (submittedPrompt === "Busy draft") {
        response.writeHead(409, { "content-type": "application/json" });
        return response.end(JSON.stringify({ code: "RUN_BUSY", message: "Agent is busy" }));
      }
      runAnswer = `Notes analyzed. Source: workspace /note.txt (${workspaceText}); Notes Service API /api/data (${serviceRecord}).\n\n${'Long synthetic reading content.\n\n'.repeat(100)}`;
      response.writeHead(202, { "content-type": "application/json" });
      return response.end(JSON.stringify({ run: { sessionId: "session-12345678", state:1, runId: submittedPrompt === "Expired cursor" ? "run-expired"
        : submittedPrompt === "Read inaccessible /private" ? "run-unreachable" : "run-12345678" }, reused: false }));
    }
    if (request.url === `/api/v1/works/${workId}/runs/run-unreachable/events?after=0`) {
      response.writeHead(200, { "content-type": "application/x-ndjson" });
      return response.end(`${JSON.stringify({ sequence: "1", kind: { $case: "text",
        text: textFrame("Cannot read /private: the path is not accessible. No page data was synchronized.") } })}\n`);
    }
    if (request.url === `/api/v1/works/${workId}/runs/run-unreachable`)
      return response.end(JSON.stringify({ state: 4, finalText: "Cannot read /private: the path is not accessible." }));
    if (request.url === `/api/v1/works/${workId}/runs/run-expired/events?after=0`) {
      response.writeHead(410, { "content-type": "application/json" });
      return response.end(JSON.stringify({ code: "EVENT_CURSOR_EXPIRED", message: "event history expired" }));
    }
    if (request.url === `/api/v1/works/${workId}/runs/run-expired`)
      return response.end(JSON.stringify({ state: 4, finalText: "Already completed." }));
    if (request.url === `/api/v1/works/${workId}/runs/run-12345678/events?after=0`) {
      runEventReads++;
      response.writeHead(200, { "content-type": "application/x-ndjson" });
      return response.end(`${JSON.stringify({ sequence: "1", kind: { $case: "text", text: textFrame(runAnswer) } })}\n${JSON.stringify({ sequence: "2", kind: { $case: "state", state: { state: 2 } } })}\n`);
    }
    if (request.url === `/api/v1/works/${workId}/runs/run-12345678/events?after=2`) {
      runEventReads++;
      await finalRunReleased;
      response.writeHead(200, { "content-type": "application/x-ndjson" });
      return response.end(`${JSON.stringify({ sequence: "3", kind: { $case: "tool", tool: { toolName: "Read file", phase: "complete" } } })}\n${JSON.stringify({ sequence: "4", kind: { $case: "state", state: { state: 4, finalText: "Notes analyzed." } } })}\n`);
    }
    if (request.url === `/api/v1/works/${workId}/runs/run-12345678/cancel` && request.method === "POST") {
      runCancelRequests++;
      releaseFinalRun(); // Core's successful terminal result wins the cancel race.
      response.writeHead(202); return response.end(JSON.stringify({ runId: "run-12345678", state: 4 }));
    }
    if (request.url === `/api/v1/works/${workId}/runs/run-12345678`) {
      runStateReads++;
      return response.end(JSON.stringify({ state: finalRunResolved ? 4 : 2, finalText: runAnswer }));
    }
    if (request.url === "/api/v1/skills" && request.method === "GET")
      return response.end(JSON.stringify({ skills: [{ name: "review-skill" }, { name: "file-skill" }] }));
    if (request.url === "/api/v1/packages" && request.method === "GET")
      return response.end(JSON.stringify({ packages: [{ name: "@example/catalog-only", version: "2.0.0" }] }));
    if (request.url === `/api/v1/works/${workId}/configuration` && request.method === "GET")
      return response.end(JSON.stringify({ desired: desiredConfiguration, active: activeConfiguration,
        pendingApply: settingsPendingApply, runtime: { state: work.observedState === "failed" ? "failed"
          : ["ready", "degraded"].includes(work.observedState) ? "ready" : "unavailable",
          checkedAt: "2026-09-29T00:00:00.000Z",
          skills: work.observedState === "ready" ? [{ name: "review-skill", loaded: true, modelVisible: true, visibilityReason: null }] : [] } }));
    if (request.url === `/api/v1/works/${workId}/configuration/apply` && request.method === "POST") {
      applyAttempts++;
      if (applyAttempts === 1) { response.writeHead(409); return response.end(JSON.stringify({ code: "RUN_BUSY", message: "Agent is busy" })); }
      response.writeHead(202); return response.end(JSON.stringify({ operationId: applyAttempts === 3
        ? "settings-apply-failed" : "settings-apply-operation" }));
    }
    if (request.url === "/api/v1/operations/settings-apply-failed") {
      await failedApplyReleased;
      work.observedState = "failed";
      return response.end(JSON.stringify({ operationId: "settings-apply-failed", state: "failed",
        error: { message: "Configuration validation failed", remediation: "Correct the saved configuration" },
        diagnostics: { rollback: { state: "failed" } } }));
    }
    if (request.url === "/api/v1/operations/settings-apply-operation") {
      activeConfiguration = structuredClone(desiredConfiguration); settingsPendingApply = false;
      return response.end(JSON.stringify({ operationId: "settings-apply-operation", state: "succeeded", error: null }));
    }
    if (request.url?.startsWith(`/api/v1/works/${workId}/configuration`) && request.method === "PUT") {
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(chunk as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>;
      settingsWrites.push({ path: request.url, body });
      if (request.url.endsWith("/skills") && Array.isArray(body.skills) && body.skills.includes("missing-skill")) {
        response.writeHead(400); return response.end(JSON.stringify({ code: "SKILL_NOT_FOUND", message: "Unknown Skill missing-skill" }));
      }
      if (request.url.endsWith("/packages") && Array.isArray(body.packages)
        && body.packages.some((item) => (item as { name?: string }).name === "missing-package")) {
        response.writeHead(400); return response.end(JSON.stringify({ code: "PACKAGE_NOT_FOUND", message: "Unknown Pi Package missing-package" }));
      }
      if (request.url.endsWith("/skills")) desiredConfiguration.skills = body.skills;
      else if (request.url.endsWith("/packages")) desiredConfiguration.packages = body.packages;
      else if (request.url.endsWith("/agents")) desiredConfiguration.agentsMd = body.agentsMd;
      else if (body.configuration && typeof body.configuration === "object") {
        const next = body.configuration as Record<string, unknown>;
        if (next.modelRef === "invalid-model") { response.writeHead(400);
          return response.end(JSON.stringify({ code: "INVALID_CONFIGURATION", message: "configuration.modelRef is invalid" })); }
        Object.assign(desiredConfiguration, next);
      }
      else { response.writeHead(400); return response.end(JSON.stringify({ code: "INVALID_CONFIGURATION", message: "configuration.modelRef is invalid" })); }
      settingsPendingApply = true;
      return response.end(JSON.stringify({ workId, desired: desiredConfiguration, active: activeConfiguration, pendingApply: true }));
    }
    if (request.url === `/api/v1/works/${workId}/packages` && request.method === "GET")
      return response.end(JSON.stringify({ packages: [packageRemoved
        ? { ...installedPackage, desired: null, pendingApply: true } : installedPackage] }));
    if (request.url === `/api/v1/works/${workId}/packages/%40example%2Ftools` && request.method === "GET")
      return response.end(JSON.stringify(installedPackage));
    if (request.url?.startsWith(`/api/v1/works/${workId}/packages/%40example%2Ftools`)) {
      const action = request.url.split("/").at(-1)!;
      packageActions.push(action === "%40example%2Ftools" ? "remove" : action);
      if (action === "remove" || request.method === "DELETE") { packageRemoved = true; response.writeHead(204); return response.end(); }
      if (action === "enable") installedPackage.desired.enabled = true;
      if (action === "disable") installedPackage.desired.enabled = false;
      if (action === "update") { response.writeHead(202); return response.end(JSON.stringify({ operationId: "package-update-operation" })); }
      return response.end(JSON.stringify(installedPackage));
    }
    if (request.url === "/api/v1/operations/package-update-operation")
      return response.end(JSON.stringify({ operationId: "package-update-operation", state: "succeeded", error: null }));
    if (request.url === `/api/v1/works/${workId}/package-uploads` && request.method === "POST") {
      for await (const _piece of request) { /* Consume the validated ZIP. */ }
      uploadedPackage = request.headers["x-piwork-package-source"] === "zip";
      return response.end(JSON.stringify({ uploadId: "browser-upload-12345678", expiresAt: "2099-01-01T00:00:00.000Z" }));
    }
    if (request.url === `/api/v1/works/${workId}/packages` && request.method === "POST") {
      const pieces: Buffer[] = []; for await (const piece of request) pieces.push(piece as Buffer);
      const source = (JSON.parse(Buffer.concat(pieces).toString()) as { source: Record<string, unknown> }).source;
      packageSources.push(source);
      if (JSON.stringify(source).includes("broken-source")) {
        response.writeHead(422); return response.end(JSON.stringify({ code: "PACKAGE_SOURCE_UNAVAILABLE",
          message: `Cannot resolve ${String(source.kind)} package source` }));
      }
      if (source.kind === "upload") installedUploadId = String(source.uploadId);
      response.writeHead(202); return response.end(JSON.stringify({ operationId: "browser-package-operation" }));
    }
    if (request.url === "/api/v1/file-access") return response.end(JSON.stringify({ version: 1, protocol: "webdav",
      profile: FILE_ACCESS_PROFILE, rootTemplate: FILE_ROOT_TEMPLATE, limits: FILE_LIMITS, available: true, reason: null }));
    if (request.url === "/api/v1/service-access") return response.end(JSON.stringify({ version: 1, protocols: ["http", "ws"] }));
    if (request.url === coreRoot && request.method === "PROPFIND") {
      response.writeHead(207, { "content-type": "application/xml; charset=utf-8" });
      return response.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:p="urn:piwork:files"><d:response><d:href>${coreRoot}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response><d:response><d:href>${coreRoot}note.txt</d:href><d:propstat><d:prop><d:getcontentlength>${Buffer.byteLength(workspaceText)}</d:getcontentlength><d:getlastmodified>Tue, 29 Sep 2026 00:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response><d:response><d:href>${coreRoot}binary.bin</d:href><d:propstat><d:prop><d:getcontentlength>3</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response><d:response><d:href>${coreRoot}large.txt</d:href><d:propstat><d:prop><d:getcontentlength>1048577</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response><d:response><d:href>${coreRoot}shortcut</d:href><d:propstat><d:prop><d:resourcetype/><p:kind>symlink</p:kind></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response><d:response><d:href>${coreRoot}docs/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype><d:getlastmodified>Tue, 29 Sep 2026 00:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>${[...actionFiles].map(([name, contents]) => '<d:response><d:href>'+coreRoot+encodeURIComponent(name)+'</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>'+Buffer.byteLength(contents)+'</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>').join("")}${folderCreated ? '<d:response><d:href>'+coreRoot+'new%20folder/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' : ""}</d:multistatus>`);
    }
    if (request.url === `${coreRoot}docs/` && request.method === "PROPFIND") {
      response.writeHead(207, { "content-type": "application/xml; charset=utf-8" });
      return response.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>${coreRoot}docs/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`);
    }
    if (request.url?.startsWith(coreRoot) && request.method === "PROPFIND" && request.headers.depth === "0") {
      const name = decodeURIComponent(request.url.slice(coreRoot.length));
      const known = name === "note.txt" ? workspaceText : name === "binary.bin" ? "\x00\x01\x02"
        : name === "large.txt" ? "x".repeat(1048577) : actionFiles.get(name);
      if (known === undefined) { response.writeHead(404); return response.end("{}"); }
      response.writeHead(207, { "content-type": "application/xml; charset=utf-8" });
      return response.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>${request.url}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${Buffer.byteLength(known)}</d:getcontentlength><d:getlastmodified>Tue, 29 Sep 2026 00:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`);
    }
    if (request.url === `${coreRoot}new%20folder/` && request.method === "MKCOL") {
      folderCreated = true; response.writeHead(201); return response.end();
    }
    if (request.url?.startsWith(coreRoot) && ["MOVE", "COPY", "DELETE"].includes(request.method ?? "")) {
      if (request.method === "COPY") copyMutations++;
      const name = decodeURIComponent(request.url.slice(coreRoot.length));
      if (!actionFiles.has(name)) { response.writeHead(404); return response.end("{}"); }
      if (request.method === "DELETE" && name === "partial.txt") {
        response.writeHead(207, { "content-type": "application/xml; charset=utf-8" });
        return response.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>${coreRoot}partial.txt/child</d:href><d:status>HTTP/1.1 204 No Content</d:status></d:response><d:response><d:href>${coreRoot}partial.txt</d:href><d:status>HTTP/1.1 423 Locked</d:status></d:response></d:multistatus>`);
      }
      if (request.method === "DELETE") actionFiles.delete(name);
      else {
        const destination = String(request.headers.destination ?? "");
        assert(destination.startsWith(coreRoot));
        const next = decodeURIComponent(destination.slice(coreRoot.length));
        actionFiles.set(next, actionFiles.get(name)!);
        if (request.method === "MOVE") actionFiles.delete(name);
      }
      response.writeHead(204); return response.end();
    }
    if (request.url?.startsWith(coreRoot) && request.method === "GET") {
      const name = decodeURIComponent(request.url.slice(coreRoot.length));
      if (actionFiles.has(name)) return response.end(actionFiles.get(name));
    }
    if (request.url === `${coreRoot}note.txt` && request.method === "GET") {
      response.setHeader("content-type", "text/plain"); return response.end(workspaceText);
    }
    if (request.url === `${coreRoot}binary.bin` && request.method === "GET") return response.end(Buffer.from([0, 1, 2]));
    if (request.url === `${coreRoot}note.txt` && request.method === "PUT") {
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(chunk as Buffer);
      notePutCalls++;
      if (disconnectNextNoteSave) { disconnectNextNoteSave = false; request.socket.destroy(); return; }
      if (rejectNextNoteSave) { rejectNextNoteSave = false; response.writeHead(412); return response.end(); }
      workspaceText = Buffer.concat(chunks).toString(); response.writeHead(204); return response.end();
    }
    if (request.url === `/api/v1/service-access/resolve?hostname=${hostname}&port=80`)
      return response.end(JSON.stringify({ hostname, port: 80, workId, serviceId }));
    if (request.url === `/api/v1/service-access/resolve?hostname=${hostname}&port=8080`)
      return response.end(JSON.stringify({ hostname, port: 8080, workId, serviceId }));
    if (request.url === `/api/v1/service-access/resolve?hostname=${boardHostname}&port=80`)
      return response.end(JSON.stringify({ hostname: boardHostname, port: 80, workId, serviceId: "boards" }));
    if (request.url === `/api/v1/service-access/resolve?hostname=${blockedHostname}&port=80`)
      return response.end(JSON.stringify({ hostname: blockedHostname, port: 80, workId, serviceId: "blocked" }));
    if (request.url === `/api/v1/service-gateway/${hostname}/80/`) {
      appRootLoads++;
      upstream.push(String(request.headers.authorization ?? ""));
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.setHeader("set-cookie", "sid=notes; Domain=.work; Path=/");
      return response.end(`<!doctype html><html><body><h1>Notes app</h1><p>Real Service preview</p><button id="app-login">Sign in app</button><p id="app-login-result"></p><script>
        document.getElementById('app-login').onclick = async () => {
          document.getElementById('app-login-result').textContent = 'Signing in app';
          try {
            const result = await fetch('/login', { method: 'POST', body: 'app-password' });
            document.getElementById('app-login-result').textContent = result.ok ? 'App signed in' : 'App sign-in failed: ' + result.status;
          } catch (error) { document.getElementById('app-login-result').textContent = 'App sign-in error: ' + error; }
        };
        document.body.dataset.ready = 'yes';
      </script></body></html>`);
    }
    if (request.url === `/api/v1/service-gateway/${hostname}/80/login` && request.method === "POST") {
      appLoginRequests++;
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(chunk as Buffer);
      assert.equal(Buffer.concat(chunks).toString(), "app-password");
      response.writeHead(200, { "set-cookie": "app-session=ready; Domain=.work; Path=/; HttpOnly" });
      return response.end("signed in");
    }
    if (request.url === `/api/v1/service-gateway/${hostname}/80/events`) {
      response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      return response.end("data: service-event-ready\n\n");
    }
    if (request.url === `/api/v1/service-gateway/${hostname}/80/api/data`)
      return response.end(JSON.stringify({ record: serviceRecord }));
    if (request.url === `/api/v1/service-gateway/${hostname}/8080/`) {
      response.setHeader("content-type", "text/html; charset=utf-8");
      return response.end("<!doctype html><html><body><h1>Alternate app</h1></body></html>");
    }
    if (request.url === `/api/v1/service-gateway/${boardHostname}/80/`) {
      upstream.push(String(request.headers.authorization ?? ""));
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.setHeader("set-cookie", "sid=boards; Domain=.work; Path=/");
      return response.end("<!doctype html><html><body><h1>Boards app</h1></body></html>");
    }
    if (request.url === `/api/v1/service-gateway/${blockedHostname}/80/`) {
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.setHeader("x-frame-options", "DENY");
      response.setHeader("content-security-policy", "frame-ancestors 'none'");
      return response.end("<!doctype html><html><body><h1>Blocked app</h1></body></html>");
    }
    response.writeHead(404); response.end("{}");
  });
  core.on("upgrade", (request, socket) => {
    upgradedSockets.add(socket);
    socket.once("close", () => upgradedSockets.delete(socket));
    if (request.url !== `/api/v1/service-gateway/${hostname}/80/socket`) { socket.destroy(); return; }
    const key = String(request.headers["sec-websocket-key"] ?? "");
    const accept = createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.write(Buffer.concat([Buffer.from([0x81, 20]), Buffer.from("service-socket-ready")]));
  });
  await new Promise<void>((done) => core.listen(0, "127.0.0.1", done));
  const address = core.address(); assert(address && typeof address !== "string");
  const coreUrl = `http://127.0.0.1:${address.port}`;
  const directory = await mkdtemp(join(tmpdir(), "piwork-desktop-preview-"));
  await saveTestCredential(join(directory, "credentials", "client.json"), { version: 1, coreUrl, token: "platform-secret",
    expiresAt: "2099-01-01T00:00:00Z", user: { id: "owner", account: "owner", role: "user" } });
  const listener = createServer();
  await new Promise<void>((done) => listener.listen(0, "127.0.0.1", done));
  const local = listener.address(); assert(local && typeof local !== "string");
  const port = local.port;
  await new Promise<void>((done) => listener.close(() => done()));
  const child = spawnClient(["--core", coreUrl, "desktop", "--port", String(port), "--no-open"],
    { ...process.env, PIWORK_CONFIG_PATH: join(directory, "credentials", "client.json") });
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let davProxy: ReturnType<typeof spawn> | undefined;
  try {
    const launchUrl = await new Promise<string>((done, fail) => {
      child.stdout.on("data", (chunk: Buffer) => { const match = chunk.toString().match(/http:\/\/desktop\.localhost:\d+\//);
        if (match) done(match[0]); });
      child.once("exit", (code) => fail(new Error(`Desktop exited ${code}`)));
      setTimeout(() => fail(new Error("Desktop did not start")), 4000).unref();
    });
    browser = await chromium.launch(browserLaunchOptions);
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const capture = async (name: string) => {
      if (!process.env.PIWORK_DESKTOP_SCREENSHOTS) return;
      await mkdir(process.env.PIWORK_DESKTOP_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(process.env.PIWORK_DESKTOP_SCREENSHOTS, `${name}.png`),
        fullPage: name !== "06-mobile-services", timeout: 10_000 });
    };
    await page.goto(launchUrl);
    await page.locator('.works-page').waitFor();
    await page.locator('[data-action=open-work]').filter({hasText:'笔记工作'}).click();
    await selectService(page, 'notes');
    await page.locator('.work-header [data-action=work-menu]').click();
    await page.keyboard.press('Escape');
    await page.locator('[data-action=service-picker]').click();
    await page.locator('[data-action=service-details][data-id=notes]').click();
    assert.equal(await page.getByRole('combobox',{name:'Web entry',exact:true}).inputValue(), '80');
    await page.getByRole('button',{name:'Close dialog',exact:true}).click();
    await page.frameLocator('iframe').getByRole('heading',{name:'Notes app'}).waitFor();
    await page.locator('[data-action-status]').filter({hasText:'Loading Work'}).waitFor({state:'detached'});
    await page.frameLocator('iframe').locator('body[data-ready="yes"]').waitFor();
    await page.frameLocator('iframe').locator('body').evaluate(() => { document.body.dataset.feedbackFrame = 'same'; });
    await page.frameLocator('iframe').getByRole('button',{name:'Sign in app'}).click();
    await page.frameLocator('iframe').getByText('App signed in').waitFor();
    assert.equal(await page.frameLocator('iframe').locator('body').getAttribute('data-feedback-frame'), 'same', 'Feedback must preserve the live application document');
    await capture('service-signed-in');
    const screenshots = fileURLToPath(new URL("../../../../dist/logo-title-style", import.meta.url));
    await mkdir(screenshots, {recursive:true});
    for (const width of [1440,360]) {
      await page.setViewportSize({width,height:900});
      await expect(page.locator('.work-header h1')).toHaveText('笔记工作');
      if (width === 360) {
        await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
        await page.locator('#desktop-canvas [data-shell-toggle]').click();
      }
      const worksLink = page.locator('#desktop-sidebar-slot a[href="#/works"]');
      await worksLink.click({ trial: true });
      if (width === 360) await page.locator('#desktop-sidebar [data-shell-toggle]').click();
      await expect(page.locator('.brand')).toHaveCount(0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), true);
      await page.screenshot({path:join(screenshots,`desktop-work-${width}.png`),fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
    const standalone = await context.newPage();
    try {
      await standalone.goto(new URL(`/#/app/${workId}/${serviceId}/80`, page.url()).href);
      await expect(standalone.locator('.standalone-app').frameLocator('iframe').getByRole('heading', { name: 'Notes app' })).toBeVisible();
      await expect(standalone.locator('#desktop-sidebar, .desktop-sidebar-brand')).toHaveCount(0);
      const standaloneLogo = standalone.locator('.work-header .work-brand-logo');
      await expect(standaloneLogo).toBeVisible();
      await expect(standaloneLogo).toHaveAttribute('alt', '');
      const size = await standaloneLogo.boundingBox();
      assert.deepEqual({ width: size?.width, height: size?.height }, { width: 28, height: 28 });
    } finally {
      await standalone.close();
    }
    assert(upstream.every(value => value === ''), 'Service received platform Authorization');
    await page.frameLocator('iframe').locator('body').evaluate(() => localStorage.setItem('service-state','notes'));
    const liveProtocols = await page.frameLocator("iframe").locator("body").evaluate(async () => {
      const sse = new Promise<string>((done, fail) => {
        const source = new EventSource("/events");
        const timeout = setTimeout(() => { source.close(); fail(new Error("Service SSE timed out")); }, 4000);
        source.onmessage = (event) => { clearTimeout(timeout); source.close(); done(event.data); };
        source.onerror = () => { clearTimeout(timeout); source.close(); fail(new Error("Service SSE failed")); };
      });
      const ws = new Promise<string>((done, fail) => {
        const socket = new WebSocket(`ws://${(globalThis as unknown as { location: { host: string } }).location.host}/socket`);
        const timeout = setTimeout(() => { socket.close(); fail(new Error("Service WebSocket timed out")); }, 4000);
        socket.onmessage = (event) => { clearTimeout(timeout); socket.close(); done(String(event.data)); };
        socket.onerror = () => { clearTimeout(timeout); socket.close(); fail(new Error("Service WebSocket failed")); };
      });
      return Promise.allSettled([sse, ws]);
    });
    assert.deepEqual(liveProtocols.map((result) => result.status === "fulfilled" ? result.value : String(result.reason)),
      ["service-event-ready", "service-socket-ready"]);
    assert.deepEqual(await page.frameLocator("iframe").locator("body").evaluate(async () =>
      await (await fetch("/api/data")).json()), { record: serviceRecord });

    await selectService(page, 'boards');
    await page.frameLocator('iframe').getByRole('heading',{name:'Boards app'}).waitFor();
    assert.equal(await page.frameLocator('iframe').locator('body').evaluate(() => localStorage.getItem('service-state')), null);
    assert.equal(await page.frameLocator('iframe').locator('body').evaluate(() => { try { return !!parent.document; } catch { return false; } }), false);
    await selectService(page, 'notes');
    await page.frameLocator('iframe').getByRole('heading',{name:'Notes app'}).waitFor();
    assert.equal(await page.frameLocator('iframe').locator('body').evaluate(() => localStorage.getItem('service-state')), 'notes');
    await selectService(page, 'blocked');
    await page.getByRole('heading',{name:'This app opens in its own tab'}).waitFor();
    const opening = context.waitForEvent('page'); await page.getByRole('button',{name:'Open application tab',exact:true}).click();
    const separate = await opening; await separate.getByRole('heading',{name:'Blocked app'}).waitFor();
    await capture('service-embedding-denied');
    assert.match(new URL(separate.url()).hostname, /^s-[a-f0-9]+\.desktop\.localhost$/); await separate.close();
    await selectService(page, 'notes');
    await page.frameLocator('iframe').getByRole('heading',{name:'Notes app'}).waitFor();
    await page.getByRole('button',{name:'Files',exact:true}).click();
    await page.getByRole('button',{name:/^note.txt/}).click();
    await page.getByLabel('Edit note.txt').fill('saved through delivered UI');
    const notePutsBeforeSave = notePutCalls;
    const backToFiles = page.getByRole('button',{name:'Back to files'});
    await backToFiles.click();
    const dirtyDialog = page.locator('#modal');
    await expect(dirtyDialog).toHaveClass(/desktop-dialog-layout/);
    await expect(dirtyDialog).toContainText('/note.txt');
    await expect(dirtyDialog.locator('[data-action=dirty-save]')).toBeVisible();
    await dirtyDialog.getByRole('button',{name:'Keep editing',exact:true}).click();
    await expect(dirtyDialog).toHaveCount(0);
    await expect(backToFiles).toBeFocused();
    await expect(page.getByLabel('Edit note.txt')).toHaveValue('saved through delivered UI');
    assert.equal(notePutCalls, notePutsBeforeSave, 'Keeping the original draft must not write');
    await page.getByRole('button',{name:'Save file',exact:true}).click();
    await expect(page.locator('.file-target-toolbar').getByText('Saved',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Save file',exact:true})).toBeDisabled();
    await expect(page.getByLabel('Edit note.txt')).toHaveValue('saved through delivered UI');
    await expect.poll(() => workspaceText).toBe('saved through delivered UI');
    assert.equal(notePutCalls, notePutsBeforeSave + 1, 'Save must issue exactly one original file PUT');
    await page.getByRole('button',{name:'Back to files'}).click();
    await page.getByRole('button',{name:'Services',exact:true}).click();
    await page.frameLocator('iframe').getByRole('heading',{name:'Notes app'}).waitFor();
    assert.equal(await page.frameLocator('iframe').locator('body').evaluate(() => localStorage.getItem('service-state')), 'notes');
    await page.locator('#composer').fill('Read shared workspace /note.txt and Notes Service API /api/data; summarize both and cite each source.');
    await page.getByRole('button',{name:'Send message',exact:true}).click();
    await page.getByText(/Notes analyzed. Source: workspace/).waitFor();
    const roots = appRootLoads;
    await page.getByRole('button',{name:'Cancel run',exact:true}).click();
    releaseFinalRun();
    const completedExecution = page.locator('.message-execution').filter({has:page.locator('[data-action="run-details"][data-run-id="run-12345678"]')});
    await expect(completedExecution).toHaveCount(1);
    if (!await completedExecution.isVisible()) await page.locator('.unmatched-executions > details > summary').click();
    await expect(completedExecution).toBeVisible();
    await expect(page.locator('.reply-status-slot')).toHaveCount(0);
    await expect(completedExecution).not.toContainText('Run succeeded');
    const detailButton = completedExecution.getByRole('button', { name: 'Run details', exact: true });
    await detailButton.click();
    const runRail = page.locator('#workspace-chat #run-inspector');
    await expect(page.locator('#modal')).toHaveCount(0);
    await expect(runRail.locator('dl dd').first()).toHaveText('succeeded');
    await runRail.getByRole('button', { name: 'Close Run details', exact: true }).click();
    await expect(detailButton).toBeFocused();
    assert.equal(appRootLoads, roots, 'Run updates reloaded the Service iframe');
    assert.equal(submittedPrompt, 'Read shared workspace /note.txt and Notes Service API /api/data; summarize both and cite each source.');

    // Inspect requests without leaving the running Service or the current conversation.
    await page.locator('#composer').fill('Draft retained while inspecting');
    await page.locator('iframe').evaluate(frame => { (window as any).__inspectorFrame = frame; });
    await page.frameLocator('iframe').locator('body').evaluate(() => { (window as any).__inspectorDocument = document; });
    const sessionKey = await page.locator('#messages').getAttribute('data-reading-key');
    assert(sessionKey?.includes('session-12345678'), 'expected the selected Session');
    const readingPosition = await page.locator('#messages').evaluate(element => {
      element.scrollTop = 150;
      return element.scrollTop;
    });
    assert(readingPosition > 0, 'fixture must provide a scrollable conversation');
    await page.locator('[data-action=agent-menu]').click();
    await page.locator('[data-action=pi-requests]').click();
    const requestsRail = page.locator('#workspace-chat #request-inspector');
    await expect(page.locator('#modal')).toHaveCount(0);
    await expect(requestsRail).toContainText('Inspect first page');
    await page.locator('#pi-service-filter').selectOption({ label: 'Notes' });
    await expect(requestsRail).toContainText('Inspect first page');
    await page.locator('[data-action=next-pi-requests]').click();
    await expect(requestsRail).toContainText('Inspect second page');
    await page.locator('[data-action=pi-request-detail][data-id=request-second]').click();
    await expect(requestsRail).toContainText('Synthetic result');
    await expect(requestsRail).toContainText('Notes');
    await page.locator('[data-action=back-pi-requests]').click();
    await expect(requestsRail).toContainText('Inspect second page');
    await requestsRail.getByRole('button', { name: 'Close Agent requests' }).click();
    assert.equal(await page.locator('iframe').evaluate(frame => frame === (window as any).__inspectorFrame), true);
    assert.equal(await page.frameLocator('iframe').locator('body').evaluate(() => document === (window as any).__inspectorDocument), true);
    await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Notes app' })).toBeVisible();
    await expect(page.locator('#composer')).toHaveValue('Draft retained while inspecting');
    await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', sessionKey!);
    assert.equal(await page.locator('#messages').evaluate(element => element.scrollTop), readingPosition);
    assert.equal(appRootLoads, roots, 'Request inspector reloaded the Service iframe');
    for (const width of [1440,390]) { await page.setViewportSize({width,height:900}); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
    await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
    await page.locator('#desktop-canvas [data-shell-toggle]').click();
    await page.locator('#desktop-sidebar-slot a[href="#/works"]').press('Enter');
    await expect(page.locator('.works-page')).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('.work-row .work-name').filter({ hasText: '笔记工作' }).click();
    await page.getByRole('button', { name: 'Files', exact: true }).click();
    await page.getByRole('button', { name: /^note.txt/ }).click();
    const editor = page.getByLabel('Edit note.txt');
    await editor.fill('unsaved draft before brand navigation');
    const fileURL = page.url();
    const filePuts = notePutCalls;
    const brand = page.locator('.desktop-sidebar-head').getByRole('link', { name: 'Piwork — Back to Works', exact: true });
    await brand.getByText('Piwork', { exact: true }).click();
    await expect(dirtyDialog).toBeVisible();
    await dirtyDialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
    await expect(dirtyDialog).toHaveCount(0);
    await expect(page).toHaveURL(fileURL);
    await expect(editor).toHaveValue('unsaved draft before brand navigation');
    assert.equal(notePutCalls, filePuts, 'Cancelling brand navigation must not save the draft');
    await brand.focus();
    await page.keyboard.press('Enter');
    await expect(dirtyDialog).toBeVisible();
    await dirtyDialog.locator('[data-action=dirty-discard]').click();
    await expect(page).toHaveURL(/#\/works$/);
    await expect(page.locator('.works-page')).toBeVisible();
    assert.equal(notePutCalls, filePuts, 'Discarding the draft must not issue a file PUT');

  } finally {
    releaseFinalRun();
    releaseFailedApply();
    if (davProxy && davProxy.exitCode === null) {
      const stopped = new Promise<void>((done) => davProxy!.once("exit", () => done()));
      davProxy.kill("SIGINT"); await stopped;
    }
    await browser?.close();
    if (child.exitCode === null) { const exited = new Promise<void>((done) => child.once("exit", () => done())); child.kill("SIGINT"); await exited; }
    for (const socket of upgradedSockets) socket.destroy();
    await new Promise<void>((done) => core.close(() => done()));
    await rm(directory, { recursive: true, force: true });
  }
});

function serviceBarrier() {
  let release!: () => void;
  let observed!: () => void;
  const waiting = new Promise<void>(done => { release = done; });
  const seen = new Promise<void>(done => { observed = done; });
  return { release, observed, waiting, seen };
}

async function observeServiceBarrier(gate: ReturnType<typeof serviceBarrier>, name: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([gate.seen, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Service barrier not observed: ${name}`)), 20000);
    })]);
  } finally { clearTimeout(timer); }
}

// Actual native Desktop owns bootstrap tickets/cookies; only Core lifecycle and
// upstream Service content are synthetic. No test manufactures a browser grant.
for (const ordering of ['document-after-probe', 'unmounted-before-entry', 'old-probe-after-restart'] as const) {
  test(`browser Service Stop Start barrier: ${ordering}`, requiresNavigation(ordering === 'unmounted-before-entry' && 'Files', ordering === 'unmounted-before-entry' && 'Services'), async () => {
    const workId = 'work-92345678-1234-1234-1234-123456789012';
    const hostname = 'barrier.w-a1b2c3d4.work';
    const work = { id: workId, name: 'Barrier Work', desiredState: 'running', observedState: 'ready', controlVersion: 1 };
    const service = { workId, serviceId: 'barrier', name: 'Barrier', enabled: true, observedState: 'ready', desiredRevision: 1, appliedRevision: 1,
      access: { hostname, status: 'available', defaultPortName: 'web', defaultUrl: `http://${hostname}/`, ports: [{name:'web', port:80, url:`http://${hostname}/`}] } };
    let generation = 1;
    const lifecycle: string[] = [];
    const operations = new Map<string, Record<string, unknown>>();
    let roots = 0;
    const core = createServer(async (request, response) => {
      const path = new URL(request.url || '/', 'http://fixture').pathname;
      const json = (value: unknown, status = 200) => { response.writeHead(status, {'content-type':'application/json'});
        response.end(JSON.stringify(value)); };
      if (path === '/healthz') return json({status:'healthy'});
      if (path === '/readyz') return json({status:'ready', state:'READY', ready:true});
      if (path === '/api/v1/me') return json({id:'owner', account:'owner', role:'user'});
      if (path === '/api/v1/works') return json({works:[work]});
      if (path === `/api/v1/works/${workId}`) return json(work);
      if (path === `/api/v1/works/${workId}/services`) return json({services:[service]});
      if (path === `/api/v1/works/${workId}/services/barrier`) return json(service);
      if (request.method === 'POST' && ['stop','start'].some(action => path === `/api/v1/works/${workId}/${action}`)) {
        const action = path.split('/').at(-1)!;
        lifecycle.push(action);
        work.controlVersion++;
        work.desiredState = action === 'start' ? 'running' : 'stopped';
        work.observedState = service.observedState = action === 'start' ? 'ready' : 'stopped';
        if (action === 'start') generation++;
        const operationId = `barrier-operation-${work.controlVersion}`, now = new Date().toISOString();
        operations.set(operationId, {operationId,workId,kind:`${action}-work`,state:'succeeded',createdAt:now,updatedAt:now,correlationId:operationId,
          result:{observedState:work.observedState},error:null,diagnostics:{stages:[],truncated:false,rollback:{state:'not-required'},diagnosticCollection:{state:'not-attempted'}}});
        return json({workId,operationId,correlationId:operationId,reused:false},202);
      }
      if (path.startsWith('/api/v1/operations/barrier-operation-')) return json(operations.get(path.split('/').at(-1)!));
      if (path === '/api/v1/service-access/resolve') {
        if (work.observedState !== 'ready') return json({code:'SERVICE_UNAVAILABLE',message:'Service stopped'},409);
        return json({hostname,port:80,workId,serviceId:'barrier',generation:String(generation)});
      }
      if (path === `/api/v1/service-gateway/${hostname}/80/`) {
        roots++;
        response.writeHead(200, {'content-type':'text/html'});
        return response.end('<!doctype html><h1>Barrier Service</h1><input aria-label="Service draft">');
      }
      if (path.endsWith('/sessions')) return json({sessions:[]});
      if (path.endsWith('/packages')) return json({packages:[]});
      if (path.endsWith('/agent-requests')) return json({items:[],nextCursor:null,checkedAt:new Date().toISOString(),availability:'available'});
      if (path.endsWith('/chat-capabilities')) return json({contractVersion:5});
      if (path.endsWith('/chat-models')) return json({contractVersion:1,models:[],defaultModel:{modelRef:null,label:'Fixture model',provider:'fixture',model:'one',thinkingLevels:['off'],defaultThinkingLevel:'off'},availability:'available',checkedAt:new Date().toISOString()});
      if (path.endsWith('/commands')) return json({contractVersion:1,commands:[],checkedAt:new Date().toISOString()});
      if (path.endsWith('/chat-image-capabilities')) return json({profile:'chat-images-v1',mimeTypes:['image/png','image/jpeg','image/webp'],maxImages:4,imageBytes:5242880,totalBytes:10485760,maxDimension:8192,maxPixels:40000000,defaultModel:{modelRef:null,availability:'unsupported'},models:[]});
      if (path.endsWith('/configuration')) return json({desired:{skills:[],packages:[],agentsMd:'',tools:{allowed:[],denied:[]}},pendingApply:false});
      return json({code:'NOT_FOUND',message:'Synthetic route unavailable'},404);
    });
    await new Promise<void>(done => core.listen(0,'127.0.0.1',done));
    const address = core.address();
    assert(address && typeof address !== 'string');
    const coreUrl = `http://127.0.0.1:${address.port}`;
    const directory = await mkdtemp(join(tmpdir(),'piwork-service-barrier-'));
    const config = join(directory,'credentials','client.json');
    await saveTestCredential(config,{version:1,coreUrl,token:'synthetic-barrier-token',expiresAt:'2099-01-01T00:00:00Z',user:{id:'owner',account:'owner',role:'user'}});
    const listener = createServer();
    await new Promise<void>(done => listener.listen(0,'127.0.0.1',done));
    const local = listener.address();
    assert(local && typeof local !== 'string');
    await new Promise<void>(done => listener.close(() => done()));
    const child = spawnClient(['--core',coreUrl,'desktop','--port',String(local.port),'--no-open'],{...process.env,PIWORK_CONFIG_PATH:config});
    const entryGate = serviceBarrier(), documentGate = serviceBarrier(), oldProbeGate = serviceBarrier(), oldProbeDelivered = serviceBarrier(), newProbe = serviceBarrier();
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      const launchUrl = await new Promise<string>((done, fail) => {
        child.stdout.on('data',(chunk: Buffer) => { const match = chunk.toString().match(/http:\/\/desktop\.localhost:\d+\//);
          if (match) done(match[0]); });
        child.once('exit',code => fail(new Error(`Desktop exited ${code}`)));
        setTimeout(() => fail(new Error('Desktop did not start')),4000).unref();
      });
      browser = await chromium.launch(browserLaunchOptions);
      const page = await browser.newPage();
      let entries = 0, redeems = 0, oldProbeCaptured = false, documentCaptured = false;
      const receipts: {path:string;status:number;generation:number}[] = [];
      await page.route('**/*',async route => {
        const request = route.request(), url = new URL(request.url());
        const path = url.pathname;
        if (path === '/_desktop/api/service-entries' && request.method() === 'POST') {
          entries++;
          const reply = await route.fetch();
          if (generation === 2 && ordering === 'unmounted-before-entry') { entryGate.observed();
            await entryGate.waiting; }
          return route.fulfill({response:reply});
        }
        if (path.startsWith('/_desktop/api/service-entries/') && request.method() === 'GET') {
          const capturedGeneration = generation, reply = await route.fetch();
          receipts.push({path:'/service-entry-probe',status:reply.status(),generation:capturedGeneration});
          if (capturedGeneration === 1 && ordering === 'old-probe-after-restart' && !oldProbeCaptured) {
            oldProbeCaptured = true;
            oldProbeGate.observed();
            await oldProbeGate.waiting;
          }
          await route.fulfill({response:reply});
          if (capturedGeneration === 2) newProbe.observed();
          else if (oldProbeCaptured) oldProbeDelivered.observed();
          return;
        }
        if (path === '/.well-known/piwork-local/redeem' && request.method() === 'POST') redeems++;
        if (generation === 2 && ordering === 'document-after-probe' && !documentCaptured && request.isNavigationRequest() && request.frame() !== page.mainFrame() && path === '/') {
          documentCaptured = true;
          documentGate.observed();
          await documentGate.waiting;
        }
        return route.continue();
      });
      await page.goto(launchUrl);
      await page.locator('.work-name').filter({hasText:'Barrier Work'}).click();
      await page.frameLocator('iframe').getByRole('heading',{name:'Barrier Service'}).waitFor({timeout:20000});
      const initialRedeems = redeems;
      assert.equal(initialRedeems,1,'initial iframe must use its native one-use ticket');
      if (ordering === 'old-probe-after-restart') await observeServiceBarrier(oldProbeGate, 'oldProbeGate');
      await page.getByRole('button',{name:'Work options'}).click();
      await page.getByRole('menuitem',{name:'Stop Work',exact:true}).click();
      await page.getByRole('button',{name:'Stop Work',exact:true}).last().click();
      await expect(page.getByRole('heading',{name:'This Work is stopped',exact:true})).toBeVisible();
      await expect(page.locator('#task-inspector .operation-work-status')).toContainText('Stopped');
      await page.locator('#task-inspector [data-action=close-task-inspector]').click();
      await expect(page.locator('iframe')).toHaveCount(0);
      await page.getByRole('button',{name:'Start Work',exact:true}).first().click();
      if (ordering === 'unmounted-before-entry') {
        await observeServiceBarrier(entryGate, 'entryGate');
        await page.locator('#desktop-sidebar-slot [data-action="tab-Files"]').click();
        await expect(page.locator('iframe')).toHaveCount(0);
        entryGate.release();
        await observeServiceBarrier(newProbe, 'newProbe');
        assert.equal(redeems,initialRedeems,'no iframe mounted, so new ticket is still unredeemed');
        await page.locator('#desktop-sidebar-slot [data-action="tab-Services"]').click();
      } else if (ordering === 'document-after-probe') {
        await observeServiceBarrier(documentGate, 'documentGate');
        await observeServiceBarrier(newProbe, 'newProbe');
        assert.equal(redeems,initialRedeems+1,'document is held only after actual ticket redemption');
        await page.getByRole('button',{name:'Work options'}).click();
        await page.keyboard.press('Escape');
        await page.locator('[data-action=toggle-workspace-chat]').click();
        await page.locator('[data-action=toggle-workspace-chat]').click();
        documentGate.release();
      }
      await page.frameLocator('iframe').getByRole('heading',{name:'Barrier Service'}).waitFor({timeout:20000});
      if (ordering === 'old-probe-after-restart') {
        oldProbeGate.release();
        await observeServiceBarrier(oldProbeDelivered, 'old probe delivery');
        await expect(page.locator('iframe')).toHaveCount(1);
      }
      await page.frameLocator('iframe').getByLabel('Service draft').fill('retained after restart');
      const loadedRoots = roots;
      await page.getByRole('button',{name:'Work options'}).click();
      await page.keyboard.press('Escape');
      await expect(page.frameLocator('iframe').getByLabel('Service draft')).toHaveValue('retained after restart');
      assert.equal(roots,loadedRoots,'ordinary renders must not reload the recovered document');
      assert.deepEqual(lifecycle,['stop','start']);
      assert.equal(entries,2,'one original entry per confirmed runtime generation');
      assert.equal(redeems,initialRedeems+1,'new runtime ticket is redeemed exactly once');
      console.log(JSON.stringify({ordering,lifecycle,entries,redeems,receipts}));
    } finally {
      entryGate.release();
      documentGate.release();
      oldProbeGate.release();
      await browser?.close();
      if (child.exitCode === null) { const exited = new Promise<void>(done => child.once('exit',() => done()));
        child.kill('SIGINT');
        await exited; }
      await new Promise<void>(done => core.close(() => done()));
      await rm(directory,{recursive:true,force:true});
    }
  });
}
