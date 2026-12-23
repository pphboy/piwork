import { type Reply, mtime1, mtime2, mtime3, fixture, button, listing, api, cFilesReply, cFileRoot } from './recovery-fixture.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { openWorkTab, setNarrowViewport } from './work-navigation.js';
import { readFile } from 'node:fs/promises';

test('R1 editor binds the original version; dirty refresh and 412 readback never write or discard draft', async t => {
  let body = 'original',
    modified = mtime1;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND')
      return { status: 207, body: listing(body, modified), headers: { 'Content-Type': 'application/xml' } };
    if (r.method === 'GET') return { body, headers: { 'Last-Modified': modified } };
    if (r.method === 'PUT') {
      if (r.headers['if-unmodified-since'] !== modified) return { status: 412, json: { message: 'changed' } };
      body = r.body;
      modified = mtime3;
      return { status: 204 }; // GET confirms next baseline
    }
  });
  await openWorkTab(page, 'Files');
  await button(page, 'open-file').click();
  await page.locator('#file-editor').fill('my draft');
  body = 'other writer';
  modified = mtime2;
  await button(page, 'refresh-files').click();
  await expect(page.locator('#file-editor')).toHaveValue('my draft');
  await expect(page.locator('.file-reread pre')).toHaveText('other writer');
  await button(page, 'save-file').click();
  const puts = () => requests.filter(r => r.method === 'PUT');
  assert.equal(puts()[0]?.headers['if-unmodified-since'], mtime1);
  assert.equal(body, 'other writer');
  await expect(page.locator('#file-editor')).toHaveValue('my draft');
  const count = puts().length;
  await button(page, 'refresh-files').click();
  assert.equal(puts().length, count);
  await button(page, 'use-reread-version').click();
  await button(page, 'save-file').click();
  assert.equal(puts()[1]?.headers['if-unmodified-since'], mtime2);
  assert.equal(body, 'my draft');
  await expect(page.locator('[data-action-status][aria-busy="true"]')).toHaveCount(0);
  await page.locator('#file-editor').fill('second draft');
  await button(page, 'save-file').click();
  assert.equal(puts()[2]?.headers['if-unmodified-since'], mtime3);
  await expect(page.locator('#file-editor')).toHaveValue('second draft');
  // A recorded PUT is acceptance, not completion of its confirming GET.
  await expect(page.locator('[data-action-status][aria-busy="true"]')).toHaveCount(0);
  await page.locator('#file-editor').fill('keep editable draft');
  body = '\0binary';
  modified = 'Sat, 03 Oct 2026 01:00:06 GMT';
  await button(page, 'refresh-files').click();
  await expect(page.locator('#file-editor')).toHaveValue('keep editable draft');
  await expect(page.locator('.main-panel')).toContainText('no longer editable text');
  await expect(page.locator('[data-action="use-reread-version"]')).toHaveCount(0);
});

test('R1 missing time requires consent; lost save response retains input without automatic PUT', async t => {
  let fail = true;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') return { status: 207, body: listing('original', '') };
    if (r.method === 'GET') return { body: 'original' };
    if (r.method === 'PUT') return fail ? { abort: true } : { status: 204 };
  });
  await openWorkTab(page, 'Files');
  await button(page, 'open-file').click();
  await page.locator('#file-editor').fill('keep me');
  await button(page, 'save-file').click();
  assert.equal(requests.filter(r => r.method === 'PUT').length, 0);
  await button(page, 'allow-unprotected-file').click();
  await button(page, 'save-file').click();
  await expect(page.locator('#file-editor')).toHaveValue('keep me');
  await expect(button(page, 'save-file')).toBeDisabled();
  await button(page, 'save-file').evaluate((el: HTMLButtonElement) => el.click());
  assert.equal(requests.filter(r => r.method === 'PUT').length, 1);
  await expect(page.locator('#file-editor')).toHaveValue('keep me');
  fail = false;
});

