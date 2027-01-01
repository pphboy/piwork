import assert from 'node:assert/strict';
import { spawn,execFileSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test, { after } from 'node:test';
import { chromium, expect, type Locator, type Page } from '@playwright/test';

const sourceRoot = new URL('../../../', import.meta.url);
const repositoryRoot = existsSync(new URL('scripts/native-test-server.mjs', sourceRoot)) ? sourceRoot : new URL('../', sourceRoot);
const root = fileURLToPath(repositoryRoot);

// All browser fixtures use the same development entry as Go process tests.
function fixtureBinary():string {
  if (process.env.PIWORK_TEST_UNIFIED_BIN) return process.env.PIWORK_TEST_UNIFIED_BIN;
  const directory=mkdtempSync(join(tmpdir(),'piwork-browser-core-'));
  try {
    const output=join(directory,'piwork-core');
    const builder=new URL('scripts/native-test-server.mjs',repositoryRoot).href;
    const program=`import {buildNativeTestServer} from ${JSON.stringify(builder)}; import {readFileSync} from 'node:fs'; buildNativeTestServer(${JSON.stringify(directory)},JSON.parse(readFileSync(${JSON.stringify(join(root,'internal/distribution/images.json'))},'utf8')));`;
    execFileSync(process.execPath,['--input-type=module','-e',program],{cwd:root,env:process.env,stdio:'inherit'});
    after(()=>rmSync(directory,{recursive:true,force:true}));
    return output;
  } catch(error) {rmSync(directory,{recursive:true,force:true});throw error;}
}
const binary=fixtureBinary();
const browserOptions=process.env.PIWORK_TEST_BROWSER_BIN ? {executablePath:process.env.PIWORK_TEST_BROWSER_BIN,headless:true,args:['--no-proxy-server']} : {headless:true,channel:'chromium' as const,args:['--no-proxy-server']};
type BrowserServer={origin:string;directory:string;stop:(preserve?:boolean)=>Promise<void>;output:()=>string};
async function start():Promise<BrowserServer> {
  const directory=await mkdtemp(join(tmpdir(),'piwork-unified-browser-'));
  const reserve=createServer();
  await new Promise<void>(resolve=>reserve.listen(0,'127.0.0.1',resolve));
  const port=(reserve.address() as {port:number}).port;
  const host='127.0.0.1';
  const origin=`http://${host}:${port}`;
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.startsWith('PIWORK_')));
  // Reserve all ports together so the fixture's RPC listener cannot take the
  // UI or Core port between selection and process startup.
  let retainedRPC=0;
  try {retainedRPC=JSON.parse(readFileSync(directory+'.test-rpc.json','utf8')).port;} catch(error) {if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  const coreReserve=createServer();
  let corePort=0;
  for(let attempt=0;attempt<128;attempt++) {
    await new Promise<void>(done=>coreReserve.listen(0,'127.0.0.1',done));
    corePort=(coreReserve.address() as {port:number}).port;
    if(corePort!==retainedRPC)break;
    await new Promise<void>(done=>coreReserve.close(()=>done()));
  }
  assert.notEqual(corePort,retainedRPC,'HTTP allocation must exclude the retained RPC lease');
  await new Promise<void>(done=>coreReserve.close(()=>done()));
  await new Promise<void>((resolve,reject)=>reserve.close(err=>err?reject(err):resolve()));
  const processHandle=spawn(binary,['--ui-port',String(port),'--core-port',String(corePort),'--data-dir',directory],{env:{...env,PIWORK_TEST_PRIVATE_INSTALLATION:'1',DISPLAY:'',WAYLAND_DISPLAY:'',DOCKER_HOST:'unix://'+join(directory,'missing-engine.sock')},stdio:['pipe','pipe','pipe']}) as ChildProcessWithoutNullStreams;
  let output='',stderr='',exited=false;
  processHandle.stdout.on('data',data=>{output+=data.toString();});
  processHandle.stderr.on('data',data=>{stderr+=data.toString();});
  processHandle.on('exit',()=>{exited=true;});
  const stop=async(preserve=false)=>{
    if(!exited) {
      processHandle.kill('SIGTERM');
      await new Promise<void>((resolve,reject)=>{
        const timeout=setTimeout(()=>{processHandle.kill('SIGKILL');reject(new Error('Unified server did not shut down within its budget.'));},50000);
        processHandle.once('exit',()=>{clearTimeout(timeout);resolve();});
      });
    }
    if(!preserve) {
      await rm(directory,{recursive:true,force:true});
      await rm(directory+'.test-rpc.json',{force:true});
    }
  };
  try {
    for(let i=0;i<200;i++) {
      if(exited)throw new Error(`Unified server startup failed: ${stderr}`);
      const ready=output.includes('"event":"app.listening"');
      if(ready) return {origin,directory,stop,output:()=>output};
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw new Error('Unified server did not open its setup page.');
  } catch(error) {await stop();throw error;}
}

async function openHostedCoreSettings(page:Page,server:BrowserServer,beforeSettings?:()=>void) {
 await page.goto(server.origin+'/');
 await page.locator('.workbench-link').click();
 beforeSettings?.();
 await page.locator('[data-action=account]').click();
 await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
 await expect(page.locator('#core-settings-slot')).toBeVisible();
 await expect(page.locator('#desktop-sidebar-slot')).toBeVisible();
}
async function centeredFrame(dialog: Locator) {
 await expect(dialog).toBeVisible();
 return dialog.evaluate(element=>{
  const css=getComputedStyle(element), mask=getComputedStyle(element,'::backdrop');
  return {radius:css.borderRadius, border:css.border, background:css.backgroundColor, shadow:css.boxShadow,
   backdrop:mask.backgroundColor, backdropFilter:mask.backdropFilter};
 });
}

test('hosted Workbench, Settings and Quick Setup share the computed Dialog frame and short-screen geometry',async()=>{
 const server=await start(),browser=await chromium.launch(browserOptions);
 try {
  for(const viewport of [{width:1440,height:900},{width:1280,height:600}]) {
   const page=await browser.newPage({viewport});
   const writes:string[]=[];
   page.on('request',request=>{if(request.url().startsWith(server.origin+'/')&&request.method()!=='GET')writes.push(request.method());});
   await page.route('**/_desktop/api/core/admin/models',route=>route.fulfill({json:{models:[{id:'saved',modelRef:'model-saved',model:'saved',name:'Saved fixture',enabled:true,credentialAvailable:true}]}}));
   for(const colorScheme of ['light','dark'] as const) {
    await page.emulateMedia({colorScheme,reducedMotion:'no-preference'});
    await page.goto(server.origin+'/');
    await page.locator('.workbench-link').click();
    // A fresh installation has Work creation gated; About is always available.
    const account=page.locator('[data-action=account]');
    await account.click();
    await page.getByRole('menuitem',{name:'About Piwork',exact:true}).click();
    const workbench=page.locator('#modal:modal');
    const frame=await centeredFrame(workbench);
    const header=workbench.locator('.modal-head');
    assert.equal((await header.boundingBox())?.height,44);
    await expect(header.getByRole('button',{name:'Close dialog',exact:true})).toBeVisible();
    assert.equal(await workbench.evaluate(el=>el.getAnimations({subtree:false}).length),0);
    await page.keyboard.press('Escape');
    await expect(workbench).toHaveCount(0);
    await account.click();
    await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
    const settings=page.locator('#core-settings-slot');
    await expect(settings).toBeVisible();
    await expect(page.locator('#desktop-sidebar-slot')).toBeVisible();
    await page.goto(server.origin+'/#/core/setup');
    await page.getByRole('button',{name:'Add model',exact:true}).click();
    await page.getByLabel('API Key',{exact:true}).fill('synthetic-key');
    const choose=page.getByRole('button',{name:'Choose saved model',exact:true});
    await choose.click();
    const confirmation=page.locator('#choose-dialog:modal');
    const setupFrame=await centeredFrame(confirmation);
    const label=`${viewport.width}x${viewport.height} ${colorScheme}`;
    assert.equal(frame.radius,'14px',label);
    assert.deepEqual(setupFrame,frame,`${label} Quick Setup / Workbench`);
    const body=confirmation.locator('.desktop-dialog-body');
    const title=confirmation.getByRole('heading');
    if(viewport.width===1440) assert.equal((await title.locator('..').boundingBox())?.height,44);
    else {
     await title.evaluate(el=>{el.textContent='放弃尚未保存的模型配置？'.repeat(5);});
     await body.evaluate(el=>{el.textContent='Discard only this unsaved draft. '.repeat(150);});
     assert.equal(await confirmation.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
     assert.equal(await body.evaluate(el=>el.scrollHeight>el.clientHeight),true);
    }
    await confirmation.getByRole('button',{name:'Keep editing'}).click();
    await expect(confirmation).toHaveCount(0);
    await expect(choose).toBeFocused();
    await expect(page.getByLabel('API Key',{exact:true})).toHaveValue('synthetic-key');
   }
   assert.deepEqual(writes,[]);
   await page.close();
  }
 }finally{await browser.close();await server.stop();}
});

async function openModelAdvanced(page:Page) {
 const advanced=page.locator('#model-advanced');await expect(advanced).toBeAttached();
 if(!await advanced.evaluate((el:HTMLDetailsElement)=>el.open))await advanced.locator('summary').click();
 await expect(page.getByLabel('Model ID',{exact:true})).toBeVisible();
}
async function fillModel(page:any,name='setup-fixture') {
 await openModelAdvanced(page);
 await page.getByLabel('Model ID',{exact:true}).fill(name);
 // This fixture's /v1 address belongs to Responses, independently of first-install defaults.
 await page.getByLabel('API type',{exact:true}).selectOption('openai-responses');
 await page.getByLabel('Base URL',{exact:true}).fill('https://models.example.invalid/v1');
 await page.getByLabel('API Key',{exact:true}).fill('synthetic-model-key');
}

test('a late Test cannot release a newer model view lock or replace its result',async()=>{
 const server=await start(),browser=await chromium.launch(browserOptions);
 let releaseOld=()=>{},releaseNew=()=>{};
 try {
  const page=await browser.newPage();
  await page.route('**/admin/models',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({models:[{id:'saved',modelRef:'model-saved',model:'saved',name:'Saved fixture',enabled:true,credentialAvailable:true}]})}));
  await page.goto(server.origin+'/#/core/setup');
  await page.getByRole('button',{name:'Add model',exact:true}).click();
  await fillModel(page,'old-target');
  const oldGate=new Promise<void>(resolve=>{releaseOld=resolve;}),newGate=new Promise<void>(resolve=>{releaseNew=resolve;});let tests=0;
  await page.route('**/admin/model-tests',async route=>{
   const input=route.request().postDataJSON();
   tests++;
   await(input.model==='old-target'?oldGate:newGate);
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({success:true,category:'success',api:input.api,model:input.model,testMessage:'Reply with OK.',replyText:input.model+' reply',replyTruncated:false,checkedAt:new Date().toISOString(),durationMs:1})});
  });
  await page.getByRole('button',{name:'Test',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const testDialog=page.locator('#test-dialog:modal');
  await expect(testDialog.locator('.desktop-dialog-footer')).toHaveCount(0);
  await expect(testDialog.getByRole('button',{name:'Close Model Test'})).toHaveCount(1);
  await expect(page.locator('.notice-host')).toHaveCount(0);
  await testDialog.getByRole('button',{name:'Close Model Test'}).click();
  await page.getByRole('button',{name:'Choose saved model',exact:true}).click();
  await page.locator('#choose-dialog').getByRole('button',{name:'Discard and choose'}).click();
  await page.getByRole('button',{name:'Add model',exact:true}).click();
  await fillModel(page,'new-target');
  await page.getByLabel('API Key',{exact:true}).fill('synthetic-new-key');
  await page.getByRole('button',{name:'Test',exact:true}).click();
  await expect.poll(()=>tests).toBe(2);
  releaseOld();
  await expect(page.getByRole('dialog')).toContainText('Sending the test message');
  await expect(page.getByRole('dialog')).not.toContainText('old-target reply');
  await expect(page.getByRole('button',{name:'Test',exact:true})).toBeDisabled();
  await expect(page.getByLabel('API Key',{exact:true})).toHaveValue('synthetic-new-key');
  releaseNew();
  await expect(page.locator('[data-model-test-reply]')).toHaveText('new-target reply');
  await testDialog.getByRole('button',{name:'Close Model Test'}).click();
  await expect(page.getByRole('button',{name:'Test',exact:true})).toBeEnabled();
 } finally {releaseOld();releaseNew();await browser.close();await server.stop();}
});

