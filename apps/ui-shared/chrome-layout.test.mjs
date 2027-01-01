import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const desktop = readFileSync(new URL('../desktop-webui/public/style.css', import.meta.url), 'utf8');
const directory = readFileSync(new URL('../desktop-webui/public/works-directory.css', import.meta.url), 'utf8');
const shell = readFileSync(new URL('../desktop-webui/public/app-shell.css', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../desktop-webui/src/app.ts', import.meta.url), 'utf8');

test('shared chrome tokens remain available to Console, setup and standalone Service', () => {
  assert.match(tokens, /--chrome-height:\s*52px;/);
  assert.match(tokens, /--chrome-narrow-height:\s*88px;/);
  assert.match(tokens, /--service-toolbar-height:\s*39px;/);
});

test('A1 shell, Work toolbar and directory own compact geometry', () => {
  assert.match(shell, /\.desktop-shell\.is-expanded \.desktop-sidebar\s*\{[^}]*width:\s*232px;/);
  assert.match(shell, /\.desktop-canvas\s*\{[^}]*flex:\s*1;[^}]*min-width:\s*0;/);
  const a1 = desktop.slice(desktop.indexOf('/* One Work toolbar:'));
  assert.match(a1, /\.work-header:has\(> \.work-tabs\)\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*nowrap;[^}]*height:\s*44px;[^}]*overflow-x:\s*auto;/);
  assert.doesNotMatch(a1, /\.work-header:has\(> \.work-tabs\)\s*\{\s*height:\s*48px;\s*min-height:\s*48px;/);
  assert.match(directory, /\.work-row\s*\{\s*min-height:\s*44px;\s*border-bottom:\s*1px solid var\(--border\);/);
  assert.match(directory, /\.work-row-id code\s*\{[^}]*text-overflow:\s*ellipsis;[^}]*font-family:\s*ui-monospace/);
  assert.match(directory, /:is\(\.work-table-head, \.work-row\)\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)[^;]+var\(--row-actions\);/);
});

test('Work navigation uses shared control-size glyphs with flexible icon slot', () => {
  assert.match(desktop, /\.work-header > \.work-tabs \.tab\s*\{[^}]*gap:\s*6px;/);
  const tabIcon = desktop.match(/\.work-header > \.work-tabs \.tab > svg\s*\{[^}]*\}/)?.[0];
  assert.ok(tabIcon);
  assert.match(tabIcon, /flex:\s*none;/);
  assert.doesNotMatch(tabIcon, /(?:^|[;{\s])(?:width|height):/);
  assert.match(appSource, /icon\(`nav-\$\{value\.toLowerCase\(\)\}`, ICON\.control\)/);
});
