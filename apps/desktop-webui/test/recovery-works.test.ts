import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { requiresNavigation, setNarrowViewport, backToWorks, openSharedChat } from './work-navigation.js';
import {
  fixture,
  button,
  api,
  openResponseSettings,
  closeResponseSettings,
  chatWrites,
  chatModel,
  chatModels,
  chatOptions,
  focusFixture,
} from './recovery-fixture.js';

for (const width of [1440, 360])
  for (const locale of ['en', 'zh-CN']) {
    test(`New Work compact defaults and optional drafts ${width} ${locale}`, async t => {
      const selectedPackage = width === 360 && locale === 'zh-CN' ? 'long-package-name-'.repeat(12) : 'new-pkg';
      const { page, requests } = await fixture(t, r => {
        if (r.path === 'works' && r.method === 'POST')
          return { status: 202, json: { operationId: 'compact-create', workId: 'created-work' } };
        if (r.path === 'packages') return { json: { packages: [{ name: 'pkg' }, { name: selectedPackage }] } };
      });
      if (width === 360) await setNarrowViewport(page, width, 640);
      else await page.setViewportSize({ width, height: 900 });
      if (process.env.PIWORK_TEST_SCREENSHOT_DIR) await mkdir(process.env.PIWORK_TEST_SCREENSHOT_DIR, { recursive: true });
      await page.evaluate(async language => {
        const localeURL = '/desktop/browser/locale.js';
        const { chooseLocale } = await import(localeURL);
        chooseLocale(language);
      }, locale);
      await backToWorks(page);
      await button(page, 'new-work').click();
      await expect(button(page, 'toggle-create-advanced')).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('#create-agents')).toHaveCount(0);
      await expect(page.locator('#create-image,#create-json,#operation-query,.merge-summary')).toHaveCount(0);
      const box = await page.locator('#modal').boundingBox();
      assert.ok(
        box && box.width <= 480 && box.height < 340,
        JSON.stringify({
          box,
          parts: await page
            .locator('#modal > div')
            .evaluateAll(nodes =>
              nodes.map(node => ({
                class: node.className,
                height: node.getBoundingClientRect().height,
                text: node.textContent?.slice(0, 80),
              })),
            ),
        }),
      );
      const name = page.locator('#create-name');
      const field = await name.evaluate(el => {
        const style = getComputedStyle(el);
        const token = (key: string) => style.getPropertyValue(key).trim();
        return {
          actual: [style.height, style.paddingBlockStart, style.paddingInlineStart],
          shared: [token('--field-height'), token('--space-1'), token('--space-2')],
        };
      });
      assert.deepEqual(field.actual, field.shared);
      await name.fill('Compact creation');
      if (process.env.PIWORK_TEST_SCREENSHOT_DIR)
        await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/new-work-${width}-${locale}-collapsed.png` });
      await button(page, 'toggle-create-advanced').click();
      await page.locator('#create-skill-mode').selectOption('none');
      await page.locator('#create-package-mode').selectOption('choose');
      await page.locator(`[data-create-package="${selectedPackage}"]`).check();
      if (width === 1440 && locale === 'en') {
        await page
          .locator('#create-agents-input')
          .setInputFiles({
            name: 'AGENTS.md',
            mimeType: 'text/plain',
            buffer: Buffer.from('Instructions retained while folded.'),
          });
        await expect(page.locator('#create-agents')).toHaveValue('Instructions retained while folded.');
      } else await page.locator('#create-agents').fill('Instructions retained while folded.');
      await button(page, 'toggle-create-advanced').click();
      await button(page, 'toggle-create-advanced').click();
      await expect(page.locator('#create-agents')).toHaveValue('Instructions retained while folded.');
      assert.equal(requests.filter(r => r.path === 'works' && r.method === 'POST').length, 0);
      if (process.env.PIWORK_TEST_SCREENSHOT_DIR)
        await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/new-work-${width}-${locale}-expanded.png` });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await button(page, 'create-work').click();
      await expect.poll(() => requests.filter(r => r.path === 'works' && r.method === 'POST').length).toBe(1);
      const payload = JSON.parse(requests.find(r => r.path === 'works' && r.method === 'POST')!.body);
      assert.deepEqual(payload, {
        name: 'Compact creation',
        skills: [],
        packages: [{ name: selectedPackage, enabled: true }],
        agentsMd: 'Instructions retained while folded.',
      });
    });
  }

