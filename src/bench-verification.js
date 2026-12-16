// Offline evidence files. This module does not select the runtime PLC profile.
const {createSimulator,isVirtualPch,SCAN_POLICY}=require('./simulator');
const {plcSlots}=require('./catalog');

const BENCH_RUN_SCHEMA='mfc710-bench-run/1';
const FIRMWARE_PROFILE_SCHEMA='mfc710-firmware-profile/1';
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const natural=value=>Number.isSafeInteger(value)&&value>=0;

function requireField(valid,path,description){
 if(!valid)throw new TypeError(path+': '+description);
}

function validateIdentity(document){
 requireField(text(document.id),'id','expected a nonempty identifier');
 requireField(document.device?.model==='MFC710','device.model','expected MFC710');
 requireField(text(document.device?.firmware),'device.firmware','expected the exact firmware identifier');
}

function validatePchMap(map,path,canSet=()=>true){
 requireField(record(map),path,'expected a PCH map');
 for(const [key,value] of Object.entries(map)){
  const pch=Number(key),channel=path+'.'+key;
  requireField(natural(pch)&&String(pch)===key&&canSet(pch),channel,'invalid PCH address for this field');
  const logicOnly=record(value)&&value.number===null&&typeof value.logic==='boolean';
  requireField(value===null||Number.isSafeInteger(value)||logicOnly,channel,'expected a raw integer, logic-only value, or null');
 }
}

function validateBenchRun(run){
 requireField(run?.schema===BENCH_RUN_SCHEMA,'schema','expected '+BENCH_RUN_SCHEMA);
 validateIdentity(run);
 requireField(['measured','synthetic'].includes(run.evidence),'evidence','expected measured or synthetic');
 const {capture,program,initialPch={},steps,trace}=run;
 requireField(record(capture),'capture','expected measurement metadata');
 for(const field of ['setup','method','clock'])
  requireField(text(capture[field]),'capture.'+field,'expected a description');
 requireField(Array.isArray(capture.sources)&&capture.sources.every(text)&&
  (run.evidence==='synthetic'||capture.sources.length>0),'capture.sources','expected raw evidence references for a measured run');
 requireField(capture.timeUncertaintyUs===null||natural(capture.timeUncertaintyUs),
  'capture.timeUncertaintyUs','expected a nonnegative microsecond value or null');
 requireField(capture.scanAlignment===null||text(capture.scanAlignment),
  'capture.scanAlignment','expected a scan-alignment description or null');

 requireField(record(program),'program','expected a physical PLC program');
 requireField([0,1,null].includes(program.enabled),'program.enabled','expected 0, 1, or null');
 requireField(program.cycle===null||Number.isInteger(program.cycle)&&program.cycle>=1&&program.cycle<=50,
  'program.cycle','expected 1…50 or null');
 requireField(Array.isArray(program.slots),'program.slots','expected a slot list');
 requireField(record(program.constants),'program.constants','expected a programmed constant map');
 for(const [index,block] of program.slots.entries()){
  requireField(record(block)&&natural(block.code)&&record(block.values)&&
   Object.values(block.values).every(value=>value===null||Number.isSafeInteger(value)),
  'program.slots['+index+']','expected a slot, function code, and integer or unknown operands');
 }
 const {firstPch,count}=plcSlots;
 validatePchMap(initialPch,'initialPch',pch=>isVirtualPch(pch)||pch>=firstPch&&pch<firstPch+count);
 // Reuse the executor's rules for physical slot numbers, duplicate slots and constants.
 const simulator=createSimulator(program,{initialPch});

 requireField(Array.isArray(steps),'steps','expected a scan vector list');
 requireField(Array.isArray(trace),'trace','expected a normalized time series');
 requireField(steps.length>0||trace.length>0,'steps/trace','expected a scan vector or a time sample');
 if(steps.length)requireField(text(capture.scanAlignment),'capture.scanAlignment',
  'scan vectors require documented alignment; keep unaligned observations in trace');
 for(const [index,step] of steps.entries()){
  const path='steps['+index+']';
  requireField(record(step),path,'expected a scan vector');
  const {stimulus={},observed={}}=step;
  validatePchMap(stimulus,path+'.stimulus',isVirtualPch);
  validatePchMap(observed,path+'.observed');
 }
 let previousTime=-1;
 for(const [index,sample] of trace.entries()){
  const path='trace['+index+']';
  requireField(record(sample)&&natural(sample.timeUs)&&sample.timeUs>previousTime,path+'.timeUs',
   'expected strictly increasing elapsed microseconds');
  validatePchMap(sample.pch,path+'.pch');
  requireField(Object.keys(sample.pch).length>0,path+'.pch','expected at least one sampled channel');
  previousTime=sample.timeUs;
 }
 return simulator;
}

