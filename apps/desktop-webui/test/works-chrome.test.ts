import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, expect, type Locator, type Page, type Route } from '@playwright/test';

let browser: Awaited<ReturnType<typeof chromium.launch>>;
let base = '';
const server = createServer(async (request, response) => {
  const url = request.url || '/';
  const relative = url.startsWith('/desktop/browser/') ? '../browser/' + url.slice('/desktop/browser/'.length)
    : '../public/' + (url.endsWith('.css') ? url.slice(1)
      : url === '/piwork-logo.svg' || url === '/desktop/piwork-logo.svg' ? 'piwork-logo.svg'
      : url === '/desktop/piwork-favicon.png' ? 'piwork-favicon.png' : 'index.html');
  try {
    response.setHeader('Content-Type', relative.endsWith('.js') ? 'application/javascript' : relative.endsWith('.css') ? 'text/css' : relative.endsWith('.svg') ? 'image/svg+xml' : relative.endsWith('.png') ? 'image/png' : 'text/html');
    response.end(await readFile(new URL(relative, import.meta.url)));
  } catch {
    response.writeHead(404);
    response.end();
  }
});
before(async () => {
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  assert(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN ? { headless: true, executablePath: process.env.PIWORK_TEST_BROWSER_BIN } : { headless: true, channel: 'chromium' });
});
after(async () => { await browser.close(); await new Promise<void>(done => server.close(() => done())); });

type Recording = { path: string; method: string; body: string };
type Reply = { status?: number; json?: unknown; abort?: boolean };
type WorksOptions = {
  locale?: 'en' | 'zh-CN';
  colorScheme?: 'light' | 'dark';
  width?: number;
  height?: number;
  hosted?: boolean;
  private?: boolean;
  role?: 'admin' | 'user';
  account?: string;
  coreUrl?: string;
  works?: unknown[];
  status?: (record: Recording) => Reply | undefined | Promise<Reply | undefined>;
  session?: (record: Recording) => Reply | undefined | Promise<Reply | undefined>;
  waitForWorks?: boolean;
};

const checkedAt = '2026-12-09T07:19:11.000Z';
const healthyStatus = (overrides: Record<string, unknown> = {}, time = checkedAt) => ({
  health: { available: true },
  readiness: { available: true, value: { state: 'READY', ready: true } },
  service: { available: true },
  files: { available: true },
  ...overrides,
  checkedAt: time,
});
const defaultWorks = [
  { id: 'work-1', name: 'Recovery Work', description: 'An existing Work', observedState: 'ready', desiredState: 'running' },
  { id: 'work-2', name: 'Second Work', description: 'Another Work', observedState: 'stopped', desiredState: 'stopped' },
];
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done; }); return { promise, resolve }; };

async function openWorks(t: { after: (fn: () => Promise<void>) => void }, options: WorksOptions = {}) {
  const page = await browser.newPage({
    viewport: { width: options.width ?? 1440, height: options.height ?? 900 },
    colorScheme: options.colorScheme ?? 'light',
  });
  t.after(() => page.close());
  page.setDefaultTimeout(6000);
  await page.addInitScript(locale => { try { localStorage.setItem('piwork.ui-locale', locale); } catch { /* storage may be denied */ } }, options.locale ?? 'en');
  const requests: Recording[] = [];
  await page.route('**/_desktop/api/**', async (route: Route) => {
    const record: Recording = {
      path: new URL(route.request().url()).pathname.slice('/_desktop/api/'.length),
      method: route.request().method(),
      body: route.request().postData() ?? '',
    };
    requests.push(record);
    let reply = await options.status?.(record) ?? await options.session?.(record);
    if (!reply) {
      const session = {
        state: 'authenticated', generation: 1, csrf: 'fixture-csrf', coreUrl: options.coreUrl ?? 'http://127.0.0.1:17871',
        user: { id: options.account ?? 'owner', account: options.account ?? 'owner', role: options.role ?? 'user' },
      };
      reply = record.path === 'session' ? { json: session }
        : record.path === 'preferences' ? { json: { coreUrl: null } }
        : record.path === 'status' ? { json: healthyStatus() }
        : record.path === 'works' ? { json: { works: options.works ?? defaultWorks } }
        : record.path === 'skills' ? { json: { skills: [] } }
        : record.path === 'packages' ? { json: { packages: [] } }
        : record.path === 'known-operations' ? { json: { operations: [] } }
        : { status: 404, json: { code: 'NOT_FOUND' } };
    }
    if (reply.abort) await route.abort('failed');
    else await route.fulfill({ status: reply.status ?? 200, contentType: 'application/json', body: JSON.stringify(reply.json ?? {}) });
  });
  if (options.hosted || options.private) {
    await page.route(base + '/', async route => {
      const response = await route.fetch();
      const meta = `${options.hosted ? '<meta name="piwork-mode" content="hosted">' : ''}${options.private ? '<meta name="piwork-access" content="private">' : ''}`;
      await route.fulfill({ response, body: (await response.text()).replace('<head>', `<head>${meta}`) });
    });
  }
  await page.goto(base + '/#/works');
  if (options.waitForWorks !== false) await expect(page.locator('.works-page')).toBeVisible();
  return { page, requests };
}

