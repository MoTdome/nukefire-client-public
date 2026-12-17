'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {ComparisonCapture,parseReport,retainedReport,formatReport,foundlistReport,planCommand,MAX_BYTES}=require('../src/equipment-comparison');
const {normalizeInfo}=require('../src/foundlist');
const {SessionManager}=require('../src/session-manager');
const {clientCommandHelp}=require('../src/client-command-help');
const {JSDOM}=require('jsdom');
const {installFakeXterm}=require('./fake-xterm');

// Exact label/order and numeric formatting from server/4001/src/compare.c
// do_compare, compare_print_notable_edges and compare_explain_score_for_obj.
const lines=[
 'Compare: a reinforced implant',
 '  Matching slots:    left eye, right eye',
 '  Your class score:  1200',
 '  Candidate ports       : 4 total, 2 filled, weighted score +160',
 '  Open slot:         NO',
 '  Current matches:',
 '    an old implant [left eye] - score 900',
 '    another implant [right eye] - score 1100',
 '  Best target:       an old implant [left eye]',
 '  Target ports          : 3 total, 3 filled, weighted score +210',
 '  Verdict:           a reinforced implant is better than an old implant.',
 '  Reason:            + spec proc',
 '  Reason:            - current item has sanctuary',
 '  Note:              Variant item detected - live score may differ from base prototype score.',
 '',
 '  Candidate score details: a reinforced implant',
 '    damroll +100               +300',
 '    damroll +20                 +60',
 '    damage reduction +40        +80',
 '    module damroll +10           +30',
 '    armor class -10              +40',
 '    leech +7                      +7',
 '    special proc                +300',
 '    Final class score           1200',
 '',
 '  Current target score details: an old implant',
 '    damroll +90                 +270',
 '    damage reduction +50        +100',
 '    module damroll +20           +60',
 '    armor class -5               +20',
 '    mana +100                   +100',
 '    sanctuary                    +90',
 '    Final class score            900'
];
const copy=()=>[...lines];

test('server live report: exact target, signed raw modifiers, class weights distinct from actual stats, reasons and components',()=>{
 const r=parseReport(lines);assert.ok(r);assert.equal(r.candidate,'a reinforced implant');assert.equal(r.score,1200);
 assert.equal(r.target.score,900);assert.equal(r.matches.length,2);
 assert.equal(r.candidateDetail.rows.get('damroll').raw,120);
 assert.equal(r.candidateDetail.rows.get('damroll').score,360);
 assert.equal(r.candidateDetail.rows.get('module damroll').raw,10);
 assert.equal(r.components[0].filled,2);
 const summary=formatReport(r);
 assert.match(summary,/increase 300 score points/);assert.match(summary,/Replacement target: an old implant, left eye/);
 assert.match(summary,/Candidate advantage: spec proc/);assert.match(summary,/Current advantage: current item has sanctuary/);
 assert.match(summary,/Variant item/);
 assert.match(summary,/Matched damroll: increase 90 weighted score points; raw modifier increase 30/);
 assert.match(summary,/Matched module damroll: decrease 30 weighted score points; raw modifier decrease 10/);
 assert.match(formatReport(r,'extras'),/Target ports: 3 of 3 filled/);
 const stats=formatReport(r,'stats');
 assert.match(stats,/damroll: candidate \+120; current \+90; increase 30/);
 assert.match(stats,/module damroll: candidate \+10; current \+20; decrease 10/);
 assert.match(stats,/damage reduction: candidate \+40; current \+50; decrease 10/);
 assert.match(stats,/armor class: candidate -10; current -5; decrease 5/);
 assert.match(stats,/mana: candidate unreported; current \+100/);
 assert.match(stats,/leech: candidate \+7; current unreported/);
 assert.doesNotMatch(stats,/spec proc: candidate/);
 assert.match(formatReport(r,'score'),/damroll: candidate \+360; current \+270; increase 90/);
 assert.doesNotMatch(formatReport(r,'stats','offense'),/damage reduction:|armor class:/);
 assert.match(formatReport(r,'stats','defense'),/damage reduction:/);
 assert.match(formatReport(r,'slots'),/right eye: another implant/);
});

