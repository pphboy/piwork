import test from 'node:test';
import assert from 'node:assert/strict';

const { filterPaletteCommands } = await import(new URL('../browser/ui/index.js', import.meta.url).href);

test('palette filters all search terms across label, context and aliases without changing input', () => {
  const commands = [
    { id: 'a', label: 'Open Work', context: 'Alpha', searchTerms: ['workspace'] },
    { id: 'b', label: 'Settings', context: 'Beta' },
  ];
  assert.deepEqual(filterPaletteCommands(commands, ' WORKSPACE  alpha ').map((item: { id: string }) => item.id), ['a']);
  assert.deepEqual(filterPaletteCommands(commands, 'not found'), []);
  assert.deepEqual(filterPaletteCommands(commands, '  ').map((item: { id: string }) => item.id), ['a', 'b']);
  assert.equal(commands.length, 2);
});
