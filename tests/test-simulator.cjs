const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createSimulator,physicalProgram,isVirtualPch,SCAN_POLICY,SIMULATED_FUNCTIONS,SIMULATION_FUNCTION_SUPPORT,
 SIMULATION_QUANTUM_MS}=require('../src/simulator');
vm.runInThisContext(['catalog','references','engine'].map(name=>fs.readFileSync('src/'+name+'.js','utf8')).join('\n'));
const block=(slot,code,values)=>({kind:'block',id:'bl'+slot,slot,code,values,x:slot*90,y:20});
const image=(cycle,slots,enabled=1,constants={})=>({enabled,cycle,slots,constants});
const run=(program,options)=>createSimulator(program,options);
const num=(trace,pch)=>trace.currentPch[pch]?.number;
const test=(name,check)=>{check();console.log('PASS '+name);};

test('seeded forward, backward and self feedback reads the specified scan image',()=>{
 const initialPch={256:0,257:0};
 const program=image(2,[block(2,31,{A:256,B:257,C:0}),block(1,23,{A:257})]);
 const sim=run(program,{initialPch});
 const results=Array.from({length:4},()=>sim.step());
 assert.deepEqual(results.map(t=>[num(t,256),num(t,257)]),[[1,1],[0,2],[0,2],[0,2]]);
 assert.deepEqual(results[0].reads.map(r=>[r.slot,r.pch,r.source,r.value.number]),
  [[1,257,'previous',0],[2,256,'current',1],[2,257,'previous',0],[2,0,'current',0]]);
 assert.deepEqual(results[0].writes.map(w=>[w.slot,w.pch,w.operation]),[[1,256,'write'],[2,257,'write']]);
 assert.deepEqual(results[0].states,{1:null,2:null});
 assert.deepEqual(results[0].policy,SCAN_POLICY);
 assert.equal(SCAN_POLICY.evidence,'unverified');
 assert.deepEqual(results.map(t=>[t.startTick,t.endTick]),[[0,2],[2,4],[4,6],[6,8]]);
 const repeat=run(program,{initialPch});
 assert.deepEqual(Array.from({length:4},()=>repeat.step()),results);
 const unseeded=run(program).step();
 assert.equal(num(unseeded,257),null);
 assert(unseeded.diagnostics.some(d=>d.reason==='unknown-signal'&&d.pch===257));
});

test('5.145 = 1, 48 and 50 applies slot bounds and integer quanta',()=>{
 assert.equal(SIMULATION_QUANTUM_MS,0.2);
 const slots=Array.from({length:48},(_,i)=>block(i+1,23,{A:0}));
 for(const [cycle,count] of [[1,1],[48,48],[50,48]]){
  const sim=run(image(cycle,slots));
  const first=sim.step(),second=sim.step();
  assert.deepEqual(first.executedSlots,Array.from({length:count},(_,i)=>i+1));
  assert.equal(first.endTick,cycle);
  assert.equal(second.endTick,2*cycle);
  assert.equal(num(first,303),count===48?1:undefined);
  assert.deepEqual(first.diagnostics,[]);
 }
});

test('5.144 = 0 preserves startup outputs, samples virtual inputs and skips slots',()=>{
 const sim=run(image(1,[block(1,23,{A:1})],0),{initialPch:{256:-5}});
 const trace=sim.step({1:1});
 assert.deepEqual(trace.executedSlots,[]);
 assert.deepEqual(trace.reads,[]);
 assert.deepEqual(trace.writes.map(w=>w.operation),['sample']);
 assert.equal(num(trace,256),-5);
 assert.equal(trace.previousPch[1],undefined);
 assert.equal(num(trace,1),1);
 assert.equal(sim.step().previousPch[1].number,1);
 assert.equal(trace.endTick,1);
});

