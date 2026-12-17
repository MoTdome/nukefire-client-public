'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { ReaderHistory } = require('../src/reader-history');
const { ReaderBookmarkStore, MAX_BOOKMARKS, MAX_TEXT, MAX_CONTEXT } = require('../src/reader-bookmarks');
const { SessionManager } = require('../src/session-manager');
const { clientCommandHelp } = require('../src/client-command-help');
const { JSDOM } = require('jsdom');
const { installFakeXterm } = require('./fake-xterm');
const newHistory = opts=>new ReaderHistory(opts);
const add=(h,id,text,label=id,source='terminal')=>h.append(id,text,{label,source});
const commands=(store,h)=>(...args)=>store.command(h,args,'~','Tester');

test('save exact reviewed entry and nearby same-category context without moving cursor or marking anything read',()=>{
  const h=newHistory(), s=new ReaderBookmarkStore(), c=commands(s,h);
  for(const text of ['one','two','three','four','five']) add(h,'main',text,'Main Output');
  add(h,'rooms','Another room','Rooms','gmcp:room');
  h.oldest();h.move(2);
  const cursor=h.bookmarkPosition(), read=h.readSeq.get('main');
  assert.equal(c('add','Important').ok,true);
  assert.deepEqual(h.bookmarkPosition(),cursor);assert.equal(h.readSeq.get('main'),read);
  assert.equal(s.find('IMPORTANT').text,'three');
  assert.deepEqual(s.find('important').before,['one','two']);
  assert.deepEqual(s.find('important').after,['four','five']);
  assert.match(c('context','Important').message,/Before: one\nBefore: two\nBookmarked: three\nAfter: four\nAfter: five/);
  assert.doesNotMatch(c('context','Important').message,/Another room/);
  assert.equal(c('read','important').reviewText,'three');
  assert.deepEqual(h.bookmarkPosition(),cursor);
});

test('latest category capture ignores its cursor, bookmark feedback is ineligible, and names are case-insensitive',()=>{
  const h=newHistory(), s=new ReaderBookmarkStore(), c=commands(s,h);
  add(h,'main','Original','Main Output');
  add(h,'main','Saved Bookmark 1','Main Output','client:bookmark-command');
  add(h,'comm:tell','First tell','Tell','communication:tell');
  add(h,'comm:tell','Second tell','Tell','communication:tell');
  h.oldest('comm:tell');
  assert.equal(c('add').ok,true);assert.equal(s.find('Bookmark 1').text,'Original');
  assert.equal(c('add','A tell','Tell').ok,true);
  assert.equal(s.find('a TELL').text,'Second tell');
  assert.equal(h.selectedId,'main');
  assert.equal(c('add','A TELL','Tell').ok,false);
  assert.equal(c('rename','A tell','Quest hint').ok,true);
  assert.equal(c('rename','Quest hint','Bookmark 1').ok,false);
  assert.match(c('find','second tell').message,/Quest hint/);
  assert.equal(c('remove','Quest hint').ok,false);
  assert.equal(c('remove','Quest hint','confirm').ok,true);
  assert.equal(s.find('Quest hint'),undefined);
  h.latest();
  assert.equal(c('add','Bad').ok,false,'explicit bookmark feedback is not capturable');
});

test('jump targets exact sequence even for repeated text, next/previous and back preserve original position',()=>{
  const h=newHistory(),s=new ReaderBookmarkStore(),c=commands(s,h);
  add(h,'main','Read here','Main Output');add(h,'main','Later','Main Output');
  h.oldest();
  const start=h.bookmarkPosition();
  add(h,'rooms','Same room','Rooms');const second=add(h,'rooms','Same room','Rooms');
  c('add','Room','Rooms');add(h,'rooms','New room','Rooms');c('add','New','Rooms');
  const read=c('jump','Room');assert.equal(read.reviewText,'Same room');
  assert.equal(h.bookmarkPosition().seq,second.seq);
  assert.equal(h.selectedId,'rooms');
  assert.equal(c('next').reviewText,'New room');assert.equal(c('previous').reviewText,'Same room');
  assert.equal(c('back').reviewText,'Read here');assert.deepEqual(h.bookmarkPosition(),start);
  assert.equal(c('back').ok,false);
  // Back to a no-cursor, live category rather than inventing a cursor/read.
  h.select('damage',{includeEmpty:true});
  c('last');assert.match(c('back').message,/Live review position restored/);assert.deepEqual(h.bookmarkPosition(),{categoryId:'damage',seq:null});
});

