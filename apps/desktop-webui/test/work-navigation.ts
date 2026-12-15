import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

type Route = 'Files' | 'Services' | 'Settings' | 'Chat' | 'Works';

// Only mixed suites need case-level gating. The runner already failed the
// prerequisite and reports the blocked cases through TAP.
const blocked = new Set(process.env.PIWORK_TEST_BLOCKED_NAVIGATION?.split(','));
export function requiresNavigation(...routes: (Route | false)[]) {
  const missing = routes.find(route => route && (blocked.has('Work') || blocked.has(route)));
  return { skip: missing ? 'Blocked by ' + (blocked.has('Work') ? 'Work' : missing) + ' navigation' : false };
}

export async function setNarrowViewport(page: Page, width: number, height: number) {
  await page.evaluate(() => {
    const media = matchMedia('(max-width: 760px)');
    document.documentElement.dataset.testNarrowReady = String(media.matches);
    media.addEventListener(
      'change',
      event => {
        document.documentElement.dataset.testNarrowReady = String(event.matches);
      },
      { once: true },
    );
  });
  await page.setViewportSize({ width, height });
  await expect(page.locator('html')).toHaveAttribute('data-test-narrow-ready', 'true');
  await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
}
export async function openSidebar(page: Page) {
  if ((await page.locator('#desktop-sidebar').getAttribute('inert')) !== null) {
    await page.locator('#desktop-canvas [data-shell-toggle]').click();
    await expect(page.locator('#desktop-sidebar')).not.toHaveAttribute('inert', '');
  }
}
export async function closeSidebarOnNarrow(page: Page) {
  if ((page.viewportSize()?.width ?? 1440) < 900 && (await page.locator('#desktop-sidebar').getAttribute('inert')) === null) {
    await page.locator('#desktop-sidebar [data-shell-toggle]').click();
    await expect(page.locator('#desktop-sidebar')).toHaveAttribute('inert', '');
  }
}
export async function openSharedChat(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLElement>('.desktop-canvas');
        const layout = document.querySelector<HTMLElement>('.work-layout');
        return !!canvas && !!layout && layout.classList.contains('canvas-narrow') === canvas.clientWidth < 900;
      }),
    )
    .toBe(true);
  const composer = page.locator('#composer:visible');
  const toggle = page.locator('[data-action="toggle-workspace-chat"]:visible:not([disabled])').first();
  await expect(composer.or(toggle).first()).toBeVisible();
  if (!(await composer.isVisible())) await toggle.click();
  await expect(page.locator('#composer')).toBeVisible();
}
export async function openWorkSettings(page: Page) {
  await page.locator('.work-header [data-action="work-menu"][data-menu-scope="work-header"]').click();
  await page.locator('[role="menu"][data-menu-scope="work-header"] [data-action="settings"]').click();
}

export async function openWorkTab(page: Page, tab: 'Files' | 'Services') {
  await openSidebar(page);
  await page.locator('#desktop-sidebar [data-action="tab-' + tab + '"]').click();
  await closeSidebarOnNarrow(page);
}

export async function backToWorks(page: Page) {
  const back = page.locator('[data-action="back-works"]:visible').first();
  if (await back.isVisible()) await back.click();
  else {
    await openSidebar(page);
    await page.locator('#desktop-sidebar-slot a[href="#/works"]').click();
  }
  await closeSidebarOnNarrow(page);
}
