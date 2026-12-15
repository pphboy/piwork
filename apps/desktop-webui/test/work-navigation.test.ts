import assert from 'node:assert/strict';
import test from 'node:test';
const { restoreSelection, parentDirectory, missingFileTarget, chooseWorkEntry } = await import(new URL('../browser/work-navigation.js', import.meta.url).href);
test('entry choice distinguishes admission, service reads and Chat admission', () => {
 const base:any = { admission:'allowed', services:{state:'confirmed',items:[]}, chat:'available' };
 for (const admission of ['waiting','failed','stopped']) assert.deepEqual(chooseWorkEntry({...base,admission}),{kind:admission});
 for (const state of ['waiting','failed']) assert.deepEqual(chooseWorkEntry({...base,services:{state}}),{kind:state});
 for (const chat of ['waiting','failed','available','unavailable']) assert.deepEqual(chooseWorkEntry({...base,chat}),{kind:'no-entry',chat});
 assert.deepEqual(chooseWorkEntry({...base,files:true,services:{state:'waiting'}}),{kind:'files'});
 assert.deepEqual(chooseWorkEntry({...base,files:true,admission:'stopped'}),{kind:'stopped'});
});
test('entry choice restores valid port, prioritizes explicit choice, and filters non-launchers', () => {
 const item = (id:string, enabled:boolean, observed:string, ports:number[]) => ({id,enabled,observed,ports});
 const base:any = {admission:'allowed',chat:'available',services:{state:'confirmed',items:[
  item('disabled',false,'Ready',[80]), item('removed',true,'Removed',[80]), item('nonweb',true,'Ready',[]),
  item('invalid',true,'Ready',[0,65536,1.5]), item('first',true,'Ready',[80]), item('last',true,'Ready',[3000,3001])
 ]}};
 assert.deepEqual(chooseWorkEntry({...base,previousService:{service:'last',port:3001}}),{kind:'service',service:'last',port:3001});
 assert.deepEqual(chooseWorkEntry({...base,previousService:{service:'last',port:3001},explicitService:{service:'first',port:80}}),{kind:'service',service:'first',port:80});
 assert.deepEqual(chooseWorkEntry({...base,previousService:{service:'last',port:9999}}),{kind:'service',service:'first',port:80});
 assert.deepEqual(chooseWorkEntry({...base,services:{state:'confirmed',items:base.services.items.slice(0,4)}}),{kind:'no-entry',chat:'available'});
});
test('first Work visit defaults to Services without another Work selection', () => {
  assert.deepEqual(restoreSelection(), { area: 'Services', path: '/', file: '', service: '', port: 0, session: '' });
});
for (const area of ['Chat', 'Files', 'Services']) test(`restore ${area} with exact path file and per-Work context`, () => {
  const saved = { area, path: '/tree/中文', file: '/tree/中文/.env', service: 'service-a', port: 3001, session: 'session-a' };
  assert.deepEqual(restoreSelection(saved), saved); assert.notEqual(restoreSelection(saved), saved);
});
test('Settings and unknown areas are not restored as a workspace area', () => {
  for (const area of ['Settings', 'Future', '']) assert.equal(restoreSelection({ area }).area, 'Services');
});
test('missing directories walk to nearest parent, preserve literal percent text', () => {
  for (const [path, parent] of [['/tree/a', '/tree'], ['/tree/a/', '/tree'], ['/tree', '/'], ['/', '/'], ['/目录/%2F/file', '/目录/%2F']]) assert.equal(parentDirectory(path), parent);
});
test('only authoritative missing statuses permit path fallback', () => {
  for (const status of [404, 410]) assert.equal(missingFileTarget(status), true);
  for (const status of [undefined, 401, 403, 408, 429, 500, 503]) assert.equal(missingFileTarget(status), false);
});

for (const observed of ['Starting', 'Stopped', 'Failed']) test(`a ${observed} service is not a launchable Web entry`, () => {
  const services = { state: 'confirmed', items: [{id:'unavailable', enabled:true, observed, ports:[80]}] };
  for (const chat of ['waiting', 'failed', 'available', 'unavailable']) {
    assert.deepEqual(chooseWorkEntry({ admission:'allowed', services, chat }), { kind:'no-entry', chat });
  }
});
