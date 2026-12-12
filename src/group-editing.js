let diagramClipboard=[];
let pasteOffset=0;

function selectedDiagramNodes(){
 const ids=groupNodes.size?groupNodes:new Set(selected?[selected]:[]);
 return project.nodes.filter(node=>ids.has(node.id));
}

function copyDiagramSelection(){
 const nodes=selectedDiagramNodes();
 if(!nodes.length)return;
 diagramClipboard=structuredClone(nodes.filter(node=>node.kind!=='sink'&&
  (node.kind!=='block'||(fn(node.code)&&fn(node.code).compatibility.maxInstances!==1))));
 pasteOffset=0;
 updateDiagramCommands();
 if(diagramClipboard.length!==nodes.length)toast(uiText('Унікальні призначення та спільні ресурси пропущено.'));
}

function prepareDiagramPaste(target,source,newId,offset){
 if(target.nodes.length+source.length>2000)throw Error('Перевищено ліміт вузлів проєкту.');
 const originals=new Map(source.map(node=>[node.id,node]));
 const copies=new Map();
 const pchMap=new Map();
 const provisional={...target,nodes:[...target.nodes]};
 const constantAddresses=Array.from({length:programmedConstants.count},(_,i)=>i)
  .filter(i=>!Object.hasOwn(target.baseline?.parameters??{},constantParam(programmedConstants.firstPch+i))&&
   !provisional.nodes.some(node=>node.kind==='constant'&&node.resource===i));
 for(const original of [...source].sort((a,b)=>(a.slot??0)-(b.slot??0))){
  const copy={...structuredClone(original),id:newId(),x:original.x+offset,y:original.y+offset};
  if(original.kind==='block'){
   copy.slot=freePhysicalSlot(provisional);
   if(!copy.slot)throw Error('Потрібні вільні фізичні слоти.');
   pchMap.set(slotPch(original.slot),slotPch(copy.slot));
  }
  if(original.kind==='constant'){
   copy.resource=constantAddresses.shift();
   if(copy.resource===undefined)throw Error('Усі 24 сталі зайняті.');
   pchMap.set(outputs(original)[0],outputs(copy)[0]);
  }
  copies.set(original.id,copy);
  provisional.nodes.push(copy);
 }
 for(const original of source){
  const copy=copies.get(original.id);
  if(copy.kind==='referenceReceive'){
   copy.referenceId=copies.get(original.referenceId)?.id??'';
   copy.pch=copy.referenceId?(pchMap.get(original.pch)??original.pch):-1;
  }
  for(const field of fields(original).filter(field=>field.type==='pch')){
   const key=field.key,address=original.values[key],link=original.links?.[key];
   const sourceNode=originals.get(link?.id);
   const linkCopy=copies.get(link?.id);
   const internal=!link||Boolean(linkCopy&&(!isReference(sourceNode)||linkCopy.kind==='referenceSend'||copies.has(sourceNode.referenceId)));
   if(internal&&pchMap.has(address))copy.values[key]=pchMap.get(address);
   if(link){
    if(internal)copy.links[key]={id:linkCopy.id,pch:copy.values[key]};
    else delete copy.links[key];
   }
   const route=copy.wireRoutes?.[key];
   if(route){
    const translate=point=>({...point,x:point.x+offset,y:point.y+offset});
    if(internal)copy.wireRoutes[key]=Array.isArray(route)?route.map(translate):translate(route);
    else delete copy.wireRoutes[key];
   }
  }
 }
 return source.map(node=>copies.get(node.id));
}

function pasteDiagramSelection(){
 if(!diagramClipboard.length)return;
 let copies;
 try{copies=prepareDiagramPaste(project,diagramClipboard,()=>crypto.randomUUID(),35*(pasteOffset+1));}
 catch(error){toast(uiText(error.message));return;}
 pasteOffset++;
 snapshot();
 project.nodes.push(...copies);
 selected=null;
 selectedWire=null;
 pending=null;
 groupNodes=new Set(copies.map(node=>node.id));
 groupWires.clear();
 commit();
}

function alignDiagramSelection(axis){
 const nodes=selectedDiagramNodes();
 if(nodes.length<2)return;
 const edge=Math.min(...nodes.map(node=>node[axis]));
 if(nodes.every(node=>node[axis]===edge))return;
 snapshot();
 for(const node of nodes)node[axis]=edge;
 commit();
}

function updateDiagramCommands(){
 const count=selectedDiagramNodes().length;
 const toolbar=$('#diagram-commands');
 toolbar.hidden=!count&&!diagramClipboard.length;
 $('#align-left').disabled=$('#align-top').disabled=count<2;
 $('#copy-nodes').disabled=!count;
 $('#paste-nodes').disabled=!diagramClipboard.length;
}
globalThis.updateDiagramCommands=updateDiagramCommands;
$('#align-left').onclick=()=>alignDiagramSelection('x');
$('#align-top').onclick=()=>alignDiagramSelection('y');
$('#copy-nodes').onclick=copyDiagramSelection;
$('#paste-nodes').onclick=pasteDiagramSelection;

document.addEventListener('keydown',event=>{
 if(globalThis.simulationActive?.()||$('#dialog').open||!(event.ctrlKey||event.metaKey)||
    event.target.closest('input,textarea,select,[contenteditable]'))return;
 if(event.code==='KeyC'&&selectedDiagramNodes().length){
  event.preventDefault();copyDiagramSelection();
 }
 if(event.code==='KeyV'&&diagramClipboard.length){
  event.preventDefault();pasteDiagramSelection();
 }
 if(event.code==='KeyY'){
  event.preventDefault();$('#redo').click();
 }
});
