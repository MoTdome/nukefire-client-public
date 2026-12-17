'use strict';

// A read-only consumer of authoritative packets. No timers, input parsing,
// simulated combat outcomes, or delayed speech replay.
(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NukeFireCombatNarration = api;
})(typeof window !== 'undefined' ? window : globalThis, function createCombatNarrationApi() {
  const TOPICS = Object.freeze(['target', 'health', 'mana', 'group', 'damcon', 'dps', 'kills']);
  const MODES = Object.freeze(['brief', 'balanced', 'detailed']);
  const DEFAULT_INTERVAL = Object.freeze({ brief: 8, balanced: 5, detailed: 3 });
  const MAX_HISTORY = 100, MAX_GROUP = 64, MAX_COOLDOWNS = 256;
  const clean = v => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/gu, ' ').trim().slice(0, 120) : '';
  const number = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  const ratio = (n, m) => number(n) !== null && number(m) > 0 && Number.isFinite(n / m * 100) ? n / m * 100 : null;
  const pct = n => Number(n.toFixed(2)) + ' percent';
  const fmt = n => Math.round(n).toLocaleString('en-US');
  function normalizeNarrationSettings(input) {
    const mode = MODES.includes(input?.mode) ? input.mode : 'balanced';
    return {
      enabled: input?.enabled === true, mode,
      output: input?.output === 'history' ? 'history' : 'speech',
      interval: Number.isInteger(input?.interval) && input.interval >= 3 && input.interval <= 30 ? input.interval : null,
      topics: Object.fromEntries(TOPICS.map(t => [t, input?.topics?.[t] !== false]))
    };
  }
  const interval = s => s.interval ?? DEFAULT_INTERVAL[s.mode];
  function help(p = '#') {
    return [
      'Tactical combat narration. Off by default; local only. No extra game requests.',
      p+'narrate on or off; '+p+'narrate status',
      p+'narrate mode brief|balanced|detailed',
      p+'narrate output speech|history',
      p+'narrate interval 3 to 30 seconds, or auto',
      p+'narrate topics; '+p+'narrate topic {name} on|off',
      p+'narrate now: last reported combat facts.',
      p+'narrate recent: latest ten tactical observations.',
      p+'narrate clear confirm: clear this session’s Tactical history.',
      'Only significant changes are narrated, with priority safety and personal watches first. Quiet, rate-limited and background observations remain in Tactical review. No delayed speech replay.'
    ].join('\n');
  }
  function planNarrationCommand(input, args = [], p = '#') {
    const settings = normalizeNarrationSettings(input);
    const [op = 'help', a, b] = args.map(v => typeof v === 'string' ? v.toLowerCase() : '');
    const result = (message, extra = {}) => ({ ok: true, message, ...extra });
    const changed = message => result(message, {settings});
    const invalid = () => ({ok:false,message:'Invalid narration command. Use '+p+'narrate help.'});
    if (args.length > 3 || args.some(v => typeof v !== 'string' || v.length > 64 || /[\u0000-\u001f\u007f]/u.test(v))) return invalid();
    if (args.length <= 1 && op === 'help') return result(help(p));
    if (args.length === 1 && ['on','off'].includes(op)) {
      settings.enabled = op === 'on';
      return changed(settings.enabled ? 'Tactical narration on. New observations only; '+settings.output+' output.' : 'Tactical narration off. Tactical history cleared.');
    }
    if (args.length === 1 && op === 'status') return result('Tactical narration '+(settings.enabled?'on':'off')+'; '+settings.mode+', '+settings.output+', at least '+interval(settings)+' seconds between announcements. '+(settings.interval===null?'Automatic interval.':'Custom interval.'));
    if (args.length === 1 && op === 'topics') return result(TOPICS.map(t => t+': '+(settings.topics[t]?'on':'off')).join('\n'));
    if (args.length === 2 && op === 'mode' && MODES.includes(a)) { settings.mode=a; return changed('Narration mode '+a+'.'); }
    if (args.length === 2 && op === 'output' && ['speech','history'].includes(a)) { settings.output=a; return changed('Narration output '+a+'.'); }
    if (args.length === 2 && op === 'interval' && (a === 'auto' || /^(?:[3-9]|[12][0-9]|30)$/u.test(a))) {
      settings.interval=a==='auto'?null:Number(a); return changed('Narration interval '+interval(settings)+' seconds.');
    }
    if (args.length === 3 && op === 'topic' && TOPICS.includes(a) && ['on','off'].includes(b)) {
      settings.topics[a]=b==='on'; return changed('Narration topic '+a+' '+b+'.');
    }
    if (args.length === 1 && ['now','recent'].includes(op)) return result('',{action:op});
    if (args.length === 2 && op === 'clear' && a === 'confirm') return result('',{action:'clear'});
    return invalid();
  }

  function target(value) {
    if (value === null || value === false || value === '') return null; // explicit absence
    const name = clean(typeof value === 'string' ? value : value?.name);
    if (!name) return undefined; // unknown, not absence
    const id = number(value?.instance_id);
    return { name, id: id > 0 ? 'id:'+id : 'name:'+name.toLowerCase(), hp: ratio(value?.hp, value?.mhp ?? value?.max_hp ?? value?.maxHp) };
  }

  class TacticalNarrator {
    constructor(settings) {
      this.settings=normalizeNarrationSettings(settings); this.history=[]; this.character='';
      this.reset();
    }
    reset() {
      this.hp=null; this.mana=null; this.target=undefined; this.position='';
      this.damcon=null; this.dps=null; this.group=new Map(); this.room=null;
      this.cooldowns=new Map(); this.lastSpeech=-Infinity; this.lastPriority=-Infinity;
    }
    clear() { this.history.length=0; }
    configure(settings) {
      const next=normalizeNarrationSettings(settings);
      if (JSON.stringify(this.settings) === JSON.stringify(next)) return;
      this.settings=next; this.reset();
      if (!next.enabled) this.clear();
    }
    notePriority(now) { this.lastPriority=now; }
    recent() { return this.history.slice(-10).map(e=>e.text); }
    now() {
      const parts=[];
      if (this.target === null) parts.push('No current opponent reported.');
      if (this.target) parts.push('Target '+this.target.name+(this.target.hp===null?'':', health '+pct(this.target.hp))+'.');
      if (this.position) parts.push('Position '+this.position+'.');
      if (this.hp!==null) parts.push('Health '+pct(this.hp)+'.');
      if (this.mana!==null) parts.push('Mana '+pct(this.mana)+'.');
      if (this.damcon!==null) parts.push('Reference melee DAMCON '+pct(this.damcon)+'.');
      if (this.dps!==null) parts.push('Rolling 15-second DPS '+fmt(this.dps)+'.');
      const group=[...this.group].filter(([,hp])=>hp!==null).sort((a,b)=>a[1]-b[1]);
      if (group.length) parts.push('Lowest reported group health: '+group[0][0]+', '+pct(group[0][1])+'.');
      return parts.length?'Last reported facts: '+parts.join(' '):'No current tactical observations.';
    }
    packet(name, body, snapshot, now = Date.now()) {
      if (!this.settings.enabled) return [];
      const {mode,topics}=this.settings, events=[];
      const emit=(topic,key,text,priority=1,cooldown=15000)=>{
        if (!topics[topic]) return;
        if (now-(this.cooldowns.get(key) ?? -Infinity)<cooldown) return;
        if (this.cooldowns.size>=MAX_COOLDOWNS) this.cooldowns.delete(this.cooldowns.keys().next().value);
        this.cooldowns.set(key,now);
        const event={topic,text,priority,timestamp:now};
        events.push(event); this.history.push(event);
        if(this.history.length>MAX_HISTORY) this.history.shift();
      };
      const falling=(previous,current,thresholds,topic,subject,id,priority)=>{
        if(previous===null || current===null || previous===undefined) return;
        const crossed=thresholds.filter(t=>previous>t && current<=t);
        if(crossed.length) { const t=Math.min(...crossed); emit(topic,topic+':'+id+':'+t,subject+' '+pct(current)+'.',priority); }
      };
      const fighting=()=>this.target===undefined ? this.position==='fighting' : !!this.target;
      if(name==='Char.Vitals') {
        const nextTarget=target(body?.opponent), previousTarget=this.target;
        // Missing or malformed target data invalidates the comparison, not evidence of victory.
        this.target=nextTarget;
        if(nextTarget && previousTarget!==undefined && (!previousTarget || previousTarget.id!==nextTarget.id)) {
          emit('target','target:'+nextTarget.id,'Target '+nextTarget.name+(nextTarget.hp===null?'':', health '+pct(nextTarget.hp))+'.',3,3000);
          this.dps=null;
        } else if(nextTarget && previousTarget?.id===nextTarget.id && nextTarget.id.startsWith('id:')) {
          falling(previousTarget.hp,nextTarget.hp,mode==='brief'?[25]:mode==='balanced'?[50,25,10]:[75,50,25,10],'target',nextTarget.name+' health',nextTarget.id,2);
        } else if(nextTarget===null && previousTarget) {
          emit('target','target:clear','No current opponent reported.',2,3000);
          this.dps=null;
        } else if((nextTarget===undefined)!==(previousTarget===undefined)) this.dps=null;
        const hp=ratio(body?.hp ?? body?.health,body?.mhp ?? body?.maxhp ?? body?.maxHp);
        const mana=ratio(body?.mana,body?.mmana ?? body?.maxmana ?? body?.maxMana);
        if(fighting()) {
          falling(this.hp,hp,mode==='brief'?[30]:mode==='balanced'?[50,30]:[75,50,30],'health','Health','self',5);
          falling(this.mana,mana,mode==='detailed'?[50,25,10]:[25,10],'mana','Mana','self',4);
        }
        this.hp=hp; this.mana=mana;
      } else if(name==='NukeFire.Telemetry') {
        const rawPosition=clean(body?.position).toLowerCase();
        const position=['dead','stunned','sleeping','resting','sitting','fighting','standing','flying'].includes(rawPosition)?rawPosition:'';
        const confirmed=this.position==='fighting' && position==='fighting';
        const damcon=number(body?.damcon_bps)!==null?body.damcon_bps/100:number(body?.damcon);
        const dps=number(body?.dps);
        // Compare consecutive known values only while explicitly fighting.
        if(confirmed && mode!=='brief') {
          const delta=mode==='detailed'?5:10;
          if(this.damcon!==null && damcon!==null && Math.abs(damcon-this.damcon)>=delta)
            emit('damcon','damcon','Reference melee DAMCON '+(damcon<this.damcon?'down':'up')+' to '+pct(damcon)+'.',2);
          const relative=mode==='detailed'?.25:.4;
          if(this.dps!==null && this.dps>0 && dps!==null && (this.dps-dps)/this.dps>=relative)
            emit('dps','dps','Rolling 15-second DPS down to '+fmt(dps)+'.',1);
        }
        this.position=position; this.damcon=damcon; this.dps=dps;
      } else if(name==='Group') {
        const next=new Map(), self=clean(snapshot?.char?.status?.name).toLowerCase();
        for(const member of Array.isArray(body?.members)?body.members.slice(0,MAX_GROUP):[]) {
          const label=clean(member?.name), id=label.toLowerCase();
          if(!id || id===self || next.has(id)) continue;
          const hp=ratio(member?.info?.hp,member?.info?.mhp);
          next.set(id,hp);
          if(fighting()) falling(this.group.get(id),hp,mode==='brief'?[30]:mode==='balanced'?[50,30]:[75,50,30],'group',label+' health',id,4);
        }
        this.group=next;
      } else if(name==='Room.Info') {
        const raw=body?.num ?? body?.vnum ?? body?.id;
        const id=raw===undefined||raw===null?null:clean(String(raw));
        if(this.room!==null && id!==this.room) { this.target=undefined; this.position=''; this.dps=null; this.group.clear(); }
        this.room=id;
      } else if(name==='NukeFire.Combat' && body?.schema===1) {
        const kills=number(body?.out?.kills);
        if(Number.isSafeInteger(kills) && kills>0) emit('kills','kills',fmt(kills)+(kills===1?' kill':' kills')+' reported in this combat window.',3,0);
      }
      return events;
    }
    selectSpeech(events, {now=Date.now(),allowed=false,priority=false,minimumInterval=null}={}) {
      if(priority) this.notePriority(now);
      if(!events.length || !this.settings.enabled || this.settings.output!=='speech' || !allowed ||
        now-Math.max(this.lastSpeech,this.lastPriority)<Math.max(interval(this.settings),Number.isInteger(minimumInterval)&&minimumInterval>=3&&minimumInterval<=30?minimumInterval:0)*1000) return [];
      const selected=[...events].sort((a,b)=>b.priority-a.priority).slice(0,this.settings.mode==='detailed'?2:1);
      this.lastSpeech=now;
      return selected;
    }
  }
  return Object.freeze({TOPICS,MODES,MAX_HISTORY,normalizeNarrationSettings,planNarrationCommand,TacticalNarrator});
});