test('eviction, simultaneous category trimming and hidden/deleted categories use saved copy without a false jump',()=>{
  const h=newHistory({maxEntriesPerCategory:3}),s=new ReaderBookmarkStore(),c=commands(s,h);
  add(h,'main','first','Main Output');h.oldest();c('add','First');
  for(let i=0;i<4;i++) add(h,'main','other '+i,'Main Output');
  const old=h.bookmarkPosition();assert.equal(c('add','stale cursor').ok,false);
  assert.match(c('jump','First').message,/unavailable or hidden/);assert.equal(c('read','First').reviewText,'first');
  assert.deepEqual(h.bookmarkPosition(),old);assert.equal(c('back').ok,false);
  add(h,'rooms','Hidden room','Rooms');c('add','Room','Rooms');
  h.configureCategories({hidden:['rooms']});
  assert.equal(c('add','No','Rooms').ok,false);assert.match(c('jump','Room').message,/review position unchanged/);
  h.configureCategories({});assert.equal(c('jump','Room').reviewText,'Hidden room');
  // Clear source: retained copy remains, but original anchor cannot be followed.
  h.clear('rooms');assert.match(c('list').message,/Saved copy only/);
  assert.equal(c('read','Room').reviewText,'Hidden room');
  assert.equal(c('back').ok,false,'first position was evicted');
  assert.equal(c('clear').ok,false);assert.equal(c('clear','confirm').ok,true);
  assert.match(c('list').message,/No bookmarks/);
});

test('bounded intentional copies; no input/character/network persistence or automatic capture',()=>{
  const h=newHistory(),s=new ReaderBookmarkStore(),c=commands(s,h);
  add(h,'main','x'.repeat(MAX_CONTEXT+100),'Main Output');
  add(h,'main','a'.repeat(MAX_TEXT+100),'Main Output');
  assert.equal(s.items.size,0);
  for(let i=0;i<MAX_BOOKMARKS;i++) assert.equal(c('add','n'+i).ok,true);
  assert.equal(c('add','overflow').ok,false);
  assert.ok(s.find('n0').text.length<=MAX_TEXT);assert.match(s.find('n0').text,/saved excerpt/);
  assert.ok(s.find('n0').before[0].length<=MAX_CONTEXT);
  assert.equal(c('rename','n0','x'.repeat(65)).ok,false);
  assert.equal(c('find','').ok,false);
  assert.equal(c('add','bad\x01name').ok,false);
});

test('direct command routing respects custom prefix, alias and automation restrictions',()=>{
  const events=[];const m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}});const s=m.createSession({name:'Main'});
  const send=c=>m.dispatchInput(s.id,c), access=()=>events.filter(e=>e.type==='accessibility-command');
  assert.deepEqual(send('~bookmark add {Quest clue} {Rooms}').deliveries,[]);
  assert.deepEqual(access().at(-1).payload,{operation:'bookmark-local',args:['add','Quest clue','Rooms']});
  send('~a11y bookmark jump {Quest clue}');assert.deepEqual(access().at(-1).payload,{operation:'bookmark-local',args:['jump','Quest clue']});
  send('~alias {bad} {~bookmark clear confirm}');const count=access().length;send('bad');send('~2 {~bookmark list}');assert.equal(access().length,count);
  assert.match(clientCommandHelp('bookmark','~').join('\n'),/~bookmark add/);
});

test('real session runtime excludes only bookmark feedback from automatic capture and keeps unfinished original line',()=>{
  const runtimeApi=require('../src/session-runtime'),historyApi=require('../src/reader-history');
  const r=runtimeApi.createSessionRuntime({id:'x'},{readerHistoryApi:historyApi});
  runtimeApi.appendText(r,'Game line\nunfinished');
  runtimeApi.appendSystem(r,'Bookmark feedback','info',{readerSource:'client:bookmark-command'});
  assert.deepEqual(r.readerHistory.snapshot('main').map(e=>[e.text,e.source]),[
    ['Game line','terminal'],['unfinished','terminal'],['[Bookmark feedback]','client:bookmark-command']
  ]);
  const s=new ReaderBookmarkStore(),c=commands(s,r.readerHistory);
  c('add');assert.equal(s.find('Bookmark 1').text,'unfinished');
});

