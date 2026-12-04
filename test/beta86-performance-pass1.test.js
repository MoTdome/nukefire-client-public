'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { GmcpStore } = require('../src/gmcp-store');
const { ConnectionManager } = require('../src/connection-manager');
const { SessionManager } = require('../src/session-manager');
const { buildMudletMsdpSnapshot, diffMudletMsdp } = require('../src/lua-data-bridge');

test('restricted MSDP source preserves the exact sanitized projection and never exposes store references', () => {
  const store = new GmcpStore({ includeStateInEvents: false });
  for (const [packageName, body] of [
    ['Char.Vitals', { hp: 234, mhp: 600, opponent: { hp: 4, name: 'target' } }],
    ['Char.Status', { name: 'Tester', level: 50, str: 12 }],
    ['Char.MaxStats', { hitroll: 40, str_perm: 20 }],
    ['Room.Info', { num: 13, exits: { n: 14 }, name: 'Test' }],
    ['NukeFire.Affects', [{ name: 'sanctuary' }]],
    ['Group', { members: [{ name: 'Tester' }] }],
    ['Extra.Large', { catalog: Array.from({length: 1000}, (_, i) => ({ id: i, name: `Destination ${i}` })) }],
    ['Char.Vitals', { hp: 111, opponent: null }]
  ]) {
    store.apply({ packageName, body });
    const projected = store.mudletMsdpState();
    assert.deepEqual(buildMudletMsdpSnapshot(projected), buildMudletMsdpSnapshot(store.snapshot()));
    assert.deepEqual(Object.keys(projected).sort(), ['affects', 'char', 'room']);
  }
  const detached = store.mudletMsdpState();
  detached.char.vitals.hp = -1;
  detached.room.info.exits.n = -1;
  assert.equal(store.snapshot().char.vitals.hp, 111);
  assert.equal(store.snapshot().room.info.exits.n, 14);
  store.reset();
  assert.deepEqual(buildMudletMsdpSnapshot(store.mudletMsdpState()), buildMudletMsdpSnapshot(store.snapshot()));
});

test('real connection and session hot path never calls the full GMCP snapshot API', () => {
  const store = new GmcpStore({ includeStateInEvents: false });
  store.apply({ packageName: 'Char.Vitals', body: { hp: 42 } });
  const connection = { gmcpStore: store, getMudletMsdpState: ConnectionManager.prototype.getMudletMsdpState };
  const fired = [];
  const manager = {
    getGmcpState() { throw new Error('Full GMCP clone is forbidden on this path'); },
    fireLuaEventHandlers(_session, name, args) { fired.push([name, ...args]); return 1; }
  };
  const session = { id: 'one', connection };
  SessionManager.prototype.syncLuaMudletMsdp.call(manager, session, 'Char.Vitals');
  assert.ok(fired.some(([name, value]) => name === 'msdp.HEALTH' && value === 42));
  fired.length = 0;
  SessionManager.prototype.syncLuaMudletMsdp.call(manager, session, 'Char.Vitals');
  assert.deepEqual(fired, []);
  store.apply({ packageName: 'Char.Vitals', body: { hp: 17 } });
  SessionManager.prototype.syncLuaMudletMsdp.call(manager, session, 'Char.Vitals');
  assert.deepEqual(fired, [['msdp.HEALTH', 17]]);
});

test('primitive comparison still preserves structural equality and removal events', () => {
  assert.deepEqual(diffMudletMsdp({ A: 1, B: { x: 2 }, C: 'gone' }, { A: 1, B: { x: 2 } }), [{ field: 'C', value: undefined }]);
});

