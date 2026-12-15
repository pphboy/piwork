import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { openSharedChat } from './work-navigation.js';
import { openWorkForRecovery, fixture, button } from './feedback-fixture.js';

test('V13 composer preserves the draft while compact sizing and editor expansion remain view-only', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkForRecovery(page);
  await openSharedChat(page);
  const editor = page.locator('#composer');
  await editor.fill('Preserve this draft 草稿');
  await expect(button(page, 'send-message')).toBeEnabled();
  // The shared control transition is 120ms; read the settled send fill.
  await page.waitForTimeout(180);
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await openSharedChat(page);
    await expect(page.locator('#composer')).toHaveCount(1);
    const chatToggle = button(page, 'toggle-workspace-chat');
    if (await chatToggle.count()) {
      await expect(chatToggle).toHaveAttribute('aria-label', /chat/i);
      await expect(chatToggle).toHaveAttribute('aria-expanded', 'true');
    }
    const geometry = await page.locator('.composer').evaluate(box => {
      const input = box.querySelector('textarea')!;
      const send = box.querySelector<HTMLElement>('[data-action=send-message]')!;
      const upload = box.querySelector<HTMLElement>('[data-action=add-chat-images]')!;
      const model = box.querySelector<HTMLElement>('#response-settings-trigger')!;
      const expand = box.querySelector<SVGElement>('.composer-expand svg')!;
      return {
        background: getComputedStyle(box).backgroundColor,
        composerHeight: box.getBoundingClientRect().height,
        height: input.getBoundingClientRect().height,
        resize: getComputedStyle(input).resize,
        uploadWidth: upload.getBoundingClientRect().width,
        expandWidth: expand.getBoundingClientRect().width,
        sendWidth: send.getBoundingClientRect().width,
        sendHeight: send.getBoundingClientRect().height,
        sendColor: getComputedStyle(send).backgroundColor,
        uploadX: upload.getBoundingClientRect().x,
        modelX: model.getBoundingClientRect().x,
      };
    });
    assert.equal(geometry.background, 'rgb(255, 255, 255)');
    assert.equal(geometry.resize, 'none');
    assert.equal(geometry.uploadWidth, 28);
    assert.equal(geometry.expandWidth, 16);
    assert.ok(geometry.composerHeight >= 83);
    assert.equal(geometry.height, 42);
    assert.equal(geometry.sendWidth, 31);
    assert.equal(geometry.sendHeight, 31);
    assert.equal(geometry.sendColor, 'rgb(59, 98, 82)');
    assert.ok(geometry.uploadX < geometry.modelX);
    await button(page, 'toggle-composer-editor').click();
    await expect(button(page, 'toggle-composer-editor')).toHaveAttribute('aria-expanded', 'true');
    assert.ok((await editor.boundingBox())!.height >= 180);
    await expect(editor).toBeFocused();
    await editor.press('Escape');
    await expect(button(page, 'toggle-composer-editor')).toHaveAttribute('aria-expanded', 'false');
    await expect(editor).toHaveValue('Preserve this draft 草稿');
    assert.equal((await editor.boundingBox())!.height, 42);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const directory = process.env.PIWORK_TEST_SCREENSHOT_DIR;
    if (directory) {
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/07-composer-${width}.png`, fullPage: true });
    }
  }
  await editor.fill('/literal');
  await expect(page.locator('.composer-caption.slash-mode')).toBeVisible();
  await expect(button(page, 'toggle-slash-mode')).toBeVisible();
  assert.equal(
    requests.filter(r => r.method !== 'GET').length,
    0,
    'editor presentation must not submit a Run or change preferences',
  );
});

test('independent Model and Thinking entries retain paired autosave and unknown admission', async t => {
  const model = (modelRef: string | null) => ({
    modelRef,
    label: modelRef ? 'Second model' : 'Work model',
    provider: 'fixture',
    model: 'supported',
    thinkingLevels: ['off', 'high'],
    defaultThinkingLevel: 'off',
  });
  let selected: string | null = null;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return { json: { contractVersion: 1, checkedAt: new Date().toISOString(), defaultModel: model(null), models: [model('second-model-001')], availability: 'available' } };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') {
        const pair = JSON.parse(r.body);
        if (pair.thinkingLevel === 'high') return { abort: true };
        selected = pair.modelRef;
      }
      return {
        json: {
          sessionId: 'session-1',
          modelRef: selected,
          model: model(selected),
          thinkingLevel: 'off',
          thinkingProfile: null,
          availability: 'available',
        },
      };
    }
  });
  await page.locator('#composer').fill('Keep /thinking as draft text');
  await button(page, 'open-chat-settings').click();
  await expect(page.locator('#response-model-options [aria-selected=true]')).toBeFocused();
  await expect(page.locator('#modal .modal-head, #modal .modal-footer, #modal .response-setting-group')).toHaveCount(0);
  await page.locator('[data-option-value="second-model-001"]').click();
  await expect.poll(() => requests.filter(r => r.method === 'PATCH').length).toBe(1);
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#response-settings-trigger')).toBeFocused();
  await button(page, 'open-thinking-settings').click();
  await expect(page.locator('#response-thinking-options')).toBeVisible();
  assert.equal((await page.locator('#modal').boundingBox())?.width, 180);
  await expect(page.locator('#thinking-settings-trigger')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#response-settings-trigger')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('[data-kind="thinking"][data-option-value="high"]').click();
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(button(page, 'send-message')).toBeDisabled();
  await button(page, 'open-thinking-settings').click();
  await expect(page.locator('#response-settings-status')).toContainText('Unconfirmed.');
  await expect(page.locator('#response-settings-status')).toContainText('Check original settings before sending.');
  await expect(page.locator('#response-settings-status')).toContainText('No change will be resent.');
  await page.keyboard.press('Escape');
  await expect(page.locator('#thinking-settings-trigger')).toBeFocused();
  await expect(page.locator('#composer')).toHaveValue('Keep /thinking as draft text');
  await expect(button(page, 'send-message')).toBeDisabled();
  await button(page, 'open-thinking-settings').click();
  await expect(page.locator('#modal [role=option]')).toHaveCount(0);
  await expect(page.locator('#modal [data-action=check-session-model]')).toBeFocused();
  const writes = requests.filter(r => r.method === 'PATCH').map(r => JSON.parse(r.body));
  assert.deepEqual(writes, [
    { modelRef: 'second-model-001', thinkingLevel: 'off', thinkingProfile: null },
    { modelRef: 'second-model-001', thinkingLevel: 'high', thinkingProfile: null },
  ]);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('narrow response settings retain native body scroll and allow the second model choice', async t => {
  const model = (modelRef: string | null) => ({
    modelRef,
    label: modelRef ? 'Second supported model with a long visible label' : 'Work model',
    provider: 'fixture',
    model: 'supported',
    thinkingLevels: ['off', 'high'],
    defaultThinkingLevel: 'off',
  });
  let selected: string | null = null;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/chat-capabilities')) return { json: { contractVersion: 5 } };
    if (r.path.endsWith('/chat-models'))
      return {
        json: {
          contractVersion: 1,
          checkedAt: new Date().toISOString(),
          defaultModel: model(null),
          models: [...Array.from({ length: 10 }, (_, index) => model(`other-model-0000-${index}`)), model('second-model-001')],
          availability: 'available',
        },
      };
    if (r.path.endsWith('/chat-options')) {
      if (r.method === 'PATCH') selected = JSON.parse(r.body).modelRef;
      return {
        json: {
          sessionId: 'session-1',
          modelRef: selected,
          model: model(selected),
          thinkingLevel: 'off',
          thinkingProfile: null,
          availability: 'available',
        },
      };
    }
  });
  await page.setViewportSize({ width: 360, height: 480 });
  await button(page, 'open-chat-settings').click();
  await expect(page.locator('#response-model-options')).toBeVisible();
  assert.equal((await page.locator('#modal').boundingBox())?.width, 225);
  const body = page.locator('#modal .modal-body');
  await expect.poll(() => body.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
  const box = await body.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + 3, box.y + box.height / 2);
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => body.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  const offset = await body.evaluate(node => node.scrollTop);
  await page.waitForTimeout(250);
  assert.ok((await body.evaluate(node => node.scrollTop)) >= offset);
  await page.locator('[data-action="choose-chat-setting"][data-option-value="second-model-001"]').click();
  await expect.poll(() => requests.filter(r => r.path.endsWith('/chat-options') && r.method === 'PATCH').length).toBe(1);
  await expect(page.locator('#modal')).toHaveCount(0);
  await expect(page.locator('#response-settings-trigger')).toContainText('Second supported model');
});