test('New Work default create omits image, full configuration and inherited fields after reload', async t => {
  const { page, requests } = await fixture(t, r =>
    r.path === 'works' && r.method === 'POST'
      ? { status: 202, json: { operationId: 'default-create', workId: 'created-work' } }
      : undefined,
  );
  await backToWorks(page);
  await button(page, 'new-work').click();
  await button(page, 'toggle-create-advanced').click();
  await page.reload();
  await button(page, 'new-work').click();
  await expect(button(page, 'toggle-create-advanced')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#create-name').fill('Default creation');
  await button(page, 'create-work').click();
  await expect.poll(() => requests.filter(r => r.path === 'works' && r.method === 'POST').length).toBe(1);
  assert.deepEqual(JSON.parse(requests.find(r => r.path === 'works' && r.method === 'POST')!.body), { name: 'Default creation' });
});

test('Work default shows the captured ID after directory rename without changing stored choices or history', requiresNavigation('Chat'), async t => {
  let renamed = false;
  const oldId = 'old-id-' + 'x'.repeat(249),
    newId = 'new-id';
  const model = () => ({ ...chatModel, model: oldId, label: renamed ? 'Friendly new' : 'Friendly old' });
  const head = () => ({ ...chatModel, modelRef: 'model-new-head-000001', model: newId, label: 'Friendly new' });
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models')) return { json: { ...chatModels(), models: [head()], defaultModel: model() } };
    if (r.path.endsWith('/chat-options')) return { json: chatOptions('high', model()) };
  });
  await openSharedChat(page);
  await expect(page.locator('#response-settings-trigger')).toContainText(oldId);
  const before = await api(
    page,
    "return {ref:adapter.modelSelection('work-1','session-1').ref,thinking:adapter.modelSelection('work-1','session-1').thinking,messages:adapter.getWork('work-1').sessions[0].messages};",
  );
  renamed = true;
  await api(page, "await adapter.loadModels('work-1');");
  await expect(page.locator('#response-settings-trigger')).toContainText('Friendly new (' + oldId + ')');
  await expect(page.locator('#response-settings-trigger')).toHaveAttribute('data-ui-tip', new RegExp(oldId));
  await expect(page.locator('#response-settings-trigger')).not.toHaveAttribute('title');
  await page.setViewportSize({ width: 360, height: 800 });
  await openResponseSettings(page, 'model');
  await expect(page.locator('#response-settings-trigger')).toContainText(oldId);
  await expect(page.locator('#modal [data-option-value=""]')).toContainText(oldId);
  await expect(page.locator('#modal [data-option-value="model-new-head-000001"]')).toContainText(newId);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await closeResponseSettings(page);
  const after = await api(
    page,
    "return {ref:adapter.modelSelection('work-1','session-1').ref,thinking:adapter.modelSelection('work-1','session-1').thinking,messages:adapter.getWork('work-1').sessions[0].messages};",
  );
  assert.deepEqual(after, before);
  assert.equal(chatWrites(requests).length, 0);
});

