'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { installFakeXterm } = require('./fake-xterm');
const html = fs.readFileSync('renderer/index.html', 'utf8');
const renderer = fs.readFileSync('renderer/renderer.js', 'utf8');

function setup(platform = 'Win32') {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://nukefire.test/' });
  const w = dom.window;
  const sent = [];
  Object.defineProperty(w.navigator, 'platform', { value: platform });
  for (const [name, path] of Object.entries({
    NukeFireAnsi: 'ansi-parser',
    NukeFireCommunications: 'communications',
    NukeFireReaderHistory: 'reader-history',
    NukeFireSessions: 'session-runtime',
    NukeFireReaderReview: 'reader-review',
    NukeFireAccessibilityRouter: 'accessibility-router',
    NukeFireGmcpStore: 'gmcp-store',
    NukeFireReaderPresets: 'reader-presets'
  })) w[name] = require('../src/' + path);
  // In Electron this module executes in the renderer's browser realm, where
  // navigator belongs to that window. A Node require on macOS instead captures
  // Node's host navigator and protects the simulated Windows Alt+Arrow chord.
  w.eval(fs.readFileSync('src/keybinding-engine.js', 'utf8'));
  assert.equal(w.NukeFireKeybindings.platformFamily(), platform === 'MacIntel' ? 'mac' : 'windows');
  installFakeXterm(dom);
  w.nukefire = {
    connect: async () => ({ ok: true }), disconnect: async () => ({ ok: true }),
    send: async c => { sent.push(c); return { ok: true }; }, sendGmcp: async () => ({ ok: true }),
    onText: () => {}, onStatus: () => {}, onGmcp: () => {}, onEcho: () => {},
    onPromptBoundary: () => {}, onError: () => {}, onMenuConnect: () => {}, onMenuFind: () => {}
  };
  w.eval(renderer + `
    window.__probe = {
      active: () => activeSessionRecord(),
      background: () => ensureSessionRecord({id:'background'}),
      text: appendMudText, gmcp: applyGmcp,
      bgText: appendTextToInactiveSession, bgGmcp: storeInactiveGmcp,
      activate(record) { captureActiveSessionState(); state.sessions.activeId = record.id; restoreSessionState(record); },
      voice(spoken) {
        state.accessibility.screenReaderMode = true;
        state.accessibility.selfVoiceEnabled = true;
        state.accessibility.selfVoiceMuted = false;
        state.accessibility.selfVoiceForegroundOnly = false;
        selfVoice = { speak: text => spoken.push(text), setSession() {}, write() {} };
        state.keybindings = keybindingApi.normalizeKeybindingSettings({ enabled:true, bindings: window.NukeFireReaderPresets.readerHotkeyRecords() });
      },
      local: handleLocalReviewCommand
    };
  `);
  return { dom, p: w.__probe, sent };
}

function senders(p, record, active) {
  return {
    text: text => active ? p.text(text + '\r\n') : p.bgText(record, text + '\r\n'),
    gmcp: (text, chan = 'ssf', sender = 'Satan') => {
      const message = { packageName:'Comm.Channel', body: { chan, player:sender, msg:text } };
      active ? p.gmcp(message) : p.bgGmcp(record, message);
    }
  };
}
const historyLines = (record, category = 'comm:ssf') => Array.from(record.readerHistory.snapshot(category), e => e.text);

test('foreground and background store one Reader History entry per text/GMCP SSF message in either arrival order', () => {
  const { dom, p } = setup();
  try {
    const active = p.active(), idle = p.background();
    const expected = ['Alpha', 'Bravo', 'Charlie'].map(s => '[SSF] Satan: ' + s);
    for (const [record, isActive] of [[active, true], [idle, false]]) {
      const c = senders(p, record, isActive);
      c.text(expected[0]); c.gmcp(expected[0]);
      c.gmcp(expected[1]); c.text(expected[1]);
      c.text(expected[2]); c.gmcp(expected[2]);
      assert.deepEqual(historyLines(record), expected);
      assert.equal(record.communications.messages.filter(m => m.channel === 'ssf').length, 3);
      assert.deepEqual(historyLines(record, 'main').filter(s => s.startsWith('[SSF]')), expected);
    }
  } finally { dom.window.close(); }
});

