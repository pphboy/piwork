import test from 'node:test';
import assert from 'node:assert/strict';

const { filterPaletteCommands, groupPaletteCommands } = await import(new URL('../browser/ui/index.js', import.meta.url).href);
const ids = (items: { id: string }[]) => items.map(item => item.id);

test('palette filters all search terms across label, context and aliases without changing input', () => {
  const commands = [
    { id: 'a', label: 'Open Work', context: 'Alpha', searchTerms: ['workspace'] },
    { id: 'b', label: 'Settings', context: 'Beta' },
  ];
  assert.deepEqual(ids(filterPaletteCommands(commands, ' WORKSPACE  alpha ')), ['a']);
  assert.deepEqual(filterPaletteCommands(commands, 'not found'), []);
  assert.deepEqual(ids(filterPaletteCommands(commands, '  ')), ['a', 'b']);
  assert.equal(commands.length, 2);
});

test('palette presents only matching groups in Work then global order, without searching scope', () => {
  const commands = [
    { id: 'core', label: 'Core 设置', scope: 'global' },
    { id: 'files', label: 'Files', scope: 'work', context: 'Alpha' },
    { id: 'settings', label: '设置', scope: 'work', context: 'Alpha' },
    { id: 'new', label: 'Create', scope: 'global' },
  ];
  const groupsFor = (query: string) => groupPaletteCommands(filterPaletteCommands(commands, query))
    .map((group: { scope?: string; commands: { id: string }[] }) => [group.scope, ids(group.commands)]);
  assert.deepEqual(groupsFor(''), [['work', ['files', 'settings']], ['global', ['core', 'new']]]);
  assert.deepEqual(groupsFor('设置'), [['work', ['settings']], ['global', ['core']]]);
  assert.deepEqual(groupsFor('alpha 设置'), [['work', ['settings']]]);
  assert.deepEqual(groupsFor('global'), []);
  assert.deepEqual(ids(commands), ['core', 'files', 'settings', 'new']);
});

test('palette never infers a scope from the context of a legacy command', () => {
  const legacy = [{ id: 'files', label: 'Files', context: 'Alpha' }];
  assert.deepEqual(groupPaletteCommands(legacy), [{ scope: undefined, commands: legacy }]);
});
