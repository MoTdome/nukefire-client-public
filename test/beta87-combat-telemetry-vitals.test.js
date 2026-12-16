'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const telemetry = require('../src/telemetry');
const { normalizeBinding } = require('../src/keybinding-engine');
const { GmcpStore } = require('../src/gmcp-store');
const { installFakeXterm } = require('./fake-xterm');
const source = fs.readFileSync('renderer/renderer.js', 'utf8');
const html = fs.readFileSync('renderer/index.html', 'utf8');

test('shared visual/speech projection preserves precise reference DAMCON, DPS zero, and unavailable values', () => {
  const render = body => telemetry.formatCombatTelemetryVitals(telemetry.combatTelemetryValues(body));
  const both = render({ damcon: 66, damcon_bps: 6640, dps: 0, class_remorts: 42 });
  assert.equal(both.damcon, '66.40%');
  assert.equal(both.dps, '0');
  assert.equal(both.damconSpeech, 'Reference melee DAMCON 66.40 percent');
  assert.match(both.dpsSpeech, /rolling 15 seconds: 0$/u);
  assert.equal(render({ damcon: 61, dps: 12000 }).damcon, '61%');
  assert.equal(render({ damcon_bps: 0 }).damcon, '0.00%');
  for (const input of [null, {}, { damcon_bps: '6640', dps: '0' }]) {
    assert.equal(render(input).damcon, 'Unavailable');
    assert.equal(render(input).dps, 'Unavailable');
  }
});

test('telemetry-only updates are scalar-deduplicated, independent of core vitals/state and silent', () => {
  const elements = Object.fromEntries(['vitals-damcon','vitals-dps','telemetry-state'].map(id => ['#'+id, {textContent:'Unavailable'}]));
  let writes = 0, lookups = 0;
  const context = { telemetryApi:telemetry, state:{connected:true,gmcp:{telemetry:{state:{damcon_bps:6640,dps:0}}}},
    deferSessionEventRender: () => false,
    $: id => { lookups++; return elements[id]; },
    setTextIfChanged: (e, value) => { if (e.textContent !== value) { e.textContent = value; writes++; } }
  };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('let lastRenderedCombatTelemetry'),source.indexOf('function parseVitalsFromText')),context);
  context.renderCombatTelemetry();
  assert.equal(elements['#vitals-damcon'].textContent,'66.40%');
  assert.equal(elements['#vitals-dps'].textContent,'0');
  assert.equal(writes,3);
  for (let i=0;i<100;i++) {
    context.state.gmcp.telemetry.state={damcon_bps:6640,dps:0,balance:i};
    context.renderCombatTelemetry();
  }
  assert.equal(writes,3); assert.equal(lookups,3);
  context.state.gmcp.telemetry.state={damcon_bps:6640,dps:10};
  context.renderCombatTelemetry(); assert.equal(writes,5);
  context.state.connected=false; context.renderCombatTelemetry();
  assert.equal(elements['#vitals-damcon'].textContent,'Unavailable');
  assert.equal(elements['#vitals-dps'].textContent,'Unavailable');
  // Session restoration uses the same renderer with the newly active snapshot.
  context.state.connected=true; context.state.gmcp={telemetry:{state:{damcon_bps:1234,dps:500}}};
  context.renderCombatTelemetry();
  assert.equal(elements['#vitals-damcon'].textContent,'12.34%');
  assert.equal(elements['#vitals-dps'].textContent,'500');
  context.state.gmcp={telemetry:{state:null}}; context.renderCombatTelemetry();
  assert.equal(elements['#vitals-damcon'].textContent,'Unavailable');
  assert.equal(elements['#vitals-dps'].textContent,'Unavailable');
  assert.match(source,/if \(fullRefresh \|\| packageName === 'NukeFire\.Telemetry'\) renderCombatTelemetry\(\)/);
  assert.doesNotMatch(source,/\'Char.StatusVars\', \'Room.Info\', \'Group\', \'Group.Remove\', \'NukeFire.Telemetry\'/);
});

