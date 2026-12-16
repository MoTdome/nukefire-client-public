'use strict';
// Compare exact output and run sequential trials with no competing test runner.
// node scripts/benchmark-msdp-diff.js /path/to/baseline/src/lua-data-bridge.js
const assert = require('node:assert/strict');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const candidate = require('../src/lua-data-bridge').diffMudletMsdp;
const baseline = require(path.resolve(process.argv[2])).diffMudletMsdp;
const pairs = Array.from({length: 512}, (_, n) => {
  const a = { HEALTH: 100000-n, HEALTH_MAX: 100000, MANA: 1000-n, MANA_MAX: 1000,
    MOVEMENT: 99, OPPONENT_NAME: 'target', OPPONENT_HEALTH: 50000-n*50, OPPONENT_HEALTH_MAX: 50000,
    LEVEL: 50, CHARACTER_NAME: 'Test', CLASS: 'Test class', ALIGNMENT: 0, ROOM_NAME: 'Test room',
    ROOM_VNUM: 123, ROOM_EXITS: { n: 124, s: 122 }, AFFECTS: [{name:'Affect',duration:12}],
    DAMAGE_REDUCTION: 700, DPS: 0, COMBO:['Bash','','Kick'] };
  return [a, {...a, HEALTH:a.HEALTH-100, MANA:a.MANA-3, OPPONENT_HEALTH:a.OPPONENT_HEALTH-20,
    DPS:n%2?0:900, ROOM_EXITS:{...a.ROOM_EXITS}, AFFECTS:[{...a.AFFECTS[0]}], COMBO:[...a.COMBO]}];
});
for (const [a,b] of pairs) assert.deepEqual(candidate(a,b),baseline(a,b));
for (const a of [undefined,null,NaN,Infinity,0,-0,'0',true,false,[],[0],{x:0}])
  for (const b of [undefined,null,NaN,Infinity,0,-0,'0',true,false,[],[0],{x:0}])
    assert.deepEqual(candidate({x:a},{x:b}),baseline({x:a},{x:b}));
function trial(fn, rounds) {
  const start=performance.now(); let count=0;
  for(let i=0;i<rounds;i++) for(const [a,b] of pairs) count += fn(a,b).length;
  return {ms:performance.now()-start,count};
}
trial(baseline,80);trial(candidate,80);
const base=[], next=[];
for(let i=0;i<7;i++) {
  const order=i%2?[[candidate,next],[baseline,base]]:[[baseline,base],[candidate,next]];
  for(const [fn,result] of order) result.push(trial(fn,200));
}
assert.equal(base[0].count,next[0].count);
const median = a => a.map(x=>x.ms).sort((a,b)=>a-b)[Math.floor(a.length/2)];
console.log(JSON.stringify({pairs:pairs.length, comparisons_per_trial:512*200, baseline:base, candidate:next,
 baseline_median_ms:median(base), candidate_median_ms:median(next), median_improvement_pct:100*(1-median(next)/median(base))},null,2));
