const LEGACY_SCHEMA='mfc710-plc-studio/1';
const SCHEMA='mfc710-plc-studio/2';
const SNAPSHOT_SCHEMA='mfc710-parameter-snapshot/1';
// Firmware overrides are populated only from an identified drive or manufacturer evidence.
const MFC710_PROFILE={
 documentedCodes:new Set(FUNCTIONS.map(f=>f.code)),
 parameterTableMaxCode:PLC_FUNCTION_TABLE_MAX_CODE,
 firmwareOverrides:new Map()
};
function deviceProfile(device){
 return MFC710_PROFILE.firmwareOverrides.get(device.firmware)??MFC710_PROFILE;
}
function functionConfirmed(project,code){
 const profile=deviceProfile(project.device);
 return profile.documentedCodes.has(code)&&(code<=profile.parameterTableMaxCode||project.extended);
}
function blank(){return {schema:SCHEMA,title:'Новий проєкт',cycle:1,enabled:0,extended:false,device:{model:'MFC710',firmware:null},baseline:null,detachedResources:{},detachedParameters:{},nodes:[]};}
// Kept for existing editor commands. Physical slot and scan period are explicit configuration.
function syncSlots(project){return syncReferences(project);}
function valueOf(n,f){return n.values[f.key];}
function cycleMilliseconds(cycle){
 return Number.isInteger(cycle)&&cycle>=1&&cycle<=50?cycle/5:null;
}
function generatorIntervals(cycle,values){
 if(cycleMilliseconds(cycle)===null)return null;
 const interval=ticks=>Number.isSafeInteger(ticks)&&ticks>=0?ticks*cycle/5:null;
 return {on:interval(values.B),off:interval(values.C)};
}
function validateProject(p){
 const issues=[],err=t=>issues.push({level:'error',text:t}),warn=t=>issues.push({level:'warning',text:t});
 if(![SCHEMA,LEGACY_SCHEMA].includes(p.schema))err('Невідома версія формату проєкту.');
 if(!Number.isInteger(p.cycle)||p.cycle<1||p.cycle>50)err('5.145 має бути цілим числом 1…50.');
 for(const issue of snapshotIssues(p))issues.push(issue);
 const slots=new Set(),constants=new Set(),resources=new Set(),ids=new Set(),sinkparams=new Set();
 const detached=detachedParameterFields(p).filter(f=>f.value!==null||p.enabled===1).map(f=>({
  id:f.param,kind:f.kind,resource:f.resource,param:f.param,values:{[f.key]:f.value}
 }));
 for(const n of [...p.nodes,...detached]){
  if(n.kind==='referenceSend'&&p.nodes.filter(r=>r.kind==='referenceReceive'&&r.referenceId===n.id).length>1)err('Передавач '+n.id+' має більше одного приймача. Створіть окремі пари посилань.');
  if(n.kind==='referenceReceive'&&referenceConsumers(p,n.id).length>1)err('Приймач '+n.id+' має більше одного підключення. Створіть окремі пари посилань.');
  if(ids.has(n.id))err('Повторний ідентифікатор блока.');ids.add(n.id);
  if(n.kind==='referenceReceive'&&n.pch===-1)err('Посилання «'+referenceName(p,n)+'» має відсутнє джерело або циклічне посилання.');
  if(n.kind==='block'){
   const f=fn(n.code);if(!f){err('Невідома функція '+n.code);continue;}
   if(!Number.isInteger(n.slot)||n.slot<1||n.slot>48)err('Номер блоку поза 1…48.');
   if(slots.has(n.slot))err('Слот '+n.slot+' використано двічі.');slots.add(n.slot);
   if(p.cycle!==null&&n.slot>p.cycle)warn('Блок '+n.slot+' не виконуватиметься: його номер перевищує 5.145.');
   if(f.compatibility.maxInstances===1){if(resources.has(f.resource.id))err('Функція '+n.code+' допускає один спільний ресурс.');resources.add(f.resource.id);}
   if(!functionConfirmed(p,n.code))err('Функція '+n.code+': підтримку потрібно перевірити через суперечність додатків B і C.');
   if(f.behavior.external&&f.behavior.external!=='readParameter')warn('Блок '+n.slot+': перевірте адресацію, роль master / адаптер і налаштування мережі; редактор не перевіряє фізичний зв’язок.');
   const valid=f.validation;
   if(valid.distinctBounds&&n.values.B===n.values.C)err('Блок '+n.slot+': C = B призводить до ділення на нуль.');
   if(valid.nonzeroPch&&constantValue(p,n.values[valid.nonzeroPch])===0)err('Блок '+n.slot+': дільник c дорівнює нулю.');
   if(valid.orderedBounds&&n.values.B>n.values.C)warn('Блок '+n.slot+': B > C; перевірте задум і допустимість діапазону.');
   if(valid.positiveLiteral&&n.values[valid.positiveLiteral]<=0)err('Блок '+n.slot+': дільник C має бути додатним.');
   if(f.behavior.timing?.period==='T'&&!f.resource)warn('Блок '+n.slot+': час залежить від T = 5.145 × 0,2 мс. Межі числових входів не конкретизовані в додатку B; перевірте їх на ПЧ.');
   if(valid.orderedCoordinates){for(let i=0;i<4;i++)if(n.values['X'+i]>n.values['X'+(i+1)])err('Формувач кривої: порушено X1 ≤ X2 ≤ X3 ≤ X4 ≤ X5.');}
  }
  if(n.kind==='constant'){if(!Number.isInteger(n.resource)||n.resource<0||n.resource>=programmedConstants.count)err('Номер сталої поза 1…24.');if(constants.has(n.resource))err('Повторний ресурс сталої.');constants.add(n.resource);}
  if(n.kind==='source'&&!Object.hasOwn(PCH,n.pch))err('Непідтверджена або резервна PCH '+n.pch+'.');
  if(n.kind==='sink'){
   if(!SINKS.some(s=>s.param===n.param))err('Непідтверджене призначення '+n.param);
   if(sinkparams.has(n.param))err('Параметр '+n.param+' призначено двічі.');sinkparams.add(n.param);
  }
  if(n.kind==='block'&&!fn(n.code))continue;
  for(const f of fields(n)){
   const v=valueOf(n,f);if(!Number.isFinite(v)||!Number.isInteger(v)){err((n.label||n.id)+' · '+f.label+': потрібне ціле число.');continue;}
   if(f.type==='pch'){
    if(n.disconnected?.includes(f.key)&&(v!==0||n.links?.[f.key]))err('Конфлікт даних FBD / PLC: '+n.id+' / '+f.key);
    if(!Object.hasOwn(PCH,v)){err((n.label||n.id)+' · '+f.label+': PCH '+v+' відсутня в підтвердженому каталозі.');continue;}
    if(v>=plcSlots.firstPch&&v<plcSlots.firstPch+plcSlots.count){
     const src=p.nodes.find(b=>b.kind==='block'&&slotPch(b.slot)===v);
     if(!src)err('Посилання '+point(v)+' веде на блок, відсутній у проєкті.');
     else if(!outputs(src).includes(v))warn(point(v)+': поведінка фізичного виходу цієї функції не підтверджена.');
     else if(n.kind==='block'&&src.slot>=n.slot)warn('Блок '+n.slot+' читає '+point(v)+' зі свого або пізнішого слоту. Ядро читає значення попереднього циклу за непідтвердженою політикою.');
    }
    if(constantParam(v)&&!Number.isSafeInteger(constantValue(p,v)))err(point(v)+': додайте відповідну сталу, щоб її значення потрапило в експорт.');
    const owner=sharedOutputOwner(v);
    if(owner&&!p.nodes.some(b=>b.kind==='block'&&b.code===owner.code))err(point(v)+': відсутній блок активації відповідного ресурсу.');
    else if(owner&&Number.isInteger(p.cycle)&&p.nodes.some(b=>b.kind==='block'&&b.code===owner.code&&b.slot>p.cycle))
     warn(point(v)+': блок активації понад 5.145.');
    if(v>=448)warn(point(v)+': необхідний опціональний модуль розширення.');
   }else if(v<f.editorMin||v>f.editorMax)err((n.label||n.id)+' · '+f.label+': значення поза '+f.editorMin+'…'+f.editorMax+'.');
  }
 }
 if(p.extended&&p.nodes.some(n=>fn(n.code)?.compatibility.requiresConfirmation))warn('Експорт функцій >39 дозволено користувачем після перевірки підтримки; документ містить суперечність.');
 return issues;
}
function constantParam(pch){
 const resource=pch-programmedConstants.firstPch;
 return Number.isInteger(resource)&&resource>=0&&resource<programmedConstants.count?'5.'+(programmedConstants.firstParam+resource):null;
}
function constantValue(p,pch){
 if(pch===0||pch===126)return 0;
 if(pch===147)return 1000;
 const node=p.nodes.find(n=>n.kind==='constant'&&n.resource===pch-programmedConstants.firstPch);
 return node?node.values.value:p.detachedParameters?.[constantParam(pch)];
}
function compile(p){
 // Inputs are resolved when a connection changes; compilation is read-only.
 const issues=validateProject(p);if(issues.some(x=>x.level==='error'))return {issues,rows:[]};
 const rows=[{param:'5.144',value:0,description:'Вимкнути PLC перед введенням конфігурації',source:'с.64,108',phase:'1 · Підготовка'}];
 const detached=detachedParameterFields(p);
 if(p.nodes.some(n=>n.kind==='sink')||detached.some(f=>f.category==='Binding'&&Number.isSafeInteger(f.value))){
 rows.unshift({param:'4.2',value:1,description:'Ввести код доступу AL2 і підтвердити Enter. Заводський код 1; якщо змінено – використати чинний код',source:'с.26–27',phase:'1 · Підготовка'});
 rows.splice(1,0,{param:'4.6',value:1,description:'Увімкнути повні покажчики після введення коду доступу',source:'с.61',phase:'1 · Підготовка'});
 }
 for(const {node,field,param,value} of programEntries(p)){
  let description,source;
  if(!field){
   description='Блок '+node.slot+' · '+fn(node.code).name;
   source='с.'+fn(node.code).page+';64';
  }else{
   description=(node.label||node.id)+' · '+field.label;
   if(field.type==='pch')description+=' ← '+point(value)+' · '+PCH[value];
   source=node.kind==='block'?'с.'+fn(node.code).page+';64–66;105–109':
    node.kind==='constant'?'с.67,108':'с.'+SINKS.find(s=>s.param===param)?.page;
  }
  rows.push({param,value,description,source,phase:'2 · Конфігурація'});
 }
 for(const f of detached)if(Number.isSafeInteger(f.value))
  rows.push({param:f.param,value:f.value,description:f.description,source:f.source,phase:'2 · Конфігурація'});
 rows.push({param:'5.145',value:p.cycle,description:'Межа виконання; T = '+cycleMilliseconds(p.cycle).toFixed(1)+' мс',source:'с.64,108',phase:'3 · Цикл'});
 rows.push({param:'5.144',value:p.enabled,description:p.enabled===1?'Увімкнути PLC після перевірки введених значень':'Залишити PLC вимкненим',source:'с.64,108',phase:'4 · Увімкнення'});
 return {issues,rows};
}
// Documented pointer fields only. Adjacent mode, scale and inversion parameters
// in a drive dump remain opaque unless listed independently in this catalogue.
const SINKS=[
 {param:'1.36',name:'Вибір динаміки',page:67},
 {param:'2.1',name:'B Ctrl.unit',page:91},
 {param:'2.2',name:'Задатчик A',page:91},{param:'2.3',name:'Задатчик B',page:91},
 {param:'2.4',name:'Start A',page:91},{param:'2.5',name:'Start B',page:91},
 {param:'2.6',name:'Dir. A',page:91},{param:'2.7',name:'Dir. B',page:91},
 {param:'2.80',name:'Out.A1 Src',page:95},{param:'2.81',name:'Out.A2 Src',page:95},
 ...Array.from({length:8},(_,i)=>({param:'2.'+(90+i),name:'K'+(1+Math.floor(i/2))+' funct. '+(1+i%2),page:97}))
];
function detachableParameter(param){
 const sink=SINKS.find(s=>s.param===param);
 if(sink)return {kind:'sink',param,key:'input',category:'Binding',description:sink.name,source:'с.'+sink.page};
 const resource=Number(param.split('.')[1])-programmedConstants.firstParam;
 if(constantParam(programmedConstants.firstPch+resource)===param)
  return {kind:'constant',resource,key:'value',category:'PLC',description:point(programmedConstants.firstPch+resource),source:'с.67,108'};
 return null;
}
function detachedParameterFields(p){
 return Object.entries(p.detachedParameters??{}).map(([param,value])=>{
  const field=detachableParameter(param);
  return {...field,param,value,description:field.description+' · без вузла FBD'};
 });
}
// Vendor adapters must recognize a verified file format and return a native snapshot.
// No proprietary TWERD format is registered without a reference export.
function openOfflineFile(text,adapters=[]){
 for(const adapter of adapters)if(adapter.matches(text))return decodeSnapshot(adapter.toSnapshot(text));
 return parseProject(text);
}
function parseProject(text){
 let p=JSON.parse(text);
 if(p?.schema===SNAPSHOT_SCHEMA)return decodeSnapshot(p);
 const encodedDocument=p?.schema===SCHEMA && !!p.plc;
 if(encodedDocument)p=fromDocument(p);
 const legacy=p?.schema===LEGACY_SCHEMA && Array.isArray(p.nodes);
 if(legacy){
  p={...p,schema:SCHEMA,device:{model:'MFC710',firmware:null},baseline:null,
   enabled:p.nodes.some(n=>n?.kind==='block')?1:0,migrated:true};
 }
 const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
 const validId=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);
 const invalid=()=>{throw Error('Некоректний елемент проєкту.');};
 if(!record(p)||p.schema!==SCHEMA||!Array.isArray(p.nodes)||p.nodes.length>2000||typeof p.title!=='string'||!(p.cycle===null||Number.isInteger(p.cycle)&&p.cycle>=1&&p.cycle<=50)||![null,0,1].includes(p.enabled)||typeof p.extended!=='boolean')throw Error('Непідтримуваний формат проєкту.');
 validateDevice(p.device);
 if(p.baseline!==null)validateSnapshot(p.baseline);
 p.detachedParameters??={};
 if(!record(p.detachedParameters)||Object.entries(p.detachedParameters).some(([param,value])=>
  !detachableParameter(param)||!Object.hasOwn(p.baseline?.parameters??{},param)||
  !(value===null||Number.isSafeInteger(value))))invalid();
 const ids=new Set();
 for(const n of p.nodes){
  if(!record(n)||!['source','constant','block','sink','referenceSend','referenceReceive','comment'].includes(n.kind)||!validId(n.id)||ids.has(n.id)||!record(n.values)||!Number.isFinite(n.x)||!Number.isFinite(n.y))invalid();
  ids.add(n.id);
  if((n.label!==undefined&&typeof n.label!=='string')||(n.note!==undefined&&typeof n.note!=='string')||Object.values(n.values).some(value=>!Number.isFinite(value)))invalid();
  if(n.kind==='block'&&(!Number.isInteger(n.code)||(!fn(n.code)&&p.baseline?.parameters[slotAddress(n.slot)]!==n.code)||!Number.isInteger(n.slot)||n.slot<1||n.slot>48))invalid();
  if(n.kind==='constant'&&(!Number.isInteger(n.resource)||n.resource<0||n.resource>=programmedConstants.count))invalid();
  if(n.kind==='source'&&(!Number.isInteger(n.pch)||!Object.hasOwn(PCH,n.pch)))invalid();
  if(n.kind==='sink'&&!SINKS.some(s=>s.param===n.param))invalid();
  if(n.kind==='comment'&&((n.width!==undefined&&(!Number.isFinite(n.width)||n.width<160||n.width>1000))||(n.height!==undefined&&(!Number.isFinite(n.height)||n.height<100||n.height>2000))))invalid();
  // v1 valueOf() exported zero for an omitted operand. Keep that format's
  // documented-by-code behavior only when migrating a genuine editor file.
  if(legacy)for(const field of fields(n))if(!Object.hasOwn(n.values,field.key))n.values[field.key]=0;
  const inputs=new Set(fields(n).filter(f=>f.type==='pch').map(f=>f.key));
  if(n.disconnected!==undefined&&(!Array.isArray(n.disconnected)||n.disconnected.some(key=>!inputs.has(key))))invalid();
  if(n.referenceId!==undefined&&(typeof n.referenceId!=='string'||(n.referenceId!==''&&!validId(n.referenceId))))invalid();
  if(n.links!==undefined&&(!record(n.links)||Object.entries(n.links).some(([key,link])=>!inputs.has(key)||!record(link)||!validId(link.id)||!Number.isInteger(link.pch))))invalid();
  for(const key of [...(n.disconnected??[])]){
   if(n.values[key]===0&&!n.links?.[key])continue;
   if(!legacy)throw Error('Конфлікт даних FBD / PLC: '+n.id+' / '+key);
   n.disconnected=n.disconnected.filter(field=>field!==key);
   if(n.links)delete n.links[key];
   if(n.wireRoutes)delete n.wireRoutes[key];
   p.migrationLinkConflicts=true;
  }
  if(n.wireRoutes!==undefined&&(!record(n.wireRoutes)||Object.entries(n.wireRoutes).some(([key,route])=>!inputs.has(key)||!(Array.isArray(route)?route.length<=40&&route.every(point=>record(point)&&Number.isFinite(point.x)&&Number.isFinite(point.y)):record(route)&&Number.isFinite(route.x)&&Number.isFinite(route.y)))))invalid();
 }
 const electrical=p.nodes.filter(n=>n.kind==='sink'||n.kind==='block'||n.kind==='referenceSend').map(n=>[n,{...n.values}]);
 for(const {node,param} of programEntries(p)){
  if((node.kind==='sink'||node.kind==='constant')&&Object.hasOwn(p.detachedParameters,param))invalid();
 }
 const normalized=normalizeReferenceConnections(p);
 for(const senders of [true,false]){
  for(const [node,values] of electrical){
   if((node.kind==='referenceSend')!==senders)continue;
   for(const f of fields(node)){
    if(f.type!=='pch'||node.values[f.key]===values[f.key])continue;
    if(!legacy)throw Error('Конфлікт даних FBD / PLC: '+node.id+' / '+f.key);
    // A stale v1 graphic ID must not silently replace the saved physical address.
    node.values[f.key]=values[f.key];
    if(node.links)delete node.links[f.key];
    if(node.wireRoutes)delete node.wireRoutes[f.key];
    if(node.disconnected)node.disconnected=node.disconnected.filter(key=>key!==f.key);
    normalized.migrationLinkConflicts=true;
   }
  }
  if(senders&&legacy&&normalized.migrationLinkConflicts)syncReferences(normalized);
 }
 if(normalized.nodes.length>2000)throw Error('Проєкт перевищує обмеження 2000 елементів після оновлення посилань.');
 return normalized;
}
function toCSV(rows){return '\uFEFF'+[['Етап','Параметр','Значення','Призначення','Джерело'].map(text=>typeof translatedText==='function'?translatedText(text):text),...rows.map(r=>[r.phase,r.param,r.value,r.description,r.source])].map(r=>r.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(';')).join('\r\n');}
if(typeof module!=='undefined')module.exports={blank,validateProject,compile,parseProject,toCSV,SINKS,projectDocument,openOfflineFile,decodeSnapshot,configurationFields,compareParameters,targetSnapshot};

