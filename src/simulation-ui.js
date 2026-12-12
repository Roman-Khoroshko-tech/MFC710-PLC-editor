let simulationSession=null;
let simulationTimer=null;
let simulationChannels=[];
let simulationInputAddresses=new Set();
let simulationDigitalOutputs=new Set();
let simulationEntryCount=0;

const simulationScale={
 133:'Hz',134:'%',135:'%',136:'%',137:'%',138:'%',139:'Hz',
 140:'%',142:'%',143:'%',148:'%',149:'%',150:'%',151:'%',152:'%',
 153:'%',154:'%',155:'%',156:'%',157:'%',159:'%',163:'%',
 147:'%',164:'Hz',165:'Hz',166:'Hz',167:'Hz',176:'%',182:'%',183:'%',184:'%',186:'%',187:'%'
};
const isSimulationDI=pch=>pch>=1&&pch<=6;
const isSimulationAI=pch=>pch>=134&&pch<=136;
const isSimulationDigital=pch=>Object.hasOwn(PCH,pch)&&
 (pch<125||pch===126||pch===127||(pch>=304&&pch<=311)||simulationDigitalOutputs.has(pch));
const simChannelLabel=pch=>point(pch)+' · '+PCH[pch];
const simulationSignalText=value=>value?.number!=null?String(value.number):value?.logic===true?'H · ?':'?';
const lastSimulationText=new WeakMap();
globalThis.simulationActive=()=>Boolean(simulationSession);
globalThis.simulationRevision=()=>simulationEntryCount;
globalThis.addSimulationFbdLabels=addSimulationFbdLabels;
globalThis.refreshSimulationFbd=refreshSimulationFbd;
$('#simulation-mode').setAttribute('title','Перейти до симуляції');

function setSimulationText(element,text){
 if(lastSimulationText.get(element)===text)return;
 lastSimulationText.set(element,text);
 element.textContent=text;
}

function simulationOptions(addresses){
 return addresses.map(pch=>'<option value="'+pch+'">'+esc(simChannelLabel(pch))+'</option>').join('');
}

function simulationPanel(){
 const pchList=Object.keys(PCH).map(Number);
 simulationChannels=pchList;
 simulationDigitalOutputs=new Set(project.nodes.filter(node=>node.kind==='block')
  .flatMap(node=>outputPorts(node).filter(port=>port.signal==='logic').map(port=>port.pch)));
 simulationInputAddresses=new Set([
  1,2,3,4,5,6,134,135,136,
  ...project.nodes.flatMap(node=>[
   ...(node.kind==='source'?[node.pch]:[]),
   ...fields(node).filter(field=>field.type==='pch').map(field=>valueOf(node,field))
  ]).filter(isVirtualPch)
 ]);
 $('#sim-input-select').innerHTML=simulationOptions(pchList.filter(isVirtualPch));
 $('#sim-watch-select').innerHTML=simulationOptions(pchList);
 $('#sim-diagnostics').innerHTML='';
 delete $('#sim-diagnostics').dataset.content;
 delete $('#sim-details').dataset.seen;
 $('#sim-disabled').hidden=project.enabled!==0;
 $('#sim-details').open=false;
 drawSimulationInputs();
 drawSimulationWatch();
}

function drawSimulationInputs(){
 $('#sim-inputs').innerHTML=[...simulationInputAddresses].map(pch=>{
  const caption=esc(simChannelLabel(pch)),value=simulationSession.input(pch);
  const input=isSimulationDI(pch)?
   `<label class="sim-switch"><input type="checkbox" data-sim-input="${pch}" aria-label="${caption}" ${value?'checked':''}><span>ON / OFF</span></label>
   <button type="button" data-sim-pulse="${pch}" aria-pressed="${simulationSession.pulsePending(pch)}">Імпульс</button>`:
   `<input type="number" step="1" ${isSimulationAI(pch)?'min="0" max="1000"':''} data-sim-input="${pch}" aria-label="${caption}" value="${value??''}" placeholder="?">
   ${isSimulationAI(pch)?`<input type="range" min="0" max="1000" step="1" data-sim-slider="${pch}" aria-label="Повзунок · ${caption}" value="${value??0}">`:''}`;
  return `<div class="sim-input-row"><div class="sim-channel">${caption}</div><div class="sim-input-controls">${input}
   <button type="button" data-sim-clear="${pch}" title="Задати невідоме значення" aria-label="Задати невідоме значення">?</button>
   <output data-sim-stimulus="${pch}"></output></div></div>`;
 }).join('');
 refreshStimulusLabels();
}