test('renderer: one speech, native and NF Voice, draft/cursor retention, input security and session isolation',async()=>{
  const dom=new JSDOM(fs.readFileSync('renderer/index.html','utf8'),{runScripts:'outside-only',url:'https://nukefire.test/'});
  const w=dom.window;
  try {
    for(const [name,path] of Object.entries({NukeFireAnsi:'ansi-parser',NukeFireCommunications:'communications',NukeFireReaderHistory:'reader-history',NukeFireReaderBookmarks:'reader-bookmarks',NukeFireSessions:'session-runtime',NukeFireReaderReview:'reader-review',NukeFireAccessibilityRouter:'accessibility-router',NukeFireGmcpStore:'gmcp-store',NukeFireGameplayWatches:'gameplay-watches',NukeFireGameplayRecap:'gameplay-recap',NukeFireCombatNarration:'combat-narration'}))w[name]=require('../src/'+path);
    installFakeXterm(dom);const spoken=[],sent=[],clip=[];
    w.nukefire={send:async c=>{sent.push(c);return{ok:true}},sendGmcp:async c=>{sent.push(c);return{ok:true}},writeClipboardText:async t=>{clip.push(t);return{ok:true}},onText:()=>{},onStatus:()=>{},onGmcp:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}};
    w.eval(fs.readFileSync('renderer/renderer.js','utf8')+`
      window.p={active:()=>activeSessionRecord(),bg:()=>ensureSessionRecord({id:'bg',connected:true}),
        bookmark:handleLocalBookmarkCommand,copy:copyReviewedText,packet:applyGmcp,text:appendMudText,
        activate(record){captureActiveSessionState();state.sessions.activeId=record.id;restoreSessionState(record);},
        start(spoken){state.connected=true;activeSessionRecord().connected=true;state.accessibility.selfVoiceEnabled=true;state.accessibility.selfVoiceMuted=false;state.accessibility.selfVoiceForegroundOnly=false;state.accessibility.announceImportant=true;selfVoice={speak:(text,opts)=>spoken.push({text,opts}),write(){},setSession(){}};},
        native(){state.accessibility.selfVoiceEnabled=false;state.accessibility.screenReaderMode=true;},
        secure(on){state.remoteEcho=on;activeSessionRecord().remoteEcho=on;},
        last:()=>state.lastReviewedText
      };`);
    const p=w.p;p.start(spoken);
    const a=p.active(),b=p.bg();
    a.readerHistory.clear('main');
    p.text('Important game line\r\nAnother game line\r\n');
    a.readerHistory.oldest();
    const cursor=a.readerHistory.bookmarkPosition(), input=w.document.querySelector('#command');
    input.focus();input.value='draft';
    spoken.length=0;
    assert.equal(p.bookmark(['add','Memory']).ok,true);
    assert.equal(spoken.length,1);assert.match(spoken[0].text,/Saved Memory/);
    assert.deepEqual(a.readerHistory.bookmarkPosition(),cursor);
    assert.equal(a.readerBookmarks.find('Memory').text,'Important game line');
    assert.equal(p.bookmark(['add','Other','Main Output']).ok,true);
    assert.equal(a.readerBookmarks.find('Other').text,'Another game line','do not capture bookmark feedback');
    assert.equal(input.value,'draft');assert.equal(w.document.activeElement,input);
    assert.equal(p.bookmark(['read','Memory']).ok,true);assert.equal(p.last(),'Important game line');
    await p.copy();assert.equal(clip.at(-1),'Important game line');
    p.secure(true);const count=spoken.length;assert.equal(p.bookmark(['list']).ok,false);assert.equal(spoken.length,count);p.secure(false);
    p.activate(b);assert.match(p.bookmark(['list']).message,/No bookmarks/);assert.equal(p.last(),'');
    b.readerHistory.append('main','Background line',{source:'terminal'});
    assert.equal(p.bookmark(['add','Memory']).ok,true);assert.equal(b.readerBookmarks.find('Memory').text,'Background line');
    p.activate(a);assert.equal(p.last(),'Important game line');
    assert.equal(a.readerBookmarks.find('Memory').text,'Important game line');
    p.native();p.bookmark(['jump','Memory']);await Promise.resolve();
    assert.match(w.document.querySelector('#sr-interrupt-announcer').textContent,/Important game line/);
    assert.equal(a.readerHistory.bookmarkPosition().seq,cursor.seq);
    a.readerHistory.clear('main');p.bookmark(['jump','Memory']);await Promise.resolve();
    assert.match(w.document.querySelector('#sr-interrupt-announcer').textContent,/Saved copy: Important game line/);
    assert.equal(p.bookmark(['clear','confirm']).ok,true);assert.equal(a.readerBookmarks.items.size,0);assert.equal(b.readerBookmarks.items.size,1);
    assert.deepEqual(sent,[]);
  }finally{await new Promise(setImmediate);w.close();}
});
