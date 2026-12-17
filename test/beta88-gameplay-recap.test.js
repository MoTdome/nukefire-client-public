'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { GameplayRecapTimeline, parseRecapCommand, LIMITS, MAX_WINDOW_MS } = require('../src/gameplay-recap');
const { GameplayWatchLane, normalizeWatchSettings } = require('../src/gameplay-watches');
const { normalizeSettings } = require('../src/settings-store');
const { SessionManager } = require('../src/session-manager');
const { clientCommandHelp } = require('../src/client-command-help');
const { JSDOM } = require('jsdom');
const { installFakeXterm } = require('./fake-xterm');

test('recap command grammar, strict duration and confirmed clear; persistent opt-in is false by default',()=>{
  assert.deepEqual(parseRecapCommand([]),{action:'query',section:'all',duration:120000});
  assert.equal(parseRecapCommand(['30s']).duration,30000);
  assert.equal(parseRecapCommand(['combat','15m']).duration,900000);
  assert.equal(parseRecapCommand(['details','tells','5m']).detail,true);
  for(const args of [['16m'],['0s'],['-1m'],['combat','2m','extra'],['clear'],['details','random'],['off','extra']]) assert.equal(parseRecapCommand(args),null);
  assert.equal(parseRecapCommand(['clear','confirm']).action,'clear');
  assert.equal(normalizeSettings({}).accessibility.gameplayRecapEnabled,false);
  assert.equal(normalizeSettings({accessibility:{gameplayRecapEnabled:true}}).accessibility.gameplayRecapEnabled,true);
  assert.equal(normalizeSettings({accessibility:{gameplayRecapEnabled:'true'}}).accessibility.gameplayRecapEnabled,false);
});

test('one semantic lane captures recap without rules, initial values and received windows, never raises alerts',()=>{
  const l = new GameplayWatchLane();
  l.configure(normalizeWatchSettings());
  const t = new GameplayRecapTimeline(1000); l.timeline=t;
  const packet=(name,body,now)=>l.packet(name,body,{},now);
  assert.deepEqual(packet('Char.Vitals',{hp:90,mhp:100,mana:0,mmana:100},1100),[]);
  packet('Char.Vitals',{hp:20,mhp:100},1200);
  packet('Char.Vitals',{hp:20,mhp:100},1300);
  packet('Char.Vitals',{hp:20,mhp:100},7000);
  packet('NukeFire.Telemetry',{damcon_bps:6600,dps:20},7100);
  packet('NukeFire.Combat',{schema:1,out:{damage:100,kills:1},in:{damage:50,deaths:0}},7200);
  packet('NukeFire.Combat',{schema:1,out:{damage:200,kills:0},in:{damage:100,deaths:0}},7300);
  packet('NukeFire.Combat',{out:{damage:9999}},7400);
  packet('NukeFire.Loot.Event',{schema:1,kind:'item',item:{name:'Ember Core'}},7500);
  packet('NukeFire.Loot.Event',{schema:1,kind:'credits',amount:25},7600);
  packet('Room.Info',{num:1,name:'Vault'},7700);
  packet('Room.Info',{num:2,name:'Road'},7800);
  packet('NukeFire.Affects',{effects:[{spell:'shield'}]},7900);
  packet('NukeFire.Affects',{effects:[{spell:'shield'},{spell:'poison'}]},8000);
  l.communication({channel:'tell',text:'Satan tells you: hello'},8100);
  assert.equal(l.events.length,0); assert.equal(l.alerts.length,0);
  const result=t.query({section:'all',duration:10000},8200);
  assert.match(result,/Partial history/);
  assert.match(result,/300 outgoing damage, 150 incoming damage, 1 kills, 0 deaths/);
  assert.match(result,/Health percent: latest observed 20, low 20, high 90/);
  assert.match(result,/Mana percent: latest observed 0/);
  assert.match(result,/DAMCON percent: latest observed 66/);
  assert.match(result,/1 item events, 25 credits/);
  assert.match(result,/Rooms: 1 observed changes/);
  assert.match(result,/Affects gained: 1. Latest: poison/);
  assert.match(result,/Communications: 1 messages/); assert.doesNotMatch(result,/Satan tells/);
  assert.match(t.query({section:'tells',duration:10000},8200),/Satan tells you: hello/);
  assert.doesNotMatch(t.query({section:'loot',duration:10000},8200),/Health percent/);
  assert.match(t.query({section:'combat',duration:10000},8200),/Whole received windows/);
  assert.doesNotMatch(t.query({section:'combat',duration:10000},8200),/Ember Core/);
  assert.match(t.query({section:'all',duration:10000,detail:true},8200),/Showing latest 10 of /);
});