function refreshStimulusLabels(){
 $('#sim-inputs').querySelectorAll('[data-sim-stimulus]').forEach(element=>{
  const pch=Number(element.dataset.simStimulus),value=simulationSession.input(pch);
  const scale=simulationScale[pch];
  setSimulationText(element,value===null?'?':scale?(value/10).toFixed(1)+' '+scale:String(value));
 });
 document.querySelectorAll('[data-sim-toggle]').forEach(button=>{
  const value=simulationSession.input(Number(button.dataset.simFocus));
  const pressed=value===null?'mixed':String(Boolean(value));
  if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
 });
 $('#sim-inputs').querySelectorAll('input[type=checkbox][data-sim-input]').forEach(element=>{
  const unknown=simulationSession.input(Number(element.dataset.simInput))===null;
  if(element.indeterminate!==unknown)element.indeterminate=unknown;
 });
 $('#sim-inputs').querySelectorAll('[data-sim-pulse]').forEach(element=>{
  const pressed=String(simulationSession.pulsePending(Number(element.dataset.simPulse)));
  if(element.getAttribute('aria-pressed')!==pressed)element.setAttribute('aria-pressed',pressed);
 });
}

function drawSimulationWatch(){
 const watched=simulationSession.watched;
 $('#sim-watch-rows').innerHTML=watched.map(pch=>`<tr data-sim-pch="${pch}"><th scope="row">${esc(simChannelLabel(pch))}</th><td data-sim-raw>?</td><td data-sim-units>–</td><td><button type="button" data-sim-remove="${pch}" aria-label="Прибрати сигнал зі спостереження">×</button></td></tr>`).join('');
 $('#sim-chart').innerHTML=watched.map(pch=>`<div data-sim-series="${pch}"><div class="sim-channel">${esc(simChannelLabel(pch))}</div>
  <svg viewBox="0 0 260 64" preserveAspectRatio="none" aria-hidden="true"><path class="sim-chart-grid" d="M 0 6 H 260 M 0 32 H 260 M 0 58 H 260"></path><path class="sim-chart-trace"></path></svg>
  <small data-sim-chart-scale></small></div>`).join('');
 $('#sim-watch-empty').hidden=watched.length>0;
 $('#sim-watch-add').disabled=watched.length>=SIM_WATCH_LIMIT;
 $('#sim-watch-select').querySelectorAll('option').forEach(option=>option.disabled=watched.includes(Number(option.value)));
 const unused=simulationChannels.find(pch=>!watched.includes(pch));
 if(unused!==undefined&&watched.includes(Number($('#sim-watch-select').value)))$('#sim-watch-select').value=String(unused);
 const checked=new Set(watched);
 document.querySelectorAll('[data-sim-watch]').forEach(box=>box.checked=checked.has(Number(box.dataset.simWatch)));
}

