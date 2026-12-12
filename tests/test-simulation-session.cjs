const assert=require('node:assert/strict');
const {createSimulator}=require('../src/simulator');
const {
 createSimulationSession,simulationHistoryCsv,SIM_HISTORY_LIMIT,SIM_WATCH_LIMIT
}=require('../src/simulation-session');

const block=(slot,code,values)=>({slot,code,values});
const program=(...slots)=>({enabled:1,cycle:slots.length,slots});
const session=(...slots)=>createSimulationSession(program(...slots),createSimulator);
const test=(name,run)=>{run();console.log('PASS '+name);};

test('virtual pulses are consumed by one scan even in higher-speed batches',()=>{
 const model=session(block(1,23,{A:1}));
 model.watch(1,true);
 model.watch(256,true);
 model.setInput(1,0);
 model.pulse(1);
 model.start();
 model.advance(3);
 assert.equal(model.phase,'running');
 assert.deepEqual(model.history.map(({tick,values})=>[tick,values[1].number,values[256].number]),
  [[1,1,0],[2,0,1],[3,0,1]]);
 assert.equal(model.pulsePending(1),false);

 model.reset();
 model.setInput(1,null);
 model.pulse(1);
 model.advance(2);
 assert.equal(model.history[0].values[1].number,1);
 assert.equal(model.history[1].values[1].logic,null);
 assert.equal(model.trace.currentPch[256].number,null);
});

test('steps and playback batches produce identical virtual history and core trace',()=>{
 const model=()=>session(block(1,19,{A:257,B:1,C:7}),block(2,23,{A:256}));
 const individually=model(),batched=model();
 for(const run of [individually,batched]){
  run.watch(256,true);
  run.watch(257,true);
  run.setInput(1,0);
  run.advance();
  run.setInput(1,1);
 }
 for(let index=0;index<20;index++)individually.advance();
 batched.start();
 batched.advance(20);
 assert.deepEqual(batched.trace,individually.trace);
 assert.deepEqual(batched.history,individually.history);
 assert.deepEqual(batched.history.slice(0,4).map(({tick,values})=>[tick,values[256].number,values[257].number]),
  [[2,0,1],[4,1,0],[6,0,1],[8,1,0]]);
});

test('reset preserves virtual inputs and watch selection while starting new core state and history',()=>{
 const model=session(block(1,23,{A:1}));
 model.setInput(1,0);
 model.watch(256,true);
 model.advance();
 model.pulse(1);
 model.stop();
 assert.equal(model.phase,'stopped');
 assert.equal(model.trace.scan,1);
 assert.equal(model.pulsePending(1),false);
 model.reset();
 assert.equal(model.phase,'ready');
 assert.equal(model.trace,null);
 assert.deepEqual(model.history,[]);
 assert.deepEqual(model.watched,[256]);
 assert.equal(model.input(1),0);
 model.advance();
 assert.equal(model.trace.scan,1);
 assert.equal(model.trace.currentPch[256].number,1);
});

test('watch history keeps only the newest scans and enforces a channel limit',()=>{
 const model=session(block(1,23,{A:1}));
 for(let pch=1;pch<=SIM_WATCH_LIMIT;pch++)assert.equal(model.watch(pch,true),true);
 assert.equal(model.watch(SIM_WATCH_LIMIT+1,true),false);
 assert.equal(model.watch(1,true),true);
 assert.equal(model.watch(1,false),true);
 assert.equal(model.watch(256,true),true);
 model.advance(SIM_HISTORY_LIMIT+8);
 assert.equal(model.history.length,SIM_HISTORY_LIMIT);
 assert.equal(model.history[0].cycle,9);
 assert.equal(model.history.at(-1).tick,SIM_HISTORY_LIMIT+8);
 assert(model.history.every(sample=>Object.keys(sample.values).length===SIM_WATCH_LIMIT));
});

test('CSV separates unrecorded, unknown, partial and exact values at virtual scan time',()=>{
 const model=session(block(1,31,{A:7,B:1,C:0}));
 model.watch(256,true);
 model.advance();
 model.watch(1,true);
 model.advance();
 model.setInput(1,1);
 model.advance();
 assert.equal(simulationHistoryCsv(model.history,model.watched),[
  'scan,virtual_time_ms,PCH.256_raw,PCH.256_logic,PCH.256_quality,PCH.1_raw,PCH.1_logic,PCH.1_quality',
  '1,0.2,,1,partial,,,not_recorded',
  '2,0.4,,1,partial,,,unknown',
  '3,0.6,3,1,exact,1,1,exact',
  ''
 ].join('\r\n'));
});
