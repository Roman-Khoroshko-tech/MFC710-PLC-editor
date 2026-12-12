$('#canvas-focus').onclick=()=>{
 const active=$('main').classList.toggle('canvas-focus');
 $('#canvas-focus').setAttribute('aria-pressed',String(active));
 globalThis.refreshPanels?.();
};

$('#sim-sections').onclick=event=>{
 const button=event.target.closest('[data-sim-section]');
 if(!button)return;
 const section=$('#'+button.dataset.simSection);
 if(section.tagName==='DETAILS')section.open=true;
 section.style.scrollMarginTop=($('.sim-toolbar').offsetHeight+8)+'px';
 section.scrollIntoView({block:'start'});
};

function parameterFilters(groups){
 return `<div class="parameter-filters"><label>Пошук параметрів <input type="search" id="parameter-search"></label>
  <label>Група <select id="parameter-group"><option value="">Усі групи</option>${[...new Set(groups)].map(group=>
   '<option value="'+esc(group)+'">'+esc(group)+'</option>').join('')}</select></label></div>`;
}
globalThis.parameterFilters=parameterFilters;
function updateParameterFilter(event){
 if(!['parameter-search','parameter-group'].includes(event.target.id))return;
 const query=$('#parameter-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const group=$('#parameter-group').value;
 $('#dialogbody').querySelectorAll('tr[data-parameter-group]').forEach(row=>{
  const candidate=row.textContent.toLowerCase();
  row.hidden=(group!==''&&group!==row.dataset.parameterGroup)||query.some(word=>!candidate.includes(word));
 });
}
$('#dialogbody').addEventListener('input',updateParameterFilter);
$('#dialogbody').addEventListener('change',updateParameterFilter);

for(const entry of [
 ['Призначення ПЧ','Drive assignments','Przypisania przemiennika'],
 ['Фокус на схемі','Focus on diagram','Skupienie na schemacie'],
 ['Дії з виділенням','Selection actions','Operacje na zaznaczeniu'],
 ['Вирівняти ліворуч','Align left','Wyrównaj do lewej'],
 ['Вирівняти вгорі','Align top','Wyrównaj do góry'],
 ['Копіювати','Copy','Kopiuj'],['Вставити','Paste','Wklej'],
 ['Унікальні призначення та спільні ресурси пропущено.','Unique assignments and shared resources were skipped.','Pominięto unikatowe przypisania i zasoby współdzielone.'],
 ['Потрібні вільні фізичні слоти.','Free physical slots are required.','Wymagane są wolne sloty fizyczne.'],
 ['Перевищено ліміт вузлів проєкту.','Project node limit exceeded.','Przekroczono limit elementów projektu.'],
 ['Це призначення вже на схемі.','This assignment is already on the diagram.','To przypisanie jest już na schemacie.'],
 ['Входи','Inputs','Wejścia'],['Графіки','Charts','Wykresy'],['Діагностика','Diagnostics','Diagnostyka'],
 ['Пошук параметрів','Find parameters','Szukaj parametrów'],
 ['Група','Group','Grupa'],['Усі групи','All groups','Wszystkie grupy'],
 ['Початковий знімок відсутній. Цільові значення доступні для перегляду.','No baseline snapshot. Target values are available for review.','Brak migawki początkowej. Można przejrzeć wartości docelowe.']
]){
 const [uk,en,pl]=entry;
 UI_TRANSLATIONS.en[uk]??=en;
 UI_TRANSLATIONS.pl[uk]??=pl;
}
