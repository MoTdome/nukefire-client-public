'use strict';

// A deliberately content-free trace of client presentation decisions. No raw
// line, payload, channel name, user identifier, error string or hash is stored.
(function expose(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NukeFireAccessibilityFlightRecorder=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  const ROUTES=Object.freeze(['native-line','voice-line','voice-governor','announcement-voice','announcement-aria',
    'review-history','review-rapid','review-communication','communication-pair','semantic-packet','journal-speech',
    'journal-sound','journal-review','journal-terminal','spatial','speech-marker','speech-trigger']);
  const OUTCOMES=Object.freeze(['requested','queued','posted','stored','blocked','suppressed','deduped','unavailable','played','paired','selected','received','superseded','other']);
  const REASONS=Object.freeze(['none','native-transport','native-fallback','reader-lens','audio-lane','activity-profile',
    'priority','governor-backend','focus','muted','disabled','governor','backend','soundpack','cooldown','batch','duplicate-copy','duplicate-cue',
    'same-entry','distinct-entry-same-text','distinct-entry','first-entry','position-unavailable','secure','server-marker',
    'trigger-policy','speech-owner','no-cue-evaluation','empty','other']);
  const CATEGORIES=Object.freeze(['communication','combat','damage','navigation','loot','crafting','quest','safety','vitals','system','client','other']);
  const CAPACITY=256;
  const pick=(list,value,fallback)=>list.includes(value)?value:fallback;
  function journalReason(value){
    // Existing journal explanations are for the local user. Only a fixed
    // reason code crosses into the exportable trace, never the explanation.
    const s=String(value||'').slice(0,400).toLowerCase();
    if(!s)return 'none';
    if(s.includes('audio lane'))return 'audio-lane';
    if(s.includes('activity profile'))return 'activity-profile';
    if(s.includes('priority')||s.includes('safety'))return 'priority';
    if(s.includes('duplicate'))return 'duplicate-cue';
    if(s.includes('batch limit'))return 'batch';
    if(s.includes('cooldown'))return 'cooldown';
    if(s.includes('soundpack'))return 'soundpack';
    if(s.includes('muted'))return 'muted';
    if(s.includes('foreground')||s.includes('background')||s.includes('inactive'))return 'focus';
    if(s.includes('disabled')||s.includes(' is off'))return 'disabled';
    if(s.includes('unavailable')||s.includes('could not start'))return 'backend';
    return 'other';
  }
  class FlightRecorder {
    constructor(){this.enabled=false;this.generation=0;this.clear();}
    clear(){
      this.generation++;
      this.rows=new Array(CAPACITY);this.count=0;this.total=0;this.startedAt=null;this.counts={};
      this.lastReviewSeq=null;
    }
    reset(){this.enabled=false;this.clear();}
    start(){if(!this.enabled){this.clear();this.enabled=true;}}
    stop(){this.enabled=false;this.generation++;this.lastReviewSeq=null;}
    note(route,outcome,reason='none',category='other',units=1,now=Date.now()){
      if(!this.enabled||!ROUTES.includes(route))return;
      if(!Number.isFinite(now))now=Date.now();
      if(this.startedAt===null)this.startedAt=now;
      outcome=pick(OUTCOMES,outcome,'other');reason=pick(REASONS,reason,'other');category=pick(CATEGORIES,category,'other');
      units=Number.isSafeInteger(units)&&units>0?Math.min(units,100000):1;
      const seq=++this.total;
      const ms=Math.max(0,Math.min(86400000,Math.round(now-this.startedAt)));
      this.rows[(seq-1)%CAPACITY]={seq,ms,route,outcome,reason,category,units};
      this.count=Math.min(CAPACITY,this.count+1);
      const key=route+' '+outcome;
      this.counts[key]=(this.counts[key]||0)+units;
    }
    review(history,result){
      if(!this.enabled)return;
      // Compare only against the original retained entry on explicit review.
      // Retain only its globally unique numeric sequence, not text or a
      // content fingerprint. Category names remain
      // in the existing Reader History; never copy them into this recorder.
      const seq=Number(result?.seq);
      let reason='position-unavailable';
      if(Number.isSafeInteger(seq)&&seq>0){
        if(this.lastReviewSeq===null)reason='first-entry';
        else if(this.lastReviewSeq===seq)reason='same-entry';
        else {
          // Only compare within the currently selected category. The previous
          // sequence is globally unique; lookup is non-mutating.
          const previous=history?.bookmarkEntry?.(result.categoryId,this.lastReviewSeq,false);
          reason=previous&&previous.text===result.text?'distinct-entry-same-text':'distinct-entry';
        }
        this.lastReviewSeq=seq;
      }
      this.note('review-history','selected',reason);
    }
    snapshot(){
      const start=this.total-this.count;
      return Array.from({length:this.count},(_,i)=>({...this.rows[(start+i)%CAPACITY]}));
    }
    line(row){
      return '#'+row.seq+' +'+row.ms+'ms '+row.route+' '+row.outcome+
        (row.reason==='none'?'':' ('+row.reason+')')+(row.category==='other'?'':' '+row.category)+
        (row.units===1?'':' x'+row.units);
    }
    status(){
      return 'Flight Recorder '+(this.enabled?'on':'off')+' in this tab. '+this.total+' trace rows, '+this.count+' retained, '+(this.total-this.count)+' older rows expired. Metadata only; no game or chat text.';
    }
    recent(limit=8){
      const entries=this.snapshot().slice(-limit);
      return entries.length?['Recent presentation decisions:',...entries.map(row=>this.line(row))].join('\n'):'No recorded presentation decisions.';
    }
    why(){
      const row=this.snapshot().reverse().find(r=>['blocked','suppressed','deduped','unavailable','superseded'].includes(r.outcome)||['same-entry','distinct-entry-same-text'].includes(r.reason));
      return row?'Latest suppression or repeated review: '+this.line(row)+'.':'No recorded suppression or repeated review.';
    }
    report(setup=[]){
      return ['NukeFire Accessibility Flight Recorder — schema 1',this.status(),
        'Requests, queueing and playback attempts are not proof of what the player heard. Review identities are local; distinct entries may legitimately contain identical text.',
        ...setup,'Counts by route and outcome (includes expired rows; not unique gameplay events):',
        ...Object.entries(this.counts).sort().map(([k,n])=>k+': '+n),
        'Chronological retained rows:',...this.snapshot().map(row=>this.line(row))].join('\n');
    }
  }
  function plan(args=[],prefix='#'){
    const bad={ok:false,message:'Invalid Flight Recorder command. Use '+prefix+'flight help.'};
    if(!Array.isArray(args)||args.length>2||args.some(v=>typeof v!=='string'||v.length>32||/[\u0000-\u001f\u007f]/u.test(v)))return bad;
    const [op='status',arg]=args;
    const command=op.toLowerCase();
    if(command==='help'&&args.length===1)return {ok:true,action:'help',message:[
      prefix+'flight on: start an opt-in metadata-only trace in this tab.',
      prefix+'flight off: stop and retain the trace; '+prefix+'flight status: show counts.',
      prefix+'flight recent [1-12]: hear recent decisions; '+prefix+'flight why: latest suppression or repeated review.',
      prefix+'flight copy: copy a sanitized report to the clipboard; share it only if you choose.',
      prefix+'flight clear confirm: erase the trace. Secure input, character and connection changes stop and erase it.',
      'No game text, names, credentials, commands, hashes, paths, or soundpack identifiers are captured. Nothing is sent automatically. Requests are not proof of hearing.'
    ].join('\n')};
    if(['status','on','off','why','copy'].includes(command)&&args.length<=1)return {ok:true,action:command};
    if(command==='recent'&&(arg===undefined||/^(?:[1-9]|1[0-2])$/u.test(arg)))return {ok:true,action:command,limit:Number(arg)||8};
    if(command==='clear'&&arg?.toLowerCase()==='confirm')return {ok:true,action:'clear'};
    return bad;
  }
  return Object.freeze({ROUTES,OUTCOMES,REASONS,CATEGORIES,CAPACITY,FlightRecorder,journalReason,plan});
});