test('incomplete slots, missing operands, unknown PCH and unsupported functions stay diagnosable',()=>{
 const program=image(6,[block(2,23,{A:256}),block(3,19,{A:512,B:0}),block(4,34,{A:7,B:2,C:2}),
  block(5,71,{}),block(6,23,{A:'7'})]);
 const trace=run(program,{initialPch:{256:1,259:1}}).step();
 assert.deepEqual(trace.executedSlots,[2,3,6]);
 assert.equal(num(trace,256),null);
 assert.equal(num(trace,257),null);
 assert.equal(num(trace,258),0);
 assert.equal(num(trace,259),null);
 assert.equal(num(trace,260),null);
 assert.equal(num(trace,261),null);
 assert.deepEqual([...new Set(trace.diagnostics.map(d=>d.reason))].sort(),
  ['missing-active-slot','missing-operand','unknown-function','unknown-output','unknown-pch','unknown-signal','unsupported-function']);
 assert.deepEqual(trace.writes.filter(w=>w.operation==='invalidate').map(w=>w.pch),[256,259,260]);
 assert.deepEqual(trace.reads.find(r=>r.slot===4),{
  slot:4,key:'A',pch:7,source:'current',value:{number:null,logic:true},evaluated:false});
 assert.throws(()=>run(image(1,[block(1,23,{}),block(1,23,{})])),/duplicate/i);
 const missingSettings=run(image(null,[],null)).step();
 assert.deepEqual(missingSettings.diagnostics.map(d=>d.reason),['invalid-cycle','unknown-enable']);
 assert.equal(missingSettings.endTick,0);
});

test('whole and partially known values propagate without substituting unknown readings',()=>{
 const slots=[block(1,31,{A:7,B:1,C:0}),block(2,23,{A:256}),block(3,9,{A:320,B:321,C:3}),
  block(4,9,{A:7,B:147,C:0}),block(5,20,{A:2,B:2}),block(6,9,{A:3,B:0,C:3})];
 const sim=run(image(6,slots,1,{320:11,321:-11}));
 const partial=sim.step();
 assert.deepEqual(partial.currentPch[256],{number:null,logic:true});
 assert.equal(num(partial,257),0);
 assert.deepEqual(partial.currentPch[258],{number:null,logic:true});
 assert.deepEqual(partial.currentPch[259],{number:null,logic:true});
 assert.equal(num(partial,260),0);
 assert.equal(num(partial,261),0);
 assert.deepEqual(partial.currentPch[127],{number:null,logic:true});
 assert.equal(num(partial,60),0);
 assert.equal(num(sim.step({1:{number:null,logic:true},3:0}),256),3);
 assert.equal(num(sim.step(),258),11);
 assert.equal(num(sim.step({3:-1}),258),-11);
 assert.throws(()=>sim.step({127:0}),/virtual environment/);
 assert.throws(()=>sim.step({256:0}),/virtual environment/);
 assert.throws(()=>run(image(1,[],1,{320:32001})),/constant/);
});

test('F9, F18–F23 and F31 produce independent known reference outputs',()=>{
 const vectors=[
  [9,{A:1,B:2,C:0},-8],[9,{A:1,B:2,C:7},3],
  [18,{A:0,B:1,C:0},1],[19,{A:1,B:7,C:0},0],[20,{A:1,B:2},0],
  [21,{A:0,B:0,C:0},1],[22,{A:1,B:7,C:2},0],[23,{A:0},1],[31,{A:2,B:0,C:1},5]
 ];
 assert.deepEqual([...new Set(vectors.map(v=>v[0]))],
  SIMULATED_FUNCTIONS.filter(code=>SIMULATION_FUNCTION_SUPPORT[code]==='documented'));
 for(const [code,values,expected] of vectors){
  assert.equal(num(run(image(1,[block(1,code,values)])).step({1:-8,2:3}),256),expected);
 }
});

test('bounded arithmetic uses configured operands and never coerces partial numbers',()=>{
 const vectors=[
  [1,{A:134,B:135,C:136},[10,-8,0],2],
  [2,{A:134,B:135,C:136},[-21,2,3],-14],
  [3,{A:134,B:135},[-5,8],-3],
  [4,{A:134,B:135},[-5,2],3],
  [5,{A:134,B:135,C:136},[1,-3,-10],8],
  [6,{A:134,B:135,C:136},[-20,-10,10],-10],
  [7,{A:134,B:-10,C:10},[40],10],
  [8,{A:134,B:10},[-8],2],
  [10,{A:134,B:-9,C:135},[-10,100],100],
  [15,{A:134,B:-10,C:10},[500],0],
  [16,{A:134,B:-20,C:-10},[-19],100]
 ];
 for(const [code,values,analog,expected] of vectors){
  const input=Object.fromEntries(analog.map((value,index)=>[134+index,value]));
  const trace=run(image(1,[block(1,code,values)])).step(input);
  assert.equal(num(trace,256),expected,'F'+code);
  assert.equal(SIMULATION_FUNCTION_SUPPORT[code],'bounded');
 }
 const scaled=run(image(1,[block(1,16,{A:134,B:200,C:800})])).step({134:500});
 assert.equal(num(scaled,256),null);
 assert(scaled.diagnostics.some(d=>d.reason==='arithmetic-width-or-rounding'));
 const zeroDivisor=run(image(1,[block(1,2,{A:134,B:135,C:0})])).step({134:-20,135:2});
 assert(zeroDivisor.diagnostics.some(d=>d.reason==='zero-divisor'));
});

