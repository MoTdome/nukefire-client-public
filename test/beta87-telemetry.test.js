'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { GmcpStore, applyEventPatch } = require('../src/gmcp-store');
const { ConnectionManager, GMCP_SUPPORTS, INITIAL_GMCP_REQUESTS } = require('../src/connection-manager');
const { buildLuaGmcpSnapshot, buildMudletMsdpSnapshot } = require('../src/lua-data-bridge');
const { telemetryLines } = require('../src/telemetry');
const { TelnetParser } = require('../src/telnet-parser');
const { parseMsdp } = require('../src/msdp-parser');
const { SessionManager } = require('../src/session-manager');
const telemetry = {
  alignment: 0, balance: 0, command_stack: 2, damcon: 66, damcon_bps: 6640,
  damcon_spell: 20, damcon_mana: 10, damage_reduction: 900,
  damcon_ascension_bps: 500, dps: 0, experience_tnr: 0, experience_tnr_max: 100,
  combo: ['Bash', '', 'Kick'], focus: { name: '', value: 0 }, group_level: 1,
  lifetime_remorts: 500, current_remorts: 300, class_remorts: 42,
  material_silverdisc: 1, material_embercore: 0, material_dinobrain: 3,
  position: 'fighting', room_mobs: 3, room_players: 1, room_followers: 2,
  weight: { worn: 100, carried: 200, effective: 250, penalty: -5 },
  weight_wait_penalty: 0, items: { count: 10, penalty: -2 }
};
test('advertises telemetry with the complete existing Supports.Set; no extra polling', async () => {
  const c = new ConnectionManager();
  const sent = [];
  c.parser = { gmcpEnabled: true, sendGmcp: (...p) => sent.push(p) };
  c.initializeGmcp();
  await new Promise(resolve => queueMicrotask(resolve));
  assert.equal(sent[1][0], 'Core.Supports.Set');
  assert.deepEqual(sent[1][1], GMCP_SUPPORTS);
  assert.ok(GMCP_SUPPORTS.includes('NukeFire.Telemetry 1'));
  assert.ok(GMCP_SUPPORTS.includes('NukeFire.Knowledge 2'));
  assert.ok(!INITIAL_GMCP_REQUESTS.includes('NukeFire.Telemetry'));
});
test('complete per-session replacement, path patches, Lua GMCP and projected MSDP preserve zero and nested structures', () => {
  const a = new GmcpStore({ includeStateInEvents: false }), b = new GmcpStore();
  let renderer = a.snapshot();
  const event = a.apply({ packageName: 'NUKEFIRE.TELEMETRY', body: telemetry });
  assert.equal(event.packageName, 'NukeFire.Telemetry');
  renderer = applyEventPatch(renderer, event);
  assert.deepEqual(renderer.telemetry.state, telemetry);
  assert.equal(b.snapshot().telemetry.state, null);
  assert.deepEqual(buildLuaGmcpSnapshot(a.snapshot()).snapshot.NukeFire.Telemetry, telemetry);
  const msdp = buildMudletMsdpSnapshot(a.mudletMsdpState()).snapshot;
  assert.equal(msdp.DPS, 0); assert.equal(msdp.CLASS_REMORTS, 42);
  assert.deepEqual(msdp.COMBO, telemetry.combo); assert.equal(msdp.WEIGHT.effective, 250);
  assert.equal(msdp.WEIGHT.penalty, -5); assert.equal(msdp.FOCUS.value, 0);
  a.apply({ packageName: 'NukeFire.Telemetry', body: { dps: 0 } });
  const partial = buildMudletMsdpSnapshot(a.mudletMsdpState()).snapshot;
  assert.equal(partial.DPS, 0); assert.ok(!Object.hasOwn(partial, 'CLASS_REMORTS'));
  a.reset(); assert.equal(a.snapshot().telemetry.state, null);
});
test('Reader telemetry reports precise separate defenses, real zero, missing info, rune-aware load and room counts', () => {
  const text = telemetryLines(telemetry).join('\n');
  for (const expected of ['66.40%', '20%', '10%', '5.00%', '900 points', 'rolling 15 seconds: 0',
    'class 42', 'players including self 1', 'direct followers 2', 'effective 250', 'penalty: -5',
    'combat wait: 0 pulses', 'bank credits: 0', '2: none']) assert.ok(text.includes(expected), expected);
  assert.match(telemetryLines({ dps: 0 }, 'combat').join(' '), /reference melee damcon: unavailable/i);
  assert.match(telemetryLines(null)[0], /unavailable/i);
  assert.equal(telemetryLines(telemetry,'room').length, 3);
});
const bytes = (...parts) => Buffer.concat(parts.map(p => typeof p === 'number' ? Buffer.from([p]) : Buffer.from(p)));
const native = bytes(1,'COMBO',2,5,2,'Bash',2,2,'Kick',6,1,'FOCUS',2,3,1,'name',2,'',1,'value',2,'0',4,1,'DPS',2,'0',1,'REPORTABLE_VARIABLES',2,5,2,'DPS',2,'COMBO',6);
test('native MSDP arrays/tables retain ordered empty elements and scalar strings, malformed frames rejected', () => {
  const data = Object.fromEntries(parseMsdp(native));
  assert.deepEqual(data.COMBO, ['Bash','','Kick']);
  assert.equal(data.FOCUS.name, ''); assert.equal(data.FOCUS.value,'0');
  assert.equal(data.DPS,'0'); assert.deepEqual(data.REPORTABLE_VARIABLES,['DPS','COMBO']);
  for (const invalid of [bytes(1,'X',2,5,2,'A'), bytes(1,'__proto__',2,'X'), bytes(1,'X',2,4), Buffer.alloc(65537)]) assert.equal(parseMsdp(invalid),null);
});
test('fragmented negotiated MSDP is delivered in wire order between terminal/GMCP/prompt events', () => {
  const seen = [];
  const p = new TelnetParser({onData:b=>seen.push(['text',b.toString()]),onMsdp:f=>seen.push(['msdp',f]),onGmcp:g=>seen.push(['gmcp',g.packageName]),onPromptBoundary:()=>seen.push(['prompt']),onSend:()=>{}});
  const wire = bytes(255,251,69,255,251,201,'before',255,250,69,native,255,240,255,250,201,'NukeFire.Telemetry {"dps":0}',255,240,255,249,'after');
  for (let n=0;n<wire.length;n++) p.feed(wire.subarray(n,n+1));
  assert.equal(seen.filter(x=>x[0]==='msdp').length,1);
  const order = seen.filter(x=>x[0]!=='text').map(x=>x[0]);
  assert.deepEqual(order,['msdp','gmcp','prompt']);
  assert.equal(seen.filter(x=>x[0]==='text').map(x=>x[1]).join(''),'beforeafter');
});
test('explicit native replies deliver repeated events, preserve scripts and avoid synthetic double reports', () => {
  const calls=[]; const m = new SessionManager(); const s=m.findSession(m.createSession({name:'Main'}).id);
  m.fireTinTinEvent=(_s,e,args)=>calls.push([e,args]);
  m.fireLuaEventHandlers=(_s,e,args)=>calls.push([e,args]);
  m.handleNativeMsdp(s,parseMsdp(native)); m.handleNativeMsdp(s,parseMsdp(native));
  assert.equal(calls.filter(x=>x[0]==='msdp.DPS').length,2);
  assert.deepEqual(s.nativeMsdp.COMBO,['Bash','','Kick']);
  assert.equal(s.tintin.protocolVariables.get('msdp_dps'),'0');
  const projected=buildMudletMsdpSnapshot({telemetry:{state:telemetry}},{nativeMsdp:s.nativeMsdp}).snapshot;
  assert.equal(projected.DPS,'0'); assert.equal(projected.CLASS_REMORTS,42);
  assert.deepEqual(projected.REPORTABLE_VARIABLES,['DPS','COMBO']);
  m.syncTinTinProtocolVariables(s,{packageName:'NukeFire.Telemetry',body:{dps:12,class_remorts:42}});
  assert.equal(s.tintin.protocolVariables.get('msdp_dps'),'0');
  assert.equal(s.tintin.protocolVariables.get('gmcp_dps'),'12');
  assert.equal(s.tintin.protocolVariables.get('msdp_class_remorts'),'42');
});
test('review command reports on demand, retains each line, speaks once and never requests telemetry',async()=>{
  const source=fs.readFileSync('renderer/renderer.js','utf8'), events=[];
  const ctx={state:{connected:true,gmcp:{telemetry:{state:telemetry}},sessions:{commandPrefix:'#'}},
    normalizeClientCommandPrefix:x=>x,telemetryApi:{telemetryLines},appendSystemMessage:x=>events.push(['display',x]),
    appendClientReaderHistory:x=>events.push(['history',x]),announce:x=>events.push(['speech',x])};
  vm.createContext(ctx); vm.runInContext(source.slice(source.indexOf('function reviewCommandHelpText()'),source.indexOf('let reviewManagerReturnFocus'))+
    source.slice(source.indexOf('async function handleLocalReviewCommand('),source.indexOf('async function handleAccessibilityCommand(')),ctx);
  const result=await ctx.handleLocalReviewCommand(['telemetry','room']);
  assert.equal(result.ok,true); assert.equal(events.filter(x=>x[0]==='speech').length,1);
  assert.equal(events.filter(x=>x[0]==='history').length,3); assert.match(result.message,/followers 2/);
  ctx.state.connected=false;
  assert.match((await ctx.handleLocalReviewCommand(['telemetry'])).message,/unavailable/i);
});
