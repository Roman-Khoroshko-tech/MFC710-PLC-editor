// Owns transient stimuli and trace history. The executor owns all PLC state.
const SIM_HISTORY_LIMIT=512;
const SIM_WATCH_LIMIT=12;
const simulationQuantum=typeof module==='undefined'?SIMULATION_QUANTUM_MS:require('./simulator').SIMULATION_QUANTUM_MS;

function createSimulationSession(program,makeExecutor=createSimulator){
 const stimuli=new Map(),pulses=new Set(),watched=new Set(),history=[];
 let executor=makeExecutor(program),trace=null,phase='ready';

 function reset({preservePulses=false}={}){
  executor=makeExecutor(program);
  if(!preservePulses)pulses.clear();
  history.length=0;
  trace=null;
  phase='ready';
 }

 function start(){
  phase='running';
 }

 function advance(count=1){
  if(phase!=='running')phase='paused';
  for(let cycle=0;cycle<count;cycle++){
   const sample=Object.fromEntries(stimuli);
   for(const pch of pulses)sample[pch]=1;
   trace=executor.step(sample);
   // Restore the user's normal value at the next scan, even if it was unknown.
   for(const pch of pulses)if(!stimuli.has(pch))stimuli.set(pch,null);
   pulses.clear();
   history.push({
    cycle:trace.scan,
    tick:trace.endTick,
    values:Object.fromEntries([...watched].map(pch=>[pch,trace.currentPch[pch]??null]))
   });
   if(history.length>SIM_HISTORY_LIMIT)history.shift();
  }
 }

 return {
  get phase(){return phase;},
  get trace(){return trace;},
  get history(){return history;},
  get watched(){return [...watched];},
  get period(){return Number.isInteger(program.cycle)?program.cycle:null;},
  input:pch=>stimuli.get(pch)??null,
  pulsePending:pch=>pulses.has(pch),
  setInput:(pch,value)=>stimuli.set(pch,value),
  pulse:pch=>pulses.add(pch),
  watch(pch,on){
   if(!on)return watched.delete(pch);
   if(!watched.has(pch)&&watched.size>=SIM_WATCH_LIMIT)return false;
   watched.add(pch);
   return true;
  },
  reset,start,advance,
  pause(){phase='paused';},
  stop(){pulses.clear();phase='stopped';}
 };
}

function simulationMilliseconds(tick){
 return (tick*simulationQuantum).toFixed(1);
}

function simulationHistoryCsv(samples,channels){
 const header=['scan','virtual_time_ms',...channels.flatMap(pch=>[
  'PCH.'+pch+'_raw','PCH.'+pch+'_logic','PCH.'+pch+'_quality'
 ])];
 const rows=samples.map(({cycle,tick,values})=>[cycle,simulationMilliseconds(tick),...channels.flatMap(pch=>{
  if(!Object.hasOwn(values,pch))return ['','','not_recorded'];
  const value=values[pch];
  return [value?.number??'',value?.logic==null?'':Number(value.logic),
   value?.number!=null?'exact':value?.logic!=null?'partial':'unknown'];
 })]);
 return [header,...rows].map(row=>row.join(',')).join('\r\n')+'\r\n';
}

if(typeof module!=='undefined')module.exports={
 createSimulationSession,simulationMilliseconds,simulationHistoryCsv,SIM_HISTORY_LIMIT,SIM_WATCH_LIMIT
};
