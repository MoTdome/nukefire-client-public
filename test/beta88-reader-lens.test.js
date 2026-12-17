'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {ReaderLens,normalizeLensSettings,decision,planCommand,MAX_RULES,MAX_RECENT,MAX_LINE}=require('../src/reader-lens');
const {classifyLine}=require('../src/communications');
const {SelfVoiceController}=require('../src/self-voice');
const {normalizeSettings}=require('../src/settings-store');
const {SessionManager}=require('../src/session-manager');
const {clientCommandHelp}=require('../src/client-command-help');
const {JSDOM}=require('jsdom');
const {installFakeXterm}=require('./fake-xterm');

const quiet=normalizeLensSettings({quiet:['dust swirls'],keep:['golden'],channels:['ssf','gossip']});
const decide=(line,settings=quiet,mode='combat')=>decision(line,settings,mode,classifyLine);
const plan=(args,settings=quiet,lens=new ReaderLens())=>planCommand(settings,lens,args,'~',classifyLine);
const miss='You miss the mutant with your sword.';
const hit='(12000) You DEMOLISH a mutant!!!!!!!!';
const tell='Satan tells you, "dust swirls"';
const summary='Reader summary: your gunfire, 3 landed, 1 missed, 1500 total damage.';
const prompt='< 100H 100M 100V >';

