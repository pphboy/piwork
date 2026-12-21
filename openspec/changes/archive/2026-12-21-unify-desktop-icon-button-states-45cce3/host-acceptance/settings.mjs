import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';

const output = resolve(process.env.PIDONE_DELIVERY_OUTPUT_DIR || 'dist/host-settings-acceptance');
await mkdir(output, { recursive: true });
const dir = await mkdtemp(join(tmpdir(), 'piwork-settings-'));
async function port() { const s=createServer(); await new Promise(r=>s.listen(0,'127.0.0.1',r)); const p=s.address().port; await new Promise(r=>s.close(r)); return p; }
const ui=await port(), core=await port(), origin=`http://127.0.0.1:${ui}`;
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('PIWORK_')));
const child=spawn(resolve('dist/go/piwork-core'),['--ui-port',String(ui),'--core-port',String(core),'--data-dir',dir],{env:{...env,PIWORK_TEST_PRIVATE_INSTALLATION:'1',DOCKER_HOST:`unix://${dir}/missing.sock`,DISPLAY:'',WAYLAND_DISPLAY:''}});
let logs='',exited=false; child.stdout.on('data',d=>logs+=d); child.stderr.on('data',d=>logs+=d); child.on('exit',()=>exited=true);
let browser;
try {
 for(let i=0;i<200&&!logs.includes('"event":"app.listening"');i++){if(exited)throw Error(logs);await new Promise(r=>setTimeout(r,50));}
 assert.ok(logs.includes('"event":"app.listening"'),logs);
 browser=await chromium.launch({headless:true,args:['--no-proxy-server'],...(process.env.PIWORK_TEST_BROWSER_BIN?{executablePath:process.env.PIWORK_TEST_BROWSER_BIN}:{channel:'chromium'})});
 const results=[];
 for(const viewport of [{width:1440,height:900},{width:390,height:700}]) for(const colorScheme of ['light','dark']) {
  const page=await browser.newPage({viewport,colorScheme});
  let tests=0;
  await page.route('**/admin/skills',route=>route.request().method()==='GET'?route.fulfill({json:{skills:[{name:'example',enabled:true,files:1,bytes:10}]}}):route.continue());
  await page.route('**/admin/model-tests',route=>{tests++;const input=route.request().postDataJSON();return route.fulfill({json:{success:true,category:'success',api:input.api,model:input.model,testMessage:'Reply with OK.',replyText:'Synthetic OK',replyTruncated:false,checkedAt:new Date().toISOString(),durationMs:1}});});
  async function sample(locator) {
   await expect(locator).toBeVisible(); await page.mouse.move(0,0); await page.waitForTimeout(180);
   const measure=()=>locator.evaluate(el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();return {background:s.backgroundColor,border:s.borderColor,borderWidth:s.borderWidth,transition:s.transitionDuration,rect:{x:r.x,y:r.y,width:r.width,height:r.height}};});
   const rest=await measure(); await locator.hover(); await page.waitForTimeout(180); const hover=await measure();
   assert.equal(rest.background,'rgba(0, 0, 0, 0)'); assert.notEqual(hover.background,rest.background); assert.deepEqual(hover.rect,rest.rect); assert.ok(rest.rect.width>=24&&rest.rect.height>=24); return {rest,hover};
  }
  await page.goto(origin+'/#/core/setup');
  const advanced=page.locator('#model-advanced'); if(!await advanced.evaluate(el=>el.open))await advanced.locator('summary').click();
  await page.getByLabel('Model ID',{exact:true}).fill('synthetic-model');
  await page.getByLabel('API type',{exact:true}).selectOption('openai-responses');
  await page.getByLabel('Base URL',{exact:true}).fill('https://models.example.invalid/v1');
  await page.getByLabel('API Key',{exact:true}).fill('synthetic-key');
  await page.getByRole('button',{name:'Test',exact:true}).click();
  const dialog=page.locator('#test-dialog:modal'); await expect(dialog).toBeVisible();
  const close=dialog.locator('.desktop-dialog-close'); const setup=await sample(close);
  if(viewport.width===1440&&colorScheme==='light')await page.screenshot({path:join(output,'hosted-quick-setup.png')});
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0); assert.equal(tests,1);
  await page.goto(origin+'/');
  await page.locator('.workbench-link').click();
  await page.locator('[data-action=account]').click();
  await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
  await expect(page.locator('#core-settings-slot')).toBeVisible();
  if(viewport.width<760)await page.locator('.desktop-shell-open [data-shell-toggle]').click();
  await page.locator('#desktop-sidebar-slot a[href="/#/core/skills"]').click();
  if(viewport.width<760 && await page.locator('#desktop-sidebar').evaluate(el=>!el.hasAttribute('inert')))await page.locator('#desktop-sidebar [data-shell-toggle]').click();
  const trigger=page.locator('[data-action=catalog-more][data-name=example]'); const settings=await sample(trigger);
  if(viewport.width===390&&colorScheme==='dark')await page.screenshot({path:join(output,'hosted-core-settings.png')});
  results.push({viewport,colorScheme,setup,settings,modelTestsIntercepted:tests});
  await page.close();
 }
 await writeFile(join(output,'hosted-settings-results.json'),JSON.stringify({origin:'isolated synthetic local Core',results},null,2));
 console.log(`PASS: ${results.length} combinations; output ${output}`);
} finally {
 if(browser)await browser.close();
 if(!exited){child.kill('SIGTERM'); await new Promise(r=>{const t=setTimeout(()=>{child.kill('SIGKILL');r();},5000);child.once('exit',()=>{clearTimeout(t);r();});});}
 await rm(dir,{recursive:true,force:true}); await rm(dir+'.test-rpc.json',{force:true});
}
