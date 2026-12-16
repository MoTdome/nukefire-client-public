'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ConnectionManager}=require('../src/connection-manager');
const {SessionManager}=require('../src/session-manager');
const {buildMudletMsdpSnapshot}=require('../src/lua-data-bridge');
test('direct detached MSDP projection matches former copy + sanitizer, and cannot mutate canonical store',()=>{
 const connection=new ConnectionManager();
 const native={FOCUS:{name:'test',value:'0'},REPORTABLE_VARIABLES:['DPS','COMBO']};
 for(const [packageName,body] of [
  ['Char.Vitals',{hp:0,mhp:100,mana:5,opponent:{name:'mob',hp:3}}],
  ['Char.Status',{name:'Tester',level:50}],['Char.MaxStats',{str:24}],
  ['Room.Info',{num:7,name:'Room',exits:{n:8}}],
  ['NukeFire.Affects',[{name:'sanctuary',duration:4}]],
  ['NukeFire.Telemetry',{damcon_bps:6640,dps:0,combo:['a','','c'],weight:{worn:5,carried:10,effective:13,penalty:0}}],
  ['NukeFire.Map.Local',{unused:Array.from({length:2000},(_,i)=>({i}))}],
  ['Char.Vitals',{hp:20,opponent:null}],
  ['NukeFire.Telemetry',{dps:100}],
  ['NukeFire.Telemetry',{damcon_bps:0,dps:0,combo:['a','','c'],weight:{effective:0}}]
 ]) {
  connection.gmcpStore.apply({packageName,body});
  assert.deepEqual(connection.getMudletMsdpSnapshot(native),buildMudletMsdpSnapshot(connection.getMudletMsdpState(),{nativeMsdp:native}));
 }
 const result=connection.getMudletMsdpSnapshot(native).snapshot;
 result.ROOM_EXITS.n=999;result.COMBO[0]='bad';result.FOCUS.name='changed';result.AFFECTS[0].name='bad';
 assert.equal(connection.gmcpStore.state.room.info.exits.n,8);
 assert.equal(connection.gmcpStore.state.telemetry.state.combo[0],'a');
 assert.equal(native.FOCUS.name,'test');
 assert.equal(connection.gmcpStore.state.affects.state[0].name,'sanctuary');
 const beforeReset=connection.getMudletMsdpSnapshot();
 assert.equal(beforeReset.snapshot.DAMCON_BPS,0);
 connection.gmcpStore.reset();
 assert.equal(connection.getMudletMsdpSnapshot().snapshot.DAMCON_BPS,undefined);
});
test('real session hot path uses single detached sanitizer and preserves changed-field events',()=>{
 const connection=new ConnectionManager(), events=[];
 connection.getMudletMsdpState=()=>{throw Error('redundant clone')};
 const manager={getGmcpState(){throw Error('full snapshot')},fireLuaEventHandlers(s,name,args){events.push([name,...args]);return 1}};
 const record={id:'main',connection};
 const emit=(packageName,body)=>{
  connection.gmcpStore.apply({packageName,body});
  SessionManager.prototype.syncLuaMudletMsdp.call(manager,record,packageName);
 };
 emit('NukeFire.Telemetry',{damcon_bps:6640,dps:0});
 assert.deepEqual(events.filter(e=>e[0]==='msdp.DPS'),[['msdp.DPS',0]]);
 events.length=0;
 emit('Char.Vitals',{hp:100});
 assert.deepEqual(events,[['msdp.HEALTH',100]]);
 events.length=0;
 emit('NukeFire.Telemetry',{damcon_bps:6640,dps:0});
 assert.deepEqual(events,[]);
 emit('NukeFire.Telemetry',{damcon_bps:6640,dps:20});
 assert.deepEqual(events,[['msdp.DPS',20]]);
});
