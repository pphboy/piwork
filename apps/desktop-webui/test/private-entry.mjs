import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {buildNativeTestServer} from '../../../scripts/native-test-server.mjs';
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
let child;
let errorOutput='';
let browser;
try {
  const agent = 'localhost/piwork-test/agent:settings';
  const binary = buildNativeTestServer(join(root, 'bin'), {
    agent, packageHelper: agent, fileHelper: 'localhost/piwork-test/file-helper:settings',
    snapshotHelper: 'localhost/piwork-test/snapshot-helper:settings',
  });
  child = spawn(binary, ['--ui-port', String(ports[0]), '--core-port', String(ports[1]), '--data-dir', join(root, 'core')], {
    env: {...process.env, PIWORK_TEST_PRIVATE_INSTALLATION: '1', DISPLAY: '', WAYLAND_DISPLAY: ''},
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.stderr.on('data', c => errorOutput += c);
  for(let i=0;;i++) {
    try { if ((await fetch(origin+'/healthz')).ok) break; } catch {}
    if(i===75 || child.exitCode!==null) throw new Error(errorOutput);
    await new Promise(r=>setTimeout(r,100));
  }
  browser=await chromium.launch({executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined});
  const themePage = await browser.newPage({locale:'en'});
  await themePage.goto(origin + '/');
  await themePage.locator('#quick-setup').waitFor();
  for (const width of [1440, 360]) {
    await themePage.setViewportSize({width, height:780});
    await themePage.emulateMedia({colorScheme:'light'});
    const light = await themePage.locator('#model-key').evaluate(input => getComputedStyle(input).backgroundColor);
    await themePage.emulateMedia({colorScheme:'dark'});
    const dark = await themePage.locator('#model-key').evaluate(input => getComputedStyle(input).backgroundColor);
    assert.notEqual(light, dark);
    console.log(JSON.stringify({width, light, dark}));
  }
  await themePage.close();
  // Exercise the real entry and its watchdog without changing the response or CSP.
  const recovery = await browser.newPage({locale:'en', viewport:{width:1440,height:780}});
  let stylesheetRequests = 0;
  let blockStylesheet = true;
  await recovery.route(origin + '/style.css', route => {
    stylesheetRequests++;
    return blockStylesheet ? route.abort('failed') : route.continue();
  });
  // Keep the failure active through the root's transition to the setup entry.
  const entry = await recovery.goto(origin + '/');
  const csp = entry.headers()['content-security-policy'];
  assert.ok(csp && /style-src\s+'self'/.test(csp), 'real entry retains same-origin style CSP');
  assert.equal(new URL(recovery.url()).origin, origin);
  const warning = recovery.locator('#piwork-boot-style-warning');
  await recovery.locator('#quick-setup').waitFor();
  await warning.waitFor();
  assert.equal(await recovery.locator('#model-key').isEnabled(), true);
  assert.equal(await warning.isVisible(), true, 'style recovery stays available after Core setup renders');
  blockStylesheet = false;
  await Promise.all([
    recovery.waitForNavigation({timeout: 5000}),
    warning.locator('button[data-boot-recovery]').click({timeout: 5000}),
  ]);
  await recovery.locator('#quick-setup').waitFor();
  assert.ok(stylesheetRequests >= 2, 'reload retries the same-origin stylesheet');
  assert.equal(await warning.count(), 0);
  assert.equal(new URL(recovery.url()).origin, origin);
  for (const width of [1440, 360]) {
    await recovery.setViewportSize({width, height:780});
    await recovery.emulateMedia({colorScheme:'light'});
    const light = await recovery.locator('#model-key').evaluate(input => getComputedStyle(input).backgroundColor);
    await recovery.emulateMedia({colorScheme:'dark'});
    const dark = await recovery.locator('#model-key').evaluate(input => getComputedStyle(input).backgroundColor);
    assert.notEqual(light, dark, `recovered setup follows appearance at ${width}px`);
    console.log(JSON.stringify({recoveryWidth:width, light, dark}));
  }
  await recovery.locator('#model-key').fill('recovered-fixture');
  assert.equal(await recovery.locator('#model-key').inputValue(), 'recovered-fixture');
  await recovery.close();
  // The scoped stylesheet is loaded separately from the global boot watchdog.
  const scoped = await browser.newPage({locale:'en', viewport:{width:1200,height:780}});
  let releaseScoped;
  const scopedGate = new Promise(resolve => { releaseScoped = resolve; });
  let scopedRequests = 0;
  const startupWrites = [];
  scoped.on('request', request => { if (request.method() !== 'GET') startupWrites.push(request.method() + ' ' + new URL(request.url()).pathname); });
  const scopedEntry = await scoped.goto(origin + '/');
  assert.match(scopedEntry.headers()['content-security-policy'], /style-src\s+'self'/);
  await scoped.locator('.workbench-link').click();
  await scoped.route(origin + '/desktop/core-settings.css', async route => {
    scopedRequests++;
    if (scopedRequests === 1) {
      await scopedGate;
      return route.abort('failed');
    }
    return route.continue();
  });
  // Navigate in the workbench so the gate applies only to hosted Settings.
  await scoped.evaluate(() => { location.hash = '#/core/models'; });
  try {
    await scoped.waitForFunction(() => !!document.querySelector('.core-settings-page .settings-pending'), null, {timeout: 5000});
  } catch (error) {
    console.error('Scoped settings startup:', await scoped.evaluate(() => ({url: location.href, body: document.body.innerText.slice(0, 2000)})), {scopedRequests});
    throw error;
  }
  assert.equal(new URL(scoped.url()).hash, '#/core/models');
  assert.equal(await scoped.locator('[data-action=startup-retry]').count(), 0, 'delayed CSS remains pending');
  await scoped.evaluate(() => { location.hash = '#/core/runtime'; });
  await scoped.waitForURL(url => url.hash === '#/core/runtime');
  await scoped.locator('.core-settings-page .settings-pending').waitFor();
  assert.equal(await scoped.getByRole('heading', {name:'Configure runtime', exact:true}).count(), 0);
  await scoped.evaluate(() => { location.hash = '#/core/models'; });
  await scoped.waitForURL(url => url.hash === '#/core/models');
  await scoped.locator('.core-settings-page .settings-pending').waitFor();
  assert.equal(await scoped.getByRole('heading', {name:'Model library', exact:true}).count(), 0);
  releaseScoped();
  const scopedRetry = scoped.locator('[data-action=startup-retry]');
  await scopedRetry.waitFor();
  assert.equal(new URL(scoped.url()).hash, '#/core/models');
  await scopedRetry.focus();
  assert.equal(await scopedRetry.evaluate(el => document.activeElement === el), true, 'Retry is keyboard focusable');
  await scoped.keyboard.press('Enter');
  await scoped.getByRole('heading', {name:'Model library', exact:true}).waitFor();
  assert.equal(new URL(scoped.url()).hash, '#/core/models');
  assert.equal(await scopedRetry.count(), 0);
  assert.equal(scopedRequests, 2);
  assert.deepEqual(startupWrites, [], 'startup and Retry are read-only');
  console.log(JSON.stringify({scopedStylesheet:'delayed, failed, keyboard retry, recovered', requests:scopedRequests, route:new URL(scoped.url()).hash}));
  await scoped.close();
  const page=await browser.newPage({locale:'en',viewport:{width:1200,height:780}});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));

  await page.goto(origin+'/');
  await page.locator('#quick-setup').waitFor();
  assert.equal((await page.request.get(origin+'/desktop/browser/ui/index.js')).status(), 200);
  assert.equal(await page.locator('#model-key').evaluate(input => getComputedStyle(input).borderRadius), '6px');
  assert.equal(await page.locator('#model-form [data-continue]').evaluate(button => getComputedStyle(button).display), 'flex');
  for (const width of [1440, 360]) {
    await page.setViewportSize({width,height:780});
    await page.emulateMedia({colorScheme:'light'});
    const light = await page.locator('#model-key').evaluate(input => getComputedStyle(input).backgroundColor);
    await page.emulateMedia({colorScheme:'dark'});
    const dark = await page.locator('#model-key').evaluate(input => getComputedStyle(input).backgroundColor);
    const field = await page.locator('#model-key').evaluate(input => { const s = getComputedStyle(input); return { border: s.borderRadius, padding: s.padding, minHeight: s.minHeight, font: s.fontSize }; });
    console.log(JSON.stringify({setupFieldWidth:width, light, dark, ...field}));
    assert.equal(field.padding, '4px 8px');
    assert.equal(field.minHeight, '30px');
    assert.equal(field.font, '13px');
    assert.notEqual(dark, light, 'Core setup input follows system appearance');
  }
  await page.emulateMedia({colorScheme:'light'});
  await page.setViewportSize({width:1200,height:780});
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
  const workMenu = page.locator('[data-action="account"]:visible');
  const settings = page.locator('.core-settings-page');
  const settingsNav = page.locator('#desktop-sidebar-slot');
  assert.equal(await page.getByRole('link', {name: 'Core settings', exact: true}).count(), 0);
  await workMenu.click();
  await page.locator('[data-menu-scope="global-account"] [data-action="export-logs"]').waitFor();
  await page.getByRole('menuitem', {name: 'Settings', exact: true}).click();
  await heading('Configure runtime');
  assert.equal(await settings.isVisible(), true);
  for (const width of [1440, 360]) {
    await page.setViewportSize({width,height:780});
    await page.emulateMedia({colorScheme:'light'});
    const light = await settings.locator('.section').first().evaluate(element => getComputedStyle(element).backgroundColor);
    await page.emulateMedia({colorScheme:'dark'});
    const dark = await settings.locator('.section').first().evaluate(element => getComputedStyle(element).backgroundColor);
    assert.notEqual(dark, light, 'scoped Core settings follows system appearance');
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({colorScheme});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await page.locator('#core-settings-dialog').count(), 0, 'Settings is a page, not a dialog');
    }
    console.log(JSON.stringify({settingsWidth:width, light, dark}));
  }
  // Open the hosted dialog with the actual browser locale, not a substituted title.
  for (const [locale, labels] of Object.entries({
    en: {menu:'Settings', title:'Settings', close:'Close dialog', nav:'Core settings', models:'Model library', runtime:'Runtime', configure:'Configure runtime', refresh:'Refresh'},
    'zh-CN': {menu:'设置', title:'设置', close:'关闭对话框', nav:'Core 设置', models:'模型库', runtime:'运行环境', configure:'配置 Runtime', refresh:'刷新'},
  })) {
    const localized = await browser.newPage({locale, viewport:{width:1440,height:780}});
    await localized.goto(origin + '/');
    await localized.locator('.workbench-link').click();
    for (const width of [1440, 360]) {
      await localized.setViewportSize({width,height:780});
      for (const colorScheme of ['light', 'dark']) {
        await localized.emulateMedia({colorScheme});
        await localized.locator('.topbar [data-action="account"]').click();
        await localized.getByRole('menuitem', {name:labels.menu, exact:true}).click();
        const settingsPage = localized.locator('.core-settings-page');
        await settingsPage.getByRole('heading', {name:labels.configure, exact:true}).waitFor();
        assert.equal(await localized.locator('#core-settings-dialog').count(), 0);
        assert.equal(await localized.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        const nav = localized.locator('#desktop-sidebar-slot');
        const openNavigation = async () => {
          if (await localized.locator('#desktop-sidebar').evaluate(el => el.hasAttribute('inert'))) {
            await localized.locator('#desktop-canvas [data-shell-toggle]').click();
          }
        };
        await openNavigation();
        await nav.getByRole('link', {name:labels.models, exact:true}).click();
        await settingsPage.getByRole('heading', {name:labels.models, exact:true}).waitFor();
        await openNavigation();
        await nav.getByRole('link', {name:labels.runtime, exact:true}).click();
        await settingsPage.getByRole('heading', {name:labels.configure, exact:true}).waitFor();
        // On narrow viewports the navigation overlays the page. Close it explicitly
        // before operating the content, as a user can do with the shell control.
        if (width <= 760 && !(await localized.locator('#desktop-sidebar').evaluate(el => el.hasAttribute('inert')))) {
          await localized.locator('#desktop-sidebar [data-shell-toggle]').click();
        }
        await settingsPage.getByRole('button', {name:labels.refresh, exact:true}).click();
        await settingsPage.getByRole('heading', {name:labels.configure, exact:true}).waitFor();
        await openNavigation();
        await nav.locator('[data-settings-return]').click();
        assert.equal(await settingsPage.isVisible(), false);
      }
    }
    await localized.close();
  }
  // Probe real rendered controls at short mobile sizes in both locales and themes.
  for (const locale of ['en', 'zh-CN']) {
    const probe = await browser.newPage({locale, viewport:{width:390,height:600}});
    await probe.goto(origin + '/#/core/setup');
    await probe.locator('#model-key').waitFor();
    for (const width of [360, 390]) {
      await probe.setViewportSize({width,height:600});
      for (const colorScheme of ['light', 'dark']) {
        await probe.emulateMedia({colorScheme, reducedMotion:'reduce'});
        const field = probe.locator('#model-key');
        await field.focus();
        const styles = await field.evaluate(el => {
          const style = getComputedStyle(el);
          return {font:style.fontSize, height:style.minHeight, outline:style.outlineStyle, background:style.backgroundColor};
        });
        assert.equal(styles.font, '13px');
        assert.equal(styles.height, '30px');
        assert.notEqual(styles.outline, 'none');
        assert.equal(await probe.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        const longLabel = probe.locator('.setup-steps li span').last();
        await longLabel.evaluate(el => { el.textContent = 'Long setup label 设置准备状态 '.repeat(8); });
        assert.equal(await probe.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      }
    }
    await probe.close();
  }
  const modalTiming = await settings.evaluate(el => {
    const style = getComputedStyle(el);
    return {animation:style.animationName, transition:style.transitionDuration};
  });
  assert.equal(modalTiming.animation, 'none');
  assert.equal(modalTiming.transition, '0s');
  // Reload the actual hosted Settings route with CSS blocked, not an admin URL
  // that redirects before the watchdog has observed the final document.
  let settingsStylesheetRequests = 0;
  let blockSettingsStylesheet = true;
  await page.route(origin + '/style.css', route => {
    settingsStylesheetRequests++;
    return blockSettingsStylesheet ? route.abort('failed') : route.continue();
  });
  await page.reload();
  await heading('Configure runtime');
  const settingsWarning = page.locator('#piwork-boot-style-warning');
  await settingsWarning.waitFor();
  assert.equal(await settings.isVisible(), true);
  assert.equal(await settingsWarning.evaluate(element => element.parentElement === document.body), true, 'warning remains on the page');
  const settingsRoute = new URL(page.url()).hash;
  const warningSkill = await page.evaluate(async () => {
    const session = await (await fetch('/_desktop/api/core/session')).json();
    const directory = new FormData();
    directory.set('directoryName', 'warning-fixture');
    directory.append('files', new Blob(['---\nname: warning-fixture\ndescription: Fixture\n---\n']), 'SKILL.md');
    return (await fetch('/_desktop/api/core/admin/skills', {
      method: 'POST', headers: {'X-Csrf-Token': session.csrfToken}, body: directory,
    })).status;
  });
  assert.equal(warningSkill, 201);
  await page.goto(origin + '/#/core/skills');
  const actions = settings.locator('[data-library-menu][data-name="warning-fixture"]');
  await actions.locator('button').click();
  await page.getByRole('menuitem', {name: 'Skill information'}).click();
  const information = page.locator('.settings-child-dialog[open]');
  await information.waitFor();
  console.log('settings-warning-dialog-state', JSON.stringify(await page.evaluate(() => {
    const warning = document.getElementById('piwork-boot-style-warning');
    return {
      warningParent: warning?.parentElement?.outerHTML.slice(0, 300),
      warningDialog: warning?.closest('dialog')?.className ?? null,
      dialogs: [...document.querySelectorAll('dialog[open]')].map(dialog => ({className: dialog.className, text: dialog.textContent?.slice(0, 160)})),
      stylesheets: [...document.querySelectorAll('link[rel=stylesheet]')].map(link => ({href: link.href, loaded: !!link.sheet})),
    };
  })), {settingsStylesheetRequests});
  assert.equal(await settingsWarning.evaluate(element => element.closest('dialog')?.classList.contains('settings-child-dialog')), true);
  const closeInformation = information.getByRole('button', {name: 'Close dialog', exact: true});
  assert.equal(await closeInformation.count(), 1, 'read-only information has one named close control');
  assert.equal(await information.locator('.desktop-dialog-header [data-action="close-dialog"]').count(), 1);
  assert.equal(await information.locator('footer, .dialog-footer, .desktop-dialog-footer').count(), 0, 'read-only information has no footer');
  await closeInformation.click();
  await information.waitFor({state: 'hidden'});
  assert.equal(await settingsWarning.evaluate(element => element.parentElement === document.body), true, 'warning returns to the page');
  await actions.locator('button').click();
  await page.getByRole('menuitem', {name: 'Skill information'}).click();
  await information.waitFor();
  blockSettingsStylesheet = false;
  // The existing warning stays actionable even above a read-only child dialog.
  await settingsWarning.locator('button[data-boot-recovery]').click({timeout: 5000, noWaitAfter: true});
  await settingsWarning.waitFor({state: 'hidden', timeout: 5000});
  await heading('Library');
  assert.equal(await settings.isVisible(), true);
  assert.equal(new URL(page.url()).hash, '#/core/skills', 'reload preserves the hosted Settings route');
  await page.goto(origin + '/' + settingsRoute);
  await heading('Configure runtime');
  assert.equal(await settings.locator('#modelRef').isEnabled(), true);
  assert.equal(await settingsWarning.count(), 0);
  assert.ok(settingsStylesheetRequests >= 2, 'hosted Settings reload retries stylesheet');
  await page.unroute(origin + '/style.css');
  await page.emulateMedia({colorScheme:'light'});
  await page.setViewportSize({width:1200,height:780});
  assert.equal(await page.locator('#modal').count(), 0);
  assert.deepEqual(await settingsNav.locator('a[data-nav]').allTextContents(), ['Runtime', 'Model library', 'Library', 'New Work defaults']);
  assert.equal(await settingsNav.locator('[aria-current=page]').innerText(), 'Runtime');
  await page.keyboard.press('Escape');
  assert.equal(await settings.isVisible(), true, 'Escape does not close a settings page');
  await settingsNav.locator('[data-settings-return]').click();
  await settings.waitFor({state:'hidden'});
  await workMenu.click();
  await page.getByRole('menuitem', {name: 'Settings', exact: true}).click();
  await heading('Configure runtime');
  await settingsNav.getByRole('link',{name:'Model library',exact:true}).click();
  await page.waitForURL(url => url.hash === '#/core/models');
  await settings.getByRole('heading',{name:'Model library',exact:true}).waitFor();
  await page.goBack();
  await heading('Configure runtime');
  await page.setViewportSize({width:360,height:720});
  await page.waitForFunction(() => matchMedia('(max-width: 760px)').matches && document.querySelector('#desktop-sidebar')?.hasAttribute('inert'));
  const library = settingsNav.getByRole('link',{name:'Library',exact:true});
  if (await page.locator('#desktop-sidebar').evaluate(el => el.hasAttribute('inert'))) {
    await page.locator('#desktop-canvas [data-shell-toggle]').click();
  }
  await settingsNav.getByRole('link', {name: 'New Work defaults', exact: true}).focus();
  await library.focus();
  await page.keyboard.press('Enter');
  await heading('Library');
  if (!(await page.locator('#desktop-sidebar').evaluate(el => el.hasAttribute('inert')))) {
    await page.locator('#desktop-sidebar [data-shell-toggle]').click();
  }
  const catalogSearch = settings.locator('#catalog-search');
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({colorScheme:scheme});
    const appearance = await catalogSearch.evaluate(el => {
      const s = getComputedStyle(el);
      return {font:s.fontSize, minHeight:s.minHeight, paddingLeft:s.paddingLeft, background:s.backgroundColor};
    });
    assert.equal(appearance.font, '13px');
    assert.equal(appearance.minHeight, '30px');
    assert.equal(appearance.paddingLeft, '31px');
    console.log(JSON.stringify({catalogSearch:scheme, ...appearance}));
  }
  await page.emulateMedia({colorScheme:'light'});
  await catalogSearch.fill('synthetic-search');
  assert.equal(await catalogSearch.inputValue(), 'synthetic-search');
  await catalogSearch.fill('');
  assert.equal(new URL(page.url()).hash,'#/core/skills');
  await settings.locator('[data-action=library-kind][data-kind=packages]').click();
  await page.waitForURL(url => url.hash === '#/core/packages');
  await heading('Library');
  await page.goBack();
  await page.waitForURL(url => url.hash === '#/core/skills');
  await page.goForward();
  await page.waitForURL(url => url.hash === '#/core/packages');
  await settings.locator('[data-kind=packages][aria-selected=true]').waitFor();
  await page.goto(origin+'/#/core/defaults');
  await page.waitForURL(url=>url.hash==='#/core/defaults');
  await settingsNav.locator('[aria-current=page][href$="/defaults"]').waitFor({state:'attached'});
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
  await page.goto(origin+'/#/core/skills/private-entry-skill');
  await page.waitForURL(url=>url.hash==='#/core/skills/private-entry-skill');
  const editor = page.locator('#file-editor');
  await editor.waitFor();
  const updated = (await editor.inputValue()).replace('Original skill.', 'Edited skill.');
  await editor.fill(updated);
  await settingsNav.locator('[data-settings-return]').click();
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
  const verify = settings.getByRole('status').getByRole('button', {name: 'Verify current file', exact: true});
  await verify.waitFor();
  await settingsNav.locator('[data-settings-return]').click();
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
  await page.goto(`${origin}/#/core/operations/${taskId}`);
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
    // The settings page now owns the only main element; mount unrelated
    // Desktop feedback outside its independently rendered surface.
    document.querySelector('#desktop-sidebar').append(receipt);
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
  await settings.locator('#add-default').check();
  await settings.locator('#dialog-submit').click();
  const resume = settings.locator('#dialog-submit[data-resume-submission=true]');
  await resume.waitFor();
  await page.keyboard.press('Escape');
  const discardPackageDraft = settings.getByRole('alertdialog', {name: 'Discard unsaved changes?', exact: true});
  await discardPackageDraft.getByRole('button', {name: 'Discard changes', exact: true}).click();
  await settings.locator('#dialog-form').waitFor({state: 'hidden'});
  await settingsNav.locator('[data-settings-return]').click();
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
  assert.equal(packageRequests[0].addToDefaults, true);
  assert.deepEqual(packageRequests[1], packageRequests[0]);
  await page.goBack();
  await page.waitForURL(url => url.hash === '#/core/packages');
  await installPackage.waitFor();
  assert.equal(await packageOperation.count(), 0);
  await page.goForward();
  await page.waitForURL(url => url.hash === '#/core/operations/' + taskId);
  await packageOperation.waitFor();
  await page.unroute('**/_desktop/api/core/admin/packages');
  await settingsNav.locator('[data-settings-return]').click();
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
  await page.locator('#quick-setup').getByRole('status').filter({
    hasText: /Model saved\. Runtime was not bound\..*Continue to retry only the binding\./,
  }).waitFor();
  await page.locator('#choose-form').getByRole('button',{name:'Save and continue',exact:true}).click();
  await page.waitForFunction(async () => {
    const res=await fetch('/_desktop/api/core/admin/runtime');
    return res.ok && (await res.json()).configured===true;
  });
  const persisted = await page.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage, document.body.innerText, location.href]));
  assert(!persisted.includes('fixture-only-model-key'), 'submitted credentials stay out of persistent UI state');
  assert.equal(creates,1);
  assert.equal(binds,2);
  assert.equal(tests,0);
  await page.unroute('**/_desktop/api/core/admin/runtime');
  await page.goto(origin + '/#/core/setup?step=prepare');
  await page.locator('#preparation-answer').waitFor();
  await page.getByRole('link', {name: 'Models', exact: true}).click();
  await settings.getByRole('heading', {name: 'Model library', exact: true}).waitFor();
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
  await settings.getByText('Runtime details', {exact: true}).click();
  await settings.getByRole('button', {name: 'Edit runtime', exact: true}).click();
  const runtimeSelect = settings.locator('#modelRef');
  await runtimeSelect.evaluate(node => { node.dataset.keepDuringWorksRead = 'yes'; });
  // The A1 shell only refreshes Works on visibility when the directory is
  // active; Settings must retain the editor without fetching hidden Works.
  let hiddenWorksReads = 0;
  const countHiddenWorks = request => { if (new URL(request.url()).pathname === '/_desktop/api/works') hiddenWorksReads++; };
  page.on('request', countHiddenWorks);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500);
  page.off('request', countHiddenWorks);
  assert.equal(hiddenWorksReads, 0);
  assert.equal(await runtimeSelect.getAttribute('data-keep-during-works-read'), 'yes');

  let runtimeWrites = 0;
  await page.route('**/_desktop/api/core/admin/runtime', async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    runtimeWrites++;
    await route.abort('failed');
  });
  await settings.locator('#runtime-form button[type=submit]').click();
  const readRuntime = settings.getByRole('button', {name: 'Read current runtime', exact: true});
  await readRuntime.first().waitFor();
  await settingsNav.locator('[data-settings-return]').click();
  const discard = page.locator('dialog[aria-labelledby=discard-title]');
  if (await discard.isVisible()) await discard.locator('[data-discard-choice=discard]').click();
  await settings.waitFor({state: 'hidden'});
  assert.equal(await search.inputValue(), 'keep-work-filter');
  await workMenu.click();
  await page.getByRole('menuitem', {name: 'Settings', exact: true}).click();
  await readRuntime.first().click();
  await readRuntime.first().waitFor({state: 'hidden'});
  assert.equal(runtimeWrites, 1);
  await page.unroute('**/_desktop/api/core/admin/runtime');
  const apiRead = endpoint => page.evaluate(async endpoint => {
    const response = await fetch('/_desktop/api/core/admin/' + endpoint);
    if (!response.ok) throw new Error('Could not read ' + endpoint);
    return response.json();
  }, endpoint);
  const initialRuntime = await apiRead('runtime');
  const initialModel = (await apiRead('models')).models[0];
  const modelLibrary = settingsNav.getByRole('link', { name: 'Model library', exact: true });
  const runtimeNav = settingsNav.getByRole('link', { name: 'Runtime', exact: true });
  const defaultsNav = settingsNav.getByRole('link', { name: 'New Work defaults', exact: true });
  const libraryNav = settingsNav.getByRole('link', { name: 'Library', exact: true });
  const waitForModel = label => settings.locator('[data-setting-default-model]').filter({hasText: label}).waitFor();
  await modelLibrary.click();
  await settings.locator('[data-model-action="open-add"]').click();
  for (const width of [1440, 360]) {
    await page.setViewportSize({width, height:780});
    const fields = {};
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({colorScheme:scheme});
      fields[scheme] = await settings.locator('#model-name').evaluate(el => {
        const s = getComputedStyle(el);
        return {background:s.backgroundColor, color:s.color, border:s.borderRadius, padding:s.padding, minHeight:s.minHeight, font:s.fontSize};
      });
      assert.equal(fields[scheme].font, '13px');
      assert.equal(fields[scheme].padding, '4px 8px');
      assert.equal(fields[scheme].minHeight, '30px');
      assert.equal(fields[scheme].border, '6px');
    }
    assert.notEqual(fields.light.background, fields.dark.background);
    console.log(JSON.stringify({settingsModelFieldWidth:width, fields}));
  }
  await page.emulateMedia({colorScheme:'light'});
  await page.setViewportSize({width:1200,height:780});
  await settings.locator('#model-name').fill('Settings mock model');
  await settings.locator('#model-id').fill('settings-mock-v2');
  await settings.locator('#model-base-url').fill('https://settings-fixture.invalid/v1');
  await settings.locator('#model-key').fill('fixture-only-second-key');
  const addedModel = settings.getByRole('link', { name: 'Settings mock model', exact: true });
  await settings.locator('[data-model-form] button[type=submit]').click();
  await page.waitForURL(url => /^#\/core\/models\/.+/.test(url.hash));
  await settings.getByRole('heading', {name: 'Settings mock model', exact: true}).waitFor();
  await modelLibrary.click();
  await addedModel.waitFor();
  assert.equal((await apiRead('default-work')).configuration.modelRef, initialModel.modelRef);
  assert.equal(await addedModel.locator('xpath=ancestor::div[contains(@class,"catalog-row")]').getByText('Default model for new Work', {exact: true}).count(), 0);
  const secondModel = (await apiRead('models')).models.find(model => model.name === 'Settings mock model');
  assert.ok(secondModel);

  const modelPatches = [];
  const runtimePuts = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/admin/default-work') && request.method() === 'PATCH') {
      modelPatches.push(request.postDataJSON());
    }
    if (url.pathname.endsWith('/admin/runtime') && request.method() === 'PUT') {
      runtimePuts.push(request.postDataJSON());
    }
  });
  const runtimeAPI = '**/_desktop/api/core/admin/runtime';
  let failRuntimeReadback = false;
  await runtimeNav.click();
  await settings.getByText('Runtime details', {exact: true}).click();
  await settings.getByRole('button', {name: 'Edit runtime', exact: true}).click();
  await page.route(runtimeAPI, async route => {
    if (route.request().method() === 'PUT') {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      return route.abort('failed');
    }
    if (failRuntimeReadback) return route.abort('failed');
    return route.continue();
  });
  await settings.getByRole('button', {name: 'Save runtime', exact: true}).click();
  await readRuntime.waitFor();
  await modelLibrary.click();
  await addedModel.click();
  const setModelDefault = settings.getByRole('button', {name: 'Set as default model', exact: true});
  const goToRuntimeReadback = settings.getByRole('link', {name: 'Read current runtime', exact: true});
  await goToRuntimeReadback.waitFor();
  assert.equal(await setModelDefault.isDisabled(), true);

  await goToRuntimeReadback.click();
  await readRuntime.waitFor();
  failRuntimeReadback = true;
  const failedRead = page.waitForEvent('requestfailed', request =>
    request.method() === 'GET' && request.url().endsWith('/admin/runtime'));
  await readRuntime.click();
  await failedRead;
  const retryRuntime = settings.locator('.owned-feedback.unknown [data-action="readback"]');
  await retryRuntime.waitFor();
  await page.waitForFunction(() => !document.querySelector('.owned-feedback.unknown [data-action="readback"]')?.disabled);
  await modelLibrary.click();
  await addedModel.click();
  await goToRuntimeReadback.waitFor();
  assert.equal(await setModelDefault.isDisabled(), true);
  assert.deepEqual(modelPatches, []);
  failRuntimeReadback = false;

  await goToRuntimeReadback.click();
  await retryRuntime.click();
  await retryRuntime.waitFor({state: 'hidden'});
  await modelLibrary.click();
  await addedModel.click();
  await setModelDefault.waitFor();
  assert.equal(await setModelDefault.isEnabled(), true);
  assert.deepEqual(runtimePuts, [{modelRef: initialModel.modelRef}]);
  assert.deepEqual(modelPatches, []);
  await page.unroute(runtimeAPI);
  runtimePuts.length = 0;

  await runtimeNav.click();
  await settings.getByRole('button', { name: 'Change default model', exact: true }).click();
  await settings.locator('#modelRef').selectOption(secondModel.modelRef);
  await settings.getByRole('button', { name: 'Set as default model', exact: true }).click();
  const defaultModelRow = settings.locator('.core-setting-row').filter({has: page.locator('[data-setting-default-model]')});
  const confirmedModel = defaultModelRow.getByText(secondModel.name, {exact: true});
  await confirmedModel.waitFor();
  await defaultModelRow.locator('[data-action="edit-default-model"]:enabled').waitFor();
  await page.waitForFunction(() => ['edit-default-model', 'verify-runtime', 'refresh'].every(action => {
    const control = document.querySelector('.core-settings-page [data-action="' + action + '"]');
    const rect = control?.getBoundingClientRect();
    return rect && control.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }));
  await page.setViewportSize({width: 360, height: 720});
  await page.waitForFunction(() => matchMedia('(max-width: 760px)').matches && document.querySelector('#desktop-sidebar')?.hasAttribute('inert'));
  await confirmedModel.waitFor();
  await page.locator('.desktop-shell-open [data-shell-toggle]').click();
  await page.waitForFunction(() => {
    const links = [...document.querySelectorAll('#desktop-sidebar-slot a[data-nav]')];
    return links.length === 4 && links.every(link => {
      const rect = link.getBoundingClientRect();
      return link.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    });
  });
  await page.locator('#desktop-sidebar [data-shell-toggle]').click();
  await page.waitForFunction(() => document.querySelector('#desktop-sidebar')?.hasAttribute('inert'));
  await page.setViewportSize({width: 1200, height: 780});
  assert.deepEqual(modelPatches, [{modelRef: secondModel.modelRef}]);
  assert.equal(runtimePuts.length, 0);
  assert.equal((await apiRead('runtime')).agentImage, initialRuntime.agentImage);
  assert.equal((await apiRead('runtime')).modelRef, secondModel.modelRef);
  await defaultsNav.click();
  await waitForModel(secondModel.name);
  await modelLibrary.click();
  await addedModel.locator('xpath=ancestor::div[contains(@class,"catalog-row")]').getByText('Default model for new Work', {exact: true}).waitFor();
  await settings.getByRole('link', {name: initialModel.name, exact: true}).click();

  await page.route('**/_desktop/api/core/admin/default-work', async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    await route.abort('failed');
  });
  await settings.getByRole('button', { name: 'Set as default model', exact: true }).click();
  const readDefault = settings.getByRole('button', {name: 'Check saved default model', exact: true});
  await readDefault.waitFor();
  assert.equal(await settings.getByRole('button', {name: 'Set as default model', exact: true}).isDisabled(), true);
  await readDefault.click();
  await readDefault.waitFor({state: 'hidden'});
  await settings.locator('.settings-model-badges').getByText('Default model for new Work', {exact: true}).waitFor();
  await page.unroute('**/_desktop/api/core/admin/default-work');
  assert.deepEqual(modelPatches, [{modelRef: secondModel.modelRef}, {modelRef: initialModel.modelRef}]);

  await runtimeNav.click();
  await settings.getByText('Runtime details', {exact: true}).click();
  await settings.getByRole('button', {name: 'Edit runtime', exact: true}).click();
  assert.match(await settings.locator('#runtime-form').innerText(), /uses this release’s Agent image/);
  await settings.getByRole('button', {name: 'Save runtime', exact: true}).click();
  await page.waitForFunction(() => !document.querySelector('#runtime-form'));
  assert.deepEqual(runtimePuts, [{modelRef: initialModel.modelRef}]);
  assert.equal((await apiRead('runtime')).agentImage, (await apiRead('runtime-defaults')).agentImage);

  await libraryNav.click();
  const selectFromLibrary = settings.getByRole('button', {name: 'Select in New Work defaults', exact: true});
  const skillName = 'private-entry-skill';
  const defaultSkill = settings.locator('[data-default-skill="private-entry-skill"]');
  await selectFromLibrary.click();
  await defaultSkill.waitFor();
  assert.equal(await defaultSkill.evaluate(input => document.activeElement === input), true);
  assert.equal(await defaultSkill.isChecked(), false);
  assert.equal(modelPatches.length, 2);
  await defaultSkill.check();

  await settings.getByRole('button', {name: 'Go to Library to add', exact: true}).click();
  const returnToSkills = settings.getByRole('button', {name: 'Return to Skills selection', exact: true});
  await returnToSkills.waitFor();
  await settingsNav.locator('[data-settings-return]').click();
  const journeyDiscardDetail = 'Closing Settings will discard the New Work defaults draft.';
  await discard.getByText(journeyDiscardDetail, {exact: true}).waitFor();
  await discard.locator('[data-discard-choice=cancel]').click();
  await returnToSkills.waitFor();

  await page.evaluate(() => {
    const current = location.href;
    const state = history.state;
    history.replaceState(null, '', '/#/works');
    history.pushState(state, '', current);
  });
  await page.goBack();
  await discard.getByText(journeyDiscardDetail, {exact: true}).waitFor();
  await discard.locator('[data-discard-choice=cancel]').click();

  await editor.fill('Unsaved library file and default draft');
  await page.keyboard.press('Escape');
  assert.equal(await settings.isVisible(), true, 'Escape does not leave the settings page');
  const closeBoth = page.locator('.unsaved-dialog');
  await settingsNav.locator('[data-settings-return]').click();
  await closeBoth.getByText(journeyDiscardDetail, {exact: true}).waitFor();
  await closeBoth.getByRole('button', {name: 'Continue editing', exact: true}).click();
  assert.equal(await editor.inputValue(), 'Unsaved library file and default draft');
  await returnToSkills.waitFor();
  await settingsNav.locator('[data-settings-return]').click();
  await closeBoth.locator('[data-action=discard-transition]').click();
  await settings.waitFor({state: 'hidden'});
  await page.evaluate(() => { location.hash = '#/core/defaults'; });
  await settings.getByRole('button', {name: 'Edit Skills', exact: true}).click();
  assert.equal(await defaultSkill.isChecked(), false);
  assert.deepEqual(modelPatches, [{modelRef: secondModel.modelRef}, {modelRef: initialModel.modelRef}]);

  await defaultSkill.check();
  await settings.getByRole('button', {name: 'Go to Library to add', exact: true}).click();
  await returnToSkills.waitFor();
  assert.equal(await editor.inputValue(), updated);
  await editor.fill('Unsaved library draft');
  await returnToSkills.click();
  await page.locator('.unsaved-dialog [data-action=cancel-transition]').last().click();
  assert.equal(await editor.inputValue(), 'Unsaved library draft');
  await returnToSkills.click();
  await page.locator('.unsaved-dialog [data-action=discard-transition]').click();
  await defaultSkill.waitFor();
  assert.equal(await defaultSkill.isChecked(), true);

  await settings.getByRole('button', {name: 'Edit instructions', exact: true}).click();
  const instructions = 'Settings smoke fixture instructions.';
  await settings.locator('#agents-file').setInputFiles({
    name: 'AGENTS.md', mimeType: 'text/markdown', buffer: Buffer.from(instructions),
  });
  await page.waitForFunction(value => document.querySelector('#agentsMd')?.value === value, instructions);
  assert.match(await settings.locator('#dirty-label').innerText(), /Skills: added private-entry-skill.*AGENTS.md changed/);
  await libraryNav.click();
  await discard.locator('[data-discard-choice=cancel]').click();
  assert.equal(await settings.locator('#agentsMd').inputValue(), instructions);
  assert.equal(modelPatches.length, 2);
  const saveDefaults = settings.getByRole('button', {name: 'Save defaults', exact: true});
  await saveDefaults.click();
  await settings.locator('#dirty-label').filter({hasText: 'No unsaved changes'}).waitFor();
  assert.deepEqual(modelPatches[2], {skills: [skillName], agentsMd: instructions});
  const savedDefaults = await apiRead('default-work');
  assert.deepEqual(savedDefaults.configuration.skills, [skillName]);
  assert.equal(savedDefaults.configuration.agentsMd, instructions);

  await libraryNav.click();
  await settings.locator('.settings-library-default').getByText('Used for new Work', {exact: true}).waitFor();
  assert.equal(await selectFromLibrary.count(), 0);
  await defaultsNav.click();
  await settings.getByRole('button', {name: 'Edit Skills', exact: true}).click();
  await settings.getByRole('button', {name: 'Clear all', exact: true}).click();
  await settings.locator('#dirty-label').filter({hasText: 'Defaults saved. Only future Work is affected.'}).waitFor();
  assert.deepEqual(modelPatches[3], {skills: []});
  assert.deepEqual((await apiRead('default-work')).configuration.skills, []);

  await libraryNav.click();
  await selectFromLibrary.waitFor();
  await page.route('**/_desktop/api/core/admin/skills', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    const skill = json.skills.find(skill => skill.name === skillName);
    skill.enabled = false;
    await route.fulfill({response, json});
  });
  await selectFromLibrary.click();
  const unavailable = settings.locator('[data-default-target-unavailable]');
  await unavailable.waitFor();
  assert.match(await unavailable.innerText(), /private-entry-skill.*[Dd]isabled/);
  assert.equal(await unavailable.evaluate(element => document.activeElement === element), true);
  assert.equal(modelPatches.length, 4);
  await page.unroute('**/_desktop/api/core/admin/skills');

  const modelId = await page.evaluate(async () => {
    const response = await fetch('/_desktop/api/core/admin/models');
    return (await response.json()).models[0].id;
  });
  await page.goto(origin + '/#/core/models/' + encodeURIComponent(modelId));
  await settings.locator('[data-model-form]').waitFor();
  assert.equal(await settings.locator('#model-key').inputValue(), '');

  await settingsNav.getByRole('link', {name: 'Model library', exact: true}).click();
  await settings.locator('[data-model-form]').waitFor({state: 'hidden'});
  const modelHash = '#/core/models/' + encodeURIComponent(modelId);
  await page.evaluate(hash => { location.hash = hash; }, modelHash);
  const modelName = settings.locator('#model-name');
  await modelName.fill('Unsaved settings verification draft');
  await settingsNav.locator('[data-settings-return]').click();
  await discard.waitFor();
  await page.goBack();
  await page.waitForURL(url => url.hash === modelHash);
  assert.equal(await discard.count(), 1);
  await discard.locator('[data-discard-choice=cancel]').click();
  await discard.waitFor({state: 'hidden'});
  assert.equal(await modelName.inputValue(), 'Unsaved settings verification draft');
  assert.equal(await settings.isVisible(), true);
  assert.deepEqual(errors,[]);
  console.log('Private Core Settings navigation, model selection, and default configuration verified.');

} catch(e) {
  console.error(errorOutput);
  throw e;
}
finally {
  if(browser)await browser.close();
  if (child?.exitCode === null) {
    child.kill('SIGTERM');
    await once(child, 'exit');
  }
  await rm(root,{recursive:true,force:true});
}