function validateFirmwareProfile(profile){
 requireField(profile?.schema===FIRMWARE_PROFILE_SCHEMA,'schema','expected '+FIRMWARE_PROFILE_SCHEMA);
 validateIdentity(profile);
 requireField(text(profile.scope),'scope','expected hardware and option scope');
 requireField(record(profile.functions),'functions','expected a function support map');
 requireField(record(profile.behavior),'behavior','expected a named behavior map');
 for(const [code,entry] of Object.entries(profile.functions)){
  const path='functions.'+code;
  requireField(natural(Number(code))&&String(Number(code))===code,path,'expected a function code');
  requireField(['supported','unsupported','inconclusive'].includes(entry?.status),path+'.status',
   'expected supported, unsupported, or inconclusive');
  validateFinding(entry,path);
 }
 for(const [key,finding] of Object.entries(profile.behavior))validateFinding(finding,'behavior.'+key);
 return profile;
}

function validateFinding(finding,path){
 requireField(text(finding?.finding),path+'.finding','expected a scoped claim or open question');
 requireField(Array.isArray(finding.evidence)&&finding.evidence.length>0&&finding.evidence.every(item=>
  ['bench-run','manufacturer'].includes(item?.kind)&&text(item.reference)),
 path+'.evidence','expected at least one measured run or manufacturer reference');
}

function compareObservation(observed,simulated){
 if(observed===null)return 'observation-unknown';
 const isRaw=Number.isSafeInteger(observed);
 if(isRaw&&simulated?.logic!=null&&simulated.logic!==(observed!==0))return 'mismatch';
 const actual=isRaw?simulated?.number:simulated?.logic;
 const expected=isRaw?observed:observed.logic;
 if(actual===null||actual===undefined)return 'simulator-unknown';
 return actual===expected?'match':'mismatch';
}

function compareBenchRun(run,profile){
 const simulator=validateBenchRun(run);
 if(profile!==undefined){
  validateFirmwareProfile(profile);
  requireField(profile.device.model===run.device.model&&profile.device.firmware===run.device.firmware,
   'profile.device','model and firmware must match the run exactly');
 }
 const summary={match:0,mismatch:0,'observation-unknown':0,'simulator-unknown':0};
 const scans=run.steps.map(step=>{
  const result=simulator.step(step.stimulus??{});
  const comparison=Object.entries(step.observed??{}).map(([key,observed])=>{
   const simulated=result.currentPch[key]??{number:null,logic:null};
   const status=compareObservation(observed,simulated);
   summary[status]++;
   return {pch:Number(key),observed,simulated,status};
  });
  return {scan:result.scan,startTick:result.startTick,endTick:result.endTick,comparison,diagnostics:result.diagnostics};
 });
 const comparisonStatus=summary.mismatch?'mismatch':summary.match===0?'no-comparable-observations':
  summary['simulator-unknown']+summary['observation-unknown']?'partial':'match';
 return {id:run.id,evidence:run.evidence,device:run.device,profileId:profile?.id??null,policy:SCAN_POLICY,
  traceSamples:run.trace.length,comparisonStatus,summary,scans};
}

module.exports={BENCH_RUN_SCHEMA,FIRMWARE_PROFILE_SCHEMA,validateBenchRun,validateFirmwareProfile,compareBenchRun};