type HintBox = { left: number; top: number; right: number; bottom: number; width: number; height: number };
type HintSide = 'top' | 'bottom' | 'left' | 'right';
type HintGeometry = {
  visible: boolean;
  side: HintSide | 'overlap';
  gaps: Record<HintSide, number>;
  gap: number;
  centreOffset: number;
  clampedX: boolean;
  clampedY: boolean;
  withinViewport: boolean;
  overlapsTrigger: boolean;
  tip: HintBox;
  trigger: HintBox;
};

/** Reads the ::after bubble box and relates it to the control that owns it. */
async function hint(target: Locator): Promise<HintGeometry> {
  return target.evaluate(node => {
    const pseudo = getComputedStyle(node, '::after');
    const width = parseFloat(pseudo.width), height = parseFloat(pseudo.height);
    const left = parseFloat(pseudo.left), top = parseFloat(pseudo.top);
    const box = node.getBoundingClientRect();
    const tip = { left, top, right: left + width, bottom: top + height, width, height };
    const trigger = { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
    const side = tip.bottom <= trigger.top + 0.5 ? 'top'
      : tip.top >= trigger.bottom - 0.5 ? 'bottom'
      : tip.right <= trigger.left + 0.5 ? 'left'
      : tip.left >= trigger.right - 0.5 ? 'right' : 'overlap';
    // Outward clearance on each edge: positive only on the side the tip sits on.
    const gaps = {
      top: trigger.top - tip.bottom,
      right: tip.left - trigger.right,
      bottom: tip.top - trigger.bottom,
      left: trigger.left - tip.right,
    };
    const centreOffset = side === 'top' || side === 'bottom'
      ? (tip.left + tip.width / 2) - (trigger.left + trigger.width / 2)
      : (tip.top + tip.height / 2) - (trigger.top + trigger.height / 2);
    const round = (value: number) => Math.round(value * 100) / 100;
    return {
      visible: pseudo.visibility === 'visible',
      side,
      gaps: { top: round(gaps.top), right: round(gaps.right), bottom: round(gaps.bottom), left: round(gaps.left) },
      gap: round(Math.max(gaps.top, gaps.right, gaps.bottom, gaps.left, 0)),
      centreOffset: round(centreOffset),
      clampedX: Math.abs(tip.left - 8) <= 0.5 || Math.abs(tip.right - (innerWidth - 8)) <= 0.5,
      clampedY: Math.abs(tip.top - 8) <= 0.5 || Math.abs(tip.bottom - (innerHeight - 8)) <= 0.5,
      withinViewport: tip.left >= 8 - 0.05 && tip.top >= 8 - 0.05
        && tip.right <= innerWidth - 8 + 0.05 && tip.bottom <= innerHeight - 8 + 0.05,
      overlapsTrigger: Math.min(tip.right, trigger.right) - Math.max(tip.left, trigger.left) > 0.01
        && Math.min(tip.bottom, trigger.bottom) - Math.max(tip.top, trigger.top) > 0.01,
      tip: { left: round(tip.left), top: round(tip.top), right: round(tip.right), bottom: round(tip.bottom), width: round(tip.width), height: round(tip.height) },
      trigger: { left: round(trigger.left), top: round(trigger.top), right: round(trigger.right), bottom: round(trigger.bottom), width: round(trigger.width), height: round(trigger.height) },
    };
  });
}

function assertHintAnchored(measured: HintGeometry, expectedSide: HintSide, label: string) {
  const context = `${label}: ${JSON.stringify(measured)}`;
  assert.equal(measured.visible, true, `hint is visible for ${context}`);
  assert.equal(measured.side, expectedSide, `hint sits ${expectedSide} of its trigger for ${context}`);
  assert.ok(measured.gap <= 7, `hint gap ${measured.gap}px stays within 7px for ${context}`);
  assert.equal(measured.overlapsTrigger, false, `hint does not cover its own trigger for ${context}`);
  assert.equal(measured.withinViewport, true, `hint stays inside the 8px viewport inset for ${context}`);
  const clamped = expectedSide === 'top' || expectedSide === 'bottom' ? measured.clampedX : measured.clampedY;
  assert.ok(Math.abs(measured.centreOffset) <= 1 || clamped,
    `hint centre offset ${measured.centreOffset}px is within 1px or clamped on its centre axis for ${context}`);
  return measured;
}

async function hoverHint(target: Locator, expectedSide: HintSide, label: string) {
  await target.hover();
  await expect.poll(() => target.evaluate(node => getComputedStyle(node, '::after').visibility), { timeout: 5000 }).toBe('visible');
  return assertHintAnchored(await hint(target), expectedSide, `${label} (hover)`);
}

/** Tabs from the start of the document so the hint is exercised by real keyboard focus. */
async function tabTo(page: Page, target: Locator) {
  await page.evaluate(() => {
    const id = 'works-tip-focus-start';
    let sentinel = document.getElementById(id);
    if (!sentinel) {
      sentinel = document.createElement('div');
      sentinel.id = id;
      sentinel.setAttribute('tabindex', '-1');
      sentinel.setAttribute('aria-hidden', 'true');
      sentinel.setAttribute('style', 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none');
      document.body.prepend(sentinel);
    }
    sentinel.focus();
  });
  for (let presses = 1; presses <= 150; presses += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate(node => node === document.activeElement)) return presses;
  }
  assert.fail(`could not focus ${await target.getAttribute('aria-label') ?? 'target'} with Tab from the document start`);
}

async function focusHint(page: Page, target: Locator, expectedSide: HintSide, label: string) {
  await page.mouse.move(1, 1);
  const presses = await tabTo(page, target);
  assert.equal(await target.evaluate(node => node.matches(':focus-visible')), true, `${label}: keyboard focus stays visible`);
  await expect.poll(() => target.evaluate(node => getComputedStyle(node, '::after').visibility), { timeout: 5000 }).toBe('visible');
  return assertHintAnchored(await hint(target), expectedSide, `${label} (Tab x${presses})`);
}

test('compact directory filters and searches real Works without navigating or writing', async t => {
  for (const width of [1440, 390]) for (const locale of ['en', 'zh-CN'] as const) for (const colorScheme of ['light', 'dark'] as const) {
    const { page, requests } = await openWorks(t, { width, locale, colorScheme, works: [
      { id: 'work-known', name: 'First Work', observedState: 'ready', desiredState: 'running' },
      { id: 'work-other', name: 'Second Work', observedState: 'stopped', desiredState: 'stopped' },
    ] });
    const rows = page.locator('.work-row');
    await expect(rows).toHaveCount(2);
    await expect(page.locator('button[data-layout]')).toHaveCount(0);
    const row = await rows.first().boundingBox();
    assert(row && row.height >= 40 && row.height <= 52, `compact row: ${JSON.stringify(row)}`);
    await page.locator('#search').fill('work-other');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Second Work');
    await page.locator('#search').fill('');
    if (width <= 760 && !await page.locator('.desktop-shell').evaluate(node => node.classList.contains('is-expanded'))) await page.locator('.desktop-shell-open [data-shell-toggle]').click();
    await page.locator('[data-filter="Stopped"]').click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Second Work');
    await expect(page.locator('[data-filter="Stopped"]')).toHaveAttribute('aria-pressed', 'true');
    assert.equal(requests.filter(request => request.method !== 'GET').length, 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.close();
  }
});

for (const width of [360, 390]) test(`compact directory row copies the full ID at ${width}px`, async t => {
  const id = 'work-0123456789-very-long-identifier';
  const {page} = await openWorks(t, {width, works:[{id, name:'A long Work name that must not overlap controls', observedState:'ready', desiredState:'running'}]});
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText:async (text:string) => { (window as any).__copied = text; }}}));
  const row = page.locator('.work-row'), box = await row.boundingBox(); assert(box && box.height <= 52, JSON.stringify(box));
  const copy = row.locator('[data-action="copy"]');
  await copy.click();
  assert.equal(await page.evaluate(() => (window as any).__copied), id);
  assert.equal(new URL(page.url()).hash, '#/works');
  const menu = row.locator('[data-action="work-menu"]'); await menu.click();
  await expect(page.locator('[role="menu"][data-menu-scope="work-row"]')).toBeVisible();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  console.log(JSON.stringify({scenario:'directory-row',width,box,copy:id}));
});