test('missing header, incomplete ordered core, unverifiable target/verdict and malformed scores are rejected',()=>{
 for(const l of [
  lines.slice(1), lines.slice(0,7),
  lines.map(v=>v.replace('Best target:       an old implant [left eye]','Best target:       an old implant [right eye]')),
  lines.map(v=>v.replace('is better than an old implant.','is better than another implant.')),
  lines.map(v=>v.replace('Your class score:  1200','Your class score:  null'))
 ])assert.equal(parseReport(l),null);
 const partial=parseReport(lines.slice(0,16));assert.ok(partial);
 assert.match(formatReport(partial,'stats'),/Complete weighted breakdown unavailable/);
 const bad=parseReport(lines.map(v=>v.replace('Final class score            900','Final class score           9999')));
 assert.equal(bad.targetDetail.complete,false);
 assert.match(formatReport(bad,'score'),/Complete weighted breakdown unavailable/);
});

test('open slot and no equipped target are not mistaken for zero attributes or wear eligibility',()=>{
 const r=parseReport(['Compare: a tattoo','Matching slots: Tattoo lower back','Your class score: 0','Open slot: YES','Current matches: (nothing equipped in a matching slot)','Verdict: You have an open matching slot for this item.','Candidate score details: a tattoo','No weighted score contributors found.','Final class score 0']);
 assert.ok(r);assert.equal(r.target,null);assert.equal(r.score,0);
 assert.match(formatReport(r),/not proof of wear eligibility/);
 assert.match(formatReport(r,'slots'),/No equipped matching item/);
 assert.match(formatReport(r,'stats'),/No reported values/);
});

test('bounded fragmented capture, quiet until exact final score, fresh attempts, prompt boundaries and failure handling',()=>{
 const c=new ComparisonCapture();c.push(lines.join('\n')+'\n',0);assert.equal(c.last,null);
 c.start(100,'test');
 const str='unrelated prompt\r\n'+lines.join('\r\n')+'\r\n';
 for(let i=0;i<str.length;i+=19)c.push(str.slice(i,i+19),200);
 assert.ok(c.last);assert.equal(c.pending,false);assert.equal(c.last.target.score,900);
 c.start(300);c.boundary(310);assert.equal(c.pending,true);assert.equal(c.last,null);
 c.push(lines.slice(0,12).join('\n')+'\n',320);c.boundary(330);
 assert.ok(c.last);assert.equal(c.last.candidateDetail.complete,false);
 c.start(400);c.push('You do not seem to be carrying that.\r\n',401);assert.match(c.status,/failed/);assert.equal(c.pending,false);assert.equal(c.last,null);
 c.start(500);c.push('Compare: unfinished\n',501);c.boundary(502);assert.match(c.status,/incomplete/);
 c.start(600);c.expire(30601);assert.equal(c.pending,false);assert.match(c.status,/30 seconds/);
 c.start(700);c.push('x'.repeat(MAX_BYTES+1),701);assert.equal(c.pending,false);assert.match(c.status,/limit/);
});

test('retained history uses latest header only, ignores own comparison feedback, and never substitutes earlier report for partial latest',()=>{
 const es=lines.map((text,i)=>({text:text.trim(),seq:i+1,source:'terminal'}));
 es.push({text:'Compare: bogus',source:'client:comparison-command',seq:100});
 assert.equal(retainedReport(es).candidate,'a reinforced implant');
 es.push({text:'Compare: newest not finished',source:'terminal',seq:101});
 assert.equal(retainedReport(es),null);
 assert.equal(retainedReport(es,102),null);
});

test('safe explicit request grammar and page/filter validation; no injected commands',()=>{
 const p=(...args)=>planCommand(args,'~');
 assert.equal(p('item','2.iron band').request,'compare explain 2.iron band');
 assert.equal(p('shop','3','leftfinger').request,'compare explain shop 3 leftfinger');
 assert.equal(p('summary').action,'summary');assert.equal(p().action,'summary');
 assert.equal(p('stats','defense').filter,'defense');assert.equal(p('found','upgrade','2').page,2);
 for(const args of [['item','x;kill'],['item','x\nlook'],['item','{x}'],['shop','1;look'],['shop','0'],['shop','2','x;y'],['clear'],['stats','unknown'],['found','all','0']])assert.equal(p(...args).ok,false);
 assert.match(p('help').message,/~compare stats/);
});

test('server Foundlist honors verdict, paging, remort requirement, truncation and stale zone',()=>{
 const snapshot=normalizeInfo({schema:1,zone:{vnum:1400,name:'Crater'},summary:{truncated:true},items:Array.from({length:24},(_,i)=>({vnum:140000+i,name:'item '+i,verdict:i===23?'needs-remorts':'upgrade',minRemorts:1500}))});
 const p=foundlistReport(snapshot,'upgrade',2,1400);
 assert.equal(p.ok,true);assert.match(p.message,/23 returned matching items; page 2 of 3/);assert.match(p.message,/minimum remorts 1,500/);assert.match(p.message,/truncated/);
 assert.equal(foundlistReport(snapshot,'upgrade',4,1400).ok,false);
 assert.equal(foundlistReport(snapshot,'all',1,1200).ok,false);
 assert.match(foundlistReport(snapshot,'unusable',1,1400).message,/needs remorts/);
});

