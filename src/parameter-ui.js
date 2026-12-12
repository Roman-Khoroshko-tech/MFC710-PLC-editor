function requestNodeRemoval(ids,remove){
 const nodes=project.nodes.filter(n=>ids.includes(n.id)&&importedNodeParameter(project,n));
 if(!nodes.length){remove();return;}
 const parameters=nodes.map(n=>importedNodeParameter(project,n).param);
 modal('Видалення вузлів FBD',
  '<p>'+esc(parameters.join(', '))+'</p><p>Виберіть цільові значення параметрів після видалення вузлів. Для перепризначення закрийте діалог і змініть значення у властивостях вузла.</p>'+
  '<button id="remove-keep">Видалити вузли, зберегти значення</button> <button id="remove-zero">Видалити вузли, записати 0</button>');
 for(const action of ['keep','zero'])$('#remove-'+action).onclick=()=>{$('#dialog').close();remove(action);};
}
$('#enabled').onchange=event=>{
 const value=Number(event.target.value);
 if([0,1].includes(value)){snapshot();project.enabled=value;commit();}
};
$('#cycle').onchange=event=>{
 const value=event.target.valueAsNumber;
 if(!Number.isInteger(value)||value<1||value>50){render();toast(uiText('Допустимий діапазон 1…50.'));return;}
 if(value===project.cycle)return;
 if(!confirm(uiText('Змінити 5.145? Це змінить час виконання таймерів та генераторів.'))){render();return;}
 snapshot();project.cycle=value;commit();
};
$('#comparison').onclick=()=>{
 const diff=compareParameters(project);
 const readOnly=globalThis.simulationActive?.();
 function tableRows(rows,status){
  return rows.map(r=>'<tr data-parameter-group="'+esc(status)+'">'+
   [r.param,r.before??'?',r.value??'?',status,r.description,r.category,r.reason,r.impact].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('');
 }
 const rows=tableRows(diff.changes,'Δ')+tableRows(diff.unverified,'?')+tableRows(diff.retained,'=');
 const hidden=[...Object.keys(project.detachedParameters??{}),...diff.hiddenParameters];
 modal('Порівняння параметрів',`<p>${diff.complete?'Порівняння завершено.':'Неповне порівняння.'} Δ ${diff.changes.length} · ? ${diff.unverified.length}</p>
 ${project.baseline?'':'<p>Початковий знімок відсутній. Цільові значення доступні для перегляду.</p>'}
 <p>MFC710 · FW ${esc(project.device.firmware??'?')}</p>
 ${diff.unreadSlots.length?'<p>BL (?) '+diff.unreadSlots.join(', ')+'</p>':''}
 ${diff.issues.map(i=>'<p class="issue">'+esc(i.text)+'</p>').join('')}
 ${globalThis.parameterFilters?.(['Δ','?','='])??''}
 <table><thead><tr><th>Параметр</th><th>Було</th><th>Стало</th><th>Δ / ?</th><th>Призначення</th><th>Категорія</th><th>Причина</th><th>Вплив</th></tr></thead><tbody>${rows}</tbody></table>
 ${readOnly?'':'<button id="import-words">Імпорт знімка JSON</button>'}
 <button id="target-words">Цільовий знімок JSON</button>
 ${readOnly?'':hidden.map(param=>'<p><button data-restore-param="'+esc(param)+'">'+uiText('Відновити вузол FBD')+' · '+esc(param)+'</button></p>').join('')}
 ${project.baseline?'<button id="original-words">Початковий знімок JSON</button>':''}`);
 if(!readOnly)$('#import-words').onclick=()=>{$('#dialog').close();$('#file').click();};
 $('#target-words').onclick=()=>{try{download('mfc710-target.json',JSON.stringify(targetSnapshot(project),null,2),'application/json');}catch(e){toast(e.message);}};
 if(project.baseline)$('#original-words').onclick=()=>download('mfc710-original.json',JSON.stringify(project.baseline,null,2),'application/json');
 $('#dialogbody').querySelectorAll('[data-restore-param]').forEach(button=>button.onclick=()=>{
  snapshot();
  const vp=$('#viewport'),node=restoreParameterNode(project,button.dataset.restoreParam,crypto.randomUUID(),
   (vp.scrollLeft+65)/scale,(vp.scrollTop+65)/scale);
  if(!node)return;
  clearProjectInteraction();selected=node.id;$('#dialog').close();commit();
 });
};
