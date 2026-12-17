'use strict';

// Interpret NukeFire's existing live compare/compare explain report. No
// client-side scoring formula, equip commands, stat predictions or polling.
(function expose(root, factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.NukeFireEquipmentComparison=api;
})(typeof window!=='undefined'?window:globalThis,function createEquipmentComparisonApi(){
  const MAX_LINES=256, MAX_LINE=2048, MAX_BYTES=128*1024, MAX_AGE=30000;
  const STAT_GROUPS=Object.freeze({
    offense:['damroll','hitroll','spellpower','bullet impact','melee power','major wound','true damage','fightspeed'],
    defense:['dodgeroll','damage reduction','arcane dampening','armor class','hit points'],
    sustain:['mana regen','mana','hit regen','move regen','move','gold','leech','hpr']
  });
  const rawLabels=new Set(Object.values(STAT_GROUPS).flat());
  const otherLabels=new Set(['weapon average damage','weapon hit dice','weapon damage dice','gun profile','armor value',
    'weapon enchant potential','special proc','sanctuary','protect good','protect evil','shapeshift','shadowform','ghost step',
    'special object bonus','damcon / grow shell','barkskin']);
  const directions=['looks like a toss-up with','looks better than','is markedly better than','is much better than',
    'is better than','is slightly better than','is either the same item or a toss-up with','is a toss-up with',
    'is slightly worse than','is worse than','is much worse than','is markedly worse than'];
  const clean=v=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,MAX_LINE):'';
  const integer=v=>/^[+-]?\d+$/u.test(v||'')&&Number.isSafeInteger(Number(v))&&Math.abs(Number(v))<=2147483648?Number(v):null;
  const fmt=n=>n.toLocaleString('en-US');
  const signed=n=>n>0?'+'+fmt(n):fmt(n);
  const verbal=n=>n>0?'increase '+fmt(n):n<0?'decrease '+fmt(-n):'unchanged';
  const header=line=>/^Compare: (.+)$/u.exec(clean(line));
  const matchLabel=line=>/^(.+) \[([^\[\]]+)\] - score (-?\d+)$/u.exec(line);
  const component=line=>/^(Candidate|Target) (sockets|ports|ink channels)\s*: (\d+) total, (\d+) filled, weighted score ([+-]\d+)$/u.exec(line);
  const emptyVerdict='You have an open matching slot for this item.';
  const ok=(message,extra={})=>({ok:true,message,...extra});
  const fail=message=>({ok:false,message});
  const section=()=>({rows:new Map(),complete:false,seen:false,invalid:false});
  function parseContributor(line,part) {
    const final=/^Final class score (-?\d+)$/u.exec(line);
    if(final) return {final:integer(final[1])};
    if(/^No class weight table found for your class\.$/u.test(line)) {part.invalid=true;return null;}
    const raw=/^((?:(?:module|ink|socket) )?[a-zA-Z /]+) ([+-]\d+) ([+-]\d+)$/u.exec(line);
    if(raw) {
      const name=raw[1].toLowerCase(), label=name.replace(/^(module|ink|socket) /u,'');
      const mod=integer(raw[2]), score=integer(raw[3]);
      if(rawLabels.has(label)&&mod!==null&&score!==null) {
        const old=part.rows.get(name)||{raw:0,score:0,label};
        part.rows.set(name,{raw:old.raw+mod,score:old.score+score,label});
        return null;
      }
    }
    const extra=/^([a-z /]+) ([+-]\d+)$/u.exec(line);
    if(extra&&otherLabels.has(extra[1])&&integer(extra[2])!==null) {
      const name=extra[1], old=part.rows.get(name);
      part.rows.set(name,{raw:null,score:(old?.score||0)+integer(extra[2]),label:name});
    }
    return null;
  }
  // The core labels are emitted in this order by do_compare. Do not use a
  // previous report when the latest header starts an incomplete report.
  function parseReport(lines) {
    const bounded=Array.isArray(lines)?lines.slice(0,MAX_LINES):[];
    const h=header(bounded[0]); if(!h) return null;
    const r={candidate:h[1],slots:'',score:null,open:null,matches:[],target:null,verdict:'',reasons:[],notes:[],components:[],
      candidateDetail:section(),targetDetail:section(),complete:false};
    let phase=0,part=null;
    for(const raw of bounded.slice(1)) {
      if(header(raw)) break;
      const line=clean(raw);
      if(!line) continue;
      let m;
      if(phase===0&&(m=/^Matching slots: (.+)$/u.exec(line))) {r.slots=m[1];phase=1;continue;}
      if(phase===1&&(m=/^Your class score: (-?\d+)$/u.exec(line))) {
        r.score=integer(m[1]); if(r.score===null) return null;phase=2;continue;
      }
      if(phase===2&&(m=/^Open slot: (YES|NO)$/u.exec(line))) {r.open=m[1]==='YES';phase=3;continue;}
      if((phase===2||phase===5)&&(m=component(line))) {
        const total=integer(m[3]),filled=integer(m[4]),score=integer(m[5]);
        if(total!==null&&filled!==null&&score!==null&&filled<=total&&total>=0&&filled>=0&&r.components.length<2)
          r.components.push({side:m[1],kind:m[2],total,filled,score});
        continue;
      }
      if(phase===3&&line==='Current matches:') {phase=4;continue;}
      if(phase===3&&line==='Current matches: (nothing equipped in a matching slot)') {phase=6;continue;}
      if(phase===4&&(m=matchLabel(line))) {
        const score=integer(m[3]);if(score!==null&&r.matches.length<64)r.matches.push({name:m[1],slot:m[2],score});continue;
      }
      if(phase===4&&(m=/^Best target: (.+) \[([^\[\]]+)\]$/u.exec(line))) {
        const found=r.matches.filter(v=>v.name===m[1]&&v.slot===m[2]);
        if(!found.length||found.some(v=>v.score!==found[0].score)) return null;
        r.target=found[0];phase=5;continue;
      }
      if((phase===5||phase===6)&&(m=/^Verdict: (.+)$/u.exec(line))) {
        const text=m[1];
        if(phase===6&&(!r.open||text!==emptyVerdict))return null;
        if(phase===5&&!directions.some(v=>text===r.candidate+' '+v+' '+r.target.name+'.'))return null;
        r.verdict=text;r.complete=true;phase=7;continue;
      }
      if(phase!==7) continue;
      if((m=/^Reason: ([+-]) (.+)$/u.exec(line))&&r.reasons.length<32) {r.reasons.push({sign:m[1],text:m[2]});continue;}
      if((m=/^Note: (.+)$/u.exec(line))&&r.notes.length<8) {r.notes.push(m[1]);continue;}
      if((m=/^(Candidate|Current target) score details: (.+)$/u.exec(line))) {
        const side=m[1]==='Candidate'?r.candidateDetail:r.targetDetail, expected=m[1]==='Candidate'?r.candidate:r.target?.name;
        if(!expected||m[2]!==expected||side.seen) {part=null;continue;}
        side.seen=true;part=side;continue;
      }
      if(part) {
        const parsed=parseContributor(line,part);
        if(parsed) {
          part.complete=!part.invalid&&parsed.final===(part===r.candidateDetail?r.score:r.target?.score);
          part=null;
        }
      }
    }
    return r.complete?r:null;
  }

  function retainedReport(entries,after=0) {
    // Snapshot is bounded by Reader History; only inspect on an explicit
    // request. Never use client-generated comparison summaries as headers.
    const lines=(entries||[]).filter(e=>e.seq>after&&e.source==='terminal');
    let i=lines.length-1;
    while(i>=0&&!header(lines[i].text))i--;
    if(i<0)return null;
    return parseReport(lines.slice(i,i+MAX_LINES).map(e=>e.text));
  }

  class ComparisonCapture {
    constructor(){this.reset();}
    reset(){this.pending=false;this.lines=[];this.carry='';this.bytes=0;this.started=0;this.last=null;this.status='No captured comparison.';this.identity='';this.source='captured server report';}
    start(now=Date.now(),identity=''){
      this.pending=true;this.lines=[];this.carry='';this.bytes=0;this.started=now;this.identity=identity;this.last=null;this.source='captured server report';this.status='Waiting for the requested compare explain report.';
    }
    cancel(message='Comparison capture cancelled.'){this.pending=false;this.lines=[];this.carry='';this.status=message;}
    expire(now=Date.now()){if(this.pending&&now-this.started>MAX_AGE)this.cancel('Comparison report did not complete within 30 seconds. Try again.');}
    push(chunk,now=Date.now()){
      this.expire(now);if(!this.pending||typeof chunk!=='string')return;
      this.bytes+=chunk.length;
      if(this.bytes>MAX_BYTES){this.cancel('Comparison response exceeded the capture limit.');return;}
      const source=this.carry+chunk.replaceAll('\r','');
      const lines=source.split('\n');this.carry=lines.pop()||'';
      if(this.carry.length>MAX_LINE){this.cancel('Comparison response line exceeded the capture limit.');return;}
      for(const line of lines){
        if(line.length>MAX_LINE){this.cancel('Comparison response line exceeded the capture limit.');return;}
        if(header(line))this.lines=[line];
        else if(this.lines.length)this.lines.push(line);
        else if(/^(You do not seem to be carrying that\.|There is no open shop item #\d+ here\. Try list first\.|.+ is not suitable for compare\.|You cannot meaningfully compare .+\.|Unknown compare slot '.+'\.|.+ cannot be compared to the .+ slot\.)$/u.test(clean(line))){
          this.cancel('Server comparison failed: '+clean(line));return;
        }
        if(this.lines.length>MAX_LINES){this.cancel('Comparison response exceeded the capture line limit.');return;}
        if(/^Final class score -?\d+$/u.test(clean(line))){
          const report=parseReport(this.lines);
          if(report&&report.candidateDetail.complete&&(!report.target||report.targetDetail.complete)){
            this.finish(report);return;
          }
        }
      }
    }
    finish(report){this.last=report;this.source='captured server report';this.cancel('Last captured comparison ready.');}
    boundary(now=Date.now()){
      this.expire(now);if(!this.pending)return;
      // An unrelated prompt before the header isn't a comparison result.
      if(!this.lines.length){this.carry='';return;}
      const report=parseReport(this.lines);
      if(report)this.finish(report);
      else this.cancel('The latest comparison was incomplete. Run compare explain again.');
    }
  }

  function reportRows(report,mode,filter='all') {
    const c=report.candidateDetail,t=report.targetDetail;
    if(!c.complete||(report.target&&!t.complete))return ['Complete weighted breakdown unavailable. Ask the server for compare explain. Missing values are not zero.'];
    const rows=[];
    for(const name of new Set([...c.rows.keys(),...t.rows.keys()])){
      const a=c.rows.get(name),b=t.rows.get(name),label=a?.label||b?.label;
      if(filter!=='all'&&!STAT_GROUPS[filter]?.includes(label))continue;
      const x=mode==='stats'?a?.raw:a?.score,y=mode==='stats'?b?.raw:b?.score;
      if(x==null&&y==null)continue;
      const compared=x!=null&&y!=null;
      rows.push({name,x,y,compared,delta:compared?x-y:null});
    }
    rows.sort((a,b)=>Number(b.compared)-Number(a.compared)||a.name.localeCompare(b.name));
    return rows.length?rows.map(r=>r.name+': candidate '+(r.x==null?'unreported':signed(r.x))+'; '+(report.target?'current '+(r.y==null?'unreported':signed(r.y)):'no equipped target')+(r.compared?'; '+verbal(r.delta):'')+'.'):['No reported values for this selection.'];
  }
  function notableMatchedChanges(report) {
    if(!report.target||!report.candidateDetail.complete||!report.targetDetail.complete)return [];
    let increase=null,decrease=null;
    for(const [name,a] of report.candidateDetail.rows){
      const b=report.targetDetail.rows.get(name);
      if(!b||a.raw==null||b.raw==null)continue;
      const delta=a.score-b.score, change={name,delta,raw:a.raw-b.raw};
      if(delta>0&&(!increase||delta>increase.delta))increase=change;
      if(delta<0&&(!decrease||delta<decrease.delta))decrease=change;
    }
    return [increase,decrease].filter(Boolean).map(change=>'Matched '+change.name+': '+verbal(change.delta)+' weighted score points; raw modifier '+verbal(change.raw)+'.');
  }
  function formatReport(report,mode='summary',filter='all',source='captured server report',prefix='#'){
    const intro='Equipment comparison — '+report.candidate+' ('+source+'; not a live refresh).';
    if(mode==='stats'||mode==='score'){
      return [intro,mode==='stats'?'Reported raw modifiers (base and components separate). Only compare explicitly reported values; unweighted stats may be absent. Lower armor class and fightspeed can be beneficial.':'Weighted class-score contributions, not raw stat values or predicted DPS. Missing contributions are unreported.',
        ...reportRows(report,mode,filter)].join('\n');
    }
    const slots=['Matching slots: '+report.slots+'. Open slot: '+(report.open?'yes':'no')+'.',
      ...(report.matches.length?report.matches.map(m=>m.slot+': '+m.name+', class score '+fmt(m.score)+'.'):['No equipped matching item.']),
      ...(report.target?['Server-selected replacement target: '+report.target.name+', '+report.target.slot+'.']:[])];
    if(mode==='slots')return [intro,...slots].join('\n');
    const extras=[...report.reasons.map(r=>(r.sign==='+'?'Candidate advantage: ':'Current advantage: ')+r.text+'.'),...report.notes,
      ...report.components.map(c=>c.side+' '+c.kind+': '+c.filled+' of '+c.total+' filled; weighted score '+signed(c.score)+'.')];
    if(mode==='extras')return [intro,...(extras.length?extras:['No special edges or component details reported.'])].join('\n');
    return [intro,'Server verdict: '+report.verdict,'Candidate class score '+fmt(report.score)+
      (report.target?'; current target '+fmt(report.target.score)+'; '+verbal(report.score-report.target.score)+' score points.':'.'),
      ...(report.target?['Replacement target: '+report.target.name+', '+report.target.slot+'.']:[]),slots[0],
      ...notableMatchedChanges(report),...extras.slice(0,4),...(extras.length>4?['More differences in '+prefix+'compare extras.']:[]),
      'A weighted score is not proof of wear eligibility, set bonuses or final combat performance. Use '+prefix+'compare stats for reported modifiers.'].join('\n');
  }

  function foundlistReport(snapshot,filter='all',page=1,roomZone){
    if(!snapshot)return fail('No Foundlist report available. Run the game command foundlist first.');
    if(Number.isFinite(roomZone)&&roomZone>0&&roomZone!==snapshot.zone.vnum)return fail('The last Foundlist report belongs to another zone. Run foundlist again.');
    const inFilter=item=>filter==='all'||(filter==='unusable'?['cannot-wear','needs-remorts','not-comparable'].includes(item.verdict):item.verdict===filter);
    const items=snapshot.items.filter(inFilter), pages=Math.max(1,Math.ceil(items.length/10));
    if(page>pages)return fail('Foundlist page unavailable. '+pages+' page'+(pages===1?'':'s')+' in this selection.');
    return ok(['Foundlist — last reported for '+snapshot.zone.name+'. '+items.length+' returned matching items; page '+page+' of '+pages+'.',
      ...(snapshot.summary.truncated?['Server result was truncated; this is not a complete inventory of the zone.']:[]),
      ...items.slice((page-1)*10,page*10).map(i=>i.name+', item '+i.vnum+', '+i.verdict.replaceAll('-',' ')+(i.minRemorts>0?', minimum remorts '+fmt(i.minRemorts):'')+'.'),
      ...(!items.length?['No returned items match this filter.']:[]),'Prototype-based server verdicts; confirm live items with compare explain.'].join('\n'));
  }
  function planCommand(args=[],prefix='#'){
    const invalid=()=>fail('Invalid comparison command. Use '+prefix+'compare help.');
    if(!Array.isArray(args)||args.length>3||args.some(v=>typeof v!=='string'||v.length>256||/[\u0000-\u001f\u007f]/u.test(v)))return invalid();
    const [raw='summary',a,b]=args, op=raw.toLowerCase(), f=(a||'all').toLowerCase();
    if(op==='help'&&args.length<=1)return ok([
      'Equipment comparison. Reads NukeFire’s own class-aware compare explain report.',
      prefix+'compare item {carried item keywords}; '+prefix+'compare shop {number} [slot]: request one normal game comparison.',
      prefix+'compare or '+prefix+'compare summary: concise last captured comparison.',
      prefix+'compare stats [all|offense|defense|sustain]: reported raw modifiers.',
      prefix+'compare score [all|offense|defense|sustain]: weighted contributions.',
      prefix+'compare slots; '+prefix+'compare extras: matching slots and special/augmentation differences.',
      prefix+'compare review: analyze latest retained game compare output (display text may have substitutions).',
      prefix+'compare found [all|upgrade|tossup|downgrade|unusable] [page]: last server Foundlist.',
      prefix+'compare clear confirm: clear the captured comparison and its review category.',
      'Requests never equip, buy or replace anything. Use summary or stats after the server report arrives. No automatic narration or polling.'
    ].join('\n'));
    if(op==='item'&&args.length===2&&/^[A-Za-z0-9][A-Za-z0-9 ._'-]{0,119}$/u.test(a))return ok('',{request:'compare explain '+a,action:'request'});
    if(op==='shop'&&(args.length===2||args.length===3)&&/^[1-9]\d{0,5}$/u.test(a)&&(!b||/^[A-Za-z][A-Za-z0-9_-]{0,31}$/u.test(b)))return ok('',{request:'compare explain shop '+a+(b?' '+b:''),action:'request'});
    if(['summary','slots','extras','review'].includes(op)&&args.length<=1)return ok('',{action:op});
    if(['stats','score'].includes(op)&&args.length<=2&&(f==='all'||Object.hasOwn(STAT_GROUPS,f)))return ok('',{action:op,filter:f});
    if(op==='found'&&args.length<=3&&['all','upgrade','tossup','downgrade','unusable'].includes(f)&&(!b||/^[1-7]$/u.test(b)))return ok('',{action:op,filter:f,page:Number(b||1)});
    if(op==='clear'&&args.length===2&&a.toLowerCase()==='confirm')return ok('',{action:'clear'});
    return invalid();
  }
  return Object.freeze({MAX_LINES,MAX_LINE,MAX_BYTES,MAX_AGE,ComparisonCapture,parseReport,retainedReport,formatReport,foundlistReport,planCommand});
});
