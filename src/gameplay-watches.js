'use strict';

(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NukeFireGameplayWatches = api;
})(typeof window !== 'undefined' ? window : globalThis, function createGameplayWatchApi() {
  const MAX_RULES = 32;
  const MAX_EVENTS = 256;
  const MAX_ALERTS = 100;
  const MAX_GROUP = 64;
  const FIELD_LABELS = Object.freeze({
    hp: 'Health percent', mana: 'Mana percent', move: 'Movement percent',
    'group-hp': 'Group health percent', damcon: 'Reference melee DAMCON percent',
    dps: 'Rolling damage per second', focus: 'Focus mana held',
    'room-mobs': 'Visible room mobs', 'room-players': 'Visible room players',
    'room-followers': 'Room followers', 'silver-discs': 'Stored silver discs',
    'ember-cores': 'Stored ember cores', 'dino-brains': 'Stored dino brains',
    remorts: 'Lifetime remorts', tnr: 'Experience to next remort or training',
    loot: 'Loot', comm: 'Communication', room: 'Room', affect: 'New affect'
  });
  const TEXT_FIELDS = new Set(['loot', 'comm', 'room', 'affect']);
  const PERCENT_FIELDS = new Set(['hp', 'mana', 'move', 'group-hp', 'damcon']);
  const MODES = new Set(['speech', 'sound', 'both', 'history']);
  // Existing semantic sound cues only: no filesystem access or arbitrary paths.
  const CUES = new Set(['hit', 'miss', 'incoming', 'critical', 'kill', 'danger', 'tell', 'group', 'gossip', 'health-50', 'mana-20', 'move-50', 'stairs']);
  const numeric = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
  const text = (v, max = 240) => typeof v === 'string'
    ? v.replace(/[\u0000-\u001f\u007f]/gu, ' ').trim().slice(0, max) : '';
  const format = v => Number(v.toFixed(2)).toLocaleString('en-US');
  const key = v => text(v, 64).toLowerCase();
  function ratio(value, maximum) {
    const n = numeric(value), m = numeric(maximum);
    return n !== null && m !== null && m > 0 && n >= 0 ? (n / m) * 100 : null;
  }
  function normalizeRule(input) {
    if (!input || typeof input !== 'object') return null;
    const name = text(input.name, 64), field = text(input.field, 32).toLowerCase();
    const operator = text(input.operator, 24).toLowerCase();
    if (!name || !Object.hasOwn(FIELD_LABELS, field)) return null;
    let value;
    if (TEXT_FIELDS.has(field)) {
      if (operator !== 'contains' || !(value = text(input.value, 120))) return null;
    } else {
      if (!['below', 'above', 'drop', 'drop-percent'].includes(operator)) return null;
      value = numeric(input.value);
      if (value === null || value < 0 || value > Number.MAX_SAFE_INTEGER) return null;
      if ((PERCENT_FIELDS.has(field) || operator === 'drop-percent') && value > 100) return null;
      if (operator.startsWith('drop') && value <= 0) return null;
    }
    const mode = MODES.has(input.mode) ? input.mode : 'speech';
    const priority = input.priority === 'high' ? 'high' : 'normal';
    const cue = CUES.has(input.cue) ? input.cue : 'tell';
    const cooldown = numeric(input.cooldown);
    return { name, field, operator, value, mode, priority, cue,
      cooldown: cooldown !== null ? Math.max(1, Math.min(3600, Math.trunc(cooldown))) : 10,
      enabled: input.enabled !== false };
  }
  function normalizeWatchSettings(input) {
    const rules = [], names = new Set();
    if (Array.isArray(input?.rules)) {
      for (const raw of input.rules.slice(0, MAX_RULES)) {
        const rule = normalizeRule(raw);
        if (rule && !names.has(key(rule.name))) { rules.push(rule); names.add(key(rule.name)); }
      }
    }
    return { enabled: input?.enabled !== false, rules };
  }

  function describeRule(rule) {
    return `${rule.name}: ${FIELD_LABELS[rule.field]} ${rule.operator} ${rule.value}; ${rule.enabled ? 'enabled' : 'disabled'}, ${rule.mode}, ${rule.priority} priority, ${rule.cooldown} seconds cooldown, sound ${rule.cue}.`;
  }
  function watchHelp(prefix = '#') {
    return [
      'Personal gameplay watches. Local only; no game commands are sent.',
      `${prefix}watch add {name} hp below 30`,
      `${prefix}watch add {name} damcon drop 5`,
      `${prefix}watch add {name} dps drop-percent 25`,
      `${prefix}watch add {name} loot contains {Ember Core}`,
      `${prefix}watch add {name} comm contains {Your name}`,
      `${prefix}watch list, fields, recent, on, off, help`,
      `${prefix}watch enable or disable {name}; ${prefix}watch remove {name} confirm`,
      `${prefix}watch mode {name} speech|sound|both|history`,
      `${prefix}watch priority {name} normal|high; ${prefix}watch cooldown {name} {seconds 1 to 3600}`,
      `${prefix}watch cue {name} {cue}; ${prefix}watch cues; ${prefix}watch test {name}`,
      'Below and above fire on threshold crossings, not every update. Drop compares consecutive known values; DPS drops only during confirmed fighting. Unknown data and the first snapshot are silent. All matches are literal; braces protect multiword names.'
    ].join('\n');
  }

  function planWatchCommand(current, args = [], prefix = '#') {
    const settings = normalizeWatchSettings(current);
    const [rawOp = 'help', name, a, b, c] = args;
    const op = String(rawOp).toLowerCase();
    const fail = message => ({ ok: false, message });
    const report = message => ({ ok: true, message });
    const changed = message => ({ ok: true, message, settings });
    if (args.some(v => typeof v !== 'string' || v.length > 256 || /[\u0000-\u001f\u007f]/u.test(v))) return fail('Invalid watch arguments.');
    if (op === 'help' && args.length <= 1) return report(watchHelp(prefix));
    if (op === 'fields' && args.length === 1) return report(Object.entries(FIELD_LABELS).map(([id, label]) => `${id}: ${label}${TEXT_FIELDS.has(id) ? ', contains' : ', below, above, drop, drop-percent'}.`).join('\n'));
    if (op === 'cues' && args.length === 1) return report('Watch sounds: ' + [...CUES].join(', ') + '.');
    if (op === 'list' && args.length === 1) return report(`Watches ${settings.enabled ? 'on' : 'off'}.\n` + (settings.rules.map(describeRule).join('\n') || 'No personal watches. Use ' + prefix + 'watch help.'));
    if (['on', 'off'].includes(op) && args.length === 1) {
      settings.enabled = op === 'on';
      return changed(`Personal watches ${op}. Existing rules retained.`);
    }
    const index = settings.rules.findIndex(r => key(r.name) === key(name));
    if (op === 'add' && args.length === 5) {
      if (index !== -1) return fail('Watch name already exists.');
      if (settings.rules.length >= MAX_RULES) return fail(`Maximum ${MAX_RULES} watches.`);
      if (!name || name.length > 64) return fail('Watch name must be 1 to 64 characters.');
      const value = b === 'contains' ? c : (/^\d+(?:\.\d+)?$/u.test(c) ? Number(c) : null);
      const rule = normalizeRule({ name, field: a, operator: b, value });
      if (!rule) return fail('Invalid field, condition or value. Use ' + prefix + 'watch fields.');
      settings.rules.push(rule);
      return changed('Added. ' + describeRule(rule) + (!settings.enabled ? ' Watches are off.' : ''));
    }
    if (index === -1) return fail('Watch not found. Use ' + prefix + 'watch list or help.');
    const rule = settings.rules[index];
    if (op === 'test' && args.length === 2) return { ...report('Watch test: ' + rule.name + '. ' + describeRule(rule)), test: rule };
    if (['enable', 'disable'].includes(op) && args.length === 2) {
      rule.enabled = op === 'enable'; return changed(describeRule(rule));
    }
    if (op === 'remove' && args.length === 3 && a === 'confirm') {
      settings.rules.splice(index, 1); return changed('Removed watch ' + rule.name + '.');
    }
    if (args.length === 3) {
      if (op === 'mode' && MODES.has(a)) rule.mode = a;
      else if (op === 'priority' && ['normal', 'high'].includes(a)) rule.priority = a;
      else if (op === 'cue' && CUES.has(a)) rule.cue = a;
      else if (op === 'cooldown' && /^\d+$/u.test(a) && Number(a) >= 1 && Number(a) <= 3600) rule.cooldown = Number(a);
      else return fail('Invalid watch setting. Use ' + prefix + 'watch help.');
      return changed(describeRule(rule));
    }
    return fail('Invalid watch command. Use ' + prefix + 'watch help.');
  }

  // Read-only per-session semantic events. Only real packet/canonical communication
  // ingestion feeds this lane, never renders, replayed snapshots or local echoes.
  class GameplayWatchLane {
    constructor() {
      this.events = []; this.alerts = []; this.nextId = 1;
      this.config = null; this.rules = []; this.timeline = null;
      this.reset();
    }
    reset() {
      this.previous = new Map();
      this.cooldowns = new Map();
      this.groupKeys = new Set();
      this.affects = null; this.room = null; this.position = null;
      this.timeline?.resetSamples();
    }
    configure(settings) {
      if (this.config === settings) return;
      this.config = settings;
      this.rules = settings.enabled ? settings.rules.filter(r => r.enabled) : [];
      this.reset();
    }
    capture(event, now, output) {
      if (this.timeline && typeof event.value !== 'number' && event.field !== 'room' && event.field !== 'affect' && (event.field !== 'combat' || event.schema === 1)) this.timeline.record(event,now);
      if (!this.rules.length) return;
      const stored = { ...event, id: this.nextId++, timestamp: now };
      if (event.field === 'combat') delete stored.schema;
      this.events.push(stored);
      if (this.events.length > MAX_EVENTS) this.events.shift();
      for (const rule of this.rules) {
        if (rule.field !== event.field) continue;
        const value = event.value, before = event.previous;
        let match = false;
        if (rule.operator === 'contains') match = typeof value === 'string' && value.toLowerCase().includes(rule.value.toLowerCase());
        else if (typeof before === 'number' && typeof value === 'number') {
          if (rule.operator === 'below') match = before >= rule.value && value < rule.value;
          if (rule.operator === 'above') match = before <= rule.value && value > rule.value;
          if (rule.operator.startsWith('drop') && (event.field !== 'dps' || event.fighting)) {
            match = rule.operator === 'drop'
              ? before - value >= rule.value
              : before > 0 && (before - value) * 100 / before >= rule.value;
          }
        }
        if (!match) continue;
        const cooldownKey = JSON.stringify([key(rule.name), event.subject || '']);
        const last = this.cooldowns.get(cooldownKey);
        if (last !== undefined && now - last < rule.cooldown * 1000) continue;
        // Cap subjects/rules even if a server cycles thousands of group names.
        if (this.cooldowns.size >= MAX_RULES * MAX_GROUP) this.cooldowns.delete(this.cooldowns.keys().next().value);
        this.cooldowns.set(cooldownKey, now);
        const description = typeof value === 'number'
          ? `${event.subject ? event.subject + ': ' : ''}${FIELD_LABELS[event.field]} ${format(value)}; previously ${format(before)}.`
          : `${FIELD_LABELS[event.field]}: ${text(event.description || value, 180)}.`;
        const alert = { eventId: stored.id, name: rule.name, text: `Watch ${rule.name}. ${description}`,
          mode: rule.mode, priority: rule.priority, cue: rule.cue, timestamp: now };
        this.timeline?.record({field:'watches',value:alert.text},now);
        this.alerts.push(alert);
        if (this.alerts.length > MAX_ALERTS) this.alerts.shift();
        output.push(alert);
      }
    }
    sample(field, value, now, output, extra = {}) {
      this.timeline?.sample(field,value,now,extra);
      const id = JSON.stringify([field, extra.subject || '']);
      const previous = this.previous.get(id);
      if (value === null) { this.previous.delete(id); return; }
      this.previous.set(id, value);
      if (previous === undefined || previous === value) return;
      this.capture({ field, value, previous, ...extra }, now, output);
    }
    packet(name, body, snapshot, now = Date.now()) {
      if (!this.rules.length && !this.timeline) return [];
      const out = [];
      const sample = (field, value, extra) => this.sample(field, value, now, out, extra);
      if (name === 'Char.Vitals') {
        sample('hp', ratio(body?.hp ?? body?.health, body?.mhp ?? body?.maxhp ?? body?.maxHp));
        sample('mana', ratio(body?.mana, body?.mmana ?? body?.maxmana ?? body?.maxMana));
        sample('move', ratio(body?.move, body?.mmove ?? body?.maxmove ?? body?.maxMove));
      } else if (name === 'NukeFire.Telemetry') {
        const fighting = this.position === 'fighting' && body?.position === 'fighting';
        this.position = text(body?.position);
        sample('damcon', numeric(body?.damcon_bps) !== null ? body.damcon_bps / 100 : numeric(body?.damcon));
        sample('focus', numeric(body?.focus?.value));
        sample('dps', numeric(body?.dps), { fighting });
        for (const [field, wire] of Object.entries({ 'room-mobs': 'room_mobs', 'room-players': 'room_players', 'room-followers': 'room_followers', 'silver-discs': 'material_silverdisc', 'ember-cores': 'material_embercore', 'dino-brains': 'material_dinobrain', remorts: 'lifetime_remorts', tnr: 'experience_tnr' })) sample(field, numeric(body?.[wire]));
      } else if (name === 'Group') {
        const next = new Set(), self = text(snapshot?.char?.status?.name).toLowerCase();
        for (const member of (Array.isArray(body?.members) ? body.members.slice(0, MAX_GROUP) : [])) {
          const subject = text(member?.name, 64);
          if (!subject || subject.toLowerCase() === self || next.has(subject)) continue;
          next.add(subject);
          sample('group-hp', ratio(member?.info?.hp, member?.info?.mhp), { subject });
        }
        for (const subject of this.groupKeys) if (!next.has(subject)) {
          this.previous.delete(JSON.stringify(['group-hp', subject]));
          this.timeline?.forget('group-hp',subject);
        }
        this.groupKeys = next;
      } else if (name === 'NukeFire.Loot.Event' && body?.schema === 1 && body?.kind === 'item') {
        const value = text(body?.item?.name);
        if (value) this.capture({ field: 'loot', value }, now, out);
      } else if (name === 'NukeFire.Loot.Event' && Number(body?.schema) === 1 && body?.kind === 'credits') {
        const credits = numeric(body?.amount);
        if (credits !== null && credits >= 0) this.timeline?.record({field:'loot',credits},now);
      } else if (name === 'Room.Info') {
        const value = text(body?.name || body?.room_name);
        const id = text(String(body?.num ?? body?.vnum ?? body?.id ?? value));
        this.timeline?.room(value,id,now);
        if (value && id && this.room !== id && this.room !== null) this.capture({ field: 'room', value }, now, out);
        this.room = value && id ? id : null;
      } else if (name === 'NukeFire.Affects') {
        const next = Array.isArray(body?.effects) ? new Set(body.effects.slice(0, 64).map(e => text(e?.spell || e?.name, 120)).filter(Boolean)) : null;
        this.timeline?.affects(next,now);
        if (next && this.affects) for (const value of next) if (!this.affects.has(value)) this.capture({ field: 'affect', value }, now, out);
        this.affects = next;
      } else if (name === 'NukeFire.Combat') {
        // Retain bounded typed combat facts for the later recap/narration passes.
        const damage = numeric(body?.in?.damage), outgoing = numeric(body?.out?.damage), kills = numeric(body?.out?.kills), deaths = numeric(body?.in?.deaths);
        if (damage || outgoing || kills || deaths) this.capture({ field: 'combat', value: null, damage, outgoing, kills, deaths, schema: body?.schema }, now, out);
      }
      return out;
    }
    communication(message, now = Date.now()) {
      if (!this.rules.length && !this.timeline) return [];
      const value = text(message?.text, 700);
      if (!value) return [];
      const out = [];
      const channel = text(message.channel, 32), sender = text(message.sender, 64);
      this.capture({ field: 'comm', value, channel, sender, description: channel + (sender ? ' from ' + sender : '') }, now, out);
      return out;
    }
    recent() { return this.alerts.slice(-10).map(a => a.text); }
    snapshot() { return this.events.map(e => ({ ...e })); }
  }
  return Object.freeze({ MAX_RULES, MAX_EVENTS, MAX_ALERTS, FIELD_LABELS, normalizeWatchSettings, planWatchCommand, GameplayWatchLane });
});