test('R1 serial upload preserves File bytes and confirmation version across creation/overwrite races and HEAD errors', async t => {
  let head: 'absent' | 'present' | 'error' = 'absent',
    version = mtime1;
  let conflict = true;
  const { page, requests } = await fixture(t, (r): Reply | undefined => {
    if (!r.path.startsWith('/_desktop/files/')) return;
    if (r.method === 'PROPFIND') return { status: 207, body: '<d:multistatus xmlns:d="DAV:"/>' };
    if (r.method === 'HEAD')
      return head === 'error'
        ? { status: 503 }
        : head === 'absent'
          ? { status: 404 }
          : { headers: version ? { 'Last-Modified': version } : {} };
    if (r.method === 'PUT') return { status: conflict ? 412 : 204 };
  });
  await api(
    page,
    `window.uploadFile = new File([new Uint8Array([0,255,1,2])], 'raw.bin'); return adapter.upload('work-1','/',[window.uploadFile]);`,
  );
  let puts = requests.filter(r => r.method === 'PUT');
  assert.equal(puts.length, 1);
  assert.equal(puts[0]?.headers['if-none-match'], '*');
  head = 'present';
  await api(page, `return adapter.upload('work-1','/',[window.uploadFile]);`);
  version = mtime2;
  const result = await api(page, `return adapter.upload('work-1','/',[window.uploadFile],true);`);
  assert.equal(result[0].needsConsent, true);
  assert.equal(requests.filter(r => r.method === 'PUT').length, 1);
  conflict = false;
  await api(page, `return adapter.upload('work-1','/',[window.uploadFile],true);`);
  puts = requests.filter(r => r.method === 'PUT');
  assert.equal(puts[1]?.headers['if-unmodified-since'], mtime2);
  version = '';
  const missing = await api(page, `return adapter.upload('work-1','/',[window.uploadFile]);`);
  assert.match(missing[0].message, /without a modification time/);
  await api(page, `return adapter.upload('work-1','/',[window.uploadFile],true);`);
  assert.equal(requests.filter(r => r.method === 'PUT').length, 3);
  head = 'error';
  await api(page, `return adapter.upload('work-1','/',[window.uploadFile],true);`);
  assert.equal(requests.filter(r => r.method === 'PUT').length, 3);
  assert.deepEqual(await api(page, `return [...new Uint8Array(await window.uploadFile.arrayBuffer())];`), [0, 255, 1, 2]);
  assert.deepEqual([...puts[1]!.bytes!], [0, 255, 1, 2]);
});

