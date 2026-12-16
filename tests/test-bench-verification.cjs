const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {compareBenchRun,validateBenchRun,validateFirmwareProfile,FIRMWARE_PROFILE_SCHEMA}=
 require('../src/bench-verification');
const fixture=require('./fixtures/bench-synthetic-run.json');

function test(name,run){run();console.log('PASS '+name);}

test('bench replay compares raw and logic-only observations using the existing simulator',()=>{
 const before=structuredClone(fixture),result=compareBenchRun(fixture);
 assert.equal(result.evidence,'synthetic');
 assert.equal(result.policy.evidence,'unverified');
 assert.equal(result.comparisonStatus,'partial');
 assert.deepEqual(result.summary,{match:2,mismatch:0,'observation-unknown':1,'simulator-unknown':1});
 assert.deepEqual(result.scans.map(scan=>[scan.scan,scan.startTick,scan.endTick]),[[1,0,2],[2,2,4]]);
 assert(result.scans[0].diagnostics.some(issue=>issue.code===34&&issue.reason==='unsupported-function'));
 assert.deepEqual(fixture,before);
});

test('unaligned time samples are stored without inferring scan observations',()=>{
 const run=structuredClone(fixture);
 run.evidence='measured';
 run.capture.sources=['lab-run/raw.csv'];
 run.capture.scanAlignment=null;
 assert.throws(()=>validateBenchRun(run),/capture\.scanAlignment/);
 run.steps=[];
 const result=compareBenchRun(run);
 assert.equal(result.traceSamples,2);
 assert.equal(result.comparisonStatus,'no-comparable-observations');
 assert.deepEqual(result.scans,[]);
 run.trace[1].timeUs=run.trace[0].timeUs;
 assert.throws(()=>validateBenchRun(run),/trace\[1\]\.timeUs/);
});

test('run validation rejects missing measured provenance and invalid virtual stimuli or slots',()=>{
 const run=structuredClone(fixture);
 run.evidence='measured';
 assert.throws(()=>validateBenchRun(run),/capture\.sources/);
 run.capture.sources=['lab-run/raw.csv'];
 run.initialPch={256:0};
 assert.doesNotThrow(()=>validateBenchRun(run));
 run.steps[0].stimulus={256:1};
 assert.throws(()=>validateBenchRun(run),/steps\[0\]\.stimulus\.256/);
 run.steps[0].stimulus={1:1};
 run.steps[0].observed={257:true};
 assert.throws(()=>validateBenchRun(run),/steps\[0\]\.observed\.257/);
 run.program.slots[1].slot=1;
 assert.throws(()=>validateBenchRun(run),/Invalid or duplicate physical PLC slot/);
});

test('firmware profiles validate evidence and are associated by exact version without changing the simulator',()=>{
 const profile={schema:FIRMWARE_PROFILE_SCHEMA,id:'format-test',device:{...fixture.device},scope:'Test format only',
  functions:{34:{status:'inconclusive',finding:'Open question',evidence:[{kind:'manufacturer',reference:'Test reference'}]}},
  behavior:{}};
 const result=compareBenchRun(fixture,profile);
 assert.equal(result.profileId,profile.id);
 assert.deepEqual(result.scans,compareBenchRun(fixture).scans);
 assert.throws(()=>compareBenchRun(fixture,{...profile,device:{model:'MFC710',firmware:'OTHER'}}),/profile\.device/);
 profile.functions[34].evidence=[];
 assert.throws(()=>validateFirmwareProfile(profile),/functions\.34\.evidence/);
});

test('compare detects a contradiction even when only the simulated logic level is known',()=>{
 const run=structuredClone(fixture);
 run.steps[0].observed[7]=0;
 const result=compareBenchRun(run);
 assert.equal(result.comparisonStatus,'mismatch');
 assert.equal(result.summary.mismatch,1);
 assert.equal(result.summary['simulator-unknown'],1);
});

test('CLI validates and compares files without counting unknown values as matches',()=>{
 const validated=spawnSync(process.execPath,['scripts/bench.cjs','validate','tests/fixtures/bench-synthetic-run.json'],{encoding:'utf8'});
 assert.equal(validated.status,0,validated.stderr);
 assert.equal(JSON.parse(validated.stdout).valid,true);
 const cli=spawnSync(process.execPath,['scripts/bench.cjs','compare','tests/fixtures/bench-synthetic-run.json'],{encoding:'utf8'});
 assert.equal(cli.status,0,cli.stderr);
 assert.equal(JSON.parse(cli.stdout).comparisonStatus,'partial');
});
