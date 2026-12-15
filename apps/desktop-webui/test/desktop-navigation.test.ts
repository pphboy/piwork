import assert from 'node:assert/strict';
import test from 'node:test';
const { desktopDestination } = await import(new URL('../browser/desktop-navigation.js', import.meta.url).href);
const { settingsHref, settingsLocation } = await import(new URL('../browser/settings-navigation.js', import.meta.url).href);
const url = (path: string) => new URL(path, 'http://localhost');

test('settings bookmarks preserve query and map defaults', () => {
  assert.equal(settingsHref('/default-work?x=1'), '/#/core/defaults?x=1');
  assert.deepEqual(settingsLocation(url('/#/core/defaults?x=1')), { pathname: '/default-work', search: '?x=1' });
  for (const path of ['/runtime', '/models', '/skills', '/packages', '/about', '/setup', '/models/providers/provider-1', '/operations/op-1', '/skills/%40scope%2Fname']) {
    assert.equal(desktopDestination(url('/#/core' + path)).kind, 'core', path);
  }
});

test('invalid Core routes never classify as a settings read', () => {
  for (const path of ['/models/a%2Fb', '/models/%', '/models/a_b', '/models/providers/a.b', '/skills/%2E%2E', '/operations/a/b', '/admin', '/runtime/extra', '/packages/%40scope%2F..']) {
    assert.equal(desktopDestination(url('/#/core' + path)).kind, 'invalid', path);
  }
});

test('file and standalone service destinations retain their original target', () => {
  assert.deepEqual(desktopDestination(url('/#/work/w1/files/%E7%9B%AE%E5%BD%95%2Fa')), { kind: 'route', parts: ['work', 'w1', 'files', '目录/a'] });
  assert.deepEqual(desktopDestination(url('/works/w1/services/s1?port=3000')), { kind: 'route', parts: ['app', 'w1', 's1', '3000'] });
  assert.deepEqual(desktopDestination(url('/#/work/%/files')), { kind: 'invalid' });
  assert.deepEqual(desktopDestination(url('/works/w1/services/s1/other')), { kind: 'invalid' });
  assert.deepEqual(desktopDestination(url('/works/w1/unknown')), { kind: 'invalid' });
});
