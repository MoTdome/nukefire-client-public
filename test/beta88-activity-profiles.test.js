'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PRESETS,MAX_CUSTOM,TOPICS,normalizeProfiles,findProfile,planCommand,eligibleTactical,permitsWatch}=require('../src/activity-profiles');
const {TacticalNarrator,normalizeNarrationSettings}=require('../src/combat-narration');
const {normalizeSettings}=require('../src/settings-store');
const {SessionManager}=require('../src/session-manager');
const {clientCommandHelp}=require('../src/client-command-help');
const {JSDOM}=require('jsdom');
const {installFakeXterm}=require('./fake-xterm');
const base=normalizeNarrationSettings({enabled:true});
const plan=(s,args,active=null,b=base)=>planCommand(s,active,args,'~',b);

test('six immutable presets, strict bounded custom settings, persistence never stores active selections',()=>{
 assert.deepEqual(PRESETS.map(p=>p.id),['grinding','exploring','crafting','grouping','boss','social']);
 assert.ok(Object.isFrozen(PRESETS[0].topics));
 const s=normalizeProfiles({selected:'grinding',custom:[{name:'Boss'},{name:'Off'},{name:'<invalid>'},{name:'Lab run',output:'noise',interval:90,watches:'high',topics:['health','bad','health']},{name:'LAB RUN'},...Array.from({length:32},(_,i)=>({name:'Custom '+i}))]});
 assert.equal(s.custom.length,MAX_CUSTOM);assert.equal(s.selected,undefined);
 assert.deepEqual(s.custom[0],{id:'lab run',name:'Lab run',output:'speech',topics:['health'],interval:null,watches:'high'});
 assert.deepEqual(normalizeSettings({accessibility:{activityProfiles:s}}).accessibility.activityProfiles,s);
 assert.deepEqual(normalizeSettings({}).accessibility.activityProfiles,{custom:[]});
});

test('save a preset copy, modify only custom definition, select/show/remove and preserve base settings',()=>{
 let s=plan({},['save','My Grind','grinding']).settings;
 const old=JSON.stringify(base);
 assert.equal(s.custom[0].interval,12);
 s=plan(s,['set','MY GRIND','topics','health, group']).settings;
 s=plan(s,['set','My Grind','interval','inherit']).settings;
 s=plan(s,['set','My Grind','watches','all']).settings;
 s=plan(s,['set','My Grind','output','history']).settings;
 assert.deepEqual(s.custom[0].topics,['health','group']);assert.equal(s.custom[0].output,'history');
 assert.equal(PRESETS[0].interval,12);assert.equal(PRESETS[0].watches,'high');
 const r=plan(s,['use','my grind']);assert.equal(r.selection,'my grind');assert.match(r.message,/history only/);
 assert.equal(plan(s,['off'],'my grind').selection,null);
 assert.match(plan(s,['list'],'my grind').message,/Active. My Grind/);
 assert.match(plan(s,['show','my grind']).message,/all configured watches/);
 assert.match(plan(s,['status'],'my grind',{enabled:false}).message,/narration off/);
 assert.equal(plan(s,['remove','My Grind','confirm']).settings.custom.length,0);
 assert.equal(JSON.stringify(base),old);
 assert.equal(plan({},['save','Default']).settings.custom[0].topics.length,TOPICS.length);
 for(const args of [['use','missing'],['save','boss'],['save','a;b'],['save','new','missing'],['set','grinding','output','history'],['set','My Grind','topics','any'],['set','My Grind','interval','2'],['set','My Grind','interval','31'],['remove','My Grind'],['use','grinding','extra'],['use','bad\ncommand']])assert.equal(plan(s,args).ok,false,args.join(' '));
});