test('full renderer presents GMCP values in Combat Vitals, preserves focus, speaks only on request and clears on disconnect',async()=>{
  const dom = new JSDOM(html,{runScripts:'outside-only',url:'https://nukefire.test/'});
  try {
    const handlers={}, sent=[];
    dom.window.NukeFireAnsi=require('../src/ansi-parser');
    dom.window.NukeFireTelemetry=telemetry;
    dom.window.NukeFireGmcpStore=require('../src/gmcp-store');
    installFakeXterm(dom);
    dom.window.nukefire={
      connect:async()=>({ok:true}),disconnect:async()=>({ok:true}),
      send:async(cmd)=>{sent.push(cmd);return {ok:true}},sendGmcp:async()=>({ok:true}),
      onStatus:cb=>handlers.status=cb,onGmcp:cb=>handlers.gmcp=cb,
      onText:()=>{},onEcho:()=>{},onPromptBoundary:()=>{},onError:()=>{},onMenuConnect:()=>{},onMenuFind:()=>{}
    };
    dom.window.eval(source);
    const doc=dom.window.document;
    const panel=doc.querySelector('#panel-vitals');
    assert.ok(panel.querySelector('#vitals-damcon'));
    assert.ok(panel.querySelector('#vitals-dps'));
    assert.equal(panel.querySelector('.combat-telemetry-vitals').getAttribute('aria-live'),'off');
    handlers.status({state:'connected',message:'Connected'});
    const store=new GmcpStore({includeStateInEvents:false});
    const command=doc.querySelector('#command');command.focus(); command.value='unfinished draft';
    const speech=doc.querySelector('#sr-announcer');
    const before=speech.textContent;
    const packet=body=>handlers.gmcp(store.apply({packageName:'NukeFire.Telemetry',body}));
    packet({damcon_bps:6640,dps:0,class_remorts:42});
    assert.equal(panel.querySelector('#vitals-damcon').textContent,'66.40%');
    assert.equal(panel.querySelector('#vitals-dps').textContent,'0');
    assert.equal(doc.activeElement,command);assert.equal(command.value,'unfinished draft');
    assert.equal(speech.textContent,before);
    doc.querySelector('#read-vitals').click();
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(speech.textContent,/Reference melee DAMCON 66\.40 percent/);
    assert.match(speech.textContent,/Damage per second, rolling 15 seconds: 0/);
    packet({damcon_bps:0,dps:1234});
    assert.equal(panel.querySelector('#vitals-damcon').textContent,'0.00%');
    assert.equal(panel.querySelector('#vitals-dps').textContent,'1,234');
    handlers.status({state:'disconnected',message:'Disconnected'});
    assert.equal(panel.querySelector('#vitals-damcon').textContent,'Unavailable');
    assert.equal(panel.querySelector('#vitals-dps').textContent,'Unavailable');
    assert.deepEqual(sent,[]);
  } finally { dom.window.close(); }
});

test('direct Reader commands report and retain a single concise result; optional hotkeys are assignable', async()=>{
  const reports=[], spoken=[], history=[];
  const context={state:{connected:true,gmcp:{telemetry:{state:{damcon_bps:6640,dps:0}}},sessions:{commandPrefix:'#'}},
    telemetryApi:telemetry,normalizeClientCommandPrefix:x=>x,
    vitalsSummary:()=> 'Health 1 of 1. Reference melee DAMCON 66.40 percent. Damage per second, rolling 15 seconds: 0',
    appendSystemMessage:x=>reports.push(x),appendClientReaderHistory:x=>history.push(x),announce:x=>spoken.push(x)};
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('function reviewCommandHelpText()'),source.indexOf('let reviewManagerReturnFocus'))+
    source.slice(source.indexOf('async function handleLocalReviewCommand('),source.indexOf('async function handleAccessibilityCommand('))+
    source.slice(source.indexOf('let lastRenderedCombatTelemetry'),source.indexOf('function renderCombatTelemetry()')),context);
  for(const name of ['damcon','dps','vitals']) assert.equal((await context.handleLocalReviewCommand([name])).ok,true);
  assert.equal(spoken.length,3); assert.deepEqual(reports,history); assert.deepEqual(reports,spoken);
  assert.match(reports[0],/66\.40 percent/);assert.match(reports[1],/seconds: 0/);
  context.state.connected=false;
  assert.match((await context.handleLocalReviewCommand(['dps'])).message,/unavailable/i);
  for(const id of ['read-damcon','read-dps']) {
    assert.equal(normalizeBinding({id:'custom-'+id,code:'F9',semantic:{type:'accessibility',id}}).semantic.id,id);
  }
});
