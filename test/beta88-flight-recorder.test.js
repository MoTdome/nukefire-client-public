'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {FlightRecorder,CAPACITY,plan,journalReason}=require('../src/accessibility-flight-recorder');
const {AccessibilityPresentationJournal}=require('../src/accessibility-router');
const {SelfVoiceController}=require('../src/self-voice');
const {ReaderHistory}=require('../src/reader-history');
const {SessionManager}=require('../src/session-manager'),{clientCommandHelp}=require('../src/client-command-help');
const {JSDOM}=require('jsdom'),{installFakeXterm}=require('./fake-xterm');

test('off by default, fixed metadata only, bounded ring and counts, generation invalidation, no raw values accepted',()=>{
 const f=new FlightRecorder();
 f.note('voice-line','requested');assert.equal(f.total,0);
 f.start();const gen=f.generation;
 for(let i=0;i<CAPACITY+24;i++)f.note('voice-line','requested','none','other',1,i);
 f.note('voice-line','PRIVATE SENDER','PASSWORD=secret','secret character');
 f.note('private route','requested','none','other');
 assert.equal(f.count,CAPACITY);assert.equal(f.total,CAPACITY+25);assert.equal(f.snapshot()[0].seq,26);
 assert.equal(f.snapshot().at(-1).reason,'other');
 assert.match(f.report(),/25 older rows expired/);
 assert.doesNotMatch(JSON.stringify(f),/PRIVATE SENDER|PASSWORD|secret character|private route/);
 assert.doesNotMatch(f.report(),/PRIVATE SENDER|PASSWORD|secret character|private route/);
 assert.equal(f.counts['voice-line requested'],CAPACITY+24);
 f.stop();f.note('voice-line','requested');assert.equal(f.total,CAPACITY+25);assert.ok(f.generation>gen);
 f.start();assert.equal(f.count,0);assert.equal(f.enabled,true);
 f.clear();assert.equal(f.count,0);assert.equal(f.enabled,true);
 f.reset();assert.equal(f.enabled,false);assert.equal(f.total,0);
});
test('history correlation distinguishes repeated selection from two distinct retained identical lines, no copy of private text or categories',()=>{
 const h=new ReaderHistory();h.append('main','private tell secret contains hidden name');h.append('main','private tell secret contains hidden name');h.append('main','different');
 const f=new FlightRecorder();f.start();
 const latest=h.latest('main');f.review(h,latest);f.review(h,h.current('main'));
 f.review(h,h.previous('main'));f.review(h,h.previous('main'));
 const seq=h.bookmarkPosition().seq;
 assert.deepEqual(f.snapshot().map(e=>e.reason),['first-entry','same-entry','distinct-entry','distinct-entry-same-text']);
 assert.equal(h.bookmarkPosition().seq,seq);assert.match(f.why(),/distinct-entry-same-text/);
 assert.doesNotMatch(f.report(),/private tell|hidden name|different/);
 assert.doesNotMatch(JSON.stringify(f),/private tell|hidden name/);
});
test('journal rejects nonexistent/evicted IDs instead of attributing decisions to latest unrelated event',()=>{
 const j=new AccessibilityPresentationJournal({maxEvents:32});
 const first=j.record({event:'client.first',text:'one'});
 for(let i=0;i<33;i++)j.record({event:'client.event',text:String(i)});
 assert.equal(j.decision(first.id,'speech','blocked','unrelated'),null);
 assert.deepEqual(j.last().decisions,[]);
 assert.equal(j.decision(null,'speech','blocked','unrelated'),null);
 assert.equal(journalReason('Audio lane withheld this message.'),'audio-lane');
 assert.equal(journalReason('Activity profile retained this for review.'),'activity-profile');
 assert.equal(journalReason('server secret arbitrary detail'),'other');
});
test('real voice controller traces queued, actual governed dispatch, dropped units, priority interruption and mute without altering audio',()=>{
 const spoken=[],trace=[];let clock=500;
 const v=new SelfVoiceController({synth:{speak:u=>spoken.push(u),cancel(){},resume(){}},Utterance:class{constructor(text){this.text=text;}},clock:()=>clock,governorBurstLines:3,governorTailLines:2});
 v.setEnabled(true);v.setGovernorEnabled(true);
 const opt={onDecision:(...a)=>trace.push(a)};
 v.write('one\ntwo\nthree\nfour\nfive\nsix\n',opt);
 assert.equal(spoken.length,1);assert.ok(trace.some(e=>e[0]==='requested'&&e[1]==='governor-backend'));
 assert.ok(trace.some(e=>e[0]==='suppressed'&&e[1]==='governor'&&e[2]>0));
 assert.equal(trace.filter(e=>e[0]==='queued').length,6);
 const before=spoken.length;spoken[0].onend();assert.ok(spoken.length>before);
 v.write('priority\n',{...opt,isPriorityLine:()=>true});
 assert.ok(trace.some(e=>e[0]==='requested'&&e[1]==='priority'));
 v.setMuted(true);v.write('private\n',opt);assert.deepEqual(trace.at(-1),['blocked','muted']);
 assert.doesNotMatch(JSON.stringify(trace),/private|one|two|three|four|five|six/);
});
test('strict local command grammar with alternate prefix and no automation or network delivery',()=>{
 for(const args of [null,{},['recent','13'],['recent','0'],['clear'],['copy','secret'],['on','extra'],['recent','a\nb']])assert.equal(plan(args).ok,false);
 assert.equal(plan(['recent','12']).limit,12);
 assert.match(plan(['help'],'~').message,/~flight copy/);
 const events=[],m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}}),s=m.createSession({name:'Main'});
 const send=c=>m.dispatchInput(s.id,c),access=()=>events.filter(e=>e.type==='accessibility-command');
 assert.deepEqual(send('~flight on').deliveries,[]);assert.deepEqual(access().at(-1).payload,{operation:'flight-local',args:['on']});
 send('~a11y flight recent 5');assert.deepEqual(access().at(-1).payload,{operation:'flight-local',args:['recent','5']});
 send('~alias {bad} {~flight copy}');const n=access().length;send('bad');send('~2 {~flight on}');assert.equal(access().length,n);
 assert.match(clientCommandHelp('flight','~').join('\n'),/~flight recent/);
});
test('renderer real routing: exclusive speech, exact review choices, pairing, lane and Lens decisions, sanitized copy, secure and stale callbacks',async()=>{
 const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
 const w=dom.window,spoken=[],native=[],sent=[],copies=[],nativeResolvers=[];
 try{
  for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireSelfVoice:'self-voice',NukeFireNativeReaderOutput:'native-reader-output',NukeFireReaderLens:'reader-lens',NukeFireAudioLanes:'audio-lanes',NukeFireAudioCues:'audio-cues',NukeFireSoundTriggers:'sound-trigger-engine',NukeFireSpeechMarkers:'speech-markers',NukeFireAccessibilityFlightRecorder:'accessibility-flight-recorder'}))w[name]=require('../src/'+path);
  installFakeXterm(dom);
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async t=>copies.push(t)},configurable:true});
  w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async c=>{sent.push(c);return{ok:true}},writeClipboardText:async t=>{copies.push(t);return{ok:true}},nativeReaderOutput:t=>{native.push(t);return new Promise(r=>nativeResolvers.push(r));},onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
  w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
   window.p={active:()=>activeSessionRecord(),bg:()=>ensureSessionRecord({id:'bg',connected:true}),cmd:handleLocalFlightCommand,
     text:appendMudText,review:announceReaderHistoryResult,lens:handleLocalLensCommand,lanes:handleLocalAudioLaneCommand,comm:addCommunicationMessage,
     secure:(v)=>setRemoteEcho(v,{clearInput:false,focus:false}),status:setStatus,
     activate(record){captureActiveSessionState();state.sessions.activeId=record.id;restoreSessionState(record);},
     identity(name){updateFlightIdentity(activeSessionRecord(),name);},
     name(name){activeSessionRecord().gmcp={char:{status:{name}}};},
     start(spoken){state.connected=true;activeSessionRecord().connected=true;activeSessionRecord().status={state:'connected'};
      state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;state.accessibility.announceImportant=true;
      selfVoice=new selfVoiceApi.SelfVoiceController({synth:{speak:u=>spoken.push(u.text),cancel(){},resume(){}},Utterance:class{constructor(text){this.text=text;}}});selfVoice.setEnabled(true);},
     native(){selfVoice.setEnabled(false);state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;},
     packet:applyGmcp,
     sound(cue,body){return playSemanticAudioCue(cue,body);},
     mute(){state.accessibility.selfVoiceMuted=true;selfVoice.setMuted(true);},
     unmute(){state.accessibility.selfVoiceMuted=false;selfVoice.setMuted(false);},
     mockAudio(){state.accessibility.audioCuesEnabled=true;state.accessibility.audioCuesMuted=false;state.accessibility.audioCuesForegroundOnly=false;
       audioCues.play=()=>true;audioCues.cuePlaybackBlockReason=()=>'';}
   };`);
  const p=w.p;p.start(spoken);p.mockAudio();const a=p.active(),b=p.bg();b.status={state:'connected'};b.connected=true;
  p.text('Unrecorded secret.\r\n');assert.equal(a.flight,undefined);
  await p.cmd(['on']);const f=a.flight;assert.equal(f.total,0);
  const input=w.document.querySelector('#command');input.focus();input.value='DRAFT_SECRET';
  const text='Satan tells you, "PRIVATE_CHAT_SECRET"';
  p.text(text+'\r\n');assert.ok(spoken.includes(text));assert.equal(native.length,0);
  const miss='You miss the mutant with your sword.';
  p.lens(['combat']);p.text(miss+'\r\n');assert.ok(f.snapshot().some(r=>r.route==='voice-line'&&r.reason==='reader-lens'));
  p.lens(['off']);p.lanes(['set','combat','both','hold']);p.lanes(['on']);p.text(miss+'\r\n');
  assert.ok(f.snapshot().some(r=>r.route==='voice-line'&&r.reason==='audio-lane'));
  p.sound('hit');assert.ok(f.snapshot().some(r=>r.route==='journal-sound'&&r.reason==='audio-lane'));
  p.mute();p.text('MUTED_SECRET\r\n');p.unmute();assert.ok(f.snapshot().some(r=>r.route==='voice-line'&&r.reason==='muted'));
  a.readerHistory.append('comm:ssf','REVIEW_SECRET');a.readerHistory.append('comm:ssf','REVIEW_SECRET');
  p.review(a.readerHistory.latest('comm:ssf'));p.review(a.readerHistory.current('comm:ssf'));p.review(a.readerHistory.previous('comm:ssf'));
  assert.deepEqual(f.snapshot().filter(r=>r.route==='review-history').map(r=>r.reason),['first-entry','same-entry','distinct-entry-same-text']);
  p.comm({channel:'gossip',sender:'PRIVATE_NAME',text:'[Gossip] PRIVATE_NAME: PAIR_SECRET',timestamp:1000,source:'gmcp'});
  p.comm({channel:'gossip',text:'[Gossip] PRIVATE_NAME: PAIR_SECRET',timestamp:1001,source:'text'});
  assert.ok(f.snapshot().some(r=>r.route==='communication-pair'&&r.outcome==='paired'));
  assert.equal(a.communications.messages.filter(m=>m.text.includes('PAIR_SECRET')).length,1);
  const n=f.total;assert.ok((await p.cmd(['recent','3'])).ok);assert.equal(f.total,n);
  assert.ok((await p.cmd(['copy'])).ok);assert.equal(copies.length,1);assert.equal(f.total,n);
  assert.doesNotMatch(copies[0],/DRAFT_SECRET|PRIVATE_CHAT_SECRET|PRIVATE_NAME|REVIEW_SECRET|PAIR_SECRET|MUTED_SECRET|Unrecorded secret|Satan/);
  assert.match(copies[0],/distinct-entry-same-text/);assert.match(copies[0],/duplicate-copy/);
  assert.equal(input.value,'DRAFT_SECRET');assert.equal(w.document.activeElement,input);
  await p.cmd(['off']);p.text('New secret\r\n');assert.equal(f.total,n);
  assert.ok((await p.cmd(['copy'])).ok);await p.cmd(['on']);assert.equal(f.total,0);
  p.native();p.text('NATIVE_SECRET\r\n');assert.ok(f.snapshot().some(r=>r.route==='native-line'&&r.reason==='native-transport'));
  await p.cmd(['clear','confirm']);const pending=nativeResolvers.splice(0);for(const resolve of pending)resolve({ok:false});
  await Promise.resolve();await Promise.resolve();assert.equal(f.total,0,'stale native fallback cannot write into freshly cleared trace');
  p.text('NATIVE_SECOND_SECRET\r\n');nativeResolvers.splice(0).forEach(r=>r({ok:false}));
  await Promise.resolve();await Promise.resolve();assert.ok(f.snapshot().some(r=>r.reason==='native-fallback'));
  p.activate(b);assert.equal(b.flight,undefined);p.text('BG_SECRET\r\n');p.activate(a);
  p.secure(true);assert.equal(f.enabled,false);assert.equal(f.total,0);assert.equal((await p.cmd(['copy'])).ok,false);p.secure(false);
  await p.cmd(['on']);p.name('Character One');p.identity('Character Two');assert.equal(f.enabled,false);assert.equal(f.total,0);
  await p.cmd(['on']);p.status({state:'disconnected'});assert.equal(f.enabled,false);assert.equal(f.total,0);
  assert.deepEqual(sent,[]);
 }finally{nativeResolvers.splice(0).forEach(r=>r({ok:true}));await new Promise(setImmediate);w.close();}
});
