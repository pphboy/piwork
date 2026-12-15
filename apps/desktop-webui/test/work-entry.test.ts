import test from 'node:test';
import { expect } from '@playwright/test';
import { fixture } from './feedback-fixture.js';
import { backToWorks, openSharedChat, openWorkSettings, openWorkTab } from './work-navigation.js';

test('Work', async t => {
  const { page } = await fixture(t, () => undefined, false, false);
  await expect(page.locator('.work-header')).toBeVisible();
});

test('Files', async t => {
  const { page } = await fixture(t, () => undefined);
  await openWorkTab(page, 'Files');
  await expect(page.locator('.files-toolbar')).toBeVisible();
});

test('Chat', async t => {
  const { page } = await fixture(t, () => undefined);
  await openSharedChat(page);
});

test('Services', async t => {
  const { page } = await fixture(t, () => undefined);
  await openWorkTab(page, 'Services');
  await expect(page.locator('#desktop-sidebar [data-action="tab-Services"]')).toHaveClass(/active/);
});

test('Settings', async t => {
  const { page } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await expect(page.locator('[data-action="settings-section"][data-tab="AGENTS.md"]')).toBeVisible();
});

test('Works', async t => {
  const { page } = await fixture(t, () => undefined);
  await backToWorks(page);
  await expect(page.locator('.works-page')).toBeVisible();
});
