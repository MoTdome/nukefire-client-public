'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const mapper=require('../src/mapper'),{Explorer,createView,command,MAX_ROOMS,MAX_MARKS}=require('../src/accessible-map');
const {SessionManager}=require('../src/session-manager'),{clientCommandHelp}=require('../src/client-command-help');
const {JSDOM}=require('jsdom'),{installFakeXterm}=require('./fake-xterm');
const graph=new mapper.MapperGraph({rooms:{
  100:{id:100,name:'Gate',exits:{east:101,west:109}},
  101:{id:101,name:'Hall',exits:{east:102,south:103}},
  102:{id:102,name:'Vault',exits:{}},
  103:{id:103,name:'Steps',exits:{north:101,down:104}},
  104:{id:104,name:'Cellar',exits:{}},
  109:{id:109,name:'Other Character Secret',exits:{}}
},characters:{prime:{name:'Prime',visited:[100,101,103,104]},other:{name:'Other',visited:[109]}}});
const info={num:100,name:'Gate',zone:1,terrain:'City',exit_details:{east:{to:101,closed:false,locked:false},north:{to:109,closed:false,locked:false},south:{to:105,closed:true,locked:true}}};
const raw={center:100,rooms:[{id:100,name:'Gate'},{id:101,name:'Hall'},{id:102,name:'Vault'}],links:[
  {from:100,to:101,direction:'east',bidirectional:false},
  {from:101,to:102,direction:'east',bidirectional:true,closed:true},
  {from:100,to:102,direction:'south',bidirectional:false}
]};
const snap=mapper.normalizeServerSnapshot(raw);
const view=(options={})=>createView({graph,currentId:'100',roomInfo:info,snapshot:snap,visited:id=>graph.hasVisited('prime',id),...options});
const run=(args,v=view(),e=new Explorer())=>command(v,e,args,'~');
test('current Room.Info wins; only local or visited names; unknown and locked exits described without disclosing other-character records',()=>{
 const here=run(['here']).message;
 assert.match(here,/Actual last-reported location/);assert.match(here,/east: Hall/);
 assert.match(here,/north: unexplored destination/);assert.match(here,/south: unexplored destination.*locked/);
 assert.doesNotMatch(here,/Other Character Secret|Vault|west:/);
 assert.equal(run(['inspect','109']).ok,false);
 assert.equal(run(['step','north']).ok,false);
 assert.equal(run(['step','south']).ok,false);
 assert.equal(run(['route','102']).ok,false);
 assert.match(run(['frontier']).message,/north: unexplored destination/);
});
test('virtual inspection, one-way edges, explicit back, route starts at actual room and no graph mutations',()=>{
 const e=new Explorer(),v=view(),before=graph.serialize();
 assert.match(run(['step','east'],v,e).message,/Hall.*character has not moved/);
 assert.equal(e.cursor,'101');assert.equal(run(['step','west'],v,e).ok,false);
 assert.match(run(['route','101'],v,e).message,/1 step\(s\). east.*No movement sent/);
 assert.equal(e.cursor,'101');
 assert.match(run(['back'],v,e).message,/Actual last-reported location/);
 assert.equal(e.cursor,'');assert.deepEqual(graph.serialize(),before);
});
test('bidirectional BIGMAP links do not prove the reverse door is open',()=>{
 const v=view({snapshot:mapper.normalizeServerSnapshot({...raw,links:[{from:101,to:100,direction:'west',bidirectional:true},{from:101,to:102,direction:'east',bidirectional:true}]})});
 assert.match(v.exits('102')[0].status,/reverse door state unknown/);
 assert.match(v.exits('101').find(e=>e.direction==='west').status,/last reported open/);
});
test('historical visited routes identified as uncertain; stale local snapshot discarded',()=>{
 const v=view({snapshot:{...snap,centerId:'999'}});
 assert.match(run(['route','104'],v).message,/east, south, down.*historical or unknown door state/);
 assert.equal(run(['inspect','102'],v).ok,false);
 assert.match(run(['nearby'],v).message,/historical links/);
});
test('landmarks session-local, bounded, exact, confirmed delete, stale room refusal',()=>{
 const e=new Explorer(),v=view();
 assert.ok(run(['mark','Home base'],v,e).ok);assert.equal(run(['mark','HOME BASE'],v,e).ok,false);
 assert.match(run(['route','home base'],v,e).message,/Already at/);
 assert.equal(run(['route','home base'],v,new Explorer()).ok,false);
 for(let i=1;i<MAX_MARKS;i++) assert.ok(run(['mark','Mark '+i],v,e).ok);
 assert.equal(run(['mark','extra'],v,e).ok,false);
 assert.match(run(['marks','4'],v,e).message,/Page 4 of 4/);
 assert.equal(run(['unmark','Home base'],v,e).ok,false);
 assert.ok(run(['unmark','HOME BASE','confirm'],v,e).ok);
 e.reset();assert.equal(e.marks.size,0);
});
test('large historical traversal bounded and pages validated',()=>{
 const calls=new Set(),rooms=new Map();
 for(let i=1;i<=6000;i++) rooms.set(String(i),{id:String(i),name:'Room '+i,exits:{north:String(i*3),east:String(i*3+1),south:String(i*3+2)}});
 const v=createView({graph:{room:id=>{calls.add(id);return rooms.get(id);}},currentId:'1',visited:id=>rooms.has(id)});
 assert.match(run(['nearby','8'],v).message,/Search limit reached/);
 assert.ok(calls.size<=MAX_ROOMS*4);
 assert.equal(run(['nearby','9'],v).ok,false);
 assert.equal(run(['nearby','1','999'],v).ok,false);
 assert.equal(run(['route','6000'],v).ok,false);
});
test('direct-only command routing, alias and alternate prefix; no gameplay commands',()=>{
 const events=[],m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}}),s=m.createSession({name:'Main'});
 const send=c=>m.dispatchInput(s.id,c),access=()=>events.filter(e=>e.type==='accessibility-command');
 assert.deepEqual(send('~explore route {home base}').deliveries,[]);
 assert.deepEqual(access().at(-1).payload,{operation:'explore-local',args:['route','home base']});
 send('~a11y explore step east');assert.deepEqual(access().at(-1).payload,{operation:'explore-local',args:['step','east']});
 send('~alias {bad} {~explore here}');const n=access().length;send('bad');send('~2 {~explore here}');assert.equal(access().length,n);
 assert.match(clientCommandHelp('explore','~').join('\n'),/~explore frontier|~explore \{nearby\|frontier\}/);
});
test('renderer command is read-only, single speech owner, secure and session-local map cursors',async()=>{
 const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
 const w=dom.window;
 try{
  for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireSelfVoice:'self-voice',NukeFireNativeReaderOutput:'native-reader-output',NukeFireMapper:'mapper',NukeFireAccessibleMap:'accessible-map'}))w[name]=require('../src/'+path);
  installFakeXterm(dom);const spoken=[],sent=[];
  w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async c=>{sent.push(c);return{ok:true}},onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
  w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
    window.p={active:()=>activeSessionRecord(),bg:()=>ensureSessionRecord({id:'bg',connected:true}),
      explore:handleLocalExploreCommand, identity:name=>noteAccessibleMapPacket(activeSessionRecord(),'Char.Status',{name}),
      current(graph,info,snapshot,spoken){state.mapper.graph=graph;state.mapper.ready=true;state.mapper.liveStateReady=true;state.mapper.lastRoomId='100';state.mapper.liveSnapshot=snapshot;state.connected=true;const record=activeSessionRecord();record.connected=true;record.gmcp=state.gmcp={char:{status:{name:'Prime'}},room:{info}};record.exploreIdentity='prime';state.workspace.currentCharacterKey='prime';
      state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;selfVoice=new selfVoiceApi.SelfVoiceController({synth:{speak:u=>spoken.push(u.text),cancel(){},resume(){}},Utterance:class{constructor(text){this.text=text;}}});selfVoice.setEnabled(true);},
      secure(on){setRemoteEcho(on);},reset(){resetAccessibleMap(activeSessionRecord());},
      native(){selfVoice.setEnabled(false);state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;}
    };`);
  const p=w.p;p.current(graph,info,snap,spoken);const a=p.active(),b=p.bg(),input=w.document.querySelector('#command');input.focus();input.value='draft';
  spoken.length=0;assert.ok(p.explore(['step','east']).ok);assert.equal(spoken.length,1);assert.match(spoken[0],/Hall/);
  assert.ok(p.explore(['mark','Hall']).ok);assert.equal(a.mapExplorer.cursor,'101');assert.equal(b.mapExplorer,undefined);
  assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);assert.deepEqual(sent,[]);
  assert.ok(a.readerHistory.snapshot('client-reader').some(e=>e.text.includes('Hall')));
  p.native();spoken.length=0;assert.ok(p.explore(['route','Hall']).ok);assert.equal(spoken.length,0);
  await Promise.resolve();assert.match(w.document.querySelector('#sr-interrupt-announcer').textContent,/Route preview/);
  p.identity('Other');assert.equal(a.mapExplorer,null);assert.equal(p.explore(['here']).ok,false);
  p.secure(true);assert.equal(p.explore(['help']).ok,false);p.secure(false);assert.deepEqual(sent,[]);
 }finally{await new Promise(setImmediate);w.close();}
});
