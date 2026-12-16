'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { ReaderHistory, CORE_CATEGORIES, planReviewCategoryChange, normalizeCategoryPreferences } = require('../src/reader-history');
const { SessionManager } = require('../src/session-manager');
const { normalizeBinding } = require('../src/keybinding-engine');
const { clientCommandHelp } = require('../src/client-command-help');
const source = fs.readFileSync('renderer/renderer.js','utf8');
const html = fs.readFileSync('renderer/index.html','utf8');
function flow() {
 let prefs = normalizeCategoryPreferences({});
 const h = new ReaderHistory();
 const edit = (op, ...args) => {
  const choices = [...CORE_CATEGORIES, ...prefs.custom];
  const result = planReviewCategoryChange(prefs, choices, op, args);
  if(result.ok && result.prefs) { prefs=result.prefs; h.configureCategories(prefs); }
  return result;
 };
 return { h, edit, prefs:()=>prefs };
}
test('custom review commands preserve histories through rename and hide, require confirmed removal',()=>{
 const {h,edit,prefs}=flow();
 const added=edit('add','Rare Loot','Ember Core'); assert.ok(added.ok); const id=added.id;
 assert.equal(edit('add','rare loot').ok,false);
 assert.equal(edit('match','Rare Loot','Silver Disc').ok,true);
 assert.equal(edit('match','Rare Loot','silver disc').ok,true); assert.equal(prefs().custom[0].patterns.length,2);
 h.append('main','You receive an EMBER CORE',{source:'terminal'});
 assert.equal(h.categoryStatus(id).count,1);
 assert.equal(edit('rename','Rare Loot','Rewards').ok,true);
 assert.equal(h.categoryStatus(id).count,1);
 assert.equal(edit('hide','Rewards').ok,true); assert.equal(h.select(id),null);
 assert.equal(edit('show','Rewards').ok,true); assert.ok(h.select(id));
 assert.equal(edit('unmatch','Rewards','ember core').ok,true);
 h.append('main','You receive an Ember Core',{source:'terminal'}); assert.equal(h.categoryStatus(id).count,1);
 assert.equal(edit('remove','Rewards').ok,false); assert.equal(h.categoryStatus(id).count,1);
 assert.equal(edit('remove','Rewards','confirm').ok,true); assert.equal(h.categoryStatus(id),null);
 assert.equal(edit('hide','Main Output').ok,false);
 assert.equal(edit('add','Combat').ok,false);
});
test('review search selects newest literal match and leaves cursor alone on misses',()=>{
 const h=new ReaderHistory(); h.append('main','one [rare]');h.append('main','two');h.append('main','three [RARE]');
 assert.equal(h.search('[rare]').text,'three [RARE]');
 assert.equal(h.search('missing'),null); assert.equal(h.current().text,'three [RARE]');
 assert.equal(h.previous().text,'two');
});
test('real session coordinator routes review and hub while disconnected with custom prefix; automation blocked',()=>{
 const events=[];const m=new SessionManager({commandPrefix:'~',handlers:{onEvent:e=>events.push(e)}}); const s=m.createSession({name:'Main'});
 const send = command=>m.dispatchInput(s.id,command);
 const access =()=>events.filter(e=>e.type==='accessibility-command');
 assert.deepEqual(send('~review add {Rare Loot} {Ember Core}').deliveries,[]);
 assert.deepEqual(access().at(-1).payload,{operation:'review-local',args:['add','Rare Loot','Ember Core']});
 send('~a11y');assert.deepEqual(access().at(-1).payload,{operation:'hub-local',value:'help'});
 send('~a11y sounds');assert.deepEqual(access().at(-1).payload,{operation:'hub-local',value:'sounds'});
 send('~a11y status');assert.deepEqual(access().at(-1).payload,{operation:'capabilities'});
 send('~a11y profile list');assert.deepEqual(access().at(-1).payload,{operation:'profile-list'});
 send('~alias {bad} {~review remove {Rare Loot} confirm}'); const count=access().length; send('bad');assert.equal(access().length,count);
 send('~2 {~review list}');assert.equal(access().length,count);
 assert.match(clientCommandHelp('review','~').join('\n'),/~review add/);
});
test('category manager is directly reachable from top of workspace and Preferences, with a single dialog and a commandless shortcut',()=>{
 assert.equal((html.match(/id="review-category-manager"/g)||[]).length,1);
 assert.ok(html.indexOf('id="reader-manage-categories"')<html.indexOf('id="reader-workspace-output-heading"'));
 assert.match(html,/<dialog id="review-category-manager" aria-labelledby="review-category-heading"/);
 assert.match(html,/id="preferences-manage-review"/);
 assert.match(source,/review-category-manager'\)\?\.open\);/);
 assert.match(source,/closeReviewCategoryManager\(\); \}\);/);
 assert.ok(normalizeBinding({id:'test-review',code:'F12',semantic:{type:'accessibility',id:'manage-review-categories'},command:''}));
});
test('modal opens without enabling reader mode and restores initiating control or command draft focus',()=>{
 const calls=[]; const target={isConnected:true,focus:()=>calls.push('restore')};
 const dialog={open:false,showModal(){this.open=true;calls.push('open')},close(){this.open=false;calls.push('close')}};
 const context={document:{activeElement:target},state:{remoteEcho:false},readerHistoryApi:{normalizeCategoryPreferences},$:id=>id==='#review-category-manager'?dialog:{focus:()=>calls.push('create')},renderReviewCategoryManager:()=>calls.push('render'),focusCommand:options=>calls.push(options.preserveSelection?'game-preserve':'game')};
 vm.createContext(context); vm.runInContext(source.slice(source.indexOf('let reviewManagerReturnFocus'),source.indexOf('function openReaderHubSection')),context);
 assert.equal(context.openReviewCategoryManager(),true); assert.deepEqual(calls,['render','open','create']);
 context.closeReviewCategoryManager(); assert.deepEqual(calls.slice(-2),['close','restore']);
 context.openReviewCategoryManager();context.closeReviewCategoryManager(true);assert.deepEqual(calls.slice(-2),['close','game-preserve']);
});