function drawSimulationChart(){
 const history=simulationSession.history,first=history[0]?.tick??0,last=history.at(-1)?.tick??0;
 for(const chart of $('#sim-chart').querySelectorAll('[data-sim-series]')){
  const pch=Number(chart.dataset.simSeries),digital=isSimulationDigital(pch);
  // H with an unknown numeric representation remains a gap in a numeric series.
  const values=history.map(sample=>{
   const signal=sample.values[pch];
   return digital?(signal?.logic==null?null:Number(signal.logic)):signal?.number??null;
  });
  const exact=values.filter(value=>value!==null);
  const low=digital?0:Math.min(...exact),high=digital?1:Math.max(...exact);
  let previous=null;
  const path=values.map((value,index)=>{
   if(value===null){previous=null;return '';}
   const x=last===first?130:2+256*(history[index].tick-first)/(last-first);
   const y=high===low?32:58-52*(value-low)/(high-low);
   const point=previous===null?`M ${x.toFixed(2)} ${y.toFixed(2)} h .01`:`H ${x.toFixed(2)} V ${y.toFixed(2)}`;
   previous=value;
   return point;
  }).join(' ');
  chart.querySelector('.sim-chart-trace').setAttribute('d',path);
  setSimulationText(chart.querySelector('[data-sim-chart-scale]'),exact.length?
   `${low} … ${high} · ${simulationMilliseconds(first)} … ${simulationMilliseconds(last)} ms`:'?');
 }
}

function addSimulationFbdLabels(){
 if(!simulationSession)return;
 for(const card of $('#nodes').querySelectorAll('.node')){
  const node=project.nodes.find(item=>item.id===card.dataset.id);
  if(!node)continue;
  card.querySelectorAll('textarea,.port,[data-resize-comment],[tabindex]').forEach(element=>{
   element.tabIndex=-1;
   if('readOnly' in element)element.readOnly=true;
  });
  if(node.kind==='block'){
   const caption=card.querySelector('.node-caption');
   if(caption&&!node.note)caption.hidden=true;
   const state=document.createElement('div');
   state.className='sim-node-state';
   card.append(state);
   const support=document.createElement('div');
   support.className='sim-node-support';
   support.textContent=({
    documented:'Документована функція',bounded:'Обмежена модель',
    experimental:'Очікує на стендову перевірку'
   })[SIMULATION_FUNCTION_SUPPORT[node.code]]??'Непідтримувана функція';
   card.append(support);
  }
  for(const port of card.querySelectorAll('[data-in],[data-out]')){
   const badge=document.createElement('span');
   badge.className='sim-value';
   if(port.dataset.in)badge.dataset.simRead=port.dataset.field;
   else badge.dataset.simOutput=port.dataset.pch;
   port.before(badge);
   if(port.dataset.out){
    const watch=document.createElement('input');
    watch.type='checkbox';
    watch.className='sim-pin-watch';
    watch.dataset.simWatch=port.dataset.pch;
    watch.checked=simulationSession.watched.includes(Number(port.dataset.pch));
    watch.setAttribute('title','Спостерігати за сигналом');
    watch.setAttribute('aria-label','Спостерігати за сигналом · '+point(port.dataset.pch));
    port.before(watch);
   }
   if(node.kind==='source'&&isVirtualPch(node.pch)){
    const focus=document.createElement('button');
    focus.type='button';
    focus.dataset.simFocus=node.pch;
    focus.className='sim-focus';
    focus.textContent=isSimulationDI(node.pch)?'ON / OFF':'Задати';
    if(isSimulationDI(node.pch)){
     focus.dataset.simToggle='';
     focus.setAttribute('aria-label','Перемкнути DI · '+point(node.pch));
    }
    port.before(focus);
   }
  }
 }
 refreshSimulationFbd();
}

function simulationRead(trace,index,node,key){
 const field=fields(node).find(item=>item.key===key);
 const read=index.get(node.slot)?.get(key);
 // Active physical blocks show the sampled operand, including feedback reads.
 if(node.kind==='block'&&trace?.enabled===1&&node.slot<=(simulationSession.period??0))
  return read?.value;
 return field?trace?.currentPch[valueOf(node,field)]:null;
}

function signalAppearance(signal,digital){
 if(signal?.logic==null)return 'unknown';
 if(signal.number==null)return 'partial';
 return digital?(signal.logic?'high':'low'):'numeric';
}

