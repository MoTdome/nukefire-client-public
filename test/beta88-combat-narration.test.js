'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { TacticalNarrator, normalizeNarrationSettings, planNarrationCommand, MAX_HISTORY } = require('../src/combat-narration');
const { normalizeSettings } = require('../src/settings-store');
const { SessionManager } = require('../src/session-manager');
const { clientCommandHelp } = require('../src/client-command-help');
const { JSDOM } = require('jsdom');
const { installFakeXterm } = require('./fake-xterm');

const narrator = (extra={})=>new TacticalNarrator({enabled:true,...extra});
const opp=(hp,id=101,name='a mutant')=>({name,instance_id:id,hp,mhp:100});
const vitals=(hp,opponent=opp(100),mana=100)=>({hp,mhp:100,mana,mmana:100,opponent});
const telemetry=(dps,damcon_bps,position='fighting')=>({position,dps,damcon_bps});
const packet=(l,name,body,time,snapshot={})=>l.packet(name,body,snapshot,time);

test('narration settings isolated, opt-in and strict, command grammar and topics',()=>{
  assert.equal(normalizeSettings({}).accessibility.combatNarration.enabled,false);
  assert.equal(normalizeNarrationSettings({enabled:'true',interval:2,mode:'loud'}).enabled,false);
  const p=(args,s={})=>planNarrationCommand(s,args,'~');
  assert.match(p(['help']).message,/~narrate topic/);
  assert.equal(p(['on']).settings.enabled,true);
  assert.equal(p(['mode','detailed']).settings.mode,'detailed');
  assert.equal(p(['output','history']).settings.output,'history');
  assert.equal(p(['interval','auto']).settings.interval,null);
  assert.equal(p(['interval','30']).settings.interval,30);
  const s=p(['topic','dps','off'],{enabled:true}).settings;
  assert.deepEqual(normalizeSettings({accessibility:{combatNarration:s}}).accessibility.combatNarration,s);
  assert.equal(s.topics.dps,false);assert.equal(s.topics.target,true);
  for(const args of [['interval','2'],['interval','31'],['interval','5.0'],['topic','bogus','on'],['clear'],['on','extra'],['mode','loud']]) assert.equal(p(args).ok,false);
  assert.equal(p(['clear','confirm']).action,'clear');
  const disabled=new TacticalNarrator();assert.deepEqual(packet(disabled,'Char.Vitals',vitals(10),100),[]);assert.match(disabled.now(),/No current/);
});

test('only actual combat transitions; first, duplicate, malformed and missing values never create alerts',()=>{
  const l=narrator();
  assert.deepEqual(packet(l,'Char.Vitals',vitals(100,null),100),[]);
  assert.deepEqual(packet(l,'Char.Vitals',vitals(30,null),200),[]);
  assert.match(packet(l,'Char.Vitals',vitals(90,opp(100)),300)[0].text,/Target a mutant/);
  const events=packet(l,'Char.Vitals',vitals(29,opp(9),9),400);
  assert.equal(events.length,3);
  assert.match(events.find(e=>e.topic==='target').text,/9 percent/);
  assert.match(events.find(e=>e.topic==='health').text,/29 percent/);
  assert.match(events.find(e=>e.topic==='mana').text,/9 percent/);
  assert.deepEqual(packet(l,'Char.Vitals',vitals(29,opp(9),9),500),[]);
  packet(l,'Char.Vitals',{hp:null,mhp:100,opponent:{name:'a mutant',instance_id:101,hp:null,mhp:100}},600);
  assert.deepEqual(packet(l,'Char.Vitals',vitals(2,opp(1),1),700),[]);
  assert.match(packet(l,'Char.Vitals',vitals(90,opp(90,102)),800)[0].text,/Target a mutant/);
  assert.match(packet(l,'Char.Vitals',vitals(90,null),900)[0].text,/No current opponent reported/);
  assert.doesNotMatch(l.recent().join(' '),/victory|defeated/);
  assert.deepEqual(packet(l,'Char.Vitals',{hp:40,mhp:100},1000),[]);
  assert.deepEqual(packet(l,'Char.Vitals',vitals(5,opp(5)),1100),[]);
});

test('detail controls, per-topic filtering, bounded cooldown and stable target identity',()=>{
  const l=narrator({mode:'brief',topics:{mana:false}});
  packet(l,'Char.Vitals',vitals(100,opp(100)),100);
  assert.deepEqual(packet(l,'Char.Vitals',vitals(49,opp(49),9),200),[]);
  assert.equal(packet(l,'Char.Vitals',vitals(29,opp(24),9),300).length,2);
  packet(l,'Char.Vitals',vitals(80,opp(80),100),400);
  assert.deepEqual(packet(l,'Char.Vitals',vitals(29,opp(24),9),500),[]);
  assert.equal(packet(l,'Char.Vitals',vitals(80,opp(80),100),16000).length,0);
  assert.equal(packet(l,'Char.Vitals',vitals(29,opp(24),9),16100).length,2);
  l.configure({enabled:true,mode:'detailed'});assert.equal(packet(l,'Char.Vitals',vitals(90),17000).length,0);
  assert.equal(packet(l,'Char.Vitals',vitals(70,opp(70),45),18000).length,3);
  l.reset();
  packet(l,'Char.Vitals',vitals(100,{name:'same',hp:100,mhp:100}),19000);
  assert.deepEqual(packet(l,'Char.Vitals',vitals(100,{name:'same',hp:2,mhp:100}),20000),[]);
});

