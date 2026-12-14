const { cn, buttonVariants, fieldClass, checkboxClass } = await import(new URL('../browser/ui/index.js', import.meta.url).href);
const { sharedIcon } = await import(new URL('../browser/feedback-primitives.js', import.meta.url).href);
const { confirmedDirectorySelection } = await import(new URL('../browser/file-results.js', import.meta.url).href);
const { NoticeStore } = await import(new URL('../browser/notices.js', import.meta.url).href);
const { actionNotice } = await import(new URL('../browser/feedback-notices.js', import.meta.url).href);
const { catalog } = await import(new URL('../browser/i18n/catalog.js', import.meta.url).href);
const { localeSandbox } = await import(new URL('./locale-sandbox.js', import.meta.url).href);
const { pendingDots } = await import(new URL('../browser/pending.js', import.meta.url).href);
const { operationKind } = await import(new URL('../browser/operation-recovery.js', import.meta.url).href);
const { projectWorks, createRecentWorks } = await import(new URL('../browser/works-directory.js', import.meta.url).href);
const { directoryRow, recentWorkLinks } = await import(new URL('../browser/works-directory-view.js', import.meta.url).href);
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import { chromium } from '@playwright/test';
const source=readFileSync(new URL('../browser/app.js',import.meta.url),'utf8');
function extract(...names:string[]){return names.map(name=>{const value=source.match(new RegExp('^(?:async )?function '+name+'\\([\\s\\S]*?^}', 'm'));assert.ok(value,name);return value[0];}).join('\n');}
function fixture(){
 const work:any={id:'work-a',name:'A',config:{pendingApply:false,skills:[],packages:[]},resourceChecked:{configuration:'now'},resourceErrors:{}};
 const c:any={...localeSandbox,cn,buttonVariants,fieldClass,checkboxClass,pendingDots,sharedIcon,confirmedDirectorySelection,operationKind,operationAction:(op:any)=>op.kind,orphanTasksEntry:()=>'',orphanTasks:()=>'',workControl:()=>undefined,current:()=>work,structuredClone,location:{hash:'#/work/work-a'},Date,view:{file:'',path:'/',modal:'',data:{},settingsTab:'Skills',config:null,configDirty:false},actions:{records:new Map(),visible:()=>true},adapter:{operationRecords:{reading:false,error:'',receipt:{}},operationPaused:()=>false,connectionCheck:{checking:false,error:''},directories:new Map(),state:{operations:[]},project:()=>({usable:true})},skillsSettings:()=>'<p>Skills</p>'};
 Object.assign(c, { projectWorks, directoryRow, recentWorkLinks, recentWorks: createRecentWorks(), inspector: undefined, worksConnectionTrigger: () => '' });
 c.view.worksFilter='all'; c.root={querySelector:()=>null};
 c.fileActionsContext="";
 vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('const esc ='),source.indexOf('let view =')),c);
 vm.runInContext(extract('fileReadPending','fileRefreshButton','settingsTaskRows'),c);
 const { esc, btn, icon } = vm.runInContext('({ esc, btn, icon })', c);
 c.fixtureIcon = icon;
 // Explicit app-local slot collaborator: state tests exercise Works delegation and
 // its already-tested controls, not the complete production toolbar geometry.
 c.worksToolbar=(count:string)=>{
  const works=c.adapter.state.works||[];
  const confirmed=!!c.adapter.worksChecked||works.length>0;
  count ||= confirmed?c.t('works.count',{count:works.length}):c.t('works.countUnread');
  return `<div class="list-controls works-toolbar"><div class="directory-heading"><h1>${c.t('works.directoryTitle')}</h1><span class="work-count">${esc(count)}</span></div><div class="works-band-tools"><input id="search" value="${esc(c.view.search || '')}"><span id="works-layout-mount" data-ui-leaf></span>${c.orphanTasksEntry()}</div><div class="actions">${c.worksRefreshButton?.() || ''}${btn(icon('upload'), 'import', 'icon-button quiet', `title="${c.t('works.import')}" aria-label="${c.t('works.import')}"`)}${btn(`${icon('plus')}<span>${c.t('works.newWork')}</span>`, 'new-work', 'primary works-new-work', `aria-label="${c.t('works.newWork')}" data-ui-tip="${c.t('works.newWork')}"`)}</div></div>`;
 };
 return{c,work};
}
test('Files refresh keeps a fixed icon with scoped busy feedback and no success text',()=>{
 const {c,work}=fixture();let html=c.fileRefreshButton(work);assert.match(html,/icon-button quiet file-refresh/);assert.doesNotMatch(html,/>Refresh<|Updated|aria-busy|<span>/);
 const record={action:'refresh-files',work:'work-a',resource:'/',view:c.location.hash,token:1,started:Date.now(),pending:true};c.actions.records.set('read',record);html=c.fileRefreshButton(work);assert.match(html,/aria-disabled="true" aria-busy="true"/);assert.match(html,/Reading files/);
 record.started-=11000;assert.match(c.fileRefreshButton(work),/Still reading files/);
 record.pending=false;html=c.fileRefreshButton(work);assert.doesNotMatch(html,/Updated|Status checked|aria-busy|aria-disabled/);
 record.pending=true;c.view.path='/different';assert.doesNotMatch(c.fileRefreshButton(work),/aria-busy/);
 c.adapter.directories.set('work-a:/different',{loading:true,checkedAt:'now',error:''});assert.match(c.fileRefreshButton(work),/aria-busy="true"/);
});
test('Works icon actions retain labels; Files add menu and Admin role keep explicit context',()=>{
 const works=extract('works'),modal=extract('modalMarkup');
 const {c}=fixture();
 // Intentional A v3 change: directory controls live below the global topbar.
 assert.match(works,/works-page.*worksToolbar\(/);
 assert.match(extract('worksRefreshButton'),/t\('works\.refresh'\)/);
 assert.equal(catalog.en['works.refresh'],'Refresh Works');
 for(const [icon,key,label] of [['upload','works.import','Import Work'],['plus','works.newWork','New Work']]) {
  assert.equal(catalog.en[key!],label);
  assert.match(c.fixtureIcon(icon!),/<svg/);
  assert.match(c.fixtureIcon(icon!),/aria-hidden="true"/);
 }
 const toolbar=c.worksToolbar();
 assert.equal((toolbar.match(/data-action="new-work"/g)||[]).length,1);
 assert.match(toolbar,/data-action="new-work"[^>]*aria-label="New Work" data-ui-tip="New Work"/);
 assert.match(toolbar,/<span>New Work<\/span>/);
 assert.doesNotMatch(toolbar,/data-action="new-work"[^>]*icon-button/);
 assert.match(works,/t\('works\.emptyTitle'\)/);
 const account=extract('syncAccountCommandMenu');
 assert.doesNotMatch(modal,/case "file-add"/);assert.doesNotMatch(modal,/case "file-options"/);assert.match(account,/t\('account\.roleLine'/);assert.match(account,/t\('account\.administrator'\)/);assert.match(account,/t\('account\.coreLine'/);assert.equal(catalog.en['account.roleLine'],'Role: {role}');assert.equal(catalog.en['account.coreLine'],'Core: {address}');
});

test('Files toolbar renders one Refresh and Add control without literal template punctuation',()=>{
 const {c,work}=fixture();work.files=[];c.adapter.directories=new Map([['work-a:/',{checkedAt:'now',loading:false,error:''}]]);c.view.selected=[];c.view.path='/';c.filesRestoreNotice='';c.uploadProgressMarkup=()=>'';c.filesUploadState=()=>undefined;c.transferResults=()=>'';
 vm.runInContext(extract('files'),c);const html=c.files(work);
 assert.equal((html.match(/data-action="refresh-files"/g)||[]).length,1);assert.equal((html.match(/data-action="file-add"/g)||[]).length,1);assert.doesNotMatch(html,/<\/button>}/);assert.match(html,/data-action="upload"/);assert.doesNotMatch(html,/file-scope|Shared workspace|\/var\/data\/workspace/);
});

test('Files toolbar retains 40px actions at the narrow breakpoint in either selection state',()=>{
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.match(css,/\.icon-button \{\s+width: 40px;\s+height: 40px;/);
 assert.doesNotMatch(css,/\.files-toolbar \.icon-button\s*\{/);
 const {c,work}=fixture();work.files=[];c.adapter.directories=new Map([['work-a:/',{checkedAt:'now',loading:false,error:''}]]);c.view.selected=[];c.view.path='/';c.filesRestoreNotice='';c.uploadProgressMarkup=()=>'';c.filesUploadState=()=>undefined;c.transferResults=()=>'';vm.runInContext(extract('files'),c);
 assert.match(c.files(work),/data-action="file-add"/);
 c.size=(bytes:number)=>String(bytes); // Formatting is outside this toolbar-selection fixture.
 work.files=[{path:'/A.txt',name:'A.txt',kind:'file',size:1,modified:'now'}];
 c.view.selected=['/A.txt'];
 const selected=c.files(work);
 for(const action of ['file-copy','file-move','file-delete','clear-selection'])assert.match(selected,new RegExp('data-action="'+action+'"'));
 assert.doesNotMatch(selected,/data-action="file-add"/);
});

for(const open of [false,true])test(`Files add is a nonmodal command menu: open=${open}`,()=>{
 const {c,work}=fixture();c.fileActionsContext=open?'context':'';work.files=[];c.adapter.directories=new Map([['work-a:/',{checkedAt:'now',loading:false,error:''}]]);c.view.selected=[];c.filesRestoreNotice='';c.uploadProgressMarkup=()=>'';c.filesUploadState=()=>undefined;c.transferResults=()=>'';
 vm.runInContext(extract('files'),c);const html=c.files(work);assert.match(html,/aria-haspopup="menu"/);assert.match(html,new RegExp('aria-expanded="'+open+'"'));assert.doesNotMatch(html,/<dialog/);
 if(open){assert.match(html,/role="menu" aria-label="File actions"/);assert.equal((html.match(/role="menuitem"/g)||[]).length,3);assert.match(html,/data-action="webdav"/);assert.match(html,/role="separator"/);assert.match(html,/New folder/);assert.match(html,/Upload files/);}else assert.doesNotMatch(html,/role="menu"/);
});
for(const width of [500,1440])for(const visible of [false,true])test(`Chat toggle is the same panel button at ${width}px visible=${visible}`,()=>{
 const {c,work}=fixture();c.view.tab='Services';c.view.layout='workspace';c.route=()=>['work'];c.innerWidth=width;c.workspacePanels={get:()=>({narrowChat:visible,collapsed:!visible})};
 vm.runInContext(extract('layoutButton','workspaceIsNarrow','workspaceChatToggle'),c);const html=c.workspaceChatToggle(work);assert.match(html,/class="[^"]*\bbutton\b[^\"]*\bicon-button\b[^\"]*\bquiet\b[^\"]*"/);assert.match(html,new RegExp('aria-label="'+(visible?'Hide':'Show')+' chat"'));assert.match(html,new RegExp('aria-expanded="'+visible+'"'));assert.match(html,/aria-controls="workspace-chat"/);assert.doesNotMatch(html,/m10 5-7 7 7 7/);
});
test('Chat toggle has one stable Service header slot and no Work navigation or Agent duplicate',()=>{
 assert.equal((extract('serviceHeaderControls').match(/workspaceChatToggle\(w\)/g)||[]).length,1);assert.match(extract('workHeader'),/workspaceChatToggle\(w\)/);assert.doesNotMatch(extract('services','agentLayoutControls'),/workspaceChatToggle|toggle-workspace-chat/);
});
test('Input options launches a dialog while its checkbox owns the actual option state',()=>{
 const agent=extract('agent');assert.match(agent,/aria-label="\$\{esc\(t\('chat\.inputOptions'\)\)\}" aria-haspopup="dialog" aria-expanded=/);assert.doesNotMatch(agent,/aria-label="\$\{esc\(t\('chat\.inputOptions'\)\)\}" aria-pressed=/);assert.equal(catalog.en['chat.inputOptions'],'Input options');assert.match(extract('modalMarkup'),/id="include-identity" type="checkbox"/);
});
test('Move selected files uses a dedicated folder move symbol instead of Back',()=>{
 assert.match(extract('files'),/icon\("move", ICON\.control\), "file-move"/);
 assert.doesNotMatch(extract('files'),/icon\("arrow", [^)]*\), "file-move"/);
});

test('Files first reads preserve toolbar and never mistake another cached directory for confirmed empty',()=>{
 const {c,work}=fixture();work.files=[{path:'/other/old.txt',name:'old.txt',kind:'directory'}];c.view.selected=[];c.filesRestoreNotice='';c.uploadProgressMarkup=()=>'';c.filesUploadState=()=>undefined;c.transferResults=()=>'';vm.runInContext(extract('files'),c);
 c.adapter.directories.set('work-a:/',{loading:true,checkedAt:'',error:''});let html=c.files(work);assert.match(html,/files-toolbar/);assert.match(html,/read-placeholder/);assert.doesNotMatch(html,/This folder is empty|old.txt/);
 c.adapter.directories.set('work-a:/',{loading:false,checkedAt:'',error:'Forbidden'});html=c.files(work);assert.match(html,/Could not read \/|Forbidden/);assert.doesNotMatch(html,/This folder is empty|read-placeholder/);assert.equal((html.match(/read-failure/g)||[]).length,1);
 c.adapter.directories.set('work-a:/',{loading:true,checkedAt:'now',error:''});html=c.files(work);assert.match(html,/This folder is empty/);assert.doesNotMatch(html,/read-placeholder/);
 c.view.path='/other';c.adapter.directories.set('work-a:/other',{loading:true,checkedAt:'now',error:''});work.resourceErrors.files='Unrelated root error';html=c.files(work);assert.match(html,/old.txt/);assert.doesNotMatch(html,/Unrelated root error|read-placeholder/);
 c.view.selected=['/other/old.txt'];html=c.files(work);assert.match(html,/checked/);assert.match(html,/1 selected/);assert.match(html,/old.txt/);
});

test('Files keeps mixed/unknown path evidence but removes all-success result clutter',()=>{
 const {c,work}=fixture();c.current=()=>work;c.adapter.transfersByWork=new Map();
 vm.runInContext(extract('transferResultMessage','transferResults'),c);
 for(const rows of [[],[{path:'/done',status:'succeeded',message:'Confirmed'}]]) {
  c.adapter.transfersByWork.set(work.id,rows);assert.equal(c.transferResults(),'');
 }
 c.adapter.transfersByWork.set(work.id,[{path:'/done',status:'succeeded',message:'Confirmed'},{path:'/unknown',status:'unknown',message:'Check original target'}]);
 const html=c.transferResults();assert.match(html,/\/done/);assert.match(html,/\/unknown/);assert.match(html,/Refresh to verify target/);
});

test('file results localize server failures and retain only safe diagnostic codes',async()=>{
 const {i18n}=await import(new URL('../browser/locale.js',import.meta.url).href);
 const {c,work}=fixture();c.current=()=>work;c.adapter.transfersByWork=new Map();
 vm.runInContext(extract('transferResultMessage','transferResults'),c);
 c.adapter.transfersByWork.set(work.id,[
  {path:'/rejected',status:'failed',httpStatus:403,message:'Untranslated upstream diagnostic'},
  {path:'/unknown',status:'unknown',httpStatus:503,message:'FILE_BACKEND_UNAVAILABLE'},
  {path:'/lost',status:'unknown',message:'Response lost. Refresh source and destination before trying again.'},
 ]);
 try {
  i18n.setLocale('zh-CN');const chinese=c.transferResults();
  assert.match(chinese,/请求失败（403）/);assert.match(chinese,/结果未确认（503）/);
  assert.match(chinese,/FILE_BACKEND_UNAVAILABLE/);assert.doesNotMatch(chinese,/Untranslated upstream diagnostic/);
  assert.match(chinese,/此前对此原始路径的更改结果未知/);assert.doesNotMatch(chinese,/Response lost/);
  i18n.setLocale('en');const english=c.transferResults();
  assert.match(english,/Request failed \(403\)/);assert.match(english,/Result not confirmed \(503\)/);
 } finally {i18n.setLocale('en');}
});

test('file success summary requires nonempty all-confirmed results and leaves original unknown lock intact',()=>{
 const {c}=fixture();
 const record:any={key:'original-file',kind:'files',work:'work-a',generation:1,token:1,pending:false,refresh:'',blocked:true};
 c.actions.current=(r:any)=>r===record;
 c.actions.confirm=(r:any,message:unknown)=>{r.result=message;};
 vm.runInContext(extract('confirmFileAttempt'),c);
 for(const [results,tone] of [[[],'error'],[[{status:'failed'}],'error'],[[{status:'succeeded'},{status:'unknown'}],'unknown']] as const) {
  c.confirmFileAttempt(record,results);
  assert.equal(record.resultTone,tone);
  assert.equal(record.blocked,true);
  assert.equal(actionNotice(record,'identity',()=>String(record.result)).tone,'unknown');
 }
 c.confirmFileAttempt(record,[{status:'succeeded'}]);
 assert.equal(record.resultTone,'success');
 assert.equal(record.blocked,true);
 assert.equal(actionNotice(record,'identity',()=>String(record.result)).tone,'unknown');
 record.blocked=false;
 assert.equal(actionNotice(record,'identity',()=>String(record.result)).tone,'success');
});

test('success Toast really auto-dismisses after three seconds and replacement clears the previous timer',t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:1000});
 let changes=0;
 const store=new NoticeStore({onChange:()=>changes++});
 t.after(()=>store.destroy());
 store.setIdentity('original');
 changes=0;
 const event={identity:'original',object:'work-a',task:'folder',generation:1,key:'created',tone:'success',message:()=> 'Folder created.'};
 store.publish(event);
 assert.equal(store.items()[0].message(),'Folder created.');
 t.mock.timers.tick(1000);
 store.publish({...event,key:'uploaded',message:()=> 'Upload complete.'});
 assert.equal(store.items().length,1);
 assert.equal(store.items()[0].message(),'Upload complete.');
 t.mock.timers.tick(2000);
 assert.equal(store.items().length,1,'the old three-second deadline cannot remove its replacement');
 t.mock.timers.tick(999);
 assert.equal(store.items().length,1);
 t.mock.timers.tick(1);
 assert.equal(store.items().length,0);
 assert.equal(changes,3);
});

