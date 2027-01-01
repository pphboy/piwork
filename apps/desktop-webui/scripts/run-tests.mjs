import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const groups = {
  settings: ['a1-core-defaults', 'a1-model-dialog-browser', 'a1-work-autosave', 'onboarding', 'feedback-settings', 'recovery-settings', 'skill-tree-focus'],
  navigation: ['work-entry', 'a1-command-integration', 'a1-core-authority', 'a1-directory', 'a1-shared-rail', 'a1-shell', 'a1-work-canvas', 'feedback-navigation', 'final-acceptance', 'recovery-workspace'],
  controls: ['v6-controls', 'operations-v6', 'pending-dots', 'feedback-controls', 'shared-inspector-geometry'],
  works: ['works-chrome', 'work-read-alert', 'feedback-lifecycle', 'feedback-operations', 'feedback-works', 'recovery-works'],
  files: ['workspace-files-v6', 'feedback-files', 'recovery-files', 'recovery-drop'],
  chat: ['feedback-chat', 'feedback-composer', 'feedback-images', 'feedback-sessions', 'feedback-history', 'recovery-chat', 'recovery-history', 'recovery-composer', 'recovery-thinking'],
  services: ['feedback-services', 'recovery-services', 'recovery-requests'],
  transfers: ['export-presentation', 'feedback-export', 'feedback-log-export', 'recovery-import'],
  shell: ['browser', 'brand-embedding', 'language-switch', 'preferences', 'local-auth', 'native-auth', 'feedback-shell'],
};

// Select from current sources only. Old JS left by an incremental compile
// cannot silently rejoin a suite after the corresponding test was removed.
export function selectTests(kind, scopes = []) {
  const sources = readdirSync(join(root, 'test'), { recursive: true })
    .filter(file => /\.test\.(ts|mjs)$/.test(file)).sort();
  const files = new Map(sources.map(file => [file.replace(/\.test\.(ts|mjs)$/, ''),
    file.endsWith('.ts') ? 'dist/test/' + file.slice(0, -2) + 'js' : 'test/' + file]));
  const browser = Object.values(groups).flat();
  if (new Set(browser).size !== browser.length || sources.length !== files.size)
    throw new Error('Duplicate Desktop test entry');
  for (const name of browser) if (!files.has(name)) throw new Error('Missing browser test: ' + name);
  if (kind === 'unit' && !scopes.length)
    return [...files].filter(([name]) => !browser.includes(name)).map(([, file]) => file);
  if (kind !== 'browser') throw new Error('Expected unit or browser [scope ...]');
  const names = scopes.length ? scopes.flatMap(scope => {
    if (Object.hasOwn(groups, scope)) return groups[scope];
    if (browser.includes(scope)) return [scope];
    throw new Error('Unknown browser scope "' + scope + '". Choose ' + Object.keys(groups).join(', '));
  }) : browser;
  return [...new Set(names)].map(name => files.get(name));
}

const compiled = name => 'dist/test/' + name + '.test.js';
const entry = compiled('work-entry');
// A feature probe checks only its own route. Direct-page suites and independent
// Core settings do not require navigation through a Work.
const routes = {
  Settings: ['a1-work-autosave', 'feedback-settings', 'recovery-settings'],
  Files: groups.files,
  Services: groups.services,
  Chat: [...groups.chat, 'shared-inspector-geometry'],
  Works: ['feedback-lifecycle', 'feedback-operations', 'feedback-works', 'recovery-works'],
};
// These files also exercise a route outside their primary feature. Keep
// running the file on failure; requiresNavigation gates the affected cases.
const mixed = {
  Files: ['a1-shared-rail', 'browser', 'feedback-navigation', 'feedback-controls', 'final-acceptance',
    'recovery-workspace', 'recovery-services'],
  Services: ['a1-shared-rail', 'browser', 'feedback-navigation', 'feedback-controls', 'feedback-operations', 'feedback-files',
    'feedback-chat', 'recovery-workspace'],
  Settings: ['feedback-navigation', 'feedback-controls', 'feedback-operations', 'final-acceptance', 'skill-tree-focus',
    'recovery-services', 'work-read-alert'],
  Chat: ['a1-shared-rail', 'feedback-shell', 'feedback-files', 'feedback-services', 'recovery-works', 'recovery-services', 'recovery-requests'],
  Works: ['a1-command-integration', 'a1-work-canvas', 'a1-work-autosave', 'a1-directory', 'browser', 'work-read-alert',
    'feedback-navigation', 'feedback-controls', 'feedback-settings', 'feedback-shell', 'feedback-images',
    'feedback-export', 'final-acceptance', 'recovery-import', 'recovery-drop', 'recovery-thinking'],
};
const workConsumers = new Set([
  ...Object.values(routes).flat(), 'feedback-controls', 'feedback-export', 'recovery-import',
  'feedback-navigation', 'recovery-workspace', 'final-acceptance',
].map(compiled));

export function runSelection(files, run, report = console.error) {
  if (!files.length) throw new Error('No tests selected');
  const allRoutes = files.includes(entry);
  const dependent = files.filter(file => workConsumers.has(file));
  const blocked = new Set();
  const failed = [];
  function check(name, consumers) {
    if (run([entry], name)) return true;
    failed.push(name);
    for (const file of consumers) blocked.add(file);
    if (consumers.length) report(name + ' navigation failed. Blocked: ' + consumers.join(', '));
    return false;
  }
  const mixedUses = name => mixed[name].some(file => files.includes(compiled(file)));
  if ((allRoutes || dependent.length || Object.keys(mixed).some(mixedUses)) && check('Work', dependent)) {
    for (const [name, members] of Object.entries(routes)) {
      const consumers = members.map(compiled).filter(file => files.includes(file));
      if (allRoutes || consumers.length || mixedUses(name)) check(name, consumers);
    }
  }
  const rest = files.filter(file => file !== entry && !blocked.has(file));
  const passed = !rest.length || run(rest, undefined, failed);
  return passed && !failed.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [kind, ...scopes] = process.argv.slice(2);
  const files = selectTests(kind, scopes);
  const jobs = Math.min(availableParallelism(), kind === 'browser' ? 5 : 8);
  const success = runSelection(files, (selected, probe, failed = []) => {
    console.log('Desktop ' + (probe ? 'entry ' + probe : kind) + ' (' + selected.length + ' files): ' + selected.join(' '));
    const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-timeout=120000',
      '--test-concurrency=' + jobs, ...(probe ? ['--test-name-pattern=^' + probe + '$'] : []), ...selected], {
        cwd: root, stdio: 'inherit', env: { ...process.env, PIWORK_TEST_BLOCKED_NAVIGATION: failed.join(',') },
      });
    if (result.error) throw result.error;
    return result.status === 0;
  });
  if (!success) process.exitCode = 1;
}
