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

async function checkBrand(page: Page, name: string): Promise<void> {
  const directory = fileURLToPath(new URL("../../../../dist/logo-title-style", import.meta.url));
  await mkdir(directory, {recursive:true});
  for (const width of [1440, 360]) {
    await page.setViewportSize({width, height:900});
    const brand = page.getByRole('link', {name:'Piwork Works', exact:true});
    await expect(brand).toHaveText('Piwork');
    await expect(brand.locator('.works-brand-name')).toHaveText('Piwork');
    await expect(brand).toHaveAttribute('href','#/works');
    await expect(brand.locator('img')).toHaveAttribute('alt','');
    await expect.poll(()=>brand.locator('img').evaluate(image=>(image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true);
    await brand.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(brand).toBeFocused();
    assert.equal(await brand.evaluate(el=>getComputedStyle(el).outlineStyle), 'solid');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), true);
    await page.screenshot({path:join(directory,`desktop-${name}-${width}.png`),fullPage:true});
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
    await checkBrand(page, 'works');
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
    await page.getByRole('button',{name:'Close dialog'}).click();
    await create('Missing Operation');
    // Unknown server text stays a diagnostic beside the localized summary.
    await expect(page.locator('#modal')).toContainText('Observation interrupted.');
    await expect(page.locator('#modal')).toContainText('OPERATION_NOT_FOUND');
    await page.waitForTimeout(2400); assert.equal(missingOperationReads, 1, '404 operation was automatically polled again');
    await page.getByRole('button',{name:'Close dialog'}).click();
    await create('Superseded Work');
    await expect(page.locator('#modal .phase-track')).toContainText('superseded');
    assert.equal(await page.getByRole('button',{name:'Pause checking',exact:true}).count(), 0);
    await page.getByRole('button',{name:'Close dialog'}).click();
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
    const rowInfo = page.locator('#modal.work-info-popover');
    await expect(rowInfo).toBeVisible();
    await expect(rowInfo.locator('.work-info-name')).toHaveText('Lifecycle Work');
    await expect(rowInfo.locator('details')).toHaveCount(0);
    await expect(rowInfo.locator('.work-info-actions > button')).toHaveCount(3);
    await expect(rowInfo.locator('.work-info-actions [data-action=work-history]')).toBeVisible();
    await expect(rowInfo.locator('.work-info-actions [data-action=find-previous-export]')).toBeVisible();
    await expect(rowInfo.locator('.work-info-actions [data-action=find-work-task]')).toBeVisible();
    await expect(rowInfo.locator('[data-action=work-history]')).toHaveAttribute('data-id', workId);
    await expect(rowInfo.locator('[data-action=find-previous-export]')).toHaveAttribute('data-id', workId);
    await expect(rowInfo.locator('[data-action=find-work-task]')).toHaveAttribute('data-id', workId);
    await expect(rowInfo.locator('.work-info-properties code').first()).toHaveText(workId);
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
    await page.locator('#modal [data-action=operation]').first().click();
    await expect(page.locator('#modal .phase-track')).toContainText('pending');
    await page.getByRole('button',{name:'Close dialog'}).click();
    await page.getByRole('button',{name:'Work options'}).click();
    await page.locator('[role=menu] [data-action=export]').click();
    assert.equal(exportCalls, 0, 'running Work export submitted implicitly');
    const stopDialog = page.locator('#modal[role=dialog]');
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
    await expect(page.locator('#modal')).toContainText('Stop failed');
    await expect(page.locator('#modal .export-snapshot')).toHaveCount(0);
    await page.getByRole('button',{name:'Close dialog'}).click();
    await page.getByRole('button',{name:'Work options'}).click();
    await page.locator('[role=menu] [data-action=work-info]').click();
    const headerInfo = page.locator('#modal.work-info-popover');
    await expect(headerInfo).toBeVisible();
    await expect(headerInfo.locator('details')).toHaveCount(0);
    await expect(headerInfo.locator('.work-info-actions > button')).toHaveCount(3);
    await expect(headerInfo.locator('.work-info-actions [data-action=work-history]')).toBeVisible();
    await expect(headerInfo.locator('.work-info-actions [data-action=find-previous-export]')).toBeVisible();
    await expect(headerInfo.locator('.work-info-actions [data-action=find-work-task]')).toBeVisible();
    await expect(headerInfo.locator('[data-action=find-previous-export]')).toHaveAttribute('data-id', workId);
    await expect(headerInfo.locator('.work-info-properties code').first()).toHaveText(workId);
    await page.keyboard.press('Escape');
    await expect(headerTrigger).toBeFocused();
    await headerTrigger.click();
    await page.locator('[role=menu] [data-action=work-info]').click();
    await page.locator('#modal [data-action=find-previous-export]').click();
    const originalStop = page.locator('#modal [data-action="operation"][data-id="stop-failed-1234"]');
    await expect(originalStop).toBeVisible();
    assert.equal(exportCalls, 0, 'failed original Stop must never advance to Export');
    assert.equal(snapshotDownloads, 0, 'failed original Stop must never download a snapshot');
    await originalStop.click();
    await expect(page.locator('#modal .phase-track')).toContainText('failed');
    await expect(page.locator('#modal')).toContainText('Stop failed');
    await expect(page.locator('#modal')).toContainText('stop-failed-1234');
    await page.getByRole('button',{name:'Close dialog'}).click();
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
    await expect(page.locator('#modal .phase-track')).toContainText('succeeded');
    assert.deepEqual(submitted, ['start','stop','delete']);
    await page.getByRole('button',{name:'Close dialog'}).click();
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
    const row = (id: string) => page.locator(`.work-row:has(> [data-work-command="row"][data-work-id="${id}"])`);
    const menuFor = (id: string) => page.locator(`[role="menu"][data-menu-scope="work-row"][data-menu-work="${id}"]`);
    // The directory renders icon-only controls; the accessible name is what stays stable.
    const expected: Record<string, { status: string; action: string; command: string; href?: string; canStop: boolean }> = {
      [ready.id]: { status: "Ready", action: "Open Work", command: "open-work", href: `#/work/${encodeURIComponent(ready.id)}`, canStop: true },
      [stopped.id]: { status: "Stopped", action: "Start Work", command: "start-work", canStop: false },
      [checking.id]: { status: "Work status not confirmed", action: "Check status", command: "check-work", canStop: false },
      [failed.id]: { status: "Failed", action: "Retry Work", command: "start-work", canStop: false },
    };
    const setLayout = async (layout: "list" | "grid") => {
      await page.locator(`[data-action="works-layout"][data-layout="${layout}"]`).click();
      await expect(page.locator(`[data-action="works-layout"][data-layout="${layout}"]`)).toHaveAttribute("aria-pressed", "true");
      if (layout === "grid") await expect(page.locator(".work-table")).toHaveClass(/work-grid/);
      else await expect(page.locator(".work-table")).not.toHaveClass(/work-grid/);
    };
    const readGeometry = () => page.evaluate(() => {
      const rect = (element: Element) => {
        const box = element.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height,
          centerX: box.left + box.width / 2, centerY: box.top + box.height / 2 };
      };
      return [...document.querySelectorAll(".work-row")].map(card => {
        const title = card.querySelector(".work-name")!;
        const name = card.querySelector(".work-name strong") as HTMLElement;
        const identifier = card.querySelector(".work-name small") as HTMLElement;
        const status = card.querySelector(".work-status")!;
        const statusLabel = card.querySelector(".work-status .status")!;
        const quick = card.children[2]!;
        const action = quick.querySelector(".button") ?? quick;
        const actionIcon = action.querySelector("svg");
        const mount = card.querySelector('[data-work-command="row"]')!;
        const trigger = mount.querySelector('[data-action="work-menu"]')!;
        const icon = trigger.querySelector("svg")!;
        const nameStyle = getComputedStyle(name);
        const dots = [...icon.querySelectorAll("circle")].map(circle => {
          const box = rect(circle);
          return { x: box.centerX, y: box.centerY };
        });
        return {
          id: mount.getAttribute("data-work-id"), card: rect(card), title: rect(title),
          status: rect(status), quick: rect(quick), action: rect(action), actionIcon: actionIcon ? rect(actionIcon) : undefined,
          trigger: rect(trigger), dots,
          text: { id: identifier.textContent?.trim() ?? "", status: statusLabel.textContent?.trim() ?? "" },
          actionName: action.getAttribute("aria-label")?.replace(/\s+/g, " ").trim() ?? "",
          actionText: action.textContent?.replace(/\s+/g, " ").trim() ?? "",
          actionTip: action.getAttribute("data-ui-tip")?.replace(/\s+/g, " ").trim() ?? "",
          actionCommand: action.getAttribute("data-action") ?? "",
          actionTarget: action.getAttribute("data-id"),
          actionTag: action.tagName.toLowerCase(),
          actionHref: action.getAttribute("href"),
          style: { identifierDisplay: getComputedStyle(identifier).display, overflow: nameStyle.overflow,
            textOverflow: nameStyle.textOverflow, whiteSpace: nameStyle.whiteSpace,
            cardOverflowX: card.scrollWidth - card.clientWidth, nameClipped: name.scrollWidth > name.clientWidth + 1 },
        };
      });
    });
    const overlaps = (a: { left: number; right: number; top: number; bottom: number }, b: { left: number; right: number; top: number; bottom: number }) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    const assertGeometry = async (layout: "list" | "grid", width: number) => {
      const geometry = await readGeometry();
      assert.equal(geometry.length, 4);
      const rightMargins = geometry.map(value => value.card.right - value.trigger.right);
      const statusLefts = geometry.map(value => value.status.left - value.card.left);
      const actionRights = geometry.map(value => value.card.right - value.quick.right);
      const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
      assert.ok(spread(rightMargins) <= 0.75, `${layout} ${width}: menu right margins differ: ${JSON.stringify(rightMargins)}`);
      assert.ok(spread(statusLefts) <= 0.75, `${layout} ${width}: status slots differ: ${JSON.stringify(statusLefts)}`);
      assert.ok(spread(actionRights) <= 0.75, `${layout} ${width}: quick action slots differ: ${JSON.stringify(actionRights)}`);
      assert.ok(rightMargins.every(value => value > 8), `${layout} ${width}: menu lost its fixed edge`);
      const cardLefts = new Set(geometry.map(value => Math.round(value.card.left)));
      if (layout === "grid" && width === 1440) assert.ok(cardLefts.size > 1, "desktop grid did not form multiple columns");
      if (width === 360) assert.equal(cardLefts.size, 1, `${layout} 360: expected one card column`);
      for (const value of geometry) {
        assert.ok(value.trigger.width >= 39.5 && value.trigger.width <= 40.5, `${layout} ${width}: menu hit area is not 40px`);
        assert.ok(value.trigger.height >= 39.5 && value.trigger.height <= 40.5, `${layout} ${width}: menu hit area height is not 40px`);
        assert.equal(value.dots.length, 3, `${layout} ${width}: menu icon does not have three dots`);
        const [left, middle, right] = value.dots;
        const gapA = middle!.x - left!.x;
        const gapB = right!.x - middle!.x;
        assert.ok(gapA > 0 && Math.abs(gapA - gapB) <= 0.1, `${layout} ${width}: menu dots are not equally spaced`);
        assert.ok(Math.abs(middle!.x - value.trigger.centerX) <= 0.75, `${layout} ${width}: menu dots are not horizontally centered`);
        assert.ok(value.dots.every(dot => Math.abs(dot.y - value.trigger.centerY) <= 0.75), `${layout} ${width}: menu dots are not vertically centered`);
        const wanted = expected[value.id!]!;
        assert.equal(value.text.id, value.id, `${layout} ${width}: Work identifier changed`);
        assert.equal(value.text.status, wanted.status, `${layout} ${width}: status label changed`);
        assert.equal(value.actionName, wanted.action, `${layout} ${width}: quick action accessible name changed`);
        assert.equal(value.actionText, "", `${layout} ${width}: quick action is not icon-only`);
        assert.equal(value.actionTip, wanted.action, `${layout} ${width}: quick action hover/focus tip changed`);
        assert.equal(value.actionCommand, wanted.command, `${layout} ${width}: quick action command changed`);
        assert.equal(value.actionTarget, value.id, `${layout} ${width}: quick action targets another Work`);
        assert.ok(value.actionIcon, `${layout} ${width}: quick action lost its icon`);
        if (wanted.href) {
          assert.equal(value.actionTag, "a", `${layout} ${width}: Open Work is not a real link`);
          assert.equal(value.actionHref, wanted.href, `${layout} ${width}: Open Work link no longer opens its Work`);
        } else {
          assert.equal(value.actionTag, "button", `${layout} ${width}: ${wanted.action} is not a button`);
          assert.equal(value.actionHref, null, `${layout} ${width}: ${wanted.action} is a link`);
        }
        assert.ok(value.actionIcon!.left >= value.action.left - 0.5 && value.actionIcon!.right <= value.action.right + 0.5
          && value.actionIcon!.top >= value.action.top - 0.5 && value.actionIcon!.bottom <= value.action.bottom + 0.5,
          `${layout} ${width}: quick action icon is clipped`);
        assert.ok(value.style.cardOverflowX <= 1, `${layout} ${width}: row overflows horizontally`);
        assert.ok(!overlaps(value.title, value.trigger), `${layout} ${width}: title overlaps the menu`);
        assert.ok(!overlaps(value.status, value.trigger), `${layout} ${width}: status overlaps the menu`);
        assert.ok(!overlaps(value.action, value.trigger), `${layout} ${width}: quick action overlaps the menu`);
        if (layout === "grid") {
          assert.ok(value.title.right <= value.trigger.left + 0.75, "grid title does not stop before the menu slot");
          assert.ok(value.status.top >= value.title.bottom - 0.75, "grid status is not on the lower row");
          assert.ok(value.action.top >= value.title.bottom - 0.75, "grid quick action is not on the lower row");
          assert.ok(value.status.right <= value.action.left + 0.75, "grid status overlaps the quick action");
          assert.ok(Math.abs(value.trigger.centerY - value.title.centerY) <= 0.75, "grid menu is not centered on the title row");
          assert.ok(Math.abs(value.action.right - value.trigger.right) <= 0.75, "grid quick action and menu do not share the fixed edge");
          assert.equal(value.style.identifierDisplay, "block", "grid hides the Work identifier");
          assert.equal(value.style.overflow, "hidden", "grid name does not clip");
          assert.equal(value.style.textOverflow, "ellipsis", "grid name does not ellipsize");
          assert.equal(value.style.whiteSpace, "nowrap", "grid name wraps instead of truncating");
        } else {
          assert.ok(Math.abs(value.trigger.centerY - value.quick.centerY) <= 1.5, "list menu is not aligned with the quick action row");
          assert.ok(!overlaps(value.title, value.status), "list title overlaps status");
          assert.ok(!overlaps(value.title, value.action), "list title overlaps the quick action");
          assert.ok(!overlaps(value.status, value.action), "list status overlaps the quick action");
          if (width === 360) assert.ok(value.status.top >= value.title.bottom - 0.75, "narrow list status is not on the lower row");
          assert.equal(value.style.identifierDisplay, "block", `${width}px list hides the Work identifier`);
        }
      }
      if (layout === "grid" || width === 360) {
        assert.equal(geometry.find(value => value.id === ready.id)?.style.nameClipped, true,
          `${layout} ${width}: the long Work name was not truncated`);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1), true,
        `${layout} ${width}: page overflows horizontally`);
    };
    const assertToolbarIconControls = async (layout: "list" | "grid", width: number) => {
      const controls = await page.evaluate(() =>
        [".works-toolbar .actions > [data-action=\"import\"]", ".works-toolbar [data-action=\"works-layout\"]", ".works-toolbar [data-action=\"retry-works\"]"]
          .flatMap(selector => [...document.querySelectorAll<HTMLElement>(selector)])
          .map(element => ({ action: element.getAttribute("data-action") ?? "",
            name: element.getAttribute("aria-label")?.replace(/\s+/g, " ").trim() ?? "",
            tip: element.getAttribute("data-ui-tip")?.replace(/\s+/g, " ").trim() ?? "",
            text: element.textContent?.replace(/\s+/g, " ").trim() ?? "" })));
      assert.ok(controls.length >= 4, `${layout} ${width}: directory toolbar controls are missing`);
      for (const control of controls) {
        assert.ok(control.name.length > 0, `${layout} ${width}: ${control.action} has no accessible name`);
        assert.equal(control.tip, control.name, `${layout} ${width}: ${control.action} hover/focus tip changed`);
        assert.equal(control.text, "", `${layout} ${width}: ${control.action} is not icon-only`);
      }
      const newWork = page.locator('.works-toolbar [data-action="new-work"]');
      await expect(newWork).toHaveCount(1);
      const newWorkName = await newWork.getAttribute("aria-label");
      assert.ok(newWorkName, `${layout} ${width}: new-work has no accessible name`);
      assert.equal((await newWork.innerText()).replace(/\s+/g, " ").trim(), newWorkName, `${layout} ${width}: new-work visible text differs from its accessible name`);
      assert.equal(await newWork.getAttribute("data-ui-tip"), newWorkName, `${layout} ${width}: new-work tip changed`);
      assert.equal(await newWork.locator("svg").count(), 1, `${layout} ${width}: new-work lost its plus icon`);
      assert.equal(await newWork.evaluate(node => node.classList.contains("icon-button")), false, `${layout} ${width}: new-work is still icon-only`);
      assert.equal(await newWork.evaluate(node => node.classList.contains("primary")), true, `${layout} ${width}: new-work is not the primary action`);
    };
    const screenshot = async (layout: "list" | "grid", width: number, scheme: "light" | "dark") => {
      await page.screenshot({ path: join(screenshotDirectory, `works-${layout}-${width}-${scheme}.png`), fullPage: true });
    };
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const layout of ["list", "grid"] as const) for (const width of [1440, 360]) {
        await page.setViewportSize({ width, height: 900 });
        await setLayout(layout);
        await assertGeometry(layout, width);
        await assertToolbarIconControls(layout, width);
        await screenshot(layout, width, scheme);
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
    const assertFilteredWork = async (layout: "list" | "grid") => {
      await expect(rows).toHaveCount(1);
      const filtered = (await readGeometry()).find(value => value.id === failed.id);
      assert.ok(filtered, `${layout}: the searched Work row is missing`);
      assert.equal(filtered.text.status, expected[failed.id]!.status, `${layout}: searched status changed`);
      assert.equal(filtered.actionName, expected[failed.id]!.action, `${layout}: searched quick action changed`);
      const clear = page.locator('.works-toolbar [data-action="clear-search"]');
      await expect(clear).toHaveAttribute("aria-label", "Clear search");
      await expect(clear).toHaveAttribute("data-ui-tip", "Clear search");
      assert.equal((await clear.textContent())?.trim(), "", `${layout}: clear search is not icon-only`);
      const { trigger, menu } = await openMenu(failed.id);
      assert.deepEqual(await menu.locator('[role="menuitem"]').evaluateAll(items => items.map(item => item.getAttribute("data-action"))),
        ["settings", "work-info", "export", "delete-work"], `${layout}: searched Work commands changed`);
      await closeMenu(trigger, menu, `${layout} search`);
    };
    const openAndCloseMenu = async (layout: "list" | "grid", width: number) => {
      await setLayout(layout);
      for (const id of [ready.id, stopped.id]) {
        const { trigger, menu } = await openMenu(id);
        await expect(menu.locator('[data-action="work-info"]')).toBeVisible();
        assert.equal(await menu.locator('[data-action="stop-work"]').count(), expected[id]!.canStop ? 1 : 0, `${layout} ${width}: ${id} stop admission changed`);
        await closeMenu(trigger, menu, `${layout} ${width}`);
      }
    };
    for (const layout of ["list", "grid"] as const) for (const width of [1440, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await openAndCloseMenu(layout, width);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await setLayout("grid");
    await expect(row(checking.id).getByRole("button", { name: "Check status", exact: true })).toBeVisible();
    const searchUrl = page.url();
    await page.locator("#search").fill("Runtime recovery");
    await assertFilteredWork("grid");
    await setLayout("list");
    await assertFilteredWork("list");
    assert.equal(await page.locator("#search").inputValue(), "Runtime recovery");
    await setLayout("grid");
    await assertFilteredWork("grid");
    assert.equal(mutations.length, 0, "search or layout switching wrote to Core");
    assert.equal(page.url(), searchUrl, "search or layout switching navigated");
    await page.locator("#search").fill("");
    await expect(rows).toHaveCount(4);
    await page.setViewportSize({ width: 360, height: 900 });
    await setLayout("list");
    await row(stopped.id).getByRole("button", { name: "Start Work", exact: true }).click();
    await expect.poll(() => mutations.filter(value => value.path === `/api/v1/works/${stopped.id}/start`).length).toBe(1);
    assert.equal(page.url().includes("#/work/"), false, "Start Work navigated to the Work");
    await expect(page.locator(".works-page")).toBeVisible();
    await setLayout("grid");
    await row(failed.id).getByRole("button", { name: "Retry Work", exact: true }).click();
    await expect.poll(() => mutations.filter(value => value.path === `/api/v1/works/${failed.id}/retry`).length).toBe(1);
    assert.equal(page.url().includes("#/work/"), false, "Retry Work navigated to the Work");
    await expect(page.locator(".works-page")).toBeVisible();
    assert.deepEqual(mutations.map(value => value.path), [
      `/api/v1/works/${stopped.id}/start`,
      `/api/v1/works/${failed.id}/retry`,
    ]);
    // Open Work stays a real link to the original Work and never runs a lifecycle action.
    const openQuick = page.locator(`.work-row:has(> [data-work-command="row"][data-work-id="${ready.id}"]) [data-action="open-work"].work-open`);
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

test("browser opens a running Work Service in an iframe and a separate local tab", async () => {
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
    if (request.url === `/api/v1/works/${workId}/models`) return response.end(JSON.stringify({models:[{modelRef:"model-test-0000000001",label:"Test model",provider:"fixture",model:"one"}],defaultModel:{modelRef:null,label:"Work model",provider:"fixture",model:"one"},availability:"available",checkedAt:new Date().toISOString()}));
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
    if (request.url === `/api/v1/works/${workId}/sessions/session-12345678`)
      return response.end(JSON.stringify({session:{workId,sessionId:request.url!.split("/").at(-1),modelPreference:null,source:{kind:"chat"}},messages:[],runs:[]}));
    if (request.url === `/api/v1/works/${workId}/sessions/session-new-1234`)
      return response.end(JSON.stringify({session:{workId,sessionId:request.url!.split("/").at(-1),modelPreference:null,source:{kind:"chat"}},messages:[],runs:[]}));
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
        text: { delta: "Cannot read /private: the path is not accessible. No page data was synchronized." } } })}\n`);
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
      return response.end(`${JSON.stringify({ sequence: "1", kind: { $case: "text", text: { delta: runAnswer } } })}\n${JSON.stringify({ sequence: "2", kind: { $case: "state", state: { state: 2 } } })}\n`);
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
    await page.getByRole('button', {name: 'Service options', exact: true}).click();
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
      await expect(page.getByRole('button',{name:'Back to Works',exact:true})).toBeVisible();
      await expect(page.locator('.brand')).toHaveCount(0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), true);
      await page.screenshot({path:join(screenshots,`desktop-work-${width}.png`),fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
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
    await completedExecution.locator('[data-action="run-details"]').click();
    await expect(page.locator('#modal dl dd').first()).toHaveText('succeeded');
    await page.locator('#modal .modal-footer').getByRole('button',{name:'Close',exact:true}).click();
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
    await expect(page.locator('#modal')).toHaveAttribute('aria-modal', 'false');
    await expect(page.locator('#modal')).toContainText('Inspect first page');
    await page.locator('#pi-service-filter').selectOption({ label: 'Notes' });
    await expect(page.locator('#modal')).toContainText('Inspect first page');
    await page.locator('[data-action=next-pi-requests]').click();
    await expect(page.locator('#modal')).toContainText('Inspect second page');
    await page.locator('[data-action=pi-request-detail][data-id=request-second]').click();
    await expect(page.locator('#modal')).toContainText('Synthetic result');
    await expect(page.locator('#modal')).toContainText('Notes');
    await page.locator('[data-action=back-pi-requests]').click();
    await expect(page.locator('#modal')).toContainText('Inspect second page');
    await page.locator('#modal').getByRole('button', { name: 'Close dialog' }).click();
    assert.equal(await page.locator('iframe').evaluate(frame => frame === (window as any).__inspectorFrame), true);
    assert.equal(await page.frameLocator('iframe').locator('body').evaluate(() => document === (window as any).__inspectorDocument), true);
    await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Notes app' })).toBeVisible();
    await expect(page.locator('#composer')).toHaveValue('Draft retained while inspecting');
    await expect(page.locator('#messages')).toHaveAttribute('data-reading-key', sessionKey!);
    assert.equal(await page.locator('#messages').evaluate(element => element.scrollTop), readingPosition);
    assert.equal(appRootLoads, roots, 'Request inspector reloaded the Service iframe');
    for (const width of [1440,390]) { await page.setViewportSize({width,height:900}); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
    await page.getByRole('button',{name:'Back to Works',exact:true}).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.works-page')).toBeVisible();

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
  test(`browser Service Stop Start barrier: ${ordering}`, async () => {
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
      if (path.endsWith('/chat-capabilities')) return json({contractVersion:1});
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
      await expect(page.locator('#modal .operation-work-status')).toContainText('Stopped');
      await page.locator('#modal').getByRole('button',{name:'Close dialog'}).click();
      await expect(page.locator('iframe')).toHaveCount(0);
      await page.getByRole('button',{name:'Start Work',exact:true}).first().click();
      if (ordering === 'unmounted-before-entry') {
        await observeServiceBarrier(entryGate, 'entryGate');
        await page.getByRole('button',{name:'Chat',exact:true}).click();
        await expect(page.locator('iframe')).toHaveCount(0);
        entryGate.release();
        await observeServiceBarrier(newProbe, 'newProbe');
        assert.equal(redeems,initialRedeems,'no iframe mounted, so new ticket is still unredeemed');
        await page.getByRole('button',{name:'Services',exact:true}).click();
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