test('Packages aligns identity/status separately from commands and groups catalog actions',()=>{
 const {c,work}=fixture();c.catalogFeedback=()=>'';c.catalogButton=()=>'';c.packageStatus=()=> 'Saved · Loaded';
 c.adapter.catalog={packages:{error:'',confirmed:true}};c.adapter.getPackages=()=>[{name:'catalog-package',description:'A long package description',version:'1.0'}];
 vm.runInContext(extract('packagesSettings'),c);
 const config={packages:[{name:'a-very-long-package-name',source:'https://example.test/'+ 'long/'.repeat(30),enabled:true}]};
 const html=c.packagesSettings(work,config);
 assert.match(html,/class="capability package-capability"/);assert.match(html,/class="package-copy"/);
 assert.match(html,/class="package-status">[\s\S]*?Saved · Loaded<\/span><\/div><div class="package-actions">/);
 assert.match(html,/<h3>Available from Core<\/h3><div class="catalog-actions">/);
 for(const action of ['package-detail','toggle-package','update-package','remove-package']) assert.match(html,new RegExp(`data-action="${action}"[^>]*data-id="a-very-long-package-name"`));
 assert.match(html,/class="[^"]*\bbutton\b[^\"]*\bsmall\b[^\"]*\bdanger\b[^\"]*"[^>]*data-action="remove-package"/);
 assert.match(html,/data-action="install-core-package"[^>]*data-id="catalog-package"/);
 c.adapter.catalog.packages.confirmed=false;
 assert.match(c.packagesSettings(work,config),/data-action="install-core-package"[^>]*disabled/);
 config.packages[0]!.enabled=false;assert.match(c.packagesSettings(work,config),/>Enable<\/button>/);
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.match(css,/\.package-capability \{\s*display:\s*grid;\s*grid-template-columns:\s*36px minmax\(0,\s*1fr\) auto/);
 assert.match(css,/\.package-copy \{\s*min-width:\s*0;\s*flex:\s*1;\s*overflow-wrap:\s*anywhere/);
 assert.match(css,/\.package-status,\s*\.package-actions \{\s*grid-column:\s*2;\s*\}/);
});

for(const hasRows of [true,false]) test(`Works refresh preserves confirmed ${hasRows?'rows':'empty list'} with only in-place busy`,()=>{
 const {c,work}=fixture();
 c.view.search='';
 c.topbar=()=>'';
 c.connection=()=>'';
 c.workStatus=()=>'';
 c.quickAction=()=>'';
 c.controlMarkup=()=>'';
 c.workRowControl=()=>'';
 c.workControls=new Map();
 Object.assign(c.adapter,{worksLoading:true,worksChecked:'now',worksError:'',state:{scenario:'loading',works:hasRows?[work]:[],core:{account:'user'}}});
 vm.runInContext(extract('worksRefreshButton','works'),c);
 let html=c.works();
 assert.doesNotMatch(html,/loading-list|Loading your Works/);
 assert.match(html,/data-read-busy="true"/);
 assert.match(html,hasRows?/work-table/:/Start with your first Work/);

 c.adapter.worksLoading=false;c.adapter.state.scenario='normal';html=c.works();assert.doesNotMatch(html,/aria-busy|Updated|Status checked/);
 c.adapter.worksError='Read failed';
 c.adapter.state.scenario='list-error';
 html=c.works();
 assert.match(html,/Works could not be refreshed\. Read failed/);
 assert.equal((html.match(/Read failed/g)||[]).length,1);
 assert.doesNotMatch(html,/Works could not be loaded/);
 assert.match(html,hasRows?/work-table/:/Start with your first Work/);

});

test('Works first load owns a static labelled skeleton, first failure is never an empty list, and cached search is retained',()=>{
 const {c,work}=fixture();
 c.view.search='';
 c.topbar=()=>'';
 c.connection=()=>'';
 c.workStatus=()=>'';
 c.quickAction=()=>'';
 c.controlMarkup=()=>'';
 c.workRowControl=()=>'';
 c.workControls=new Map();
 Object.assign(c.adapter,{worksLoading:true,worksChecked:'',worksError:'',state:{scenario:'loading',works:[],core:{account:'user'}}});
 vm.runInContext(extract('worksRefreshButton','works'),c);
 assert.match(c.works(),/loading-list/);
 const loading=c.works().match(/<div class="loading-list"[\s\S]*?<\/div><div class="works-footer"/)?.[0];
 assert.ok(loading);
 assert.match(loading,/aria-label="Loading your Works" aria-busy="true"/);
 assert.equal(loading.replace(/<div class="works-footer"$/,'').replace(/<[^>]*>/g,''),'');
 assert.equal((loading.match(/class="skeleton"/g)||[]).length,3);
 assert.doesNotMatch(loading,/pending-dots|data-action=/);
 assert.doesNotMatch(c.works(),/0 Works|Start with your first Work|No matching Works/);

 c.adapter.worksLoading=false;
 c.adapter.worksError='No response';
 c.adapter.state.scenario='list-error';
 let html=c.works();
 assert.match(html,/Works could not be loaded/);
 assert.match(html,/works-error-cause">No response/);
 assert.equal((html.match(/>Retry loading</g)||[]).length,1);
 assert.doesNotMatch(html,/Works could not be refreshed|feedback warning|Start with your first Work|No matching Works/);

 c.adapter.state.works=[work];c.adapter.worksLoading=true;c.view.search='missing';html=c.works();assert.match(html,/value="missing"/);assert.match(html,/No matching Works/);assert.doesNotMatch(html,/loading-list/);
});

test('aria-disabled read refresh rejects direct dispatch before action submission',async()=>{
 const c:any={...localeSandbox,actionIntent:()=>undefined};vm.createContext(c);vm.runInContext(extract('dispatchAction'),c);let calls=0;await c.dispatchAction({getAttribute:()=> 'true'},async()=>calls++);assert.equal(calls,0);
 assert.match(source,/el.getAttribute\("aria-disabled"\) === "true"/);
});

for(const viaRecord of [false,true]) test(`Works initial-error retry retains one cause and one local pending owner via ${viaRecord?'action':'adapter'}`,()=>{
 const {c}=fixture();
 c.view.search='';
 c.topbar=()=>'';
 c.connection=()=>'';
 Object.assign(c.adapter,{worksLoading:!viaRecord,worksChecked:'',worksError:'Read <script>failed</script>',state:{scenario:'list-error',works:[],core:{account:'user'}}});
 if(viaRecord)c.actions.records.set('retry',{action:'retry-works',pending:true,view:c.location.hash});
 vm.runInContext(extract('worksRefreshButton','works'),c);
 let html=c.works();assert.equal((html.match(/class="pending-dots"/g)||[]).length,1);assert.match(html,/aria-label="Reading Works…" disabled aria-busy="true" data-read-busy="true"/);assert.match(html,/works-error-cause">Read &lt;script&gt;failed&lt;\/script&gt;/);assert.equal((html.match(/>Retry loading</g)||[]).length,1);assert.doesNotMatch(html,/<script>|Works could not be refreshed|feedback warning|loading-list|0 Works/);
 c.adapter.worksLoading=false;c.actions.records.clear();html=c.works();assert.doesNotMatch(html,/pending-dots|data-read-busy/);assert.match(html,/Works could not be loaded/);
});

test('Works initial static shapes are immediately visible, scoped and distinguishable from their surface',()=>{
 // dist/public/style.css is the built sheet: tokens + shared controls + page styles.
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.match(css,/\.loading-list \.skeleton > i \{[^}]*height:\s*40px;\s*border-radius:\s*8px;\s*\}/);assert.match(css,/\.loading-list \.skeleton span \{[^}]*height:\s*14px;\s*max-width:\s*60%/);
 assert.doesNotMatch(css,/[^{}]*\.loading-list[^{}]*\{[^}]*animation:/);
 // The shared low-contrast fill owns brightness and its static reduced-motion form.
 assert.match(css,/\.skeleton-fill \{[^}]*background-image:\s*linear-gradient/);
 assert.match(css,/@media \(prefers-reduced-motion: reduce\) \{\s*\.skeleton-fill \{\s*animation: none;[^}]*background-image: none/);
 assert.match(css,/\.works-error-cause \{[^}]*overflow-wrap:\s*anywhere/);
});

for(const scenario of ['normal','core-offline','env-not-ready','empty']) test(`Works unconfirmed idle ${scenario} never claims empty or search-empty`,()=>{
 const {c}=fixture();
 c.view.search='missing';
 c.topbar=()=>'';
 c.connection=()=>'';
 c.coreRecovering=()=>false;
 c.coreStarting=()=>false;
 Object.assign(c.adapter,{worksLoading:false,worksChecked:'',worksError:'',state:{scenario,works:[],core:{account:'user'},lastChecked:'not confirmed'}});
 vm.runInContext(extract('worksRefreshButton','works'),c);const html=c.works();
 assert.match(html,/Works have not been read/);assert.match(html,/>Read Works<\/button>/);assert.match(html,/Works not yet read/);
 assert.doesNotMatch(html,/No matching Works|Start with your first Work|0 Works|loading-list|pending-dots/);
});

test('Works rows project one compact state; original details and checks live in the Work menu',()=>{
 const {c,work}=fixture();Object.assign(work,{name:'A',description:'work-a',color:'blue',icon:'grid',status:'Ready',desired:'running'});
 c.topbar=()=>'';
 c.connection=()=>'';
 c.worksRefreshButton=()=>'';
 c.workStatus=()=>'<span>Ready</span>';
 c.quickAction=()=>'';
 c.view.search='';
 c.controlMarkup=(control:any,compact?:boolean)=>control?`<span data-probe="${compact?'compact':'block'}"></span>`:'';
 c.workControl=()=>({workId:'work-a',action:'Create Work',phase:'accepted',operationId:'op-a'});
 c.adapter.getOperation=()=>undefined;c.adapter.workSynchronizationPending=()=>false;
 Object.assign(c.adapter,{worksLoading:false,worksChecked:'now',worksError:'',state:{scenario:'normal',works:[work],core:{account:'user'}}});
 vm.runInContext(extract('workRowControl','works'),c);
 const html=c.works();
 // The row keeps the object's own status slot and never adds a progress block.
 assert.match(html,/data-probe="compact"/);assert.doesNotMatch(html,/data-probe="block"/);
 assert.match(html, /data-work-command="row" data-work-id="work-a"/);
 assert.ok(html.indexOf('data-probe="compact"')<html.indexOf('data-work-command="row"'));
});

test('directory renderer keeps row commands separate from navigation at 360px', async()=>{
 const {c,work}=fixture();
 c.view.search=''; c.view.listLayout='list'; c.topbar=()=>'<header class="topbar topbar-works"></header>';
 c.workStatus=()=>'<span class="status ready">Ready</span>'; c.quickAction=()=>'<button data-action="check-work">Check</button>';
 c.workRowControl=()=>''; c.workControls=new Map();
 Object.assign(c.adapter,{worksLoading:false,worksChecked:'now',worksError:'',state:{scenario:'normal',works:[work],core:{account:'user'}}});
 vm.runInContext(extract('works'),c);
 const browser=await chromium.launch(process.env.PIWORK_TEST_BROWSER_BIN ? {headless:true,executablePath:process.env.PIWORK_TEST_BROWSER_BIN} : {headless:true,channel:'chromium'});
 try {
  const page=await browser.newPage({viewport:{width:360,height:844}});
  await page.setContent(c.works());
  await page.addStyleTag({content:readFileSync(new URL('../public/style.css',import.meta.url),'utf8')});

  assert.equal(await page.locator('[data-role="workspace-directory"]').count(),1);
  assert.equal(await page.locator('.work-row a[data-action="open-work"]').count(),1);
  await page.locator('.work-row button[data-action="check-work"]').click();
  assert.equal(new URL(page.url()).hash,'');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
 } finally { await browser.close(); }
});

test('a task without a visible Work uses a fixed toolbar entry, not a row above search',()=>{
 const {c}=fixture();
 c.view.search='';
 c.topbar=()=>'';
 c.connection=()=>'';
 c.worksRefreshButton=()=>'';
 c.workStatus=()=>'';
 c.quickAction=()=>'';
 c.controlMarkup=()=>'';
 c.workControl=()=>undefined;
 Object.assign(c.adapter,{worksLoading:false,worksChecked:'now',worksError:'',state:{scenario:'normal',works:[],core:{account:'user'}}});
 c.operations=[{id:'op-import',workId:'work-hidden',kind:'Import Work',action:'import',state:'running'}];
 for(const name of ['orphanTasksEntry','orphanTaskList','worksRefreshButton'])vm.runInContext(extract(name),c);
 // The entry reads live task rows; the list body is a separate disclosure.
 c.orphanTaskRows=()=>({count:1,rows:'<article class="recovery-task" data-operation-id="op-import"></article>'});
 c.orphanTaskList=()=>'';
 vm.runInContext(extract('works'),c);
 const entry=c.orphanTasksEntry();
 assert.match(entry,/data-action="works-tasks"/);assert.match(entry,/aria-haspopup="dialog"/);
 assert.doesNotMatch(entry,/data-operation-id/);
 const html=c.works();
 assert.ok(html.indexOf('class="list-controls works-toolbar"')<html.indexOf('id="search"'));
 assert.ok(html.indexOf('id="search"')<html.indexOf('data-action="works-tasks"'),'entry sits in the toolbar actions');
 assert.ok(html.includes('data-action="import"'));
});
