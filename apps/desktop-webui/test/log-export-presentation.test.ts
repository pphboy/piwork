import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../browser/app.js', import.meta.url), 'utf8');
const { catalog } = await import(new URL('../browser/i18n/catalog.js', import.meta.url).href);

test('admin account menu owns the single global Export logs entry', () => {
  const account = source.slice(source.indexOf('function syncAccountCommandMenu('), source.indexOf('\n}', source.indexOf('function syncAccountCommandMenu(')));
  assert.match(account, /if \(adapter\.state\.core\.role === 'admin'\)\s*items\.push\(\{ action: 'export-logs', label: t\('account\.exportLogs'\), icon: icon\('download'\) \}\)/);
  assert.equal(catalog.en['account.exportLogs'], 'Export logs');
  assert.equal((account.match(/["']export-logs["']/g) ?? []).length, 1);
});

test('log export panel reports real stages, gaps and original delivery controls', () => {
  const panel = source.slice(source.indexOf('case "log-export":'), source.indexOf('case "export":'));
  const keys = ['logs.collecting', 'logs.packing', 'logs.delivered', 'logs.ready', 'logs.unknown', 'logs.downloadAgain', 'logs.retrySame', 'logs.exportAgain', 'logs.gaps', 'logs.footnote'];
  for (const key of keys) assert.ok(panel.includes(`t('${key}')`) || panel.includes(`t('${key}',`), key);
  assert.equal(catalog.en['logs.collecting'], 'Collecting logs');
  assert.equal(catalog.en['logs.packing'], 'Creating archive');
  assert.equal(catalog.en['logs.unknown'], 'Export creation not confirmed');
  assert.match(catalog.en['logs.gaps'], /\{count\} gap\(s\) recorded/);
  assert.match(catalog.en['logs.footnote'], /does not cancel the Core task/);
});

test('log export actions never stop, apply or cancel another Work', () => {
  const start = source.indexOf('case "export-logs":');
  const end = source.indexOf('case \'export\':', start);
  const actions = source.slice(start, end);
  assert.equal((actions.match(/startLogExportWithFeedback\(\)/g) ?? []).length, 2);
  // Wiring guard only: behavioral identity and delivery contracts have direct module tests.
  const startWrapper = source.slice(source.indexOf('function startLogExportWithFeedback()'), source.indexOf('function syncExportFeedback()'));
  assert.equal((startWrapper.match(/adapter\.startLogExport\(\)/g) ?? []).length, 1);
  assert.match(startWrapper, /exportFeedback\.acceptLog\(adapter\.logExport\)/);
  assert.doesNotMatch(startWrapper, /lifecycle|stop-work|apply|cancelRun|ensureService/);
  assert.match(actions, /adapter\.deliverLogExport\(\)/);
  assert.match(actions, /adapter\.retryLogExportSameKey\(\)/);
  assert.doesNotMatch(actions, /lifecycle|stop-work|apply|cancelRun|ensureService/);
});
