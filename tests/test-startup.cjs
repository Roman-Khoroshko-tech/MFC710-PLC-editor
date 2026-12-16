// Execute the complete generated script, not isolated files. This catches
// initialization-order regressions that appear only in the single-file build.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
function harness(savedLanguage='uk',source='MFC710_PLC_Studio.html'){
 const elements=new Map(),events={},frames=[],observers=[];let context;
 function element(){return {nodeType:1,tagName:'DIV',value:'',style:{setProperty(){}},dataset:{},children:[],attributes:{},clientWidth:1200,clientHeight:700,offsetHeight:100,scrollLeft:0,scrollTop:0,
  classList:{add(){},remove(){},toggle(){},contains(){return false;}},
  append(child){this.children.push(child);},prepend(){},before(){},setAttribute(key,value){this.attributes[key]=value;},getAttribute(key){return this.attributes[key];},hasAttribute(key){return Object.hasOwn(this.attributes,key);},
  addEventListener(){},matches(){return false;},closest(){return null;},contains(){return false;},focus(){},remove(){},close(){this.open=false;},showModal(){this.open=true;},hasPointerCapture(){return false;},
  getBoundingClientRect(){return{x:0,y:0,left:0,top:0,right:100,bottom:100,width:100,height:100};},querySelector(){return element();},querySelectorAll(){return[];}};}
 const doc={readyState:'loading',body:element(),documentElement:element(),querySelector(key){if(!elements.has(key))elements.set(key,element());return elements.get(key);},querySelectorAll(){return[];},createElement:element,createElementNS:element,createTreeWalker(){return{nextNode:()=>null};},addEventListener(){}};
 doc.querySelector('#category').value='Усі категорії';
 context=vm.createContext({document:doc,window:{addEventListener(type,fn){(events[type]??=[]).push(fn);}},localStorage:{getItem(key){return key==='mfc710-language'?savedLanguage:null;},setItem(){}},MutationObserver:class{constructor(callback){observers.push(callback);}observe(){}},NodeFilter:{SHOW_TEXT:4},requestAnimationFrame(fn){frames.push(fn);return fn;},cancelAnimationFrame(fn){const index=frames.indexOf(fn);if(index>=0)frames.splice(index,1);},setTimeout(){},clearTimeout(){},console,crypto,structuredClone,Blob});
 const html=fs.readFileSync(source,'utf8');
 const script=source==='src/index.html'?[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>fs.readFileSync('src/'+m[1],'utf8')).join('\n'):html.match(/<script>([\s\S]*)<\/script>/)[1];
 vm.runInContext(script,context,{timeout:5000});
 return {context,events,frames,observers,elements,run:code=>vm.runInContext(code,context,{timeout:5000})};
}
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
test('complete offline script initializes and renders after DOMContentLoaded in all languages',()=>{
 for(const language of ['uk','en','pl']){
  const h=harness(language);assert(h.elements.get('#catalog').innerHTML.includes('catalogitem'));
  for(const callback of h.events.DOMContentLoaded||[])callback();
  assert.equal(h.run('uiLanguage'),language);assert.equal(h.elements.get('#language').textContent,language==='uk'?'UA':language.toUpperCase());
  let remaining=30;while(h.frames.length&&remaining-->0)h.frames.shift()();
  assert.equal(h.frames.length,0);
 }
});
test('complete offline app can load every example, switch languages and undo without changing data',()=>{
 const h=harness();for(const callback of h.events.DOMContentLoaded||[])callback();
 for(const id of h.run('PLC_EXAMPLES.map(e=>e.id)')){
  h.run("loadPlcExample('"+id+"')");const before=h.run('JSON.stringify(project)');
  for(const language of ['en','pl','uk']){h.run("setUILanguage('"+language+"')");assert.equal(h.run('JSON.stringify(project)'),before);}
  assert.equal(h.run("compile(project).issues.filter(i=>i.level==='error').length"),0);
 }
 h.run("$('#new').onclick()");assert.equal(h.run('project.nodes.length'),0);h.run("$('#undo').onclick()");assert(h.run('project.nodes.length')>0);
});
test('FBD inspector localizes typed operands and exposes the evaluator in the autonomous build',()=>{
 const h=harness('uk');
 h.run("project=decodeSnapshot({schema:SNAPSHOT_SCHEMA,device:{model:'MFC710',firmware:null},parameters:{'5.144':0,'5.145':50,'6.29':34,'6.30':7,'6.31':10,'6.32':10}});selected='bl8';properties()");
 const labels=[['uk','Коефіцієнт часу'],['en','Time coefficient'],['pl','Współczynnik czasu']];
 for(const [locale,label] of labels){
  h.run("setUILanguage('"+locale+"');properties()");
  const markup=h.elements.get('#properties').innerHTML;
  assert(markup.includes(label+' · '));
  assert(markup.includes(' · T'));
  assert(markup.includes('type="number" step="1" data-value="B" value="10"'));
  assert.equal(h.run('compareParameters(project).changes.length'),0);
 }
 assert.equal(h.run("evaluateFunction(31,{inputs:{A:0,B:-8,C:7}}).outputs.out"),6);
});

