'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const spatial=require('../src/spatial-audio'),{AudioCueController}=require('../src/audio-cues');
const {normalizeSettings}=require('../src/settings-store');
const {SessionManager}=require('../src/session-manager'),{clientCommandHelp}=require('../src/client-command-help');
const {JSDOM}=require('jsdom'),{installFakeXterm}=require('./fake-xterm');
const room=(num=100)=>({num,name:'Gate '+num,exits:{north:101,east:102,west:103,up:104},exit_details:{
  north:{to:101,closed:false,locked:false},east:{to:102,closed:true,locked:false},west:{to:103,closed:true,locked:true}
}});
const gps=(center=100,route='e')=>({center,gps:{active:true,route_raw:route,steps:route.length,description:'Camp'}});
const all=spatial.DIRECTIONS.map(direction=>({direction,state:'locked'}));
function fakeContext({stereo=true,state='running'}={}) {
  const oscillators=[],gains=[],panners=[];
  const param=()=>({calls:[],setValueAtTime(v,t){this.calls.push(['set',v,t]);},exponentialRampToValueAtTime(v,t){this.calls.push(['ramp',v,t]);}});
  const node=()=>({connections:[],disconnected:0,connect(n){this.connections.push(n);},disconnect(){this.disconnected++;}});
  const context={state,currentTime:10,destination:{},resumes:0,
    createOscillator(){const n={...node(),frequency:param(),starts:[],stops:[],start(t){this.starts.push(t);},stop(t){this.stops.push(t);}};oscillators.push(n);return n;},
    createGain(){const n={...node(),gain:param()};gains.push(n);return n;},
    resume(){this.resumes++;this.state='running';return Promise.resolve();}
  };
  if(stereo)context.createStereoPanner=()=>{const n={...node(),pan:param()};panners.push(n);return n;};
  return {context,oscillators,gains,panners};
}
test('confirmed Room.Info exits only, detail precedence, unknown when flags missing; no names or directions from hidden map',()=>{
 const parsed=spatial.parseRoom(room());assert.deepEqual(parsed.exits,[{direction:'north',state:'open'},{direction:'east',state:'closed'},{direction:'west',state:'locked'},{direction:'up',state:'unknown'}]);
 assert.match(spatial.describe(parsed),/north, open; east, closed; west, locked; up, door state unknown/);
 assert.equal(spatial.parseRoom({num:null,exits:{north:12}}),null);
 assert.equal(spatial.parseRoom({num:0}).reported,false);
 assert.deepEqual(spatial.parseRoom({num:1,exits:{north:2,secret:3}}).exits,[{direction:'north',state:'unknown'}]);
 assert.match(spatial.describe(spatial.parseRoom({num:1,exits:{}})),/no exits reported/);
});
test('deterministic compass and door-state pulse patterns have bounded duration, distinct mono signatures and stereo positions',()=>{
 const open=spatial.tonesFor(spatial.DIRECTIONS.map(direction=>({direction,state:'open'})));
 assert.equal(open.length,6);assert.equal(new Set(open.map(x=>x.frequency+':'+x.endFrequency)).size,6);
 assert.ok(open[1].pan>0);assert.ok(open[3].pan<0);
 assert.ok(open[4].endFrequency>open[4].frequency);assert.ok(open[5].endFrequency<open[5].frequency);
 assert.equal(spatial.tonesFor(all).length,spatial.MAX_TONES);
 assert.ok(spatial.tonesFor(all).every(x=>x.offset+x.duration<1.5&&x.gain<=0.28));
 for(const [state,count] of [['open',1],['closed',2],['locked',3],['unknown',2]])assert.equal(spatial.tonesFor([{direction:'west',state}]).length,count);
 assert.notEqual(spatial.tonesFor([{direction:'west',state:'unknown'}])[1].frequency,spatial.tonesFor([{direction:'west',state:'closed'}])[1].frequency);
});
test('GPS matches current reported room and direction, invalidates on movement and updates door status on same room',()=>{
 const lane=new spatial.SpatialSession();lane.roomPacket(room());lane.mapPacket(gps());assert.equal(lane.gps.state,'closed');
 lane.roomPacket({...room(),exit_details:{east:{to:102,closed:true,locked:true}}});assert.equal(lane.gps.state,'locked');
 lane.roomPacket(room(200));assert.equal(lane.gps,null);
 lane.mapPacket(gps());assert.equal(lane.gps,null);
 lane.mapPacket(gps(200,'d'));assert.equal(lane.gps,null);
 lane.mapPacket(gps(200,'east'));assert.equal(lane.gps,null);
 lane.mapPacket(gps(200,'e'));assert.equal(lane.gps.direction,'east');
 lane.roomPacket({num:200,exits:{north:101}});assert.equal(lane.gps,null);
});
test('arrival mode is per-session with actual transition only, interval, suppression, no replay or secure snapshot restoration',()=>{
 const lane=new spatial.SpatialSession(),s=spatial.normalizeSettings();lane.auto=true;
 assert.equal(lane.shouldAuto(lane.roomPacket(room()),1000,s,true),false);
 assert.equal(lane.shouldAuto(lane.roomPacket(room(101)),2000,s,true),true);
 assert.equal(lane.shouldAuto(lane.roomPacket(room(101)),7000,s,true),false);
 assert.equal(lane.shouldAuto(lane.roomPacket(room(102)),3000,s,true),false);
 assert.equal(lane.shouldAuto(lane.roomPacket(room(103)),8000,s,false),false);
 assert.equal(lane.shouldAuto(lane.roomPacket(room(104)),9000,s,true),true);
 lane.snapshot({room:{info:room(200)}});assert.equal(lane.room.id,'200');assert.equal(lane.shouldAuto(lane.roomPacket(room(200)),10000,s,true),false);
 lane.identityChanged('One');assert.equal(lane.identityChanged('Two'),true);assert.equal(lane.auto,false);
 lane.snapshot({char:{status:{name:'Two'}},room:{info:room(200)}});assert.equal(lane.room,null);
 lane.roomPacket(room(300));assert.equal(lane.room.id,'300');assert.equal(new spatial.SpatialSession().auto,false);
 assert.equal(spatial.combatActive({char:{vitals:{opponent:{name:'A mutant'}}}}),true);
 assert.equal(spatial.combatActive({telemetry:{state:{position:'fighting'}}}),true);
});
test('settings bounded and persisted without mode; all keyboard command validation',()=>{
 const defaults=normalizeSettings({}).accessibility.spatialAudio;assert.deepEqual(defaults,spatial.DEFAULT_SETTINGS);
 assert.deepEqual(normalizeSettings({accessibility:{spatialAudio:{volume:9,output:'bad',interval:80,auto:true}}}).accessibility.spatialAudio,{volume:1,output:'stereo',interval:15});
 const lane=new spatial.SpatialSession();const run=(...a)=>spatial.plan(a,defaults,lane,'~');
 assert.match(run('help').message,/~spatial master/);assert.equal(run('master','on').action,'master');assert.equal(run('master','toggle').ok,false);
 assert.equal(run('scan').ok,false);assert.equal(run('volume','101').ok,false);assert.equal(run('interval','1').ok,false);
 assert.equal(run('output','mono').settings.output,'mono');assert.equal(run('test','e','locked').tones.length,3);
 assert.equal(run('test','diagonal').ok,false);assert.equal(run('demo').tones.length,6);
});
test('real AudioCueController schedules isolated group, stereo/mono, master gain cap, ordinary cues preempt and retain independence',()=>{
 const f=fakeContext(),c=new AudioCueController({contextFactory:()=>f.context,enabled:true,volume:.5});
 assert.deepEqual(c.playSpatial(spatial.tonesFor(all),{volume:.4,output:'stereo'}),{played:true,output:'stereo',reason:''});
 assert.equal(c.spatialNodes.size,18);assert.equal(c.activeCount,0);assert.ok(f.panners.some(p=>p.pan.calls[0][1]<0));
 assert.ok(f.gains.every(g=>g.gain.calls.every(x=>x[1]<=.28*.5*.4+1e-9)));
 assert.ok(c.play('hit'));assert.equal(c.spatialNodes.size,0);assert.equal(c.activeCount,1);
 assert.ok(f.oscillators.slice(0,18).every(o=>o.disconnected&&o.stops.length===2));
 assert.equal(c.playSpatial(spatial.tonesFor(all),{volume:.4}).played,false);
 c.stopSpatial();assert.equal(c.activeCount,1);c.stopAll();assert.equal(c.activeCount,0);
 const m=fakeContext({stereo:false}),mono=new AudioCueController({contextFactory:()=>m.context,enabled:true});
 assert.equal(mono.playSpatial(spatial.tonesFor(all),{volume:.2,output:'stereo'}).output,'mono');
 assert.equal(m.panners.length,0);mono.setMuted(true);assert.equal(mono.spatialNodes.size,0);
});
test('spatial audio has no resume catch-up, invalid sequence rejection, disable/background/volume cancellation',async()=>{
 const f=fakeContext({state:'suspended'}),c=new AudioCueController({contextFactory:()=>f.context,enabled:true});
 const seq=spatial.tonesFor(all);assert.equal(c.playSpatial(seq,{volume:.4}).played,false);
 await Promise.resolve();assert.equal(f.oscillators.length,0);assert.equal(f.context.resumes,1);
 assert.equal(c.playSpatial([...seq,...seq],{volume:.4}).played,false);
 assert.equal(c.playSpatial(seq,{volume:2}).played,false);
 for(const stop of [()=>c.setForeground(false),()=>c.setEnabled(false),()=>c.setMuted(true),()=>c.setVolume(0)]) {
  c.setForeground(true);c.setEnabled(true);c.setMuted(false);c.setVolume(.6);
  assert.ok(c.playSpatial(seq,{volume:.4}).played);stop();assert.equal(c.spatialNodes.size,0);
 }
});
test('direct-only routing with alternate prefix, alias/loop cannot enable or play scans',()=>{
 const events=[],m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}}),s=m.createSession({name:'Main'});
 const send=c=>m.dispatchInput(s.id,c),access=()=>events.filter(e=>e.type==='accessibility-command');
 assert.deepEqual(send('~spatial test east locked').deliveries,[]);
 assert.deepEqual(access().at(-1).payload,{operation:'spatial-local',args:['test','east','locked']});
 send('~a11y spatial scan');assert.deepEqual(access().at(-1).payload,{operation:'spatial-local',args:['scan']});
 send('~alias {bad} {~spatial on}');const n=access().length;send('bad');send('~2 {~spatial demo}');assert.equal(access().length,n);
 assert.match(clientCommandHelp('spatial','~').join('\n'),/~spatial test/);
});
test('renderer real command and packet paths: audio only confirmation, speech priority, tab-local and secure, no added gameplay sends or draft changes',async()=>{
 const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
 const w=dom.window,f=fakeContext(),spoken=[],sent=[];
 try{
  for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireSelfVoice:'self-voice',NukeFireNativeReaderOutput:'native-reader-output',NukeFireMapper:'mapper',NukeFireSpatialAudio:'spatial-audio'}))w[name]=require('../src/'+path);
  w.NukeFireAudioCues={...require('../src/audio-cues'),AudioCueController:class extends AudioCueController{constructor(){super({contextFactory:()=>f.context});}}};
  installFakeXterm(dom);
  w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async c=>{sent.push(c);return{ok:true}},onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
  w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
    window.p={active:()=>activeSessionRecord(),cmd:handleLocalSpatialCommand,audio:audioCues,
      start(spoken){const r=activeSessionRecord();state.connected=true;r.connected=true;r.status={state:'connected'};
        state.accessibility.audioCuesEnabled=true;state.accessibility.audioCuesMuted=false;state.accessibility.selfVoiceAppForeground=true;audioCues.setEnabled(true);
        state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;
        selfVoice=new selfVoiceApi.SelfVoiceController({synth:{speak:u=>spoken.push(u.text),cancel(){},resume(){}},Utterance:class{constructor(text){this.text=text;}}});selfVoice.setEnabled(true);},
      packet(name,body){applyGmcp({packageName:name,body});},
      packetBg(r,name,body){storeInactiveGmcp(r,{packageName:name,body});},
      quiet(){const r=activeSessionRecord();r.spatialSpeechAt=null;if(r.spatialAudio)r.spatialAudio.lastAuto=null;},
      bg:()=>ensureSessionRecord({id:'bg',connected:true}),activate:r=>activateSession(r.id,{notifyMain:false,announceChange:false}),
      priority:()=>announce('Safety warning',{force:true,interrupt:true}),
      secure(v){setRemoteEcho(v,{clearInput:false,focus:false});}, foreground:setSelfVoiceAppForeground
    };`);
  const p=w.p;p.start(spoken);const a=p.active(),b=p.bg();b.connected=true;b.status={state:'connected'};
  const input=w.document.querySelector('#command');input.focus();input.value='draft';
  p.packet('Room.Info',room());p.packet('NukeFire.Map.Local',gps());const sentBefore=sent.length;
  spoken.length=0;assert.ok(p.cmd(['scan']).ok);assert.equal(spoken.length,0);assert.ok(p.audio.spatialNodes.size>0);
  assert.ok(a.readerHistory.snapshot('client-reader').some(e=>e.text.includes('Spatial scan')));
  p.priority();assert.equal(p.audio.spatialNodes.size,0);assert.match(spoken.at(-1),/Safety warning/);
  assert.ok(p.cmd(['gps']).ok);p.packet('Room.Info',{...room(),exit_details:{...room().exit_details,east:{to:102,closed:true,locked:true}}});assert.equal(p.audio.spatialNodes.size,0);
  assert.ok(p.cmd(['gps']).ok);p.packet('NukeFire.Map.Local',gps(100,'n'));assert.equal(p.audio.spatialNodes.size,0);
  assert.ok(p.cmd(['scan']).ok);p.cmd(['stop']);assert.equal(p.audio.spatialNodes.size,0);
  assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);assert.equal(sent.length,sentBefore);
  p.cmd(['on']);p.quiet();p.packet('Room.Info',room(200));assert.ok(p.audio.spatialNodes.size>0);
  p.cmd(['stop']);p.quiet();p.packet('Room.Info',room(200));assert.equal(p.audio.spatialNodes.size,0);
  p.packetBg(b,'Room.Info',room(300));assert.equal(b.spatialAudio.auto,false);assert.equal(b.spatialAudio.room.id,'300');
  p.quiet();p.packet('Room.Info',room(201));assert.ok(p.audio.spatialNodes.size>0);
  await p.activate(b);assert.equal(p.audio.spatialNodes.size,0);assert.match(p.cmd(['exits']).message,/Gate 300/);
  assert.equal(p.cmd(['gps']).ok,false);
  // The normal activation cue takes precedence; finish fake oscillators.
  for(const osc of f.oscillators)osc.onended?.();
  {const r=p.cmd(['scan']);assert.ok(r.ok,r.message);}p.foreground(false);assert.equal(p.audio.spatialNodes.size,0);assert.equal(p.cmd(['demo']).ok,false);p.foreground(true);
  p.secure(true);assert.equal(p.cmd(['help']).ok,false);assert.equal(b.spatialAudio.room,null);p.secure(false);
  assert.equal(p.cmd(['scan']).ok,false);p.packet('Room.Info',room(301));assert.ok(p.cmd(['scan']).ok);
  p.packet('Char.Status',{name:'First'});p.packet('Char.Status',{name:'Second'});assert.equal(p.audio.spatialNodes.size,0);assert.equal(p.cmd(['scan']).ok,false);
 }finally{await new Promise(setImmediate);w.close();}
});