test('Work naming: creation conflict is local to Name, keeps advanced drafts and does not guess other conflicts', async t => {
  for (const code of ['WORK_NAME_CONFLICT', 'CONFLICT']) {
    await t.test(code, async t => {
      const { page, requests } = await fixture(t, r =>
        r.path === 'works' && r.method === 'POST'
          ? {
              status: 409,
              json: {
                code,
                message: code === 'CONFLICT' ? 'A different state conflict' : 'Legacy name conflict',
                ...(code === 'WORK_NAME_CONFLICT' ? { field: 'name' } : {}),
              },
            }
          : undefined,
      );
      await backToWorks(page);
      await button(page, 'new-work').click();
      await page.setViewportSize({ width: 360, height: 780 });
      const name = '<img src=x onerror="alert(1)">';
      await page.locator('#create-name').fill(name);
      await button(page, 'toggle-create-advanced').click();
      await page.locator('#create-agents').fill('Keep these instructions');
      await button(page, 'create-work').focus();
      await button(page, 'create-work').press('Enter');
      if (code === 'WORK_NAME_CONFLICT') {
        await expect(page.locator('#create-name-error')).toContainText('Choose a different name.');
        await expect(page.locator('#create-name')).toHaveAttribute('aria-invalid', 'true');
        await expect(page.locator('#create-name')).toHaveAttribute('aria-describedby', 'create-name-error');
        await expect(page.locator('#modal [role=alert]')).toHaveCount(1);
        await expect(page.locator('[data-action-status]')).toHaveCount(0);
      } else {
        await expect(page.locator('#modal')).toContainText('A different state conflict');
        await expect(page.locator('#create-name-error')).toHaveCount(0);
        await expect(page.locator('#create-name')).not.toHaveAttribute('aria-invalid', 'true');
      }
      await expect(page.locator('#create-name')).toHaveValue(name);
      await expect(page.locator('#create-image,#create-json')).toHaveCount(0);
      await expect(page.locator('#create-agents')).toHaveValue('Keep these instructions');
      await expect(page.locator('#modal img')).toHaveCount(0);
      await page.locator('#create-name').click();
      if (process.env.PIWORK_TEST_SCREENSHOT_DIR) {
        await mkdir(process.env.PIWORK_TEST_SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({ path: `${process.env.PIWORK_TEST_SCREENSHOT_DIR}/new-work-name-error-${code}.png` });
      }
      assert.equal(requests.filter(r => r.path === 'works' && r.method === 'POST').length, 1);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (code === 'WORK_NAME_CONFLICT') {
        await button(page, 'close-modal').click();
        await expect(page.locator('[data-action-status]')).toHaveCount(0);
        await button(page, 'new-work').click();
        await expect(page.locator('#create-name')).toHaveValue(name);
      }
      await page.locator('#create-name').fill('Another name');
      await expect(page.locator('#create-name-error')).toHaveCount(0);
      assert.equal(requests.filter(r => r.path === 'works' && r.method === 'POST').length, 1);
    });
  }
});

test('Work naming: delayed creation conflict identifies the submitted name without invalidating the edited draft', async t => {
  let release!: () => void;
  const gate = new Promise<void>(done => (release = done));
  t.after(async () => release());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works' && r.method === 'POST') {
      await gate;
      return { status: 409, json: { code: 'WORK_NAME_CONFLICT', field: 'name' } };
    }
  });
  await backToWorks(page);
  await button(page, 'new-work').click();
  const submitted = 'Taken <img src=x onerror="alert(1)">';
  const name = page.locator('#create-name');
  await name.fill(` ${submitted} `);
  await button(page, 'toggle-create-advanced').click();
  await page.locator('#create-agents').fill('Keep this draft');
  await button(page, 'create-work').click();
  await expect.poll(() => requests.filter(r => r.path === 'works' && r.method === 'POST').length).toBe(1);
  await expect(name).toBeEnabled();
  await name.fill('New available draft');
  release();
  await expect(page.locator('#modal')).toContainText(`The request for Work name "${submitted}" was rejected.`);
  await expect(name).toHaveValue('New available draft');
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#create-name-error')).toHaveCount(0);
  await expect(page.locator('#modal .feedback.warning[role=status]')).toHaveCount(1);
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await expect(page.locator('#modal img')).toHaveCount(0);
  await expect(page.locator('#create-agents')).toHaveValue('Keep this draft');
  const posts = requests.filter(r => r.path === 'works' && r.method === 'POST');
  assert.equal(posts.length, 1);
  assert.equal(JSON.parse(posts[0]!.body).name, submitted);
  await name.fill('Final available draft');
  await expect(page.locator('#modal .feedback.warning')).toHaveCount(0);
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  await button(page, 'close-modal').click();
  await button(page, 'new-work').click();
  await expect(name).toHaveValue('Final available draft');
  await expect(page.locator('[data-action-status]')).toHaveCount(0);
  assert.equal(requests.filter(r => r.path === 'works' && r.method === 'POST').length, 1);
});