// A project file separates PLC data from drawing data. The editor joins them by ID
// for interaction; both compiler and snapshot encoder use the same typed field catalogue.
const functionalKeys=['kind','code','slot','resource','param','pch','values'];
const drawingKeys=['x','y','width','height','label','note','wireRoutes','disconnected','links','referenceId'];
function projectDocument(p){
 const elements=[],drawing=[],resources={...p.detachedResources};
 for(const n of p.nodes){
  const graphic={id:n.id};
  for(const key of drawingKeys)if(Object.hasOwn(n,key))graphic[key]=n[key];
  if(n.kind==='comment'||isReference(n)){
   for(const key of functionalKeys)if(Object.hasOwn(n,key))graphic[key]=n[key];
  }else{
   const element={id:n.id};
   for(const key of functionalKeys)if(Object.hasOwn(n,key))element[key]=n[key];
   if(n.kind==='block'&&sharedResourceCodes.includes(n.code)){
    resources[n.code]=n.values;
    delete element.values;
   }
   elements.push(element);
  }
  drawing.push(graphic);
 }
 return {schema:SCHEMA,title:p.title,device:p.device,plc:{enabled:p.enabled,cycle:p.cycle,elements,resources,detachedParameters:p.detachedParameters??{}},
  drawing,baseline:p.baseline,extended:p.extended,migrated:p.migrated===true,migrationLinkConflicts:p.migrationLinkConflicts===true};
}
function fromDocument(d){
 if(!Array.isArray(d.drawing)||!Array.isArray(d.plc.elements)||d.drawing.length>2000||d.plc.elements.length>2000)
  throw Error('Некоректна структура FBD.');
 const elements=new Map(d.plc.elements.map(n=>[n.id,n]));
 const resources=d.plc.resources??{};
 if(typeof resources!=='object'||Array.isArray(resources))throw Error('Некоректна конфігурація ресурсів PLC.');
 for(const [key,values] of Object.entries(resources)){
  const code=Number(key),keys=new Set(fields({kind:'block',code,slot:1}).map(f=>f.key));
  if(!sharedResourceCodes.includes(code)||String(code)!==key||!values||typeof values!=='object'||Array.isArray(values)||
   Object.entries(values).some(([k,v])=>!keys.has(k)||!Number.isSafeInteger(v)))throw Error('Некоректна конфігурація ресурсів PLC.');
 }
 const detachedResources={...resources};
 if(elements.size!==d.plc.elements.length)throw Error('Повторний ID.');
 const nodes=d.drawing.map(g=>{
  const element=elements.get(g.id);
  if(!element){
   if(!['comment','referenceSend','referenceReceive'].includes(g.kind))throw Error('Відсутній елемент PLC.');
   return g;
  }
  if(Object.keys(g).some(key=>key!=='id'&&!drawingKeys.includes(key))||
     Object.keys(element).some(key=>key!=='id'&&!functionalKeys.includes(key)))throw Error('Конфлікт даних FBD / PLC.');
  elements.delete(g.id);
  if(element.kind==='block'&&Object.hasOwn(resources,element.code)){
   if(Object.hasOwn(element,'values'))throw Error('Конфлікт даних FBD / PLC.');
   delete detachedResources[element.code];
   return {...element,values:resources[element.code],...g};
  }
  return {...element,...g};
 });
 if(elements.size)throw Error('Відсутній елемент FBD.');
 return {...blank(),schema:d.schema,title:d.title,device:d.device,extended:d.extended,
  enabled:d.plc.enabled,cycle:d.plc.cycle,nodes,detachedResources,detachedParameters:d.plc.detachedParameters,baseline:d.baseline,migrated:d.migrated===true,migrationLinkConflicts:d.migrationLinkConflicts===true};
}
function duplicatePhysicalBlock(p,source,id,slot){
 const definition=fn(source.code);
 if(!definition||definition.compatibility.maxInstances===1)throw Error('Цей ресурс неможливо скопіювати.');
 if(!slot||p.nodes.some(n=>n.id===id||n.kind==='block'&&n.slot===slot)||slot!==freePhysicalSlot(p))throw Error('Потрібен вільний слот 1…48.');
 const copy={...JSON.parse(JSON.stringify(source)),id,slot,x:source.x+60,y:source.y+80};
 delete copy.wireRoutes;
 for(const f of fields(copy))if(f.type==='pch'){
  const link=copy.links?.[f.key];
  // A virtual receiver has capacity one. The copy uses the same physical signal.
  if(link&&p.nodes.some(n=>n.id===link.id&&n.kind==='referenceReceive'))delete copy.links[f.key];
  if(copy.values[f.key]===255+source.slot){
   copy.values[f.key]=255+slot;
   if(copy.links?.[f.key])copy.links[f.key]={id,pch:255+slot};
  }
 }
 p.nodes.push(copy);return copy;
}
function slotAddress(slot){return slotOperandParam(slot);}
function validateDevice(device){
 if(!device||device.model!=='MFC710'||!(device.firmware===null||typeof device.firmware==='string'))
  throw Error('Потрібна модель MFC710 та версія ПЗ або null.');
}
function validateSnapshot(s){
 validateDevice(s.device);
 if(s.schema!==SNAPSHOT_SCHEMA||!s.parameters||typeof s.parameters!=='object'||Array.isArray(s.parameters))
  throw Error('Некоректний знімок параметрів.');
 for(const [address,raw] of Object.entries(s.parameters)){
  if(!/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(address)||!(raw===null||typeof raw==='string'||Number.isFinite(raw)&&Math.abs(raw)<=Number.MAX_SAFE_INTEGER))
   throw Error('Некоректний параметр: '+address);
 }
}
function decodeSnapshot(s){
 validateSnapshot(s);
 const p=blank(),words=s.parameters;
 p.baseline=JSON.parse(JSON.stringify(s));p.device={...s.device};
 p.title='MFC710';p.cycle=Number.isInteger(words['5.145'])&&words['5.145']>=1&&words['5.145']<=50?words['5.145']:null;
 p.enabled=[0,1].includes(words['5.144'])?words['5.144']:null;
 function append(node){
  node.values={};
  for(const field of fields(node)){
   const value=words[field.param];
   if(Number.isSafeInteger(value))node.values[field.key]=value;
  }
  p.nodes.push(node);
 }
 for(let slot=1;slot<=48;slot++){
  const code=words[slotAddress(slot)];
  if(Number.isSafeInteger(code))append({kind:'block',slot,code,id:'bl'+slot});
 }
 // Resource parameters belong to group 5 even when no group 6 block calls them.
 for(const code of sharedResourceCodes){
  if(p.nodes.some(n=>n.code===code))continue;
  const values={};
  for(const f of fields({kind:'block',code,slot:1}))if(Number.isSafeInteger(words[f.param]))values[f.key]=words[f.param];
  if(Object.keys(values).length)p.detachedResources[code]=values;
 }
 for(let resource=0;resource<programmedConstants.count;resource++)if(Object.hasOwn(words,'5.'+(programmedConstants.firstParam+resource)))
  append({kind:'constant',resource,id:'constant'+resource});
 for(const sink of SINKS)if(Object.hasOwn(words,sink.param))append({kind:'sink',param:sink.param,id:'sink'+sink.param.replace('.','_')});
 const sources=new Map();
 for(const n of p.nodes)for(const pch of outputs(n))sources.set(pch,n);
 for(const n of [...p.nodes])for(const f of fields(n)){
  if(f.type!=='pch')continue;
  const pch=n.values[f.key];
  if(!Object.hasOwn(PCH,pch))continue;
  if(!sources.has(pch)&&!(pch>=256&&pch<=343)){
   const source={kind:'source',id:'pch'+pch,pch};append(source);sources.set(pch,source);
  }
  if(sources.has(pch))(n.links??={})[f.key]={id:sources.get(pch).id,pch};
 }
 const inputs=p.nodes.filter(node=>node.kind==='source'||node.kind==='constant');
 const blocks=p.nodes.filter(node=>node.kind==='block');
 const assignments=p.nodes.filter(node=>node.kind==='sink');
 const blockLeft=60+Math.max(1,Math.ceil(inputs.length/12))*260;
 const blockColumns=Math.min(4,Math.max(1,Math.ceil(blocks.length/3)));
 inputs.forEach((node,i)=>Object.assign(node,{x:60+Math.floor(i/12)*260,y:60+(i%12)*120}));
 blocks.forEach((node,i)=>Object.assign(node,{x:blockLeft+(i%blockColumns)*365,y:60+Math.floor(i/blockColumns)*470}));
 assignments.forEach((node,i)=>Object.assign(node,{x:blockLeft+blockColumns*365,y:60+i*145}));
 return p;
}
function baselineSlot(p,slot){
 const words=p.baseline?.parameters;
 if(!words)return false;
 for(let i=0;i<4;i++)if(Object.hasOwn(words,slotOperandParam(slot,i)))return true;
 return false;
}
function unreadBaselineSlot(p,slot){
 return baselineSlot(p,slot)&&!Number.isSafeInteger(p.baseline.parameters[slotAddress(slot)]);
}
function freePhysicalSlot(p){
 for(let slot=1;slot<=48;slot++)if(!p.nodes.some(n=>n.kind==='block'&&n.slot===slot)&&
  !unreadBaselineSlot(p,slot))return slot;
 return null;
}
function snapshotIssues(p){
 const issues=[];
 if(p.enabled!==0&&p.enabled!==1)issues.push({level:'error',text:'5.144: цільове значення невідоме.'});
 if(p.enabled===1&&cycleMilliseconds(p.cycle)!==null){
  const gaps=missingActiveTargetSlots(p);
  if(gaps.length)issues.push({level:'error',text:'5.144: неповний цільовий образ активних слотів: '+gaps.map(slot=>'BL'+slot).join(', ')});
 }
 if(p.migrated)issues.push({level:'warning',text:'JSON v1: збережено записані слоти й цикл. Раніше втрачені адреси невідомі. 5.144 відповідає попередній таблиці експорту.'});
 if(p.migrationLinkConflicts)issues.push({level:'warning',text:'JSON v1: частина графічних зв’язків суперечила записаним PCH. Збережено фізичні адреси.'});
 if(!p.baseline)return issues;
 if(p.device.firmware)issues.push({level:'warning',text:'Підтримку прошивки потрібно перевірити: '+p.device.firmware});
 if(unreadActiveSlots(p).length)issues.push({level:'warning',text:'Неповний знімок: BL '+unreadActiveSlots(p).join(', ')});
 if(!p.device.firmware)issues.push({level:'warning',text:'Версія ПЗ не вказана.'});
 const known=new Set(configurationFields(p).map(f=>f.param));
 const opaque=Object.keys(p.baseline.parameters).filter(a=>!known.has(a));
 for(const f of detachedParameterFields(p))issues.push({level:'warning',text:f.param+' · '+f.description+' = '+(f.value??'?')});
 for(const param of opaque.filter(detachableParameter))
  issues.push({level:'error',text:param+': параметр зі знімка відсутній у FBD. Відновіть вузол через Δ PLC або імпортуйте початковий знімок.'});
 if(opaque.length)issues.push({level:'warning',text:'Сирі або невикористані параметри: '+opaque.join(', ')});
 for(let slot=1;slot<=48;slot++)if(unreadBaselineSlot(p,slot))
  issues.push({level:'warning',text:'BL'+slot+': початковий код функції не прочитано.'});
 return issues;
}
function missingActiveTargetSlots(p){
 const blocks=new Map(p.nodes.filter(n=>n.kind==='block').map(n=>[n.slot,n]));
 return Array.from({length:Math.min(p.cycle,plcSlots.count)},(_,i)=>i+1).filter(slot=>{
  const block=blocks.get(slot);
  return !block||!fn(block.code)||fields(block).some(field=>!Number.isSafeInteger(block.values[field.key]));
 });
}
// Descriptors reference only physical configuration. Labels and geometry never enter a comparison.
function* programEntries(p){
 const order={constant:0,block:1,sink:2};
 const nodes=p.nodes.filter(n=>Object.hasOwn(order,n.kind)).sort((a,b)=>
  order[a.kind]-order[b.kind]||(a.slot??a.resource??0)-(b.slot??b.resource??0));
 for(const node of nodes){
  if(node.kind==='block')yield {node,param:slotAddress(node.slot),value:node.code};
  for(const field of fields(node))yield {node,field,param:field.param,value:node.values[field.key]};
 }
}
function configurationFields(p){
 const result=[{param:'5.144',value:p.enabled,category:'PLC',description:'PLC enable'},
  {param:'5.145',value:p.cycle,category:'PLC',description:'PLC cycle'}];
 for(const {node,field,param,value} of programEntries(p)){
  const category=node.kind==='sink'?'Binding':'PLC';
  const name=node.kind==='block'?'BL'+node.slot:node.kind==='constant'?'PCH.'+(320+node.resource):node.param;
  const confirmed=node.kind!=='block'||functionConfirmed(p,node.code);
  result.push({param,value,category,confirmed,description:field?name+' '+field.key:name});
 }
 for(const [key,values] of Object.entries(p.detachedResources??{})){
  const code=Number(key);
  for(const field of fields({kind:'block',code,slot:1}))if(Object.hasOwn(values,field.key))
   result.push({param:field.param,value:values[field.key],category:'PLC',confirmed:functionConfirmed(p,code),description:fn(code).name+' '+field.key});
 }
 result.push(...detachedParameterFields(p));
 return result.sort((a,b)=>{
  const [ga,ia]=a.param.split('.').map(Number),[gb,ib]=b.param.split('.').map(Number);
  return ga-gb||ia-ib;
 });
}
function unreadActiveSlots(p){
 const words=p.baseline?.parameters??{},slots=[];
 for(let slot=1;slot<=Math.min(p.cycle??48,48);slot++)if(!Number.isSafeInteger(words[slotAddress(slot)]))slots.push(slot);
 return slots;
}
function compareParameters(p){
 const before=p.baseline?.parameters??{},changes=[],unverified=[],retained=[];
 const issues=validateProject(p);
 const fields=configurationFields(p);
 for(const field of fields){
  const detached=Object.hasOwn(p.detachedParameters??{},field.param);
  if(before[field.param]===field.value&&Object.hasOwn(before,field.param)&&(!detached||Number.isSafeInteger(field.value))){
   if(detached)retained.push({...field,before:before[field.param]});
   continue;
  }
  const row={...field,before:before[field.param],impact:field.category==='Binding'?'Зовнішня прив’язка ПЧ':
   field.param==='5.145'?'Час і межа виконання':'Логіка PLC'};
  row.reason=Number.isSafeInteger(row.before)?'Редагування конфігурації':'Немає початкового значення';
  if(!Number.isSafeInteger(field.value)||!Number.isSafeInteger(row.before)||field.confirmed===false)unverified.push(row);
  else changes.push(row);
 }
 const unreadSlots=unreadActiveSlots(p);
 const complete=!!p.baseline&&!issues.some(i=>i.level==='error')&&!unverified.length&&!unreadSlots.length;
 const hiddenParameters=Object.keys(before).filter(param=>detachableParameter(param)&&!fields.some(f=>f.param===param));
 return {changes,unverified,retained,hiddenParameters,issues,unreadSlots,complete};
}
function targetSnapshot(p){
 const diff=compareParameters(p);
 const errors=diff.issues.filter(i=>i.level==='error');
 if(p.enabled===1&&errors.length)throw Error(errors.map(i=>i.text).join('\n'));
 if(p.baseline){
  // Compare the decoded projections, so an unread or undecodable word is never
  // mistaken for an explicit edit. The original representation stays intact.
  const initial=configurationFields(decodeSnapshot(p.baseline));
  const target=configurationFields(p);
  if(initial.length===target.length&&initial.every((f,i)=>f.param===target[i].param&&f.value===target[i].value))
   return JSON.parse(JSON.stringify(p.baseline));
 }
 if(errors.length)throw Error(errors.map(i=>i.text).join('\n'));
 const parameters={...p.baseline?.parameters};
 for(const field of configurationFields(p))if(Number.isSafeInteger(field.value))parameters[field.param]=field.value;
 return {...p.baseline,schema:SNAPSHOT_SCHEMA,device:{...p.device},parameters};
}
function movePhysicalSlot(p,node,slot,{replaceUnread=false}={}){
 if(!Number.isInteger(slot)||slot<1||slot>48||p.nodes.some(n=>n!==node&&n.kind==='block'&&n.slot===slot)||
   !replaceUnread&&unreadBaselineSlot(p,slot))throw Error('Потрібен вільний слот 1…48.');
 const old=255+node.slot,next=255+slot;
 node.slot=slot;
 for(const n of p.nodes){
  if(n.kind==='sink'&&n.values.input===old){
   if(n.links)delete n.links.input;
   if(n.wireRoutes)delete n.wireRoutes.input;
   continue;
  }
  if(n.kind==='source'&&n.pch===old)n.pch=next;
  for(const f of fields(n))if(f.type==='pch'&&n.values[f.key]===old){
   n.values[f.key]=next;
   if(n.links?.[f.key])n.links[f.key].pch=next;
  }
 }
 syncReferences(p);
}