test('separate rings preserve rare messages through combat flood and report partial only for relevant sections',()=>{
  const t=new GameplayRecapTimeline(0);
  t.record({field:'comm',channel:'tell',value:'Important tell'},100);
  for(let i=0;i<LIMITS.combat+10;i++) t.record({field:'combat',outgoing:1},200+i);
  assert.equal(t.rings.combat.length,LIMITS.combat);
  assert.match(t.query({section:'combat',duration:10000},10000),/older combat events were evicted/);
  const msg=t.query({section:'tells',duration:10000},10000);
  assert.match(msg,/Important tell/); assert.doesNotMatch(msg,/evicted/);
  assert.match(t.query({section:'all',duration:MAX_WINDOW_MS},MAX_WINDOW_MS-1),/recording started after requested time/);
  assert.doesNotMatch(t.query({section:'tells',duration:1000},MAX_WINDOW_MS+1),/Important tell/);
});

test('catch-up cursor handles same-millisecond events without replay; missing samples and resync do not invent change',()=>{
  const t=new GameplayRecapTimeline(100);
  t.record({field:'loot',value:'first'},200);
  t.mark(200);
  t.record({field:'loot',value:'second'},200);
  assert.match(t.query({missed:true},200),/second/);
  assert.doesNotMatch(t.query({missed:true},200),/second/);
  t.record({field:'loot',value:'third'},200);
  assert.match(t.query({missed:true},200),/third/);
  t.sample('hp',80,300);t.sample('hp',null,301);t.sample('hp',10,302);
  assert.equal(t.rings.vitals.values().at(-1).previous,undefined);
  t.resetSamples();t.sample('hp',5,303);
  assert.equal(t.rings.vitals.values().at(-1).previous,undefined);
  t.clear(500);assert.equal(t.rings.loot.length,0);assert.equal(t.rings.vitals.length,0);
});

test('recap does not change watch IDs, first sample silence, matches or cooldowns',()=>{
  const config=normalizeWatchSettings({rules:[{name:'Low',field:'hp',operator:'below',value:30}]});
  const run=recording=>{
    const l=new GameplayWatchLane();l.configure(config);
    if(recording)l.timeline=new GameplayRecapTimeline(1000);
    const send=(hp,now)=>l.packet('Char.Vitals',{hp,mhp:100},{},now);
    const matches=[...send(90,1100),...send(20,1200),...send(90,1300),...send(20,1400)];
    return {matches,events:l.snapshot(),recap:l.timeline};
  };
  const old=run(false),next=run(true);
  assert.deepEqual(next.matches,old.matches);assert.deepEqual(next.events,old.events);
  assert.equal(next.recap.rings.watches.length,1);
});

test('starting a recap while watches already hold room and affect state never invents pre-recording changes',()=>{
  const l=new GameplayWatchLane();l.configure(normalizeWatchSettings({rules:[{name:'Room',field:'room',operator:'contains',value:'Vault'},{name:'Affect',field:'affect',operator:'contains',value:'poison'}]}));
  l.packet('Room.Info',{num:1,name:'Old'},{},100);
  l.packet('NukeFire.Affects',{effects:[]},{},100);
  l.timeline=new GameplayRecapTimeline(200);
  assert.equal(l.packet('Room.Info',{num:2,name:'Vault'},{},300).length,1);
  assert.equal(l.packet('NukeFire.Affects',{effects:[{spell:'poison'}]},{},300).length,1);
  assert.equal(l.timeline.rings.room.values()[0].observed,true);
  assert.equal(l.timeline.rings.affect.length,0);
  l.packet('NukeFire.Affects',{effects:[{spell:'poison'},{spell:'shield'}]},{},400);
  assert.equal(l.timeline.rings.affect.values()[0].value,'shield');
});
test('local command routes with custom prefix and alias, automation cannot read or mutate timeline',()=>{
  const events=[];const m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}});const s=m.createSession({name:'Main'});
  const send=c=>m.dispatchInput(s.id,c);const access=()=>events.filter(e=>e.type==='accessibility-command');
  assert.deepEqual(send('~recap combat 2m').deliveries,[]);
  assert.deepEqual(access().at(-1).payload,{operation:'recap-local',args:['combat','2m']});
  send('~a11y recap on');assert.deepEqual(access().at(-1).payload,{operation:'recap-local',args:['on']});
  send('~alias {bad} {~recap off}');const count=access().length;send('bad');send('~2 {~recap missed}');assert.equal(access().length,count);
  assert.match(clientCommandHelp('recap','~').join('\n'),/~recap details/);
});

