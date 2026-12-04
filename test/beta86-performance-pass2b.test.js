'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../renderer/renderer.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../renderer/styles.css'), 'utf8');
test('expensive mirror work coalesces before snapshot construction; other panels retain frame scheduling', () => {
  const start = source.indexOf('function schedulePanelPopoutPublish(');
  const end = source.indexOf('function publishAllPanelPopoutStates(', start);
  const timers = [], frames = [], published = [];
  const context = {
    panelPopoutPublishFrames: new Map(), panelPopoutPublishTimers: new Map(),
    SLOW_MIRROR_PANELS: new Set(['mapper','lootHistory','foundlist','mobInspector']), SLOW_MIRROR_INTERVAL_MS: 100,
    isPanelPoppedOut: id => id !== 'closed',
    setTimeout(fn, ms) { timers.push({fn,ms}); return timers.length; },
    scheduleFrame(fn) { frames.push(fn); return frames.length; },
    publishPanelPopoutState: id => published.push(id)
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start,end), context);
  for(let i=0;i<100;i++) context.schedulePanelPopoutPublish('mapper');
  assert.equal(timers.length,1); assert.equal(timers[0].ms,100); assert.equal(published.length,0);
  timers[0].fn(); assert.deepEqual(published,['mapper']);
  context.schedulePanelPopoutPublish('mapper'); assert.equal(timers.length,2);
  context.schedulePanelPopoutPublish('communications'); assert.equal(frames.length,1);
  context.schedulePanelPopoutPublish('closed'); assert.equal(frames.length,1);
  frames[0](); assert.deepEqual(published,['mapper','communications']);
});
test('docking cancels pending expensive mirror publications', () => {
  assert.match(source,/const timer = panelPopoutPublishTimers.get\(panelId\);\s+if \(timer !== undefined\) clearTimeout\(timer\);\s+panelPopoutPublishTimers.delete\(panelId\);/u);
});
test('idle gallery does not rotate; expensive visual transitions are removed', () => {
  const start=source.indexOf('function startLayoutGalleryRotation(');
  const end=source.indexOf('function setLayoutGalleryAppForeground(',start);
  assert.doesNotMatch(source.slice(start,end),/setInterval\(/u);
  assert.match(css,/\.meter > div \{[^}]*transition: none;/u);
  assert.match(css,/\.mapper-room-shape \{[^}]*transition: none;/u);
  assert.doesNotMatch(css,/backdrop-filter: blur/u);
});
