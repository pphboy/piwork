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
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Original Work');
  await expect(dialog.locator('.desktop-dialog-header')).toHaveCount(1);
  await expect(dialog.getByRole('button')).toHaveCount(2);
  assert.equal(await dialog.locator('.desktop-dialog-body').evaluate(el => el.scrollHeight > el.clientHeight), true);
  await page.locator('[data-piwork-modal-overlay]').click({ position: { x: 2, y: 2 }, force: true });
  assert.deepEqual(await page.evaluate(() => [(window as any).closeCount, (window as any).confirmed]), [0, 0]);
  await expect(dialog).toContainText('Entire Work');
  await expect(dialog).toContainText('private data');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport();
  const confirm = dialog.getByRole('button', { name: 'Stop and export' });
  await expect(confirm).toHaveAttribute('data-id', 'original-work');
  await confirm.focus();
  await expect(confirm).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  assert.deepEqual(await page.evaluate(() => [(window as any).closeCount, (window as any).confirmed]), [1, 0]);
  // The production owner unmounts on close; re-render here exercises the same renderer with a fresh target.
  await page.evaluate(() => (window as any).openStop());
  await confirm.click();
  assert.deepEqual(await page.evaluate(() => [(window as any).closeCount, (window as any).confirmed, (window as any).target]), [1, 1, ['original-work', 'true']]);
});