test('B Delete mixed 204 and real 207 retries only the explicitly selected failed path', async t => {
  let retry = false;
  const root = '/_desktop/files/works/work-1/files/';
  const xml = `<d:multistatus xmlns:d="DAV:">${['a.txt', 'b.txt'].map(name => `<d:response><d:href>${root}${name}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>1</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`;
  const { page, requests } = await fixture(t, r => {
    if (r.method === 'PROPFIND') return { status: 207, body: xml, headers: { 'Content-Type': 'application/xml' } };
    if (r.method === 'DELETE' && r.path === root + 'a.txt') return { status: 204 };
    if (r.method === 'DELETE' && r.path === root + 'b.txt')
      return retry
        ? { status: 204 }
        : {
            status: 207,
            headers: { 'Content-Type': 'application/xml' },
            body: `<d:multistatus xmlns:d="DAV:" xmlns:p="urn:piwork:files"><d:response><d:href>${root}b.txt</d:href><d:status>HTTP/1.1 403 Forbidden</d:status><d:error><p:code>PERMISSION_DENIED</p:code></d:error><d:responsedescription>Cannot delete B</d:responsedescription></d:response></d:multistatus>`,
          };
  });
  await openWorkTab(page, 'Files');
  await page.locator('[data-file-select="/a.txt"]').check();
  await page.locator('[data-file-select="/b.txt"]').check();
  await button(page, 'file-delete').click();
  await button(page, 'confirm-file-delete').click();
  await expect(page.locator('#modal')).toContainText('PERMISSION_DENIED');
  await expect(page.locator('#modal')).toContainText('/b.txt');
  await expect(button(page, 'confirm-file-delete')).toBeDisabled();
  await expect(page.locator('[data-retry-source="/a.txt"]')).toHaveCount(0);
  // A can be recreated externally: the original successful DELETE still must not replay.
  retry = true;
  await page.locator('[data-retry-source="/b.txt"]').check();
  await button(page, 'retry-selected-files').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  assert.equal(requests.filter(r => r.method === 'DELETE' && r.path === root + 'a.txt').length, 1);
  assert.equal(requests.filter(r => r.method === 'DELETE' && r.path === root + 'b.txt').length, 2);
});

test('B a failed-only retry does not inherit another path unknown lock', async t => {
  const root = '/_desktop/files/works/work-1/files/';
  let b = 0;
  const xml = `<d:multistatus xmlns:d="DAV:">${['a.txt', 'b.txt', 'c.txt'].map(name => `<d:response><d:href>${root}${name}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>1</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`;
  const { page, requests } = await fixture(t, r => {
    if (r.method === 'PROPFIND') return { status: 207, body: xml };
    if (r.method !== 'DELETE') return;
    if (r.path === root + 'a.txt') return { status: 204 };
    if (r.path === root + 'b.txt') return ++b < 3 ? { status: 403, body: 'Known B denial' } : { status: 204 };
    if (r.path === root + 'c.txt') return { status: 207, body: '<d:multistatus xmlns:d="DAV:"><incomplete' };
  });
  await openWorkTab(page, 'Files');
  for (const path of ['/a.txt', '/b.txt', '/c.txt']) await page.locator(`[data-file-select="${path}"]`).check();
  await button(page, 'file-delete').click();
  await button(page, 'confirm-file-delete').click();
  const modal = page.locator('#modal');
  const rows = modal.locator('.transfer-results .transfer-row');
  const row = (path: string) => rows.filter({ has: page.locator('code').getByText(path, { exact: true }) });
  const selected = modal.locator('[data-retry-source="/b.txt"]');
  await expect(row('/c.txt')).toContainText(/unknown/i);
  await expect(modal.locator('[data-retry-source]')).toHaveCount(1);
  for (let retry = 0; retry < 2; retry++) {
    await selected.check();
    await expect(button(page, 'retry-selected-files')).toBeEnabled();
    await button(page, 'retry-selected-files').click();
    await expect.poll(() => b).toBe(retry + 2);
    if (retry === 0) await expect(selected).not.toBeChecked();
  }
  await expect(rows).toHaveCount(3);
  await expect(row('/a.txt')).toContainText('succeeded · Confirmed');
  await expect(row('/b.txt')).toContainText('succeeded · Confirmed');
  await expect(row('/c.txt')).toContainText(/unknown.*reread/i);
  await expect(modal.getByRole('button', { name: 'Refresh original paths', exact: true })).toBeEnabled();
  await expect(modal.locator('[data-retry-source]')).toHaveCount(0);
  await expect(button(page, 'confirm-file-delete')).toBeDisabled();
  assert.deepEqual(requests.filter(r => r.method === 'DELETE').map(r => r.path), ['a.txt', 'b.txt', 'c.txt', 'b.txt', 'b.txt'].map(name => root + name));
});

test('B file chooser result cannot target a different directory than its original Upload click', async t => {
  const { page, requests } = await fixture(t, r =>
    r.method === 'PROPFIND'
      ? {
          status: 207,
          body: `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/_desktop/files/works/work-1/files/dest/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`,
        }
      : undefined,
  );
  await openWorkTab(page, 'Files');
  await button(page, 'file-add').click();
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'upload').click();
  const original = await chooser;
  await page.locator('[data-action="open-file"][data-path="/dest"]').click();
  await expect(page.locator('.breadcrumbs [data-path="/dest"]')).toBeVisible();
  const before = requests.filter(r => ['HEAD', 'PUT'].includes(r.method)).length;
  await original.setFiles({ name: 'chosen.txt', mimeType: 'text/plain', buffer: Buffer.from('chosen for root') });
  await expect(page.getByText('Upload not submitted:', { exact: false }).first()).toBeVisible();
  assert.equal(requests.filter(r => ['HEAD', 'PUT'].includes(r.method)).length, before);
});

test('C New folder focuses the field and local Enter submits only once while pending', async t => {
  let release!: () => void;
  const held = new Promise<void>(done => (release = done));
  t.after(() => release());
  const { page, requests } = await fixture(t, async r => (r.method === 'MKCOL' ? (await held, { status: 201 }) : cFilesReply(r)));
  await openWorkTab(page, 'Files');
  await button(page, 'file-add').click();
  await button(page, 'new-folder').click();
  await expect(page.locator('#form-name')).toBeFocused();
  await page.locator('#form-name').fill('中文 folder');
  const before = await button(page, 'confirm-folder').boundingBox();
  await page.locator('#form-name').press('Enter');
  await expect.poll(() => requests.filter(r => r.method === 'MKCOL').length).toBe(1);
  await expect(button(page, 'confirm-folder')).toBeDisabled();
  await page.locator('#form-name').press('Enter');
  const pending = await button(page, 'confirm-folder').boundingBox();
  assert.ok(before && pending);
  assert.ok(Math.abs(before.y - pending.y) <= 1);
  assert.equal(requests.filter(r => r.method === 'MKCOL').length, 1);
  release();
  await expect(page.locator('#modal')).toHaveCount(0);
});

test('C Rename preselects the basename and composing Enter never submits', async t => {
  const { page, requests } = await fixture(t, cFilesReply);
  await openWorkTab(page, 'Files');
  await page.getByRole('button', { name: 'Actions for archive.tar.gz', exact: true }).click();
  await button(page, 'file-rename').click();
  const input = page.locator('#form-name');
  await expect(input).toHaveValue('archive.tar.gz');
  await expect(input).toBeFocused();
  assert.deepEqual(await input.evaluate((element: HTMLInputElement) => [element.selectionStart, element.selectionEnd]), [0, 11]);
  // This is a synthetic event-guard regression, not proof of a particular OS IME.
  await input.dispatchEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true });
  assert.equal(requests.filter(r => r.method === 'MOVE').length, 0);
  await expect(page.locator('#modal')).toBeVisible();
});

