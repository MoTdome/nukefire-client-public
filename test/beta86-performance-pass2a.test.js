'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { summarizeProcessMetrics } = require('../src/process-performance');
const { LongSessionMonitor } = require('../src/long-session-monitor');
const source = fs.readFileSync(path.join(__dirname, '../renderer/renderer.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

test('process metrics aggregate by process type without inventing missing readings', () => {
  const result = summarizeProcessMetrics([
    { type: 'Browser', cpu: { percentCPUUsage: 4 }, memory: { workingSetSize: 100 } },
    { type: 'Tab', cpu: { percentCPUUsage: 10 }, memory: { workingSetSize: 200 } },
    { type: 'Tab', cpu: { percentCPUUsage: 3 }, memory: { workingSetSize: 50 } },
    { type: 'GPU', cpu: { percentCPUUsage: 2 } },
    { type: 'Utility' }
  ], 'test-version');
  assert.equal(result.processTotalCpuPercent, 19);
  assert.equal(result.process_rendererCpuPercent, 13);
  assert.equal(result.processTotalWorkingSetBytes, 350 * 1024);
  assert.equal(result.processCount, 5);
  assert.equal(result.clientVersion, 'test-version');
  assert.equal(result.process_otherCpuPercent, undefined);
  assert.equal(result.process_gpuWorkingSetBytes, undefined);
});

test('optional process sampling reuses existing timer and discards late results after reset', async () => {
  let resolveMetrics;
  let calls = 0;
  let timers = 0;
  const m = new LongSessionMonitor({
    setInterval: () => ++timers, clearInterval: () => {},
    collectProcessMetrics: () => { calls++; return new Promise(resolve => { resolveMetrics = resolve; }); }
  });
  await settle();
  assert.equal(calls, 0);
  m.start(() => ({}));
  await settle();
  m.sampleNow();
  assert.equal(calls, 1);
  assert.equal(timers, 1);
  m.reset();
  resolveMetrics({ processTotalCpuPercent: 99 });
  await settle();
  assert.equal(m.samples.length, 0);
  m.sampleNow();
  await settle();
  resolveMetrics({ processTotalCpuPercent: 12 });
  await settle();
  assert.equal(m.report().latest.processTotalCpuPercent, 12);
  m.stop();
  await settle();
  resolveMetrics({ processTotalCpuPercent: 8 });
  await settle();
  assert.equal(m.report().latest.processTotalCpuPercent, 8);
});

test('identical mirror publications skip IPC and failed publication is retryable', async () => {
  const snippet = source.slice(source.indexOf('function publishPanelPopoutState('), source.indexOf('function schedulePanelPopoutPublish('));
  let sends = 0, revision = 0, html = 'one', fail = false;
  const context = vm.createContext({
    isPanelPoppedOut: () => true, longSessionMonitor: null, lastMirrorPublication: new Map(),
    panelPopoutSnapshot: () => ({ mode: 'mirror', revision: ++revision, html, theme: {} }),
    window: { nukefire: { publishPanelState: async () => { sends++; return { ok: !fail }; } } },
    console, panelWindowDefinition: () => ({ label: 'test' })
  });
  vm.runInContext(snippet, context);
  context.publishPanelPopoutState('test');
  context.publishPanelPopoutState('test');
  assert.equal(sends, 1);
  html = 'two'; fail = true;
  context.publishPanelPopoutState('test');
  await settle();
  fail = false;
  context.publishPanelPopoutState('test');
  assert.equal(sends, 3);
});

test('combat row cache skips formatting and DOM lookup only when presentation fields are unchanged', () => {
  const snippet = source.slice(source.indexOf('const combatRowPresentation = new WeakMap();'), source.indexOf('function renderCombatList('));
  let queries = 0;
  const leaf = { hidden: true, querySelector: () => leaf, firstElementChild: {} };
  const row = { dataset: {}, querySelector: () => { queries++; return leaf; } };
  const context = vm.createContext({ state: { vitalDisplay: { groupMode: 'percent' } }, setTextIfChanged: () => {}, updateCombatMeter: () => {}, combatVitalText: () => '' });
  vm.runInContext(snippet, context);
  const entity = { name: 'Tank', hp: 50, maxHp: 100 };
  context.updateCombatRow(row, entity);
  const initial = queries;
  assert.ok(initial > 0);
  context.updateCombatRow(row, { ...entity });
  assert.equal(queries, initial);
  context.updateCombatRow(row, { ...entity, hp: 51 });
  assert.ok(queries > initial);
  const afterHp = queries;
  context.state.vitalDisplay.groupMode = 'absolute';
  context.updateCombatRow(row, { ...entity, hp: 51 });
  assert.ok(queries > afterHp);
});
