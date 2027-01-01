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
        await page.setContent(`<div id="root"></div><h1>工作区 Workspaces</h1><div id="app" hidden><div class="page-heading"><h1>Page title</h1></div><div class="chat-markdown"><h2>Markdown heading</h2><strong>emphasis</strong><code>code</code></div><strong id="ui-strong">Brand</strong></div><p id="text">正文 Content</p><label class="field">Name 名称<input id="input"></label><button class="button primary" id="primary">Primary</button><button class="button" id="secondary">Secondary</button><button class="button" id="selected" aria-pressed="true">Selected 已选择</button><button class="button" id="disabled" disabled>Disabled 已禁用</button><button class="button" id="busy" disabled aria-busy="true">Loading 正在加载</button><button class="button icon-button" id="icon" aria-label="icon">+</button><button class="button" id="long" style="max-width:180px">A very long action label 长标签需要完整显示并换行</button><dialog id="native">Native dialog</dialog>`);
        await page.addStyleTag({ content: readFileSync(css, 'utf8') });
        await page.addScriptTag({ content: readFileSync(js, 'utf8') });
        await page.getByTestId('react-size').waitFor();
        const box = (id: string) => page.getByTestId(id).evaluate(el => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return { w: r.width, h: r.height, font: s.fontSize, bg: s.backgroundColor, color: s.color,
            cursor: s.cursor, opacity: s.opacity, border: s.borderColor, radius: s.borderRadius };
        });
        const focused = (id: string) => page.getByTestId(id).evaluate(el => {
          (el as HTMLElement).focus();
          const s = getComputedStyle(el);
          return { visible: el.matches(':focus-visible'), width: s.outlineWidth, style: s.outlineStyle,
            color: s.outlineColor, offset: s.outlineOffset };
        });
        const sameRole = async (nativeId: string, reactId: string, label: string) => {
          const native = await box(nativeId);
          assert.deepEqual(native, await box(reactId), `${scheme} ${label}`);
          return native;
        };
        const standard = await sameRole('native-size', 'react-size', 'primary');
        assert.equal(standard.h, 34);
        const inline = await sameRole('native-inline', 'react-inline', 'inline');
        assert.deepEqual([inline.h, inline.font], [24, '13px']);
        const icon = await sameRole('native-icon-compact', 'react-icon-compact', 'icon 32');
        assert.deepEqual([icon.w, icon.h], [32, 32]);
        const hit = await sameRole('native-icon-hit', 'react-icon-hit', 'icon hit area');
        assert.ok(hit.h >= 40 && hit.w >= 40, 'existing independent icon hit area is not shrunk');
        const disabledIcon = await sameRole('native-icon-disabled', 'react-icon-disabled', 'disabled icon');
        assert.equal(disabledIcon.bg, 'rgba(0, 0, 0, 0)');
        assert.equal(disabledIcon.border, 'rgba(0, 0, 0, 0)');
        const ariaIcon = await box('aria-icon-disabled');
        assert.equal(ariaIcon.bg, disabledIcon.bg);
        assert.equal(ariaIcon.border, disabledIcon.border);
        await sameRole('native-selected', 'react-selected', 'selected');
        const disabled = await sameRole('native-disabled', 'react-disabled', 'disabled');
        assert.notEqual(disabled.cursor, 'progress');
        const busy = await sameRole('native-busy', 'react-busy', 'busy');
        assert.equal(busy.cursor, 'progress');
        await sameRole('native-field-parity', 'react-field-parity', 'field');
        const nativeFocus = await focused('native-size');
        const reactFocus = await focused('react-size');
        assert.equal(nativeFocus.visible && reactFocus.visible, true);
        assert.deepEqual([nativeFocus.width, nativeFocus.style, nativeFocus.color, nativeFocus.offset], [reactFocus.width, reactFocus.style, reactFocus.color, reactFocus.offset]);
        assert.deepEqual([nativeFocus.width, nativeFocus.style, nativeFocus.offset], ['2px', 'solid', '2px']);
        assert.equal(disabledIcon.color, disabled.color, 'disabled icon uses the muted control foreground');
        assert.notEqual(disabled.bg, disabledIcon.bg, 'disabled text button keeps its fill');
        assert.equal(await page.getByTestId('native-icon-disabled').evaluate(el => (el as HTMLButtonElement).disabled), true);
        await page.getByTestId('aria-icon-disabled').focus();
        assert.equal(await page.getByTestId('aria-icon-disabled').evaluate(el => document.activeElement === el), true, 'aria-disabled remains focusable');
        await page.getByTestId('aria-icon-disabled').hover();
        await page.waitForTimeout(180);
        assert.equal((await box('aria-icon-disabled')).bg, disabledIcon.bg);
        await page.mouse.down();
        assert.equal((await box('aria-icon-disabled')).bg, disabledIcon.bg);
        await page.mouse.up();
        const styles = async (selector: string) => page.locator(selector).evaluate(el => { const s = getComputedStyle(el); return { color: s.color, bg: s.backgroundColor, outline: s.outlineWidth, outlineStyle: s.outlineStyle, cursor: s.cursor, animation: s.animationName, transition: s.transitionDuration, height: el.getBoundingClientRect().height, scroll: el.scrollWidth, width: el.clientWidth }; });
        const ratio = (a: string, b: string) => {
          const lum = (s: string) => { const v = s.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0]! + .7152 * v[1]! + .0722 * v[2]!; };
          const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
        };
        for (const id of ['primary', 'secondary', 'selected', 'disabled', 'busy']) { const s = await styles(`#${id}`); assert.ok(ratio(s.color, s.bg) >= 4.5, `${scheme} ${id} contrast`); }
        const body = await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor);
        assert.ok(ratio((await styles('#text')).color, body) >= 4.5);
        const wash = () => page.locator('#icon').evaluate(el => {
          const s = getComputedStyle(el, '::before');
          return [s.width, s.height, s.backgroundColor, s.transitionProperty, s.transitionDuration, s.transitionTimingFunction];
        });
        const iconRest = await wash();
        assert.deepEqual(iconRest.slice(0, 3), ['32px', '32px', 'rgba(0, 0, 0, 0)']);
        assert.deepEqual(iconRest.slice(3), reducedMotion === 'reduce' ? ['none', '0s', 'ease'] : ['background-color', '0.12s', 'cubic-bezier(0.22, 1, 0.36, 1)']);
        await page.locator('#icon').hover({ position: { x: 1, y: 20 } });
        await page.waitForTimeout(160);
        const iconHover = await wash();
        assert.notEqual(iconRest[2], iconHover[2], 'ordinary icon has hover feedback at the edge');
        await page.mouse.down();
        await page.waitForTimeout(160);
        assert.notEqual((await wash())[2], iconHover[2], 'ordinary icon deepens while pressed');
        await page.mouse.up();
        const roles = ['primary', 'secondary', 'quiet-text', 'danger-text', 'danger-solid', 'native-link'];
        const labels = await Promise.all(roles.map(id => page.getByTestId(`role-${id}`).boundingBox()));
        assert.ok(labels.every(bound => bound?.height === 34), 'text and icon labels share default density');
        for (const [index, role] of roles.entries()) {
          const control = page.getByTestId(`role-${role}`);
          const background = () => control.evaluate(node => getComputedStyle(node).backgroundColor);
          await page.mouse.move(359, 0);
          await page.waitForTimeout(160);
          const rest = await background();
          await control.hover();
          if (reducedMotion !== 'reduce') await page.waitForTimeout(160);
          const hover = await background();
          assert.notEqual(hover, rest, `${scheme} ${role} hover`);
          await page.mouse.down();
          if (reducedMotion !== 'reduce') await page.waitForTimeout(160);
          assert.notEqual(await background(), hover, `${scheme} ${role} active`);
          assert.deepEqual(await control.boundingBox(), labels[index]);
          await page.mouse.up();
          if (reducedMotion !== 'reduce') await page.waitForTimeout(160);
          assert.equal(await background(), hover, `${scheme} ${role} mouse release`);
        }
        const selected = page.getByTestId('native-selected');
        const selectedRest = (await box('native-selected')).bg;
        await selected.hover();
        await page.mouse.down();
        assert.equal((await box('native-selected')).bg, selectedRest);
        await page.mouse.up();
        assert.equal((await styles('#busy')).cursor, 'progress'); assert.notEqual((await styles('#disabled')).cursor, 'progress');
        assert.ok((await styles('#icon')).height >= 40, 'existing icon hit area remains intact');
        const long = await styles('#long');
        assert.ok(long.height > 34 && long.scroll <= long.width);
        const typography = await page.evaluate(() => Object.fromEntries(['h1', '#input', '#primary'].map(selector => {
          const style = getComputedStyle(document.querySelector(selector)!);
          return [selector, [style.fontSize, style.fontWeight]];
        })));
        assert.deepEqual(typography, { h1: ['18px', '400'], '#input': ['14px', '400'], '#primary': ['14px', '400'] });
        assert.equal(await page.locator('.page-heading h1').evaluate(el => getComputedStyle(el).fontWeight), '600');
        assert.equal(await page.locator('#ui-strong').evaluate(el => getComputedStyle(el).fontWeight), '400');
        assert.equal(await page.locator('.chat-markdown strong').evaluate(el => getComputedStyle(el).fontWeight), '700');
        assert.equal(await page.locator('.chat-markdown h2').evaluate(el => getComputedStyle(el).fontWeight), '600');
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
        if (reducedMotion === 'reduce') {
          // Load the scoped stylesheet last, exactly as the hosted shell does.
          await page.addStyleTag({ content: readFileSync(new URL('../public/core-settings.css', import.meta.url), 'utf8') });
          const checks = await page.evaluate(() => {
            const root = document.createElement('section');
            document.body.append(root);
            const measure = (element: HTMLElement) => {
              const s = getComputedStyle(element);
              const layer = getComputedStyle(element, '::before');
              return [s.backgroundColor, s.color, s.border, s.borderRadius, s.fontSize, s.fontWeight,
                s.minHeight, s.padding, s.opacity, s.cursor, s.outline, s.outlineOffset, layer.width, layer.backgroundColor];
            };
            const roles = ['primary', 'secondary', 'selected', 'disabled', 'busy', 'input', 'icon'];
            const summaries: string[][][] = [];
            for (const scope of ['desktop', 'settings', 'setup']) {
              root.className = scope === 'settings' ? 'core-settings-page' : '';
              document.body.toggleAttribute('data-core-setup', scope === 'setup');
              root.innerHTML = '';
              const values = roles.map(id => {
                const element = document.getElementById(id)!.cloneNode(true) as HTMLElement;
                element.removeAttribute('id');
                if (scope !== 'desktop') element.classList.replace('button', 'btn');
                const row = document.createElement('div');
                if (id === 'input') row.className = 'field';
                root.append(row);
                row.append(element);
                return measure(element);
              });
              const primary = root.querySelector('button')!;
              primary.focus();
              values.push(measure(primary));
              summaries.push(values);
            }
            return summaries;
          });
          assert.deepEqual(checks[1], checks[0], scheme + ' Core Settings');
          assert.deepEqual(checks[2], checks[0], scheme + ' Quick Setup');
        }
        await page.close();
      }
    } finally { await browser.close(); }
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