test('Work naming: older creation rejection cannot clear the newer name conflict', async t => {
  let releaseA!: () => void, releaseB!: () => void;
  const gateA = new Promise<void>(done => (releaseA = done));
  const gateB = new Promise<void>(done => (releaseB = done));
  t.after(async () => {
    releaseA();
    releaseB();
  });
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works' && r.method === 'POST') {
      await (JSON.parse(r.body).name === 'A taken' ? gateA : gateB);
      return { status: 409, json: { code: 'WORK_NAME_CONFLICT', field: 'name' } };
    }
  });
  await backToWorks(page);
  await button(page, 'new-work').click();
  const name = page.locator('#create-name');
  await name.fill('A taken');
  await button(page, 'create-work').click();
  await expect.poll(() => requests.filter(r => r.path === 'works' && r.method === 'POST').length).toBe(1);
  await name.fill('B taken');
  await button(page, 'toggle-create-advanced').click();
  await page.locator('#create-agents').fill('Keep B draft');
  await button(page, 'create-work').click();
  await expect.poll(() => requests.filter(r => r.path === 'works' && r.method === 'POST').length).toBe(2);
  releaseB();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#create-name-error')).toContainText('Choose a different name.');
  const olderResponse = page.waitForResponse(
    response => response.request().method() === 'POST' && response.request().postDataJSON()?.name === 'A taken',
  );
  releaseA();
  await (await olderResponse).finished();
  await expect(page.locator('[data-action-status][aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => done())));
  await expect(name).toHaveValue('B taken');
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAttribute('aria-describedby', 'create-name-error');
  await expect(page.locator('#create-name-error')).toContainText('Choose a different name.');
  await expect(page.locator('#modal [role=alert]')).toHaveCount(1);
  await expect(page.locator('#modal')).not.toContainText('The request for Work name "A taken" was rejected.');
  await expect(page.locator('#create-agents')).toHaveValue('Keep B draft');
  const posts = requests.filter(r => r.path === 'works' && r.method === 'POST').map(r => JSON.parse(r.body));
  assert.deepEqual(
    posts.map(post => post.name),
    ['A taken', 'B taken'],
  );
  assert.equal(posts[1].agentsMd, 'Keep B draft');
});