test('F0 is evaluated only when its documented 10 ms hold matches the scan',()=>{
 const blocks=[block(1,0,{A:134})];
 assert(run(image(1,blocks)).step({134:100}).diagnostics.some(d=>d.reason==='copy-hold-time'));
 const sim=run(image(50,blocks));
 assert.equal(num(sim.step({134:100}),256),100);
 assert.equal(num(sim.step({134:-15}),256),-15);
});

test('F14 and F17 retain partial H and keep numeric consumers unknown',()=>{
 const slots=[block(1,14,{A:134,B:0,C:10}),block(2,17,{A:1,B:256}),block(3,23,{A:257}),block(4,8,{A:257,B:2})];
 const sim=run(image(4,slots));
 const first=sim.step({134:11,1:1});
 assert.deepEqual(first.states,{1:{out:null,logic:true},2:{out:null,logic:true},3:null,4:null});
 assert.equal(num(first,258),0);
 assert.equal(num(first,259),null);
 const boundary=sim.step({134:10,1:0});
 assert.deepEqual(boundary.currentPch[256],{number:null,logic:true});
 assert.deepEqual(sim.step({134:-11}).currentPch[257],{number:null,logic:true});
 const low=sim.step({1:1});
 assert.equal(num(low,257),0);
 assert.equal(num(low,259),2);
});

test('F25 preserves a confirmed CLK with unknown data and recovers at a subsequent edge',()=>{
 const sim=run(image(1,[block(1,25,{A:1,B:2,C:3})]));
 assert.deepEqual(sim.step({2:0,3:0}).states[1],{out:null,previousClock:false});
 assert.deepEqual(sim.step({2:1}).states[1],{out:null,previousClock:true});
 assert.equal(num(sim.step({1:1}),256),null);
 assert.deepEqual(sim.step({2:0}).states[1],{out:null,previousClock:false});
 assert.equal(num(sim.step({2:1}),256),1);
 assert.deepEqual(sim.step({3:1}).states[1],{out:0,previousClock:null});
 assert(sim.step({3:0}).diagnostics.some(d=>d.reason==='initial-clock'));
});

test('virtual environment accepts source PCH but cannot overwrite block outputs or fixed values',()=>{
 for(const pch of [1,6,30,133,134,136,193,384])assert(isVirtualPch(pch));
 for(const pch of [0,7,60,126,127,147,255,256,303,304,313,315,320,343,512])assert(!isVirtualPch(pch));
 const program=image(1,[block(1,41,{EN:7,SEL:1,I0:134})]);
 assert.throws(()=>run(program,{initialPch:{313:100}}),/virtual environment/);
 assert.throws(()=>run(program).step({313:100}),/virtual environment/);
 const trace=run(program,{initialPch:{256:100}}).step({134:500});
 assert.deepEqual(trace.currentPch[313],{number:null,logic:null});
 assert.deepEqual(trace.currentPch[256],{number:null,logic:null});
 assert.equal(SIMULATION_FUNCTION_SUPPORT[41],'unsupported');
});

test('project, baseline and Δ PLC stay unchanged across scans and presentation edits',()=>{
 const project=decodeSnapshot({schema:SNAPSHOT_SCHEMA,device:{model:'MFC710',firmware:null},
  parameters:{'5.144':1,'5.145':2,'6.1':23,'6.2':257,'6.5':31,'6.6':256,'6.7':257,'6.8':0}});
 project.nodes.find(n=>n.slot===2).values.C=7;
 const before=structuredClone(project),diff=compareParameters(project);
 const graphical=structuredClone(project);
 graphical.nodes.reverse();
 for(const node of graphical.nodes){node.x+=999;node.label='Graphic';node.note='fixture';delete node.links;}
 const options={initialPch:{256:0,257:0}};
 const original=run(physicalProgram(project),options),edited=run(physicalProgram(graphical),options);
 const t1=original.step();assert.deepEqual(t1,edited.step());
 t1.currentPch[256].number=15;
 assert.deepEqual(original.step(),edited.step());
 assert.deepEqual(project,before);
 assert.deepEqual(compareParameters(project),diff);
 assert.equal(diff.changes.length,1);
});
