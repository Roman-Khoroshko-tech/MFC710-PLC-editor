// Headless executor. The adapter copies physical fields from the editor model.
const simulationCatalog=typeof module==='undefined'?
 {FUNCTIONS,fn,PCH,plcSlots,slotPch,programmedConstants}:require('./catalog');
const simulationEvaluate=typeof module==='undefined'?evaluateFunction:require('./function-evaluation').evaluateFunction;
const SCAN_POLICY=Object.freeze({id:'ascending-slots-earlier-current',evidence:'unverified'});
const SIMULATION_FUNCTION_SUPPORT=Object.freeze(Object.fromEntries(simulationCatalog.FUNCTIONS.map(({code})=>{
 const documented=[9,18,19,20,21,22,23,31].includes(code);
 const bounded=code<=17||code===24||code===25;
 return [code,documented?'documented':bounded?'bounded':'unsupported'];
})));
const SIMULATED_FUNCTIONS=Object.freeze(Object.entries(SIMULATION_FUNCTION_SUPPORT)
 .filter(([,support])=>support!=='unsupported').map(([code])=>Number(code)));
const SIMULATION_QUANTUM_MS=0.2;
const unknownSignal=Object.freeze({number:null,logic:null});
const numericSignal=number=>({number:number===0?0:number,logic:number!==0});
const logicSignal=logic=>logic===false?numericSignal(0):{number:null,logic};
const fixedSimulationSignals=Object.freeze({0:numericSignal(0),7:logicSignal(true),60:numericSignal(0),
 126:numericSignal(0),127:logicSignal(true),147:numericSignal(1000)});

function isVirtualPch(pch){
 const {PCH,plcSlots:{firstPch},programmedConstants:{firstPch:firstConstant,count}}=simulationCatalog;
 return Number.isInteger(pch)&&Object.hasOwn(PCH,pch)&&!Object.hasOwn(fixedSimulationSignals,pch)&&
  !(pch>=firstPch&&pch<firstConstant+count);
}

function physicalProgram(project){
 const {count,firstParam,firstPch}=simulationCatalog.programmedConstants;
 const constants={};
 for(let i=0;i<count;i++){
  const node=project.nodes.find(n=>n.kind==='constant'&&n.resource===i);
  const value=node?node.values.value:project.detachedParameters?.['5.'+(firstParam+i)];
  if(Number.isSafeInteger(value))constants[firstPch+i]=value;
 }
 const slots=project.nodes.filter(node=>node.kind==='block').map(({slot,code,values})=>({slot,code,values:{...values}}));
 return {enabled:project.enabled,cycle:project.cycle,slots,constants};
}

function signalFromInput(value){
 if(value===null)return unknownSignal;
 if(Number.isSafeInteger(value))return numericSignal(value);
 if(value&&typeof value==='object'&&value.number===null&&[true,false,null].includes(value.logic))
  return logicSignal(value.logic);
 throw TypeError('A virtual PCH requires a safe integer, null, or a partial logic value.');
}

function combineSignals(signals){
 const [first]=signals;
 if(first.number!==null&&signals.every(signal=>signal.number===first.number))return first;
 return signals.every(signal=>signal.logic===first.logic)?logicSignal(first.logic):unknownSignal;
}

function selectSignal(select,low,high){
 return select.logic===null?combineSignals([low,high]):select.logic?high:low;
}

function stateOfResults(results){
 const keys=new Set(results.flatMap(result=>Object.keys(result.state??{})));
 if(!keys.size)return null;
 return Object.fromEntries([...keys].map(key=>{
  const value=results[0].state?.[key]??null;
  return [key,results.every(result=>(result.state?.[key]??null)===value)?value:null];
 }));
}

function runSimulatedFunction(code,operands,inputAddresses,config,state,cycleMs){
 const {A,B,C}=operands;
 const aliased=(left,right)=>inputAddresses[left]!==undefined&&inputAddresses[left]===inputAddresses[right];
 if(code===9&&Object.values(operands).some(signal=>signal.number===null)){
  const low=C.logic===null&&aliased('A','C')?numericSignal(0):A;
  const high=C.logic===null&&aliased('B','C')?logicSignal(true):B;
  return {signal:selectSignal(C,low,high),state};
 }
 if(code===17&&(A.number===null||B.number===null||state?.logic===true)){
  const previous=state?.out===null||state?.out===undefined?logicSignal(state?.logic??null):numericSignal(state.out);
  const high=A.logic===null&&aliased('A','B')?logicSignal(true):B;
  const signal=selectSignal(A,previous,high);
  return {signal,state:signal.logic===true&&signal.number===null?{out:null,logic:true}:{out:signal.number}};
 }
 // Enumerate possible logic levels for unknown bits and retain only facts
 // common to every evaluation. Numeric operands are never substituted.
 const entries=Object.entries(operands);
 let inputsList=[Object.fromEntries(entries.map(([key,signal])=>[key,signal.number]))];
 if(code>=18&&code<=25||code===31){
  let candidates=[{inputs:{},bits:{}}];
  for(const [key,signal] of entries){
   const address=inputAddresses[key]??key;
   candidates=candidates.flatMap(({inputs,bits})=>{
    const values=signal.logic!==null?[Number(signal.logic)]:Object.hasOwn(bits,address)?[bits[address]]:[0,1];
    return values.map(value=>({inputs:{...inputs,[key]:value},bits:{...bits,[address]:value}}));
   });
  }
  inputsList=candidates.map(candidate=>candidate.inputs);
 }
 const results=inputsList.map(inputs=>simulationEvaluate(code,{inputs,config,state,cycleMs}));
 const signal=combineSignals(results.map(result=>result.status==='ok'?numericSignal(result.outputs.out):logicSignal(result.logic??null)));
 const issue=results.find(result=>result.status!=='ok');
 return {signal,state:stateOfResults(results),issue:issue?.reason};
}

