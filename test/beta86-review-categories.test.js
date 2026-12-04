'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ReaderHistory, normalizeCategoryPreferences } = require('../src/reader-history');
const { normalizeSettings } = require('../src/settings-store');
const prefs = {custom:[{id:'custom:loot',label:'Loot finds',patterns:['receive','Credits']}],hidden:['combat','main'],order:['custom:loot','rooms']};
test('custom categories collect future terminal lines once, silently, with isolated sessions',()=>{
 const a=new ReaderHistory({categoryPreferences:prefs}), b=new ReaderHistory({categoryPreferences:prefs});
 a.append('main','You RECEIVE 15 credits',{source:'terminal',markRead:true});
 a.append('main','Something else',{source:'terminal'});
 a.append('main','Receive fake',{source:'client'});
 assert.equal(a.categoryStatus('custom:loot').count,1);
 assert.equal(a.categoryStatus('custom:loot').speechPolicy,'quiet');
 assert.equal(a.latest('custom:loot').text,'You RECEIVE 15 credits');
 assert.equal(b.categoryStatus('custom:loot').count,0);
 assert.equal(a.categoryStatus('main').count,3);
});
test('hide restores without data loss, main permanent, order respected',()=>{
 const a=new ReaderHistory({categoryPreferences:prefs});
 a.append('combat','hit'); a.append('rooms','room');
 assert.deepEqual(a.availableCategories().map(x=>x.id),['main','custom:loot','rooms']);
 a.configureCategories({...prefs,hidden:[]});
 assert.equal(a.categoryStatus('combat').count,1);
 assert.ok(a.select('combat'));
 a.configureCategories(prefs); assert.equal(a.selectedId,'main');
 assert.equal(a.select('combat'),null);
});
test('rename retains history, delete removes entries and matching',()=>{
 const a=new ReaderHistory({categoryPreferences:prefs});
 a.append('main','receive',{source:'terminal'});
 a.configureCategories({...prefs,custom:[{...prefs.custom[0],label:'Rewards'}]});
 assert.equal(a.categoryStatus('custom:loot').label,'Rewards');
 assert.equal(a.categoryStatus('custom:loot').count,1);
 a.select('custom:loot'); a.configureCategories({});
 assert.equal(a.categoryStatus('custom:loot'),null); assert.equal(a.selectedId,'main');
 a.append('main','receive',{source:'terminal'}); assert.equal(a.categoryStatus('custom:loot'),null);
});
test('settings retain normalized preferences and reject reserved custom ids',()=>{
 const input={...prefs,custom:[...prefs.custom,{id:'main',label:'bad'}]};
 const normalized=normalizeCategoryPreferences(input);
 assert.equal(normalized.custom.length,1); assert.deepEqual(normalized.hidden,['combat']);
 assert.deepEqual(normalizeSettings({accessibility:{reviewCategories:input}}).accessibility.reviewCategories,normalized);
 assert.deepEqual(normalizeCategoryPreferences(null),{custom:[],hidden:[],order:[]});
});


const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const rendererSource = fs.readFileSync(path.join(__dirname, '../renderer/renderer.js'), 'utf8');
const readerSource = fs.readFileSync(path.join(__dirname, '../src/reader-history.js'), 'utf8');
const initializer = rendererSource.slice(rendererSource.indexOf('function applyReviewCategoryPreferences('), rendererSource.indexOf('function reviewCategoryChoices('));

test('missing optional Reader module cannot abort unrelated persistent settings restoration', () => {
  const manager = { hidden: false, open: false };
  const state = { accessibility: {}, sessions: { records: {} } };
  const context = vm.createContext({ state, readerHistoryApi: {}, $: () => manager });
  vm.runInContext(initializer, context);
  context.applyReviewCategoryPreferences(prefs);
  assert.equal(state.accessibility.reviewCategories, prefs);
  assert.equal(manager.hidden, true);
  assert.doesNotThrow(() => context.applyReviewCategoryPreferences(undefined));
});

test('browser Reader History export restores saved categories into existing sessions', () => {
  const browser = vm.createContext({ window: {} });
  vm.runInContext(readerSource, browser);
  const api = browser.window.NukeFireReaderHistory;
  const history = new api.ReaderHistory();
  const state = { accessibility: {}, sessions: { records: { main: { readerHistory: history } } } };
  const manager = { hidden: false, open: false };
  const context = vm.createContext({ state, readerHistoryApi: api, $: () => manager });
  vm.runInContext(initializer, context);
  context.applyReviewCategoryPreferences(prefs);
  assert.equal(manager.hidden, false);
  history.append('main', 'You receive credits', { source: 'terminal' });
  assert.equal(history.categoryStatus('custom:loot').count, 1);
  assert.equal(history.select('combat'), null);
});
