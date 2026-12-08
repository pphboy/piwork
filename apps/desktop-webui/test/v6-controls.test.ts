import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

test('Desktop v6 common controls and production React dialog in Chromium', async () => {
  const root = resolve(import.meta.dirname, '../../../..');
  const temp = mkdtempSync(join(tmpdir(), 'piwork-v6-'));
  const css = new URL('../public/style.css', import.meta.url);
  const js = join(temp, 'fixture.js');
  try {
    execFileSync(join(root, 'node_modules/.bin/esbuild'), ['apps/desktop-webui/test/ui-contract-fixture.tsx', '--bundle', '--format=iife', `--outfile=${js}`], { cwd: root });
    const browser = await chromium.launch({ executablePath: process.env.PIWORK_TEST_BROWSER_BIN || undefined });
    try {
      for (const scheme of ['light', 'dark'] as const) for (const reducedMotion of ['reduce', 'no-preference'] as const) {
        const page = await browser.newPage({ viewport: { width: 360, height: 844 }, colorScheme: scheme, reducedMotion });
        await page.setContent(`<div id="root"></div><h1>工作区 Workspaces</h1><p id="text">正文 Content</p><label class="field">Name 名称<input id="input"></label><button class="button primary" id="primary">Primary</button><button class="button" id="secondary">Secondary</button><button class="button" id="selected" aria-pressed="true">Selected 已选择</button><button class="button" id="disabled" disabled>Disabled 已禁用</button><button class="button" id="busy" disabled aria-busy="true">Loading 正在加载</button><button class="button icon-button" id="icon" aria-label="icon">+</button><button class="button" id="long" style="max-width:180px">A very long action label 长标签需要完整显示并换行</button><dialog id="native">Native dialog</dialog>`);
        await page.addStyleTag({ content: readFileSync(css, 'utf8') });
        await page.addScriptTag({ content: readFileSync(js, 'utf8') });
        const styles = async (selector: string) => page.locator(selector).evaluate(el => { const s = getComputedStyle(el); return { color: s.color, bg: s.backgroundColor, outline: s.outlineWidth, outlineStyle: s.outlineStyle, cursor: s.cursor, animation: s.animationName, transition: s.transitionDuration, height: el.getBoundingClientRect().height, scroll: el.scrollWidth, width: el.clientWidth }; });
        const ratio = (a: string, b: string) => {
          const lum = (s: string) => { const v = s.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0]! + .7152 * v[1]! + .0722 * v[2]!; };
          const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
        };
        for (const id of ['primary', 'secondary', 'selected', 'disabled', 'busy']) { const s = await styles(`#${id}`); assert.ok(ratio(s.color, s.bg) >= 4.5, `${scheme} ${id} contrast`); }
        const body = await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor);
        assert.ok(ratio((await styles('#text')).color, body) >= 4.5);
        const normal = await styles('#secondary'); await page.locator('#secondary').hover(); const hover = await styles('#secondary');
        assert.notEqual(normal.bg, hover.bg); assert.notEqual(hover.bg, (await styles('#selected')).bg);
        assert.equal((await styles('#busy')).cursor, 'progress'); assert.notEqual((await styles('#disabled')).cursor, 'progress');
        assert.ok((await styles('#icon')).height >= 40, 'existing icon hit area remains intact');
        const long = await styles('#long'); assert.ok(long.height > 28 && long.scroll <= long.width);
        const typography = await page.evaluate(() => Object.fromEntries(['h1', '#input', '#primary'].map(selector => {
          const style = getComputedStyle(document.querySelector(selector)!);
          return [selector, [style.fontSize, style.fontWeight]];
        })));
        assert.deepEqual(typography, { h1: ['15px', '600'], '#input': ['13px', '400'], '#primary': ['13px', '500'] });
        await page.locator('#primary').focus();
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'secondary');
        const focus = await styles('#secondary'); assert.equal(focus.outline, '2px'); assert.notEqual(focus.outlineStyle, 'none');
        await page.locator('#native').evaluate((el: HTMLDialogElement) => el.showModal());
        let modal = await styles('#native'); assert.equal(modal.animation, 'none'); assert.equal(modal.transition, '0s');
        await page.locator('#native').evaluate((el: HTMLDialogElement) => el.close());
        await page.getByRole('button', { name: 'Dialog', exact: true }).click();
        modal = await styles('[role="dialog"]'); assert.equal(modal.animation, 'none'); assert.equal(modal.transition, '0s');
        const overlay = await styles('[data-piwork-modal-overlay]'); assert.equal(overlay.animation, 'none'); assert.equal(overlay.transition, '0s');
        await page.keyboard.press('Escape'); assert.equal(await page.locator('[role="dialog"]').count(), 0);
        await page.close();
      }
    } finally { await browser.close(); }
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
