'use strict';

// Persistent named presentation policies; selected profile lives only on
// the session record. Never change master speech, narration or watch settings.
(function expose(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NukeFireActivityProfiles=api;
})(typeof window!=='undefined'?window:globalThis,function createActivityProfilesApi(){
  const TOPICS=Object.freeze(['target','health','mana','group','damcon','dps','kills']);
  const MAX_CUSTOM=16;
  const make=(name,output='speech',topics=TOPICS,interval=null,watches='all')=>Object.freeze({
    id:name.toLowerCase(),name,output,topics:Object.freeze([...topics]),interval,watches
  });
  const PRESETS=Object.freeze([
    make('Grinding','speech',['health','mana','damcon','kills'],12,'high'),
    make('Exploring','speech',['target','health','mana','group'],8),
    make('Crafting','history',TOPICS,null),
    make('Grouping','speech',['target','health','mana','group','kills'],5),
    make('Boss','speech',TOPICS,3),
    make('Social','history',TOPICS,null,'high')
  ]);
  const validName=v=>typeof v==='string'&&v.length<=64&&!/[\u0000-\u001f\u007f]/u.test(v)&&/^[a-z0-9][a-z0-9 _-]{0,47}$/i.test(v.trim())?v.trim().replace(/ +/gu,' '):'';
  const key=v=>validName(v).toLowerCase();
  const reserved=id=>id==='off'||id==='none'||PRESETS.some(p=>p.id===id);
  function normalizeProfiles(input){
    const custom=[],seen=new Set();
    for(const raw of Array.isArray(input?.custom)?input.custom.slice(0,64):[]){
      const name=validName(raw?.name),id=key(name);
      if(!id||reserved(id)||seen.has(id))continue;
      const supplied=Array.isArray(raw.topics)?raw.topics.slice(0,32):TOPICS;
      const topics=TOPICS.filter(t=>supplied.includes(t));
      custom.push(make(name,raw.output==='history'?'history':'speech',topics,
        Number.isInteger(raw.interval)&&raw.interval>=3&&raw.interval<=30?raw.interval:null,
        raw.watches==='high'?'high':'all'));
      seen.add(id);if(custom.length>=MAX_CUSTOM)break;
    }
    return {custom};
  }
  function findProfile(settings,id){
    if(!id)return null;
    return PRESETS.find(p=>p.id===id)||settings?.custom?.find(p=>p.id===id)||null;
  }
  const description=p=>p.name+': tactical '+p.output+(p.output==='speech'?'; spoken topics '+(p.topics.join(', ')||'none'):'')+
    '; minimum interval '+(p.interval===null?'base setting':p.interval+' seconds')+'; '+(p.watches==='high'?'high-priority watches only; other alerts retained':'all configured watches')+'.';
  function permitsWatch(profile,alert){return !profile||profile.watches!=='high'||alert.priority==='high';}
  function eligibleTactical(profile,events){
    if(!profile||!events.length)return events;
    if(profile.output==='history')return [];
    return events.filter(e=>profile.topics.includes(e.topic));
  }
  function status(profile,base){
    const enabled=base?.enabled===true,baseInterval=base?.interval??({brief:8,balanced:5,detailed:3}[base?.mode]||5);
    const speech=enabled&&base.output!=='history'&&profile?.output!=='history';
    const topics=TOPICS.filter(t=>base?.topics?.[t]!==false&&(!profile||profile.topics.includes(t)));
    return [profile?'Active activity: '+description(profile):'Activity profiles off; using base Reader settings.',
      'Tactical narration '+(enabled?(speech?'speech eligible; topics '+(topics.join(', ')||'none')+'; minimum '+Math.max(baseInterval,profile?.interval||0)+' seconds.':'history only.'):'off. Use narrate on to enable.'),
      'Master audio, speech, watch rules, focus and safety preferences still apply. Ordinary game output is unchanged.'].join('\n');
  }
  function planCommand(settingsInput,selected,args=[],prefix='#',base={}){
    const settings=normalizeProfiles(settingsInput);
    const active=findProfile(settings,selected);
    const success=(message,extra={})=>({ok:true,message,...extra});
    const bad=(message='Invalid activity command. Use '+prefix+'activity help.')=>({ok:false,message});
    if(!Array.isArray(args)||args.length>4||args.some(v=>typeof v!=='string'||v.length>128||/[\u0000-\u001f\u007f]/u.test(v)))return bad();
    const [op='status',name,field,value]=args, action=op.toLowerCase(),id=key(name);
    if(args.length<=1&&action==='status')return success(status(active,base));
    if(args.length===1&&action==='help')return success([
      'Activity profiles: per-session listening policies for tactical observations and personal watch alerts.',
      prefix+'activity list; '+prefix+'activity show {name}; '+prefix+'activity use {name}; '+prefix+'activity off',
      prefix+'activity status: effective settings and active profile.',
      prefix+'activity save {new name} [source profile]: copy the current or a named profile.',
      prefix+'activity set {name} output speech|history',
      prefix+'activity set {name} topics {all|none|health mana group ...}',
      prefix+'activity set {name} interval {inherit|3-30}',
      prefix+'activity set {name} watches all|high',
      prefix+'activity remove {name} confirm: remove a custom profile.',
      'Built-in presets are fixed; copy one to customize it. Definitions persist; selection lasts for this tab only. No game commands or automatic switching.',
      'Narration must already be enabled. Activity filtering does not change observations or interrupt priority safety. High-priority watches remain eligible. Ordinary terminal speech is unchanged.'
    ].join('\n'));
    if(args.length===1&&action==='list')return success(['Activity profiles (built-in and custom):',...PRESETS.map(p=>(p.id===selected?'Active. ':'')+description(p)),...settings.custom.map(p=>(p.id===selected?'Active. ':'')+description(p)), 'Use '+prefix+'activity use {name}, or '+prefix+'activity off.'].join('\n'));
    if(args.length===1&&action==='off')return success(status(null,base),{selection:null});
    if(args.length===2&&['show','use'].includes(action)){
      const p=findProfile(settings,id);if(!p)return bad('Unknown activity profile. Use '+prefix+'activity list.');
      return action==='show'?success(description(p)):success(status(p,base),{selection:p.id});
    }
    if(action==='save'&&(args.length===2||args.length===3)){
      if(!id||reserved(id)||findProfile(settings,id))return bad('Choose a unique custom activity name, 1 to 48 letters, numbers, spaces, underscores or hyphens.');
      if(settings.custom.length>=MAX_CUSTOM)return bad('Custom activity profile limit reached (16).');
      const source=args.length===3?findProfile(settings,key(field)):active;
      if(args.length===3&&!source)return bad('Source activity profile not found.');
      settings.custom.push(make(validName(name),source?.output,source?.topics,source?.interval,source?.watches));
      return success('Saved activity profile '+validName(name)+'. Use '+prefix+'activity use {'+validName(name)+'}.',{settings});
    }
    if(action==='set'&&args.length===4){
      const index=settings.custom.findIndex(p=>p.id===id);if(index<0)return bad('Only custom profiles can be edited; save a named copy first.');
      const old=settings.custom[index],f=field.toLowerCase(),v=value.toLowerCase().trim(),next={...old};
      if(f==='output'&&['speech','history'].includes(v))next.output=v;
      else if(f==='watches'&&['all','high'].includes(v))next.watches=v;
      else if(f==='interval'&&(v==='inherit'||/^(?:[3-9]|[12][0-9]|30)$/u.test(v)))next.interval=v==='inherit'?null:Number(v);
      else if(f==='topics'){
        const topics=v.split(/[ ,]+/u);
        if(v==='all')next.topics=TOPICS;
        else if(v==='none')next.topics=[];
        else if(topics.length&&topics.every(t=>TOPICS.includes(t)))next.topics=TOPICS.filter(t=>topics.includes(t));
        else return bad('Unknown tactical topic. Use '+prefix+'activity help.');
      }else return bad();
      settings.custom[index]=make(next.name,next.output,next.topics,next.interval,next.watches);
      return success('Updated '+description(settings.custom[index]),{settings});
    }
    if(action==='remove'&&args.length===3&&field.toLowerCase()==='confirm'){
      const index=settings.custom.findIndex(p=>p.id===id);if(index<0)return bad('Custom activity profile not found.');
      const [removed]=settings.custom.splice(index,1);
      return success('Removed '+removed.name+'. Sessions using it return to base settings.',{settings});
    }
    return bad();
  }
  return Object.freeze({TOPICS,PRESETS,MAX_CUSTOM,normalizeProfiles,findProfile,permitsWatch,eligibleTactical,planCommand});
});
