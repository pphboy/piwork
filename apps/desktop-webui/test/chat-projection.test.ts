import test from 'node:test';
import assert from 'node:assert/strict';
const {historyMessages,upsertTool,activityGroups,messageReadingSource,readingFragmentsChanged}=await import(new URL('../browser/chat-projection.js',import.meta.url).href);

test('pure image history stays one user message and never becomes tool Activity',()=>{
 const messages=historyMessages([{entryId:'sdk',runId:'run-image',role:'user',blocks:[{blockId:'img',type:'image',image:{imageIndex:0,mimeType:'image/png',byteSize:70,sha256:'a'.repeat(64)}}]}]);
 assert.equal(messages.length,1);assert.equal(messages[0].role,'user');assert.equal(messages[0].id,'run-image-user');assert.equal(messages[0].images.length,1);assert.equal(activityGroups(messages)[0].activity,false);
});

test('Memory feedback comes from the saved host result and distinguishes candidate, effective, adopted and failure',()=>{
 const result=(value:any,isError=false)=>({kind:'text',text:JSON.stringify(value),isError,truncated:false});
 const project=(value:any,isError=false,name='brain_experience')=>historyMessages([{entryId:'memory',runId:'run-memory',role:'toolResult',blocks:[{blockId:'one',type:'tool-result',toolCallId:'call-memory',toolName:name,result:result(value,isError)}]}])[0].tool.content;
 assert.match(project({version:1,status:'staged'}),/candidate v1 proposed; not effective/);
 assert.match(project({memoryCommit:{version:2,status:'effective',entryIds:['lesson'],evidenceIds:['proof']}}),/Memory: effective v2/);
 assert.match(project({adoptedExperienceVersion:1,effectiveVersion:2}),/this Run uses v1; current effective v2/);
 assert.match(project({version:3,status:'invalidated'}),/invalidated at v3/);
 assert.match(project({version:2,items:[]}),/no matching entries at v2/);
 assert.match(project({memoryCommit:{version:2,status:'effective'}},true),/operation failed; no effective update confirmed/);
 assert.doesNotMatch(project({memoryCommit:{version:2,status:'effective'}},false,'bash'),/Memory: effective/);
});

test('UX ordered history and replay merge only original Run/tool IDs, keeping prose boundaries and safe results',()=>{
 const messages=historyMessages([
  {entryId:'one',runId:'run-1',role:'assistant',blocks:[{blockId:'one-0',type:'text',text:'Before'},{blockId:'one-1',type:'tool-call',toolCallId:'call-1',toolName:'read'},{blockId:'one-2',type:'text',text:'After'}]},
  {entryId:'two',runId:'run-1',role:'toolResult',blocks:[{blockId:'two-0',type:'tool-result',toolCallId:'call-1',toolName:'read',result:{kind:'text',text:'Saved result',truncated:true,isError:false}}]},
  {entryId:'legacy',role:'toolResult',text:'private full result'},
 ]);
 assert.equal(messages.length,4);assert.equal(messages[1].id,'run-1-tool-call-1');assert.equal(messages[1].tool.status,'Completed');assert.match(messages[1].tool.content,/64 KiB/);assert.ok(!messages[3].tool.content.includes('private full result'));
 upsertTool(messages,{runId:'run-1',role:'assistant',text:'',tool:{id:'call-1',name:'read',status:'Running',content:'stale'}});assert.equal(messages.length,4);assert.equal(messages[1].tool.status,'Completed');
 upsertTool(messages,{id:'other-run',runId:'run-2',role:'assistant',text:'',tool:{id:'call-1',name:'read',status:'Running',content:''}});assert.equal(messages.length,5);assert.deepEqual(activityGroups(messages).map((group:any)=>group.activity),[false,true,false,true,true]);
});

test('Activity identity survives prepended and appended calls and durable message ID replacement',()=>{
 const call=(id:string,runId='run-a'):any=>({id,runId,role:'assistant',text:'',tool:{id,name:'read',status:'Completed',content:id}});
 const later=call('later'),before=activityGroups([later]);
 const after=activityGroups([call('earlier'),{...later,id:'saved-later'},call('newer')],before);
 assert.equal(after.length,1);assert.equal(after[0].key,before[0].key);assert.deepEqual(after[0].messages.map((m:any)=>m.tool.id),['earlier','later','newer']);
 const unrelated=activityGroups([call('later','run-b')],before);assert.equal(unrelated[0].messages[0].runId,'run-b');
 // Reuse is by Run and call identity, never by the shared tool name.
 const independent=activityGroups([call('other')],before);assert.equal(independent[0].key,'other');
});

test('Activity groups split by real prose retain distinct keys and never merge equal tool names',()=>{
 const call=(id:string):any=>({id,runId:'run-a',role:'assistant',text:'',tool:{id,name:'read',status:'Completed',content:id}});
 const before=activityGroups([call('first'),call('second')]);
 const after=activityGroups([call('second'),{id:'prose',runId:'run-a',role:'assistant',text:'Real prose'},call('first')],before);
 assert.deepEqual(after.map((g:any)=>g.activity),[true,false,true]);assert.equal(new Set(after.map((g:any)=>g.key)).size,3);
 assert.deepEqual(activityGroups(after.flatMap((g:any)=>g.messages),after).map((g:any)=>g.key),after.map((g:any)=>g.key));
});

test('reading source starts at the original live message and survives verified saved prefix/tail splits', () => {
  const live = Object.freeze({ id: 'run-1-text-1' });
  const prefix = Object.freeze({ id: 'saved-prefix-0', historyDisplaySource: live.id });
  const tail = Object.freeze({ id: 'run-1-text-1-remaining-900', historyDisplaySource: live.id });
  assert.equal(messageReadingSource(live), live.id);
  assert.equal(messageReadingSource(prefix), live.id);
  assert.equal(messageReadingSource(tail), live.id);
  assert.equal(messageReadingSource({ id: 'another-run-text-1' }), 'another-run-text-1');
  assert.equal(messageReadingSource({}), undefined);
  assert.deepEqual(live, { id: 'run-1-text-1' });
});

test('ordinary streaming, layout and stable fragmented history keep the exact node offset', () => {
  assert.equal(readingFragmentsChanged('live', ['live'], ['live']), false);
  assert.equal(readingFragmentsChanged('tail', ['prefix', 'tail'], ['prefix', 'tail']), false);
  assert.equal(readingFragmentsChanged('activity', [], []), false);
});
test('verified split, collapse and original-key replacement relocate the same source prose', () => {
  assert.equal(readingFragmentsChanged('live', ['live'], ['live', 'tail']), true);
  assert.equal(readingFragmentsChanged('tail', ['prefix', 'tail'], ['prefix']), true);
  assert.equal(readingFragmentsChanged('old', ['old'], ['replacement']), true);
  assert.equal(readingFragmentsChanged('tail', ['prefix', 'tail'], ['new-prefix', 'tail']), true);
  assert.equal(readingFragmentsChanged('gone', ['prefix', 'tail'], ['prefix', 'tail']), true);
});
