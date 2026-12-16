'use strict';
// Compare the exact old copy + sanitizer path with the new single sanitizer.
// No competing client/test runner during measurement.
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {ConnectionManager}=require('../src/connection-manager');
const {buildMudletMsdpSnapshot}=require('../src/lua-data-bridge');
const c=new ConnectionManager();
const put=(packageName,body)=>c.gmcpStore.apply({packageName,body});
put('Char.Status',{name:'Test',class:'Cyborg',level:50,alignment:0,exp:100000});
put('Char.MaxStats',{str:25,int:25,wis:25,dex:25,con:25,hitroll:1200,damroll:10000});
put('Room.Info',{num:12345,name:'Test room',area:'Test',exits:{n:12346,s:12344}});
put('NukeFire.Affects',Array.from({length:30},(_,i)=>({name:'Affect '+i,duration:45-i,modifiers:[{type:'hp',value:i}]})));
put('NukeFire.Telemetry',{alignment:0,balance:12345,damcon_bps:6640,damcon:66,damcon_spell:10,dps:0,combo:['Bash','','Kick'],focus:{name:'Test',value:0},weight:{worn:100,carried:200,effective:250,penalty:-5},items:{count:20,penalty:0},class_remorts:50,material_silverdisc:25,position:'fighting'});
const packets=Array.from({length:512},(_,n)=>({hp:100000-n,mhp:100000,mana:20000-n,mmana:20000,move:5000,mmove:5000,opponent:{name:'target',hp:1000000-n*100,mhp:1000000}}));
const before=()=>buildMudletMsdpSnapshot(c.getMudletMsdpState());
const after=()=>c.getMudletMsdpSnapshot();
for(const packet of packets) {put('Char.Vitals',packet);assert.deepEqual(after(),before());}
function trial(fn, rounds) {
 const start=performance.now();let checksum=0;
 for(let i=0;i<rounds;i++) for(const body of packets){put('Char.Vitals',body);checksum+=fn().bytes;}
 return {ms:performance.now()-start,checksum};
}
trial(before,5);trial(after,5);
const b=[],a=[];
for(let i=0;i<7;i++){for(const [fn,arr] of i%2?[[after,a],[before,b]]:[[before,b],[after,a]])arr.push(trial(fn,20));}
assert.ok([...b,...a].every(x=>x.checksum===b[0].checksum));
const median=rows=>rows.map(x=>x.ms).sort((a,b)=>a-b)[3];
console.log(JSON.stringify({comparisons_per_trial:512*20,baseline:b,candidate:a,baseline_median_ms:median(b),candidate_median_ms:median(a),median_improvement_pct:100*(1-median(a)/median(b))},null,2));
