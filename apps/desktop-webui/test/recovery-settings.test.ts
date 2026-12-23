import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { expect } from '@playwright/test';
import { openWorkSettings, setNarrowViewport } from './work-navigation.js';
import { fixture, button, brainCandidate, mtime1, type Reply, api } from './recovery-fixture.js';

for (const width of [1440, 360])
  test(`Brain package details open the original Apply and Request and recover focus at ${width}px`, t => brainOriginals(t, width));

async function brainOriginals(t: TestContext, width: number) {
  let packagePresent = true, workAccessible = true;
  const apply = {
    availability: 'available',
    operationId: 'operation-apply-original',
    state: 'failed',
    error: { code: 'WORK_OPERATION_FAILED', message: 'The prior active package was restored.' },
  };
  const { page, requests } = await fixture(t, r => {
    if (r.path === 'works/work-1' && !workAccessible) return { status: 403, json: { code: 'FORBIDDEN' } };
    if (r.path.endsWith('/configuration'))
      return {
        json: {
          desired: { skills: [], packages: packagePresent ? [{ name: 'piwork-brain', enabled: true }] : [], agentsMd: '', mcp: { servers: [] } },
          active: {},
          pendingApply: true,
          runtime: { state: 'ready' },
        },
      };
    if (r.path.endsWith('/packages'))
      return {
        json: {
          packages: packagePresent ? [{
            name: 'piwork-brain',
            pendingApply: true,
            runtime: { availability: 'available', loaded: true },
            candidate: { ...brainCandidate, apply },
          }] : [],
        },
      };
    if (r.path === 'operations/operation-apply-original')
      return {
        json: {
          operationId: 'operation-apply-original',
          workId: 'work-1',
          kind: 'apply-work-configuration',
          state: 'failed',
          error: apply.error,
        },
      };
    if (r.path.endsWith('/agent-requests/req-original'))
      return {
        json: {
          request: {
            requestId: 'req-original',
            goal: 'Verify the personal review export',
            source: { kind: 'chat' },
            state: 'needs_attention',
            disposition: 'live',
            evidenceIds: [],
            runIds: [],
            error: { code: 'PI_PACKAGE_CANDIDATE_CONFLICT', message: 'Apply failed' },
          },
          evidence: { items: [], nextCursor: null },
          runs: [],
        },
      };
  });
  if (width === 360) await setNarrowViewport(page, width, 620);
  else await page.setViewportSize({ width, height: 620 });
  await openWorkSettings(page);
  const packagesTab = page.locator('#settings-tab-packages');
  await packagesTab.click();
  await expect(page.locator('#app')).toContainText('Saved · Not applied · Loaded');
  await expect(page.locator('#app')).toContainText('Behavior not confirmed');
  await button(page, 'package-detail').click();
  await expect(page.locator('#modal')).toContainText('.pi/packages/piwork-brain/');
  const modal = page.locator('#modal');
  for (const text of [
    'Active selection at acceptance',
    'Enabled at acceptance · Still matches',
    'Saved selection at acceptance',
    'Changed since acceptance',
    'Verify the personal review export',
    'package:piwork-brain:review_probe',
    '{"mode":"review"}',
    'review-success',
    'export-present',
    'Published',
    'Apply failed',
    'operation-apply-original',
    'The prior active package was restored.',
  ])
    await expect(modal).toContainText(text);
  for (const privateField of ['artifactDigest', 'contextId', 'credentialRef', 'sha256:'])
    assert.equal((await modal.innerText()).includes(privateField), false);
  const originalApply = modal.locator('[data-action="operation"][data-id="operation-apply-original"]');
  await originalApply.scrollIntoViewIfNeeded();
  const readingPosition = () => modal.locator('.modal-body').evaluate(body => body.scrollTop);
  const scroll = await readingPosition();
  assert.ok(scroll > 0);
  await originalApply.click();
  const task = page.locator('#task-inspector');
  await expect(task).toBeVisible();
  await expect(modal).toHaveCount(0);
  if (width === 360) await expect(page.locator('.settings-page')).toBeHidden();
  else await expect(page.locator('.settings-page')).toBeVisible();
  const outcome = task.locator('.phase-track');
  await expect(outcome).toHaveText(/^Current phase:\s*failed$/i);
  await expect(task).toContainText(apply.error.message);
  await task.getByText('Technical details', { exact: true }).click();
  await expect(task.getByText('operation-apply-original', { exact: true })).toBeVisible();
  const applyReads = () => requests.filter(r => r.path === 'operations/operation-apply-original').map(r => r.method);
  assert.deepEqual(applyReads(), ['GET']);
  await task.locator('[data-action="check-operation"]').click();
  await expect.poll(applyReads).toEqual(['GET', 'GET']);
  await expect(outcome).toHaveText(/^Current phase:\s*failed$/i);
  await expect(task.locator('[data-action="pause-operation"], [data-action="resume-operation"]')).toHaveCount(0);
  if (width === 360) await page.keyboard.press('Escape');
  else await task.locator('[data-action="close-task-inspector"]').click();
  await expect(task).toHaveCount(0);
  await expect(originalApply).toBeFocused();
  await expect.poll(readingPosition).toBe(scroll);
  assert.deepEqual(applyReads(), ['GET', 'GET']);
  await modal.locator('[data-action="pi-request-detail"]').click();
  const request = page.locator('#request-inspector');
  await expect(request).toContainText('Verify the personal review export');
  await expect(modal).toHaveCount(0);
  await expect(button(page, 'back-pi-requests')).toHaveCount(0);
  await expect(request.locator('[data-action="cancel-pi-request"], [data-action="retry-pi-request"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(modal).toContainText('Verify the personal review export');
  await expect(modal.locator('[data-action="pi-request-detail"][data-id="req-original"]')).toBeFocused();
  assert.ok(requests.some(r => r.path.endsWith('/agent-requests/req-original') && r.method === 'GET'));
  assert.ok(!requests.some(r => r.path.endsWith('/agent-requests')));
  if (width === 1440) {
    await originalApply.click();
    await expect(task).toBeVisible();
    packagePresent = false;
    // The wide layout still permits the original Settings read while the task is open.
    await button(page, 'refresh-config').click();
    await expect(button(page, 'package-detail')).toHaveCount(0);
    await task.locator('[data-action="close-task-inspector"]').click();
    await expect(modal).toHaveCount(0);
    await expect(task).toHaveCount(0);
    await expect(packagesTab).toBeFocused();
  } else {
    await originalApply.click();
    await expect(task).toBeVisible();
    workAccessible = false;
    assert.equal(await api(page, "await adapter.refreshWorkStatus('work-1').catch(() => undefined); return adapter.getWork('work-1')?.accessRevoked;"), true);
    await expect(task).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    await expect(task).toHaveCount(0);
  }
  assert.deepEqual(applyReads(), ['GET', 'GET']);
  assert.equal(requests.filter(r => r.path.endsWith('/apply')).length, 0);
  assert.equal(requests.filter(r => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method)).length, 0);
}

test('Brain details distinguish no Apply, observation failure and loaded behavior failure, retaining last confirmed details', async t => {
  let fail = false,
    candidate = { ...brainCandidate } as Record<string, any>;
  const { page, requests } = await fixture(t, r => {
    if (r.path.endsWith('/configuration'))
      return {
        json: {
          desired: { skills: [], packages: [{ name: 'piwork-brain', enabled: true }], agentsMd: '', mcp: { servers: [] } },
          active: {},
          pendingApply: true,
          runtime: { state: 'ready' },
        },
      };
    if (r.path.endsWith('/packages'))
      return fail
        ? { status: 503, json: { message: 'Package state unavailable' } }
        : {
            json: {
              packages: [
                { name: 'piwork-brain', pendingApply: true, runtime: { availability: 'available', loaded: true }, candidate },
              ],
            },
          };
  });
  await openWorkSettings(page);
  await page.locator('[data-action="settings-section"][data-tab="Pi Packages"]').click();
  await button(page, 'package-detail').click();
  const modal = page.locator('#modal');
  await expect(modal).toContainText('No matching Apply');
  fail = true;
  await button(page, 'refresh-package-detail').click();
  await expect(modal).toContainText('Package observation unavailable. Last confirmed details');
  await expect(modal).toContainText('Verify the personal review export');
  fail = false;
  candidate = { ...brainCandidate, adoption: 'unavailable', apply: { availability: 'unavailable' } };
  await button(page, 'refresh-package-detail').click();
  await expect(modal).toContainText('Apply observation unavailable');
  await expect(modal).toContainText('Behavior observation unavailable');
  await expect(modal).not.toContainText('Package observation unavailable. Last confirmed details');
  await expect(modal).not.toContainText('No matching Apply');
  candidate = {
    ...brainCandidate,
    active: true,
    adoption: 'failed',
    apply: { availability: 'available', operationId: 'operation-apply-original', state: 'succeeded' },
  };
  await button(page, 'refresh-package-detail').click();
  await expect(modal).toContainText('Apply succeeded');
  await expect(modal).toContainText('Behavior checks failed');
  await expect(modal).not.toContainText('Apply failed');
  assert.equal(requests.filter(r => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method)).length, 0);
});

