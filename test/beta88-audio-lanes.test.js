'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const lanes=require('../src/audio-lanes'),lens=require('../src/reader-lens');
const {classifyLine}=require('../src/communications'),{normalizeSettings}=require('../src/settings-store');
const {SessionManager}=require('../src/session-manager'),{clientCommandHelp}=require('../src/client-command-help');
const {JSDOM}=require('jsdom'),{installFakeXterm}=require('./fake-xterm');
const defaults=lanes.normalizeSettings(), hit='(12000) You DEMOLISH a mutant!!!!!!!!',miss='You miss the mutant with your sword.';
const tell='Satan tells you, "hello"';
const plan=(s,l,args,catchup=false)=>lanes.plan(s,l,args,'~',catchup);
test('default and hostile settings normalize to known fixed lanes, only preferences persist',()=>{
 assert.deepEqual(normalizeSettings({}).accessibility.audioLanes,defaults);
 const s=normalizeSettings({accessibility:{audioLanes:{enabled:true,lanes:{combat:{speech:'hold',sound:'invalid',interval:90},navigation:{speech:'hold',sound:'paced',interval:2},constructor:{speech:'hold'}}}}}).accessibility.audioLanes;
 assert.deepEqual(s.lanes.combat,{speech:'hold',sound:'live',interval:5});
 assert.deepEqual(s.lanes.navigation,{sound:'paced',interval:2});
 assert.deepEqual(Object.keys(s.lanes),lanes.NAMES);assert.equal(s.enabled,undefined);
});
test('strict recognition reuses Lens safety, no ambiguous or protected line filtered',()=>{
 for(const line of [hit,miss])assert.equal(lanes.classifySpeech(line,lens,classifyLine),'combat');
 for(const line of ['[SSF] Satan: Hello','Satan gossips, "Hello"'])assert.equal(lanes.classifySpeech(line,lens,classifyLine),'communications');
 for(const line of [tell,'[Group] Satan: Hello','[Skynet] Satan: Hello','[Unknown] Satan: Hello','[SSF] Satan: critical health!', 'A mutant DEMOLISHES YOU!!!!!!!!','Reader summary: 2 hits.','You kill the mutant.','< 100H 200M 300V >','You miss the train.'])assert.equal(lanes.classifySpeech(line,lens,classifyLine),'',line);
 assert.equal(lanes.classifySpeech(miss,lens,classifyLine,['mutant']),'');
 for(const cue of ['incoming','critical','catastrophic','kill','danger','group-down','health-10','tell','combat-start'])assert.equal(lanes.semanticLane(cue),'');
 assert.equal(lanes.semanticLane('hit'),'combat');assert.equal(lanes.semanticLane('loot-credits'),'loot');
});
test('independent pacing per lane and medium, hold, no replay, off preserves history, per-tab lifecycle reset',()=>{
 const a=new lanes.AudioLaneSession(),b=new lanes.AudioLaneSession();
 let s=plan(defaults,a,['set','combat','both','paced','5']).settings;
 s=plan(s,a,['set','communications','speech','hold']).settings;
 assert.ok(a.allows(s,'combat','speech',hit,0));a.setEnabled(true);
 assert.ok(a.allows(s,'combat','speech',hit,0));assert.equal(a.allows(s,'combat','speech',hit,1000),false);
 assert.ok(a.allows(s,'combat','sound','hit',1000));assert.equal(a.allows(s,'combat','sound','hit',5000),false);
 assert.ok(a.allows(s,'combat','speech',hit,5000));assert.ok(a.allows(s,'combat','sound','hit',6000));
 assert.equal(a.allows(s,'communications','speech','Hello',6000),false);assert.ok(a.allows(s,'communications','sound','Hello',6000));
 assert.ok(b.allows(s,'communications','speech','Hello',6000));assert.equal(b.pending('communications'),0);
 a.setEnabled(false);assert.ok(a.allows(s,'communications','speech','Hello',6000));assert.equal(a.pending('communications'),1);
 a.observeIdentity('one');a.observeIdentity('two');assert.equal(a.pending('communications'),0);assert.equal(a.enabled,false);
});
test('bounded retention, exact repeated requests, independent markers, peek and overflow counts',()=>{
 const a=new lanes.AudioLaneSession();a.setEnabled(true);
 let s=plan(defaults,a,['set','combat','both','hold']).settings;
 s=plan(s,a,['set','loot','sound','hold']).settings;
 for(let i=0;i<80;i++)assert.equal(a.allows(s,'combat','speech',hit,1),false);
 a.allows(s,'combat','sound','x'.repeat(1000),1);a.allows(s,'loot','sound','Metal scrap',1);
 assert.equal(a.buckets.combat.recent.length,64);assert.equal(a.buckets.combat.recent.at(-1).text.length,181);
 assert.match(plan(s,a,['recent','combat']).message,/81 withheld requests, 17 older excerpts expired/);assert.equal(a.pending('combat'),81);
 const result=plan(s,a,['combat'],true);assert.match(result.message,/81 withheld requests/);assert.equal(a.pending('combat'),0);assert.equal(a.pending('loot'),1);
 assert.match(plan(s,a,['combat'],true).message,/No new/);
 assert.match(plan(s,a,[],true).message,/loot: 1 withheld request/);assert.equal(a.pending('loot'),0);
 a.allows(s,'combat','speech',hit,1);assert.match(plan(s,a,[],true).message,/combat: 1 withheld request/);
 a.clear();assert.equal(a.buckets.combat.recent.length,0);
});
test('strict command validation and direct-only dispatch, alternate prefix and directory',()=>{
 const a=new lanes.AudioLaneSession();
 for(const args of [['set','loot','speech','hold'],['set','loot','both','hold'],['set','constructor','sound','hold'],['set','combat','speech','paced','31'],['set','combat','speech','hold','5'],['clear'],['on','extra'],['recent','unknown']]) assert.equal(plan(defaults,a,args).ok,false,args.join(' '));
 assert.equal(plan(defaults,a,['reset','confirm']).ok,true);
 const events=[],m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}}),s=m.createSession({name:'Main'});
 const send=c=>m.dispatchInput(s.id,c),access=()=>events.filter(e=>e.type==='accessibility-command');
 assert.deepEqual(send('~lanes set combat speech paced 6').deliveries,[]);
 assert.deepEqual(access().at(-1).payload,{operation:'lanes-local',args:['set','combat','speech','paced','6']});
 send('~a11y lanes set combat both hold');assert.equal(access().at(-1).payload.operation,'lanes-local');
 send('~catchup combat');assert.deepEqual(access().at(-1).payload,{operation:'catchup-local',args:['combat']});
 send('~a11y catchup');assert.deepEqual(access().at(-1).payload,{operation:'catchup-local',args:[]});
 send('~alias {bad} {~lanes off}');const n=access().length;send('bad');send('~2 {~catchup}');assert.equal(access().length,n);
 assert.match(clientCommandHelp('lanes','~').join('\n'),/~lanes set/);assert.match(clientCommandHelp('catchup','~').join('\n'),/~catchup/);
});
test('renderer real lines, dual voice routes, actual history and catch-up, independent cues and lifecycle',async()=>{
 const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
 const w=dom.window;
 try{
  for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireSelfVoice:'self-voice',NukeFireNativeReaderOutput:'native-reader-output',NukeFireReaderLens:'reader-lens',NukeFireAudioLanes:'audio-lanes',NukeFireAudioCues:'audio-cues',NukeFireSpatialAudio:'spatial-audio',NukeFireCombatNarration:'combat-narration',NukeFireSoundTriggers:'sound-trigger-engine',NukeFireSpeechMarkers:'speech-markers'}))w[name]=require('../src/'+path);
  installFakeXterm(dom);const spoken=[],native=[],sent=[];
  w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async c=>{sent.push(c);return{ok:true}},nativeReaderOutput:async t=>{native.push(t);return{ok:true,available:true}},onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
  w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
    window.p={active:()=>activeSessionRecord(),bg:()=>ensureSessionRecord({id:'bg',connected:true}),
      lens:handleLocalLensCommand,lanes:handleLocalAudioLaneCommand,text:appendMudText,bgText:appendTextToInactiveSession,boundary:applyPromptBoundary,
      activate(record){captureActiveSessionState();state.sessions.activeId=record.id;restoreSessionState(record);},
      start(spoken){state.connected=true;activeSessionRecord().connected=true;activeSessionRecord().status={state:'connected'};state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;state.accessibility.announceImportant=true;state.accessibility.selfVoicePriorityAlertsEnabled=true;selfVoice=new selfVoiceApi.SelfVoiceController({synth:{speak:u=>spoken.push(u.text),cancel(){},resume(){}},Utterance:class{constructor(text){this.text=text;}}});selfVoice.setEnabled(true);},
      switchNative(){selfVoice.setEnabled(false);state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;},
      secure(on){setRemoteEcho(on);},identity(name){updateAudioLaneIdentity(activeSessionRecord(),name);},
      explicit(text){announce(text,{force:true});},
      sound(cue,body){return playSemanticAudioCue(cue,body);},
      comm(r,message){return playCommunicationAudioCue(r,message);},
      watch(r,alerts,priority=false){return presentGameplayWatchAlerts(r,alerts,priority);},
      narrate:handleLocalNarrationCommand,
      tactical(name,body){ingestTacticalNarration(activeSessionRecord(),name,body,{},false);},
      spatial:handleLocalSpatialCommand,
      room(body){noteSpatialPacket(activeSessionRecord(),'Room.Info',body,{},false);},
      clearSpatialSpeech(){activeSessionRecord().spatialSpeechAt=null;},
      status:setStatus,
      voices(){return state.accessibility.selfVoiceEnabled;},
      mockAudio(played){state.accessibility.audioCuesEnabled=true;state.accessibility.audioCuesMuted=false;
        state.accessibility.audioCuesForegroundOnly=false;state.accessibility.communicationCues.gossip=true;
        state.accessibility.communicationCues.tell=true;
        audioCues.play=(cue)=>{played.push(cue);return true;};
        audioCues.cuePlaybackBlockReason=()=>'';audioCues.spatialPlaybackBlockReason=()=>'';
        audioCues.playSpatial=()=>{played.push('spatial');return {played:true,output:'stereo'};};
        state.accessibility.selfVoiceAppForeground=true;},
      muteAudio(v){state.accessibility.audioCuesMuted=v;audioCues.cuePlaybackBlockReason=()=>v?'muted':'';}

    };`);
  const p=w.p;p.start(spoken);const a=p.active(),b=p.bg(),input=w.document.querySelector('#command');input.focus();input.value='draft';
  const audio=[];p.mockAudio(audio);
  assert.equal(a.audioLanes,undefined);
  assert.ok(p.lanes(['set','combat','both','hold']).ok);
  assert.ok(p.lanes(['set','communications','both','hold']).ok);
  assert.ok(p.lanes(['set','loot','sound','hold']).ok);
  assert.ok(p.lanes(['set','watches','both','hold']).ok);
  assert.ok(p.lanes(['on']).ok);spoken.length=0;
  p.text(hit+'\r\n'+miss+'\r\n'+'[SSF] Satan: hello\r\n'+tell+'\r\n');
  assert.deepEqual(spoken,[tell]);assert.deepEqual(native,[]);
  assert.equal(a.audioLanes.pending('combat'),2);assert.equal(a.audioLanes.pending('communications'),1);
  for(const line of [hit,miss,'[SSF] Satan: hello',tell])assert.ok(a.readerHistory.snapshot('main').some(e=>e.text===line));
  assert.equal(p.sound('hit'),false);assert.equal(p.sound('miss'),false);assert.equal(p.sound('critical'),true);
  assert.equal(p.sound('loot-item',{schema:1,kind:'item',item:{name:'Metal scrap'}}),false);
  assert.equal(a.audioLanes.pending('loot'),1);
  assert.equal(p.comm(a,{channel:'gossip',sender:'Mo',source:'gmcp',text:'Good morning'}),false);
  assert.ok(p.comm(a,{channel:'tell',sender:'Mo',source:'gmcp',text:'Hello there'}));
  assert.ok(a.audioLanes.pending('communications')>=2);
  p.muteAudio(true);const pending=a.audioLanes.pending('combat');p.sound('hit');assert.equal(a.audioLanes.pending('combat'),pending);p.muteAudio(false);
  p.explicit(miss);assert.equal(spoken.at(-1),miss);
  p.switchNative();native.length=0;p.text(hit+'\r\n'+tell+'\r\n');
  assert.deepEqual(native,[tell]);assert.equal(a.audioLanes.pending('combat'),pending+1);
  p.bgText(b,hit+'\r\n');assert.equal(b.audioLanes,undefined);
  p.activate(b);native.length=0;p.text(hit+'\r\n');assert.deepEqual(native,[hit]);
  p.activate(a);input.focus();input.value='draft';
  const summary=p.lanes(['combat'],true);assert.ok(summary.ok);assert.match(summary.message,/combat: 5 withheld requests/);
  assert.equal(a.audioLanes.pending('combat'),0);assert.ok(a.audioLanes.pending('communications')>0);
  assert.ok(a.readerHistory.snapshot('client-reader').some(e=>e.text.includes('combat: 5 withheld requests')));
  assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);
  p.lens(['combat']);p.text(hit+'\r\n');assert.equal(a.audioLanes.pending('combat'),0);assert.equal(a.readerLens.filtered,1);
  p.lens(['off']);p.secure(true);assert.equal(a.audioLanes.enabled,false);assert.equal(a.audioLanes.pending('communications'),0);
  assert.equal(p.lanes([],true).ok,false);p.secure(false);p.lanes(['on']);
  p.identity('First');p.text(hit+'\r\n');assert.equal(a.audioLanes.pending('combat'),1);
  p.identity('Second');assert.equal(a.audioLanes.enabled,false);assert.equal(a.audioLanes.pending('combat'),0);
  // Exercise real supplemental routing, sound-only navigation and manual bypass.
  p.lanes(['on']);p.switchNative();const beforeWatch=a.audioLanes.pending('watches');
  const normal={text:'Watch supplies changed.',priority:'normal',mode:'both',cue:'tell'};
  const high={text:'Watch urgent warning.',priority:'high',mode:'both',cue:'tell'};
  assert.equal(p.watch(a,[normal]),false);assert.equal(a.audioLanes.pending('watches'),beforeWatch+2);
  assert.equal(p.watch(a,[high]),true);assert.equal(a.audioLanes.pending('watches'),beforeWatch+2);
  assert.equal(p.watch(a,[normal],true),false);assert.equal(a.audioLanes.pending('watches'),beforeWatch+2);
  assert.ok(a.readerHistory.snapshot('watches').some(e=>e.text===normal.text));
  p.narrate(['on']);let clock=100000;w.Date.now=()=>clock;
  p.tactical('NukeFire.Telemetry',{position:'fighting',dps:1000,damcon_bps:9000});
  clock+=6000;p.tactical('NukeFire.Telemetry',{position:'fighting',dps:0,damcon_bps:5000});
  assert.ok(a.audioLanes.pending('combat')>=1);assert.ok(a.readerHistory.snapshot('tactical').some(e=>e.text.includes('DAMCON')));
  const count=a.audioLanes.pending('combat');
  clock+=6000;p.tactical('NukeFire.Combat',{schema:1,out:{kills:1}});assert.equal(a.audioLanes.pending('combat'),count);
  p.narrate(['off']);
  p.lanes(['set','navigation','sound','hold']);{const result=p.spatial(['on']);assert.ok(result.ok,result.message);}
  p.clearSpatialSpeech();p.room({num:100,name:'One',exits:{north:101}});
  clock+=6000;p.clearSpatialSpeech();p.room({num:101,name:'Two',exits:{south:100}});
  assert.equal(a.audioLanes.pending('navigation'),1);
  const scans=audio.filter(x=>x==='spatial').length;assert.ok(p.spatial(['scan']).ok);assert.equal(audio.filter(x=>x==='spatial').length,scans+1);
  p.status({state:'disconnected'});assert.equal(a.audioLanes.enabled,false);assert.equal(a.audioLanes.pending('navigation'),0);
  assert.deepEqual(sent,[]);
 }finally{await new Promise(setImmediate);w.close();}
});
