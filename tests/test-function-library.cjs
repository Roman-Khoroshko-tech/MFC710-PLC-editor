const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {FUNCTIONS,fn,fields,outputPorts,sharedOutputOwner,PLC_EVIDENCE}=require('../src/catalog.js');
const {evaluateFunction}=require('../src/function-evaluation.js');
const test=(name,run)=>{run();console.log('PASS '+name);};
const outs=(code,args)=>evaluateFunction(code,args);
const result=(code,args,value)=>assert.deepEqual(outs(code,args).outputs,{out:value});
const inputs=(A,B,C)=>({A,B,C});
const config=(B,C)=>({B,C});
const literalC=C=>({C});

test('every Appendix B code has a traced, typed definition and an evaluation classification',()=>{
 const expected=Array.from({length:50},(_,i)=>i).filter(code=>code!==44);
 assert.deepEqual(FUNCTIONS.map(f=>f.code),expected);
 assert.equal(new Set(FUNCTIONS.map(f=>f.id)).size,49);
 for(const f of FUNCTIONS){
  assert.deepEqual(f.sources.slice(0,3).map(s=>s.locale),['uk','en','pl']);
  assert(f.operands.every(p=>p.kind&&p.role));
  assert(f.outputPorts.every(p=>p.id&&p.signal));
  assert.equal(f.compatibility.requiresConfirmation,f.code>39);
  assert.equal(f.compatibility.firmware,null);
  assert(f.behavior.confidence==='documented'||f.behavior.gaps.length>0);
  if(f.behavior.evaluation==='unavailable')assert.equal(outs(f.code).status,'undetermined');
 }
 assert(FUNCTIONS.every(f=>!f.behavior.evidence.includes(PLC_EVIDENCE.experimental)));
 assert.equal(fn(44),undefined);
 assert.equal(outs(44).reason,'unknown-function');
 assert.equal(outs(null).status,'invalid');
});

test('reference matrix matches the machine-readable catalog',()=>{
 execFileSync(process.execPath,['scripts/update-function-reference.cjs','--check']);
});

test('operand encodings and units remain independent of identical raw numeric values',()=>{
 const f=code=>fields({kind:'block',code,slot:8});
 assert.deepEqual(f(34).map(p=>[p.key,p.param,p.kind,p.unit]),[
  ['A','6.30','pch',null],['B','6.31','time-coefficient','T'],['C','6.32','time-coefficient','T']
 ]);
 assert.deepEqual(f(33).map(p=>p.kind),['pch','pch','pch']);
 assert.deepEqual(f(45).map(p=>p.kind),['parameter-group','parameter-index']);
 assert.deepEqual(f(47).map(p=>p.kind),['device-address','register-address','pch']);
 assert.equal(f(46)[1].boundsEvidence,'editor');
 assert.equal(f(34)[1].min,undefined);
 assert.equal(f(34)[1].editorMin,-32000);
 assert.equal(f(40).find(p=>p.key==='D0').unit,'0.1 s');
});

test('slot and resource outputs use the documented addresses without moving a slot',()=>{
 const ports=(code,slot)=>outputPorts({kind:'block',code,slot}).map(({id,pch})=>[id,pch]);
 assert.deepEqual(ports(0,1),[['out',256]]);
 assert.deepEqual(ports(0,48),[['out',303]]);
 assert.deepEqual(ports(40,8),[['stateIndex',312],['out',263],['state1',304],['state2',305],['state3',306],
  ['state4',307],['state5',308],['state6',309],['state7',310],['state8',311]]);
 assert.deepEqual(ports(41,8),[['out',313]]);
 assert.deepEqual(ports(42,48),[['out',314]]);
 assert.deepEqual(ports(43,48),[['out',315]]);
 assert.deepEqual(ports(47,48),[]);
 assert.deepEqual(ports(49,8),[]);
 assert.equal(sharedOutputOwner(311).code,40);
 assert.equal(sharedOutputOwner(313).code,41);
 assert.equal(sharedOutputOwner(303),undefined);
 assert.equal(outputPorts({kind:'constant',resource:23})[0].pch,343);
});

