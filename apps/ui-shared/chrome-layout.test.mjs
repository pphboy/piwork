import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const desktop = readFileSync(new URL('../desktop-webui/public/style.css', import.meta.url), 'utf8');
const directory = readFileSync(new URL('../desktop-webui/public/workspace-directory.css', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../desktop-webui/src/app.ts', import.meta.url), 'utf8');

test('V14 chrome tokens share 52/88px identity headers and 39px secondary rows', () => {
  assert.match(tokens, /--chrome-height:\s*52px;/);
  assert.match(tokens, /--chrome-narrow-height:\s*88px;/);
  assert.match(tokens, /--service-toolbar-height:\s*39px;/);
});

test('V14 narrow Work grid allocates 48 plus 39 pixels and Works keeps one 44px band', () => {
  const compact = desktop.slice(desktop.indexOf('/* V14 compact chrome:'));
  assert.equal((compact.match(/grid-template-rows: 48px 39px;/g) || []).length, 1);
  assert.match(compact, /\.work-header:has\(> \.work-tabs\) \{\s*height: var\(--chrome-narrow-height\);\s*grid-template-columns: minmax\(0, 1fr\) auto;\s*grid-template-rows: 48px 39px;\s*gap: 0;\s*padding: 0 10px;/);
  assert.match(desktop, /\.work-header\s*\{[^}]*border-bottom: 1px solid var\(--border\);/);
  // Works folded its navigation into one identity band instead of a second 39px row.
  assert.match(directory, /#app \.topbar-works \{\s*height: 44px;\s*min-height: 44px;\s*display: flex;/);
  assert.match(directory, /#app \.topbar-works \.topbar-inner \{[^}]*align-items: center;[^}]*height: 100%;/);
});

test('V14 Work navigation keeps six-pixel label spacing and defers icon size to the 16px tier', () => {
  assert.match(desktop, /\.work-header > \.work-tabs \.tab\s*\{[^}]*padding: 0 13px;[^}]*gap: 6px;/);
  const tabIcon = desktop.match(/\.work-header > \.work-tabs \.tab > svg \{[^}]*\}/)?.[0];
  assert.ok(tabIcon, 'Work tab icon has one sizing owner');
  assert.match(tabIcon, /flex:\s*none;/);
  assert.doesNotMatch(tabIcon, /(?:^|[;{\s])(?:width|height):/, 'CSS must not pin a stray pixel size on tab icons');
  assert.match(desktop, /\.work-header > \.work-tabs \.tab \{ padding-inline: 10px; \}/);
  // Production picks the control tier, so a shared 16px glyph fills the slot.
  assert.match(appSource, /icon\(`nav-\$\{value\.toLowerCase\(\)\}`, ICON\.control\)/);
});