test('production Stop dialog keeps pointer drags and releases background on cancellation', async t => {
  const { page, requests } = await fixture(t, focusFixture);
  await expect(page.locator('iframe')).toBeVisible();
  await page.locator('#composer').fill('Stop dialog draft');
  await page.frameLocator('iframe').getByLabel('Application draft').fill('Service draft');
  const frame = await page.locator('iframe').elementHandle();
  const doc = await page.frameLocator('iframe').locator('body').elementHandle();
  const open = async () => {
    await button(page, 'work-menu').click();
    await button(page, 'stop-work').click();
  };
  await open();
  const dialog = page.getByRole('alertdialog', { name: /Stop.*Recovery Work/i });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await page.mouse.click(2, 2);
  await expect(dialog).toBeVisible();
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 2, y: 2 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(dialog).toBeVisible();
  await touch.detach();
  const box = await dialog.boundingBox();
  assert.ok(box);
  await page.mouse.move(2, 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(2, 2);
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await button(page, 'close-modal').click();
  await expect(dialog).toHaveCount(0);
  await open();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#composer')).toHaveValue('Stop dialog draft');
  await expect(page.frameLocator('iframe').getByLabel('Application draft')).toHaveValue('Service draft');
  assert.equal(await frame!.evaluate(node => node.isConnected), true);
  assert.equal(await doc!.evaluate(node => node.isConnected), true);
  assert.equal(requests.filter(r => r.path === 'works/work-1/stop').length, 0);
});

test('production Stop pending completion does not replace a later dialog', async t => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  t.after(async () => release());
  const { page, requests } = await fixture(t, async r => {
    if (r.path === 'works/work-1/stop') {
      await gate;
      return { status: 202, json: { operationId: 'stop-original', workId: 'work-1' } };
    }
    return focusFixture(r);
  });
  await button(page, 'work-menu').click();
  await button(page, 'stop-work').click();
  await button(page, 'confirm-stop').click();
  await expect.poll(() => requests.filter(r => r.path === 'works/work-1/stop').length).toBe(1);
  await expect(button(page, 'confirm-stop')).toBeDisabled();
  await button(page, 'close-modal').click();
  await button(page, 'work-menu').click();
  await button(page, 'work-info').click();
  const inspector = page.locator('.work-inspector');
  await expect(inspector).toBeVisible();
  const title = await inspector.locator('h2').textContent();
  release();
  await expect.poll(() => requests.some(r => r.path === 'operations/stop-original')).toBe(true);
  await expect(inspector).toBeVisible();
  await expect(inspector.locator('h2')).toHaveText(title!);
  assert.equal(requests.filter(r => r.path === 'works/work-1/stop').length, 1);
});

test('B accepted New Work defaults reset only on the next explicit New Work', async t => {
  const { page, requests } = await fixture(t, r =>
    r.path === 'works' && r.method === 'POST' ? { status: 202, json: { operationId: 'create-a', workId: 'new-a' } } : undefined,
  );
  await backToWorks(page);
  await button(page, 'new-work').click();
  await page.locator('#create-name').fill('A');
  await button(page, 'toggle-create-advanced').click();
  await page.locator('#create-skill-mode').selectOption('none');
  await page.locator('#create-agents').fill('only A');
  await button(page, 'create-work').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  const detail = page.locator('#task-inspector.operation-detail-inspector');
  await expect(detail.getByRole('heading', { name: 'Create Work', exact: true })).toBeVisible();
  const technical = detail.locator('.operation-technical');
  const original = technical.locator('code').getByText('create-a', { exact: true });
  await expect(original).not.toBeVisible();
  await technical.locator('summary').click();
  await expect(original).toBeVisible();
  const recheck = detail.locator('[data-action="check-operation"][data-id="create-a"]');
  await expect.poll(() => requests.some(r => r.method === 'GET' && r.path === 'operations/create-a')).toBe(true);
  const check = page.waitForRequest(r => r.method() === 'GET' && new URL(r.url()).pathname === '/_desktop/api/operations/create-a');
  await recheck.click();
  await check;
  await detail.locator('[data-action="close-task-inspector"]').click();
  await expect(detail).toHaveCount(0);
  await expect(page.locator('#modal')).toHaveCount(0);
  await button(page, 'new-work').click();
  await expect(page.locator('#create-name')).toHaveValue('');
  await expect(button(page, 'toggle-create-advanced')).toHaveAttribute('aria-expanded', 'false');
  await button(page, 'toggle-create-advanced').click();
  await expect(page.locator('#create-skill-mode')).toHaveValue('defaults');
  await expect(page.locator('#create-agents')).toHaveValue('');
  assert.equal(requests.filter(r => r.path === 'works' && r.method === 'POST').length, 1);
});

test('C dangerous Work deletion never treats generic Enter as confirmation', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await button(page, 'work-menu').click();
  await button(page, 'delete-work').click();
  await page.locator('#delete-confirm').check();
  await expect(button(page, 'confirm-delete')).toBeEnabled();
  await page.locator('#delete-confirm').press('Enter');
  await expect(page.locator('#modal')).toBeVisible();
  await expect(page.locator('#delete-confirm')).toBeChecked();
  assert.equal(requests.filter(r => r.method === 'DELETE').length, 0);
});