test('cross-source pairing is one-to-one and preserves genuine repeated chat', () => {
  const { dom, p } = setup();
  try {
    for (const [record, isActive] of [[p.active(), true], [p.background(), false]]) {
      const c = senders(p, record, isActive);
      const text = '[SSF] Satan: Again';
      // A second real identical terminal message must not be suppressed by an
      // already-paired GMCP copy; the order can be reversed or bursty.
      c.gmcp(text); c.text(text); c.text(text); c.gmcp(text);
      c.text(text); c.text(text); c.gmcp(text); c.gmcp(text);
      c.gmcp(text); c.gmcp(text); c.text(text); c.text(text);
      assert.deepEqual(historyLines(record), Array(6).fill(text));
      // Lone no-counterpart messages still arrive and remain reviewable.
      c.text('[SSF] Satan: terminal only');
      c.gmcp('[SSF] Satan: GMCP only');
      assert.deepEqual(historyLines(record).slice(-2), ['[SSF] Satan: terminal only', '[SSF] Satan: GMCP only']);
      // Compatibility plain body from GMCP and a full ANSI-free line pair.
      c.gmcp('Body-only message', 'ssf'); c.text('[SSF] Satan: Body-only message');
      assert.equal(historyLines(record).length, 9);
    }
  } finally { dom.window.close(); }
});

test('after activating a background session, each NF Voice arrow press speaks one distinct stored entry and preserves draft', async () => {
  const { dom, p, sent } = setup();
  try {
    const idle = p.background(), c = senders(p, idle, false);
    for (const word of ['Alpha','Bravo','Charlie']) {
      const text = '[SSF] Satan: ' + word;
      c.gmcp(text); c.text(text);
    }
    p.activate(idle);
    // A pending match must remain paired across the session switch.
    const active = senders(p, idle, true);
    active.text('[SSF] Satan: Charlie'); active.gmcp('[SSF] Satan: Charlie');
    assert.deepEqual(historyLines(idle), ['[SSF] Satan: Alpha','[SSF] Satan: Bravo','[SSF] Satan: Charlie','[SSF] Satan: Charlie']);
    const spoken = [];
    p.voice(spoken);
    idle.readerHistory.select('comm:ssf');
    idle.readerHistory.latest();
    const input = dom.window.document.querySelector('#command');
    input.focus(); input.value = 'draft';
    for (const [key, word, position] of [['ArrowLeft','Charlie',3],['ArrowLeft','Bravo',2],['ArrowLeft','Alpha',1],['ArrowRight','Bravo',2]]) {
      const event = new dom.window.KeyboardEvent('keydown',{key,code:key,altKey:true,bubbles:true,cancelable:true});
      input.dispatchEvent(event);
      assert.equal(event.defaultPrevented,true);
      assert.equal(idle.readerHistory.current().position, position);
      assert.deepEqual(spoken.splice(0), ['[SSF] Satan: '+word]);
    }
    await p.local(['next']);
    assert.deepEqual(spoken, ['[SSF] Satan: Charlie']);
    assert.equal(input.value, 'draft');
    assert.equal(dom.window.document.activeElement, input);
    assert.deepEqual(sent, []);
  } finally { dom.window.close(); }
});


test('macOS reserves Option+Left and Option+Right for word navigation while typed Reader commands still advance once', async () => {
  const { dom, p, sent } = setup('MacIntel');
  try {
    const record = p.active(), c = senders(p, record, true);
    for (const word of ['Alpha','Bravo','Charlie']) {
      const text = '[SSF] Satan: ' + word;
      c.text(text); c.gmcp(text);
    }
    const spoken = [];
    p.voice(spoken);
    record.readerHistory.select('comm:ssf');
    record.readerHistory.latest();
    const input = dom.window.document.querySelector('#command');
    input.focus(); input.value = 'draft';
    for (const key of ['ArrowLeft','ArrowRight']) {
      const event = new dom.window.KeyboardEvent('keydown',{key,code:key,altKey:true,bubbles:true,cancelable:true});
      input.dispatchEvent(event);
      assert.equal(event.defaultPrevented,false);
      assert.equal(record.readerHistory.current().position,3);
    }
    assert.deepEqual(spoken, []);
    await p.local(['previous']);
    assert.equal(record.readerHistory.current().position,2);
    assert.deepEqual(spoken,['[SSF] Satan: Bravo']);
    assert.equal(input.value, 'draft');
    assert.equal(dom.window.document.activeElement,input);
    assert.deepEqual(sent,[]);
  } finally { dom.window.close(); }
});
