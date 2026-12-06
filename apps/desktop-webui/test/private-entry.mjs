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
  const coreSettings = page.getByRole('link', {name: 'Core settings', exact: true});
  await coreSettings.waitFor();
  await page.locator('[data-action="account"]').click();
  await page.locator('#modal [data-action="export-logs"]').waitFor();
  await page.keyboard.press('Escape');
  await coreSettings.click();
  await heading('Configure runtime');
  await page.locator('#account-trigger').click();
  const settingsMenu = page.locator('#account-dropdown');
  await settingsMenu.getByText('About Piwork', {exact: true}).waitFor();
  assert.equal(await settingsMenu.getByText('Export logs', {exact: true}).count(), 0);
  await page.keyboard.press('Escape');
  await page.getByRole('link',{name:'Models',exact:true}).click();
  await page.waitForURL(url=>url.hash==='#/core/models');
  await page.locator('main').getByText('AI models',{exact:false}).first().waitFor();
  assert.equal(new URL(page.url()).hash,'#/core/models');
  await page.goBack();
  await heading('Configure runtime');
  await page.setViewportSize({width:360,height:720});
  const library = page.getByRole('link',{name:'Library',exact:true});
  if (!(await library.isVisible())) {
    await page.getByRole('button',{name:'Open navigation',exact:true}).click();
  }
  await library.focus();
  await page.keyboard.press('Enter');
  await heading('Capability library');
  assert.equal(new URL(page.url()).hash,'#/core/skills');
  await page.goto(origin+'/admin/default-work');
  await page.waitForURL(url=>url.hash==='#/core/defaults');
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
  await verify.click();
  await verify.waitFor({state: 'hidden'});
  assert.equal(await editor.inputValue(), updated);
  assert.equal(writes, 1);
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
