const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
vm.runInThisContext(['catalog.js','references.js','engine.js','editing.js','example-layout.js','examples.js'].map(f=>fs.readFileSync('src/'+f,'utf8')).join('\n'));
const {physicalProgram,createSimulator}=require('../src/simulator');
let total=0;function test(name,fn){fn();total++;console.log('PASS '+name);}
test('all ten templates parse, compile and export the exact active block count',()=>{
 assert.equal(PLC_EXAMPLES.length,10);
 for(const e of PLC_EXAMPLES){const d=e.build(),p=parseProject(JSON.stringify(d.project)),result=compile(p);assert(!result.issues.some(i=>i.level==='error'),e.id);assert.equal(p.cycle,p.nodes.filter(n=>n.kind==='block').length);assert.equal(result.rows.find(r=>r.param==='5.145').value,p.cycle);assert(d.inputs.length&&d.outputs.length);assert(p.nodes.some(n=>n.kind==='comment'));for(const n of p.nodes.filter(isReference))assert(realReferenceSource(p,n,n.kind==='referenceSend'?n.values.input:n.pch));}
});
test('A6 · setpoint example executes through the production simulator',()=>{
 const data=buildPlcExample('setpoints'),sim=createSimulator(physicalProgram(data.project));
 assert.equal(sim.step({2:0}).currentPch[256].number,700);
 const selected=sim.step({2:1});
 assert.equal(selected.currentPch[256].number,400);
 assert.deepEqual(selected.executedSlots,[1,2]);
 assert.equal(selected.currentPch[data.outputs[0].pch].number,400);
 assert.deepEqual(selected.diagnostics,[]);
});
test('A6 · start/stop latches a start and resets on the interlock',()=>{
 const sim=createSimulator(physicalProgram(buildPlcExample('start_stop').project));
 const enabled=sim.step({1:1,2:0,3:1});
 assert.equal(enabled.currentPch[257].number,0);
 assert.equal(enabled.currentPch[259].number,1);
 assert.equal(sim.step({1:0}).currentPch[259].number,1);
 const blocked=sim.step({3:0});
 assert.equal(blocked.currentPch[257].number,1);
 assert.equal(blocked.currentPch[259].number,0);
 assert.equal(sim.step({3:1}).currentPch[259].number,0);
});
test('A6 · filling uses documented threshold equality and logic-only H',()=>{
 const data=buildPlcExample('fill');
 const sim=createSimulator(physicalProgram(data.project));
 const output=data.outputs[0].pch;
 assert.equal(sim.step({1:1,134:500}).currentPch[output].number,null);
 assert.equal(sim.step({134:199}).currentPch[output].number,1);
 assert.equal(sim.step({134:200}).currentPch[output].number,1);
 const upper=sim.step({134:800});
 assert.deepEqual(upper.currentPch[258],{number:null,logic:true});
 assert.equal(upper.currentPch[output].number,0);
 assert.equal(sim.step({134:500}).currentPch[output].number,0);
});
test('A6 · dry-run example counts virtual cycles after an explicit start state',()=>{
 const data=buildPlcExample('dry_run'),program=physicalProgram(data.project);
 const sim=createSimulator(program),output=data.outputs[0].pch;
 const threshold=program.slots.find(slot=>slot.code===12).values.C;
 const initial=sim.step({1:1,2:1,3:1});
 assert.equal(initial.currentPch[output].number,0);
 assert.equal(sim.step({2:0,3:0}).currentPch[output].number,0);
 for(let tick=2;tick<threshold-1;tick++)sim.step();
 assert.equal(sim.step().currentPch[output].number,0);
 const trip=sim.step();
 assert.equal(trip.currentPch[output].number,1);
 assert.equal(trip.endTick-initial.endTick,program.cycle*threshold);
});
test('temporal examples retain their declared configuration and report unsupported execution',()=>{
 for(const [id,slot,on,off] of [['motopot',7,50.4,50.4],['periodic',1,2000,3000]]){
  const data=buildPlcExample(id),gen=data.project.nodes.find(n=>n.code===34);
  const times=generatorIntervals(data.project.cycle,gen.values);
  assert(Math.abs(times.on-on)<1e-9);
  assert(Math.abs(times.off-off)<1e-9);
  const trace=createSimulator(physicalProgram(data.project)).step();
  assert(trace.diagnostics.some(d=>d.slot===slot&&d.code===34&&d.reason==='unsupported-function'));
  assert.equal(trace.currentPch[255+slot].number,null);
 }
});
console.log(total+' template checks passed.');