const arithmeticCases=[
 [0,inputs(-25),{},-25,10],
 [1,inputs(10,-8,0),{},2],
 [1,inputs(32767,0,0),{},32767],
 [2,inputs(-21,2,3),{},-14],
 [2,inputs(0,2,3),{},0],
 [3,inputs(-5,8),{},-3],
 [4,inputs(-5,2),{},3],
 [5,inputs(1,-3,-10),{},8],
 [6,inputs(-20,-10,10),{},-10],
 [6,inputs(10,-10,10),{},10],
 [7,inputs(40),config(-10,10),10],
 [7,inputs(0),config(0,0),0],
 [8,inputs(-8),config(10),2],
 [9,inputs(-20,10,0),{},-20],
 [9,inputs(-20,10,-1),{},10],
 [10,inputs(-10,undefined,100),config(-9),100],
 [10,inputs(-9,undefined,100),config(-10),-9],
 [11,inputs(-5,2),literalC(-2),0],
 [12,inputs(10,10),literalC(1),0],
 [13,inputs(-14,-10),literalC(3),0],
 [15,inputs(500),config(-10,10),0],
 [15,inputs(1000),config(-10,10),10],
 [16,inputs(-19),config(-20,-10),100],
 [16,inputs(-10),config(-20,-10),1000]
];
for(const [index,[code,values,literals,value,cycleMs]] of arithmeticCases.entries()){
 test('documented value F'+code+' vector '+(index+1),()=>result(code,{inputs:values,config:literals,cycleMs},value));
}
for(const [code,expected] of [
 [18,[0,1,1,1,1,1,1,1]],[19,[0,0,0,0,0,0,0,1]],
 [20,[0,1,1,0]],[21,[1,0,0,0,0,0,0,0]],[22,[1,1,1,1,1,1,1,0]],
 [23,[1,0]],[31,[0,1,2,3,4,5,6,7]]
]){
 test('truth table F'+code+' includes negative nonzero signals',()=>{
  for(const [index,value] of expected.entries()){
   result(code,{inputs:inputs(index&1?-30000:0,index&2?19:0,index&4?-1:0)},value);
  }
 });
}

test('undocumented arithmetic, readout and threshold edge cases produce no output',()=>{
 const cases=[
  [0,{inputs:inputs(8),cycleMs:1},'copy-hold-time'],
  [1,{inputs:inputs(32767,1,0)},'arithmetic-width-or-rounding'],
  [2,{inputs:inputs(1,2,0)},'zero-divisor'],
  [2,{inputs:inputs(-5,1,2)},'arithmetic-width-or-rounding'],
  [2,{inputs:inputs(32767,2,2)},'arithmetic-width-or-rounding'],
  [3,{inputs:inputs(-32768,0)},'arithmetic-width-or-rounding'],
  [4,{inputs:inputs(-32768,0)},'arithmetic-width-or-rounding'],
  [6,{inputs:inputs(0,7,-7)},'reversed-limits'],
  [10,{inputs:inputs(-5,undefined,99),config:config(-5)},'threshold-equality'],
  [13,{inputs:inputs(1,1),config:literalC(-2)},'negative-tolerance'],
  [15,{inputs:inputs(1001),config:config(0,3)},'unsupported-scaling-domain'],
  [16,{inputs:inputs(0),config:config(2,2)},'zero-divisor']
 ];
 for(const [code,args,reason] of cases)assert.deepEqual(outs(code,args),{status:'undetermined',reason});
});

test('F11–F13 preserve a known logic H without inventing its numeric value',()=>{
 for(const [code,values,C] of [[11,inputs(5,3),1],[12,inputs(5,3),2],[13,inputs(-7,-10),3]]){
  assert.deepEqual(outs(code,{inputs:values,config:literalC(C)}),{
   status:'undetermined',reason:'numeric-high-level',logic:true});
 }
});

test('invalid requests do not coerce parameters or PCH signal values',()=>{
 assert.deepEqual(outs(9,{inputs:inputs(1,2,'0')}),{status:'invalid',reason:'operand-C'});
 assert.deepEqual(outs(34,{cycleMs:1}),{status:'undetermined',reason:'block-semantics'});
 assert.equal(outs(0,{cycleMs:-1}).reason,'cycle-duration');
 assert.equal(outs(45,{config:{A:7,B:1}}).reason,'operand-A');
});

test('hysteresis retains known output at both limits and drives low below the band',()=>{
 let call=outs(14,{inputs:inputs(11,13),config:literalC(1),state:{out:7}});
 assert.deepEqual(call,{status:'ok',outputs:{out:0},state:{out:0}});
 for(const a of [12,13,14]){
  call=outs(14,{inputs:inputs(a,13),config:literalC(1),state:{out:7}});
  assert.deepEqual(call,{status:'ok',outputs:{out:7},state:{out:7}});
 }
 const high=outs(14,{inputs:inputs(15,13),config:literalC(1)});
 assert.deepEqual(high,{status:'undetermined',reason:'numeric-high-level',logic:true,state:{out:null,logic:true}});
 assert.deepEqual(outs(14,{inputs:inputs(14,13),config:literalC(1),state:high.state}),high);
 assert.equal(outs(14,{inputs:inputs(14,13),config:literalC(1)}).reason,'initial-output');
});

test('F17 retentive value and RS reset priority work across invocations',()=>{
 const sampled=outs(17,{inputs:inputs(-1,-100)});
 assert.deepEqual(sampled.state,{out:-100});
 result(17,{inputs:inputs(0,15),state:Object.freeze(sampled.state)},-100);
 assert.equal(outs(17,{inputs:inputs(0,15)}).reason,'initial-output');
 const set=outs(24,{inputs:inputs(0,-1)});
 assert.deepEqual(set.state,{out:1});
 result(24,{inputs:inputs(0,0),state:set.state},1);
 result(24,{inputs:inputs(-1,-1),state:set.state},0);
 assert.equal(outs(24,{inputs:inputs(0,0)}).reason,'initial-output');
});