function refreshSimulationFbd(){
 if(!simulationSession)return;
 const {trace}=simulationSession;
 const reads=new Map(),issues=new Map();
 for(const read of trace?.reads??[]){
  if(!reads.has(read.slot))reads.set(read.slot,new Map());
  reads.get(read.slot).set(read.key,read);
 }
 for(const issue of trace?.diagnostics??[]){
  if(issue.slot&&!['unknown-signal','partial-signal','unknown-output','partial-output'].includes(issue.reason)&&!issues.has(issue.slot))
   issues.set(issue.slot,issue.reason);
 }
 const nodes=new Map(project.nodes.map(node=>[node.id,node]));
 for(const card of $('#nodes').querySelectorAll('.node')){
  const node=nodes.get(card.dataset.id);
  if(!node)continue;
  for(const badge of card.querySelectorAll('[data-sim-read],[data-sim-output]')){
   const key=badge.dataset.simRead,pch=Number(badge.dataset.simOutput);
   const signal=key?simulationRead(trace,reads,node,key):trace?.currentPch[pch];
   const field=key?fields(node).find(item=>item.key===key):null;
   const digital=key?field?.signal==='logic'||(field&&isSimulationDigital(valueOf(node,field))):isSimulationDigital(pch);
   const quality=signalAppearance(signal,digital);
   if(badge.dataset.quality!==quality)badge.dataset.quality=quality;
   setSimulationText(badge,simulationSignalText(signal));
  }
  const status=card.querySelector('.sim-node-state');
  if(status){
   const reason=issues.get(node.slot),state=trace?.states[node.slot];
   card.classList.toggle('sim-fault',Boolean(reason));
   const stateKeys=fn(node.code)?.behavior.state??[];
   const stateText=stateKeys.length?stateKeys.map(key=>{
    const value=state?.[key];
    return key+'='+(typeof value==='boolean'?Number(value):value??'?');
   }).join(' · '):'Без стану';
   setSimulationText(status,reason?simulationReason(reason):stateText);
  }
 }
 for(const wire of $('#wires').querySelectorAll('.wire[data-target]')){
  const node=nodes.get(wire.dataset.target),key=wire.dataset.field;
  if(!node)continue;
  const field=fields(node).find(item=>item.key===key);
  const quality=signalAppearance(simulationRead(trace,reads,node,key),
   field?.signal==='logic'||(field&&isSimulationDigital(valueOf(node,field))));
  if(wire.dataset.quality!==quality)wire.dataset.quality=quality;
 }
}

function simulationReason(reason){
 return simulationReasons[reason]??reason;
}

function refreshSimulationUi(){
 const session=simulationSession;
 if(!session)return;
 const {trace,phase}=session;
 const ticks=trace?.endTick??0;
 setSimulationText($('#sim-cycles'),String(trace?.scan??0));
 setSimulationText($('#sim-time'),simulationMilliseconds(ticks));
 setSimulationText($('#sim-period'),session.period===null?'?':simulationMilliseconds(session.period));
 setSimulationText($('#sim-state'),({ready:'Готово',running:'Виконується',paused:'Пауза',stopped:'Зупинено'})[phase]);
 $('#sim-run').disabled=phase==='running'||phase==='paused';
 $('#sim-pause').disabled=phase!=='running'&&phase!=='paused';
 $('#sim-stop').disabled=phase==='ready'||phase==='stopped';
 $('#sim-step').disabled=phase==='running';
 const count=trace?.diagnostics.length??0;
 setSimulationText($('#sim-diagnostic-count'),String(count));
 if(count&&$('#sim-details').dataset.seen!=='true'){
  $('#sim-details').open=true;
  $('#sim-details').dataset.seen='true';
 }
 $('#sim-csv').disabled=!session.history.some(sample=>Object.keys(sample.values).length);
 setSimulationText($('#sim-pause'),phase==='paused'?'Продовжити':'Пауза');
 $('#sim-watch-rows').querySelectorAll('[data-sim-pch]').forEach(row=>{
  const pch=Number(row.dataset.simPch),value=trace?.currentPch[pch],unit=simulationScale[pch];
  setSimulationText(row.querySelector('[data-sim-raw]'),simulationSignalText(value));
  setSimulationText(row.querySelector('[data-sim-units]'),unit&&value?.number!=null?(value.number/10).toFixed(1)+' '+unit:'–');
 });
 drawSimulationChart();
 refreshStimulusLabels();
 const diagnostics=(trace?.diagnostics??[]).map(({slot,key,pch,code,reason})=>
  `<li>${slot?'BL'+slot+' ':''}${key?key+' ':''}${pch!=null?point(pch)+' ':''}${code!=null?'F'+code+' ':''}<span>${esc(simulationReason(reason))}</span>${simulationReason(reason)!==reason?` <small>(${esc(reason)})</small>`:''}</li>`
 ).join('');
 if($('#sim-diagnostics').dataset.content!==diagnostics){
  $('#sim-diagnostics').dataset.content=diagnostics;
  $('#sim-diagnostics').innerHTML=diagnostics;
 }
 refreshSimulationFbd();
}