test('Directory action hints remain anchored and empty state has one creation entry', async t => {
  for (const width of [1440, 360]) for (const locale of ['en', 'zh-CN'] as const) for (const colorScheme of ['light', 'dark'] as const) {
    const { page } = await openWorks(t, { width, locale, colorScheme });
    const targets = [page.locator('.works-toolbar [data-action="import"]'), page.locator('#works-core-trigger')];
    for (const target of targets) {
      assert.ok((await target.getAttribute('data-ui-tip'))?.length);
      await hoverHint(target, 'bottom', `${width}/${locale}/${colorScheme}`);
      await focusHint(page, target, 'bottom', `${width}/${locale}/${colorScheme}`);
    }
    await page.close();
    const empty = await openWorks(t, { width, locale, colorScheme, works: [] });
    await expect(empty.page.locator('.works-empty')).toBeVisible();
    await expect(empty.page.locator('[data-action="new-work"]')).toHaveCount(1);
    await empty.page.close();
  }
});

test('Works hint lifecycle follows open menus, scrolling and resizing without stale coordinates', async t => {
  const manyWorks = Array.from({ length: 30 }, (_, index) => ({
    id: `work-${index + 1}`,
    name: `Work ${index + 1}`,
    description: 'Scroll fixture',
    observedState: index === 0 ? 'ready' : 'stopped',
    desiredState: index === 0 ? 'running' : 'stopped',
  }));
  const { page } = await openWorks(t, { width: 1440, height: 900, works: manyWorks });
  const menu = page.locator('#work-command-row-work-6 [data-action="work-menu"]');
  await hoverHint(menu, 'left', 'work menu');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  // The pointer is still on the trigger, yet an expanded menu suppresses its hint.
  await expect.poll(() => menu.evaluate(node => getComputedStyle(node, '::after').visibility)).toBe('hidden');
  await page.mouse.move(1, 1);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeFocused();
  assert.equal(await menu.evaluate(node => node.matches(':focus-visible')), true, 'Escape restores visible keyboard focus');
  assertHintAnchored(await hint(menu), 'left', 'work menu after Escape');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect.poll(() => menu.evaluate(node => getComputedStyle(node, '::after').visibility)).toBe('hidden');

  await focusHint(page, menu, 'left', 'work menu before scroll');
  const before = await hint(menu);
  assert.equal(await page.locator('.works-page').evaluate(node => node.scrollHeight > node.clientHeight), true, 'scroll fixture is tall enough to scroll');
  await page.locator('.works-page').evaluate(node => { node.scrollBy(0, 100); });
  await expect.poll(async () => {
    const current = await hint(menu);
    const triggerDelta = current.trigger.top - before.trigger.top;
    const tipDelta = current.tip.top - before.tip.top;
    return { movedUp: triggerDelta < 0, offsetError: Math.round(Math.abs(tipDelta - triggerDelta) * 100) / 100 };
  }, { timeout: 3000 }).toEqual({ movedUp: true, offsetError: expect.closeTo(0, 0) });
  assertHintAnchored(await hint(menu), 'left', 'work menu after scroll');

  await page.setViewportSize({ width: 1100, height: 740 });
  await expect.poll(() => page.evaluate(() => innerWidth), { timeout: 3000 }).toBe(1100);
  await expect.poll(async () => {
    const current = await hint(menu);
    return current.side === 'left' && current.gap <= 7 && current.withinViewport && !current.overlapsTrigger;
  }, { timeout: 3000 }).toBe(true);
  const resizedHint = await hint(menu);
  assertHintAnchored(resizedHint, 'left', 'work menu after resize');
  assert.ok(Math.abs(resizedHint.tip.left - before.tip.left) > 1 || Math.abs(resizedHint.tip.top - before.tip.top) > 1,
    'resize re-anchors the hint instead of keeping the old coordinates');
});

