(function attach(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NukeFireSpatialAudio = api;
})(typeof window !== 'undefined' ? window : globalThis, function createSpatialAudio() {
  'use strict';
  const DIRECTIONS = Object.freeze(['north','east','south','west','up','down']);
  const SIGNATURES = Object.freeze({
    north: Object.freeze({ frequency:660, pan:0 }),
    east: Object.freeze({ frequency:880, pan:0.85 }),
    south: Object.freeze({ frequency:330, pan:0 }),
    west: Object.freeze({ frequency:440, pan:-0.85 }),
    up: Object.freeze({ frequency:740, endFrequency:1040, pan:0 }),
    down: Object.freeze({ frequency:520, endFrequency:260, pan:0 })
  });
  const STATES = Object.freeze(['open','closed','locked','unknown']);
  const MAX_TONES = 18;
  const SLOT = 0.25;
  const DEFAULT_SETTINGS = Object.freeze({ volume:0.35, output:'stereo', interval:4 });
  const numeric = (x,min,max,fallback) => typeof x === 'number' && Number.isFinite(x) ? Math.max(min,Math.min(max,x)) : fallback;
  function normalizeSettings(input={}) {
    return {volume:numeric(input?.volume,0,1,DEFAULT_SETTINGS.volume),
      output: input?.output === 'mono' ? 'mono' : 'stereo',
      interval: Math.round(numeric(input?.interval,2,15,DEFAULT_SETTINGS.interval))};
  }
  function direction(value) {
    const text=String(value??'').trim().toLowerCase();
    return DIRECTIONS.find(d=>d===text||d[0]===text)||'';
  }
  const text = (v,max=160) => String(v??'').replace(/[\u0000-\u001f\u007f]/gu,' ').trim().slice(0,max);
  function roomId(value) {
    if (value && typeof value==='object') value=value.num??value.vnum??value.id??value.roomnum??value.roomNum;
    return (typeof value==='string'||Number.isSafeInteger(value))&&/^\d{1,16}$/u.test(String(value)) ? String(value) : '';
  }
  function doorState(value) {
    if (!value||typeof value!=='object')return 'unknown';
    if (value.locked===true||value.locked===1)return 'locked';
    if (value.closed===true||value.closed===1)return 'closed';
    if ((value.locked===false||value.locked===0)&&(value.closed===false||value.closed===0))return 'open';
    return 'unknown';
  }
  function parseRoom(body) {
    const id=roomId(body); if(!id)return null;
    const details=body?.exit_details;
    const plain=body?.exits;
    const valid=v=>v&&typeof v==='object'&&!Array.isArray(v);
    const sources=[details,plain].filter(valid);
    const exits=[];
    // Only six explicit directions; never scan or infer from cached map geometry.
    for(const d of DIRECTIONS) {
      const source=sources.find(src=>Object.hasOwn(src,d)||Object.hasOwn(src,d[0]));
      if(!source)continue;
      const raw=source[Object.hasOwn(source,d)?d:d[0]];
      const to=roomId(raw&&typeof raw==='object'?(raw.to??raw.destination??raw.room??raw.num??raw.vnum):raw);
      // A reported exit without destination details stays unknown, never open.
      exits.push({direction:d,state:to?doorState(raw):'unknown'});
    }
    return {id,name:text(body.name??body.title)||'Room '+id,exits,reported:sources.length>0};
  }
  function describe(room) {
    if(!room)return 'No current Room.Info report. Connect or wait for room information.';
    if(!room.reported)return room.name+': exit details were not reported.';
    return room.name+': '+(room.exits.length?room.exits.map(e=>e.direction+', '+(e.state==='unknown'?'door state unknown':e.state)).join('; ')+'.':'no exits reported.');
  }
  function parseGps(body,room) {
    if(!room||!body||roomId(body.center??body.centerId)!==room.id)return null;
    const gps=body.gps, raw=gps?.route_raw??gps?.routeRaw;
    if(gps?.active!==true||!Number.isSafeInteger(gps.steps)||gps.steps<1||
        typeof raw!=='string'||raw.length>4096||!/^[neswud]+$/iu.test(raw))return null;
    const d=direction(raw[0]),exit=room.exits.find(e=>e.direction===d);
    return exit?{direction:d,state:exit.state,description:text(gps.description,100)}:null;
  }
  function tonesFor(exits) {
    if(!Array.isArray(exits))return [];
    const result=[];
    const ordered=DIRECTIONS.map(d=>exits.find(e=>e?.direction===d&&STATES.includes(e.state))).filter(Boolean);
    for(const [i,e] of ordered.entries()) {
      const sig=SIGNATURES[e.direction], offset=i*SLOT;
      result.push({...sig,offset,duration:0.075,gain:0.28,type:'sine'});
      if(e.state==='closed'||e.state==='locked')result.push({pan:sig.pan,frequency:180,offset:offset+0.10,duration:0.04,gain:0.22,type:'triangle'});
      if(e.state==='locked')result.push({pan:sig.pan,frequency:180,offset:offset+0.165,duration:0.04,gain:0.22,type:'triangle'});
      if(e.state==='unknown')result.push({pan:sig.pan,frequency:560,offset:offset+0.10,duration:0.04,gain:0.20,type:'triangle'});
    }
    return result;
  }
  function combatActive(snapshot) {
    const vitals=snapshot?.char?.vitals;
    const position=String(snapshot?.telemetry?.state?.position??snapshot?.char?.status?.position??'').trim().toLowerCase();
    return !!text(vitals?.opponent?.name,100)||['fighting','dead','mortally wounded','incapacitated','stunned'].includes(position);
  }
  class SpatialSession {
    constructor(){this.reset();}
    reset(requirePacket=false){this.auto=false;this.room=null;this.gps=null;this.identity='';this.lastAuto=null;this.requirePacket=requirePacket;}
    identityChanged(name) {
      const next=text(name,80).toLowerCase();
      if(!next)return false;
      const changed=Boolean(this.identity&&next!==this.identity);
      if(changed)this.reset(true);
      this.identity=next;
      return changed;
    }
    roomPacket(body) {
      const room=parseRoom(body);
      if(!room)return false;
      const changed=Boolean(this.room&&this.room.id!==room.id);
      if(!this.room||changed)this.gps=null;
      if(this.gps){const exit=room.exits.find(e=>e.direction===this.gps.direction);this.gps=exit?{...this.gps,state:exit.state}:null;}
      this.room=room;this.requirePacket=false;
      return changed;
    }
    mapPacket(body) { this.gps=parseGps(body,this.room); }
    snapshot(body) {
      this.identityChanged(body?.char?.status?.name);
      // Resynchronization is not an arrival; never replay. After an identity
      // or password boundary require actual new Room.Info rather than a cache.
      this.room=this.requirePacket?null:parseRoom(body?.room?.info);
      this.gps=this.requirePacket?null:parseGps(body?.map?.local,this.room);
      this.lastAuto=null;
    }
    shouldAuto(changed,now,settings,allowed) {
      if(!this.auto||!changed||!allowed||!this.room?.exits.length)return false;
      if(!Number.isFinite(now))return false;
      if(this.lastAuto!==null&&now-this.lastAuto<settings.interval*1000)return false;
      this.lastAuto=now;return true;
    }
  }
  function help(p) {
    return 'Spatial audio. '+p+'spatial scan: hear reported exits from actual room; '+p+'spatial exits: speak their states. '+
      p+'spatial gps: hear the last reported GPS next exit, if available. '+p+'spatial test {direction} [open|closed|locked|unknown]; '+p+'spatial demo: all six directions. '+
      'North middle-high, east high right, south low, west middle-low left, up rising, down falling. Open one tone; closed low extra pulse; locked two low extra pulses; unknown higher extra pulse. '+
      p+'spatial on: automatic scans on room arrival; off: manual only; stop: stop this scan. '+p+'spatial volume [0-100], output [mono|stereo], interval [2-15 seconds], status. '+
      'Master Audio Cues must be on and unmuted. '+p+'spatial master on|off|mute|unmute explicitly controls master audio. Manual scans are available even when automatic scans are off; no movement or server requests.';
  }
  function plan(args,settings,lane,p='#') {
    const op=String(args[0]||'status').toLowerCase(), val=String(args[1]??'').toLowerCase();
    const bad=()=>({ok:false,message:'Invalid spatial audio command. Use '+p+'spatial help.'});
    if(op==='help'&&args.length===1)return {ok:true,message:help(p)};
    if(op==='status'&&args.length<=1)return {ok:true,status:true,message:'Spatial arrival scans '+(lane.auto?'on':'off (manual only)')+'; volume '+Math.round(settings.volume*100)+' percent of master; '+settings.output+'; minimum arrival interval '+settings.interval+' seconds.'};
    if(['on','auto','off','manual','stop'].includes(op)&&args.length===1)return {ok:true,action:op==='stop'?'stop':'mode',auto:op==='on'||op==='auto',
      message:op==='stop'?'Spatial audio stopped.':op==='on'||op==='auto'?'Automatic spatial arrival scans on for this session.':'Automatic spatial scans off. Manual scans remain available.'};
    if(op==='master'&&args.length===2&&['on','off','mute','unmute'].includes(val))return {ok:true,action:'master',value:val,message:''};
    if(['volume','output','interval'].includes(op)&&args.length<=2) {
      if(args.length===1)return {ok:true,message:op==='volume'?'Spatial volume '+Math.round(settings.volume*100)+' percent of master.':op==='output'?'Spatial output '+settings.output+'.':'Arrival interval '+settings.interval+' seconds.'};
      if(op==='output'&&!['stereo','mono'].includes(val)||op==='volume'&&(!/^\d{1,3}$/u.test(val)||Number(val)>100)||op==='interval'&&(!/^\d{1,2}$/u.test(val)||Number(val)<2||Number(val)>15))return bad();
      const next={...settings,[op]:op==='output'?val:op==='volume'?Number(val)/100:Number(val)};
      return {ok:true,settings:next,message:'Spatial '+op+' set to '+(op==='volume'?val+' percent':op==='interval'?val+' seconds':val)+'.'};
    }
    if(op==='exits'&&args.length===1)return {ok:!!lane.room,message:describe(lane.room)};
    if(op==='scan'&&args.length===1) {
      if(!lane.room?.exits.length)return {ok:false,message:describe(lane.room)};
      return {ok:true,tones:tonesFor(lane.room.exits),message:'Spatial scan. '+describe(lane.room)};
    }
    if(op==='gps'&&args.length===1) {
      if(!lane.gps)return {ok:false,message:'No matching last-reported GPS next exit. Set or check GPS in the game; no movement sent.'};
      const e=lane.gps;return {ok:true,tones:tonesFor([e]),message:'Last-reported GPS next exit '+e.direction+', '+(e.state==='unknown'?'door state unknown':e.state)+'. Conditions may change. No movement sent.'};
    }
    if(op==='demo'&&args.length===1)return {ok:true,tones:tonesFor(DIRECTIONS.map(d=>({direction:d,state:'open'}))),message:'Compass demo: north, east, south, west, up, down. All open demonstration tones.'};
    if(op==='test'&&args.length>=2&&args.length<=3) {
      const d=direction(val),state=String(args[2]||'open').toLowerCase();
      if(!d||!STATES.includes(state))return bad();
      return {ok:true,tones:tonesFor([{direction:d,state}]),message:'Spatial test: '+d+', '+state+'.'};
    }
    return bad();
  }
  return Object.freeze({DIRECTIONS,STATES,MAX_TONES,DEFAULT_SETTINGS,normalizeSettings,parseRoom,describe,parseGps,tonesFor,combatActive,SpatialSession,plan});
});