function simulationFrame(){
 if(simulationSession?.phase!=='running')return;
 executeSimulation(Number($('#sim-speed').value));
 if(simulationSession.phase==='running')simulationTimer=setTimeout(simulationFrame,50);
}

function executeSimulation(count){
 try{
  simulationSession.advance(count);
  $('#sim-error').textContent='';
 }catch(error){
  simulationSession.pause();
  $('#sim-error').textContent=String(error.message);
 }
 refreshSimulationUi();
}

const simulationEditControls='#new,#demo,#import,#title,#enabled,#cycle,#undo,#redo,#export,#file';
function toggleSimulation(){
 if($('#dialog').open)return;
 clearProjectInteraction();
 if(simulationSession){
  clearTimeout(simulationTimer);
  simulationSession=null;
 }else{
  try{simulationSession=createSimulationSession(physicalProgram(project));}
  catch(error){toast(error.message);return;}
  simulationEntryCount++;
  simulationPanel();
  $('#sim-error').textContent='';
 }
 const active=Boolean(simulationSession);
 document.body.classList.toggle('simulation-mode',active);
 $('#simulation-mode').setAttribute('aria-pressed',String(active));
 $('#simulation-mode').setAttribute('title',active?'Повернутися до редагування':'Перейти до симуляції');
 $('#simulation-mode').textContent=active?'SIMULATION':'EDIT';
 $('#simulation-panel').hidden=!active;
 $('.library-editor').hidden=active;
 document.querySelectorAll(simulationEditControls).forEach(button=>button.disabled=active);
 $('#properties').inert=active;
 render();
 refreshSimulationUi();
}

$('#simulation-mode').onclick=toggleSimulation;
$('#sim-run').onclick=()=>{
 if(simulationSession.phase==='stopped')simulationSession.reset({preservePulses:true});
 simulationSession.start();
 simulationFrame();
};
$('#sim-pause').onclick=()=>{
 clearTimeout(simulationTimer);
 if(simulationSession.phase==='running'){
  simulationSession.pause();
  refreshSimulationUi();
 }else{
  simulationSession.start();
  simulationFrame();
 }
};
$('#sim-stop').onclick=()=>{
 clearTimeout(simulationTimer);
 simulationSession.stop();
 refreshSimulationUi();
};
$('#sim-reset').onclick=()=>{
 clearTimeout(simulationTimer);
 simulationSession.reset();
 $('#sim-error').textContent='';
 refreshSimulationUi();
};
$('#sim-step').onclick=()=>{
 if(simulationSession.phase==='stopped')simulationSession.reset({preservePulses:true});
 executeSimulation(1);
};
$('#sim-input-add').onclick=()=>focusSimulationInput(Number($('#sim-input-select').value));
$('#sim-watch-add').onclick=()=>changeSimulationWatch(Number($('#sim-watch-select').value),true);
$('#sim-csv').onclick=()=>{
 const samples=simulationSession.history;
 const channels=[...new Set(samples.flatMap(sample=>Object.keys(sample.values).map(Number)))];
 download('mfc710-simulation.csv',simulationHistoryCsv(samples,channels),'text/csv;charset=utf-8');
};

function changeSimulationWatch(pch,on){
 if(!simulationChannels.includes(pch))return;
 simulationSession.watch(pch,on);
 drawSimulationWatch();
 refreshSimulationUi();
}