const trigger = (page: Page) => page.locator('#works-core-trigger');
const moreTrigger = (page: Page) => page.locator('#account-command-mount [data-action="account"]');
const dialog = (page: Page) => page.locator('#modal');
const checkButton = (page: Page) => page.locator('#modal [data-action="check-connection"]');
const globalMenu = (page: Page) => page.locator('[role="menu"][data-menu-scope="global-account"]');

async function contrastRatio(page: Page, foreground: string, background: string) {
  return page.evaluate(({ foreground, background }) => {
    const channels = (value: string) => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map(channel => { const c = channel / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
    };
    const read = (selector: string, property: 'color' | 'backgroundColor') => {
      const node = document.querySelector(selector);
      return node ? getComputedStyle(node)[property] : '';
    };
    const fg = luminance(channels(read(foreground, 'color')));
    const bg = luminance(channels(read(background, 'backgroundColor')));
    const [high, low] = fg >= bg ? [fg, bg] : [bg, fg];
    return (high + 0.05) / (low + 0.05);
  }, { foreground, background });
}

test('A1 directory retains one full-width table and compact rows at desktop and mobile widths', async t => {
  const { page, requests } = await openWorks(t, { works: [
    { id: 'work-known', name: 'A deliberately long Work name for the narrow directory', observedState: 'ready', desiredState: 'running' },
    { id: 'work-other', name: 'Second Work', observedState: 'stopped', desiredState: 'stopped' },
  ] });
  for (const width of [1440, 2200, 390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.work-table')).toHaveCount(1);
    await expect(page.locator('button[data-layout]')).toHaveCount(0);
    for (const row of await page.locator('.work-row').all()) {
      const box = await row.boundingBox();
      assert(box && box.height >= 40 && box.height <= 52, `row at ${width}: ${JSON.stringify(box)}`);
      const name = await row.locator('.work-name').boundingBox();
      const menu = await row.locator('[data-action="work-menu"]').boundingBox();
      assert(name && menu && name.x + name.width <= menu.x + 0.5, `row controls overlap at ${width}`);
    }
    const menu = page.locator('#work-command-row-work-other [data-action="work-menu"]');
    await menu.click();
    const popup = page.locator('[role="menu"][data-menu-scope="work-row"][data-menu-work="work-other"]');
    await expect(popup).toBeVisible();
    const box = await popup.boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= width + 0.5);
    await page.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);
    assert.equal(new URL(page.url()).hash, '#/works');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
  }
  assert.equal(requests.filter(record => record.method !== 'GET').length, 0);
});

