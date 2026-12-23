import assert from 'node:assert/strict';
import test from 'node:test';
import { expect, type Locator } from '@playwright/test';
import { fixture } from './feedback-fixture.js';
import { openSharedChat } from './work-navigation.js';

async function checkHeader(panel: Locator, closeName: string) {
  const header = panel.locator(':scope > header');
  const close = header.getByRole('button', { name: closeName, exact: true });
  await expect(close).toBeVisible();
  await expect(panel.getByRole('button', { name: closeName, exact: true })).toHaveCount(1);
  const [bar, hit] = await Promise.all([header.boundingBox(), close.boundingBox()]);
  assert.ok(bar && hit);
  assert.equal(bar.height, 44, 'single-line inspector header height');
  assert.ok(hit.width >= 44 && hit.height >= 44, `close hit box: ${hit.width}×${hit.height}`);
  assert.ok(hit.x >= bar.x && hit.x + hit.width <= bar.x + bar.width);
  assert.ok(hit.y >= bar.y && hit.y + hit.height <= bar.y + bar.height);
  await expect(panel.locator(':scope > footer')).toHaveCount(0);
  return { header, close };
}

for (const width of [1440, 360]) {
  test(`production Work information and Requests use compact inspector chrome at ${width}px`, async t => {
    const requests = Array.from({ length: 24 }, (_, index) => ({
      requestId: `request-${index}`,
      goal: `Review item ${index + 1}`,
      state: 'completed',
      source: { kind: 'chat' },
      updatedAt: '2026-12-09T07:19:11Z',
      disposition: 'live',
    }));
    const { page } = await fixture(t, r => r.path.endsWith('/agent-requests')
      ? { json: { items: requests, nextCursor: null } }
      : undefined);
    await page.setViewportSize({ width, height: 540 });

    const menu = page.locator('[data-work-command="header"] [data-action="work-menu"]');
    await menu.click();
    await page.getByRole('menuitem', { name: 'Work information', exact: true }).click();
    const information = page.getByRole('region', { name: 'Work information', exact: true });
    const infoChrome = await checkHeader(information, 'Close dialog');
    const actions = information.locator('.work-info-actions');
    const history = actions.locator('[data-action="work-history"]');
    await expect(history).toBeVisible();
    const [actionRow, action] = await Promise.all([actions.boundingBox(), history.boundingBox()]);
    assert.ok(actionRow && action && action.width < actionRow.width, 'actions are not forced to fill the row');
    await infoChrome.close.press('Enter');
    await expect(information).toHaveCount(0);
    await expect(menu).toBeFocused();

    await openSharedChat(page);
    const agentMenu = page.locator('#workspace-chat [data-action="agent-menu"]');
    await agentMenu.click();
    await page.getByRole('menuitem', { name: 'Agent requests', exact: true }).click();
    const panel = page.locator('#request-inspector');
    await expect(panel.getByRole('button', { name: /Review item 24/ })).toBeVisible();
    const { header, close } = await checkHeader(panel, 'Close Agent requests');
    const body = panel.locator('.work-inspector-body');
    const before = await header.boundingBox();
    await body.evaluate(el => {
      el.scrollTop = el.scrollHeight;
    });
    assert.ok(await body.evaluate(el => el.scrollTop) > 0, 'body scrolls independently');
    assert.deepEqual(await header.boundingBox(), before, 'body scrolling does not move the heading');

    if (width === 360) {
      // Production translations fit. Stress the same live header with a synthetic long translation.
      await header.getByRole('heading').evaluate(el => {
        el.textContent = 'RequestDetails'.repeat(12);
      });
      const [bar, hit] = await Promise.all([header.boundingBox(), close.boundingBox()]);
      assert.ok(bar && hit && bar.height > 44, 'long title wraps instead of clipping');
      assert.equal(await header.evaluate(el => el.scrollWidth), await header.evaluate(el => el.clientWidth));
      assert.ok(hit.width >= 44 && hit.height >= 44 && hit.x + hit.width <= width);
    }
    await close.click();
    await expect(panel).toHaveCount(0);
    await expect(agentMenu).toBeFocused();
  });
}