test('DAMCON precision, zero DPS and fighting-only comparisons; no stale target across rooms',()=>{
  const l=narrator();
  const send=(body,t)=>packet(l,'NukeFire.Telemetry',body,t);
  send(telemetry(1000,8765,'standing'),100);
  assert.deepEqual(send(telemetry(100,6000),200),[]);
  const result=send(telemetry(0,4843),300);
  assert.match(result.find(e=>e.topic==='dps').text,/down to 0/);
  assert.match(result.find(e=>e.topic==='damcon').text,/48.43 percent/);
  assert.match(l.now(),/48.43 percent/);
  assert.deepEqual(send(telemetry(10,5000,'standing'),400),[]);
  assert.deepEqual(send(telemetry(0,1000),500),[]);
  send({position:'fighting',dps:null,damcon_bps:null},600);
  assert.deepEqual(send(telemetry(0,0),700),[]);
  l.reset();
  packet(l,'Room.Info',{num:1},800);
  packet(l,'Char.Vitals',vitals(90,opp(90)),900);
  packet(l,'Room.Info',{num:2},1000);
  assert.deepEqual(packet(l,'Char.Vitals',vitals(90,opp(9)),1100),[]);
});

test('group independent identity, no initial warnings on joins; actual kill windows, bounded memory',()=>{
  const l=narrator(),snapshot={char:{status:{name:'Me'}}};
  packet(l,'Char.Vitals',vitals(100),1);
  const group=(members,t)=>packet(l,'Group',{members:members.map(([name,hp])=>({name,info:{hp,mhp:100}}))},t,snapshot);
  assert.deepEqual(group([['Me',90],['Ally',90]],100),[]);
  assert.match(group([['Me',5],['Ally',29],['New',5]],200)[0].text,/Ally health 29/);
  assert.deepEqual(group([['Me',5],['New',5]],300),[]);
  assert.deepEqual(group([['Ally',5]],400),[]);
  assert.deepEqual(packet(l,'NukeFire.Combat',{schema:2,out:{kills:9}},500),[]);
  assert.match(packet(l,'NukeFire.Combat',{schema:1,out:{kills:2}},600)[0].text,/2 kills reported/);
  for(let i=0;i<2000;i++) packet(l,'NukeFire.Combat',{schema:1,out:{kills:1}},700+i);
  assert.equal(l.history.length,MAX_HISTORY);assert.equal(l.recent().length,10);
  assert.ok(l.cooldowns.size<=256);
});

test('speech cadence, priority quiet period across packets, no replay, history-only mode',()=>{
  const l=narrator({mode:'detailed',interval:3});
  packet(l,'Char.Vitals',vitals(100),100);
  const events=packet(l,'Char.Vitals',vitals(20,opp(20),20),200);
  assert.equal(l.selectSpeech(events,{now:200,allowed:true,priority:true}).length,0);
  const kills=t=>packet(l,'NukeFire.Combat',{schema:1,out:{kills:1}},t);
  assert.equal(l.selectSpeech(kills(1000),{now:1000,allowed:true}).length,0);
  assert.equal(l.selectSpeech(kills(3300),{now:3300,allowed:false}).length,0);
  assert.equal(l.selectSpeech([],{now:9000,allowed:true}).length,0);
  assert.equal(l.selectSpeech(kills(9100),{now:9100,allowed:true}).length,1);
  assert.equal(l.selectSpeech(kills(9200),{now:9200,allowed:true}).length,0);
  assert.equal(l.history.length,7);
  l.configure({enabled:true,output:'history'});
  assert.deepEqual(l.selectSpeech(kills(15000),{now:15000,allowed:true}),[]);
  l.configure({enabled:false});assert.equal(l.history.length,0);
});

test('local command and alias honor custom prefix; no automation or game deliveries',()=>{
  const events=[];const m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}});const s=m.createSession({name:'Main'});
  const send=c=>m.dispatchInput(s.id,c);const access=()=>events.filter(e=>e.type==='accessibility-command');
  assert.deepEqual(send('~narrate topic dps off').deliveries,[]);
  assert.deepEqual(access().at(-1).payload,{operation:'narration-local',args:['topic','dps','off']});
  send('~a11y narrate on');assert.deepEqual(access().at(-1).payload,{operation:'narration-local',args:['on']});
  send('~alias {bad} {~narrate off}');const count=access().length;send('bad');send('~2 {~narrate recent}');assert.equal(access().length,count);
  assert.match(clientCommandHelp('narrate','~').join('\n'),/~narrate topic/);
});