test('session manager routing direct only, custom prefix and a11y alias, no deliveries before explicit renderer request',()=>{
 const events=[];const m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}});const s=m.createSession({name:'Main'});
 const send=c=>m.dispatchInput(s.id,c),access=()=>events.filter(e=>e.type==='accessibility-command');
 assert.deepEqual(send('~compare item {iron band}').deliveries,[]);
 assert.deepEqual(access().at(-1).payload,{operation:'equipment-compare-local',args:['item','iron band']});
 send('~a11y compare stats defense');assert.deepEqual(access().at(-1).payload,{operation:'equipment-compare-local',args:['stats','defense']});
 send('~alias {bad} {~compare item ring}');const n=access().length;send('bad');send('~2 {~compare shop 1}');assert.equal(access().length,n);
 assert.match(clientCommandHelp('compare','~').join('\n'),/~compare stats/);
});

test('renderer real output pipeline: single existing request, split colored raw response/background capture, no auto speech, reader category and draft',async()=>{
 const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
 const w=dom.window;
 try {
  for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireEquipmentComparison:'equipment-comparison',NukeFireFoundlist:'foundlist',NukeFireClientCommands:'client-command-parser'}))w[name]=require('../src/'+path);
  installFakeXterm(dom);const spoken=[],sent=[];
  w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async c=>{sent.push(c);return{ok:true}},onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
  w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
    window.p={active:()=>activeSessionRecord(),bg:()=>ensureSessionRecord({id:'bg',connected:true}),
      compare:handleLocalEquipmentComparisonCommand,text:appendMudText,bgText:appendTextToInactiveSession,
      activate(record){captureActiveSessionState();state.sessions.activeId=record.id;restoreSessionState(record);},
      start(spoken){state.connected=true;activeSessionRecord().connected=true;state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;state.accessibility.announceImportant=true;selfVoice={speak:(text,opts)=>spoken.push({text,opts}),write(){},setSession(){},interrupt(){}};},
      native(){state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;},
      secure(on){state.remoteEcho=on;activeSessionRecord().remoteEcho=on;},
      identity(name){updateEquipmentComparisonIdentity(activeSessionRecord(),name);}
    };`);
  const p=w.p;p.start(spoken);
  const a=p.active(),b=p.bg(),input=w.document.querySelector('#command');
  input.focus();input.value='draft';
  assert.equal(a.equipmentComparison,undefined);
  await p.compare(['item','iron band']);assert.equal(sent[0],'compare explain iron band');assert.equal(sent.length,1);
  assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);
  assert.equal((await p.compare(['summary'])).ok,false);spoken.length=0;
  const report=lines.join('\r\n').replace('Compare:','\x1b[33mCompare:\x1b[0m')+'\r\n';
  p.activate(b);p.bgText(a,report.slice(0,130));p.bgText(a,report.slice(130));
  assert.ok(a.equipmentComparison.last);assert.equal(b.equipmentComparison,undefined);
  assert.equal(spoken.length,0);
  assert.equal((await p.compare(['summary'])).ok,false);
  p.activate(a);input.focus();input.value='draft';
  spoken.length=0;const result=await p.compare(['stats','defense']);
  assert.match(result.message,/damage reduction: candidate \+40; current \+50; decrease 10/);
  assert.equal(spoken.length,1);assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);
  assert.ok(a.readerHistory.snapshot('comparison').length>0);
  p.native();await p.compare(['summary']);await Promise.resolve();assert.match(w.document.querySelector('#sr-interrupt-announcer').textContent,/increase 300 score points/);
  p.secure(true);assert.equal((await p.compare(['item','x'])).ok,false);p.secure(false);
  assert.equal(sent.length,1);
  p.identity('First');p.identity('Second');assert.equal(a.equipmentComparison.last,null);assert.equal(a.readerHistory.snapshot('comparison').length,0);
  // Existing native compare can be read explicitly from retained display text.
  p.text(lines.join('\r\n')+'\r\n');const retained=await p.compare(['review']);
  assert.match(retained.message,/retained display text; substitutions may alter it/);
  await p.compare(['clear','confirm']);assert.equal(a.equipmentComparison.last,null);
  assert.equal(sent.length,1);
 }finally{await new Promise(setImmediate);w.close();}
});
