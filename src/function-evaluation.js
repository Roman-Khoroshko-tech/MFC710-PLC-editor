// One invocation on already-resolved values. No PCH resolution or clock is
// performed here. Unsupported firmware cases return a reason instead of a value.
const evaluationDefinition=typeof module==='undefined'?fn:require('./catalog').fn;
const blockOk=(outputs,state)=>({status:'ok',outputs,state});
const blockIssue=(status,reason)=>({status,reason});
const unresolved=reason=>blockIssue('undetermined',reason);
const invalid=reason=>blockIssue('invalid',reason);
const scalar=(out,state=null)=>blockOk({out:out===0?0:out},state);
const high=value=>value!==0;
// Conservative domain for unspecified integer arithmetic. This does not assert
// a firmware word size: larger intermediates need evidence before evaluation.
const inArithmeticDomain=value=>Number.isInteger(value)&&value>=-32768&&value<=32767;
function exactInteger(value,...intermediates){
 return [value,...intermediates].every(inArithmeticDomain)?scalar(value):unresolved('arithmetic-width-or-rounding');
}
function exactQuotient(numerator,denominator,offset=0){
 if(denominator===0)return unresolved('zero-divisor');
 // Require an integral partial quotient even if adding an offset is exact.
 const quotient=numerator/denominator;
 return exactInteger(offset+quotient,numerator,denominator,offset,quotient);
}
function numericLogic(level,state=null){
 // H denotes a nonzero value; the appendix does not state its magnitude
 // for these comparators. Do not substitute 1 in a numeric PCH chain.
 if(!level)return scalar(0,state);
 const result={...unresolved('numeric-high-level'),logic:true};
 return state===null?result:{...result,state:{...state,out:null,logic:true}};
}
function retained(value){
 return Number.isSafeInteger(value)?scalar(value,{out:value}):unresolved('initial-output');
}
function chooseLimit(value,minimum,maximum){
 if(minimum>maximum)return unresolved('reversed-limits');
 return scalar(Math.min(maximum,Math.max(minimum,value)));
}
function curveOutput(config,x){
 const xs=Array.from({length:5},(_,i)=>config['X'+i]);
 const ys=Array.from({length:5},(_,i)=>config['Y'+i]);
 if(xs.some((value,i)=>i>0&&value<=xs[i-1]))return unresolved('non-increasing-curve-points');
 if(x<xs[0]||x>xs[4])return unresolved('curve-extrapolation');
 const right=xs.findIndex(value=>x<=value);
 if(x===xs[right])return scalar(ys[right]);
 const left=right-1,dx=x-xs[left],span=xs[right]-xs[left],dy=ys[right]-ys[left];
 if(![dx,span,dy].every(inArithmeticDomain))return unresolved('arithmetic-width-or-rounding');
 return exactQuotient(dx*dy,span,ys[left]);
}
function muxOutput(config,inputs,block){
 if(!high(inputs.EN)){
  const {min,max}=block.operands.find(p=>p.key==='DV');
  return Number.isSafeInteger(config.DV)&&config.DV>=min&&config.DV<=max?scalar(config.DV):invalid('operand-DV');
 }
 if(!Number.isSafeInteger(inputs.SEL))return invalid('operand-SEL');
 const index=((inputs.SEL%8)+8)%8;
 const value=inputs['I'+index];
 return Number.isSafeInteger(value)?scalar(value):invalid('operand-I'+index);
}
function compareToBoundary(input,boundary,...intermediates){
 if(![input,boundary,...intermediates].every(inArithmeticDomain))return unresolved('arithmetic-width-or-rounding');
 return numericLogic(input>=boundary);
}
function compareWindow(code,input,center,tolerance,state){
 if(tolerance<0)return unresolved('negative-tolerance');
 const lower=center-tolerance,upper=center+tolerance;
 if(![input,center,tolerance,lower,upper].every(inArithmeticDomain))return unresolved('arithmetic-width-or-rounding');
 const inBand=input>=lower&&input<=upper;
 if(code===13)return numericLogic(inBand);
 if(inBand)return state?.out===null&&state.logic===true?numericLogic(true,state):retained(state?.out);
 return numericLogic(input>upper,{out:0});
}
function flipFlopD(data,clock,reset,state){
 const nextClock=high(clock);
 let out;
 if(high(reset))return scalar(0,{out:0,previousClock:nextClock?null:false});
 if(nextClock&&typeof state?.previousClock!=='boolean')return unresolved('initial-clock');
 if(nextClock&&!state.previousClock)out=Number(high(data));
 else out=state?.out;
 if(out!==0&&out!==1)return {...unresolved('initial-output'),state:{out:null,previousClock:nextClock}};
 return scalar(out,{out,previousClock:nextClock});
}
function sequencerDisabled(block){
 return blockOk(Object.fromEntries(block.outputPorts.map(p=>[p.id,0])),{stateIndex:0,restart:true});
}
function evaluateFunction(code,{config={},inputs={},state=null,cycleMs=null,context={}}={}){
 const block=Number.isInteger(code)?evaluationDefinition(code):null;
 if(!block)return invalid('unknown-function');
 if(block.behavior.evaluation==='unavailable')return unresolved(block.behavior.external?'external-semantics':'block-semantics');
 if(cycleMs!==null&&(!Number.isFinite(cycleMs)||cycleMs<=0))return invalid('cycle-duration');

 for(const operand of block.operands){
  const isPch=operand.kind==='pch';
  // EN, DV and only the selected input are needed for an isolated MUX.
  if((block.code===41||block.code===42)&&operand.key!=='EN')continue;
  // Only the disabled case has an executable sequencer transition.
  if(block.code===40&&operand.key!=='EN')continue;
  const value=(isPch?inputs:config)[operand.key];
  if(!Number.isSafeInteger(value))return invalid('operand-'+operand.key);
  if(!isPch&&(value<(operand.min??-Infinity)||value>(operand.max??Infinity)))return invalid('operand-'+operand.key);
 }
 const {A:a,B:b,C:c}=inputs;
 const {A,B,C}=config;
 switch(block.code){
  case 0:return cycleMs===10?scalar(a):unresolved('copy-hold-time');
  case 1:return exactInteger(a+b+c,a,b,c,a+b,b+c,a+c);
  case 2:return [a,b,c].every(inArithmeticDomain)?exactQuotient(a*b,c):unresolved('arithmetic-width-or-rounding');
  case 3:return exactInteger(-(a+b),a,b,a+b);
  case 4:return exactInteger(Math.abs(a+b),a,b,a+b);
  case 5:return exactInteger(a+b-c,a,b,c,a+b,a-c,b-c);
  case 6:return chooseLimit(a,b,c);
  case 7:return chooseLimit(a,B,C);
  case 8:return exactInteger(a+B,a,B);
  case 9:return scalar(high(c)?b:a);
  case 10:return a===B?unresolved('threshold-equality'):scalar(a>B?a:c);
  case 11:return compareToBoundary(a,b*C,b,C);
  case 12:return compareToBoundary(a,b+C,b,C);
  case 13:case 14:return compareWindow(block.code,a,b,C,state);
  case 15:{
   if(a<0||a>1000||B>C)return unresolved('unsupported-scaling-domain');
   if(![B,C,C-B].every(inArithmeticDomain))return unresolved('arithmetic-width-or-rounding');
   return exactQuotient(a*(C-B),1000,B);
  }
  case 16:{
   if(B===C)return unresolved('zero-divisor');
   if(B>C||a<B||a>C)return unresolved('unsupported-scaling-domain');
   if(![a,B,C].every(inArithmeticDomain))return unresolved('arithmetic-width-or-rounding');
   return exactQuotient((a-B)*1000,C-B);
  }
  case 17:return retained(high(a)?b:state?.out);
  case 18:return scalar(Number(high(a)||high(b)||high(c)));
  case 19:return scalar(Number(high(a)&&high(b)&&high(c)));
  case 20:return scalar(Number(high(a)!==high(b)));
  case 21:return scalar(Number(!(high(a)||high(b)||high(c))));
  case 22:return scalar(Number(!(high(a)&&high(b)&&high(c))));
  case 23:return scalar(Number(!high(a)));
  case 24:return retained(high(a)?0:high(b)?1:[0,1].includes(state?.out)?state.out:null);
  case 25:return flipFlopD(a,b,c,state);
  case 31:return scalar(Number(high(a))+2*Number(high(b))+4*Number(high(c)));
  case 37:{
   // Cancellation before the deadline is documented. Other timer transitions
   // need boundary, startup and simultaneous-edge behavior from the drive.
   const pending=Number.isFinite(state?.remainingCycles)&&state.remainingCycles>1&&state.out===0;
   if(pending&&C>0&&state.previousOff===false&&high(b)&&!high(a)){
    return scalar(0,{out:0,remainingCycles:0,previousOn:false,previousOff:true});
   }
   return unresolved('on-delay-transition');
  }
  case 40:return high(inputs.EN)?unresolved('sequencer-transition'):sequencerDisabled(block);
  case 41:case 42:return muxOutput(config,inputs,block);
  case 43:return curveOutput(config,inputs.X);
  case 45:{
   // Fixture values represent raw OUT values supplied by the virtual environment.
   const key=A+'.'+B,values=context?.parameterOutputs;
   const value=values&&Object.hasOwn(values,key)?values[key]:null;
   return Number.isSafeInteger(value)?scalar(value):unresolved('virtual-parameter-value');
  }
  default:return unresolved('block-semantics');
 }
}
if(typeof module!=='undefined')module.exports={evaluateFunction};