const deliveryNames=['docker','agent','packageHelper','defaultContext','fileHelper','snapshotHelper'];
function deliveryFixture(value:any,mode:string) {
 value.status.ready=mode!=='preparing';
 value.preparation={version:1,ready:mode==='ready'||mode==='partial',components:Object.fromEntries(deliveryNames.map(name=>[name,{state:'ready',attempt:1,code:null,retryAfterSeconds:null}]))};
 const components=value.preparation.components;
 if(mode==='preparing')for(const name of deliveryNames)components[name].state=name==='docker'?'preparing':'pending';
 if(mode==='helpers')components.fileHelper.state='preparing';
 if(mode==='retrying')components.fileHelper={state:'retrying',attempt:2,code:'IMAGE_UNAVAILABLE',retryAfterSeconds:5};
 if(mode==='failed')components.fileHelper={state:'failed',attempt:1,code:'IMAGE_INCOMPATIBLE',retryAfterSeconds:null};
 if(mode==='missing')delete value.preparation;
 if(mode==='partial')delete components.snapshotHelper;
 return value;
}
test('hosted management opens Settings from the Works menu with the keyboard',async()=>{
 const server=await start(),browser=await chromium.launch(browserOptions);
 try {
  const page=await browser.newPage();
  await page.goto(server.origin+'/');
  await page.locator('.workbench-link').click();
  const trigger=page.locator('[data-action=account]');
  await trigger.click();
  const menu=page.getByRole('menu');
  const about=menu.getByRole('menuitem',{name:'About Piwork',exact:true});
  const logs=menu.getByRole('menuitem',{name:'Export logs',exact:true});
  const language=menu.locator('[data-action=language]');
  const settings = menu.getByRole('menuitem',{name:'Settings',exact:true});
  await expect(settings).toBeVisible();
  await expect(menu.getByRole('menuitem',{name:'Sign out',exact:true})).toHaveCount(0);
  await expect(menu.getByRole('menuitem',{name:'Known operations',exact:true})).toHaveCount(0);
  await about.focus();
  await page.keyboard.press('ArrowDown');
  await expect(logs).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(language).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[role="menuitemradio"][data-locale="en"]')).toBeVisible();
  await expect(page.locator('[role="menuitemradio"][data-locale="zh-CN"]')).toBeVisible();
  await expect(page.locator('[role="menuitemradio"]:focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(language).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await settings.focus();
  await page.keyboard.press('Enter');
  await expect.poll(()=>new URL(page.url()).hash).toBe('#/core/runtime');
  await expect(page.locator('#core-settings-slot').getByRole('heading',{name:'Configure runtime',exact:true,level:1})).toHaveCSS('font-weight', '600');
  const headingWeight = await page.locator('#core-settings-slot').evaluate(el => getComputedStyle(el).getPropertyValue('--weight-heading').trim());
  await expect(page.locator('#core-settings-slot .section-heading h2').first()).toHaveCSS('font-weight', headingWeight);
  await expect(page.locator('#core-settings-slot .field label').first()).toHaveCSS('font-weight', '400');
  await expect(page.locator('#core-settings-slot .field select').first()).toHaveCSS('font-weight', '400');
  await page.locator('#desktop-sidebar-slot a[href="/#/core/models"]').first().click();
  await expect(page).toHaveURL(/#\/core\/models$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/core\/runtime$/);
  await expect(page.locator('#core-settings-slot').getByRole('heading',{name:'Configure runtime',exact:true,level:1})).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/#\/core\/models$/);
  await page.reload();
  await expect(page).toHaveURL(/#\/core\/models$/);
  await expect(page.locator('#core-settings-slot')).toBeVisible();
 }finally{await browser.close();await server.stop();}
});

test('hosted Settings model confirmations keep their original target and cancel safely',async()=>{
 const server=await start(),browser=await chromium.launch(browserOptions);
 try {
  for(const viewport of [{width:1440,height:900},{width:1280,height:600}]) {
   const page=await browser.newPage({viewport});
   let writes=0, unknown=false, reads=0, enableSuccess=false;
   const model={id:'fixture-model',modelRef:'fixture-ref',name:'Synthetic model',model:'fixture',api:'openai-responses',baseUrl:'https://example.invalid',enabled:true,credentialAvailable:true};
   await page.route(/\/admin\/models(?:\/.*)?(?:\?.*)?$/,async route=>{
    if(route.request().method()==='GET') {
     reads++;
     await route.fulfill({json:{models:[model]}});
    } else {
     writes++;
     if(unknown) await route.abort('failed');
     else if(enableSuccess && route.request().url().endsWith('/enable')) {
      model.enabled=true;
      await route.fulfill({json:{model}});
     } else await route.fulfill({status:409,json:{code:'CONFLICT',message:'Synthetic dependency rejection'}});
    }
   });
   await page.goto(server.origin+'/');
   await page.locator('.workbench-link').click();
   await page.locator('[data-action=account]').click();
   await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
   const settings=page.locator('#core-settings-slot');
   await page.locator('#desktop-sidebar-slot a[href="/#/core/models"]').first().click();
   await settings.locator('a[href="/#/core/models/fixture-model"]').click();
   const trigger=settings.locator('[data-model-action=delete]');
   await trigger.click();
   const confirmation=page.locator('dialog.settings-child-dialog:modal');
   await expect(confirmation).toContainText('Synthetic model');
   await expect(confirmation.getByRole('heading')).toHaveCSS('font-weight', '600');
   await expect(confirmation.locator('.desktop-dialog-body').first()).toHaveCSS('font-weight', '400');
   await expect(confirmation.locator('[data-choice=cancel]')).toHaveCSS('font-weight', '400');
   await expect(confirmation.locator('[data-choice=cancel]')).toBeFocused();
   await expect(confirmation).toHaveCSS('overflow', 'hidden');
   await page.evaluate(async()=>{
    const modulePath='/desktop/browser/core-settings/locale.js';
    const locale=await import(modulePath);
    locale.chooseLocale('zh-CN');
   });
   await expect(confirmation).toContainText('Synthetic model');
   await page.keyboard.press('Escape');
   await settings.locator('[data-model-action=delete]').click();
   await expect(confirmation.getByRole('heading',{name:'删除模型'})).toBeVisible();
   await page.keyboard.press('Escape');
   await page.evaluate(async()=>{
    const modulePath='/desktop/browser/core-settings/locale.js';
    const locale=await import(modulePath);
    locale.chooseLocale('en');
   });
   await expect(confirmation).toHaveCount(0);
   await expect(settings).toBeVisible();
   await expect(trigger).toBeFocused();
   assert.equal(writes,0);
   await trigger.click();
   await confirmation.locator('[data-choice=confirm]').click();
   await expect.poll(()=>writes).toBe(1);
   await expect(settings.locator('[data-model-action=delete]')).toBeEnabled();
   await expect(settings).toContainText('The request failed (CONFLICT)');
   assert.equal(writes,1);
   unknown=true;
   await settings.locator('[data-model-action=disable]').click();
   await confirmation.locator('[data-choice=confirm]').click();
   await expect.poll(()=>writes).toBe(2);
   await expect(settings.locator('[data-model-action=delete]')).toBeDisabled();
   await expect(settings.locator('[data-model-action=disable]')).toBeDisabled();
   const beforeRead=reads;
   await settings.locator('[data-model-action=read]').click();
   await expect.poll(()=>reads).toBeGreaterThan(beforeRead);
   await expect(settings.locator('[data-model-action=delete]')).toBeEnabled();
   assert.equal(writes,2);
   await settings.locator('[data-model-action=delete]').click();
   await page.evaluate(()=>history.back());
   await expect(confirmation).toHaveCount(0);
   await expect(settings.locator('a[href="/#/core/models/fixture-model"]')).toBeVisible();
   assert.equal(writes,2);
   model.enabled=false;
   unknown=false;
   enableSuccess=true;
   await settings.locator('a[href="/#/core/models/fixture-model"]').click();
   const enable=settings.locator('[data-model-action=enable]');
   await enable.click();
   await confirmation.locator('[data-choice=cancel]').click();
   await expect(enable).toBeFocused();
   assert.equal(writes,2);
   await enable.click();
   await confirmation.locator('[data-choice=confirm]').click();
   await expect.poll(()=>writes).toBe(3);
   await expect(settings.locator('[data-model-action=disable]')).toBeEnabled();
   assert.equal(writes,3);
   await page.close();
  }
 }finally{await browser.close();await server.stop();}
});

test('Core Settings projects one reachable failure in place, retries with GET and clears only on confirmation',async()=>{
 const server=await start(),browser=await chromium.launch(browserOptions);
 try {
  for(const viewport of [{width:1440,height:900},{width:1280,height:600}]) {
   const page=await browser.newPage({viewport});
   await page.clock.install();
   let availability:'down'|'up'='down',reads=0;
   const methods:string[]=[],missing:string[]=[];
   page.on('request',request=>{if(new URL(request.url()).pathname==='/_desktop/api/core/availability')methods.push(request.method());});
   page.on('response',response=>{if(response.status()===404)missing.push(new URL(response.url()).pathname);});
   await page.route('**/_desktop/api/core/availability',async route=>{
    assert.equal(route.request().method(),'GET');
    reads++;
    await route.fulfill({json:{reachable:availability==='up'}});
   });
   await openHostedCoreSettings(page,server,()=>{
    reads=0;
    methods.length=0;
   });
   const settings=page.locator('#core-settings-slot'),notice=settings.locator('#console-availability-notice');
   const message='Core could not be reached. Check the connection and try again.';
   await expect(settings.getByRole('heading',{name:'Configure runtime',exact:true,level:1})).toBeVisible();
   await expect(notice).toBeVisible();
   await expect(notice).toHaveCount(1);
   await expect(notice).toHaveAttribute('role','status');
   await expect(notice.locator('.pw-alert-message [data-owned-message]')).toHaveText(message);
   await expect(settings.getByText(message,{exact:false})).toHaveCount(1);
   await expect(notice.getByRole('button',{name:'Retry',exact:true})).toHaveCount(1);
   await expect(settings.locator('.notice-host .notice')).toHaveCount(0);
   assert.equal(reads,1);
   await page.evaluate(()=>{
    const node=document.querySelector('#console-availability-notice') as HTMLElement;
    (window as any).availabilityNode=node;
    (window as any).availabilityMutations=0;
    new MutationObserver(records=>{if(records.some(record=>record.type==='characterData'||record.type==='childList'))(window as any).availabilityMutations++;}).observe(node,{childList:true,subtree:true,characterData:true});
   });
   // The existing bounded automatic rechecks must not rebuild or republish the same cause.
   await page.clock.fastForward(1001);
   await expect.poll(()=>reads,{timeout:5000}).toBe(2);
   await page.clock.fastForward(3001);
   await expect.poll(()=>reads,{timeout:5000}).toBe(3);
   await expect(notice).toHaveCount(1);
   await expect(settings.locator('.notice-host .notice')).toHaveCount(0);
   assert.equal(await page.evaluate(()=>(window as any).availabilityMutations),0);
   assert.equal(await page.evaluate(()=>document.querySelector('#console-availability-notice')===(window as any).availabilityNode),true);
   // Keyboard Retry remains a read-only request and does not duplicate the same-cause presentation.
   await notice.getByRole('button',{name:'Retry',exact:true}).focus();
   await page.keyboard.press('Enter');
   await expect.poll(()=>reads,{timeout:5000}).toBe(4);
   assert.equal(await page.evaluate(()=>(window as any).availabilityMutations),0);
   await expect(settings.locator('.notice-host .notice')).toHaveCount(0);
   // Only the matching availability GET clears this notice.
   availability='up';
   await notice.getByRole('button',{name:'Retry',exact:true}).focus();
   await page.keyboard.press('Enter');
   await expect(notice).toHaveCount(0);
   await expect(settings.getByText(message,{exact:false})).toHaveCount(0);
   await expect(settings.locator('.notice-host .notice')).toHaveCount(0);
   const focusTarget = page.locator('#desktop-sidebar-slot a[aria-current]');
   await expect(focusTarget).toBeFocused();
   assert.deepEqual([...new Set(methods)],['GET']);
   assert.deepEqual(missing,[]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.close();
  }
 }finally{await browser.close();await server.stop();}
});

test('Core Settings routes concurrent availability and runtime transport failures to one Retry in either order', async () => {
 const server = await start();
 const browser = await chromium.launch(browserOptions);
 try {
  for (const runtimeFirst of [true, false]) {
   const page = await browser.newPage({ viewport: runtimeFirst ? { width: 1280, height: 600 } : { width: 1440, height: 900 } });
   await page.clock.install();
   await page.clock.pauseAt(new Date(Date.now() + 100));
   let reachable = false;
   let releaseSecond = () => {};
   const second = new Promise<void>(resolve => { releaseSecond = resolve; });
   const reads: string[] = [];
   try {
    await page.route('**/_desktop/api/core/availability', async route => {
     reads.push(route.request().method());
     if (runtimeFirst && !reachable) await second;
     await route.fulfill({ json: { reachable } });
    });
    await page.route('**/_desktop/api/core/admin/runtime', async route => {
     assert.equal(route.request().method(), 'GET');
     if (reachable) await route.continue();
     else {
      if (!runtimeFirst) await second;
      await route.fulfill({ status: 502, json: { code: 'CORE_UNAVAILABLE' } });
     }
    });
    await openHostedCoreSettings(page, server, () => { reads.length = 0; });
    const settings = page.locator('#core-settings-slot');
    const notice = settings.locator('#console-availability-notice[role=status]');
    const message = 'Core could not be reached. Check the connection and try again.';
    const unavailable = settings.getByRole('heading', { name: 'Data unavailable', exact: true });
    if (runtimeFirst) await expect(unavailable).toBeVisible();
    await expect(notice).toBeVisible();
    const node = await notice.elementHandle();
    releaseSecond();
    await expect(unavailable).toBeVisible();
    await page.clock.runFor(1100);
    await expect.poll(() => reads.length).toBe(2);
    await expect(settings.getByText(message, { exact: false })).toHaveCount(1);
    await expect(settings.locator('main').getByRole('button', { name: /retry|try again|refresh/i })).toHaveCount(1);
    await expect(settings.locator('.notice-host .notice')).toHaveCount(0);
    assert.equal(await notice.evaluate((element, original) => element === original, node), true);
    reachable = true;
    await notice.getByRole('button', { name: 'Retry' }).focus();
    await page.keyboard.press('Enter');
    await expect(notice).toHaveCount(0);
    await expect(settings.getByRole('heading', { name: 'Configure runtime', exact: true, level: 1 })).toBeVisible();
    const focusTarget = page.locator('#desktop-sidebar-slot a[aria-current]');
    await expect(focusTarget).toBeFocused();
    assert.deepEqual(reads, ['GET', 'GET', 'GET']);
   } finally {
    releaseSecond();
    await page.close();
   }
  }
 } finally {
  await browser.close();
  await server.stop();
 }
});

test('Core Settings keeps independent read errors and unknown writes while stale availability cannot cross views',async()=>{
 const server=await start(),browser=await chromium.launch(browserOptions);
 let releaseHeld=()=>{};
 try {
  const page=await browser.newPage();
  await page.clock.install();
  const model={id:'fixture-model',modelRef:'fixture-ref',name:'Synthetic model',model:'fixture',api:'openai-responses',baseUrl:'https://example.invalid',enabled:true,credentialAvailable:true};
  let availability:'down'|'up'='down',reads=0,writes=0,holdNext=false;
  const missing:string[]=[];
  page.on('response',response=>{if(response.status()===404)missing.push(new URL(response.url()).pathname);});
  await page.route('**/_desktop/api/core/availability',async route=>{
   assert.equal(route.request().method(),'GET');
   reads++;
   const reachable=availability==='up';
   if(holdNext){
    holdNext=false;
    await new Promise<void>(resolve=>{releaseHeld=resolve;});
   }
   await route.fulfill({json:{reachable}});
  });
  await page.route('**/_desktop/api/core/admin/runtime',route=>route.request().method()==='GET'
   ? route.fulfill({status:502,json:{code:'SYNTHETIC_READ'}})
   : route.continue());
  await page.route(/\/_desktop\/api\/core\/admin\/models(?:\/.*)?(?:\?.*)?$/,async route=>{
   if(route.request().method()==='GET')await route.fulfill({json:{models:[model]}});
   else {
    writes++;
    await route.abort('failed');
   }
  });
  await openHostedCoreSettings(page,server,()=>{reads=0;});
  const settings=page.locator('#core-settings-slot'),notice=settings.locator('#console-availability-notice');
  const independent=settings.locator('main').getByText('The request failed (SYNTHETIC_READ)',{exact:false});
  const models=page.locator('#desktop-sidebar-slot a[href="/#/core/models"]');
  const modelLink=settings.locator('a[href="/#/core/models/fixture-model"]');
  const library=page.locator('#desktop-sidebar-slot a[href="/#/core/skills"]');
  const retry=notice.getByRole('button',{name:'Retry',exact:true});
  await expect(notice).toHaveCount(1);
  await expect(independent).toBeVisible();
  assert.equal(reads,1);
  // A matching availability success clears only the connection failure.
  availability='up';
  await retry.click();
  await expect(notice).toHaveCount(0);
  await expect(independent).toBeVisible();
  // A stale failure from the old view cannot restore the notice on the new view.
  availability='down';
  await models.click();
  await expect(modelLink).toBeVisible();
  await expect(notice).toHaveCount(1);
  assert.equal(reads,3);
  holdNext=true;
  await retry.click();
  await expect.poll(()=>reads,{timeout:5000}).toBe(4);
  availability='up';
  await library.click();
  await expect.poll(()=>reads,{timeout:5000}).toBe(5);
  await expect(notice).toHaveCount(0);
  releaseHeld();
  await page.waitForTimeout(100);
  await expect(notice).toHaveCount(0);
  // A stale success from the old view cannot clear the new view's connection failure.
  availability='down';
  await models.click();
  await expect(modelLink).toBeVisible();
  await expect(notice).toHaveCount(1);
  assert.equal(reads,6);
  holdNext=true;
  availability='up';
  await retry.click();
  await expect.poll(()=>reads,{timeout:5000}).toBe(7);
  availability='down';
  await library.click();
  await expect.poll(()=>reads,{timeout:5000}).toBe(8);
  await expect(notice).toHaveCount(1);
  releaseHeld();
  await page.waitForTimeout(100);
  await expect(notice).toHaveCount(1);
  availability='up';
  await retry.click();
  await expect(notice).toHaveCount(0);
  // An unknown model write remains owned after the connection feedback clears.
  availability='down';
  await models.click();
  await expect(modelLink).toBeVisible();
  await expect(notice).toHaveCount(1);
  assert.equal(reads,10);
  await modelLink.click();
  await settings.locator('[data-model-action=disable]').click();
  const confirmation=page.locator('dialog.settings-child-dialog:modal');
  await confirmation.locator('[data-choice=confirm]').click();
  await expect.poll(()=>writes,{timeout:5000}).toBe(1);
  const unknown=/The write response was lost|Save result is unconfirmed/;
  await expect(settings.getByText(unknown).first()).toBeVisible();
  const deleteModel=settings.locator('[data-model-action=delete]');
  await expect(notice).toHaveCount(1);
  await expect(deleteModel).toBeDisabled();
  availability='up';
  await retry.click();
  await expect(notice).toHaveCount(0);
  await expect(settings.getByText(unknown).first()).toBeVisible();
  await expect(deleteModel).toBeDisabled();
  assert.equal(writes,1);
  assert.deepEqual(missing,[]);
  assert.doesNotMatch(await settings.innerText(),/Core could not be reached/);
 }finally{
  releaseHeld();
  await browser.close();
  await server.stop();
 }
});

test('hosted Library command menu opens one native child dialog and selects once',async()=>{
 const server=await start(),browser=await chromium.launch(browserOptions);
 try {
  for (const colorScheme of ['light', 'dark'] as const) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme });
  let skillReads=0;
  await page.addInitScript(() => {
    const show = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () {
      if (this.querySelector('#dialog-title')) document.documentElement.dataset.libraryDialogCount = String(Number(document.documentElement.dataset.libraryDialogCount || 0) + 1);
      return show.call(this);
    };
  });
  await page.route('**/admin/skills',async route=>{ if(route.request().method()==='GET') { skillReads++; await route.fulfill({json:{skills:[{name:'example',enabled:true,files:1,bytes:10}]}}); } else await route.continue(); });
  const response=await page.goto(server.origin+'/');
  assert.match(response?.headers()['content-security-policy'] || '', /style-src 'self'/);
  await page.locator('.workbench-link').click();
  await page.locator('[data-action=account]').click();
  await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
  const settings = page.locator('#core-settings-slot');
  await page.locator('#desktop-sidebar-slot a[href="/#/core/skills"]').click();
  await expect(page).toHaveURL(/#\/core\/skills$/);
  await expect.poll(() => skillReads).toBeGreaterThan(0);
  const trigger=settings.locator('[data-action=catalog-more][data-name=example]');
  await expect(trigger).toBeVisible();
  await trigger.focus(); await page.keyboard.press('Enter');
  const menu=settings.locator('[role=menu][data-menu-scope=library]');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[role=menuitem]').first()).toBeFocused();
  await page.keyboard.press('End'); await expect(menu.locator('[role=menuitem]').last()).toBeFocused();
  await page.keyboard.press('Escape'); await expect(trigger).toBeFocused();
  await trigger.click();
  await menu.locator('[data-action=library-info]').click();
  await expect(page.locator('dialog:modal').filter({hasText:'example'})).toHaveCount(1);
  await expect(page.locator('#dialog-title')).toBeVisible();
  await expect(page.locator('#dialog-title')).toContainText('example');
  const dialog=page.locator('dialog:modal').filter({has:page.locator('#dialog-title')});
  await expect(dialog.locator('.desktop-dialog-footer')).toHaveCount(0);
  await expect(dialog.locator('[data-action="close-dialog"]')).toHaveCount(1);
  await expect(settings.locator('.notice-host')).toHaveCount(0);
  assert.equal(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth), true);
  await expect(page.locator('html')).toHaveAttribute('data-library-dialog-count','1');
  await expect.poll(() => page.evaluate(() => document.querySelector('#dialog-title')?.closest('dialog')?.contains(document.activeElement))).toBe(true);
  await dialog.locator('[data-action="close-dialog"]').click();
  await expect(trigger).toBeFocused();
  for (const action of ['library-update', 'library-toggle', 'library-remove']) {
    await trigger.press('Enter');
    await menu.locator(`[data-action="${action}"]`).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  }
  await page.close();
  }
 }finally{await browser.close();await server.stop();}
});

test('hosted Library keeps a rejected dialog on its original Skill and retries a confirmed write with GET only', async () => {
 const server = await start(), browser = await chromium.launch(browserOptions);
 try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 780 } });
  let writes = 0, failedRead = false, observed = false, rejected = true;
  await page.route(/\/_desktop\/api\/core\/admin\/skills(?:\/.*)?$/, async route => {
   const pathname = new URL(route.request().url()).pathname;
   if (pathname.endsWith('/skills/example/disable') && route.request().method() === 'POST') {
    writes++;
    if (rejected) {
     await route.fulfill({ status: 409, json: { code: 'SYNTHETIC_REJECTED' } });
    } else {
     failedRead = true;
     await route.fulfill({ json: {} });
    }
   } else if (pathname.endsWith('/skills')) {
    observed = true;
    if (failedRead) await route.fulfill({ status: 500, json: { code: 'SYNTHETIC_READ' } });
    else await route.fulfill({ json: { skills: [{ name: 'example', enabled: writes < 2, files: 1, bytes: 10 }] } });
   } else await route.continue();
  });
  await openHostedCoreSettings(page, server);
  await page.locator('#desktop-sidebar-slot a[href="/#/core/skills"]').click();
  await expect.poll(() => observed).toBe(true);
  const settings = page.locator('#core-settings-slot');
  await settings.locator('[data-action="catalog-more"][data-name="example"]').click();
  await settings.locator('[role="menu"][data-menu-scope="library"] [data-action="library-toggle"]').click();
  const dialog = page.locator('dialog:modal').filter({ has: page.locator('#dialog-submit') });
  await expect(dialog.locator('[data-action="close-dialog"]')).toHaveCount(1);
  await dialog.locator('#dialog-submit').click();
  await expect(dialog.locator('#dialog-feedback')).toContainText('SYNTHETIC_REJECTED');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  const detached = settings.locator('[data-console-action-status]').filter({ hasText: 'SYNTHETIC_REJECTED' });
  await expect(detached).toHaveCount(1);
  await detached.getByRole('button').click();
  await expect(dialog.locator('#dialog-feedback')).toContainText('example');
  await expect(dialog.locator('#dialog-feedback')).toContainText('SYNTHETIC_REJECTED');
  assert.equal(writes, 1);
  rejected = false;
  await dialog.locator('#dialog-submit').click();
  await expect(dialog).toHaveCount(0);
  const readBack = settings.locator('[id^="confirmed-read-"]');
  await expect(readBack).toHaveCount(1);
  await expect(readBack).toContainText('SYNTHETIC_READ');
  await expect(readBack).toContainText(/disabled/i);
  await expect(settings.locator('.notice-host')).toHaveCount(0);
  failedRead = false;
  await readBack.getByRole('button').click();
  await expect(readBack).toHaveCount(0);
  assert.equal(writes, 2);
 } finally {
  await browser.close();
  await server.stop();
 }
});

