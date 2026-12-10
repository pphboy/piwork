import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from '@playwright/test';
// The existing fixture builds the actual Go private-entry server, including embedded assets.
// @ts-expect-error The shared fixture is JavaScript without a declaration file.
import { buildNativeTestServer } from '../../../../scripts/native-test-server.mjs';

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  await new Promise<void>(resolve => server.close(() => resolve()));
  return address.port;
}

test('Go private entry embeds the shared brand and preserves setup navigation', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'piwork-brand-'));
  let child: ChildProcess | undefined;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const [uiPort, corePort] = await Promise.all([freePort(), freePort()]);
    const agent = 'localhost/piwork-test/agent:brand';
    const binary = buildNativeTestServer(join(root, 'bin'), {
      agent, packageHelper: agent, fileHelper: 'localhost/piwork-test/file:brand',
      snapshotHelper: 'localhost/piwork-test/snapshot:brand',
    });
    child = spawn(binary, ['--ui-port', String(uiPort), '--core-port', String(corePort), '--data-dir', join(root, 'core')], {
      env: { ...process.env, PIWORK_TEST_PRIVATE_INSTALLATION: '1', DISPLAY: '', WAYLAND_DISPLAY: '' },
      stdio: 'ignore',
    });
    const origin = `http://127.0.0.1:${uiPort}`;
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try { ready = (await fetch(`${origin}/healthz`)).ok; } catch { /* starting */ }
      if (ready) break;
      if (child.exitCode !== null) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert(ready, 'Go fixture did not become healthy');
    const logo = await readFile(new URL('../../../ui-shared/assets/piwork-logo.svg', import.meta.url));
    const favicon = await readFile(new URL('../../../ui-shared/assets/piwork-favicon.png', import.meta.url));
    const logoText = logo.toString('utf8');
    assert.match(logoText, /<svg\b[^>]*viewBox="[^"]+"/);
    assert.match(logoText, /<path\b/);
    assert.doesNotMatch(logoText, /<image\b|<script\b|<foreignObject\b/i);
    assert.doesNotMatch(logoText, /\b(?:href|xlink:href)\s*=\s*["'](?:https?:|data:|\/\/)/i);
    assert.equal(favicon.subarray(1, 4).toString('ascii'), 'PNG');
    assert.equal(favicon.readUInt32BE(16), 32);
    assert.equal(favicon.readUInt32BE(20), 32);
    assert.notDeepEqual(logo, favicon);
    // Private entry serves the Desktop brand assets; legacy Console/Setup routes keep their own fixtures.
    for (const [path, contentType, expected] of [
      ['/desktop/piwork-logo.svg', /^image\/svg\+xml(?:;|$)/, logo],
      ['/desktop/piwork-favicon.png', /^image\/png(?:;|$)/, favicon],
    ] as const) {
      const response = await fetch(origin + path);
      assert.equal(response.status, 200, path);
      assert.match(response.headers.get('content-type') ?? '', contentType, path);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected, path);
    }
    browser = await chromium.launch({ executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined });
    for (const width of [1440, 360]) {
      for (const colorScheme of ['light', 'dark'] as const) {
        const page = await browser.newPage({ locale: 'en', viewport: { width, height: 780 }, colorScheme });
        // Hold boot to inspect the real static 48px brand, then release it for the 32px setup brand.
        await page.route('**/desktop/browser/boot.js', route => route.abort());
        await page.goto(origin + '/#/core/models');
        const icon = page.locator('link[rel="icon"]');
        assert.equal(await icon.getAttribute('type'), 'image/png');
        assert.equal(new URL((await icon.getAttribute('href'))!, page.url()).href, origin + '/desktop/piwork-favicon.png');
        const startup = page.locator('.startup-logo');
        await startup.waitFor();
        const startupImage = await startup.evaluate(async (image: HTMLImageElement) => {
          await image.decode();
          return { complete: image.complete, src: image.getAttribute('src'), width: image.naturalWidth, height: image.naturalHeight };
        });
        assert.equal(startupImage.src, '/desktop/piwork-logo.svg');
        assert.ok(startupImage.complete && startupImage.width > 0 && startupImage.height > 0, 'static startup SVG must decode');
        const decodedFavicon = await page.evaluate(async () => {
          const image = new Image();
          image.src = '/desktop/piwork-favicon.png';
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('2D canvas unavailable');
          context.drawImage(image, 0, 0);
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
          let transparent = false;
          for (let index = 3; index < pixels.length; index += 4) if ((pixels[index] ?? 255) < 255) { transparent = true; break; }
          return { width: image.naturalWidth, height: image.naturalHeight, transparent };
        });
        assert.deepEqual(decodedFavicon, { width: 32, height: 32, transparent: true });
        await page.unrouteAll();
        await page.goto(origin + '/');
        await page.locator('#quick-setup').waitFor();
        const brand = page.locator('#app a.brand');
        assert.equal(await brand.getAttribute('aria-label'), 'Piwork Desktop');
        assert.equal(await brand.getAttribute('href'), '/#/works');
        const image = brand.locator('img');
        assert.equal(await image.getAttribute('alt'), '');
        assert.equal(new URL((await image.getAttribute('src'))!, page.url()).href, origin + '/desktop/piwork-logo.svg');
        const brandImage = await image.evaluate(async (img: HTMLImageElement) => {
          await img.decode();
          return { width: img.naturalWidth, height: img.naturalHeight };
        });
        assert.ok(brandImage.width > 0 && brandImage.height > 0, 'setup brand SVG must decode');
        assert(await image.isVisible());
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await brand.click();
        assert.equal(new URL(page.url()).origin, origin);
        await page.close();
      }
    }
  } finally {
    await browser?.close();
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await once(child, 'exit');
    }
    await rm(root, { recursive: true, force: true });
  }
});
