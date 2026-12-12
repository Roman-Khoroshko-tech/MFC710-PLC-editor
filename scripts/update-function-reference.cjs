const fs=require('node:fs');
const path=require('node:path');
const {FUNCTIONS}=require('../src/catalog.js');
const {SIMULATION_FUNCTION_SUPPORT}=require('../src/simulator.js');
const target=path.resolve(__dirname,'../MFC710-PLC-Function-Library.md');
const marker=/<!-- function-matrix:start -->[\s\S]*?<!-- function-matrix:end -->/;
const cell=value=>String(value??'–').replaceAll('|','\\|');
const row=cells=>'| '+cells.map(cell).join(' | ')+' |';
const pch=p=>p.addressing==='slot'?'OUT слоту':p.id+' '+p.pch;
const confidence={documented:'Док.',partial:'Частк.',conflicting:'Супер.'};
const status={complete:'Повна',bounded:'Обмежена',unavailable:'Опис'};
const cyclicStatus={documented:'Документована',bounded:'Обмежена',unsupported:'Непідтримувана'};
const timeFields={
 period:['Цикл PLC','мс'],pulse:['Тривалість імпульсу','мс'],minTrigger:['Мінімальна тривалість тригера','мс'],
 maxLatency:['Максимальна затримка','мс'],on:['Тривалість ON','мс'],off:['Тривалість OFF','мс'],
 first:['Перша затримка','мс'],second:['Друга затримка','мс'],delay:['Затримка перемикання','мс'],
 constant:['Стала часу фільтра','мс'],sample:['Крок оновлення OUT','мс'],
 minClockPeriodMs:['Мінімальний період CLK','мс'],durationUnitMs:['Крок тривалості стану','мс']
};
const operand=p=>[
 p.key,p.param?'('+p.param+')':'',p.kind==='pch'?'PCH':p.kind,p.role,p.unit??'',
 p.min===undefined?'':p.min+'…'+p.max+(p.boundsEvidence==='editor'?' (редактор)':'')
].filter(Boolean).join(' ');
const table=[
 '<!-- function-matrix:start -->',
 row(['Код і назва','Операнди','Виходи','Правило і стан','Джерело UA / EN / PL','FBD / I/E','Ізольоване обчислення','Циклічна симуляція','Стендова перевірка']),
 row(Array(9).fill('---')),
 ...FUNCTIONS.map(f=>{
  const b=f.behavior;
  const state=b.state.length?' Пам’ять: '+b.state.join(', ')+'.':'';
  const timing=b.timing?' Час: '+Object.entries(b.timing).map(([key,value])=>{
   const [label,unit]=timeFields[key];
   return label+' = '+(key==='period'&&value==='T'?'T = 5.145 × 0,2':value)+' '+unit;
  }).join(' · ')+'.':'';
  const range=b.outputRange?' Межі OUT: '+b.outputRange.join('…')+'.':'';
  const initial=b.initial?' '+b.initial:'';
  const sources=f.sources.slice(0,3).map(s=>s.page).join(' / ')+(f.sources.length>3?' + §'+f.sources[3].section:'');
  const gaps=[...b.gaps,...(f.compatibility.requiresConfirmation?['Доступність за ПЗ.']:[])];
  return row([f.code+' '+f.name,f.operands.map(operand).join('<br>')||'–',
   f.outputPorts.map(pch).join(', ')||'–',b.algorithm+state+timing+range+initial,
   sources,f.compatibility.requiresConfirmation?'Так / експорт після перевірки':'Так',
   confidence[b.confidence]+' / '+status[b.evaluation],
   cyclicStatus[SIMULATION_FUNCTION_SUPPORT[f.code]],gaps.join(' ')||'–']);
 }),
 row(['44','–','–','Пропущений у додатку B','80–81 / 75–76 / 70–71','Код зберігається сирим','Невідомо','Невідомий код','Підтвердження виробника']),
 '<!-- function-matrix:end -->'
].join('\n');
const text=fs.readFileSync(target,'utf8');
if(!marker.test(text))throw Error('Missing function matrix markers');
const updated=text.replace(marker,()=>table);
if(process.argv.includes('--check')){
 if(updated!==text)throw Error('Function matrix is outdated. Run node scripts/update-function-reference.cjs');
}else fs.writeFileSync(target,updated);