test('hosted Workbench link keeps draft decisions, modified navigation and a separate preparation exit',async()=>{
 const server=await start(),browser=await chromium.launch(browserOptions);
 try {
  const context=await browser.newContext(),page=await context.newPage();
  await page.goto(server.origin+'/');
  await fillModel(page,'draft-workbench');
  let posts=0, puts=0;
  page.on('request',request=>{
    if(request.method()==='POST'&&request.url().endsWith('/admin/models'))posts++;
    if(request.method()==='PUT'&&request.url().endsWith('/admin/runtime'))puts++;
  });
  const link=page.locator('.workbench-link');
  await expect(link).toHaveAttribute('href','/#/works');
  const workMenu = page.locator('.topbar [data-action=account]');
  const popupPromise=context.waitForEvent('page');
  await link.click({modifiers:['Control']});
  const popup=await popupPromise;
  // In headless Chromium the popup's initial navigation may still be
  // reported as pending after the document is interactive. Read the live
  // document and use a real pointer hit, without reloading the Workbench.
  await popup.bringToFront();
  const account = popup.locator('.topbar [data-action=account]');
  await expect.poll(() => account.isVisible()).toBe(true);
  assert.equal(await popup.evaluate(() => location.href), server.origin + '/#/works');
  const point = await popup.evaluate(() => {
    const box = document.querySelector('.topbar [data-action=account]')!.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  await popup.mouse.click(point.x, point.y);
  await expect.poll(() => popup.getByRole('menuitem',{name:'Settings',exact:true}).isVisible()).toBe(true);
  await popup.close();
  await expect(page.getByLabel('Model ID',{exact:true})).toHaveValue('draft-workbench');
  await expect(page.locator('#leave-dialog')).not.toBeVisible();
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alertdialog')).toContainText('Unsaved model configuration');
  await page.getByRole('button',{name:'Keep editing',exact:true}).click();
  await expect(page.getByLabel('API Key',{exact:true})).toHaveValue('synthetic-model-key');
  await link.click();
  await page.getByRole('button',{name:'Discard draft',exact:true}).click();
  await expect(workMenu).toBeVisible();
  assert.deepEqual({posts,puts},{posts:0,puts:0});
  await page.goto(server.origin+'/#/core/setup');
  await fillModel(page,'save-before-workbench');
  await link.click();
  await page.getByRole('alertdialog').getByRole('button',{name:'Save and continue',exact:true}).click();
  await expect(workMenu).toBeVisible();
  assert.deepEqual({posts,puts},{posts:1,puts:1});
  await page.goto(server.origin+'/#/core/setup?step=prepare');
  await expect(page.locator('#workbench-exit')).toHaveAttribute('aria-disabled','true');
  await link.click();
  await expect(workMenu).toBeVisible();
 }finally{await browser.close();await server.stop();}
});

test('Quick setup keeps Workbench next to its menu at both desktop widths',async()=>{
 const server=await start(),browser=await chromium.launch(browserOptions);
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  await page.goto(server.origin+'/');
  const trigger=page.locator('#account-trigger');
  const link=page.locator('.workbench-link');
  const menu=page.getByRole('menu');
  for(const width of [1440,1280]){
    await page.setViewportSize({width,height:1000});
    await expect(trigger.locator('svg')).toBeVisible();
    assert.deepEqual(await trigger.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const layer = getComputedStyle(el, '::before');
      const icon = el.querySelector('svg')!.getBoundingClientRect();
      return [bounds.width, bounds.height, layer.width, layer.height, icon.width, icon.height];
    }), [40, 40, '32px', '32px', 16, 16]);
    await link.focus();
    assert.equal(await link.evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
    await page.keyboard.press('Tab');
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu.getByRole('menuitem',{name:'About Piwork',exact:true})).toBeVisible();
    await expect(menu.getByRole('menuitem',{name:'Sign out',exact:true})).toHaveCount(0);
    if (width === 1440) {
      await page.setViewportSize({width: 1280, height: 1000});
      await expect(menu).toBeHidden();
    } else {
      await page.keyboard.press('Escape');
    }
    await expect(trigger).toBeFocused();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await trigger.click();
  await menu.getByRole('menuitem',{name:'About Piwork',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect.poll(()=>new URL(page.url()).hash).toBe('#/core/about');
 }finally{await browser.close();await server.stop();}
});

test('hosted quick setup keeps draft on cancel and switches only after confirmation', async () => {
  const server=await start(), browser=await chromium.launch(browserOptions);
  try {
    const page=await browser.newPage({viewport:{width:1280,height:600}});
    await page.route('**/admin/models', route => route.fulfill({json:{models:[{id:'saved',modelRef:'model-saved',model:'saved',name:'Saved fixture',enabled:true,credentialAvailable:true}]}}));
    await page.goto(server.origin+'/#/core/setup');
    await expect(page.getByRole('heading', {name:'Set up your Core runtime'})).toHaveCSS('font-weight', '600');
    await page.getByRole('button', {name:'Add model',exact:true}).click();
    await expect(page.getByLabel('API Key', {exact:true})).toHaveCSS('font-weight', '400');
    const choose = page.getByRole('button', {name:'Choose saved model',exact:true});
    await choose.click();
    await expect(page.locator('#choose-form')).toBeVisible();
    await page.getByRole('button', {name:'Add model',exact:true}).click();
    await page.getByLabel('API Key', {exact:true}).fill('synthetic-key');
    let writes = 0;
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if ((path.endsWith('/admin/models') && request.method() === 'POST') || (path.endsWith('/admin/runtime') && request.method() === 'PUT') || path.endsWith('/model-tests')) writes++;
    });
    await choose.click();
    const dialog = page.locator('#choose-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toContainText('synthetic-key');
    await expect(dialog.getByRole('button', {name:'Keep editing'})).toBeFocused();
    // The hosted page loads the same generated theme used by Desktop.
    await expect(dialog).toHaveCSS('display', 'flex');
    await page.evaluate(async () => {
      const modulePath = '/desktop/browser/core-settings/locale.js';
      const locale = await import(modulePath);
      locale.chooseLocale('zh-CN');
    });
    await expect(dialog.getByRole('heading', {name:'放弃模型草稿？'})).toBeVisible();
    await expect(dialog).not.toContainText('synthetic-key');
    await expect(page.getByLabel('API Key', {exact:true})).toHaveValue('synthetic-key');
    await page.evaluate(async () => {
      const modulePath = '/desktop/browser/core-settings/locale.js';
      const locale = await import(modulePath);
      locale.chooseLocale('en');
    });
    await expect(dialog.getByRole('heading', {name:'Discard model draft?'})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(choose).toBeFocused();
    await expect(page.getByLabel('API Key', {exact:true})).toHaveValue('synthetic-key');
    await choose.click();
    await dialog.getByRole('button', {name:'Keep editing'}).click();
    await expect(choose).toBeFocused();
    await expect(page.getByLabel('API Key', {exact:true})).toHaveValue('synthetic-key');
    await choose.click();
    // A newer draft revision invalidates the already-open intent.
    await page.locator('#model-key').evaluate((input: HTMLInputElement) => {
      input.value = 'synthetic-new-key';
      input.dispatchEvent(new Event('input', {bubbles:true}));
    });
    await dialog.getByRole('button', {name:'Discard and choose'}).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.locator('#model-form')).toBeVisible();
    await expect(page.getByLabel('API Key', {exact:true})).toHaveValue('synthetic-new-key');
    await choose.click();
    await expect(dialog).not.toContainText('synthetic-new-key');
    await dialog.getByRole('button', {name:'Discard and choose'}).click();
    await expect(page.locator('#choose-form')).toBeVisible();
    assert.equal(writes, 0);
  } finally {
    await browser.close();
    await server.stop();
  }
});
