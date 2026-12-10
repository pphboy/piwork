import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkGenerated, generatedChains } from './check-generated.mjs';

test('regeneration detects stale, missing, extra and interface-mismatched output without changing frozen evidence', t => {
  const root = mkdtempSync(join(tmpdir(), 'piwork-generated-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'output'));
  writeFileSync(join(root, 'frozen.json'), 'original artifact identity');
  const chain = { command: ['fixture-generator'], outputs: ['output'], expectedFiles: ['output/wire.ts'] };
  const generate = () => writeFileSync(join(root, 'output/wire.ts'), 'export interface Wire { id: string }\n');
  assert.deepEqual(checkGenerated(root, [chain], generate), ['output/wire.ts']);
  assert.deepEqual(checkGenerated(root, [chain], generate), []);
  writeFileSync(join(root, 'output/wire.ts'), 'export interface Wire { id: number }\n');
  assert.deepEqual(checkGenerated(root, [chain], generate), ['output/wire.ts']);
  writeFileSync(join(root, 'output/obsolete.ts'), 'stale');
  // Match protoc's overwrite-only behavior; the checker must not delete a file.
  assert.deepEqual(checkGenerated(root, [chain], generate), ['output/obsolete.ts']);
  assert.equal(readFileSync(join(root, 'output/obsolete.ts'), 'utf8'), 'stale');
  assert.deepEqual(checkGenerated(root, [chain], generate), ['output/obsolete.ts']);
  rmSync(join(root, 'output/obsolete.ts'));
  assert.deepEqual(checkGenerated(root, [chain], generate), []);
  assert.deepEqual(checkGenerated(root, [{ ...chain, expectedFiles: [...chain.expectedFiles, 'output/omitted.ts'] }], generate), ['output/omitted.ts']);
  assert.equal(readFileSync(join(root, 'frozen.json'), 'utf8'), 'original artifact identity');
  assert.throws(() => checkGenerated(root, [{ command: [], outputs: ['missing.ts'] }], () => {}), /omitted declared output/);
});

test('manifest preserves old history readers and excludes frozen prototype/release identities', () => {
  assert(generatedChains.history.outputs.includes('packages/work-store/src/legacy-schema.ts'));
  assert(generatedChains.history.outputs.includes('packages/work-store/src/schema-v5.ts'));
  assert(generatedChains.history.outputs.includes('packages/work-store/src/schema-v6.ts'));
  assert(generatedChains.history.outputs.includes('packages/work-store/src/schema-v7.ts'));
  assert(generatedChains.history.outputs.includes('packages/work-store/src/schema-v7-objects.ts'));
  assert(generatedChains.history.outputs.includes('internal/workhistory/schema-v7-objects.json'));
  assert(generatedChains.history.outputs.includes('packages/work-store/src/schema-v8.ts'));
  assert(generatedChains.history.outputs.includes('internal/workhistory/schema-v8-objects.json'));
  for (const chain of Object.values(generatedChains)) {
    assert(chain.sources.length > 0);
    assert(chain.outputs.every(path => !path.startsWith('openspec/') && !path.startsWith('deploy/')));
  }
});


test('ui chain rebuilds both embedded WebUI trees while production build stays desktop-only', () => {
  assert.deepEqual(generatedChains.ui.command, ['make', 'check-ui-assets']);
  assert.deepEqual(generatedChains.ui.outputs, ['internal/desktopassets/static', 'internal/consoleassets/static']);
  for (const source of ['apps/ui-shared', 'apps/console-webui/public', 'apps/console-webui/src', 'apps/console-webui/scripts', 'scripts/sync-console-assets.mjs']) {
    assert(generatedChains.ui.sources.includes(source), `ui chain must watch ${source}`);
  }
  const makeRules = source => {
    const rules = new Map();
    let rule = null;
    for (const line of source.split('\n')) {
      const declaration = line.match(/^([A-Za-z0-9_.-]+):(.*)$/);
      if (declaration) {
        rule = { prerequisites: declaration[2].trim().split(/\s+/).filter(Boolean), recipe: [] };
        rules.set(declaration[1], rule);
      } else if (rule && line.startsWith('\t')) rule.recipe.push(line.slice(1));
      else rule = null;
    }
    return rules;
  };
  const rules = makeRules(readFileSync(new URL('../Makefile', import.meta.url), 'utf8'));
  assert.deepEqual(rules.get('check-ui-assets').prerequisites, ['webui-assets', 'console-webui-assets']);
  const consoleRecipe = rules.get('console-webui-assets').recipe.join('\n');
  assert.match(consoleRecipe, /npm run clean -w @piwork\/console-webui/);
  assert.match(consoleRecipe, /npm run build -w @piwork\/console-webui/);
  // The drift check must not widen `make build`/`make test` to Console.
  assert.deepEqual(rules.get('build').prerequisites, ['harness-fixtures', 'webui-assets']);
  assert(!rules.get('webui-assets').recipe.join('\n').includes('console-webui'));
  assert(!rules.get('legacy-webui-fixtures').recipe.join('\n').includes('console-webui-assets'));
  assert(!rules.get('test').prerequisites.includes('check-ui-assets'));
});

test('one check compares both complete embedded UI trees and reports removed files', t => {
  const root = mkdtempSync(join(tmpdir(), 'piwork-ui-embed-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const chain = { command: ['fixture-ui-generator'], outputs: ['internal/desktopassets/static', 'internal/consoleassets/static'] };
  const write = (path, contents) => {
    mkdirSync(join(root, path.slice(0, path.lastIndexOf('/'))), { recursive: true });
    writeFileSync(join(root, path), contents);
  };
  // Mirrors copy-static + sync-*-assets: each tree is removed and rebuilt whole.
  const rebuild = () => {
    for (const tree of chain.outputs) rmSync(join(root, tree), { recursive: true, force: true });
    write('internal/desktopassets/static/public/piwork-logo.svg', '<svg id="desktop"/>\n');
    write('internal/desktopassets/static/browser/app.js', 'desktop app\n');
    write('internal/consoleassets/static/public/piwork-logo.svg', '<svg id="console"/>\n');
    write('internal/consoleassets/static/browser/app.js', 'console app\n');
  };
  rebuild();
  assert.deepEqual(checkGenerated(root, [chain], rebuild), []);
  write('internal/consoleassets/static/public/piwork-logo.svg', '<svg id="old"/>\n');
  assert.deepEqual(checkGenerated(root, [chain], rebuild), ['internal/consoleassets/static/public/piwork-logo.svg']);
  write('internal/desktopassets/static/browser/app.js', 'stale desktop app\n');
  assert.deepEqual(checkGenerated(root, [chain], rebuild), ['internal/desktopassets/static/browser/app.js']);
  // A leftover bitmap is only reported because the rebuild starts from a clean tree.
  write('internal/consoleassets/static/public/piwork-logo.png', 'old bitmap');
  assert.deepEqual(checkGenerated(root, [chain], rebuild), ['internal/consoleassets/static/public/piwork-logo.png']);
});

test('protocol inventory covers pinned outputs and rejects obsolete files without deleting them', t => {
  const root = mkdtempSync(join(tmpdir(), 'piwork-protocol-inventory-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const chain = generatedChains.protocol;
  const writeOutput = file => {
    const directory = file.slice(0, file.lastIndexOf('/'));
    mkdirSync(join(root, directory), { recursive: true });
    writeFileSync(join(root, file), 'synthetic pinned generated output\n');
  };
  const overwriteOnly = () => chain.expectedFiles.forEach(writeOutput);
  overwriteOnly();
  assert.deepEqual(checkGenerated(root, [chain], overwriteOnly), []);
  for (const stale of ['internal/rpc/agentv1/obsolete.pb.go', 'internal/rpc/servicesv1/obsolete_grpc.pb.go', 'packages/contracts/src/generated/obsolete.ts']) {
    writeOutput(stale);
    assert(checkGenerated(root, [chain], overwriteOnly).includes(stale));
    assert.equal(readFileSync(join(root, stale), 'utf8'), 'synthetic pinned generated output\n');
  }
});
