import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

// Exercise the actual React confirmation renderer, including its Radix focus owner.
test('Stop confirmation keeps target and actions reachable at short height without submitting on close', async t => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN || '/usr/bin/chromium-browser' });
  t.after(() => browser.close());
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8') + await readFile(new URL('../public/operation-panels-v6.css', import.meta.url), 'utf8');
  const bundle = await readFile(new URL('../browser/ui/index.js', import.meta.url), 'utf8');
  const page = await browser.newPage({ viewport: { width: 360, height: 320 } });
  await page.setContent(`<style>${css}</style><div id="stop-confirmation-mount"></div>`);
  await page.addScriptTag({ type: 'module', content: `import { mountStopConfirmation } from ${JSON.stringify(`data:text/javascript;base64,${Buffer.from(bundle).toString('base64')}`)}; window.mountStop = mountStopConfirmation;` });
  await page.waitForFunction(() => !!(window as any).mountStop);
  await page.evaluate(() => {
    let confirmation: any;
    (window as any).confirmed = 0;
    (window as any).closeCount = 0;
    (window as any).openStop = () => {
      confirmation = (window as any).mountStop(document.querySelector('#stop-confirmation-mount'));
      confirmation.render({
        title: 'Stop Original Work?', body: 'Stop current Run, Services and file connections. '.repeat(20), preserved: 'Persistent data is preserved.', impact: 'Entire Work · Services · Agent · Files', exportAfter: 'The package may contain private data and credentials.', cancel: 'Cancel', confirm: 'Stop and export', workId: 'original-work', exportStop: true,
        onClose: () => {
          (window as any).closeCount++;
          confirmation.dispose();
        },
        onConfirm: (element: HTMLElement) => {
          (window as any).confirmed++;
          (window as any).target = [element.dataset.id, element.dataset.exportStop];
        }
      });
    };
    (window as any).openStop();
  });
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Original Work');
  await expect(dialog.locator('.desktop-dialog-header')).toHaveCount(1);
  await expect(dialog.getByRole('button')).toHaveCount(2);
  await expect(dialog.locator('.desktop-dialog-close')).toHaveCount(0);
  const stopFrame = await dialog.evaluate(el => {
    const style = getComputedStyle(el);
    const header = el.querySelector('.desktop-dialog-header');
    return { radius: style.borderRadius, shadow: style.boxShadow, header: header?.getBoundingClientRect().height ?? 0 };
  });
  assert.equal(stopFrame.radius, '14px');
  assert.notEqual(stopFrame.shadow, 'none');
  assert.equal(stopFrame.header, 44);
  assert.equal(await dialog.locator('.desktop-dialog-body').evaluate(el => el.scrollHeight > el.clientHeight), true);
  const overlayColor = await page.locator('[data-piwork-modal-overlay]').evaluate(el => getComputedStyle(el).backgroundColor);
  const tokenBackdrop = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.background = 'var(--dialog-backdrop)';
    document.body.append(probe);
    const value = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return value;
  });
  assert.equal(overlayColor, tokenBackdrop);
  await page.locator('[data-piwork-modal-overlay]').click({ position: { x: 2, y: 2 }, force: true });
  assert.deepEqual(await page.evaluate(() => [(window as any).closeCount, (window as any).confirmed]), [0, 0]);
  await expect(dialog).toContainText('Entire Work');
  await expect(dialog).toContainText('private data');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport();
  const confirm = dialog.getByRole('button', { name: 'Stop and export' });
  await expect(confirm).toHaveAttribute('data-id', 'original-work');
  await confirm.focus();
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Escape');
  assert.deepEqual(await page.evaluate(() => [(window as any).closeCount, (window as any).confirmed]), [1, 0]);
  await page.evaluate(() => (window as any).openStop());
  await expect(dialog).toContainText('Original Work');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  assert.deepEqual(await page.evaluate(() => [(window as any).closeCount, (window as any).confirmed]), [2, 0]);
  // The production owner unmounts on close; re-render here exercises the same renderer with a fresh target.
  await page.evaluate(() => (window as any).openStop());
  await confirm.click();
  assert.deepEqual(await page.evaluate(() => [(window as any).closeCount, (window as any).confirmed, (window as any).target]), [2, 1, ['original-work', 'true']]);
});

test('native centered dialog shares the Stop frame, backdrop, 44px header and scrollable actions', async t => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN || '/usr/bin/chromium-browser' });
  t.after(() => browser.close());
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8') + await readFile(new URL('../public/operation-panels-v6.css', import.meta.url), 'utf8');
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.setContent(`<style>${css}</style><dialog id="probe" class="modal desktop-dialog-surface desktop-dialog-layout" aria-labelledby="probe-title" aria-modal="true"><header class="modal-head desktop-dialog-header"><h2 class="desktop-dialog-title" id="probe-title">Synthetic centered dialog with a deliberately long title</h2><button type="button" class="btn desktop-dialog-close" aria-label="Close"><svg width="16" height="16" aria-hidden="true"></svg></button></header><div class="modal-body desktop-dialog-body"><p>${'Long synthetic body content. '.repeat(80)}</p></div><div class="modal-footer desktop-dialog-footer"><button type="button" class="button">Close</button></div></dialog>`);
  await page.evaluate(() => (document.querySelector('#probe') as HTMLDialogElement).showModal());
  const measure = () => page.evaluate(() => {
    const dialog = document.querySelector('#probe') as HTMLDialogElement;
    const style = getComputedStyle(dialog);
    const header = dialog.querySelector('.desktop-dialog-header') as HTMLElement;
    const close = dialog.querySelector('.desktop-dialog-close') as HTMLElement;
    const body = dialog.querySelector('.desktop-dialog-body') as HTMLElement;
    const footer = dialog.querySelector('.desktop-dialog-footer') as HTMLElement;
    const rect = close.getBoundingClientRect();
    return { radius: style.borderRadius, shadow: style.boxShadow, header: header.getBoundingClientRect().height,
      close: [rect.width, rect.height], bodyScrolls: body.scrollHeight > body.clientHeight,
      footerBottom: footer.getBoundingClientRect().bottom, overflow: document.documentElement.scrollWidth > innerWidth,
      backdrop: getComputedStyle(dialog, '::backdrop').backgroundColor };
  });
  const title = page.locator('#probe-title');
  const longTitle = await title.innerText();
  await title.evaluate(element => { element.textContent = 'New Work'; });
  const wide = await measure();
  assert.equal(wide.radius, '14px');
  assert.notEqual(wide.shadow, 'none');
  assert.equal(wide.header, 44);
  await title.evaluate((element, copy) => { element.textContent = copy; }, longTitle);
  const wrapped = await measure();
  assert.ok(wrapped.header > wide.header, 'long titles wrap instead of clipping at 44px');
  assert.ok(await title.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
  const token = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.boxShadow = 'var(--dialog-shadow)';
    probe.style.background = 'var(--dialog-backdrop)';
    document.body.append(probe);
    const style = getComputedStyle(probe);
    const value = { shadow: style.boxShadow, backdrop: style.backgroundColor };
    probe.remove();
    return value;
  });
  assert.equal(wide.shadow, token.shadow);
  assert.equal(wide.backdrop, token.backdrop);
  await page.setViewportSize({ width: 360, height: 320 });
  const narrow = await measure();
  assert.ok(narrow.close[0]! >= 44 && narrow.close[1]! >= 44);
  assert.ok(narrow.header >= 44);
  assert.equal(narrow.bodyScrolls, true);
  assert.ok(narrow.footerBottom <= 320);
  assert.equal(narrow.overflow, false);
});