test('C Files selection has an independent hit target and no first or last row jump', async t => {
  const { page } = await fixture(t, cFilesReply);
  await openWorkTab(page, 'Files');
  const checkbox = page.locator('[data-file-select="/note.txt"]'),
    row = checkbox.locator('xpath=../..'),
    label = checkbox.locator('..');
  const before = await row.boundingBox(),
    hit = await label.boundingBox();
  assert.ok(before && hit);
  assert.ok(hit.width >= 32 && hit.height >= 32);
  await label.click({ position: { x: 1, y: 1 } });
  await expect(checkbox).toBeChecked();
  const selected = await row.boundingBox();
  assert.ok(selected);
  assert.ok(Math.abs(before.y - selected.y) <= 1);
  await checkbox.press('Space');
  await expect(checkbox).not.toBeChecked();
  const cleared = await row.boundingBox();
  assert.ok(cleared);
  assert.ok(Math.abs(before.y - cleared.y) <= 1);
});

test('C Download saved version returns server bytes without saving or changing editor selection', async t => {
  const { page, requests } = await fixture(t, cFilesReply);
  await openWorkTab(page, 'Files');
  await page.locator('[data-action="open-file"][data-path="/note.txt"]').click();
  const editor = page.locator('#file-editor');
  await editor.fill('different unsaved draft');
  await editor.press('Home');
  await editor.press('ArrowRight');
  const selection = await editor.evaluate((element: HTMLTextAreaElement) => [element.selectionStart, element.selectionEnd]);
  const before = requests.filter(r => r.method === 'GET' && r.path === cFileRoot + 'note.txt').length;
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download saved version', exact: true }).click();
  const downloaded = await pending,
    path = await downloaded.path();
  assert.ok(path);
  assert.equal(await readFile(path, 'utf8'), 'saved version\n');
  await expect(editor).toHaveValue('different unsaved draft');
  assert.deepEqual(
    await editor.evaluate((element: HTMLTextAreaElement) => [element.selectionStart, element.selectionEnd]),
    selection,
  );
  assert.equal(requests.filter(r => r.method === 'PUT').length, 0);
  assert.equal(requests.filter(r => r.method === 'GET' && r.path === cFileRoot + 'note.txt').length, before + 1);
});

