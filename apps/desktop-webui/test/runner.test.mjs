import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runSelection, selectTests } from '../scripts/run-tests.mjs';

test('Desktop unit selection excludes browser files and overlapping scopes run once', () => {
  const browser = selectTests('browser');
  const unit = selectTests('unit');
  for (const file of unit) {
    const source = file.replace(/^dist\//, '').replace(/\.test\.js$/, '.test.ts');
    assert.doesNotMatch(
      readFileSync(new URL('../' + source, import.meta.url), 'utf8'),
      /from ['"](?:@playwright\/test|playwright|\.\/(?:feedback|recovery)-fixture\.js)['"]/,
      source,
    );
    assert.ok(!browser.includes(file));
  }
  assert.deepEqual(selectTests('browser', ['settings', 'a1-core-defaults']), selectTests('browser', ['settings']));
  assert.throws(() => selectTests('browser', ['settings', 'missing']), /Unknown browser scope/);
  assert.throws(() => runSelection([], () => true), /No tests/);
});

test('a missing Files route blocks only Files and a retry checks just that route', () => {
  const settings = selectTests('browser', ['feedback-settings']);
  const files = selectTests('browser', ['recovery-files', 'workspace-files-v6']);
  const independent = selectTests('browser', ['feedback-controls', 'v6-controls']);
  const calls = [], errors = [];
  const result = runSelection(
    [...settings, ...files, ...independent],
    (group, route, failed) => {
      if (!route) assert.deepEqual(failed, ['Files']);
      calls.push(route ?? group);
      return route !== 'Files';
    },
    message => errors.push(message),
  );
  assert.equal(result, false);
  assert.deepEqual(calls, ['Work', 'Settings', 'Files', 'Services', 'Works', [...settings, ...independent]]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Files/);
  for (const file of files) assert.ok(errors[0].includes(file));
  assert.doesNotMatch(errors[0], /settings|controls/);

  const retried = [];
  assert.equal(runSelection(files, (group, route) => {
    retried.push(route ?? group);
    return true;
  }), true);
  assert.deepEqual(retried, ['Work', 'Files', files]);
});

test('a missing Work blocks its branches once while independent Core settings still run', () => {
  const files = selectTests('browser', ['settings', 'files', 'chat']);
  const calls = [], errors = [];
  const result = runSelection(files, (group, route) => {
    calls.push(route ?? group);
    return route !== 'Work';
  }, message => errors.push(message));
  assert.equal(result, false);
  assert.equal(errors.length, 1);
  assert.deepEqual(calls, ['Work', selectTests('browser', ['a1-core-defaults', 'a1-model-dialog-browser', 'onboarding', 'skill-tree-focus'])]);
});
