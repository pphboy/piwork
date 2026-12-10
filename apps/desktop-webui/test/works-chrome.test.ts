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
    : '../public/' + (url === '/style.css' || url === '/workspace-directory.css' ? url.slice(1)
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
  await page.goto(base + '/');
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
  for (let presses = 1; presses <= 60; presses += 1) {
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

test('directory hints, row hover and metadata stay usable in List and Grid', async t => {
  for (const width of [1440, 360]) for (const locale of ['en', 'zh-CN'] as const) for (const colorScheme of ['light', 'dark'] as const) {
    const { page, requests } = await openWorks(t, { width, locale, colorScheme, works: [
      { id: 'work-known', name: 'First Work with a deliberately overlong name for testing narrow directory layouts', observedState: 'ready', desiredState: 'running' },
      { id: 'work-other', name: 'Second Work', observedState: 'stopped', desiredState: 'stopped' },
    ] });
    const search = page.locator('#search');
    await search.fill('Work');
    for (const layout of ['list', 'grid']) {
      const toggle = page.locator(`[data-layout="${layout}"]`);
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await expect(search).toHaveValue('Work');
      await expect(page.locator('.work-row')).toHaveCount(2);
      const firstRow = page.locator('.work-row').first();
      await expect(firstRow.locator('.work-name small')).toBeVisible();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const initial = await firstRow.evaluate(node => getComputedStyle(node).backgroundColor);
      await firstRow.hover({ position: { x: 6, y: 6 } });
      const hovered = await firstRow.evaluate(node => getComputedStyle(node).backgroundColor);
      assert.notEqual(hovered, initial);
      const menu = firstRow.locator('[data-action="work-menu"]');
      const box = await menu.boundingBox();
      await menu.hover();
      assert.deepEqual(await menu.boundingBox(), box);
      assertHintAnchored(await hint(menu), 'left', `${width}/${locale}/${colorScheme} ${layout} row menu (hover)`);
      await page.mouse.move(1, 1);
      await firstRow.locator('.work-open').focus();
      await page.keyboard.press('Tab');
      await expect(menu).toBeFocused();
      assert.equal(await menu.evaluate(node => node.matches(':focus-visible')), true);
      await expect.poll(() => menu.evaluate(node => getComputedStyle(node, '::after').visibility)).toBe('visible');
      assertHintAnchored(await hint(menu), 'left', `${width}/${locale}/${colorScheme} ${layout} row menu (Tab)`);
    }
    assert.equal(requests.filter(request => request.method !== 'GET').length, 0);
    await page.close();
  }
});

test('Works tool band, row and topbar hints stay anchored to the control that owns them at 1440 and 360', async t => {
  for (const width of [1440, 360]) for (const locale of ['en', 'zh-CN'] as const) for (const colorScheme of ['light', 'dark'] as const) {
    const scope = `${width}/${locale}/${colorScheme}`;
    const { page } = await openWorks(t, { width, height: 900, locale, colorScheme });
    await expect(page.locator('.work-row')).toHaveCount(2);
    await page.locator('[data-layout="list"]').click();
    await expect(page.locator('[data-layout="list"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#search').fill('Work');
    await expect(page.locator('.works-toolbar [data-action="clear-search"]')).toBeVisible();
    const targets = [
      { name: 'layout list', side: 'bottom' as const, target: page.locator('[data-layout="list"]') },
      { name: 'layout grid', side: 'bottom' as const, target: page.locator('[data-layout="grid"]') },
      { name: 'refresh', side: 'bottom' as const, target: page.locator('.works-toolbar [data-action="retry-works"]') },
      { name: 'import', side: 'bottom' as const, target: page.locator('.works-toolbar [data-action="import"]') },
      { name: 'new work', side: 'bottom' as const, target: page.locator('.works-toolbar [data-action="new-work"]') },
      { name: 'clear search', side: 'bottom' as const, target: page.locator('.works-toolbar [data-action="clear-search"]') },
      { name: 'row open', side: 'left' as const, target: page.locator('.work-row .work-open').first() },
      { name: 'row quick action', side: 'left' as const, target: page.locator('.work-row .work-quick-action').first() },
      { name: 'row menu', side: 'left' as const, target: page.locator('#work-command-row-work-1 [data-action="work-menu"]') },
      { name: 'Core', side: 'left' as const, target: page.locator('#works-core-trigger') },
      { name: 'More', side: 'left' as const, target: page.locator('.works-more-trigger') },
    ];
    for (const { name, side, target } of targets) {
      assert.ok((await target.getAttribute('data-ui-tip'))?.length, `${scope} ${name}: hint keeps its text`);
      await hoverHint(target, side, `${scope} ${name}`);
    }
    await page.mouse.move(1, 1);
    for (const { name, side, target } of targets) await focusHint(page, target, side, `${scope} ${name}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${scope} keeps the page free of horizontal overflow`);
    await page.close();
  }
});

test('Empty Works hints stay above their own actions at 1440 and 360', async t => {
  for (const width of [1440, 360]) for (const locale of ['en', 'zh-CN'] as const) for (const colorScheme of ['light', 'dark'] as const) {
    const scope = `${width}/${locale}/${colorScheme}`;
    const { page } = await openWorks(t, { width, height: 900, locale, colorScheme, works: [] });
    await expect(page.locator('.works-empty')).toBeVisible();
    const targets = [
      { name: 'tool band new work', side: 'bottom' as const, target: page.locator('.works-toolbar [data-action="new-work"]') },
      { name: 'empty new work', side: 'top' as const, target: page.locator('.works-empty [data-action="new-work"]') },
      { name: 'empty import', side: 'top' as const, target: page.locator('.works-empty [data-action="import"]') },
    ];
    for (const { name, side, target } of targets) {
      assert.ok((await target.getAttribute('data-ui-tip'))?.length, `${scope} ${name}: hint keeps its text`);
      await hoverHint(target, side, `${scope} ${name}`);
    }
    await page.mouse.move(1, 1);
    for (const { name, side, target } of targets) await focusHint(page, target, side, `${scope} ${name}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${scope} keeps the empty directory free of horizontal overflow`);
    await page.close();
  }
});

test('Works hint lifecycle follows open menus, scrolling and resizing without stale coordinates', async t => {
  const manyWorks = Array.from({ length: 16 }, (_, index) => ({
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
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), true, 'scroll fixture is tall enough to scroll');
  await page.evaluate(() => window.scrollTo(0, 160));
  await expect.poll(async () => {
    const current = await hint(menu);
    return current.trigger.top < before.trigger.top
      && Math.abs((current.tip.top - before.tip.top) - (current.trigger.top - before.trigger.top)) <= 0.5;
  }, { timeout: 3000 }).toBe(true);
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

for (const locale of ['en', 'zh-CN'] as const) test(`Works chrome keeps a 44px single-line Piwork brand and icon-only Core/More entries across widths and color schemes (${locale})`, async t => {
  const { page } = await openWorks(t, { locale });
  const localized = locale === 'en'
    ? { core: /Core connection: .+/, connected: /Connected|Some capabilities are unavailable/, more: 'More options', status: /Connected|unavailable|Not confirmed/ }
    : { core: /Core 连接：.+/, connected: /已连接|部分能力/, more: '更多选项', status: /已连接|不可用|未确认/ };
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator('.works-page')).toBeVisible();
      const header = await page.locator('.topbar-works').boundingBox();
      assert(header, 'works topbar box');
      assert.ok(Math.abs(header.height - 44) <= 0.5, `44px topbar at ${width}/${colorScheme}`);
      const brand = page.locator('.topbar-works .brand');
      assert.equal(await brand.getAttribute('aria-label'), 'Piwork Works');
      await expect(brand.locator('.works-brand-name')).toHaveText('Piwork');
      await expect(brand.locator('.brand-product')).toHaveCount(0);
      await expect(page.locator('.topbar-works')).not.toContainText('Desktop');
      assert.equal((await page.locator('.topbar-works').innerText()).trim(), 'Piwork');
      await expect.poll(() => brand.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      const brandBox = await brand.boundingBox();
      const coreBox = await trigger(page).boundingBox();
      const moreBox = await moreTrigger(page).boundingBox();
      assert(brandBox && coreBox && moreBox, 'topbar targets');
      assert.ok(Math.abs((brandBox.y + brandBox.height / 2) - (coreBox.y + coreBox.height / 2)) <= 2, 'single line');
      assert.ok(Math.abs((coreBox.y + coreBox.height / 2) - (moreBox.y + moreBox.height / 2)) <= 2, 'single line actions');
      assert.ok(Math.abs(coreBox.width - 32) <= 0.5 && Math.abs(coreBox.height - 32) <= 0.5, 'compact icon target');
      assert.equal((await trigger(page).innerText()).trim(), '');
      assert.equal((await moreTrigger(page).innerText()).trim(), '');
      assert.match(await trigger(page).getAttribute('aria-label') ?? '', localized.core);
      assert.equal(await moreTrigger(page).getAttribute('aria-label'), localized.more);
      assert.equal(await trigger(page).getAttribute('data-ui-tip'), await trigger(page).getAttribute('aria-label'));
      await trigger(page).hover();
      await expect.poll(() => trigger(page).evaluate(node => getComputedStyle(node, '::after').visibility)).toBe('visible');
      await brand.focus();
      await page.keyboard.press('Tab');
      await expect(trigger(page)).toBeFocused();
      assert.equal(await trigger(page).evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
      assert.notEqual(await trigger(page).evaluate(node => getComputedStyle(node).outlineWidth), '0px');
      await page.keyboard.press('Tab');
      await expect(moreTrigger(page)).toBeFocused();
      assert.equal(await moreTrigger(page).evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
      assert.match(await trigger(page).getAttribute('aria-label') ?? '', localized.status);
      assert.equal(await trigger(page).locator('.works-core-mark > svg').count(), 1, 'status mark is not color-only');
      assert.ok(['ready', 'degraded', 'unknown', 'offline', 'checking'].includes(await trigger(page).getAttribute('data-state') ?? ''));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `no overflow at ${width}/${colorScheme}`);
      assert.ok(await contrastRatio(page, '.works-brand-name', '.topbar-works') >= 4.5, 'brand text contrast');
      assert.ok(await contrastRatio(page, '#works-core-trigger', '.topbar-works') >= 3, 'icon contrast');
    }
    const newWork = page.locator('.works-toolbar [data-action="new-work"]');
    const newWorkLabel = await newWork.getAttribute('aria-label');
    assert.ok(newWorkLabel, `new-work accessible name (${locale})`);
    assert.equal((await newWork.innerText()).trim(), newWorkLabel, `new-work visible text (${locale})`);
    assert.equal(await newWork.getAttribute('data-ui-tip'), newWorkLabel, `new-work tip (${locale})`);
    assert.equal(await newWork.locator('svg').count(), 1, `new-work plus icon (${locale})`);
    assert.equal(await newWork.evaluate(node => node.classList.contains('icon-button')), false, `new-work is not icon-only (${locale})`);
  }
});

test('Works topbar keeps one 44px line on the directory column axis at 1440 and 2200', async t => {
  const { page } = await openWorks(t, {});
  for (const width of [1440, 2200]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.works-page')).toBeVisible();
    const header = await page.locator('.topbar-works').boundingBox();
    const brand = await page.locator('.topbar-works .brand').boundingBox();
    const heading = await page.locator('.works-toolbar .directory-heading h1').boundingBox();
    const topbarRight = await page.locator('.topbar-works .topbar-right').boundingBox();
    const toolbar = await page.locator('.works-toolbar').boundingBox();
    const table = await page.locator('.work-table').boundingBox();
    assert(header && brand && heading && topbarRight && toolbar && table);
    assert.ok(Math.abs(header.height - 44) <= 0.5, `44px topbar at ${width}`);
    assert.equal((await page.locator('.topbar-works').innerText()).trim(), 'Piwork');
    assert.ok(Math.abs(brand.x - heading.x) <= 1, `brand and directory title left edges differ at ${width}: ${brand.x} vs ${heading.x}`);
    assert.ok(Math.abs((topbarRight.x + topbarRight.width) - (toolbar.x + toolbar.width)) <= 1,
      `topbar actions and directory right edge differ at ${width}: ${topbarRight.x + topbarRight.width} vs ${toolbar.x + toolbar.width}`);
    assert.ok(toolbar.height >= 36 && toolbar.height <= 44, `tool band height at ${width}: ${toolbar.height}`);
    const bandGap = table.y - (toolbar.y + toolbar.height);
    assert.ok(bandGap >= 10 && bandGap <= 16,
      `directory list should follow the band with one normal gap at ${width}: ${bandGap}`);
    assert.equal(await page.locator('.works-page > .directory-heading').count(), 0, 'title row escaped the tool band');
    const coreBox = await trigger(page).boundingBox();
    const moreBox = await moreTrigger(page).boundingBox();
    assert(coreBox && moreBox);
    assert.ok(Math.abs((brand.y + brand.height / 2) - (coreBox.y + coreBox.height / 2)) <= 2);
    assert.ok(Math.abs((coreBox.y + coreBox.height / 2) - (moreBox.y + moreBox.height / 2)) <= 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `no overflow at ${width}`);
  }
});

test('Narrow Works band folds into two rows and keeps row text clear of row actions at 390 and 360', async t => {
  const { page } = await openWorks(t, { width: 390, works: [
    { id: 'work-known', name: 'First Work with a deliberately overlong name for testing narrow directory layouts', description: 'A deliberately long Work identifier that must not cover the row actions', observedState: 'ready', desiredState: 'running' },
    { id: 'work-other', name: 'Second Work', observedState: 'stopped', desiredState: 'stopped' },
  ] });
  const centerY = (box: { y: number; height: number }) => box.y + box.height / 2;
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.work-row')).toHaveCount(2);
    await expect(page.locator('.works-layout-switch')).toBeVisible();
    const heading = await page.locator('.works-toolbar .directory-heading').boundingBox();
    const actions = await page.locator('.works-toolbar .actions').boundingBox();
    const search = await page.locator('.works-band-tools .search-box').boundingBox();
    const tools = await page.locator('.works-band-tools').boundingBox();
    const layout = await page.locator('.works-layout-switch').boundingBox();
    const refresh = await page.locator('.works-band-tools [data-action="retry-works"]').boundingBox();
    const toolbar = await page.locator('.works-toolbar').boundingBox();
    assert(heading && actions && search && tools && layout && refresh && toolbar);
    assert.ok(search.y - heading.y > 4, `band did not fold into two rows at ${width}`);
    assert.ok(Math.abs(centerY(actions) - centerY(heading)) <= 2, `actions left the heading row at ${width}`);
    assert.ok(Math.abs((actions.x + actions.width) - (toolbar.x + toolbar.width)) <= 1, `actions are not right aligned at ${width}`);
    assert.ok(Math.abs(search.x - tools.x) <= 1, `search does not start the tools row at ${width}`);
    assert.ok(Math.abs((search.x + search.width) - (layout.x - 6)) <= 1, `search does not fill the tools row at ${width}`);
    assert.ok(Math.abs((search.x + search.width) - (tools.x + tools.width - layout.width - refresh.width - 12)) <= 1.5,
      `search does not take the remaining tools width at ${width}`);
    for (const row of await page.locator('.work-row').all()) {
      const name = await row.locator('.work-name').boundingBox();
      const status = await row.locator('.work-status').boundingBox();
      const quick = await row.locator('.work-quick-action, .work-open').first().boundingBox();
      const menu = await row.locator('[data-action="work-menu"]').boundingBox();
      assert(name && status && quick && menu);
      assert.ok(status.y >= name.y + name.height - 1, `status is not stacked below the name at ${width}`);
      assert.ok(name.x + name.width <= quick.x + 0.5, `row name overlaps the quick action at ${width}`);
      assert.ok(status.x + status.width <= quick.x + 0.5, `row status overlaps the quick action at ${width}`);
      assert.ok(name.x + name.width <= menu.x + 0.5, `row name overlaps the row menu at ${width}`);
      assert.ok(quick.width >= 31.5 && quick.width <= 40.5, `quick action hit area at ${width}: ${quick.width}`);
      assert.ok(menu.width >= 31.5 && menu.width <= 40.5, `row menu hit area at ${width}: ${menu.width}`);
    }
    const longRow = page.locator('.work-row').first();
    assert.equal(await longRow.locator('.work-name strong').evaluate(node => node.scrollWidth > node.clientWidth), true, `long name is not ellipsized at ${width}`);
    assert.equal(await longRow.locator('.work-name span:last-child').evaluate(node => getComputedStyle(node).minWidth), '0px');
    const menu = longRow.locator('[data-action="work-menu"]');
    await menu.click();
    const popup = page.locator('[role="menu"][data-menu-scope="work-row"][data-menu-work="work-known"]');
    await expect(popup).toBeVisible();
    const popupBox = await popup.boundingBox();
    assert(popupBox);
    assert.ok(popupBox.x >= 0 && popupBox.x + popupBox.width <= width + 0.5, `row menu leaves the viewport at ${width}`);
    await page.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `no overflow at ${width}`);
  }
});

test('Empty Works keeps its explanatory empty state with icon-only new/import and one band count', async t => {
  const { page } = await openWorks(t, { works: [] });
  await expect(page.locator('.works-empty')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Start with your first Work' })).toBeVisible();
  await expect(page.locator('.works-toolbar .work-count')).toHaveText('0 Works');
  await expect(page.getByText('0 Works', { exact: true })).toHaveCount(1);
  await expect(page.locator('.works-footer')).not.toContainText('0 Works');
  await expect(page.locator('.works-footer')).toContainText('owner');
  const toolbarNew = page.locator('.works-toolbar [data-action="new-work"]');
  assert.equal((await toolbarNew.innerText()).trim(), 'New Work');
  assert.equal(await toolbarNew.locator('svg').count(), 1);
  for (const control of [page.locator('.works-empty .actions [data-action="new-work"]'), page.locator('.works-empty .actions [data-action="import"]')]) {
    await expect(control).toBeVisible();
    assert.equal((await control.innerText()).trim(), '', 'empty-state action stays icon-only');
    assert.match(await control.getAttribute('class') ?? '', /icon-button/);
    assert.ok((await control.getAttribute('aria-label'))?.length, 'empty-state action has an accessible name');
    assert.equal(await control.locator('svg').count(), 1);
  }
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
