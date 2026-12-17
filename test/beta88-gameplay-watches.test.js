'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { GameplayWatchLane, normalizeWatchSettings, planWatchCommand, MAX_EVENTS, MAX_ALERTS } = require('../src/gameplay-watches');
const { normalizeSettings } = require('../src/settings-store');
const { SessionManager } = require('../src/session-manager');
const { clientCommandHelp } = require('../src/client-command-help');
const { JSDOM } = require('jsdom');
const { installFakeXterm } = require('./fake-xterm');
const rule = (name, field, operator, value, extra = {}) => ({ name, field, operator, value, ...extra });
const lane = (...rules) => { const l = new GameplayWatchLane(); l.configure(normalizeWatchSettings({ rules })); return l; };
const hp = (l, health, t) => l.packet('Char.Vitals', { hp: health, mhp: 100 }, {}, t);
test('threshold crossings: first, repeated, missing and recovery samples do not synthesize alerts', () => {
  const l = lane(rule('Health', 'hp', 'below', 30, { cooldown: 5 }));
  assert.deepEqual(hp(l, 25, 1000), []);
  assert.deepEqual(hp(l, 20, 2000), []);
  assert.deepEqual(hp(l, 35, 3000), []);
  assert.equal(hp(l, 29, 4000).length, 1);
  assert.deepEqual(hp(l, 28, 5000), []);
  hp(l, 40, 6000); assert.deepEqual(hp(l, 29, 7000), []);
  hp(l, 40, 9000); assert.equal(hp(l, 0, 10000).length, 1);
  hp(l, 100, 11000); l.packet('Char.Vitals', { hp: 5 }, {}, 12000);
  assert.deepEqual(hp(l, 5, 13000), []);
  l.reset(); assert.deepEqual(hp(l, 5, 14000), []);
});
test('DAMCON basis points, true zero, old server absence and DPS drop in confirmed fighting', () => {
  const l = lane(rule('Defense', 'damcon', 'drop', 5), rule('Output', 'dps', 'drop-percent', 25));
  const pkt = (body, t) => l.packet('NukeFire.Telemetry', body, {}, t);
  pkt({ damcon_bps: 6650, damcon: 99, dps: 1000, position: 'fighting' }, 1000);
  const a = pkt({ damcon_bps: 6000, dps: 700, position: 'fighting' }, 2000);
  assert.equal(a.length, 2); assert.match(a[0].text, /60; previously 66.5/);
  assert.equal(pkt({ dps: 0, position: 'standing' }, 20000).length, 0);
  assert.equal(pkt({ dps: 1000, position: 'fighting' }, 21000).length, 0);
  assert.equal(pkt({ dps: 0, position: 'fighting' }, 22000)[0].name, 'Output');
  assert.equal(pkt({ damcon: 0 }, 23000).length, 0);
});
test('group members have separate cooldowns; removal and unknown health reset their baselines', () => {
  const l = lane(rule('Group', 'group-hp', 'below', 30));
  const group = (values, time) => l.packet('Group', { members: values.map(([name,hp]) => ({ name, info: {hp,mhp:100} })) }, {char:{status:{name:'Self'}}}, time);
  group([['Self',100],['A',100],['B',100]],100);
  const a = group([['Self',10],['A',10],['B',10]],200);
  assert.equal(a.length, 2); assert.match(a[0].text,/A:/); assert.match(a[1].text,/B:/);
  group([],300); assert.deepEqual(group([['A',5]],20000),[]);
});
test('loot and communication literal matches; room/affect initial snapshot is silent', () => {
  const l = lane(rule('Loot','loot','contains','[rare]'), rule('Tell','comm','contains','Mo'), rule('Room','room','contains','Vault'),rule('Poison','affect','contains','poison'));
  assert.equal(l.packet('NukeFire.Loot.Event',{schema:1,kind:'item',item:{name:'[RARE] core'}},{},100).length,1);
  assert.equal(l.communication({channel:'ssf',text:'Hello MO'},200).length,1);
  assert.deepEqual(l.packet('Room.Info',{num:1,name:'Vault'},{},300),[]);
  assert.equal(l.packet('Room.Info',{num:2,name:'Vault B'},{},400).length,1);
  assert.deepEqual(l.packet('NukeFire.Affects',{effects:[]},{},500),[]);
  assert.equal(l.packet('NukeFire.Affects',{effects:[{spell:'poison'}]},{},600).length,1);
  assert.deepEqual(l.packet('NukeFire.Affects',{effects:[{spell:'poison'}]},{},700),[]);
});
test('bounds, opt-out, strict rule validation and settings normalization', () => {
  let config = normalizeWatchSettings();
  assert.deepEqual(config,{enabled:true,rules:[]});
  const cmd = args => { const r = planWatchCommand(config,args); if(r.settings) config=r.settings; return r; };
  assert.equal(cmd(['add','Health','hp','below','30']).ok,true);
  assert.equal(cmd(['add','health','hp','below','30']).ok,false);
  assert.equal(cmd(['add','Bad','hp','above','101']).ok,false);
  assert.equal(cmd(['add','Bad','loot','contains','']).ok,false);
  assert.equal(cmd(['mode','Health','history']).ok,true);
  assert.equal(cmd(['cooldown','Health','0']).ok,false);
  assert.equal(cmd(['cooldown','Health','1']).ok,true);
  assert.equal(cmd(['remove','Health']).ok,false);
  assert.deepEqual(normalizeSettings({accessibility:{gameplayWatches:config}}).accessibility.gameplayWatches,config);
  cmd(['off']); const l = new GameplayWatchLane(); l.configure(config); hp(l,90,1); hp(l,10,2);
  assert.equal(l.snapshot().length,0);
  cmd(['on']); l.configure(config);
  for(let i=0;i<MAX_EVENTS+MAX_ALERTS*2;i++){hp(l, i%2?10:90, i*2000);}
  assert.equal(l.events.length,MAX_EVENTS); assert.equal(l.alerts.length,MAX_ALERTS); assert.equal(l.recent().length,10);
  assert.equal(cmd(['remove','Health','confirm']).ok,true);
});
test('direct local command and a11y alias route with alternate prefix; automation cannot edit', () => {
  const events=[]; const m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}}); const s=m.createSession({name:'Main'});
  const send=c=>m.dispatchInput(s.id,c); const access=()=>events.filter(e=>e.type==='accessibility-command');
  assert.deepEqual(send('~watch add {Low health} hp below 30').deliveries,[]);
  assert.deepEqual(access().at(-1).payload,{operation:'watch-local',args:['add','Low health','hp','below','30']});
  send('~a11y watch list'); assert.deepEqual(access().at(-1).payload,{operation:'watch-local',args:['list']});
  send('~alias {bad} {~watch off}'); const count=access().length; send('bad'); send('~2 {~watch off}'); assert.equal(access().length,count);
  assert.match(clientCommandHelp('watch','~').join('\n'),/~watch add/);
});
test('real renderer: watch speaks once, keeps draft/focus, quiet background and no duplicate canonical communication alerts', async () => {
  const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
  const w=dom.window;
  try {
    for (const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireGameplayWatches:'gameplay-watches',NukeFireTelemetry:'telemetry'})) w[name]=require('../src/'+path);
    installFakeXterm(dom); const spoken=[],sent=[];
    w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async()=>({ok:true}),onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
    w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
      window.p={active:()=>activeSessionRecord(), bg:()=>ensureSessionRecord({id:'bg',connected:true}),
        watch:handleLocalWatchCommand, packet:applyGmcp, bgPacket:storeInactiveGmcp, text:appendMudText,
        start(spoken){state.connected=true;activeSessionRecord().connected=true;state.accessibility.selfVoiceEnabled=true;
          state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;state.accessibility.announceImportant=true;
          selfVoice={speak:text=>spoken.push(text),write(){},setSession(){}};},
        mute(){state.accessibility.selfVoiceMuted=true;},
        native(){state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;},
        safetyAlert(){const a={name:'Safety test',text:'Watch Safety test.',mode:'speech',priority:'high',cue:'tell'};presentGameplayWatchAlerts(activeSessionRecord(),[a],true);}
      };`);
    const p=w.p;p.start(spoken);
    p.watch(['add','Low','hp','below','30']);
    p.watch(['add','Chat','comm','contains','hey']);
    p.watch(['cooldown','Chat','1']); spoken.length=0;
    const input=w.document.querySelector('#command');input.focus();input.value='draft';
    const packet=hp=>({packageName:'Char.Vitals',body:{hp,mhp:100}});
    p.packet(packet(90));p.packet(packet(20));p.packet(packet(20));
    assert.equal(spoken.filter(s=>s.includes('Watch Low')).length,1);
    assert.equal(p.active().readerHistory.snapshot('watches').length,1);
    const bg=p.bg();p.bgPacket(bg,packet(90));p.bgPacket(bg,packet(10));
    assert.equal(spoken.filter(s=>s.includes('Watch Low')).length,1);assert.equal(bg.readerHistory.snapshot('watches').length,1);
    p.packet({packageName:'Comm.Channel',body:{chan:'ssf',player:'Satan',msg:'[SSF] Satan: hey'}});
    p.text('[SSF] Satan: hey\r\n');
    assert.equal(p.active().readerHistory.snapshot('watches').length,2);
    assert.equal(spoken.filter(s=>s.includes('Watch Chat')).length,1);
    p.mute();p.watch(['mode','Low','history']);spoken.length=0;
    p.packet(packet(90));p.packet(packet(10));assert.equal(spoken.length,0);
    assert.equal(p.active().readerHistory.snapshot('watches').length,3);
    assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);
    p.native();p.watch(['mode','Low','speech']);
    p.packet(packet(90));p.packet(packet(15));await Promise.resolve();
    assert.match(w.document.querySelector('#sr-announcer').textContent,/Watch Low/);
    p.safetyAlert();await Promise.resolve();
    assert.doesNotMatch(w.document.querySelector('#sr-interrupt-announcer').textContent,/Watch Safety test/);
    assert.ok(p.active().readerHistory.snapshot('watches').some(a=>a.text==='Watch Safety test.'));
    assert.deepEqual(sent,[]);
  } finally {w.close();}
});