test('renderer integrates safety, watch priority, per-session history, native and NF Voice without focus or server requests',async()=>{
  const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
  const w=dom.window;
  try {
    for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireGameplayWatches:'gameplay-watches',NukeFireGameplayRecap:'gameplay-recap',NukeFireTelemetry:'telemetry',NukeFireCombatNarration:'combat-narration',NukeFireReaderSafety:'reader-safety'}))w[name]=require('../src/'+path);
    installFakeXterm(dom);
    const spoken=[],sent=[];
    w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async()=>({ok:true}),onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
    w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
      window.p={active:()=>activeSessionRecord(),bg:()=>ensureSessionRecord({id:'bg',connected:true}),
        narrate:handleLocalNarrationCommand,watch:handleLocalWatchCommand,packet:applyGmcp,bgPacket:storeInactiveGmcp,
        activate(record){captureActiveSessionState();state.sessions.activeId=record.id;restoreSessionState(record);},
        start(spoken){state.connected=true;activeSessionRecord().connected=true;state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;state.accessibility.announceImportant=true;state.accessibility.readerSafetyAlertsEnabled=true;selfVoice={speak:(text,opts)=>spoken.push({text,opts}),write(){},setSession(){}};},
        safety(enabled){state.accessibility.readerSafetyAlertsEnabled=enabled;},
        mute(enabled){state.accessibility.selfVoiceMuted=enabled;},
        native(){state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;},
        changeCharacter(name){ingestTacticalNarration(activeSessionRecord(),'Char.Status',{name},state.gmcp);},
        reset(){resetTacticalNarrationSnapshot(activeSessionRecord(),state.gmcp);}
      };`);
    const p=w.p; p.start(spoken);let clock=100000;w.Date.now=()=>clock;
    const v=(hp,enemy=100,id=101)=>({packageName:'Char.Vitals',body:vitals(hp,opp(enemy,id))});
    const kills=()=>({packageName:'NukeFire.Combat',body:{schema:1,out:{kills:1}}});
    p.packet(v(100));assert.equal(p.active().tacticalNarrator,undefined);
    p.narrate(['on']);spoken.length=0;
    const active=p.active(),bg=p.bg();p.packet(v(90));clock+=6000;p.packet(v(20,20));
    assert.ok(active.readerHistory.snapshot('tactical').length>=2);
    assert.equal(spoken.length,1,'safety owns the packet');
    assert.equal(spoken[0].opts.interrupt,true);
    clock+=100;p.packet(kills());assert.equal(spoken.length,1,'priority quiet period');
    clock+=6000;p.packet(kills());assert.equal(spoken.length,2);assert.match(spoken[1].text,/kill reported/);assert.equal(spoken[1].opts.interrupt,false);
    p.bgPacket(bg,v(100));clock+=6000;p.bgPacket(bg,v(40,40));
    assert.equal(spoken.length,2);assert.equal(bg.readerHistory.snapshot('tactical').length,2);
    p.mute(true);clock+=6000;p.packet(kills());assert.equal(spoken.length,2);p.mute(false);
    p.safety(false);
    p.watch(['add','danger','hp','below','50']);spoken.length=0;
    p.packet(v(100));clock+=6000;p.packet(v(40,40));assert.equal(spoken.length,1);assert.match(spoken[0].text,/Watch danger/);
    clock+=100;p.packet(kills());assert.equal(spoken.length,1);
    const input=w.document.querySelector('#command');input.focus();input.value='draft';
    p.activate(bg);assert.match(p.narrate(['now']).message,/40 percent/);
    input.focus();input.value='draft';
    p.native();p.narrate(['recent']);await Promise.resolve();
    assert.match(w.document.querySelector('#sr-interrupt-announcer').textContent,/health/);assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);
    clock+=6000;p.packet(kills());await Promise.resolve();
    assert.match(w.document.querySelector('#sr-announcer').textContent,/kill reported/);
    const count=bg.readerHistory.snapshot('tactical').length;p.reset();assert.equal(bg.readerHistory.snapshot('tactical').length,count);
    assert.match(p.narrate(['now']).message,/No current/);
    p.changeCharacter('First');p.changeCharacter('Second');assert.equal(bg.readerHistory.snapshot('tactical').length,0);
    p.narrate(['off']);assert.equal(active.tacticalNarrator,undefined);assert.equal(bg.tacticalNarrator,undefined);
    assert.equal(active.readerHistory.snapshot('tactical').length,0);assert.deepEqual(sent,[]);
  }finally{await new Promise(setImmediate);w.close();}
});