for (const ending of ['success', 'failure', 'focus-moved'] as const)
  test(`Files bounded pending refresh ${ending} preserves keyboard intent and rejects duplicate reads`, async t => {
    let armed = false,
      release!: () => void;
    const gate = new Promise<void>(done => (release = done));
    t.after(async () => release());
    const { page, requests } = await fixture(t, async r => {
      if (r.method === 'PROPFIND' && armed) {
        await gate;
        if (ending === 'failure') return { status: 503, json: { message: 'Original directory temporarily unavailable' } };
      }
      return cFilesReply(r);
    });
    if (ending !== 'focus-moved') await setNarrowViewport(page, 360, 900);
    await openWorkTab(page, 'Files');
    await expect(page.locator('[data-action=open-file][data-path="/note.txt"]')).toBeVisible();
    await page.clock.install();
    const refresh = page.locator('.file-refresh[data-action=refresh-files]'),
      before = requests.filter(r => r.method === 'PROPFIND').length;
    armed = true;
    await refresh.focus();
    await refresh.press('Enter');
    await expect(refresh).toHaveAttribute('aria-disabled', 'true');
    await expect(refresh).toBeFocused();
    await expect.poll(() => requests.filter(r => r.method === 'PROPFIND').length).toBe(before + 1);
    await refresh.press('Enter');
    await refresh.evaluate((node: HTMLButtonElement) => node.click());
    await page.clock.runFor(9000);
    await expect(refresh).toHaveAttribute('aria-label', 'Reading files…');
    await expect(refresh).toBeFocused();
    assert.equal(requests.filter(r => r.method === 'PROPFIND').length, before + 1);
    if (ending === 'focus-moved') await page.locator('#composer').focus();
    release();
    await expect(refresh).not.toHaveAttribute('aria-disabled', 'true');
    await expect(refresh).toBeEnabled();
    await expect(ending === 'focus-moved' ? page.locator('#composer') : refresh).toBeFocused();
    assert.equal(requests.filter(r => r.method === 'PROPFIND').length, before + 1);
    if (ending === 'failure') await expect(page.locator('.read-failure')).toContainText('Workspace cannot be read (503)');
    assert.equal(requests.filter(r => ['PUT', 'DELETE', 'MOVE', 'COPY', 'MKCOL'].includes(r.method)).length, 0);
  });

test('Files ten-second read deadline retains rows and original error without automatic reread', async t => {
  let armed = false,
    release!: () => void;
  const gate = new Promise<void>(resolve => (release = resolve));
  t.after(async () => release());
  const { page, requests } = await fixture(t, async r => {
    if (r.method === 'PROPFIND' && armed) await gate;
    return cFilesReply(r);
  });
  await openWorkTab(page, 'Files');
  const row = page.locator('[data-action=open-file][data-path="/note.txt"]');
  await expect(row).toBeVisible();
  await page.clock.install();
  const before = requests.filter(r => r.method === 'PROPFIND').length;
  const refresh = page.locator('.file-refresh[data-action=refresh-files]');
  armed = true;
  await refresh.focus();
  await refresh.press('Enter');
  await expect.poll(() => requests.filter(r => r.method === 'PROPFIND').length).toBe(before + 1);
  await page.clock.runFor(10001);
  await expect(refresh).not.toHaveAttribute('aria-disabled', 'true');
  await expect(refresh).toBeFocused();
  await expect(row).toBeVisible();
  await expect(page.locator('.read-failure')).toContainText('The read timed out');
  await page.clock.runFor(15000);
  assert.equal(requests.filter(r => r.method === 'PROPFIND').length, before + 1);
  release();
  await page.clock.runFor(100);
  await expect(row).toBeVisible();
  await expect(page.locator('.read-failure')).toContainText('The read timed out');
  assert.equal(requests.filter(r => ['PUT', 'DELETE', 'MOVE', 'COPY', 'MKCOL'].includes(r.method)).length, 0);
});

for (const gesture of ['double-click', 'enter-then-click'] as const)
  test(`C New folder ${gesture} submits exactly once while its first write is pending`, async t => {
    let release!: () => void;
    const gate = new Promise<void>(done => (release = done));
    t.after(async () => release());
    const { page, requests } = await fixture(t, async r =>
      r.method === 'MKCOL' ? (await gate, { status: 201 }) : cFilesReply(r),
    );
    await openWorkTab(page, 'Files');
    await button(page, 'file-add').click();
    await button(page, 'new-folder').click();
    await page.locator('#form-name').fill('single-request');
    const create = button(page, 'confirm-folder'),
      box = await create.boundingBox();
    assert.ok(box);
    if (gesture === 'double-click') await create.dblclick();
    else {
      await page.locator('#form-name').press('Enter');
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    await expect.poll(() => requests.filter(r => r.method === 'MKCOL').length).toBe(1);
    await expect(create).toBeDisabled();
    release();
    await expect(page.locator('#modal')).toHaveCount(0);
    assert.equal(requests.filter(r => r.method === 'MKCOL').length, 1);
  });
