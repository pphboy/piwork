import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ICON_SIZE, iconStrokeWidth, pendingDots, sharedIcon } from './feedback-primitives.js';

const allIconNames = [
  'admin-overview', 'admin-users', 'admin-setup', 'admin-models',
  'refresh', 'work', 'view-list', 'view-grid', 'open-work',
  'nav-services', 'nav-files', 'nav-chat',
  'composer-attachment', 'composer-expand', 'composer-collapse',
  'close', 'choice-check',
];

test('three tier constants and the stroke inverse are the single contract', () => {
  assert.deepEqual({ ...ICON_SIZE }, { inline: 14, control: 16, display: 20 });
  assert.equal(Object.isFrozen(ICON_SIZE), true);
  assert.equal(iconStrokeWidth(24), 1.45);
  for (const size of Object.values(ICON_SIZE)) assert.equal(iconStrokeWidth(size), 1.45 * 24 / size);
});

test('shared glyphs honour every requested size, including refresh and navigation', () => {
  for (const size of [13, 14, 16, 20]) {
    for (const name of allIconNames) {
      assert.match(sharedIcon(name, size), new RegExp(`width="${size}" height="${size}"`), `${name} at ${size}`);
    }
  }
  assert.match(sharedIcon('refresh', 13), /width="13" height="13"/);
  assert.match(sharedIcon('refresh', 15), /width="15" height="15"/);
  assert.match(sharedIcon('nav-files', 14), /width="14" height="14"/);
  assert.match(sharedIcon('nav-chat', 20), /width="20" height="20"/);
  assert.match(sharedIcon('work'), /width="16" height="16"/);
});

test('every rendered glyph uses the same viewBox and stroke geometry', () => {
  for (const size of Object.values(ICON_SIZE)) {
    for (const name of allIconNames) {
      const svg = sharedIcon(name, size);
      assert.match(svg, /viewBox="0 0 24 24"/, name);
      assert.match(svg, /fill="none"/, name);
      assert.match(svg, /stroke="currentColor"/, name);
      assert.match(svg, /stroke-linecap="round"/, name);
      assert.match(svg, /stroke-linejoin="round"/, name);
      assert.match(svg, /aria-hidden="true"/, name);
      assert.doesNotMatch(svg, /stroke-width="(?:1\.65|1\.7|1\.75)"/, name);
    }
  }
});

test('rendered stroke stays about 1.45px at every tier', () => {
  for (const size of [ICON_SIZE.inline, ICON_SIZE.control, ICON_SIZE.display]) {
    const stroke = Number(sharedIcon('work', size).match(/stroke-width="([^"]+)"/)[1]);
    assert.equal(stroke, iconStrokeWidth(size));
    assert.ok(Math.abs(stroke * size / 24 - 1.45) < 1e-9, `${size}px renders a constant stroke`);
  }
});

test('feature-local drawings keep their shapes on the shared renderer', () => {
  const arrow = '<path d="m10 5-7 7 7 7M3 12h18"/>';
  const local = sharedIcon('arrow-left', 16, arrow, 'folder-open');
  assert.match(local, /class="icon shared-icon icon-arrow-left folder-open"/);
  assert.match(local, new RegExp(arrow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(local, /viewBox="0 0 24 24"/);
  assert.equal(sharedIcon('arrow-left'), undefined);
  assert.equal(sharedIcon('__proto__'), undefined);
  assert.equal(sharedIcon('constructor'), undefined);
  assert.equal(sharedIcon('external'), undefined);
  assert.equal(sharedIcon('play'), undefined);
  assert.match(sharedIcon('close', 16, '<path d="M0 0"/>'), /m6 6 12 12/, 'shared semantics win over a fallback');
});

test('Shared semantics remain distinct for Work, list, grid and open', () => {
  assert.notEqual(sharedIcon('work'), sharedIcon('view-grid'));
  assert.notEqual(sharedIcon('view-list'), sharedIcon('view-grid'));
  assert.notEqual(sharedIcon('open-work'), sharedIcon('refresh'));
  for (const name of ['work', 'view-list', 'view-grid']) assert.match(sharedIcon(name, 16), /aria-hidden="true"/);
});

test('fixed pending markup is decorative and contains exactly three dots', () => {
  assert.match(pendingDots(), /aria-hidden="true"/);
  assert.equal((pendingDots().match(/<i>/g) || []).length, 3);
});

test('Administration aliases use the requested size and the shared stroke', () => {
  for (const name of ['admin-overview', 'admin-users', 'admin-setup', 'admin-models']) {
    for (const size of [14, 16, 20]) {
      const svg = sharedIcon(name, size);
      assert.match(svg, new RegExp(`width="${size}" height="${size}"`));
      assert.match(svg, /stroke="currentColor"/);
      assert.match(svg, /aria-hidden="true"/);
      assert.doesNotMatch(svg, /stroke-width="(?:1\.65|1\.7|1\.75)"/);
    }
  }
  assert.equal(sharedIcon('users'), undefined);
  assert.equal(sharedIcon('settings'), undefined);
});

test('Desktop renderer tier aliases match the shared contract', () => {
  const source = readFileSync(new URL('../desktop-webui/src/app.ts', import.meta.url), 'utf8');
  const tiers = source.match(/const ICON = Object\.freeze\(\{ inline: (\d+), control: (\d+), display: (\d+) \} as const\);/);
  assert.ok(tiers, 'Desktop keeps one explicit tier alias for extracted renderer fixtures');
  assert.deepEqual({ inline: Number(tiers[1]), control: Number(tiers[2]), display: Number(tiers[3]) }, { ...ICON_SIZE });
});
