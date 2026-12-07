import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = await mkdtemp(join(tmpdir(), 'piwork-ui-'));
let browser;
try {
  await build({ entryPoints: [new URL('./ui-contract-fixture.tsx', import.meta.url).pathname], bundle: true, format: 'esm', outfile: join(dir, 'fixture.js'), jsx: 'automatic' });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.route('http://fixture.test/**', async route => {
    if (route.request().url().endsWith('/fixture.js')) await route.fulfill({ contentType: 'text/javascript', body: await readFile(join(dir, 'fixture.js')) });
    else await route.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'" }, body: '<div id="root"></div><script type="module" src="/fixture.js"></script>' });
  });
  await page.addInitScript(() => { window.cspViolations = []; document.addEventListener('securitypolicyviolation', event => window.cspViolations.push(event.violatedDirective)); });
  await page.goto('http://fixture.test/');
  const disabled = page.getByText('Disabled link');
  assert.equal(await disabled.getAttribute('aria-disabled'), 'true');
  await disabled.click();
  assert.equal(await page.locator('output').textContent(), '0');
  assert.equal(await page.evaluate(() => location.hash), '');
  await page.getByText('Menu', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Action' }).click();
  assert.equal(await page.locator('output').textContent(), '1');
  await page.getByText('Menu', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'More' }).hover();
  await page.getByRole('menuitem', { name: 'Nested' }).waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByText('Dialog', { exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  for (const side of ['left', 'right', 'top', 'bottom']) {
    await page.getByText(`Sheet ${side}`, { exact: true }).click();
    await page.getByRole('dialog', { name: `Sheet ${side} title` }).waitFor();
    assert.equal(await page.locator('[data-piwork-modal-overlay]').count(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);
  }
  assert.deepEqual(await page.evaluate(() => window.cspViolations), []);
  console.log('UI contract smoke passed');
} finally {
  await browser?.close();
  await rm(dir, { recursive: true, force: true });
}
