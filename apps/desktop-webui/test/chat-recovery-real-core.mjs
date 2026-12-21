import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {expect} from '@playwright/test';

// Only the test installation's labelled Agent is inspected or seeded.
export async function chatRecoveryAcceptance({page,coreUrl,token,api,waitFor,dataDir}) {
 const call=async(method,path,body,status=200)=>{const result=await api(coreUrl,token,method,path,body);assert.equal(result.status,status,JSON.stringify(result.data));return result.data;};
 const created=await call('POST','/api/v1/works',{name:'Chat recovery fixture',skills:[],idempotencyKey:'chat-recovery-work'},202);
 await waitFor(async()=>{const operation=await call('GET','/api/v1/operations/'+created.operationId);if(operation.state==='failed')throw new Error(operation.error?.message);return operation.state==='succeeded';},'recovery Work ready',180000);
 const work=created.workId,path=`/api/v1/works/${work}`,session=(await call('POST',path+'/sessions',{idempotencyKey:'recovery-session'},201)).sessionId;
 const {installationId}=JSON.parse(await readFile(join(dataDir,'core-format.json'),'utf8'));
 const docker=args=>{const result=spawnSync('docker',args,{encoding:'utf8',maxBuffer:16*1024*1024});assert.equal(result.status,0,result.stderr);return result.stdout.trim();};
 const agents=docker(['ps','-q','--filter',`label=piwork.installation_id=${installationId}`,'--filter',`label=piwork.work_id=${work}`,'--filter','label=piwork.resource_kind=agent']).split('\n').filter(Boolean);assert.equal(agents.length,1);
 const program=`import {WorkStore} from '/workspace/packages/work-store/dist/index.js';import {AgentSessionService} from '/workspace/apps/agentd/dist/sessions.js';import {appendUserMessage,appendAssistantMessage} from '/workspace/packages/pi-adapter/dist/index.js';const s=WorkStore.open('/var/data/work.sqlite');const work=${JSON.stringify(work)},session=${JSON.stringify(session)},sdk=new AgentSessionService(work,s,'/var/data/workspace','/var/data/sessions').continue(session);function accept(key,now){return s.acceptRun({workId:work,sessionId:session,submissionKey:key,requestDigest:key,promptDigest:key,now}).run}const old=accept('old','2026-01-01T00:00:01.000Z');sdk.appendCustomEntry('piwork-run',{runId:old.runId});appendUserMessage(sdk,'earlier question');s.appendEvent(old.runId,'text',JSON.stringify({delta:'partial preserved'}));s.completeRun(old.runId,'cancelled',null,null);s.compactRunEvents(old.runId,1);for(const [prompt,answer,now] of [['1','answer one','2026-01-01T00:00:02.000Z'],['4','answer four','2026-01-01T00:00:03.000Z']]){const r=accept(prompt,now);sdk.appendCustomEntry('piwork-run',{runId:r.runId});appendUserMessage(sdk,prompt);appendAssistantMessage(sdk,answer);s.completeRun(r.runId,'succeeded',answer,null)}console.log(JSON.stringify({old:old.runId}));s.close();`;
 const {old}=JSON.parse(docker(['exec','--user','10001:10001',agents[0],'node','--no-warnings','--input-type=module','-e',program]));
 await page.goto(new URL(`/#/work/${work}`,page.url()).href);
 await expect(page.getByRole('heading',{name:'Chat recovery fixture',exact:true})).toBeVisible({timeout:30000});
 await expect(page.locator('#messages')).toContainText('partial preserved');
 const observed=await page.locator('#messages .message').evaluateAll(nodes=>nodes.map(node=>node.querySelector('.message-text')?.textContent?.trim()).filter(Boolean));
 assert.deepEqual(observed,['earlier question','partial preserved','1','answer one','4','answer four']);
 const statuses=[];const mutations=[];
 const responseObserver=response=>{if(new URL(response.url()).pathname.endsWith(`/runs/${old}/events`))statuses.push(response.status());};
 const requestObserver=request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith(`/_desktop/api/works/${work}/`))mutations.push(request.url());};
 page.on('response',responseObserver);page.on('request',requestObserver);
 try {
  const state=await page.evaluate(async({work,old})=>{const {adapter}=await import('/desktop/browser/adapter.js');const run=await adapter.loadRunDetails(work,old);run.status='running';run.cursor=0;adapter.getWork(work).run=run;await adapter.resumeRun(work);return {status:run.status,error:run.error};},{work,old});
  assert.ok(statuses.includes(416),'the real Core did not expire the compacted cursor');assert.equal(state.status,'cancelled');assert.equal(state.error,undefined);assert.deepEqual(mutations,[]);
  await expect(page.locator('#messages')).toContainText('partial preserved');
  const originalDetails=page.locator(`[data-action=run-details][data-run-id="${old}"]`);
  await originalDetails.click();
  const rail=page.locator('#workspace-chat #run-inspector');
  await expect(page.locator('#modal')).toHaveCount(0);
  await rail.getByText('Technical details',{exact:true}).click();
  await expect(rail.getByText(old,{exact:true})).toBeVisible();
  await expect(rail.getByText(session,{exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(originalDetails).toBeFocused();
  assert.deepEqual(mutations,[]);
  const after=await page.locator('#messages .message').evaluateAll(nodes=>nodes.map(node=>node.querySelector('.message-text')?.textContent?.trim()).filter(Boolean));
  assert.deepEqual(after,observed);
 } finally {page.off('response',responseObserver);page.off('request',requestObserver);}
 console.log('Chat recovery: cancelled turn, 1 and 4 stay ordered and real 416 restores partial output without mutation');
}