test('D captures data on a rising edge, holds on stable and falling clocks, and resets',()=>{
 let state={out:0,previousClock:false};
 for(const [data,clock,reset,value] of [[-1,1,0,1],[0,1,0,1],[0,0,0,1],[0,1,0,0],
  [-1,0,0,0],[-1,-5,0,1],[-1,1,2,0]]){
  const evaluated=outs(25,{inputs:inputs(data,clock,reset),state});
  assert.deepEqual(evaluated.outputs,{out:value});
  state=evaluated.state;
 }
 assert.equal(outs(25,{inputs:inputs(1,1,0)}).reason,'initial-clock');
 const reset=outs(25,{inputs:inputs(1,1,1)});
 assert.deepEqual(reset.outputs,{out:0});
 assert.equal(outs(25,{inputs:inputs(1,1,0),state:reset.state}).reason,'initial-clock');
});

test('A3 · F25 remembers an observed low CLK with unknown OUT and captures the next edge',()=>{
 const low=outs(25,{inputs:inputs(0,0,0),state:null});
 assert.deepEqual(low,{status:'undetermined',reason:'initial-output',state:{out:null,previousClock:false}});
 const edge=outs(25,{inputs:inputs(-8,1,0),state:low.state});
 assert.deepEqual(edge.outputs,{out:1});
 const reset=outs(25,{inputs:inputs(1,0,1),state:edge.state});
 assert.deepEqual(reset.state,{out:0,previousClock:false});
 assert.deepEqual(outs(25,{inputs:inputs(1,1,0),state:reset.state}).outputs,{out:1});
 assert.equal(outs(25,{inputs:inputs(0,1,0),state:null}).reason,'initial-clock');
});

test('F37 can cancel an already pending ON and leaves the deadline unresolved',()=>{
 const state={remainingCycles:3,out:0,previousOn:false,previousOff:false};
 const request={inputs:inputs(0,-1),config:{C:10},state,cycleMs:10};
 assert.deepEqual(outs(37,request),{status:'ok',outputs:{out:0},state:{
  remainingCycles:0,out:0,previousOn:false,previousOff:true}});
 assert.equal(outs(37,{...request,state:{...state,remainingCycles:1}}).reason,'on-delay-transition');
 assert.equal(outs(37,{...request,inputs:inputs(1,1)}).reason,'on-delay-transition');
});

test('disabled sequencer clears all physical and special outputs and prepares restart',()=>{
 const evaluated=outs(40,{inputs:{EN:0}});
 assert.deepEqual(evaluated.outputs,{stateIndex:0,out:0,state1:0,state2:0,state3:0,state4:0,
  state5:0,state6:0,state7:0,state8:0});
 assert.deepEqual(evaluated.state,{stateIndex:0,restart:true});
 assert.equal(outs(40,{inputs:{EN:1}}).reason,'sequencer-transition');
});

for(const code of [41,42]){
 test('MUX F'+code+' uses low selector bits and signed numeric data',()=>{
  result(code,{inputs:{EN:0},config:{DV:-32000}},-32000);
  result(code,{inputs:{EN:0},config:{DV:32000}},32000);
  const channels={I0:15,I1:-1,I2:-2,I3:-3,I4:-4,I5:-5,I6:-6,I7:70};
  for(const [selector,value] of [[0,15],[1,-1],[2,-2],[3,-3],[4,-4],[5,-5],[6,-6],[7,70],[8,15],[-1,70]]){
   result(code,{inputs:{...channels,EN:-1,SEL:selector}},value);
  }
  assert.equal(outs(code,{inputs:{EN:1,SEL:1}}).reason,'operand-I1');
  assert.equal(outs(code,{inputs:{EN:0},config:{DV:32001}}).reason,'operand-DV');
 });
}

test('curve interpolation uses documented segments and reports unknown extensions',()=>{
 const literals={X0:-20,Y0:40,X1:-10,Y1:20,X2:0,Y2:12,X3:10,Y3:2,X4:20,Y4:-28};
 const at=(X,adjustments)=>({config:{...literals,...adjustments},inputs:{X}});
 result(43,at(-20),40);
 result(43,at(-5),16);
 result(43,at(20),-28);
 assert.equal(outs(43,at(21)).reason,'curve-extrapolation');
 assert.equal(outs(43,at(-1,{X2:-10})).reason,'non-increasing-curve-points');
 assert.equal(outs(43,at(-1)).reason,'arithmetic-width-or-rounding');
});

test('virtual parameter values stay offline and missing data remains undetermined',()=>{
 const args={config:{A:2,B:5}};
 assert.equal(outs(45,args).reason,'virtual-parameter-value');
 result(45,{...args,context:{parameterOutputs:Object.freeze({'2.5':-50})}},-50);
 for(const code of [46,47,48,49])assert.equal(outs(code,args).reason,'external-semantics');
});
