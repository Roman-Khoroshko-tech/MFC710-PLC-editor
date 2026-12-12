function disconnectProjectInput(project, nodeId, key) {
 const node = project.nodes.find(item => item.id === nodeId);
 if (!node || !fields(node).some(field => field.key === key && field.type === 'pch')) return false;
 node.values[key] = 0;
 if(node.wireRoutes)delete node.wireRoutes[key];
 if(node.links)delete node.links[key];
 node.disconnected = [...new Set([...(node.disconnected || []), key])];
 if(node.kind==='referenceSend')syncReferences(project);
 return true;
}

function importedNodeParameter(project,node){
 if(!node||!['sink','constant'].includes(node.kind))return null;
 const [field]=fields(node);
 return Object.hasOwn(project.baseline?.parameters??{},field.param)?field:null;
}

function restoreParameterNode(project,param,id,x,y){
 const descriptor=detachableParameter(param);
 if(!descriptor||!Object.hasOwn(project.baseline?.parameters??{},param))return null;
 const {kind,resource,key}=descriptor;
 const detached=project.detachedParameters??={};
 const value=Object.hasOwn(detached,param)?detached[param]:project.baseline.parameters[param];
 const node={id,kind,x,y,values:Number.isSafeInteger(value)?{[key]:value}:{}};
 if(kind==='sink')node.param=param;
 else node.resource=resource;
 if(project.nodes.some(item=>item.kind===kind&&(kind==='sink'?item.param===param:item.resource===resource)))return null;
 delete detached[param];
 project.nodes.push(node);
 return node;
}

function removeProjectNode(project, nodeId, parameterAction) {
 const node = project.nodes.find(item => item.id === nodeId);
 if (!node) return false;
 const bindings=project.nodes.filter(item=>item!==node&&item.kind==='sink'&&importedNodeParameter(project,item))
  .map(item=>({item,value:item.values.input}));
 const parameter=importedNodeParameter(project,node);
 if(parameter){
  if(parameterAction!=='keep'&&parameterAction!=='zero')return false;
  (project.detachedParameters??={})[parameter.param]=parameterAction==='zero'?0:node.values[parameter.key]??null;
 }
 const removed = new Set(outputs(node));
 if (node.kind === 'block') removed.add(255 + node.slot);
 project.nodes = project.nodes.filter(item => item.id !== nodeId);
 if(node.kind==='block'&&sharedResourceCodes.includes(node.code)&&!project.nodes.some(item=>item.kind==='block'&&item.code===node.code))
  (project.detachedResources??={})[node.code]=node.values;
 for (const item of project.nodes) {
  for (const field of fields(item)) {
   if (field.type === 'pch' && (item.links?.[field.key]?.id===nodeId ||
    (!item.links?.[field.key] && !isReference(node) && removed.has(item.values[field.key])))) {
    if(node.kind==='block'||(parameter&&node.kind==='constant')||
       (item.kind==='sink'&&importedNodeParameter(project,item))){
     if(item.links)delete item.links[field.key];
     if(item.wireRoutes)delete item.wireRoutes[field.key];
    }else disconnectProjectInput(project, item.id, field.key);
   }
  }
 }
 syncReferences(project);
 for(const {item,value} of bindings)if(item.values.input!==value){
  if(value===undefined)delete item.values.input;
  else item.values.input=value;
  if(item.links)delete item.links.input;
  if(item.wireRoutes)delete item.wireRoutes.input;
 }
 return true;
}
