import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

// Exercise built Desktop code and styles; only the transport responses are synthetic.
test('A1 shares the production shell across hosts and releases actual canvas space', async t => {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const asset = url.pathname.startsWith('/desktop/browser/') ? '../browser/' + url.pathname.slice('/desktop/browser/'.length)
      : url.pathname === '/style.css' ? '../public/style.css' : url.pathname === '/desktop/piwork-logo.svg' ? '../public/piwork-logo.svg'
        : url.pathname === '/' ? '../public/index.html' : '';
    if (!asset || asset.split('/').slice(1).some(part => part === '..')) return response.writeHead(404).end();
    try {
      const body = await readFile(new URL(asset, import.meta.url));
      if (asset.endsWith('.html')) {
        const mode = url.searchParams.get('mode') === 'hosted' ? '<meta name="piwork-mode" content="hosted">' : '';
        return response.writeHead(200, { 'content-type': 'text/html' }).end(body.toString().replace('<head>', `<head>${mode}`));
      }
      const contentType = asset.endsWith('.js') ? 'text/javascript' : asset.endsWith('.css') ? 'text/css' : 'image/svg+xml';
      return response.writeHead(200, { 'content-type': contentType }).end(body);
    } catch {
      return response.writeHead(404).end();
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const browser = await chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN
    ? { executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { channel: 'chromium' });
  t.after(() => browser.close());
  const fixtures = [
    { mode: 'hosted', locale: 'zh-CN', colorScheme: 'dark', width: 1440, height: 900, touch: false },
    { mode: 'cli', locale: 'en', colorScheme: 'light', width: 1440, height: 900, touch: false },
    { mode: 'hosted', locale: 'en', colorScheme: 'light', width: 360, height: 844, touch: true },
    { mode: 'cli', locale: 'zh-CN', colorScheme: 'dark', width: 360, height: 640, touch: true },
  ] as const;
  for (const { mode, locale, colorScheme, width, height, touch } of fixtures) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme, hasTouch: touch, reducedMotion: 'reduce' });
    try {
      await page.addInitScript(lang => localStorage.setItem('piwork.ui-locale', lang), locale);
      const requests: string[] = [];
      const responses: Record<string, unknown> = {
        session: { state: 'authenticated', generation: 1, csrf: 'fixture-csrf', user: { account: 'fixture-owner', role: 'user' }, coreUrl: 'http://127.0.0.1:17871' },
        preferences: { coreUrl: null },
        status: { health: { available: true }, readiness: { available: true, value: { state: 'READY', ready: true } }, service: { available: true }, files: { available: true } },
        works: { works: [{ id: 'a1-work', name: 'Launch notes', observedState: 'ready', desiredState: 'running' }] },
        'known-operations': { operations: [] },
        skills: { skills: [] },
        packages: { packages: [] },
      };
      await page.route('**/_desktop/api/**', async route => {
        const path = new URL(route.request().url()).pathname.slice('/_desktop/api/'.length);
        requests.push(`${route.request().method()} ${path}`);
        if (Object.hasOwn(responses, path)) await route.fulfill({ json: responses[path] });
        else await route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
      });
      await page.goto(`http://127.0.0.1:${address.port}/?mode=${mode}#/works`);
      await expect(page.locator('#desktop-shell .works-page')).toBeVisible();
      await expect(page.getByRole('link', { name: /Launch notes/ })).toBeVisible();
      const measure = () => page.locator('#desktop-shell').evaluate(shell => {
        const sidebar = shell.querySelector('#desktop-sidebar')!;
        const canvas = shell.querySelector('#desktop-canvas')!;
        return { sidebar: sidebar.getBoundingClientRect().width, canvas: canvas.getBoundingClientRect().width,
          document: document.documentElement.scrollWidth };
      });
      const sidebar = page.locator('#desktop-sidebar');
      const head = sidebar.locator('.desktop-sidebar-head');
      const brandName = locale === 'zh-CN' ? 'Piwork — 返回工作区目录' : 'Piwork — Back to Works';
      const brand = head.getByRole('link', { name: brandName, exact: true });
      const collapsedBrand = head.locator('.desktop-sidebar-brand');
      const expand = page.locator('#desktop-canvas [data-shell-toggle]');
      const collapse = head.locator('[data-shell-toggle]');
      const search = head.locator('[data-global-commands]');
      if (touch) {
        await expect(expand).toBeVisible();
        await expand.tap();
        await expect(collapse).toBeFocused();
      }
      const open = await measure();
      assert.equal(open.sidebar, 232);
      assert.equal(open.document, width);
      assert.equal((await head.boundingBox())?.height, 50);
      await expect(head.getByRole('link')).toHaveCount(1);
      await expect(brand).toHaveAttribute('href', '#/works');
      await expect(brand).toHaveText('Piwork');
      await expect(brand.getByRole('img')).toHaveCount(0);
      const image = brand.locator('img');
      await expect(image).toHaveAttribute('alt', '');
      await expect(image).toHaveAttribute('src', '/desktop/piwork-logo.svg');
      const dimensions = await image.evaluate(async (img: HTMLImageElement) => {
        await img.decode();
        const { width, height } = img.getBoundingClientRect();
        return { width, height, decoded: img.naturalWidth > 0 && img.naturalHeight > 0 };
      });
      assert.deepEqual(dimensions, { width: 24, height: 24, decoded: true });
      await collapse.focus();
      await page.keyboard.press('Shift+Tab');
      await expect(search).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(brand).toBeFocused();
      await expect(brand).toHaveCSS('outline-style', 'solid');
      await expect(brand).toHaveCSS('outline-width', '2px');
      if (touch) await page.keyboard.press('Escape');
      else {
        await page.keyboard.press('Tab');
        await expect(search).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(collapse).toBeFocused();
        await page.keyboard.press('Enter');
      }
      await expect(expand).toBeFocused();
      await expect(sidebar).toHaveAttribute('inert', '');
      await expect(collapsedBrand).toBeHidden();
      await expect(page.locator('img[src="/desktop/piwork-logo.svg"]:visible')).toHaveCount(0);
      const compact = await measure();
      assert.equal(compact.canvas, width);
      assert.equal(compact.document, width);
      if (!touch) assert.ok(compact.canvas > open.canvas, JSON.stringify({ open, compact }));
      await page.keyboard.press('Tab');
      await expect(page.locator('#desktop-canvas .desktop-shell-open [data-global-commands]')).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(expand).toBeFocused();
      await page.keyboard.press('Space');
      await expect(collapse).toBeFocused();
      assert.deepEqual(await measure(), open);
      assert.ok(requests.every(request => request.startsWith('GET ')), requests.join('\n'));
      assert.ok(requests.every(request => !request.includes('/services')), requests.join('\n'));
    } finally {
      await page.close();
    }
  }
});
