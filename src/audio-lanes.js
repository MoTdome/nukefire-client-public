'use strict';

// No audio queue: independent policies on eligible automatic requests only.
(function expose(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NukeFireAudioLanes=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  const LANES=Object.freeze({combat:Object.freeze(['speech','sound']),communications:Object.freeze(['speech','sound']),
    navigation:Object.freeze(['sound']),loot:Object.freeze(['sound']),watches:Object.freeze(['speech','sound'])});
  const NAMES=Object.freeze(Object.keys(LANES)), MODES=Object.freeze(['live','paced','hold']);
  const MAX_RECENT=64,MAX_EXCERPT=180,DEFAULT_INTERVAL=5;
  const has=(obj,key)=>Object.hasOwn(obj,key);
  function normalizeSettings(input){
    const lanes={};
    for(const name of NAMES){
      lanes[name]={};
      for(const medium of LANES[name]){
        const mode=input?.lanes?.[name]?.[medium];
        lanes[name][medium]=MODES.includes(mode)?mode:'live';
      }
      const interval=input?.lanes?.[name]?.interval;
      lanes[name].interval=Number.isInteger(interval)&&interval>=2&&interval<=30?interval:DEFAULT_INTERVAL;
    }
    return {lanes};
  }
  function classifySpeech(line,lensApi,classify,keep=[]){
    // Reuse the conservative, tested Reader Lens parser; never infer a lane
    // from arbitrary words, private channels, unknown tags or protected text.
    const d=lensApi?.decision?.(line,{quiet:[],keep,channels:lensApi.CHANNELS},'combat',classify);
    return !d||d.speak?'':d.reason==='Routine outgoing combat'?'combat':d.reason.startsWith('Channel ')?'communications':'';
  }
  function semanticLane(cue){
    if(cue==='hit'||cue==='miss')return 'combat';
    if(cue==='loot-item'||cue==='loot-credits')return 'loot';
    return '';
  }
  class AudioLaneSession {
    constructor(){this.identity='';this.enabled=false;this.clear();}
    clear(){
      this.buckets=Object.fromEntries(NAMES.map(name=>[name,{count:0,marker:0,recent:[],last:{}}]));
      this.serial=0;
    }
    reset(){this.enabled=false;this.identity='';this.clear();}
    setEnabled(enabled){if(this.enabled!==(enabled===true)){this.enabled=enabled===true;this.resetCadence();}}
    resetCadence(){for(const b of Object.values(this.buckets))b.last={};}
    settingsChanged(previous,next){
      for(const name of NAMES)for(const medium of LANES[name]){
        const a=previous?.lanes?.[name],b=next?.lanes?.[name];
        if(a?.[medium]!==b?.[medium]||a?.interval!==b?.interval)delete this.buckets[name].last[medium];
      }
    }
    observeIdentity(identity){
      if(!identity)return;
      if(this.identity&&this.identity!==identity)this.reset();
      this.identity=identity;
    }
    allows(settings,name,medium,text,now=Date.now()){
      if(!this.enabled||!has(LANES,name)||!LANES[name].includes(medium))return true;
      const policy=settings?.lanes?.[name],mode=policy?.[medium];
      if(mode!=='hold'&&mode!=='paced')return true;
      const b=this.buckets[name],last=b.last[medium];
      if(mode==='paced'&&(!Number.isFinite(last)||now<last||now-last>=policy.interval*1000)){
        b.last[medium]=now;return true;
      }
      const safe=String(text||'Routine '+name+' request').slice(0,MAX_EXCERPT+1).replace(/[\u0000-\u001f\u007f]/gu,' ').trim();
      if(b.recent.length>=MAX_RECENT)b.recent.shift();
      b.count++;
      b.recent.push({number:b.count,serial:++this.serial,medium,text:safe.slice(0,MAX_EXCERPT)+(safe.length>MAX_EXCERPT?'…':'')});
      return false;
    }
    pending(name){const b=this.buckets[name];return b.count-b.marker;}
    report(names,{consume=false,recent=false}={}){
      const rows=[],entries=[];
      for(const name of names){
        const b=this.buckets[name],count=recent?b.count:b.count-b.marker;
        if(!count)continue;
        const retained=b.recent.filter(e=>recent||e.number>b.marker);
        rows.push(name+': '+count+' withheld request'+(count===1?'':'s')+
          (count>retained.length?', '+(count-retained.length)+' older excerpts expired':'')+'.');
        for(const e of retained.slice(-2))entries.push({...e,name});
        if(consume)b.marker=b.count;
      }
      if(!rows.length)return recent?'No deliberately withheld requests in this tab.':'No new deliberately withheld requests in this tab.';
      const latest=entries.sort((a,b)=>a.serial-b.serial).slice(-5);
      return [recent?'Recent withheld requests (does not advance catch-up).':'Catch-up (marked these requests reviewed).',
        ...rows,'Latest excerpts (not a full transcript):',...latest.map(e=>e.name+' '+e.medium+': '+e.text),
        'Existing Reader Review, Communications and Loot History are unchanged.'].join('\n');
    }
  }
  const yes=(message,extra={})=>({ok:true,message,...extra}),no=message=>({ok:false,message});
  function plan(input,session,args=[],prefix='#',catchup=false){
    const settings=normalizeSettings(input),lane=session||new AudioLaneSession();
    const invalid=()=>no('Invalid audio lane command. Use '+prefix+'lanes help.');
    if(!Array.isArray(args)||args.length>5||args.some(v=>typeof v!=='string'||v.length>64||/[\u0000-\u001f\u007f]/u.test(v)))return invalid();
    const [op='status',name,medium,mode,seconds]=args.map(v=>v.toLowerCase());
    const choose=key=>key===undefined||key==='all'?NAMES:has(LANES,key)?[key]:null;
    if(catchup){
      const selected=choose(args.length?op:undefined);
      return args.length<=1&&selected?yes(lane.report(selected,{consume:true})):invalid();
    }
    if(op==='help'&&args.length===1)return yes([
      'Audio lanes: optional per-tab automatic speech and sound controls. All are live by default.',
      prefix+'lanes on or off; '+prefix+'lanes status.',
      prefix+'lanes set {combat|communications|watches} {speech|sound|both} {live|paced|hold} [2-30 seconds]',
      prefix+'lanes set {navigation|loot} sound {live|paced|hold} [2-30 seconds]',
      'Paced allows the first request then withholds requests within the lane’s shared interval (separate speech and sound clocks). Hold withholds eligible automatic requests. Neither queues audio.',
      prefix+'catchup [lane|all]: summarize and mark new withheld requests.',
      prefix+'lanes recent [lane|all]: peek without marking; '+prefix+'lanes clear confirm: clear this tab.',
      prefix+'lanes reset confirm: restore all live policies across tabs.',
      'Safety alerts, private and group communications, unknown text, explicit review and manual audio are exempt. Existing master, profile and Lens controls still apply.'
    ].join('\n'));
    if(op==='status'&&args.length<=1)return yes(['Audio lanes '+(lane.enabled?'on':'off')+' in this tab.',...NAMES.map(n=>n+': '+LANES[n].map(m=>m+' '+settings.lanes[n][m]).join(', ')+', interval '+settings.lanes[n].interval+' seconds, '+lane.pending(n)+' new withheld requests.'),'Existing speech, soundpack, Reader Lens and activity settings still apply.'].join('\n'));
    if(['on','off'].includes(op)&&args.length===1)return yes('Audio lanes '+op+' in this tab. Nothing will replay automatically.',{enabled:op==='on'});
    if(op==='set'&&args.length>=4&&has(LANES,name)&&MODES.includes(mode)){
      const mediums=medium==='both'&&LANES[name].length===2?LANES[name]:LANES[name].includes(medium)?[medium]:[];
      if(!mediums.length||seconds!==undefined&&(mode!=='paced'||!/^\d{1,2}$/u.test(seconds)||Number(seconds)<2||Number(seconds)>30))return invalid();
      for(const m of mediums)settings.lanes[name][m]=mode;
      if(seconds!==undefined)settings.lanes[name].interval=Number(seconds);
      return yes(name+' '+medium+' '+mode+(mode==='paced'?' every '+settings.lanes[name].interval+' seconds':'')+'. Saved; affects enabled tabs only.',{settings});
    }
    if(op==='recent'&&args.length<=2&&choose(name))return yes(lane.report(choose(name),{recent:true}));
    if(op==='clear'&&name==='confirm'&&args.length===2)return yes('Withheld requests cleared in this tab.',{clear:true});
    if(op==='reset'&&name==='confirm'&&args.length===2)return yes('All saved lane policies restored to live. Existing catch-up retained.',{settings:normalizeSettings()});
    return invalid();
  }
  return Object.freeze({LANES,NAMES,MAX_RECENT,MAX_EXCERPT,normalizeSettings,classifySpeech,semanticLane,AudioLaneSession,plan});
});