for (const scenario of ['dirty-discard', 'read-error-retry'])
  test(`B brain source ${scenario} commits its own new file path before leaving Settings`, async t => {
    const source = '/.pi/packages/piwork-brain/brain.md',
      href = '/_desktop/files/works/work-1/files' + source;
    let fail = scenario === 'read-error-retry';
    const desired = { skills: [], packages: [{ name: 'piwork-brain', enabled: true }], agentsMd: 'original instructions' };
    const { page, requests } = await fixture(t, r => {
      if (r.path === 'works/work-1/configuration') return { json: { desired, active: desired, pendingApply: false } };
      if (r.path === 'works/work-1/packages') return { json: { packages: [{ name: 'piwork-brain' }] } };
      if (r.method === 'PROPFIND')
        return {
          status: 207,
          body: `<d:multistatus xmlns:d="DAV:"><d:response><d:href>${href}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>11</d:getcontentlength><d:getlastmodified>${mtime1}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`,
        };
      if (r.method === 'GET' && r.path === href)
        return fail
          ? { status: 503, json: { message: 'Source temporarily unavailable' } }
          : { body: 'brain source', headers: { 'Last-Modified': mtime1 } };
    });
    await openWorkSettings(page);
    if (scenario === 'dirty-discard') {
      await page.locator('[data-tab="AGENTS.md"]').click();
      await page.locator('#agents-editor').fill('keep until I discard');
    }
    await page.locator('[data-tab="Pi Packages"]').click();
    await page.locator('[data-action="package-detail"][data-id="piwork-brain"]').click();
    await button(page, 'open-source').click();
    if (scenario === 'dirty-discard') {
      await expect(page.locator('#modal')).toContainText('Save configuration changes?');
      await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
      await expect(page.locator('#modal')).toContainText('Editable source:');
      assert.equal(requests.filter(r => r.path === href && r.method === 'GET').length, 0);
      await button(page, 'open-source').click();
      await button(page, 'dirty-config-discard').click();
    } else {
      await expect(page.locator('.file-target-toolbar')).toContainText('brain.md');
      await expect(page.locator('.main-panel')).toContainText('503');
      fail = false;
      await page.locator('[data-action="retry-file-preview"]').click();
    }
    await expect(page.locator('#modal')).toHaveCount(0);
    await expect(page.locator('#file-editor')).toHaveValue('brain source');
    assert.equal(new URL(page.url()).hash, '#/work/work-1/files/%2F.pi%2Fpackages%2Fpiwork-brain%2Fbrain.md');
    assert.equal(requests.filter(r => r.method === 'PUT' || r.path.endsWith('/apply')).length, 0);
  });

