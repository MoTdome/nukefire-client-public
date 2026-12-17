'use strict';

// Speech-only policy for complete, ordinary display lines. Never modifies
// terminal, history, GMCP, cues, or explicit/priority announcements.
(function expose(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NukeFireReaderLens=api;
})(typeof window!=='undefined'?window:globalThis,function createReaderLensApi(){
  const CHANNELS=Object.freeze(['gossip','shout','holler','newbie','grats','auction','ssf','bonejack']);
  const MODES=Object.freeze(['off','on','combat']);
  const MAX_RULES=24,MAX_PHRASE=120,MAX_LINE=4096,MAX_RECENT=32,MAX_EXCERPT=500;
  const phrase=v=>typeof v==='string'&&v.length<=MAX_PHRASE&&!/[\u0000-\u001f\u007f]/u.test(v)?v.trim().toLowerCase():'';
  function normalizeLensSettings(input){
    function rules(value){
      return [...new Set((Array.isArray(value)?value.slice(0,MAX_RULES*2):[]).map(phrase).filter(Boolean))].slice(0,MAX_RULES);
    }
    const channels=Array.isArray(input?.channels)?input.channels.slice(0,32):[];
    return {quiet:rules(input?.quiet),keep:rules(input?.keep),channels:CHANNELS.filter(c=>channels.includes(c))};
  }
  // Exact shapes from 4001 fight.c dam_weapons[].to_char. Do not guess at
  // incoming attacks, compact Reader summary, procs, or unfamiliar text.
  const MISS=/^(?:\(\d{1,12}\) )?You (?:miss [^.!?\[\]<>]{1,200} with your [^.!?\[\]<>]{1,200}\.|graze [^.!?\[\]<>]{1,200} as you [^.!?\[\]<>]{1,200}\.)$/u;
  const VERBOSE=/^(?:\(\d{1,12}\) )?(?:(?:You (?:RIP [^.!?\[\]<>]{1,200} to small fragments with your [^.!?\[\]<>]{1,200}\.|OBLITERATE [^.!?\[\]<>]{1,200} with your deadly [^.!?\[\]<>]{1,200}!!|EVISCERATE [^.!?\[\]<>]{1,200} with your incredibly powerful [^.!?\[\]<>]{1,200}!!!|DESTROY [^.!?\[\]<>]{1,200} with your ultimate [^.!?\[\]<>]{1,200}!!!|MUTILATE [^.!?\[\]<>]{1,200} with your powerful [^.!?\[\]<>]{1,200}!!!!!|DECIMATE [^.!?\[\]<>]{1,200} with your demoralizing [^.!?\[\]<>]{1,200}!!!!!|MASSACRE [^.!?\[\]<>]{1,200} with your unrelenting [^.!?\[\]<>]{1,200}!!!!!|DEMOLISH [^.!?\[\]<>]{1,200}!!!!!!!!|ANNIHILATE [^.!?\[\]<>]{1,200} with a devastating [^.!?\[\]<>]{1,200}!!!!!!|PULVERIZE [^.!?\[\]<>]{1,200} BEYOND RECOGNITION with your [^.!?\[\]<>]{1,200}!!!!!!|FRAGMENT [^.!?\[\]<>]{1,200} with your overwhelming [^.!?\[\]<>]{1,200}!!!!!!|DISMANTLE [^.!?\[\]<>]{1,200} with your brutal [^.!?\[\]<>]{1,200}!!!!!!|ERUPT in a surge of power and RAVAGE [^.!?\[\]<>]{1,200} with your [^.!?\[\]<>]{1,200}!!!!!!|LAY WASTE to [^.!?\[\]<>]{1,200} with your SAVAGE [^.!?\[\]<>]{1,200}!!!!!!|BEAT DOWN [^.!?\[\]<>]{1,200} with your PUNISHING [^.!?\[\]<>]{1,200}!!!!!!|SHATTER [^.!?\[\]<>]{1,200} with your BRUTE-FORCE [^.!?\[\]<>]{1,200}!!!!!!))|Your [^.!?\[\]<>]{1,200} (?:ROCKS THE HELL OUT OF|WRECKS AND RUINS) [^.!?\[\]<>]{1,200}!!!!!)$/u;
  // Conservative text protection even for a deliberately broad literal.
  // Structured safety and explicit announcements bypass this module entirely.
  const PROTECTED=/\b(?:critical|warning|danger|safety|emergency|disconnect(?:ed|ing)?|password|passphrase|login|log in|authenticate|authentication|death|dead|died|dies|dying|kill(?:s|ed|ing)?|slain|bleed(?:ing|s)?|poison(?:ed|ing)?|stun(?:ned|ning)?|unconscious|flee(?:s|ing)?|health|hit points?|mana|damage reduction|damcon|dps|experience|remort(?:s|ed)?|level(?:s|ed|ing)?|loot|corpse|quest|credits?|reward(?:s|ed)?|error|failed|failure|cannot|can't|enter to continue|return to continue)\b/iu;
  const PRIVATE=/\b(?:tells? you|you tell|telepaths? to you|you telepath|tells? (?:the )?(?:group|party)|group[- ]?say(?:s)?)\b|^\s*(?:\[\s*(?:tell|group|party|system|skynet)\b|(?:tell|group|party|system|skynet)\s*[:>\-]|\(\s*skynet\s*\))/iu;
  const PROMPT=/(?:>\s*$|:\s*$|^\s*[<>]|--\s*more\s*--|\b(?:press|hit)\s+(?:return|enter)\b|\(q\)uit|valid commands while paging|\b(?:enter your|what is your|your name|choose a name|continue\?)\b)/iu;
  const PUBLIC_TAG=/^\[\s*(gossip|chat|shouts?|hollers?|newbie|newcomer|grats?|gratz|auction|market|ssf|bonejack|bj)\s*\]\s+[^:\r\n]{1,80}:\s*\S/iu;
  const PUBLIC_QUOTE=/^(?:you|[^\s,:]{1,80})\s+(gossips?|shouts?|hollers?|congrat(?:s|ulate|ulates)|bonejacks?),\s*['"].+['"]\s*$/iu;
  const alias=v=>({chat:'gossip',gossips:'gossip',shouts:'shout',hollers:'holler',newcomer:'newbie',grat:'grats',gratz:'grats',congrats:'grats',congratulate:'grats',congratulates:'grats',market:'auction',bj:'bonejack',bonejacks:'bonejack'}[v]||v);
  function strictChannel(line){
    const tag=PUBLIC_TAG.exec(line),quote=tag?null:PUBLIC_QUOTE.exec(line);
    return tag||quote?alias((tag||quote)[1].toLowerCase()):'';
  }
  function decision(line,settings,mode,classify){
    if(!MODES.includes(mode)||mode==='off'||typeof line!=='string'||!line.trim())return {speak:true,reason:'Lens off or empty line.'};
    // Unknown/control-containing and oversized lines are never filtered.
    if(line.length>MAX_LINE||/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(line))return {speak:true,reason:'Unrecognized or oversized line.'};
    const text=line.trim(),lower=text.toLowerCase();
    if(PROTECTED.test(text)||PRIVATE.test(text)||PROMPT.test(text)||/^Reader summary:/iu.test(text))return {speak:true,reason:'Protected message or prompt.'};
    if(settings.keep.some(v=>lower.includes(v)))return {speak:true,reason:'Keep rule.'};
    const channel=settings.channels.length||text.startsWith('[')?strictChannel(text):'';
    // Unknown bracketed server messages stay audible. Public tags require a
    // recognizable sender and agreement with the client's canonical classifier.
    if(text.startsWith('[')&&!channel)return {speak:true,reason:'Unknown tagged message.'};
    const rule=settings.quiet.find(v=>lower.includes(v));
    const routine=mode==='combat'&&(MISS.test(text)||VERBOSE.test(text));
    const channelMatch=channel&&settings.channels.includes(channel);
    if(!rule&&!routine&&!channelMatch)return {speak:true,reason:'No quiet rule matched.'};
    const recognized=typeof classify==='function'?classify(text)?.channel:'';
    if(['tell','group','system','skynet'].includes(recognized))return {speak:true,reason:'Protected communication.'};
    if(text.startsWith('[')&&recognized!==channel)return {speak:true,reason:'Unverified tagged message.'};
    if(channelMatch&&recognized===channel)return {speak:false,reason:'Channel '+channel};
    if(channelMatch&&!rule&&!routine)return {speak:true,reason:'Unverified channel.'};
    if(rule)return {speak:false,reason:'Literal '+rule};
    if(routine&&!recognized)return {speak:false,reason:'Routine outgoing combat'};
    return {speak:true,reason:'Unverified message.'};
  }
  class ReaderLens {
    constructor(){this.mode='off';this.clear();}
    clear(){this.filtered=0;this.recent=[];}
    shouldSpeak(line,settings,classify){
      if(this.mode==='off')return true;
      const result=decision(line,settings,this.mode,classify);
      if(result.speak)return true;
      this.filtered=Math.min(Number.MAX_SAFE_INTEGER,this.filtered+1);
      const text=line.trim();
      if(this.recent.length>=MAX_RECENT)this.recent.shift();
      this.recent.push({text:text.slice(0,MAX_EXCERPT),truncated:text.length>MAX_EXCERPT,reason:result.reason});
      return false;
    }
  }
  const yes=(message,extra={})=>({ok:true,message,...extra});
  const no=message=>({ok:false,message});
  function planCommand(input,lens,args=[],prefix='#',classify){
    const settings=normalizeLensSettings(input),mode=lens?.mode||'off';
    const invalid=()=>no('Invalid Reader Lens command. Use '+prefix+'lens help.');
    if(!Array.isArray(args)||args.length>3||args.some(v=>typeof v!=='string'||v.length>256||/[\u0000-\u001f\u007f]/u.test(v)))return invalid();
    const [raw='status',a,b]=args,op=raw.toLowerCase();
    if(args.length<=1&&op==='status')return yes('Reader Lens '+mode+' in this tab. '+(lens?.filtered||0)+' lines withheld from automatic speech since last clear. '+settings.quiet.length+' quiet literals, '+settings.keep.length+' keep literals; quiet channels: '+(settings.channels.join(', ')||'none')+'. Terminal, review, explicit speech and safety are unchanged.');
    if(args.length===1&&op==='help')return yes([
      'Reader Lens controls automatic terminal speech only; off by default.',
      prefix+'lens combat: quiet recognized outgoing verbose hit and miss messages plus custom rules.',
      prefix+'lens on: custom rules only; '+prefix+'lens off: ordinary listening.',
      prefix+'lens quiet {literal}; '+prefix+'lens keep {literal}: add case-insensitive rules. Keep wins.',
      prefix+'lens remove {quiet|keep} {literal}',
      prefix+'lens channel {gossip|shout|holler|newbie|grats|auction|ssf|bonejack} {quiet|speak}',
      prefix+'lens list; '+prefix+'lens status; '+prefix+'lens preview {line}',
      prefix+'lens recent: last ten withheld excerpts; '+prefix+'lens clear confirm: clear this tab’s Lens counters.',
      prefix+'lens reset confirm: erase custom rules and channel choices.',
      'Private/group/system messages, recognized prompts, safety text, compact Reader summaries and unknown tagged messages stay audible within existing speech settings. Explicit literal rules can match unfamiliar text, so keep them narrow. No terminal or review filtering.'
    ].join('\n'));
    if(args.length===1&&MODES.includes(op))return yes('Reader Lens '+op+' in this tab. No previous speech replay.',{mode:op});
    if(args.length===1&&op==='list')return yes(['Quiet literals: '+(settings.quiet.join('; ')||'none')+'.','Keep literals: '+(settings.keep.join('; ')||'none')+'.','Quiet channels: '+(settings.channels.join(', ')||'none')+'.'].join('\n'));
    if(args.length===1&&op==='recent')return yes(lens?.recent?.length?['Last withheld speech excerpts (newest first):',...lens.recent.slice(-10).reverse().map(e=>e.reason+': '+e.text+(e.truncated?' [excerpt truncated]':''))].join('\n'):'No withheld speech in this tab.');
    if(args.length===2&&op==='preview'){
      const r=decision(a,settings,mode,classify);return yes((r.speak?'Would speak: ':'Would withhold: ')+r.reason+'. Subject to existing speech settings.');
    }
    if(args.length===2&&['quiet','keep'].includes(op)){
      const v=phrase(a);if(!v)return invalid();
      if(settings[op].includes(v))return yes('Rule already exists.');
      if(settings[op].length>=MAX_RULES)return no('Rule limit reached (24 per type).');
      settings[op].push(v);return yes('Added '+op+' literal: '+v+'.',{settings});
    }
    if(op==='remove'&&args.length===3&&['quiet','keep'].includes(a.toLowerCase())){
      const list=a.toLowerCase(),v=phrase(b),index=settings[list].indexOf(v);
      if(index<0)return no('Literal rule not found.');
      settings[list].splice(index,1);return yes('Removed '+list+' literal: '+v+'.',{settings});
    }
    if(op==='channel'&&args.length===3&&CHANNELS.includes(a.toLowerCase())&&['quiet','speak'].includes(b.toLowerCase())){
      const ch=a.toLowerCase();settings.channels=settings.channels.filter(c=>c!==ch);
      if(b.toLowerCase()==='quiet')settings.channels.push(ch);
      return yes('Channel '+ch+' '+b.toLowerCase()+' in enabled Lens tabs.',{settings:normalizeLensSettings(settings)});
    }
    if(args.length===2&&a.toLowerCase()==='confirm'){
      if(op==='clear')return yes('Current Lens counters and excerpts cleared.',{clear:true});
      if(op==='reset')return yes('Custom Lens rules and quiet channels reset in all tabs.',{settings:normalizeLensSettings()});
    }
    return invalid();
  }
  return Object.freeze({CHANNELS,MODES,MAX_RULES,MAX_RECENT,MAX_LINE,normalizeLensSettings,decision,ReaderLens,planCommand});
});