test('topic filters never remove generated history; master narration/speech and original quiet period remain authoritative',()=>{
 const l=new TacticalNarrator({enabled:true,interval:5});
 const grind=findProfile({},'grinding'),social=findProfile({},'social'),boss=findProfile({},'boss');
 const kills=t=>l.packet('NukeFire.Combat',{schema:1,out:{kills:1}},{},t);
 assert.equal(l.selectSpeech(eligibleTactical(grind,kills(100)),{now:100,allowed:true,minimumInterval:grind.interval}).length,1);
 assert.equal(l.selectSpeech(eligibleTactical(grind,kills(6100)),{now:6100,allowed:true,minimumInterval:grind.interval}).length,0);
 assert.equal(l.selectSpeech(eligibleTactical(social,kills(13000)),{now:13000,allowed:true}).length,0);
 assert.equal(l.history.length,3);
 l.selectSpeech([],{now:14000,priority:true,minimumInterval:social.interval});
 assert.equal(l.selectSpeech(eligibleTactical(boss,kills(17001)),{now:17001,allowed:true,minimumInterval:boss.interval}).length,0);
 assert.equal(l.selectSpeech(eligibleTactical(boss,kills(19001)),{now:19001,allowed:true,minimumInterval:boss.interval}).length,1);
 assert.deepEqual(eligibleTactical(grind,[{topic:'group'},{topic:'health'}]),[{topic:'health'}]);
 assert.equal(l.history.length,5);
 assert.equal(permitsWatch(grind,{priority:'high'}),true);assert.equal(permitsWatch(grind,{priority:'normal'}),false);
 assert.equal(permitsWatch(boss,{priority:'normal'}),true);
 l.configure({enabled:true,output:'history'});assert.equal(l.selectSpeech(kills(23000),{allowed:true,now:23000}).length,0);
 l.configure({enabled:false});assert.equal(kills(24000).length,0);
});

test('direct-only command routing including alternate prefix and a11y alias, no game deliveries or automated mutations',()=>{
 const events=[];const m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}});const s=m.createSession({name:'Main'});
 const send=c=>m.dispatchInput(s.id,c),access=()=>events.filter(e=>e.type==='accessibility-command');
 assert.deepEqual(send('~activity use {Boss}').deliveries,[]);
 assert.deepEqual(access().at(-1).payload,{operation:'activity-local',args:['use','Boss']});
 send('~a11y activity set {My Grind} topics {health group}');
 assert.deepEqual(access().at(-1).payload,{operation:'activity-local',args:['set','My Grind','topics','health group']});
 send('~alias {bad} {~activity off}');const n=access().length;send('bad');send('~2 {~activity use Boss}');assert.equal(access().length,n);
 assert.match(clientCommandHelp('activity','~').join('\n'),/~activity set/);
});