function focusSimulationInput(pch){
 if(!isVirtualPch(pch))return;
 if(!simulationInputAddresses.has(pch)){
  simulationInputAddresses.add(pch);
  drawSimulationInputs();
 }
 const input=$('[data-sim-input="'+pch+'"]');
 if(input)input.closest('details').open=true;
 input?.focus();
}

$('#sim-watch-table').onclick=event=>{
 const button=event.target.closest('[data-sim-remove]');
 if(button)changeSimulationWatch(Number(button.dataset.simRemove),false);
};
$('#sim-inputs').onclick=event=>{
 const {simPulse,simClear}=event.target.dataset;
 if(simPulse!==undefined)simulationSession.pulse(Number(simPulse));
 if(simClear!==undefined){
  simulationSession.setInput(Number(simClear),null);
  const input=$('[data-sim-input="'+simClear+'"]');
  if(input.type==='checkbox')input.checked=false;else input.value='';
 }
 refreshStimulusLabels();
};
$('#sim-inputs').oninput=event=>{
 const input=event.target,{simInput,simSlider}=input.dataset;
 if(simInput===undefined&&simSlider===undefined)return;
 const pch=Number(simInput??simSlider);
 const value=isSimulationDI(pch)?Number(input.checked):input.valueAsNumber;
 if(!Number.isSafeInteger(value)){
  if(input.value===''&&!input.validity.badInput)simulationSession.setInput(pch,null);
  input.setCustomValidity(input.validity.badInput||input.value!==''?uiText('Введіть ціле число.').trim():'');
 }else if(input.validity.rangeUnderflow||input.validity.rangeOverflow){
  input.setCustomValidity(uiText('Діапазон AI від 0 до 1000.'));
 }else{
  input.setCustomValidity('');
  simulationSession.setInput(pch,value);
  if(isSimulationAI(pch)){
   const peer=$(simSlider===undefined?'[data-sim-slider="'+pch+'"]':'[data-sim-input="'+pch+'"]');
   peer.value=value;
   peer.setCustomValidity('');
  }
 }
 refreshStimulusLabels();
};

// Capture editor actions before their feature-specific target handlers.
for(const type of ['click','change','pointerdown','contextmenu','keydown','dragstart','dragover','drop','beforeinput']){
 document.addEventListener(type,event=>{
  if(!simulationSession||!event.target.closest)return;
  const focus=event.target.closest('[data-sim-focus]');
  if(focus&&type==='click'){
   event.preventDefault();
   event.stopImmediatePropagation();
   const pch=Number(focus.dataset.simFocus);
   if(focus.dataset.simToggle!==undefined){
    const value=Number(!simulationSession.input(pch));
    simulationSession.setInput(pch,value);
    $('[data-sim-input="'+pch+'"]').checked=Boolean(value);
    refreshStimulusLabels();
   }else focusSimulationInput(pch);
   return;
  }
  if(focus&&type!=='contextmenu')return;
  const watch=event.target.closest('[data-sim-watch]');
  if(watch&&type!=='contextmenu'){
   if(type==='change')changeSimulationWatch(Number(watch.dataset.simWatch),watch.checked);
   if(type==='click'||type==='change'||type==='pointerdown')event.stopImmediatePropagation();
   return;
  }
  const inDiagram=event.target.closest('#viewport');
  const editKey=type==='keydown'&&(event.key==='Delete'||
   ((event.ctrlKey||event.metaKey)&&(event.code==='KeyZ'||['z','я'].includes(event.key.toLowerCase()))));
  const diagramEdit=inDiagram&&((type==='pointerdown'&&event.button===0)||
   ['click','contextmenu','dragstart','dragover','drop','beforeinput'].includes(type)||
   (type==='keydown'&&['Enter',' ','ContextMenu','F10'].includes(event.key)));
  if(editKey&&!event.target.closest('input,select,textarea')||diagramEdit||
     event.target.closest(simulationEditControls+',.library-editor,#properties')){
   event.preventDefault();
   event.stopImmediatePropagation();
  }
 },true);
}