const checkLabels = { en: 'Check connection', 'zh-CN': '检查连接' } as const;
for (const locale of ['en', 'zh-CN'] as const) test(`Core check is an icon-only button with a localized name, tooltip and keyboard focus (${locale})`, async t => {
  const { page } = await openWorks(t, { locale });
  await trigger(page).focus();
  await page.keyboard.press('Enter');
  const panel = dialog(page);
  await expect(panel).toBeVisible();
  await expect(trigger(page)).toHaveAttribute('aria-expanded', 'true');
  const check = checkButton(page);
  const label = checkLabels[locale];
  assert.equal(await check.getAttribute('aria-label'), label);
  assert.equal(await check.getAttribute('data-ui-tip'), label);
  assert.equal((await check.innerText()).trim(), '', 'check action stays icon-only');
  assert.equal(await check.locator('svg').count(), 1);
  await check.hover();
  await expect.poll(() => check.evaluate(node => getComputedStyle(node, '::after').visibility)).toBe('visible');
  assert.match(await check.evaluate(node => getComputedStyle(node, '::after').content), new RegExp(label));
  // Keyboard focus alone (mouse away) reveals the same tooltip and visible focus ring.
  await page.mouse.move(1, 1);
  await expect.poll(() => check.evaluate(node => getComputedStyle(node, '::after').visibility)).not.toBe('visible');
  await page.locator('#modal [data-action="close-modal"]').focus();
  for (let tabs = 0; tabs < 5 && !(await check.evaluate(node => node === document.activeElement)); tabs += 1) await page.keyboard.press('Tab');
  await expect(check).toBeFocused();
  assert.equal(await check.evaluate(node => node.matches(':focus-visible')), true);
  assert.equal(await check.evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
  assert.notEqual(await check.evaluate(node => getComputedStyle(node).outlineWidth), '0px');
  await expect.poll(() => check.evaluate(node => getComputedStyle(node, '::after').visibility)).toBe('visible');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
  // The Core entry itself also opens from the keyboard with Space, not only a pointer click.
  await page.keyboard.press(' ');
  await expect(panel).toBeVisible();
  assert.equal(await trigger(page).getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
});

test('Core diagnostics are anchored to the trigger without moving the Work list, backdrop or focus trap', async t => {
  const { page } = await openWorks(t, {});
  const listBefore = await page.locator('.work-table').boundingBox();
  const pageBefore = await page.locator('.works-page').boundingBox();
  await trigger(page).click();
  const panel = dialog(page);
  await expect(panel).toBeVisible();
  assert.match(await panel.getAttribute('class') ?? '', /works-connection-popover/);
  assert.equal(await panel.getAttribute('aria-modal'), 'false');
  assert.equal(await panel.evaluate(node => (node as HTMLDialogElement).matches(':modal')), false);
  assert.equal(await page.locator('.modal-backdrop, .dialog-backdrop').count(), 0);
  const triggerBox = await trigger(page).boundingBox();
  const panelBox = await panel.boundingBox();
  assert(triggerBox && panelBox);
  assert.ok(panelBox.y >= triggerBox.y + triggerBox.height, 'panel placed below its trigger');
  assert.ok(Math.abs((panelBox.x + panelBox.width) - (triggerBox.x + triggerBox.width)) <= 12, 'panel anchored to the trailing edge');
  assert.ok(panelBox.x >= 0 && panelBox.x + panelBox.width <= 1440.5);
  assert.deepEqual(await page.locator('.works-page').boundingBox(), pageBefore);
  assert.deepEqual(await page.locator('.work-table').boundingBox(), listBefore);
  assert.equal(await trigger(page).getAttribute('aria-expanded'), 'true');
  // Focus leaving the popover dismisses it instead of trapping the keyboard.
  await trigger(page).focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.closest('#account-command-mount') !== null), true);
  await expect(panel).toHaveCount(0);
  // Reopen; Escape closes and returns focus to the trigger without moving the list.
  await trigger(page).click();
  await expect(panel).toBeVisible();
  await checkButton(page).focus();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
  assert.equal(await trigger(page).getAttribute('aria-expanded'), 'false');
  assert.deepEqual(await page.locator('.work-table').boundingBox(), listBefore);
});