test('SVG redraw mutations cannot reschedule localization indefinitely',()=>{
 const h=harness();for(const callback of h.events.DOMContentLoaded||[])callback();h.frames.length=0;
 h.observers[0]([{type:'childList',target:{closest:()=>({})},addedNodes:[]}]);assert.equal(h.frames.length,0);
});
test('simulation telemetry can be localized without rebuilding diagram geometry',()=>{
 const h=harness();for(const callback of h.events.DOMContentLoaded||[])callback();h.frames.length=0;
 const parent={nodeType:1,closest:selector=>selector.includes('#simulation-panel')?parent:null};
 const metric={nodeType:3,parentElement:parent,nodeValue:'Виконується'};
 h.run("uiLanguage='en'");
 h.observers[0]([{type:'childList',target:parent,addedNodes:[metric]}]);
 assert.equal(metric.nodeValue,'Running');
 assert.equal(h.frames.length,0);
});
test('group paste remaps constants and complete reference pairs without mutating original slots',()=>{
 const h=harness();
 const result=h.run(`(() => {
  const base=blank();
  base.nodes=[
   {id:'c',kind:'constant',resource:0,x:20,y:20,values:{value:30}},
   {id:'s',kind:'referenceSend',x:100,y:20,values:{input:320},links:{input:{id:'c',pch:320}}},
   {id:'r',kind:'referenceReceive',referenceId:'s',pch:320,x:190,y:20,values:{}},
   {id:'b',kind:'block',code:23,slot:1,x:300,y:20,values:{A:320},links:{A:{id:'r',pch:320}}}
  ];
  const before=JSON.stringify(base);
  let next=0;
  const pasted=prepareDiagramPaste(base,base.nodes,()=>String(++next),30);
  return JSON.stringify({expected:before===JSON.stringify(base),pasted,cycle:base.cycle});
 })()`);
 const {expected,pasted,cycle}=JSON.parse(result);
 assert(expected);assert.equal(cycle,1);
 assert.equal(pasted[0].resource,1);
 assert.equal(pasted[1].values.input,321);
 assert.equal(pasted[2].referenceId,pasted[1].id);
 assert.equal(pasted[3].slot,2);
 assert.deepEqual(pasted[3].links.A,{id:pasted[2].id,pch:321});
});
test('activating, deleting and restoring a MUX preserves its independent group 5 settings',()=>{
 const h=harness();
 h.context.crypto={randomUUID:()=>'test-mux'};
 h.run("project=decodeSnapshot({schema:SNAPSHOT_SCHEMA,device:{model:'MFC710',firmware:null},parameters:{'5.144':0,'5.145':1,'5.62':-800,'5.63':134,'5.61':'vendor'}})");
 h.run("add('f:41',10,10)");
 assert.equal(h.run("project.nodes.find(n=>n.code===41).values.DV"),-800);
 assert.equal(h.run("project.nodes.find(n=>n.code===41).values.EN"),undefined);
 h.run("selected='test-mux';$('#properties').onchange({target:{dataset:{value:'DV'},value:'250'}});deleteSelection()");
 const doc=h.run('projectDocument(project)');
 assert.equal(doc.plc.resources[41].DV,250);assert.equal(doc.baseline.parameters['5.62'],-800);
 h.run("project=parseProject(JSON.stringify(projectDocument(project)));add('f:41',10,10)");
 assert.equal(h.run("projectDocument(project).plc.resources[41].DV"),250);
 assert(!h.run("Object.hasOwn(projectDocument(project).plc.elements.find(n=>n.code===41),'values')"));
 h.run("$('#undo').onclick()");
 assert.equal(h.run("project.detachedResources[41].DV"),250);
 h.run("$('#redo').onclick()");
 assert.equal(h.run("project.nodes.find(n=>n.code===41).values.DV"),250);
});
console.log(count+' complete-build startup tests passed.');
async function testParameterImport(){
 const raw=fs.readFileSync('tests/fixtures/generator-bl8.json','utf8');
 for(const source of ['src/index.html','MFC710_PLC_Studio.html','docs/index.html']){
  const h=harness('uk',source);for(const callback of h.events.DOMContentLoaded||[])callback();
  const file=h.run("$('#file')");await file.onchange({target:{files:[{size:raw.length,text:async()=>raw}],value:'file'}});
  assert.equal(h.run('project.cycle'),50);assert(h.run("$('#nodes').innerHTML").includes('BL8'));
  h.run("selected='bl8';properties()");assert(h.run("$('#properties').innerHTML").includes('100 мс'));
  h.run("selected='bl8';properties();$('#properties').onchange({target:{dataset:{value:'B'},value:'11'}})");
  h.run("$('#comparison').onclick()");assert(h.run("$('#dialogbody').innerHTML").includes('6.31'));
  assert.equal(h.run('compareParameters(project).changes.length'),1);
  h.run("$('#undo').onclick()");assert.equal(h.run('compareParameters(project).changes.length'),0);
  h.run("$('#redo').onclick()");assert.equal(h.run('project.nodes.find(n=>n.slot===8).values.B'),11);
  for(const language of ['en','pl']){h.run("setUILanguage('"+language+"')");assert.notEqual(h.run("translatedText('Порівняння параметрів')"),'Порівняння параметрів');}
  console.log('PASS '+source+' snapshot import, edit, diff, undo/redo and localization');
 }
}
testParameterImport().catch(e=>{console.error(e);process.exitCode=1;});
