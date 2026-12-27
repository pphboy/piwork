import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = await mkdtemp(join(tmpdir(), 'piwork-ui-'));
let browser;
try {
  await build({ entryPoints: [new URL('./ui-contract-fixture.tsx', import.meta.url).pathname], bundle: true, format: 'esm', outfile: join(dir, 'fixture.js'), jsx: 'automatic' });
  const desktop = fileURLToPath(new URL('..', import.meta.url));
  // Keep this extra fixture in the test runner: it is not a production entry.
  await build({ stdin: { contents: `
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import * as UI from './src/ui/index.ts';
function App() {
  const [checked, setChecked] = useState(false);
  const [choice, setChoice] = useState('a');
  const [choiceChanges, setChoiceChanges] = useState(0);
  const [clicks, setClicks] = useState(0);
  return <>
    {['primary','secondary','outline','ghost','destructive','link'].map(v => <UI.Button key={v} variant={v} data-testid={'variant-'+v}>{v}</UI.Button>)}
    {['sm','md','lg','icon'].map(s => <UI.Button key={s} size={s} data-testid={'size-'+s}>size</UI.Button>)}
    <UI.Button leadingIcon={<span>Before</span>} trailingIcon={<span>After</span>} className="custom-class bg-positive h-10">Icons</UI.Button>
    <button className="button primary ui-size-md" data-testid="native-primary">Native</button><button className="button" aria-pressed="true" data-testid="native-pressed">Pressed</button>
    <button className="button small ui-secondary" data-testid="native-inline">Inline</button><UI.Button variant="secondary" size="sm" data-testid="react-inline">Inline</UI.Button>
    <button className="button icon-button quiet" data-testid="native-icon-hit" aria-label="native hit">+</button><UI.Button variant="ghost" size="icon" className="icon-button quiet" data-testid="react-icon-hit" aria-label="react hit">+</UI.Button>
    <UI.Button asChild onClick={() => setClicks(c => c+1)}><a href="#active">Active slot</a></UI.Button>
    <UI.Button asChild loading><a href="#loading" onClick={() => setClicks(c => c+1)}>Loading slot</a></UI.Button>
    <UI.Button disabled onClick={() => setClicks(c => c+1)}>Disabled button</UI.Button>
    <UI.Button loading onClick={() => setClicks(c => c+1)}>Loading button</UI.Button><output data-testid="clicks">{clicks}</output>
    <output data-testid="choice-changes">{choiceChanges}</output><UI.DropdownMenu><UI.DropdownMenuTrigger>Choices</UI.DropdownMenuTrigger><UI.DropdownMenuContent>
      <UI.DropdownMenuItem>First</UI.DropdownMenuItem><UI.DropdownMenuItem disabled>Unavailable</UI.DropdownMenuItem>
      <UI.DropdownMenuCheckboxItem checked={checked} onCheckedChange={setChecked}>Check choice</UI.DropdownMenuCheckboxItem>
      <UI.DropdownMenuSeparator/><UI.DropdownMenuRadioGroup value={choice} onValueChange={value => { setChoice(value); setChoiceChanges(c => c+1); }}>
        <UI.DropdownMenuRadioItem value="a">Choice A</UI.DropdownMenuRadioItem><UI.DropdownMenuRadioItem value="b">Choice B</UI.DropdownMenuRadioItem>
      </UI.DropdownMenuRadioGroup><UI.DropdownMenuItem>Last<UI.DropdownMenuShortcut>Ctrl+L</UI.DropdownMenuShortcut></UI.DropdownMenuItem>
    </UI.DropdownMenuContent></UI.DropdownMenu>
    {['left','right','top','bottom'].map(side => <UI.Sheet key={side}><UI.SheetTrigger>Open {side}</UI.SheetTrigger><UI.SheetContent side={side} aria-describedby={undefined}><UI.SheetTitle>{side} panel</UI.SheetTitle><UI.SheetClose>Close</UI.SheetClose></UI.SheetContent></UI.Sheet>)}
    <UI.Input data-testid="react-field"/><input className={UI.fieldClass} data-testid="native-field"/>
    <UI.Input data-testid="react-invalid" aria-invalid="true"/><input className={UI.fieldClass} data-testid="native-invalid" aria-invalid="true"/>
    <UI.Input data-testid="react-disabled" disabled/><input className={UI.fieldClass} data-testid="native-disabled" disabled/>
    <UI.Input data-testid="react-custom" className="px-4 text-sm bg-positive"/><input className={UI.cn(UI.fieldClass, 'px-4 text-sm bg-positive')} data-testid="native-custom"/>
    <form id="form"><label>Text<UI.Input name="text" required defaultValue="hello" /></label><label>Note<UI.Textarea name="note" defaultValue="memo" /></label>
      <label>Select<UI.Select name="selection" defaultValue="two"><option value="one">One</option><option value="two">Two</option></UI.Select></label>
      <label>Check<UI.Checkbox name="check" value="yes" defaultChecked /></label><label>Switch<UI.Switch name="switch" value="on" defaultChecked /></label>
      <UI.Button type="submit">Submit</UI.Button></form>
  </>;
}
createRoot(document.getElementById('root')).render(<App/>);
`, resolveDir: desktop, sourcefile: 'contract-inline.tsx', loader: 'tsx' }, bundle: true, format: 'esm', outfile: join(dir, 'extra.js'), jsx: 'automatic' });
  execFileSync(join(desktop, '../../node_modules/.bin/tailwindcss'), ['-i', 'src/theme.css', '-o', join(dir, 'style.css')], { cwd: desktop, stdio: 'pipe' });
  browser = await chromium.launch({ headless: true, ...(process.env.PIWORK_TEST_BROWSER_BIN ? { executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : {}) });
  const page = await browser.newPage();
  await page.route('http://fixture.test/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/fixture.js' || path === '/extra.js') await route.fulfill({ contentType: 'text/javascript', body: await readFile(join(dir, path.slice(1))) });
    else if (path === '/style.css') await route.fulfill({ contentType: 'text/css', body: await readFile(join(dir, 'style.css')) });
    else await route.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'" }, body: `<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="${path === '/extra' ? '/extra.js' : '/fixture.js'}"></script>` });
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
  const more = page.getByRole('menuitem', { name: 'More' });
  await more.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Nested' }).waitFor();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(page.getByRole('menuitem', { name: 'Nested' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByText('Menu', { exact: true })).toBeFocused();
  await page.getByText('Menu', { exact: true }).click();
  await more.hover();
  await page.getByRole('menuitem', { name: 'Nested' }).waitFor();
  await page.locator('output').click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.getByText('Menu', { exact: true }).click();
  const actionBox = await page.getByRole('menuitem', { name: 'Action' }).boundingBox();
  const outsideBox = await page.locator('output').boundingBox();
  await page.mouse.move(outsideBox.x + 2, outsideBox.y + 2);
  await page.mouse.down();
  await page.mouse.move(actionBox.x + 5, actionBox.y + 5);
  await page.mouse.up();
  assert.equal(await page.locator('output').textContent(), '1');
  await expect(page.getByRole('menuitem', { name: 'Action' })).toBeVisible();
  await page.locator('output').click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  for (const width of [1440, 360]) {
    await page.setViewportSize({width, height: 780});
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({colorScheme});
      for (const title of ['Confirmation', '确认', 'Long 标题 '.repeat(30)]) {
        const trigger = page.getByText('Dialog', { exact: true });
        await trigger.click();
        const dialog = page.getByRole('dialog');
        const heading = dialog.locator('.desktop-dialog-title');
        await heading.evaluate((el, text) => { el.textContent = text; }, title);
        const header = dialog.locator('.desktop-dialog-header');
        const close = dialog.getByRole('button', {name: 'Close dialog'});
        const box = await header.boundingBox();
        const closeBox = await close.boundingBox();
        if (width === 1440 && title.length < 20) assert.equal(box.height, 44);
        if (width === 360) assert.ok(closeBox.width >= 44 && closeBox.height >= 44);
        assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), true);
        if (title.length > 20) assert.ok(box.height > 44);
        await close.click();
        await expect(trigger).toBeFocused();
      }
      const trigger = page.getByText('Dialog', { exact: true });
      await trigger.click();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
    }
  }
  await page.setViewportSize({width: 1280, height: 720});
  assert.equal(await page.getByRole('dialog').count(), 0);
  for (const side of ['left', 'right', 'top', 'bottom']) {
    await page.getByText(`Sheet ${side}`, { exact: true }).click();
    await page.getByRole('dialog', { name: `Sheet ${side} title` }).waitFor();
    assert.equal(await page.locator('[data-piwork-modal-overlay]').count(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);
  }
  assert.deepEqual(await page.evaluate(() => window.cspViolations), []);
  await page.goto('http://fixture.test/extra');
  for (const [variant, token] of Object.entries({ primary: 'primary', secondary: 'ui-secondary', ghost: 'ghost', destructive: 'danger-solid', link: 'ui-link' })) {
    assert.ok((await page.getByTestId(`variant-${variant}`).getAttribute('class')).split(' ').includes(token), variant);
  }
  const fieldStyle = locator => locator.evaluate(el => { const s = getComputedStyle(el); return { background: s.backgroundColor, color: s.color, border: s.borderColor, radius: s.borderRadius, padding: s.padding, font: s.fontSize, minHeight: s.minHeight, cursor: s.cursor }; });
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({colorScheme: scheme});
    const styles = {};
    for (const state of ['field', 'invalid', 'disabled', 'custom']) {
      const react = await fieldStyle(page.getByTestId('react-' + state));
      const native = await fieldStyle(page.getByTestId('native-' + state));
      assert.deepEqual(react, native, `${scheme} ${state}`);
      styles[state] = react;
    }
    assert.equal(styles.field.font, '13px');
    assert.notEqual(styles.invalid.border, styles.field.border);
    assert.notEqual(styles.disabled.background, styles.field.background);
    assert.equal(styles.disabled.cursor, 'not-allowed');
    assert.equal(styles.custom.padding, '4px 16px');
    assert.equal(styles.custom.font, '14px');
    assert.notEqual(styles.custom.background, styles.field.background);
    console.log(JSON.stringify({scheme, fields: styles}));
  }
  await page.emulateMedia({colorScheme: 'light'});
  // Compare settled colors. Native and React controls can be sampled on
  // different frames while the theme or pointer state is changing.
  const presentation = locator => locator.evaluate(async el => {
    const transitions = el.getAnimations().filter(animation => animation instanceof CSSTransition);
    await Promise.all(transitions.map(animation => animation.finished));
    const style = getComputedStyle(el);
    return [style.backgroundColor, style.color, style.borderColor, style.height];
  });
  assert.deepEqual(await presentation(page.getByTestId('variant-primary')), await presentation(page.getByTestId('native-primary')));
  assert.notEqual((await presentation(page.getByTestId('variant-primary')))[0], (await presentation(page.getByTestId('variant-ghost')))[0]);
  assert.notEqual((await presentation(page.getByTestId('variant-destructive')))[0], (await presentation(page.getByTestId('variant-primary')))[0]);
  const primaryBeforeHover = await presentation(page.getByTestId('variant-primary'));
  await page.getByTestId('variant-primary').hover();
  assert.notEqual((await presentation(page.getByTestId('variant-primary')))[0], primaryBeforeHover[0]);
  assert.notEqual((await presentation(page.getByTestId('native-pressed')))[0], (await presentation(page.getByTestId('variant-outline')))[0]);
  const disabledButton = page.getByRole('button', { name: 'Disabled button' });
  await expect(disabledButton).toBeDisabled();
  assert.notDeepEqual(await presentation(disabledButton), await presentation(page.getByTestId('variant-outline')));
  for (const [size, height] of Object.entries({ sm: 24, md: 28, lg: 30, icon: 32 })) {
    assert.equal(await page.getByTestId(`size-${size}`).evaluate(el => el.getBoundingClientRect().height), height, size);
  }
  // Inline native `.small` and React `size="sm"` are the same 24px role.
  const inline = (id) => page.getByTestId(id).evaluate(el => {
    const style = getComputedStyle(el);
    return [el.getBoundingClientRect().height, style.fontSize];
  });
  assert.deepEqual(await inline('react-inline'), await inline('native-inline'));
  assert.deepEqual(await inline('native-inline'), [24, '12px']);
  // React `size="icon"` must not shrink an existing independent `.icon-button` hit area.
  for (const id of ['native-icon-hit', 'react-icon-hit']) assert.equal(await page.getByTestId(id).evaluate(el => el.getBoundingClientRect().height), 40, id);
  const icons = page.getByRole('button', { name: 'Before Icons After' });
  assert.ok((await icons.getAttribute('class')).includes('custom-class'));
  await expect(icons).toHaveCSS('background-color', await page.evaluate(() => { const el = document.createElement('div');
    el.style.background = 'var(--positive)';
    document.body.append(el);
    const color = getComputedStyle(el).backgroundColor;
    el.remove();
    return color; }));
  assert.equal(await icons.evaluate(el => el.getBoundingClientRect().height), 40);
  await page.getByText('Active slot').click();
  assert.equal(await page.evaluate(() => location.hash), '#active');
  assert.equal(await page.getByTestId('clicks').textContent(), '1');
  const loadingSlot = page.getByText('Loading slot');
  assert.equal(await loadingSlot.getAttribute('aria-busy'), 'true');
  assert.equal(await loadingSlot.getAttribute('aria-disabled'), 'true');
  assert.equal(await loadingSlot.getAttribute('href'), null);
  await loadingSlot.click();
  assert.equal(await page.getByTestId('clicks').textContent(), '1');
  assert.equal(await page.evaluate(() => location.hash), '#active');
  assert.equal(await page.getByRole('button', { name: 'Disabled button' }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Loading button' }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Loading button' }).getAttribute('aria-busy'), 'true');
  const trigger = page.getByRole('button', { name: 'Choices' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Home');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'First');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemcheckbox', { name: 'Check choice' })).toBeFocused();
  await page.keyboard.press('Space');
  await trigger.click();
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'Check choice' }).getAttribute('aria-checked'), 'true');
  await page.getByRole('menuitemradio', { name: 'Choice B' }).click();
  assert.equal(await page.getByTestId('choice-changes').textContent(), '1');
  await trigger.click();
  assert.equal(await page.getByRole('menuitemradio', { name: 'Choice A' }).getAttribute('aria-checked'), 'false');
  assert.equal(await page.getByRole('menuitemradio', { name: 'Choice B' }).getAttribute('aria-checked'), 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: 'Last Ctrl+L' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  for (const side of ['left', 'right', 'top', 'bottom']) {
    const open = page.getByRole('button', { name: `Open ${side}` });
    await open.click();
    const panel = page.getByRole('dialog', { name: `${side} panel` });
    const box = await panel.boundingBox();
    const viewport = page.viewportSize();
    assert.ok(Math.abs(side === 'left' ? box.x : side === 'right' ? box.x + box.width - viewport.width : side === 'top' ? box.y : box.y + box.height - viewport.height) < 1, side);
    await page.keyboard.press('Escape');
    assert.equal(await panel.count(), 0);
    await expect(open).toBeFocused();
  }
  assert.deepEqual(await page.locator('#form').evaluate(form => Object.fromEntries(new FormData(form))), { text: 'hello', note: 'memo', selection: 'two', check: 'yes', switch: 'on' });
  await page.getByLabel('Text', { exact: true }).fill('');
  assert.equal(await page.locator('#form').evaluate(form => form.checkValidity()), false);
  await page.getByLabel('Text', { exact: true }).fill('updated');
  await page.locator('select[name="selection"]').selectOption('one');
  await page.getByLabel('Check', { exact: true }).uncheck();
  await page.getByRole('switch', { name: 'Switch' }).uncheck();
  assert.deepEqual(await page.locator('#form').evaluate(form => Object.fromEntries(new FormData(form))), { text: 'updated', note: 'memo', selection: 'one' });
  assert.deepEqual(await page.evaluate(() => window.cspViolations), []);
  console.log('UI contract browser checks passed');
} finally {
  await browser?.close();
  await rm(dir, { recursive: true, force: true });
}