// Execute the actual renderer functions against a tiny DOM model, avoiding
// an Electron display dependency while counting real row operations.
const renderer = fs.readFileSync(path.join(__dirname, '../renderer/renderer.js'), 'utf8');
const start = renderer.indexOf('const MAX_LOOT_HISTORY_EVENTS =');
const end = renderer.indexOf('function foundlistSnapshot()', start);
assert.ok(start >= 0 && end > start);
function lootHarness() {
  let created = 0, inserts = 0, removals = 0, live = true, publications = 0;
  class Node {
    constructor() { this.children = []; this.parent = null; this.textContent = ''; this.hidden = false; this.attrs = {}; }
    get firstChild() { return this.children[0] || null; }
    get nextSibling() { return this.parent?.children[this.parent.children.indexOf(this) + 1] || null; }
    setAttribute(k,v) { this.attrs[k] = v; }
    getAttribute(k) { return this.attrs[k]; }
    append(...children) { for (const node of children) { node.parent = this; this.children.push(node); } }
    insertBefore(node, cursor) { inserts++; if (node.parent) node.remove(); const i = cursor ? this.children.indexOf(cursor) : this.children.length; assert.ok(i >= 0); this.children.splice(i,0,node); node.parent=this; }
    remove() { if (!this.parent) return; removals++; const i = this.parent.children.indexOf(this); this.parent.children.splice(i,1); this.parent=null; }
  }
  const elements = Object.fromEntries(['list','empty','status','more'].map(k => [`#loot-history-${k}`, new Node()]));
  const state = { lootHistory: { events: [], filter: 'all', nextId: 1, visibleLimit: 250 } };
  const ctx = vm.createContext({ state, lootHistoryRenderedRows: new Map(), $: k => elements[k],
    document: { createElement() { created++; return new Node(); }, querySelectorAll() { return []; } },
    panelHasLiveSurface: () => live, deferSessionEventRender: () => false,
    setTextIfChanged: (el, s) => { if (el.textContent !== s) el.textContent=s; },
    setAttributeIfChanged: (el,k,v) => { if(el.getAttribute(k)!==v)el.setAttribute(k,v); },
    schedulePanelPopoutPublish() { publications++; }, activeSessionRecord: () => null
  });
  vm.runInContext(renderer.slice(start,end),ctx);
  return { state, ctx, list: elements['#loot-history-list'], status: elements['#loot-history-status'], setLive(v) { live=v; }, stats: () => ({created,inserts,removals,publications}), add(i, category='equipment') { ctx.addLootHistoryEvent(state.lootHistory,{schema:1,kind:'item',category,item:{name:`Item ${i}`}}); }, render() { ctx.renderLootHistory(); } };
}
test('hidden loot is retained without DOM work and newest row updates reuse all retained rows', () => {
  const h = lootHarness(); h.setLive(false);
  for(let i=0;i<250;i++) {h.add(i);h.render();}
  assert.equal(h.stats().created,0); assert.equal(h.stats().publications,0); assert.equal(h.state.lootHistory.renderDirty,true);
  h.setLive(true); h.render(); const original = h.list.children.slice(); const before = h.stats();
  assert.equal(original.length,250); assert.equal(h.state.lootHistory.renderDirty,false);
  h.add(250); h.render();
  assert.equal(h.stats().created-before.created,4); assert.equal(h.stats().inserts-before.inserts,1); assert.equal(h.stats().removals-before.removals,1);
  assert.equal(h.list.children[1],original[0]); assert.equal(h.list.children[249],original[248]);
  assert.match(h.status.textContent,/showing newest 250 of 251/);
  const unchanged=h.stats(); h.render(); assert.equal(h.stats().created,unchanged.created); assert.equal(h.stats().inserts,unchanged.inserts); assert.equal(h.stats().removals,unchanged.removals);
});
test('loot filter, show older, session identity and clear preserve order and content', () => {
  const h=lootHarness(); for(let i=0;i<300;i++)h.add(i,i%2?'equipment':'key'); h.render();
  h.ctx.showOlderLootHistory(); assert.equal(h.list.children.length,300);
  h.ctx.setLootHistoryFilter('key'); assert.equal(h.list.children.length,150); assert.equal(h.list.children[0].children[0].textContent,'Item 298');
  h.state.lootHistory={events:[], filter:'all',nextId:1,visibleLimit:250}; h.add(999); h.render(); assert.equal(h.list.children.length,1); assert.equal(h.list.children[0].children[0].textContent,'Item 999');
  h.state.lootHistory.events=[];h.render();assert.equal(h.list.children.length,0);
});