test('R7 catalog errors recover independently, reject malformed arrays, accept empty and preserve drafts/readiness', async t => {
  let skillReply: Reply | undefined, packageReply: Reply | undefined;
  const { page } = await fixture(t, r => (r.path === 'skills' ? skillReply : r.path === 'packages' ? packageReply : undefined));
  await openWorkSettings(page);
  await page.locator('[data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').fill('dirty instructions');
  skillReply = { status: 503, json: { message: 'skills offline' } };
  await api(page, `adapter.state.scenario='env-not-ready'; return adapter.checkCatalog();`);
  // Cached feedback is a localizable message identity; its raw server text and
  // catalog key both remain inspectable across the browser boundary.
  const feedbackText = (value: any): string => (typeof value === 'string' ? value : value?.raw || value?.key || '');
  let facts = await api(page, `return {catalog:adapter.catalog,scenario:adapter.state.scenario,skills:adapter.getSkills()};`);
  assert.match(feedbackText(facts.catalog.skills.error), /skills offline/);
  assert.equal(feedbackText(facts.catalog.packages.error), '');
  assert.equal(facts.scenario, 'env-not-ready');
  assert.equal(facts.skills.length, 2);
  await page.locator('[data-tab="Skills"]').click();
  await expect(page.locator('[data-action="open-add-skill"]').first()).toBeVisible();
  skillReply = { json: {} };
  await api(page, `return adapter.checkCatalog();`);
  assert.match(feedbackText(await api(page, `return adapter.catalog.skills.error;`)), /incomplete/i);
  skillReply = { json: { skills: [{ name: 'saved' }, { name: 'new' }] } };
  packageReply = { json: { packages: 'bad' } };
  await button(page, 'check-catalog').click();
  await expect(page.locator('[data-action="open-add-skill"]').first()).toBeVisible();
  assert.equal(feedbackText(await api(page, `return adapter.catalog.skills.error;`)), '');
  assert.match(feedbackText(await api(page, `return adapter.catalog.packages.error;`)), /incomplete/i);
  await page.locator('[data-tab="AGENTS.md"]').click();
  await expect(page.locator('#agents-editor')).toHaveValue('dirty instructions');
  packageReply = { json: { packages: [] } };
  skillReply = { json: { skills: [] } };
  await api(page, `return adapter.checkCatalog();`);
  facts = await api(page, `return {catalog:adapter.catalog,scenario:adapter.state.scenario,packages:adapter.getPackages()};`);
  assert.equal(facts.catalog.skills.error, '');
  assert.equal(facts.catalog.packages.error, '');
  assert.equal(facts.scenario, 'env-not-ready');
  assert.deepEqual(facts.packages, []);
  await api(
    page,
    `adapter.acceptSession({state:'authenticated',generation:1,csrf:'local-session-csrf',coreUrl:'http://core.test',user:{account:'owner',role:'user'}});`,
  );
  assert.equal(await api(page, `return adapter.state.scenario;`), 'env-not-ready');
  await api(page, `adapter.state.scenario='core-offline'; return adapter.checkCatalog();`);
  assert.equal(await api(page, `return adapter.state.scenario;`), 'core-offline');
});

test('B native beforeunload Settings positive control cancels without saving', async t => {
  const { page, requests } = await fixture(t, () => undefined);
  await openWorkSettings(page);
  await page.locator('[data-tab="AGENTS.md"]').click();
  await page.locator('#agents-editor').click();
  await page.locator('#agents-editor').fill('unsaved Settings positive control');
  const dialog = page.waitForEvent('dialog', { timeout: 10000 });
  const navigation = page.evaluate(() => location.reload());
  const confirmation = await dialog;
  assert.equal(confirmation.type(), 'beforeunload');
  await confirmation.dismiss();
  await navigation;
  await expect(page.locator('#agents-editor')).toHaveValue('unsaved Settings positive control');
  assert.equal(
    requests.filter(r => (r.method === 'PUT' || r.method === 'POST') && !r.path.endsWith('/configuration/editor/read')).length,
    0,
  );
});