function createSimulator(program,{initialPch={},policy=SCAN_POLICY.id}={}){
 const {fn:definition,PCH:catalog,plcSlots:{count,firstPch},slotPch:outputPch,programmedConstants}=simulationCatalog;
 if(policy!==SCAN_POLICY.id)throw RangeError('Unknown PLC scan policy: '+policy);
 const {enabled,cycle}=program;
 const slots=new Map();
 for(const block of program.slots){
  if(!Number.isInteger(block.slot)||block.slot<1||block.slot>count||slots.has(block.slot))
   throw RangeError('Invalid or duplicate physical PLC slot: '+block.slot);
  slots.set(block.slot,{...block,values:{...block.values}});
 }
 const activeCount=Number.isInteger(cycle)&&cycle>=1&&cycle<=50?Math.min(cycle,count):0;
 const {firstPch:firstConstant,count:constantCount,min,max}=programmedConstants;
 const slotOf=pch=>Number.isInteger(pch)&&pch>=firstPch&&pch<firstPch+count?pch-firstPch+1:null;
 function readInputs(values,initial){
  if(!values||typeof values!=='object'||Array.isArray(values))throw TypeError('Expected a PCH input map.');
  return Object.fromEntries(Object.entries(values).map(([key,value])=>{
   const pch=Number(key);
   if(String(pch)!==key||!(isVirtualPch(pch)||initial&&slotOf(pch)!==null))
    throw RangeError('PCH cannot be set by the virtual environment: '+key);
   return [key,signalFromInput(value)];
  }));
 }
 let image={...readInputs(initialPch,true)};
 for(const [key,value] of Object.entries(program.constants??{})){
  const pch=Number(key);
  if(String(pch)!==key||!Number.isInteger(pch)||pch<firstConstant||pch>=firstConstant+constantCount||
     !Number.isSafeInteger(value)||value<min||value>max)
   throw RangeError('Invalid programmed constant PCH: '+key);
  image[key]=numericSignal(value);
 }
 Object.assign(image,fixedSimulationSignals);
 const states=Object.fromEntries([...slots.keys()].map(slot=>[slot,null]));
 let tick=0,scan=0;

 function step(externalPch={}){
  const external=readInputs(externalPch,false);
  const previousPch={...image};
  image={...image,...external};
  const reads=[],writes=[],diagnostics=[],executedSlots=[];
  const issue=(reason,detail={})=>diagnostics.push({reason,...detail});
  const write=(slot,pch,value,operation='write')=>{
   image[pch]=value;
   writes.push({slot,pch,value,operation});
  };
  for(const [pch,value] of Object.entries(external))write(null,Number(pch),value,'sample');
  if(!activeCount)issue('invalid-cycle',{value:cycle});
  if(enabled!==0&&enabled!==1)issue('unknown-enable',{value:enabled});
  if(enabled===1&&activeCount){
   for(let slot=1;slot<=activeCount;slot++){
    const block=slots.get(slot);
    const pch=outputPch(slot);
    if(!block){
     issue('missing-active-slot',{slot,pch});
     write(slot,pch,unknownSignal,'invalidate');
     continue;
    }
    const spec=Number.isInteger(block.code)?definition(block.code):null;
    const supported=SIMULATED_FUNCTIONS.includes(block.code);
    const operands={};
    const inputAddresses={};
    for(const operand of spec?.operands??[]){
     if(operand.kind!=='pch')continue;
     const address=block.values[operand.key]??null;
     const sourceSlot=slotOf(address);
     const knownAddress=Number.isSafeInteger(address)&&Object.hasOwn(catalog,address);
     if(knownAddress)inputAddresses[operand.key]=address;
     const source=sourceSlot!==null&&sourceSlot>=slot?'previous':'current';
     const value=(knownAddress&&(source==='previous'?previousPch:image)[address])||unknownSignal;
     operands[operand.key]=value;
     reads.push({slot,key:operand.key,pch:address,source,value,...(supported?{}:{evaluated:false})});
     if(supported&&value.number===null)issue(address===null?'missing-operand':!knownAddress?'unknown-pch':value.logic===null?'unknown-signal':'partial-signal',
      {slot,key:operand.key,pch:address});
    }
    if(!supported){
     issue(spec?'unsupported-function':'unknown-function',{slot,code:block.code});
     write(slot,pch,unknownSignal,'invalidate');
     for(const port of spec?.outputPorts??[])if(port.addressing!=='slot')write(slot,port.pch,unknownSignal,'invalidate');
     continue;
    }
    executedSlots.push(slot);
    const result=runSimulatedFunction(block.code,operands,inputAddresses,block.values,states[slot],cycle/5);
    states[slot]=result.state;
    write(slot,pch,result.signal);
    if(result.signal.number===null)issue(result.issue??(result.signal.logic===null?'unknown-output':'partial-output'),{slot,pch});
   }
  }
  const startTick=tick;
  if(activeCount)tick+=cycle;
  return structuredClone({scan:++scan,startTick,endTick:tick,enabled,policy:SCAN_POLICY,previousPch,currentPch:image,
   states,reads,writes,diagnostics,executedSlots});
 }
 return {step};
}

if(typeof module!=='undefined')module.exports={physicalProgram,createSimulator,isVirtualPch,SCAN_POLICY,
 SIMULATED_FUNCTIONS,SIMULATION_FUNCTION_SUPPORT,SIMULATION_QUANTUM_MS};