test('Outside click performs the original target once and closes, while cross-boundary drags never dismiss', async t => {
  const { page, requests } = await openWorks(t, {});
  await trigger(page).click();
  const panel = dialog(page);
  await expect(panel).toBeVisible();
  // Drag from inside the popover to an outside target: no accidental dismissal.
  const address = await page.locator('#modal .works-connection-address dd').boundingBox();
  const outside = await page.locator('.directory-heading').boundingBox();
  assert(address && outside);
  await page.mouse.move(address.x + 4, address.y + address.height / 2);
  await page.mouse.down();
  await page.mouse.move(outside.x + 12, outside.y + 6, { steps: 8 });
  await page.mouse.up();
  await expect(panel).toBeVisible();
  // Drag from outside into the popover: still no dismissal.
  await page.mouse.move(outside.x + 12, outside.y + 6);
  await page.mouse.down();
  await page.mouse.move(address.x + 4, address.y + address.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(panel).toBeVisible();
  // One outside click completes the original focus target and dismisses exactly once.
  const search = page.locator('#search');
  await search.click();
  await expect(panel).toHaveCount(0);
  await expect(search).toBeFocused();
  // An outside click on a Work row performs that navigation once.
  await trigger(page).click();
  await expect(panel).toBeVisible();
  const writes = requests.filter(record => record.method !== 'GET').length;
  await page.locator('.work-name').first().click();
  await expect(panel).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).hash).toBe('#/work/work-1');
  assert.equal(requests.filter(record => record.method !== 'GET').length, writes);
  assert.equal(requests.filter(record => record.path === 'works/work-1').length, 1);
});