test('exact outgoing combat shapes from fight.c, unknown/incoming/compact summary remain audible',()=>{
 for(const line of [miss,hit,'You graze a mutant as you slash it.','Your sword ROCKS THE HELL OUT OF a mutant!!!!!','You SHATTER a mutant with your BRUTE-FORCE punch!!!!!!','You OBLITERATE a mutant with your deadly blade!!'])assert.equal(decide(line).speak,false,line);
 for(const line of ['The mutant misses you with its sword.','A mutant DEMOLISHES YOU!!!!!!!!','You miss the train.','You DEMOLISH a wall.','You DEMOLISH a wall. A door opens!!!!!!!!','You miss the train. A door opens with your key.','You wound a mutant.','You kill a mutant.',summary,prompt,'You miss the mutant with your sword. Critical health!', 'You miss the mutant with your sword. Another line', '[Unknown] '+miss])assert.equal(decide(line).speak,true,line);
 assert.equal(decide(hit,quiet,'on').speak,true);assert.equal(decide(hit,quiet,'off').speak,true);
});
test('literal keep overrides quiet; strict public channel only; priority, prompts, uncertainty protected',()=>{
 for(const line of ['Dust swirls across the room.','[SSF] Satan: Hello there','Satan gossips, "Hello there"','[Gossip] Satan: Another message'])assert.equal(decide(line).speak,false,line);
 for(const line of ['Golden dust swirls.','[System] dust swirls',tell,'[Group] Satan: dust swirls','[Skynet] dust swirls','[unknown] dust swirls','A sign says gossip is fun.','The auctions are cancelled.','Satan gossips, "Critical health!"','Dust swirls. Press enter to continue','Dust swirls:','dust swirls '+prompt,'dust swirls password:','dust swirls\x1b[0m','dust swirls '+ 'x'.repeat(MAX_LINE)])assert.equal(decide(line).speak,true,line);
 assert.equal(decision('[SSF] Satan: hello',quiet,'combat',()=>null).speak,true);
 assert.equal(decide('dust swirls',quiet,'off').speak,true);
});
test('bounded normalized saved definitions, mode not persisted; direct commands strict and preview no side effects',()=>{
 const loaded=normalizeLensSettings({mode:'combat',quiet:[' DUST ','dust','\nbad',...Array.from({length:70},(_,i)=>'noise '+i)],channels:['ssf','tell','system','ssf']});
 assert.equal(loaded.mode,undefined);assert.equal(loaded.quiet.length,MAX_RULES);assert.equal(loaded.quiet[0],'dust');assert.deepEqual(loaded.channels,['ssf']);
 assert.deepEqual(normalizeSettings({accessibility:{readerLens:loaded}}).accessibility.readerLens,loaded);
 assert.deepEqual(normalizeSettings({}).accessibility.readerLens,{quiet:[],keep:[],channels:[]});
 let s=plan(['quiet','Bells Ring']).settings;assert.ok(s.quiet.includes('bells ring'));
 s=plan(['keep','Bells Ring'],s).settings;assert.ok(s.keep.includes('bells ring'));
 s=plan(['remove','quiet','Bells Ring'],s).settings;assert.ok(!s.quiet.includes('bells ring'));
 s=plan(['channel','gossip','speak'],s).settings;assert.deepEqual(s.channels,['ssf']);
 const l=new ReaderLens();l.mode='combat';assert.match(plan(['preview',hit],s,l).message,/Would withhold/);assert.equal(l.filtered,0);
 assert.equal(plan(['off'],s,l).mode,'off');assert.equal(plan(['clear','confirm'],s,l).clear,true);
 assert.deepEqual(plan(['reset','confirm'],s,l).settings,{quiet:[],keep:[],channels:[]});
 for(const a of [['channel','tell','quiet'],['channel','system','quiet'],['clear'],['reset'],['quiet',''],['quiet','a\nb'],['quiet','x'.repeat(121)],['remove','quiet','unknown'],['combat','extra']])assert.equal(plan(a).ok,false,a.join(' '));
});
test('observation bounds and exact repeated lines count separately, no replay or auto announcements',()=>{
 const l=new ReaderLens();assert.equal(l.shouldSpeak(hit,quiet,classifyLine),true);
 l.mode='combat';for(let i=0;i<MAX_RECENT+6;i++)assert.equal(l.shouldSpeak(hit,quiet,classifyLine),false);
 assert.equal(l.filtered,MAX_RECENT+6);assert.equal(l.recent.length,MAX_RECENT);
 assert.match(plan(['recent'],quiet,l).message,/Routine outgoing combat/);
 l.mode='off';assert.equal(l.shouldSpeak(hit,quiet,classifyLine),true);assert.equal(l.recent.length,MAX_RECENT);
 l.clear();assert.equal(l.filtered,0);assert.equal(l.recent.length,0);
});
test('Self-Voice real controller filters only complete ordinary line, priority and explicit speech/boundaries bypass',()=>{
 const spoken=[];const synth={speak:u=>spoken.push(u.text),cancel(){},resume(){}};
 const v=new SelfVoiceController({synth,Utterance:class{constructor(text){this.text=text;}}});
 const l=new ReaderLens();l.mode='combat';v.setEnabled(true);
 const opt={isPriorityLine:t=>classifyLine(t)?.channel==='tell',shouldSpeakLine:t=>l.shouldSpeak(t,quiet,classifyLine)};
 v.write(miss.slice(0,10),opt);assert.equal(spoken.length,0);
 v.write(miss.slice(10)+'\r\n'+tell+'\n'+summary+'\n',opt);
 assert.deepEqual(spoken,[tell,summary]);assert.equal(l.filtered,1);
 v.speak(miss);assert.equal(spoken.at(-1),miss);
 v.write('dust swirls',opt);v.commitBoundary();assert.equal(spoken.at(-1),'dust swirls');assert.equal(l.filtered,1);
 v.setMuted(true);v.write(hit+'\n',opt);assert.equal(l.filtered,1);
});
test('direct-only routing, alternate prefixes and a11y alias; no network deliveries or automated Lens changes',()=>{
 const events=[];const m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}});const s=m.createSession({name:'Main'});
 const send=c=>m.dispatchInput(s.id,c),access=()=>events.filter(e=>e.type==='accessibility-command');
 assert.deepEqual(send('~lens quiet {dust swirls}').deliveries,[]);
 assert.deepEqual(access().at(-1).payload,{operation:'lens-local',args:['quiet','dust swirls']});
 send('~a11y lens channel ssf quiet');assert.deepEqual(access().at(-1).payload,{operation:'lens-local',args:['channel','ssf','quiet']});
 send('~alias {bad} {~lens off}');const n=access().length;send('bad');send('~2 {~lens combat}');assert.equal(access().length,n);
 assert.match(clientCommandHelp('lens','~').join('\n'),/~lens channel/);
});
test('renderer real line pipeline: NF Voice and native exclusive, split ANSI lines retained in Main and communications, secure and other tabs isolated',async()=>{
 const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
 const w=dom.window;
 try{
  for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireSelfVoice:'self-voice',NukeFireNativeReaderOutput:'native-reader-output',NukeFireReaderLens:'reader-lens',NukeFireSoundTriggers:'sound-trigger-engine',NukeFireSpeechMarkers:'speech-markers'}))w[name]=require('../src/'+path);
  installFakeXterm(dom);const spoken=[],native=[],sent=[];
  w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async c=>{sent.push(c);return{ok:true}},nativeReaderOutput:async t=>{native.push(t);return{ok:true,available:true}},onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
  w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
    window.p={active:()=>activeSessionRecord(),bg:()=>ensureSessionRecord({id:'bg',connected:true}),
      lens:handleLocalLensCommand,text:appendMudText,bgText:appendTextToInactiveSession,boundary:applyPromptBoundary,
      activate(record){captureActiveSessionState();state.sessions.activeId=record.id;restoreSessionState(record);},
      start(spoken){state.connected=true;activeSessionRecord().connected=true;state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;state.accessibility.announceImportant=true;state.accessibility.selfVoicePriorityAlertsEnabled=true;selfVoice=new selfVoiceApi.SelfVoiceController({synth:{speak:u=>spoken.push(u.text),cancel(){},resume(){}},Utterance:class{constructor(text){this.text=text;}}});selfVoice.setEnabled(true);},
      switchNative(){selfVoice.setEnabled(false);state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;},
      secure(on){setRemoteEcho(on);},identity(name){updateReaderLensIdentity(activeSessionRecord(),name);},
      explicit(text){announce(text,{force:true});}
    };`);
  const p=w.p;p.start(spoken);const a=p.active(),b=p.bg(),input=w.document.querySelector('#command');input.focus();input.value='draft';
  assert.equal(a.readerLens,undefined);p.lens(['quiet','dust swirls']);p.lens(['channel','ssf','quiet']);p.lens(['combat']);
  spoken.length=0;const colored='\x1b[31m'+hit+'\x1b[0m\r\n';
  p.text(colored.slice(0,17));p.text(colored.slice(17)+miss+'\r\n'+'[SSF] Satan: hello\r\n'+tell+'\r\n'+summary+'\r\n');
  assert.deepEqual(spoken,[tell,summary]);assert.deepEqual(native,[]);assert.equal(a.readerLens.filtered,3);
  for(const line of [hit,miss,'[SSF] Satan: hello',tell,summary])assert.ok(a.readerHistory.snapshot('main').some(e=>e.text===line),line);
  assert.match(a.plainText,/You DEMOLISH/);assert.ok(a.communications.messages.some(e=>e.channel==='ssf'));
  p.text('dust swirls');p.boundary({type:'ga'});assert.equal(spoken.at(-1),'dust swirls');assert.equal(a.readerLens.filtered,3);
  p.explicit(miss);assert.equal(spoken.at(-1),miss);
  p.bgText(b,miss+'\r\n');assert.equal(b.readerLens,undefined);assert.equal(a.readerLens.filtered,3);
  p.activate(b);p.text(miss+'\r\n');assert.equal(spoken.at(-1),miss);
  p.activate(a);p.switchNative();native.length=0;
  p.text(hit+'\r\n'+'dust swirls\r\n'+tell+'\r\n'+summary+'\r\n');
  assert.deepEqual(native,[tell,summary]);assert.equal(a.readerLens.filtered,5);
  p.text('dust swirls');p.boundary({type:'ga'});assert.equal(native.at(-1),'dust swirls');assert.equal(a.readerLens.filtered,5);
  input.focus();input.value='draft';assert.match(p.lens(['recent']).message,/Routine outgoing combat/);
  await Promise.resolve();assert.match(w.document.querySelector('#sr-interrupt-announcer').textContent,/Last withheld/);
  assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);
  p.secure(true);assert.equal(a.readerLens.filtered,0);assert.equal(p.lens(['combat']).ok,false);p.secure(false);
  p.identity('First');p.lens(['clear','confirm']);p.text(miss+'\r\n');assert.equal(a.readerLens.filtered,1);p.identity('Second');assert.equal(a.readerLens.filtered,0);
  p.lens(['off']);native.length=0;p.text(miss+'\r\n');assert.deepEqual(native,[miss]);
  assert.deepEqual(sent,[]);
 }finally{await new Promise(setImmediate);w.close();}
});