test('renderer: per-tab profiles, filtered tactical and watch speech retained, safety protected, edits update references, no input/focus or network changes',async()=>{
 const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
 const w=dom.window;
 try{
  for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireGameplayWatches:'gameplay-watches',NukeFireGameplayRecap:'gameplay-recap',NukeFireTelemetry:'telemetry',NukeFireCombatNarration:'combat-narration',NukeFireReaderSafety:'reader-safety',NukeFireActivityProfiles:'activity-profiles'}))w[name]=require('../src/'+path);
  installFakeXterm(dom);
  const spoken=[],sent=[],gmcp=[];
  w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async c=>{gmcp.push(c);return{ok:true}},onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
  w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
    window.p={active:()=>activeSessionRecord(),bg:()=>ensureSessionRecord({id:'bg',connected:true}),
      activity:handleLocalActivityCommand,narrate:handleLocalNarrationCommand,watch:handleLocalWatchCommand,
      packet:applyGmcp,bgPacket:storeInactiveGmcp,alert:presentGameplayWatchAlerts,
      activate(record){captureActiveSessionState();state.sessions.activeId=record.id;restoreSessionState(record);},
      start(spoken){state.connected=true;activeSessionRecord().connected=true;state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;state.accessibility.announceImportant=true;state.accessibility.readerSafetyAlertsEnabled=true;selfVoice={speak:(text,opts)=>spoken.push({text,opts}),write(){},setSession(){}};},
      base:()=>JSON.stringify(state.accessibility.combatNarration),defs:()=>JSON.stringify(state.accessibility.activityProfiles),
      secure(on){state.remoteEcho=on;activeSessionRecord().remoteEcho=on;},
      native(){state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;},
      safety(on){state.accessibility.readerSafetyAlertsEnabled=on;}
    };`);
  const p=w.p;p.start(spoken);let now=100000;w.Date.now=()=>now;
  const a=p.active(),b=p.bg(),input=w.document.querySelector('#command');
  const v=(hp,enemy)=>({packageName:'Char.Vitals',body:{hp,mhp:100,mana:100,mmana:100,opponent:{name:'mutant',instance_id:10,hp:enemy,mhp:100}}});
  const kills=()=>({packageName:'NukeFire.Combat',body:{schema:1,out:{kills:1}}});
  input.focus();input.value='draft';
  const initial=p.base();p.activity(['use','social']);assert.equal(p.base(),initial);
  assert.equal(a.activityProfile.id,'social');assert.equal(b.activityProfile,undefined);
  assert.equal(p.packet(kills()),undefined);assert.equal(a.tacticalNarrator,undefined);
  p.narrate(['on']);const enabled=p.base();spoken.length=0;
  p.packet(v(100,100));assert.match(spoken.at(-1).text,/Combat alert/);spoken.length=0;now+=6000;p.packet(v(20,20));
  assert.ok(a.readerHistory.snapshot('tactical').length>=2);
  assert.equal(spoken.length,1,'safety should still speak with social profile');assert.equal(spoken[0].opts.interrupt,true);
  now+=15000;p.packet(kills());assert.equal(spoken.length,1);
  const normal={text:'Normal watch alert',priority:'normal',mode:'both',cue:'hit'};
  const high={text:'High watch alert',priority:'high',mode:'speech'};
  p.alert(a,[normal]);assert.equal(spoken.length,1);assert.ok(a.readerHistory.snapshot('watches').some(e=>e.text===normal.text));
  p.alert(a,[high]);assert.equal(spoken.length,2);assert.match(spoken.at(-1).text,/High watch/);
  const narrator=a.tacticalNarrator,history=narrator.history.length, requests=gmcp.length;
  p.activity(['use','boss']);assert.equal(p.base(),enabled);assert.equal(narrator,a.tacticalNarrator);assert.equal(narrator.history.length,history);
  spoken.length=0;now+=6000;p.packet(kills());assert.equal(spoken.length,1);
  p.bgPacket(b,kills());assert.equal(spoken.length,1);assert.equal(b.readerHistory.snapshot('tactical').length,1);
  p.activity(['save','My profile','grinding']);p.activity(['use','My profile']);
  p.activate(b);assert.equal(b.activityProfile,undefined);p.activity(['use','My profile']);
  p.activity(['set','My profile','output','history']);assert.equal(a.activityProfile.output,'history');assert.equal(b.activityProfile.output,'history');
  p.activity(['remove','My profile','confirm']);assert.equal(a.activityProfile,null);assert.equal(b.activityProfile,null);
  assert.equal(JSON.parse(p.defs()).custom.length,0);
  p.secure(true);assert.equal(p.activity(['use','social']).ok,false);assert.equal(b.activityProfile,null);p.secure(false);
  p.native();input.focus();input.value='draft';p.activity(['use','grouping']);await Promise.resolve();
  assert.match(w.document.querySelector('#sr-interrupt-announcer').textContent,/Active activity: Grouping/);
  assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);
  p.activity(['off']);assert.equal(b.activityProfile,null);assert.equal(p.base(),enabled);
  assert.deepEqual(sent,[]);assert.equal(gmcp.length,requests,'no new GMCP from profile switching, editing or removal');
 }finally{await new Promise(setImmediate);w.close();}
});
