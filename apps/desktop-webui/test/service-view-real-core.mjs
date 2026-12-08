import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

// Runs inside real-core.mjs's isolated installation and exact-label cleanup.
export async function serviceViewAcceptance({ page, coreUrl, uiUrl, token, api, waitFor, image }) {
  const call = async (method, path, body, status = 200) => {
    const result = await api(coreUrl, token, method, path, body);
    assert.equal(result.status, status, JSON.stringify(result.data));
    return result.data;
  };
  const operation = receipt => waitFor(async () => {
    const value = await call('GET', `/api/v1/operations/${receipt.operationId}`);
    assert.notEqual(value.state, 'failed', JSON.stringify(value.error));
    return value.state === 'succeeded';
  }, 'Service view fixture operation', 180000);
  const created = await call('POST', '/api/v1/works', { name: 'Service view acceptance', skills: [], packages: [], idempotencyKey: 'service-view-work' }, 202);
  await operation(created);
  const id = created.workId, path = `/api/v1/works/${id}`;
  const services = [];
  for (const name of ['view-a', 'view-b']) {
    const program = `const http=require('node:http'),crypto=require('node:crypto');http.createServer((req,res)=>{if(req.url==='/health'){res.end('ok');return;}res.setHeader('content-type','text/html');res.end('<html><body data-document="'+crypto.randomUUID()+'"><h1>${name}</h1><input aria-label="Application draft"></body></html>');}).listen(8099,'0.0.0.0');`;
    const receipt = await call('POST', path + '/services', { definition: { name, image: { reference: image }, command: 'node', args: ['-e', program], workingDirectory: '/var/data/workspace', mounts: [{ source: 'workspace', target: '/var/data/workspace', readOnly: false }], ports: [{ name: 'web', protocol: 'tcp', containerPort: 8099 }], readiness: { kind: 'http', portName: 'web', path: '/health', deadlineMs: 10000 } }, idempotencyKey: name }, 202);
    await operation(receipt);
    services.push(receipt.serviceId);
  }
  const [a, b] = services;
  const open = async target => {
    await target.setViewportSize({ width: 1920, height: 1080 });
    await target.goto(new URL(`/#/work/${id}`, target === page ? page.url() : uiUrl).href);
    if (await target.getByLabel('Password').isVisible()) {
      await target.getByRole('textbox', { name: 'Account', exact: true }).fill('admin');
      await target.getByLabel('Password').fill('real-browser-admin-password');
      await target.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(target.locator('.works-page')).toBeVisible();
      await target.goto(new URL(`/#/work/${id}`, uiUrl).href);
    }
    await expect(target.getByRole('heading', { name: 'Service view acceptance', exact: true })).toBeVisible({ timeout: 30000 });
    await expect(target.frameLocator('iframe').getByRole('heading', { name: 'view-a', exact: true })).toBeVisible();
  };
  const documentId = target => target.frameLocator('iframe').locator('body').getAttribute('data-document');
  const settled = runId => waitFor(async () => {
    const run = await call('GET', path + '/runs/' + runId);
    if (run.state < 4) return false;
    assert.equal(run.state, 4, JSON.stringify(run.error));
    return run;
  }, 'actual SDK Service view Run', 30000);
  const send = async (target, action, serviceId) => {
    const response = target.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/works/${id}/runs`));
    await target.locator('#composer').fill(`service view ${action} ${serviceId} 8099`);
    await expect(target.locator('[data-action=send-message]')).toBeEnabled();
    await target.locator('[data-action=send-message]').click();
    const receipt = await response;
    assert.equal(receipt.status(), 202, await receipt.text());
    const run = (await receipt.json()).run;
    await settled(run.runId);
    // Private Core APIs require the desktop client marker and reject browser-style Authorization.
    const events = await fetch(coreUrl + path + '/runs/' + run.runId + '/events?after=0', { headers: { 'X-Piwork-Core-Client': '2' } });
    assert.equal(events.status, 200);
    const output = await events.text();
    assert.ok(output.includes(`service_${action}`) && output.includes('piwork.service-view'), 'real SDK tool result must cross the Core event projection');
    return run;
  };
  // Service Header owns the only Show/Hide Chat control. The independent Service
  // route is reached only through the production header entry and never carries
  // a chat panel or split. Toggling or opening the shell must not replace the
  // mounted Service iframe, reload its document, or drop drafts.
  const serviceShell = async (target, serviceId, mode) => {
    const frame = target.frameLocator('iframe');
    const frames = target.locator('iframe[data-service-key]');
    const toggle = target.locator('.service-toolbar [data-action=toggle-workspace-chat]');
    const originalDoc = await documentId(target);
    const composerDraft = 'Keep the Piwork chat draft across the Service Header toggle';
    const applicationDraft = 'Keep the application draft across the Service Header toggle';
    await target.setViewportSize({ width: 1440, height: 900 });
    await expect(target.locator('.work-tabs')).toBeVisible();
    await expect(frames).toHaveCount(1);
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-label', 'Hide chat');
    assert.equal(await target.locator('[data-action=toggle-workspace-chat]').count(), 1, 'Show/Hide Chat is owned by the Service Header only');
    assert.equal(await target.locator('.work-header [data-action=toggle-workspace-chat], #workspace-chat [data-action=toggle-workspace-chat]').count(), 0, 'the Work header and chat panel must not duplicate the Service Header toggle');
    await target.evaluate(() => { window.__piworkServiceFrame = document.querySelector('iframe[data-service-key]'); });
    const entry = await frames.getAttribute('src');
    await target.locator('#composer').fill(composerDraft);
    await frame.getByLabel('Application draft').fill(applicationDraft);
    const hidden = async () => {
      await expect(toggle).toHaveAttribute('aria-label', 'Show chat');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(target.locator('.work-layout')).toHaveClass(/chat-hidden/);
      assert.equal(await target.locator('#workspace-chat').evaluate(node => node.inert), true);
    };
    const shown = async () => {
      await expect(toggle).toHaveAttribute('aria-label', 'Hide chat');
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      assert.equal(await target.locator('#workspace-chat').evaluate(node => node.inert), false);
    };
    const retained = async label => {
      assert.equal(await target.evaluate(() => window.__piworkServiceFrame === document.querySelector('iframe[data-service-key]')), true, `${label}: the Service iframe node must not be replaced`);
      await expect(frames).toHaveCount(1);
      assert.equal(await frames.getAttribute('src'), entry, `${label}: the Service entry URL must not change`);
      assert.equal(await documentId(target), originalDoc, `${label}: the Service document must not reload`);
      await expect(frame.getByLabel('Application draft')).toHaveValue(applicationDraft, `${label}: the application draft must remain`);
      await expect(target.locator('#composer')).toHaveValue(composerDraft, `${label}: the Piwork draft must remain`);
    };
    await toggle.click();
    await hidden();
    await retained('wide hidden');
    await target.screenshot({ path: '/tmp/piwork-asvc-shell-wide-hidden.png', fullPage: true });
    await toggle.click();
    await shown();
    await retained('wide shown');
    // Narrow representative: the same header toggle restores the Service before the chat panel.
    await target.setViewportSize({ width: 360, height: 760 });
    await hidden();
    await retained('narrow hidden');
    await toggle.click();
    await shown();
    await expect(target.locator('.work-layout')).toHaveClass(/narrow-chat/);
    await expect(target.locator('.service-viewport')).toBeHidden();
    await retained('narrow shown');
    await target.screenshot({ path: '/tmp/piwork-asvc-shell-narrow-chat.png', fullPage: true });
    await toggle.click();
    await hidden();
    await retained('narrow restored');
    await target.setViewportSize({ width: 1440, height: 900 });
    await shown();
    // Production Service Header entry: the new tab keeps the safe local route.
    const [shell] = await Promise.all([target.waitForEvent('popup'), target.locator('.service-toolbar [data-action=open-app]').click()]);
    try {
      await expect(shell.locator('.work-header')).toBeVisible({ timeout: 30000 });
      const url = new URL(shell.url());
      assert.equal(url.pathname, `/works/${encodeURIComponent(id)}/services/${encodeURIComponent(serviceId)}`, 'the Service Header entry must open the production local Service route');
      assert.equal(url.searchParams.get('port'), '8099');
      assert.equal(await shell.evaluate(() => window.opener), null, 'the independent shell must not retain an opener');
      await expect(shell.locator('.standalone-label')).toContainText('Independent application window');
      await expect(shell.locator('.work-tabs')).toHaveCount(0);
      await expect(shell.locator('.work-layout')).toHaveCount(0);
      await expect(shell.locator('#workspace-chat, #workspace-splitter, #composer, [data-action=toggle-workspace-chat], [data-action=tab-Chat]')).toHaveCount(0);
      await expect(shell.locator('[data-action=back-work]')).toHaveAttribute('aria-label', 'Back to Work');
      await expect(shell.frameLocator('iframe[data-service-key]').getByRole('heading', { name: 'view-b', exact: true })).toBeVisible();
      const shellDocument = await shell.frameLocator('iframe[data-service-key]').locator('body').getAttribute('data-document');
      assert.ok(shellDocument, 'the independent tab must mount the Service document');
      assert.notEqual(shellDocument, originalDoc, 'the independent tab owns a separate Service document');
      await shell.screenshot({ path: '/tmp/piwork-asvc-independent-wide.png', fullPage: true });
      await retained('after opening the independent tab');
      // Narrow independent shell keeps the one-way Back to Work and no chat/split.
      await shell.setViewportSize({ width: 360, height: 760 });
      await expect(shell.locator('.work-tabs')).toHaveCount(0);
      await expect(shell.locator('#workspace-chat, #workspace-splitter, #composer')).toHaveCount(0);
      await expect(shell.frameLocator('iframe[data-service-key]').getByRole('heading', { name: 'view-b', exact: true })).toBeVisible();
      const back = shell.locator('[data-action=back-work]');
      await expect(back).toBeVisible();
      assert.ok(await back.boundingBox(), 'Back to Work must stay reachable at 360px');
      await shell.screenshot({ path: '/tmp/piwork-asvc-independent-narrow.png', fullPage: true });
      await back.click();
      await expect(shell).toHaveURL(new RegExp(`#/work/${id}$`));
      await expect(shell.locator('.work-tabs')).toBeVisible();
      await expect(shell.locator('.work-header h1')).toHaveText('Service view acceptance');
      await expect(shell.locator('#workspace-chat')).toHaveCount(1);
      console.log(JSON.stringify({ result: 'Independent Service shell entry passed', mode, route: url.pathname, opener: null, chatSplitRemoved: true, backToWork: true, narrow: true, sameFrameNode: true, sameDocument: true, draftsRetained: true, englishWideAndNarrow: true }));
    } finally { await shell.close(); }
    await retained('after closing the independent tab');
  };
  const inspect = async (target, observer, mode) => {
    await open(target);
    await observer.goto(new URL(`/#/work/${id}`, target.url()).href);
    await expect(observer.frameLocator('iframe').getByRole('heading', { name: 'view-a', exact: true })).toBeVisible();
    const originalObserver = await documentId(observer);
    await send(target, 'select', b);
    await expect(target.locator('#service-select')).toHaveAttribute('data-service-id', b);
    await expect(target.frameLocator('iframe').getByRole('heading', { name: 'view-b', exact: true })).toBeVisible();
    await expect(target.locator('#app')).toHaveAttribute('data-layout', 'workspace');
    const first = await documentId(target);
    await target.frameLocator('iframe').getByLabel('Application draft').fill('keep until explicit refresh');
    await send(target, 'select', b);
    assert.equal(await documentId(target), first);
    await expect(target.frameLocator('iframe').getByLabel('Application draft')).toHaveValue('keep until explicit refresh');
    await target.evaluate(() => { window.serviceViewComposer = document.querySelector('#composer'); });
    await send(target, 'refresh', b);
    await expect.poll(() => documentId(target)).not.toBe(first);
    await expect(target.frameLocator('iframe').getByLabel('Application draft')).toHaveValue('');
    assert.equal(await target.evaluate(() => window.serviceViewComposer === document.querySelector('#composer')), true);
    await expect(target.locator('#modal')).toHaveCount(0);
    const refreshed = await documentId(target);
    await send(target, 'refresh', a);
    assert.equal(await documentId(target), refreshed);
    await expect(observer.locator('#service-select')).toHaveAttribute('data-service-id', a);
    assert.equal(await documentId(observer), originalObserver);
    // This raw API submission has no originating browser; observers cannot adopt it.
    const sessions = await call('GET', path + '/sessions');
    const foreign = (await call('POST', path + '/runs', { sessionId: sessions.sessions[0].sessionId, prompt: `service view refresh ${b} 8099`, inputMode: 'text', submissionKey: `foreign-view-${mode}` }, 202)).run;
    await settled(foreign.runId);
    await target.evaluate(async ({ id, run }) => {
      const { adapter } = await import('/desktop/browser/adapter.js');
      await adapter.loadRunDetails(id, run);
    }, { id, run: foreign.runId });
    assert.equal(await documentId(target), refreshed);
    await serviceShell(target, b, mode);
    const filePath = path + '/files/ui-consistency.txt';
    const original = '\nOriginal UI verification file.\n';
    const createdFile = await fetch(coreUrl + filePath, {
      method: 'PUT', headers: { 'X-Piwork-Core-Client': '2', 'If-None-Match': '*', 'Content-Type': 'application/octet-stream' }, body: original,
    });
    // The other browser mode exercises the same retained Work and file.
    assert.ok([201, 204, 412].includes(createdFile.status), 'real file creation must be confirmed or already present');
    await target.locator('[data-action=tab-Files]').click();
    await expect(target.locator('.files-toolbar')).toHaveCSS('height', '44px');
    await target.locator('[data-action=open-file][data-path="/ui-consistency.txt"]').click();
    const editor = target.locator('#file-editor');
    await expect(editor).toBeVisible();
    await expect(target.locator('.file-target-toolbar')).toHaveCSS('height', '44px');
    const edited = `\nVerified ${mode} file save.\n`;
    await editor.fill(edited);
    await target.locator('[data-action=close-file]').click();
    await expect(target.locator('#modal')).toContainText('Save your file changes?');
    await target.getByRole('button', { name: 'Keep editing', exact: true }).click();
    await expect(editor).toHaveValue(edited);
    await target.locator('[data-action=save-file]').click();
    await expect(target.locator('.file-target-toolbar')).toContainText('Saved');
    const savedFile = await fetch(coreUrl + filePath, { headers: { 'X-Piwork-Core-Client': '2' } });
    assert.equal(savedFile.status, 200);
    assert.equal(await savedFile.text(), edited);
    await target.locator('[data-action=work-menu]').click();
    await target.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
    await target.locator('[data-action=settings-section][data-tab="AGENTS.md"]').click();
    const agents = target.locator('#agents-editor');
    const savedAgents = await agents.inputValue();
    const draftAgents = savedAgents + '\nUI verification draft.\n';
    await agents.fill(draftAgents);
    await target.locator('[data-action=settings-section][data-tab="Skills"]').click();
    await target.locator('[data-action=settings-section][data-tab="AGENTS.md"]').click();
    await expect(agents).toHaveValue(draftAgents);
    await target.locator('[data-action=back-work]').click();
    await expect(target.locator('#modal')).toContainText('Save configuration changes?');
    await target.getByRole('button', { name: 'Keep editing', exact: true }).click();
    await expect(agents).toHaveValue(draftAgents);
    await target.locator('[data-action=back-work]').click();
    await target.locator('[data-action=dirty-config-discard]').click();
    const stylesheet = await target.locator('link[rel=stylesheet]').first().getAttribute('href');
    assert.ok(stylesheet);
    for (const [resource, mime] of [['/desktop/browser/i18n.js', /javascript/], [stylesheet, /text\/css/]]) {
      const staticResponse = await target.request.get(new URL(resource, target.url()).href);
      assert.equal(staticResponse.status(), 200);
      assert.match(staticResponse.headers()['content-type'], mime);
    }
    const documentResponse = await target.request.get(new URL('/', target.url()).href);
    assert.match(documentResponse.headers()['content-security-policy'], /script-src/);
    await target.screenshot({ path: `/tmp/piwork-asvc-${mode}-success.png`, fullPage: true });
    console.log(JSON.stringify({ result: 'Service view real SDK/Core/browser passed', mode, twoPages: true, exactTarget: true, repeatedSelectPreserved: true, refreshChangedDocument: true, foreignRunIgnored: true }));
    console.log(JSON.stringify({ result: 'Compact Files/Settings and static resources passed', mode, fileSavedThroughUI: true, dirtyGuards: true, sharedConfigurationDraft: true, staticMIME: true, csp: true }));
  };
  const desktopObserver = await page.context().newPage();
  try { await inspect(page, desktopObserver, 'desktop'); }
  finally { await desktopObserver.close(); }
  const hosted = await page.context().newPage(), hostedObserver = await page.context().newPage();
  try { await inspect(hosted, hostedObserver, 'hosted'); }
  finally {
    await hosted.close();
    await hostedObserver.close();
  }
}
