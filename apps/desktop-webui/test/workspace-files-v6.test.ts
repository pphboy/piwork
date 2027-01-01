import assert from 'node:assert/strict';
import test from 'node:test';
import { expect, type Page } from '@playwright/test';
import { fixture, mtime1, api, button } from './recovery-fixture.js';
import { openWorkTab } from './work-navigation.js';

const openFiles = (page: Page) => openWorkTab(page, 'Files');
const davRoot = '/_desktop/files/works/work-1/files/';
const longDirectory = '很长的中文目录名称用于验证局部滚动long-english-directory-name'.repeat(4);
const listing = (paths: string[]) => `<d:multistatus xmlns:d="DAV:">${paths.map(path => `<d:response><d:href>${davRoot}${encodeURI(path)}</d:href><d:propstat><d:prop><d:resourcetype>${path.endsWith('/') ? '<d:collection/>' : ''}</d:resourcetype><d:getcontentlength>8</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`;

test('Service splitter keeps grip, tooltip and keyboard resizing', async t => {
  const { page } = await fixture(t, () => undefined);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorkTab(page, 'Services');
  const splitter = page.locator('#workspace-splitter');
  await expect(splitter).toBeVisible();
  const grip = splitter.locator('.workspace-splitter-grip');
  await expect(grip).toHaveAttribute('aria-hidden', 'true');
  assert.equal(await grip.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  assert.equal(await grip.evaluate(el => el.getBoundingClientRect().height), 36);
  await splitter.hover();
  await expect(splitter).toHaveAttribute('data-ui-tip-visible', '', { timeout: 2000 });
  assert.notEqual(await splitter.evaluate(el => getComputedStyle(el, '::after').content), 'none');
  await splitter.focus();
  const before = await splitter.getAttribute('aria-valuenow');
  await page.keyboard.press('ArrowLeft');
  await expect(splitter).not.toHaveAttribute('aria-valuenow', before!);
});

for (const colorScheme of ['light', 'dark'] as const) test(`Files list header and commands ${colorScheme}`, async t => {
  const { page } = await fixture(t, r => {
    if (r.path.startsWith(davRoot) && r.method === 'PROPFIND') return { status: 207, body: listing(['note.txt']) };
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme });
  await openFiles(page);
  const head = page.locator('.file-head');
  const row = page.locator('.file-row');
  await expect(row).toHaveCount(1);
  const styles = await page.evaluate(() => {
    const toolbar = getComputedStyle(document.querySelector('.files-toolbar')!);
    const head = getComputedStyle(document.querySelector('.file-head')!);
    const row = getComputedStyle(document.querySelector('.file-row')!);
    return { toolbarBackground: toolbar.backgroundColor, headBackground: head.backgroundColor, border: head.borderBottomStyle, borderWidth: head.borderBottomWidth, headColor: head.color, rowColor: row.color, headColumns: head.gridTemplateColumns, rowColumns: row.gridTemplateColumns };
  });
  assert.equal(styles.headBackground, styles.toolbarBackground);
  assert.notEqual(styles.border, 'none');
  assert.notEqual(styles.borderWidth, '0px');
  assert.equal(styles.headColor, styles.rowColor);
  assert.equal(styles.headColumns, styles.rowColumns);
  await expect(head.locator('span').nth(2)).toHaveCSS('font-weight', '400');
  await expect(row.locator('.file-name').first()).toHaveCSS('font-weight', '400');
  await expect(head.locator('span').nth(2)).toBeVisible();
  await expect(head.locator('span').nth(3)).toBeVisible();
  await page.locator('[data-file-select="/note.txt"]').check();
  await expect(page.locator('[data-file-select="/note.txt"]')).toBeChecked();
  await page.locator('[data-action="file-menu"][data-path="/note.txt"]').click();
  const menu = page.locator('[role="menu"][data-menu-scope="file-row"]');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-action="file-delete"]')).toHaveAttribute('data-path', '/note.txt');
});

for (const [width, height] of [[1280, 720], [1440, 900]] as const) for (const colorScheme of ['light', 'dark'] as const) test(`Files long path ${width}x${height} ${colorScheme}`, async t => {
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(r.path === davRoot ? [longDirectory + '/'] : [longDirectory + '/long-很长的文件名称.txt']) };
    if (r.method === 'GET') return { body: 'original content', headers: { 'Last-Modified': mtime1 } };
  });
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme });
  await openFiles(page);
  await expect(page.locator('[data-file-select="/"]')).toHaveCount(0);
  await expect(page.locator('[data-action="file-delete"]')).toHaveCount(0);
  const hit = page.locator('.file-select-hit').first(); await expect(hit).toBeVisible();
  const box = await hit.boundingBox(); assert.ok(box && box.width >= 32 && box.height >= 32);
  await page.locator('.file-name').first().click();
  await expect(page.locator('.breadcrumbs')).toContainText(longDirectory);
  const geometry = await page.locator('.breadcrumbs').evaluate(el => ({ client: el.clientWidth, scroll: el.scrollWidth, overflow: getComputedStyle(el).overflowX }));
  assert.ok(geometry.scroll > geometry.client); assert.ok(['auto', 'scroll'].includes(geometry.overflow));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('.file-name').first().click(); await expect(page.locator('#file-editor')).toHaveValue('original content');
  await expect(page.locator('#file-editor')).toHaveCSS('font-weight', '400');
  assert.match(await page.locator('#file-editor').evaluate(el => getComputedStyle(el).fontFamily), /mono/i);
  await button(page, 'close-file').click(); await expect(page.locator('.breadcrumbs')).toContainText(longDirectory);
  await expect(page.locator('.file-name').first()).toContainText('long-很长的文件名称.txt');
  assert.equal(requests.filter(r => ['PUT','DELETE','COPY','MOVE','MKCOL'].includes(r.method)).length, 0);
});

test('Files editor return retains the actual list reading offset', async t => {
  const names = Array.from({ length: 80 }, (_, i) => `entry-${String(i).padStart(2, '0')}.txt`);
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(names) };
    if (r.method === 'GET') return { body: 'original content', headers: { 'Last-Modified': mtime1 } };
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFiles(page);
  await expect(page.locator('.file-row')).toHaveCount(80);
  const panel = page.locator('#workspace-main');
  const target = page.locator('[data-action="open-file"][data-path="/entry-30.txt"]');
  await target.scrollIntoViewIfNeeded();
  const before = await panel.evaluate(el => el.scrollTop);
  assert.ok(before > 0, `expected actual panel scroll, got ${before}`);
  await target.click();
  await expect(page.locator('#file-editor')).toHaveValue('original content');
  await button(page, 'close-file').click();
  await expect(page.locator('.file-row')).toHaveCount(80);
  const after = await panel.evaluate(el => el.scrollTop);
  const fileRequests = requests.filter(r => r.path.startsWith(davRoot));
  console.log('Files return evidence', JSON.stringify({ path: '/entry-30.txt', before, after, requests: fileRequests.map(r => `${r.method} ${r.path}`) }));
  assert.equal(fileRequests.filter(r => r.method === 'GET').length, 1);
  assert.equal(fileRequests.filter(r => r.method === 'PROPFIND').length, 3);
  assert.equal(fileRequests.filter(r => ['PUT', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
  assert.equal(after, before, 'return must restore the list reading offset');
});

test('Files preview return restores its list but not a different directory', async t => {
  const names = Array.from({ length: 80 }, (_, i) => `entry-${String(i).padStart(2, '0')}.pdf`);
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(r.path.startsWith(davRoot + 'sub') ? ['sub/', ...names.map(name => `sub/${name}`)] : [...names, 'sub/']) };
    if (r.method === 'GET') return { body: '%PDF-1.4', headers: { 'Content-Type': 'application/pdf', 'Last-Modified': mtime1 } };
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFiles(page);
  const panel = page.locator('#workspace-main');
  const target = page.locator('[data-action="open-file"][data-path="/entry-30.pdf"]');
  await target.scrollIntoViewIfNeeded();
  const before = await panel.evaluate(el => el.scrollTop);
  assert.ok(before > 0);
  await target.click();
  await expect(page.locator('.file-target-toolbar')).toBeVisible();
  await expect.poll(() => api(page, "return adapter.getWork('work-1')?.files.find(f => f.path === '/entry-30.pdf')?.preview?.kind;")).toBe('download-only');
  await button(page, 'close-file').click();
  await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBe(before);
  await page.locator('[data-action="open-file"][data-path="/sub"]').click();
  await expect(page.locator('.breadcrumbs')).toContainText('sub');
  await expect(page.locator('.file-row')).toHaveCount(80);
  assert.notEqual(await panel.evaluate(el => el.scrollTop), before);
  const fileRequests = requests.filter(r => r.path.startsWith(davRoot));
  console.log('Files preview scope evidence', JSON.stringify({ before, afterDirectory: await panel.evaluate(el => el.scrollTop), requests: fileRequests.map(r => `${r.method} ${r.path}`) }));
  assert.equal(fileRequests.filter(r => r.method === 'GET').length, 1);
  assert.equal(fileRequests.filter(r => ['PUT', 'DELETE', 'COPY', 'MOVE', 'MKCOL'].includes(r.method)).length, 0);
});

test('Files partial result overlay does not shift the list', async t => {
  let names = ['blocked.txt', 'success.txt'];
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(names) };
    if (r.method === 'DELETE') {
      if (r.path.endsWith('blocked.txt')) return { status: 403 };
      names = ['blocked.txt'];
      return { status: 204 };
    }
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFiles(page);
  for (const name of names) await page.locator(`[data-file-select="/${name}"]`).check();
  const top = () => page.locator('.file-table').evaluate(el => el.getBoundingClientRect().top);
  const before = await top();
  await button(page, 'file-delete').click();
  assert.equal(await top(), before, 'confirmation must not shift the list');
  await button(page, 'confirm-file-delete').click();
  await expect(page.locator('#modal .transfer-results')).toContainText('/blocked.txt');
  const during = await top();
  assert.equal(during, before, 'result dialog must not shift the list');
  await button(page, 'close-modal').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  const after = await top();
  console.log('Files partial result evidence', JSON.stringify({ before, during, after, deletes: requests.filter(r => r.method === 'DELETE').map(r => r.path) }));
  assert.equal(after, before, 'closing result must not shift the list');
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 2);
});

test('partial delete keeps the failed result and does not retry it implicitly', async t => {
  let names = ['success.txt', 'blocked.txt'];
  const { page, requests } = await fixture(t, r => {
    if (!r.path.startsWith(davRoot)) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing(names) };
    if (r.method === 'DELETE') { if (r.path.endsWith('blocked.txt')) return { status: 403 }; names = ['blocked.txt']; return { status: 204 }; }
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFiles(page);
  for (const name of names) await page.locator(`[data-file-select="/${name}"]`).check();
  await button(page,'file-delete').click(); await button(page,'confirm-file-delete').click();
  await expect(page.locator('#modal .transfer-results')).toContainText('/blocked.txt');
  await expect(page.locator('#modal [data-retry-source="/blocked.txt"]')).toHaveCount(1);
  await expect(page.locator('#modal [data-retry-source="/success.txt"]')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 2);
});