test('360px keeps long Core addresses, long check errors, the check and close controls reachable without horizontal overflow', async t => {
  let fail = false;
  const longError = 'Core check failed: ' + 'remote diagnostic '.repeat(24);
  const longAddress = 'http://127.0.0.1:17871/' + 'segment'.repeat(40);
  const { page } = await openWorks(t, {
    width: 360, height: 800, coreUrl: longAddress,
    status: record => record.path === 'status' && fail ? { status: 503, json: { message: longError } } : undefined,
  });
  await trigger(page).click();
  const panel = dialog(page);
  await expect(panel).toBeVisible();
  const panelBox = await panel.boundingBox();
  assert(panelBox);
  assert.ok(panelBox.x >= 0 && panelBox.x + panelBox.width <= 360.5, `panel inside 360px: ${panelBox.x}+${panelBox.width}`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const address = page.locator('#modal .works-connection-address dd');
  await expect(address).toHaveText(longAddress);
  assert.equal(await address.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, 'address wraps');
  assert.equal(await page.locator('#modal .modal-body').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, 'body does not scroll horizontally');
  const close = page.locator('#modal [data-action="close-modal"]');
  await expect(close).toBeVisible();
  await expect(checkButton(page)).toBeVisible();
  for (const target of [close, checkButton(page)]) {
    const box = await target.boundingBox();
    assert(box);
    assert.ok(box.x >= 0 && box.x + box.width <= 360.5, 'control inside viewport');
  }
  fail = true;
  await checkButton(page).click();
  await expect(page.locator('#modal .works-connection-error')).toBeVisible();
  const error = page.locator('#modal .works-connection-error');
  await expect(error).toContainText('Core check failed');
  assert.equal(await error.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, 'error wraps');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await expect(checkButton(page)).not.toHaveAttribute('aria-busy', 'true');
  await close.click();
  await expect(panel).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
});

test('Diagnostics keep independent Core, Runtime, Services and Files results with the real address and check time', async t => {
  let phase: 'degraded' | 'partial' = 'degraded';
  const address = 'http://127.0.0.1:17871';
  const { page } = await openWorks(t, {
    coreUrl: address,
    status: record => {
      if (record.path !== 'status') return undefined;
      if (phase === 'degraded') return { json: healthyStatus({
        readiness: { available: true, value: { state: 'RUNTIME_UNAVAILABLE', ready: false, reason: 'Runtime is booting' } },
      }) };
      return { json: healthyStatus({
        files: { available: false, value: { available: false }, error: 'File helper unavailable' },
      }, '2026-12-09T08:20:12.000Z') };
    },
  });
  assert.match(await trigger(page).getAttribute('aria-label') ?? '', /Runtime unavailable/);
  await trigger(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('#modal .works-connection-address dd')).toHaveText(address);
  for (const capability of ['core', 'runtime', 'services', 'files']) await expect(page.locator(`#modal [data-capability="${capability}"]`)).toHaveCount(1);
  const row = (capability: string) => page.locator(`#modal [data-capability="${capability}"]`);
  await expect(row('core')).toContainText('Available');
  await expect(row('runtime')).toContainText('Runtime unavailable');
  await expect(row('runtime')).toContainText('Runtime is booting');
  await expect(row('services')).toContainText('Available');
  await expect(row('files')).toContainText('Available');
  const time = page.locator('#modal time[datetime]');
  assert.equal(await time.getAttribute('datetime'), checkedAt);
  assert.notEqual((await time.innerText()).trim(), '');
  assert.equal(await page.locator('#modal .works-connection-switch').count(), 1);
  // A re-check swaps in a partial result: only Files becomes unavailable, other capabilities stay independent.
  phase = 'partial';
  await checkButton(page).click();
  await expect(row('files')).toContainText('Unavailable');
  await expect(row('files')).toContainText('File helper unavailable');
  await expect(row('core')).toContainText('Available');
  await expect(row('runtime')).toContainText('Available');
  await expect(row('services')).toContainText('Available');
  assert.equal(await time.getAttribute('datetime'), '2026-12-09T08:20:12.000Z');
  assert.match(await trigger(page).getAttribute('aria-label') ?? '', /Some capabilities are unavailable/);
  assert.equal(await trigger(page).getAttribute('data-state'), 'degraded');
});

test('A slow or failed check keeps one in-flight read, never refreshes the confirmed time and writes no business data', async t => {
  let mode: 'ok' | 'slow' | 'fail' = 'ok';
  const gate = deferred();
  t.after(() => gate.resolve());
  const first = checkedAt, second = '2026-12-09T09:00:00.000Z';
  const { page, requests } = await openWorks(t, {
    status: record => {
      if (record.path !== 'status') return undefined;
      if (mode === 'slow') return (async () => { await gate.promise; return { json: healthyStatus({}, second) }; })();
      if (mode === 'fail') return { status: 503, json: { message: 'Core check failed with a long diagnostic. '.repeat(6) } };
      return { json: healthyStatus({}, first) };
    },
  });
  await trigger(page).click();
  const time = page.locator('#modal time[datetime]');
  assert.equal(await time.getAttribute('datetime'), first);
  mode = 'slow';
  const reads = () => requests.filter(record => record.path === 'status').length;
  const before = reads();
  await checkButton(page).click();
  await expect(checkButton(page)).toHaveAttribute('aria-busy', 'true');
  await expect(checkButton(page)).toBeFocused();
  await expect(page.locator('#modal .works-connection-note')).toContainText(/Checking/);
  await expect(page.locator('#modal .works-connection-note')).toContainText(/previous|last completed|上次/i);
  await expect.poll(reads).toBe(before + 1);
  await expect(checkButton(page)).toBeFocused();
  const inFlight = reads();
  await checkButton(page).click({ force: true }).catch(() => undefined);
  await page.evaluate("(async () => { const { adapter } = await import('/desktop/browser/adapter.js'); void Promise.all([adapter.checkConnection(), adapter.checkConnection()]); })()");
  await page.waitForTimeout(200);
  assert.equal(reads(), inFlight, 'one in-flight check only');
  gate.resolve();
  await expect(time).toHaveAttribute('datetime', second);
  await expect(page.locator('#modal .works-connection-note')).toHaveCount(0);
  await expect(checkButton(page)).toBeFocused();
  // A failing re-check reports the error, keeps the previous confirmation time and never writes.
  mode = 'fail';
  await checkButton(page).click();
  const error = page.locator('#modal .works-connection-error');
  await expect(error).toBeVisible();
  await expect(error).toContainText('Core check failed with a long diagnostic');
  await expect(error).toContainText(/previous|last completed|上次/i);
  assert.equal(await time.getAttribute('datetime'), second, 'failure does not fake a new confirmation');
  await expect(checkButton(page)).not.toHaveAttribute('aria-busy', 'true');
  assert.match(await trigger(page).getAttribute('aria-label') ?? '', /Not confirmed/);
  assert.equal(await trigger(page).getAttribute('data-state'), 'unknown');
  assert.equal(await page.locator('#modal [data-capability="core"]').innerText().then(text => text.length > 0), true);
  assert.equal(requests.filter(record => record.method !== 'GET').length, 0, 'only read requests');
});

test('Unconfirmed startup status keeps its existing read-only recovery entry', async t => {
  let healthy = false;
  const { page, requests } = await openWorks(t, {
    waitForWorks: false,
    status: record => record.path === 'status'
      ? healthy ? { json: healthyStatus() } : { status: 503, json: { message: 'Core temporarily unavailable' } }
      : undefined,
  });
  await expect(page.locator('.core-startup-page')).toBeVisible();
  await expect(page.locator('#core-startup-title')).toHaveText(/not confirmed/i);
  const recover = page.locator('[data-action="check-connection"]').first();
  await expect(recover).toBeVisible();
  healthy = true;
  await recover.click();
  await expect(page.locator('.works-page')).toBeVisible();
  assert.equal(requests.filter(record => record.method !== 'GET').length, 0);
});

const menuVariants: { name: string; hosted: boolean; private: boolean; role: 'admin' | 'user' }[] = [
  { name: 'standalone user', hosted: false, private: false, role: 'user' },
  { name: 'standalone admin', hosted: false, private: false, role: 'admin' },
  { name: 'hosted user', hosted: true, private: false, role: 'user' },
  { name: 'hosted admin', hosted: true, private: false, role: 'admin' },
  { name: 'private installation', hosted: false, private: true, role: 'admin' },
];
for (const variant of menuVariants) test(`Works More menu omits the Core address and keeps applicable commands and keyboard behaviour (${variant.name})`, async t => {
  const { page } = await openWorks(t, { hosted: variant.hosted, private: variant.private, role: variant.role });
  const more = moreTrigger(page);
  await expect(more).toBeVisible();
  assert.match(await more.getAttribute('class') ?? '', /works-more-trigger/);
  assert.equal((await more.innerText()).trim(), '');
  assert.equal(await more.getAttribute('aria-label'), 'More options');
  await more.focus();
  await page.keyboard.press('Enter');
  const menu = globalMenu(page);
  await expect(menu).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  assert.equal(await page.evaluate(() => document.activeElement?.closest('[role="menu"]') !== null), true, 'keyboard opens inside the menu');
  const text = await menu.innerText();
  assert.equal(text.includes('127.0.0.1'), false, 'no repeated Core address');
  assert.equal(text.includes('http://127.0.0.1:17871'), false);
  await expect(menu.getByRole('menuitem', { name: 'About Piwork', exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Settings', exact: true })).toHaveCount(variant.hosted && variant.role === 'admin' ? 1 : 0);
  await expect(menu.getByRole('menuitem', { name: 'Export logs', exact: true })).toHaveCount(variant.role === 'admin' ? 1 : 0);
  await expect(menu.getByRole('menuitem', { name: 'Switch Core', exact: true })).toHaveCount(variant.hosted ? 0 : 1);
  await expect(menu.getByRole('menuitem', { name: 'Sign out', exact: true })).toHaveCount(variant.private ? 0 : 1);
  const context = menu.locator('.account-context');
  if (variant.private) await expect(context).toHaveCount(0);
  else {
    await expect(context).toContainText('owner');
    await expect(context).not.toContainText('127.0.0.1');
  }
  // The shared language submenu keeps its second-level keyboard rules.
  await menu.locator('[data-language-trigger=menu]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[role="menuitemradio"][data-locale]')).toHaveCount(3);
  await page.keyboard.press('ArrowLeft');
  await expect(menu.locator('[data-language-trigger=menu]')).toBeFocused();
  await menu.locator('[data-language-trigger=menu]').focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('[data-locale="zh-CN"]').click();
  await expect(more).toHaveAttribute('aria-label', '更多选项');
  if (await menu.count()) await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  // Escape closes and returns focus to the More trigger.
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(more).toBeFocused();
  assert.equal(await page.locator('.work-row [data-work-command="row"]').count(), 2, 'row menus remain mounted');
  assert.equal(await page.locator('.work-row .works-more-trigger').count(), 0);
});
