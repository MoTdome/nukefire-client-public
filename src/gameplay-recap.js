'use strict';

(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NukeFireGameplayRecap = api;
})(typeof window !== 'undefined' ? window : globalThis, function createGameplayRecapApi() {
  const MAX_WINDOW_MS = 15 * 60 * 1000;
  const DEFAULT_WINDOW_MS = 120000;
  const LIMITS = Object.freeze({ combat: 4096, vitals: 2048, progress: 512, comm: 512, loot: 256, room: 256, affect: 256, watches: 256 });
  const SECTIONS = Object.freeze(['all','combat','vitals','progress','comm','tells','loot','room','affect','watches']);
  const PROGRESS = new Set(['silver-discs','ember-cores','dino-brains','remorts','tnr']);
  const VITALS = new Set(['hp','mana','move','group-hp','damcon','dps','focus','room-mobs','room-players','room-followers']);
  const LABELS = Object.freeze({
    hp:'Health percent', mana:'Mana percent', move:'Movement percent', 'group-hp':'Group health percent',
    damcon:'Reference melee DAMCON percent', dps:'Rolling DPS', focus:'Focus mana held',
    'room-mobs':'Visible mobs', 'room-players':'Visible players', 'room-followers':'Room followers',
    'silver-discs':'Stored silver discs', 'ember-cores':'Stored ember cores', 'dino-brains':'Stored dino brains',
    remorts:'Lifetime remorts', tnr:'Experience to next remort or training'
  });
  const clean = (value, max = 240) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/gu,' ').trim().slice(0,max) : '';
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  const num = v => Number(v.toFixed(2)).toLocaleString('en-US');
  const sum = values => values.every(Number.isSafeInteger)
    ? values.reduce((acc,v)=>acc+BigInt(v),0n).toLocaleString('en-US')
    : num(values.reduce((acc,v)=>acc+v,0));
  const durationText = ms => {
    const seconds = Math.max(0,Math.ceil(ms/1000));
    return seconds >= 60 ? `${Math.floor(seconds/60)}m ${seconds%60}s` : `${seconds}s`;
  };
  function sectionFor(event) {
    if (PROGRESS.has(event.field)) return 'progress';
    if (VITALS.has(event.field)) return 'vitals';
    return Object.hasOwn(LIMITS,event.field) ? event.field : null;
  }
  function sectionsFor(section) {
    if (section === 'all') return Object.keys(LIMITS);
    if (section === 'tells') return ['comm'];
    if (section === 'combat') return ['combat','vitals'];
    return [section];
  }
  function parseDuration(value) {
    const match = /^(\d{1,4})(s|m)$/iu.exec(value || '');
    if (!match) return null;
    const ms = Number(match[1]) * (match[2].toLowerCase() === 'm' ? 60000 : 1000);
    return ms >= 1000 && ms <= MAX_WINDOW_MS ? ms : null;
  }
  function help(prefix = '#') {
    return [
      'Reader Time Machine: local, factual, on-demand recap; no game commands are sent.',
      `${prefix}recap on / off: enable or stop recording. Off clears retained timeline data.`,
      `${prefix}recap or ${prefix}recap 30s: recap all observed categories (default 2m; maximum 15m).`,
      `${prefix}recap combat 2m; ${prefix}recap vitals 1m; ${prefix}recap progress 5m`,
      `${prefix}recap loot 5m; ${prefix}recap tells 5m; ${prefix}recap comm 2m`,
      `${prefix}recap room, affect, watches: recap one category.`,
      `${prefix}recap details {category} {duration}: latest ten matching events.`,
      `${prefix}recap mark: set a catch-up checkpoint; ${prefix}recap missed: recap and advance that checkpoint.`,
      `${prefix}recap status; ${prefix}recap clear confirm: clear the current timeline and Recap review category.`,
      'Missed means since your checkpoint, not a claim that speech was unheard. Only supported, observed server events are included. Results appear in Reader Review category Recap.'
    ].join('\n');
  }
  function parseRecapCommand(args = []) {
    if (!Array.isArray(args) || args.length > 3 || args.some(v => typeof v !== 'string' || v.length > 64 || /[\u0000-\u001f\u007f]/u.test(v))) return null;
    const words = args.map(v => v.toLowerCase());
    const [op, a, b] = words;
    if (!op) return { action:'query', section:'all', duration:DEFAULT_WINDOW_MS };
    if (['help','on','off','status','mark','missed'].includes(op)) return words.length === 1 ? { action:op } : null;
    if (op === 'clear') return a === 'confirm' && words.length === 2 ? {action:'clear'} : null;
    const detail = op === 'details';
    const section = detail ? (a || 'all') : (SECTIONS.includes(op) ? op : 'all');
    if (!SECTIONS.includes(section)) return null;
    const durationArg = detail ? b : (SECTIONS.includes(op) ? a : op);
    if (!detail && (words.length > 2 || (!SECTIONS.includes(op) && words.length > 1))) return null;
    const duration = durationArg === undefined ? DEFAULT_WINDOW_MS : parseDuration(durationArg);
    return duration ? {action:'query',section,duration,detail} : null;
  }

  // Independent rings prevent high frequency combat/vitals from evicting
  // communications or rare loot. No per-packet array shift, no timers.
  class Ring {
    constructor(limit) { this.limit = limit; this.clear(); }
    clear() { this.items = []; this.start = 0; this.droppedAt = null; this.droppedId = 0; }
    get length() { return this.items.length; }
    push(event) {
      if (this.items.length < this.limit) this.items.push(event);
      else {
        const evicted = this.items[this.start];
        this.droppedAt = evicted.timestamp; this.droppedId = evicted.id;
        this.items[this.start] = event; this.start = (this.start + 1) % this.limit;
      }
    }
    values() { return this.start ? this.items.slice(this.start).concat(this.items.slice(0,this.start)) : this.items.slice(); }
  }
  class GameplayRecapTimeline {
    constructor(now = Date.now()) { this.clear(now); }
    clear(now = Date.now()) {
      this.rings = Object.fromEntries(Object.entries(LIMITS).map(([key,limit]) => [key,new Ring(limit)]));
      this.nextId = 1; this.startedAt = now; this.markerAt = now; this.markerId = 0;
      this.latest = now; this.resetSamples();
    }
    resetSamples() { this.samples = new Map(); this.roomId = null; this.activeAffects = null; }
    mark(now = Date.now()) {
      this.markerAt = Math.max(this.latest,now); this.markerId = this.nextId - 1;
    }
    forget(field, subject = '') { this.samples.delete(JSON.stringify([field,subject])); }
    sample(field, value, now, extra = {}) {
      if (!VITALS.has(field) && !PROGRESS.has(field)) return;
      const subject = clean(extra.subject,64);
      const key = JSON.stringify([field,subject]);
      if (!finite(value)) { this.samples.delete(key); return; }
      const prior = this.samples.get(key);
      if (prior?.value === value && now-prior.timestamp < 5000) return;
      const previous = prior?.value === value ? undefined : prior?.value;
      // Only stable field names and at most 64 current group subjects arrive.
      if (this.samples.size >= 128 && !this.samples.has(key)) this.samples.delete(this.samples.keys().next().value);
      this.samples.set(key,{value,timestamp:now});
      this.record({field,value,previous,subject},now);
    }
    room(value,id,now) {
      if (!value || !id) { this.roomId=null; return; }
      if (this.roomId !== id) this.record({field:'room',value,observed:this.roomId===null},now);
      this.roomId=id;
    }
    affects(next,now) {
      if (next && this.activeAffects) for (const value of next) if (!this.activeAffects.has(value)) this.record({field:'affect',value},now);
      this.activeAffects=next ? new Set(next) : null;
    }
    record(event, now = Date.now()) {
      const section = sectionFor(event);
      if (!section) return;
      const timestamp = Math.max(this.latest, finite(now) ? now : Date.now());
      this.latest = timestamp;
      const stored = {id:this.nextId++, timestamp, field:event.field};
      if (finite(event.value)) stored.value = event.value;
      else if (typeof event.value === 'string') stored.value = clean(event.value,700);
      for (const k of ['previous','damage','outgoing','kills','deaths','credits']) if (finite(event[k]) && (k === 'previous' || event[k] >= 0)) stored[k] = event[k];
      for (const k of ['subject','channel','sender']) if (typeof event[k] === 'string') stored[k] = clean(event[k],64);
      if (event.observed === true) stored.observed = true;
      this.rings[section].push(stored);
    }
    status(now = Date.now()) {
      const counts = Object.entries(this.rings).map(([section,r]) => `${section}: ${r.values().filter(e=>e.timestamp>=now-MAX_WINDOW_MS && e.timestamp<=now).length}`);
      return `Time Machine recording for ${durationText(now-this.startedAt)}. Queryable history up to 15 minutes, subject to limits. Retained events: ${counts.join(', ')}. Catch-up checkpoint ${durationText(now-this.markerAt)} ago.`;
    }
    query({section='all',duration=DEFAULT_WINDOW_MS,detail=false,missed=false} = {}, now = Date.now()) {
      const requestedAt = missed ? this.markerAt : now-duration;
      const since = Math.max(requestedAt, now-MAX_WINDOW_MS, this.startedAt);
      const afterId = missed ? this.markerId : 0;
      const keys = sectionsFor(section);
      const lost = keys.filter(k => this.rings[k]?.droppedAt !== null && this.rings[k]?.droppedAt >= since && this.rings[k]?.droppedId > afterId);
      let events = keys.flatMap(k => this.rings[k]?.values() || []).filter(e=>e.timestamp>=since && e.timestamp<=now && e.id>afterId);
      if (section==='tells') events = events.filter(e=>e.channel==='tell');
      if (section==='combat') events = events.filter(e=>e.field==='combat' || ['hp','damcon','dps','group-hp'].includes(e.field));
      events.sort((a,b)=>a.id-b.id);
      const lines = [`${missed ? 'Catch-up since checkpoint' : 'Recap '+section}, covering up to ${durationText(now-since)} of observed events.`];
      if (requestedAt < this.startedAt || requestedAt < now-MAX_WINDOW_MS || lost.length) {
        lines.push('Partial history: ' + [requestedAt < this.startedAt ? 'recording started after requested time' : '',requestedAt < now-MAX_WINDOW_MS ? '15-minute time limit' : '',lost.length ? 'older '+lost.join(', ')+' events were evicted' : ''].filter(Boolean).join('; ') + '.');
      }
      if (!events.length) lines.push('No matching retained observations in this interval. Unsupported data may be absent.');
      else if (detail) {
        lines.push(`Showing latest ${Math.min(10,events.length)} of ${events.length} retained observations.`);
        for (const e of events.slice(-10)) lines.push(`${durationText(now-e.timestamp)} ago: ${describe(e)}`);
      } else lines.push(...summarize(events,section));
      if (missed) this.mark(now);
      return lines.join('\n');
    }
  }
  function describe(e) {
    if (e.field==='combat') return ['incoming damage','outgoing damage','kills','deaths'].map((label,i)=>[label,e[['damage','outgoing','kills','deaths'][i]]]).filter(([,n])=>finite(n)).map(([label,n])=>label+' '+num(n)).join(', ') || 'Combat observation.';
    if (e.field==='loot' && finite(e.credits)) return `${num(e.credits)} credits looted.`;
    if (e.field==='comm') return `${e.channel || 'communication'}: ${clean(e.value,240)}`;
    if (e.field==='room') return `${e.observed?'Room observed':'Room changed'}: ${e.value}.`;
    if (finite(e.value)) return `${e.subject ? e.subject+', ' : ''}${LABELS[e.field]} ${num(e.value)}${finite(e.previous)?', previously '+num(e.previous):''}.`;
    return `${e.field==='affect'?'Affect gained':e.field==='loot'?'Loot':'Watch'}: ${clean(e.value,220)}.`;
  }
  function countBy(events, key) {
    const counts = new Map();
    for (const e of events) { const name = e[key] || 'unknown'; counts.set(name,(counts.get(name)||0)+1); }
    return [...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([name,count])=>`${count} ${name}`).join(', ');
  }
  function summarize(events, section) {
    const out = [];
    const fields = new Map();
    for (const e of events) { if (!fields.has(e.field)) fields.set(e.field,[]); fields.get(e.field).push(e); }
    const get = f => fields.get(f)||[];
    const combat = get('combat');
    if (combat.length) {
      const sums = ['outgoing','damage','kills','deaths'].map((key,i)=>{
        const known = combat.filter(e=>finite(e[key]));
        return known.length ? `${sum(known.map(e=>e[key]))} ${['outgoing damage','incoming damage','kills','deaths'][i]}` : null;
      }).filter(Boolean);
      out.push(`Combat: ${combat.length} received damage or kill/death windows; ${sums.join(', ')}. Whole received windows, not exact boundary totals.`);
    }
    const scalarFields = section === 'all'
      ? ['hp','mana','move','damcon','dps','remorts']
      : ['hp','mana','move','damcon','dps','focus','room-mobs','room-players','room-followers',...PROGRESS];
    for (const field of scalarFields) {
      const values = get(field).map(e=>e.value).filter(finite);
      if (values.length) out.push(`${LABELS[field]}: latest observed ${num(values.at(-1))}${values.length>1?', low '+num(Math.min(...values))+', high '+num(Math.max(...values)):''}.`);
    }
    const members = get('group-hp');
    if (members.length) {
      const groups = new Map();
      for (const e of members) { if (!groups.has(e.subject)) groups.set(e.subject,[]); groups.get(e.subject).push(e.value); }
      const list = [...groups.entries()].sort((a,b)=>Math.min(...a[1])-Math.min(...b[1]));
      out.push('Group health, lowest observed: '+list.slice(0,5).map(([name,values])=>`${name} ${num(Math.min(...values))} percent`).join(', ')+(list.length>5?', more in details':'')+'.');
    }
    const comm = get('comm');
    if (comm.length) {
      out.push(`Communications: ${comm.length} messages; ${countBy(comm,'channel')}.`);
      if (section==='comm'||section==='tells') for (const e of comm.slice(-5)) out.push(describe(e));
    }
    const loot = get('loot');
    if (loot.length) {
      const items = loot.filter(e=>typeof e.value==='string');
      const credits = loot.filter(e=>finite(e.credits));
      out.push(`Loot: ${items.length} item events${credits.length?', '+sum(credits.map(e=>e.credits))+' credits':''}.`+(items.length?' Latest: '+items.slice(-5).map(e=>clean(e.value,100)).join(', ')+'.':''));
    }
    const rooms = get('room');
    if (rooms.length) out.push(`Rooms: ${rooms.filter(e=>!e.observed).length} observed changes. Latest: ${rooms.slice(-5).map(e=>clean(e.value,100)).join('; ')}.`);
    const affects = get('affect');
    if (affects.length) out.push(`Affects gained: ${affects.length}. Latest: ${affects.slice(-5).map(e=>clean(e.value,100)).join(', ')}.`);
    const watches = get('watches');
    if (watches.length) out.push(`Personal watches: ${watches.length} matches. Latest: ${clean(watches.at(-1).value,180)}`);
    if (!out.length && events.length) out.push('Other observations retained; use recap vitals, recap progress, or recap details for specifics.');
    else if (section==='all' && events.some(e=>Object.hasOwn(LABELS,e.field) && e.field!=='group-hp' && !scalarFields.includes(e.field))) out.push('Additional vitals or progress observations available in category recaps.');
    return out;
  }
  return Object.freeze({MAX_WINDOW_MS,LIMITS,parseDuration,parseRecapCommand,help,GameplayRecapTimeline});
});
