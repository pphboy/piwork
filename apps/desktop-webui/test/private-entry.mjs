import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
const free = async () => {
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
};
const ports = await Promise.all([free(),free()]);
const root=await mkdtemp(join(tmpdir(),'piwork-settings-smoke-'));
const origin='http://127.0.0.1:'+ports[0];
const child=spawn(fileURLToPath(new URL('../../../dist/go/piwork-core',import.meta.url)),['--ui-port',String(ports[0]),'--core-port',String(ports[1]),'--data-dir',join(root,'core')], {
  env:{...process.env, DISPLAY:'',WAYLAND_DISPLAY:''},stdio:['ignore','ignore','pipe']
});
let errorOutput='';
child.stderr.on('data',c=>errorOutput+=c);
let browser;
try {
  for(let i=0;;i++) {
    try { if ((await fetch(origin+'/healthz')).ok) break; } catch {}
    if(i===75 || child.exitCode!==null) throw new Error(errorOutput);
    await new Promise(r=>setTimeout(r,100));
  }
  browser=await chromium.launch();
  const page=await browser.newPage({locale:'en',viewport:{width:1200,height:780}});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));

  await page.goto(origin+'/');
  await page.locator('#quick-setup').waitFor();
  assert.equal(new URL(page.url()).hash, '#/core/setup');
  const status=await page.request.get(origin+'/_desktop/api/core/availability');
  assert.deepEqual(await status.json(), {reachable:true});
  const heading = (name) => page.getByRole('heading',{name,exact:true}).first().waitFor();
  const coreOrigin = 'http://127.0.0.1:'+ports[1];
  assert.equal((await fetch(coreOrigin+'/api/v1/works')).status,401);
  const checks = await fetch(coreOrigin+'/api/v1/admin/status',{headers:{'X-Piwork-Core-Client':'2'}});
  assert.equal(checks.status,200);
  const payload=await checks.json();
  assert.equal(payload.adminApiVersion,2);
  assert(!('administrator' in payload.checks));
  assert.equal((await page.request.get(origin+'/login')).status(),404);
  await page.locator('.workbench-link').click();
  const workMenu = page.locator('.topbar [data-action="account"]');
  const settings = page.locator('#core-settings-dialog');
  assert.equal(await page.getByRole('link', {name: 'Core settings', exact: true}).count(), 0);
  await workMenu.click();
  await page.locator('#modal [data-action="export-logs"]').waitFor();
  await page.getByRole('menuitem', {name: 'Settings', exact: true}).click();
  await heading('Configure runtime');
  assert.equal(await settings.isVisible(), true);
  assert.equal(await page.locator('#modal').count(), 0);
  assert.equal(await settings.locator('.core-settings-nav').evaluate(nav => getComputedStyle(nav).flexDirection), 'column');
  await page.keyboard.press('Escape');
  await settings.waitFor({state:'hidden'});
  await page.waitForFunction(() => document.activeElement?.matches('.topbar [data-action="account"]'));
  await workMenu.click();
  await page.getByRole('menuitem', {name: 'Settings', exact: true}).click();
  await heading('Configure runtime');
  await settings.getByRole('link',{name:'Models',exact:true}).click();
  await page.waitForURL(url => url.hash === '#/core/models');
  await settings.getByRole('heading',{name:'AI models',exact:true}).waitFor();
  await page.goBack();
  await heading('Configure runtime');
  await page.setViewportSize({width:360,height:720});
  const library = settings.getByRole('link',{name:'Library',exact:true});
  assert.equal(await settings.locator('.core-settings-nav').evaluate(nav => getComputedStyle(nav).flexDirection), 'row');
  await library.focus();
  await page.keyboard.press('Enter');
  await heading('Capability library');
  assert.equal(new URL(page.url()).hash,'#/core/skills');
  await settings.locator('[data-action=library-kind][data-kind=packages]').click();
  await page.waitForURL(url => url.hash === '#/core/packages');
  await heading('Capability library');
  await page.goBack();
  await page.waitForURL(url => url.hash === '#/core/skills');
  await page.goForward();
  await page.waitForURL(url => url.hash === '#/core/packages');
  await settings.locator('[data-kind=packages][aria-selected=true]').waitFor();
  await page.goto(origin+'/admin/default-work');
  await page.waitForURL(url=>url.hash==='#/core/defaults');
  await settings.locator('.core-settings-nav [aria-current=page][href$="/defaults"]').waitFor();
  assert.equal(new URL(page.url()).hash,'#/core/defaults');
  await page.setViewportSize({width:1200,height:780});
  const seeded = await page.evaluate(async () => {
    const session = await (await fetch('/_desktop/api/core/session')).json();
    const directory = new FormData();
    directory.set('directoryName', 'private-entry-skill');
    directory.append('files', new Blob(['---\nname: private-entry-skill\ndescription: Fixture\n---\nOriginal skill.\n']), 'SKILL.md');
    const result = await fetch('/_desktop/api/core/admin/skills', {
      method: 'POST', headers: {'X-Csrf-Token': session.csrfToken}, body: directory,
    });
    return result.status;
  });
  assert.equal(seeded, 201);
  await page.goto(origin+'/admin/skills/private-entry-skill');
  await page.waitForURL(url=>url.hash==='#/core/skills/private-entry-skill');
  const editor = page.locator('#file-editor');
  await editor.waitFor();
  const updated = (await editor.inputValue()).replace('Original skill.', 'Edited skill.');
  await editor.fill(updated);
  await settings.locator('[data-action=close-settings]').click();
  await page.locator('.unsaved-dialog [data-action=cancel-transition]').first().click();
  assert.equal(await editor.inputValue(), updated);
  let writes = 0;
  await page.route('**/_desktop/api/core/admin/skills/private-entry-skill/file', async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    writes++;
    const result = await route.fetch();
    assert.equal(result.status(), 200);
    await route.abort('failed');
  });
  await page.locator('[data-action="save-file"]').click();
  const verify = page.locator('.editor-notice [data-action="verify-skill-file"]');
  await verify.waitFor();
  await settings.locator('[data-action=close-settings]').click();
  await page.locator('.unsaved-dialog [data-action=discard-transition]').click();
  await settings.waitFor({state: 'hidden'});
  await page.evaluate(() => { location.hash = '#/core/skills/private-entry-skill'; });
  await verify.click();
  await verify.waitFor({state: 'hidden'});
  assert.equal(await editor.inputValue(), updated);
  assert.equal(writes, 1);
  const taskId = 'operation-settings-dialog';
  await page.route(`**/_desktop/api/core/admin/operations/${taskId}`, route => route.fulfill({
    json: {operationId: taskId, packageName: 'example-fixture', state: 'succeeded'},
  }));
  await page.goto(`${origin}/admin/operations/${taskId}`);
  await settings.getByRole('heading', {name: 'Package operation', exact: true}).waitFor();
  await settings.getByText('example-fixture', {exact: true}).first().waitFor();
  await page.reload();
  await settings.getByRole('heading', {name: 'Package operation', exact: true}).waitFor();
  await settings.getByRole('link', {name: 'Packages', exact: true}).first().click();
  await page.waitForURL(url => url.hash === '#/core/packages');

  const installPackage = settings.locator('[data-action=install-package]');
  await installPackage.waitFor();
  const keptWorksFeedback = await settings.getByRole('button', {name: 'Refresh', exact: true}).evaluate(refresh => {
    const receipt = document.createElement('span');
    receipt.dataset.actionStatus = 'fixture-works-feedback';
    document.querySelector('#app main').append(receipt);
    refresh.click();
    const kept = receipt.isConnected;
    receipt.remove();
    return kept;
  });
  assert.equal(keptWorksFeedback, true);

  const packageRequests = [];
  const packageOperation = settings.getByRole('heading', {name: 'Package operation', exact: true});
  await page.route('**/_desktop/api/core/admin/packages', route => {
    if (route.request().method() !== 'POST') return route.continue();
    packageRequests.push(route.request().postDataJSON());
    if (packageRequests.length === 1) return route.abort('failed');
    return route.fulfill({status: 202, json: {operationId: taskId, reused: true}});
  });
  await installPackage.press('Enter');
  await settings.locator('#package-source').fill('synthetic-fixture-package@1.0.0');
  await settings.locator('#dialog-submit').click();
  const resume = settings.locator('#dialog-submit[data-resume-submission=true]');
  await resume.waitFor();
  await page.keyboard.press('Escape');
  await settings.locator('#dialog-form').waitFor({state: 'hidden'});
  await settings.locator('[data-action=close-settings]').click();
  await settings.waitFor({state: 'hidden'});

  await page.evaluate(() => { location.hash = '#/core/packages'; });
  await installPackage.press('Enter');
  await resume.waitFor();
  assert.equal(packageRequests.length, 1);
  const source = settings.locator('#package-source');
  assert.equal(await source.isDisabled(), true);
  assert.equal(await source.inputValue(), 'synthetic-fixture-package@1.0.0');
  await resume.click();
  await packageOperation.waitFor();
  assert.equal(packageRequests.length, 2);
  assert.ok(packageRequests[0].idempotencyKey);
  assert.deepEqual(packageRequests[1], packageRequests[0]);
  await page.goBack();
  await page.waitForURL(url => url.hash === '#/core/packages');
  await installPackage.waitFor();
  assert.equal(await packageOperation.count(), 0);
  await page.goForward();
  await page.waitForURL(url => url.hash === '#/core/operations/' + taskId);
  await packageOperation.waitFor();
  await page.unroute('**/_desktop/api/core/admin/packages');
  await settings.locator('[data-action=close-settings]').click();
  await page.waitForURL(url => url.hash === '#/works');
  await settings.waitFor({state: 'hidden'});
  await page.goto(origin+'/#/core/setup');
  await page.locator('#quick-setup').waitFor();

  let creates=0;
  let binds=0;
  let tests=0;
  page.on('request',request=>{
    const path=new URL(request.url()).pathname;
    if (request.method()==='POST' && path.endsWith('/admin/models')) creates++;
    if (path.endsWith('/admin/model-tests')) tests++;
  });
  await page.route('**/_desktop/api/core/admin/runtime', route=>{
    if (route.request().method() !== 'PUT' || ++binds !== 1) return route.continue();
    return route.fulfill({status:400,contentType:'application/json',body:'{"code":"INVALID_REQUEST","message":"Fixture binding rejection"}'});
  });
  await page.locator('#model-key').fill('fixture-only-model-key');
  await page.getByRole('button',{name:'Save and continue',exact:true}).click();
  await page.getByText('Model saved. Continue to bind this model to Core runtime.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Save and continue',exact:true}).click();
  await page.waitForFunction(async () => {
    const res=await fetch('/_desktop/api/core/admin/runtime');
    return res.ok && (await res.json()).configured===true;
  });
  assert.equal(creates,1);
  assert.equal(binds,2);
  assert.equal(tests,0);
  await page.unroute('**/_desktop/api/core/admin/runtime');
  await page.goto(origin + '/admin/setup?step=prepare');
  await page.locator('#preparation-answer').waitFor();
  await page.getByRole('link', {name: 'Models', exact: true}).click();
  await settings.getByRole('heading', {name: 'AI models', exact: true}).waitFor();
  await page.goBack();
  await page.locator('#preparation-answer').waitFor();
  assert.equal(new URL(page.url()).hash, '#/core/setup?step=prepare');

  await page.route('**/_desktop/api/status', async route => {
    const response = await route.fetch();
    const status = await response.json();
    status.readiness = {available: true, value: {ready: true, state: 'READY'}};
    await route.fulfill({response, json: status});
  });
  await page.goto(origin + '/');
  const search = page.locator('#search');
  await search.fill('keep-work-filter');
  await workMenu.click();
  await page.getByRole('menuitem', {name: 'Settings', exact: true}).click();
  await settings.getByRole('button', {name: 'Edit runtime', exact: true}).click();
  const runtimeSelect = settings.locator('#modelRef');
  await runtimeSelect.evaluate(node => { node.dataset.keepDuringWorksRead = 'yes'; });
  const worksRead = page.waitForResponse(response => new URL(response.url()).pathname === '/_desktop/api/works');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await worksRead;
  await page.waitForFunction(() => document.querySelector('#modelRef')?.dataset.keepDuringWorksRead === 'yes');
  assert.equal(await search.inputValue(), 'keep-work-filter');

  let runtimeWrites = 0;
  await page.route('**/_desktop/api/core/admin/runtime', async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    runtimeWrites++;
    await route.abort('failed');
  });
  await settings.locator('#runtime-form button[type=submit]').click();
  const readRuntime = settings.getByRole('button', {name: 'Read current runtime', exact: true});
  await readRuntime.first().waitFor();
  await settings.locator('[data-action=close-settings]').click();
  const discard = page.locator('dialog[aria-labelledby=discard-title]');
  if (await discard.isVisible()) await discard.locator('[data-discard-choice=discard]').click();
  await settings.waitFor({state: 'hidden'});
  await workMenu.click();
  await page.getByRole('menuitem', {name: 'Settings', exact: true}).click();
  await readRuntime.first().click();
  await readRuntime.first().waitFor({state: 'hidden'});
  assert.equal(runtimeWrites, 1);
  assert.equal(await search.inputValue(), 'keep-work-filter');
  const modelId = await page.evaluate(async () => {
    const response = await fetch('/_desktop/api/core/admin/models');
    return (await response.json()).models[0].id;
  });
  await page.goto(origin + '/admin/models/' + encodeURIComponent(modelId));
  await settings.locator('[data-model-form]').waitFor();
  assert.equal(await settings.locator('#model-key').inputValue(), '');

  await settings.getByRole('link', {name: 'Models', exact: true}).click();
  await settings.locator('[data-model-form]').waitFor({state: 'hidden'});
  const modelHash = '#/core/models/' + encodeURIComponent(modelId);
  await page.evaluate(hash => { location.hash = hash; }, modelHash);
  const modelName = settings.locator('#model-name');
  await modelName.fill('Unsaved settings verification draft');
  await settings.locator('[data-action=close-settings]').click();
  await discard.waitFor();
  await page.goBack();
  await page.waitForURL(url => url.hash === modelHash);
  assert.equal(await discard.count(), 1);
  await discard.locator('[data-discard-choice=cancel]').click();
  await discard.waitFor({state: 'hidden'});
  assert.equal(await modelName.inputValue(), 'Unsaved settings verification draft');
  assert.equal(await settings.isVisible(), true);
  assert.deepEqual(errors,[]);
  console.log('Private Core navigation and first-time model setup verified.');

} catch(e) {
  console.error(errorOutput);
  throw e;
}
finally {
  if(browser)await browser.close();
  if (child.exitCode === null) {
    child.kill('SIGTERM');
    await once(child, 'exit');
  }
  await rm(root,{recursive:true,force:true});
}