test('renderer opt-in, quiet capture, communication pairing, session separation, review/focus and clear',async()=>{
  const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
  const w=dom.window;
  try{
    for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireGameplayWatches:'gameplay-watches',NukeFireGameplayRecap:'gameplay-recap',NukeFireTelemetry:'telemetry'}))w[name]=require('../src/'+path);
    installFakeXterm(dom);const spoken=[],sent=[];
    w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async()=>({ok:true}),onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
    w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
      window.p={active:()=>activeSessionRecord(),bg:()=>ensureSessionRecord({id:'bg',connected:true}),
        recap:handleLocalRecapCommand,packet:applyGmcp,bgPacket:storeInactiveGmcp,text:appendMudText,
        activate(record){captureActiveSessionState();state.sessions.activeId=record.id;restoreSessionState(record);},
        start(spoken){state.connected=true;activeSessionRecord().connected=true;state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;state.accessibility.announceImportant=true;selfVoice={speak:text=>spoken.push(text),write(){},setSession(){}};},
        native(){state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;},
        changeCharacter(name){ingestGameplayWatchPacket(activeSessionRecord(),'Char.Status',{name},state.gmcp);}
      };`);
    const p=w.p;p.start(spoken);
    const hp=n=>({packageName:'Char.Vitals',body:{hp:n,mhp:100}});
    p.packet(hp(100));assert.equal(p.active().gameplayWatchLane,undefined);
    assert.equal(p.recap(['on']).ok,true);spoken.length=0;
    const active=p.active(),background=p.bg();p.packet(hp(90));p.packet(hp(50));p.bgPacket(background,hp(10));
    p.packet({packageName:'Comm.Channel',body:{chan:'ssf',player:'Satan',msg:'[SSF] Satan: hello'}});
    p.text('[SSF] Satan: hello\r\n');
    assert.equal(active.gameplayWatchLane.timeline.rings.comm.length,1);
    assert.equal(background.gameplayWatchLane.timeline.rings.comm.length,0);
    assert.equal(active.gameplayWatchLane.timeline.rings.vitals.values().at(-1).value,50);
    assert.equal(background.gameplayWatchLane.timeline.rings.vitals.values().at(-1).value,10);
    assert.equal(spoken.length,0);
    const input=w.document.querySelector('#command');input.focus();input.value='draft';
    const result=p.recap(['combat','2m']);assert.match(result.message,/latest observed 50/);
    assert.equal(spoken.length,1);assert.equal(active.readerHistory.snapshot('recap').length,result.message.split('\n').length);
    assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);
    assert.equal(active.gameplayWatchLane.timeline.rings.comm.length,1,'recap output not a gameplay event');
    p.activate(background);assert.match(p.recap(['vitals']).message,/latest observed 10/);
    p.native();p.recap(['loot']);await Promise.resolve();
    assert.match(w.document.querySelector('#sr-interrupt-announcer').textContent,/Recap loot/);
    p.changeCharacter('First');p.changeCharacter('Second');
    assert.equal(background.gameplayWatchLane.timeline.rings.vitals.length,0);
    assert.equal(background.readerHistory.snapshot('recap').length,0);
    p.recap(['off']);assert.equal(active.gameplayWatchLane.timeline,null);assert.equal(background.gameplayWatchLane.timeline,null);
    assert.equal(active.readerHistory.snapshot('recap').length,0);assert.deepEqual(sent,[]);
  }finally{w.close();}
});
