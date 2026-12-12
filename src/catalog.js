/* Source: supplied MFC710 manual rev.7.4, pp.64–67,73–81,105–109. */

// Appendix B convention: lowercase operands point to PCH, uppercase operands
// are stored values. Signal interpretation is separate from storage encoding.
const PLC_FUNCTION_TABLE_MAX_CODE=39;
const plcSlots={count:48,firstPch:256,parameterGroup:6,wordsPerSlot:4};
const programmedConstants={count:24,firstParam:120,firstPch:320,min:-32000,max:32000};
const slotPch=slot=>plcSlots.firstPch+slot-1;
const slotOperandParam=(slot,offset=0)=>plcSlots.parameterGroup+'.'+((slot-1)*plcSlots.wordsPerSlot+offset+1);
const port=(id,signal='numeric',pch=null)=>({id,signal,addressing:pch===null?'slot':'fixed',pch});
const group5=(key,role,param,kind='pch',options={})=>({key,label:key,role,param:'5.'+param,kind,...options});
const sharedBlocks={
 39:{id:'di5-counter',maxInstances:1,externalInput:'DI5',maxInputHz:2000},
 40:{id:'sequencer',maxInstances:1,activation:'slot',serviceParameters:['5.41'],operands:[
  group5('EN','enable',40,'pch',{signal:'logic'}),
  group5('LEN','state-count',42,'state-count',{min:2,max:8,defaultValue:8}),
  ...Array.from({length:8},(_,i)=>group5('D'+i,'state-duration',43+i,'pch',{unit:'0.1 s',signalMin:1,signalMax:65535})),
  ...['NEXT','PREV','CLR','SET','SETVAL'].map((key,i)=>group5(key,key.toLowerCase(),51+i,'pch',{signal:i===4?'selector':'logic'}))
 ],ports:[port('stateIndex','index',312),port('out','index'),...Array.from({length:8},(_,i)=>port('state'+(i+1),'logic',304+i))]},
 41:multiplexerResource(1,60,313),
 42:multiplexerResource(2,80,314),
 43:{id:'xy-curve',maxInstances:1,activation:'slot',serviceParameters:['5.100'],operands:[
  group5('X','input',101),
  ...Array.from({length:5},(_,i)=>['X','Y'].map((axis,j)=>group5(axis+i,axis.toLowerCase()+'-coordinate',102+2*i+j,'coordinate',{min:-32000,max:32000,label:axis+(i+1)}))).flat()
 ],ports:[port('out','numeric',315)]}
};
function multiplexerResource(index,base,pch){
 return {id:'mux'+index,maxInstances:1,activation:'slot',serviceParameters:['5.'+(base+1)],operands:[
  group5('EN','enable',base,'pch',{signal:'logic'}),
  group5('DV','disabled-output',base+2,'integer',{min:-32000,max:32000}),
  group5('SEL','selector',base+3,'pch',{signal:'selector',bitWidth:3}),
  ...Array.from({length:8},(_,i)=>group5('I'+i,'input-'+i,base+4+i,'pch'))
 ],ports:[port('out','numeric',pch)]};
}
const blockContract={
 0:{roles:['sample'],gap:'Фіксовані 10 мс у додатку B та цикл T у §12.1: перевірити частоту оновлення виходу при T < 10 мс.'},
 1:{roles:['addend','addend','addend'],integer:'arithmetic'},
 2:{roles:['multiplicand','multiplier','divisor'],validation:{nonzeroPch:'C'},integer:'division',gap:'Дільник 0: реакція ПЧ невідома.'},
 3:{roles:['addend','addend'],integer:'arithmetic'},
 4:{roles:['addend','addend'],integer:'arithmetic'},
 5:{roles:['addend','addend','subtrahend'],integer:'arithmetic'},
 6:{roles:['input','minimum','maximum'],gap:'Пріоритет при мінімумі понад максимум невідомий. EN §B має «or» замість «і» у середній гілці.'},
 7:{roles:['input','minimum','maximum'],validation:{orderedBounds:true},gap:'Пріоритет при B > C невідомий.'},
 8:{roles:['input','offset'],integer:'arithmetic'},
 9:{roles:['when-low','when-high','select:L/H']},
 10:{roles:['input','threshold','fallback'],gap:'Таблиця та EN дають a при a=B. Опис у PL та UK допускає c при рівності.'},
 11:{roles:['lhs','reference','factor'],integer:'arithmetic',logic:'H/L'},
 12:{roles:['lhs','reference','offset'],integer:'arithmetic',logic:'H/L'},
 13:{roles:['input','center','tolerance'],integer:'arithmetic',logic:'H/L',gap:'Результат для від’ємного C невідомий.'},
 14:{roles:['input','center','half-band'],state:['out'],transition:'Поза нижньою/верхньою межею OUT=L/H, на обох межах та всередині утримується.',integer:'arithmetic',logic:'H/L',gap:'Початковий OUT і від’ємний C.'},
 15:{roles:['normalized-input','output-at-0','output-at-1000'],validation:{orderedBounds:true},integer:'division',scale:{operand:'A',unit:'0.1%',range:[0,1000],fullScale:1000},gap:'Вихід за нормований діапазон та поведінка при B > C потребують перевірки.'},
 16:{roles:['input','input-at-0','input-at-1000'],validation:{orderedBounds:true,distinctBounds:true},integer:'division',scale:{output:'out',unit:'0.1%',range:[0,1000],fullScale:1000},gap:'A поза діапазоном, B > C та ділення на нуль.'},
 17:{roles:['enable:L/H','data'],state:['out'],transition:'При a≠0 копіює b, при a=0 утримує попередній OUT.',gap:'Початковий OUT.'},
 18:{roles:['logic:L/H','logic:L/H','logic:L/H'],logic:'0/1'},
 19:{roles:['logic:L/H','logic:L/H','logic:L/H'],logic:'0/1'},
 20:{roles:['logic:L/H','logic:L/H'],logic:'0/1'},
 21:{roles:['logic:L/H','logic:L/H','logic:L/H'],logic:'0/1'},
 22:{roles:['logic:L/H','logic:L/H','logic:L/H'],logic:'0/1'},
 23:{roles:['logic:L/H'],logic:'0/1'},
 24:{roles:['reset:L/H','set:L/H'],logic:'0/1',state:['out'],transition:'R=H → 0, інакше S=H → 1, інакше попередній OUT.',gap:'Початковий OUT.'},
 25:{roles:['data:L/H','clock:L/H','reset:L/H'],logic:'0/1',state:['out','previousClock'],transition:'R=H скидає до 0. На додатному фронті CLK OUT=D. За сталого CLK утримання.',gap:'Перший цикл, початковий OUT і пам’ять CLK після скидання.'},
 26:{roles:['clock:L/H','clear:L/H','direction:L/H'],state:['count','previousClock'],transition:'CLR скидає лічильник. Такти змінюють count у напрямку DIR.',range:[-32768,32767],timing:{minClockPeriodMs:20},gap:'Фронт, відповідність DIR, одночасний CLR, переповнення і початкові умови.'},
 27:{roles:['clock:L/H','set:L/H','preset'],state:['count','previousClock'],transition:'SET завантажує preset. Такти зменшують count до нуля за діаграмою.',timing:{minClockPeriodMs:20},gap:'Фронт, пріоритет, утримання SET, від’ємний preset і початковий стан.'},
 28:{roles:['clock:L/H','enable:L/H','maximum'],state:['count','previousClock'],transition:'При дозволі лічба вгору з циклічним поверненням до 0.',timing:{minClockPeriodMs:20},gap:'Включність максимуму, max≤0, фронт, зміна max та початковий стан.'},
 29:{roles:['clock:L/H','enable:L/H','divisor'],validation:{positiveLiteral:'C'},state:['phase','previousClock','out'],transition:'Частота OUT = частота a / (2C) при дозволі.',timing:{minClockPeriodMs:20},gap:'Фронт, поведінка при EN=0/повторному EN, C≤0 і стартова фаза.'},
 30:{roles:['clock:L/H','enable:L/H','inverted-clear:L/H'],state:['count','previousClock'],transition:'При дозволі лічба вгору, після 65535 наступне значення 0. c — інверсний вхід скидання.',range:[0,65535],timing:{minClockPeriodMs:20},gap:'Фронт, пріоритет одночасного скидання, початковий стан та представлення PCH понад 32767.'},
 31:{roles:['bit-0:L/H','bit-1:L/H','bit-2:L/H'],range:[0,7]},
 32:{roles:['trigger:L/H','pulse-coefficient','polarity:L/H'],state:['previousTrigger','phase','remainingCycles'],transition:'Фронт 0→H запускає імпульс, тригер під час імпульсу ігнорується.',timing:{period:'T',pulse:'(5B+1)T',minTrigger:'T',maxLatency:'T'},gap:'Перший цикл, межі B і точна дискретизація. Полярність у графіках потребує звірки на ПЧ.'},
 33:{roles:['trigger:L/H','pulse-coefficient','polarity:L/H'],state:['previousTrigger','phase','remainingCycles'],transition:'Як 32, але B і C отримуються з PCH.',timing:{period:'T',pulse:'(5b+1)T',minTrigger:'T',maxLatency:'T'},gap:'Усі питання 32 та момент застосування змінених b/c.'},
 34:{roles:['enable:L/H','on-duration','off-duration'],state:['phase','remainingCycles'],transition:'При дозволі чергуються фази ON та OFF.',timing:{period:'T',on:'BT',off:'CT'},gap:'Нульові й від’ємні інтервали, зміна EN, початкова фаза, точна межа такту.'},
 35:{roles:['pulse:L/H','first-delay','second-delay'],state:['previousInput','phase','measuredPulse','remainingCycles'],transition:'Затримка та відтворення тривалості вхідного імпульсу за діаграмою, новий імпульс приймається після W1/W2.',timing:{period:'T',first:'BT',second:'CT'},gap:'Межі фаз, короткі та перекриті імпульси, B/C=0, старт.'},
 36:{roles:['on-edge:L/H','off-edge:L/H','off-delay'],state:['previousOn','previousOff','out','remainingCycles'],transition:'Фронт a вмикає, фронт b запускає затримане вимкнення.',timing:{period:'T',delay:'CT'},gap:'Одночасні фронти, повторний ON/OFF під час очікування, нульові й від’ємні C, старт.'},
 37:{roles:['on-edge:L/H','off-edge:L/H','on-delay'],state:['previousOn','previousOff','out','remainingCycles'],transition:'Фронт a запускає затримане вмикання. Фронт b вимикає або скасовує очікуване вмикання.',timing:{period:'T',delay:'CT'},gap:'Одночасні фронти, точна межа таймера, C≤0 та старт.'},
 38:{roles:['addend','addend','time-constant'],state:['filterOutput'],transition:'Фільтр сигналу a+b зі сталою Tf.',timing:{period:'T',constant:'CT'},gap:'Дискретне рівняння, квантування, обмеження, Tf=0 та ініціалізація.'},
 39:{roles:['target-pulses','multiplier','reset:L/H'],logic:'H/L',state:['pulseCount'],transition:'Лічба імпульсів DI5. При c≠0 OUT=H, інакше OUT=H коли count≥aB, інакше L.',timing:{period:'T',sample:'T'},gap:'Пріоритет і момент скидання, старт, переповнення та числовий рівень H.'},
 40:{state:['stateIndex','elapsed','previousNext','previousPrev'],initial:'EN=0 обнуляє всі виходи і готує стан 1.',transition:'LEN=2…8, циклічний перехід за часом або фронтом NEXT/PREV, CLR→стан 1 має пріоритет над SET, SETVAL використовує 3 молодші біти.',timing:{durationUnitMs:100},gap:'Пріоритети між фронтами і таймером, нульові часи, SETVAL≥LEN, точні рівні виходів та PRIOR.'},
 41:{transition:'EN=0 → DV, інакше вихід I[SEL mod 8].'},
 42:{transition:'EN=0 → DV, інакше вихід I[SEL mod 8].'},
 43:{validation:{orderedCoordinates:true},transition:'Кусково-лінійна характеристика через п’ять впорядкованих пар X,Y.',integer:'division',gap:'Невідомі правила для однакових X, за межами вузлів, округлення, активація і PRIOR.'},
 45:{roles:['parameter-group','parameter-index'],external:'readParameter',transition:'Повертає значення параметра A.B групи 0…6.',gap:'Межі B залежать від групи. Невідомі реакція на відсутній параметр та кодування параметрів.'},
 46:{roles:['device-address','register-address'],external:'readModbus',transition:'Пристрій master (власний номер 0) читає регістр B від A.',gap:'Затримка, період, тайм-аут, збереження останнього OUT та межі A.'},
 47:{roles:['device-address','register-address','data'],external:'writeModbus',transition:'Пристрій master записує c у регістр B пристрою A.',gap:'Умови повторного запису, тайм-аут, межі A і стан фізичного OUT.'},
 48:{roles:['device-address','register-address'],external:'readCan',transition:'Через внутрішній CAN-адаптер читає регістр B від A.',gap:'Адресація A, затримка, помилка/тайм-аут і оновлення OUT.'},
 49:{roles:['device-address','register-address','data'],external:'writeCan',transition:'Через внутрішній CAN-адаптер записує c у регістр B пристрою A.',gap:'Межі A, умови повторного запису, тайм-аут і стан фізичного OUT.'}
};
const PLC_EVIDENCE=Object.freeze({
 documented:'documented',partial:'partial',conflicting:'conflicting',assumed:'engineering-assumption',
 bench:'bench-required',experimental:'experimentally-confirmed'
});
const fullySpecifiedBlocks=new Set([9,18,19,20,21,22,23,31,41,42]);
const conflictingBlocks=new Set([0,6,10,43]);
const boundedComputations=new Set([0,1,2,3,4,5,6,7,8,10,11,12,13,14,15,16,17,24,25,37,40,43,45]);
const literalKinds={
 'parameter-group':{kind:'parameter-group',min:0,max:6},
 'parameter-index':{kind:'parameter-index',min:0,max:65535,boundsEvidence:'editor'},
 'device-address':{kind:'device-address'},
 'register-address':{kind:'register-address',min:0,max:65535,boundsEvidence:'editor'},
 'pulse-coefficient':{kind:'time-coefficient',unit:'5T'},
 'polarity':{kind:'polarity'},
 'on-duration':{kind:'time-coefficient',unit:'T'},
 'off-duration':{kind:'time-coefficient',unit:'T'},
 'first-delay':{kind:'time-coefficient',unit:'T'},
 'second-delay':{kind:'time-coefficient',unit:'T'},
 'off-delay':{kind:'time-coefficient',unit:'T'},
 'on-delay':{kind:'time-coefficient',unit:'T'},
 'time-constant':{kind:'time-coefficient',unit:'T'},
 'divisor':{kind:'divider'}
};
function blockOperands(signature,contract){
 return Array.from(signature,(letter,index)=>{
  const key=letter.toUpperCase();
  const [role,logic]=contract.roles[index].split(':');
  const isPch=letter!==key;
  const literal=literalKinds[role]??{kind:'integer'};
  const isPulse=role==='pulse-coefficient';
  const operand=isPch?{kind:'pch',signal:logic?'logic':role==='polarity'?'polarity':'numeric',
   unit:isPulse?'5T':contract.scale?.operand===key?contract.scale.unit:null,
   addressMin:0,addressMax:511}:literal;
  return {key,label:key,role,offset:'ABC'.indexOf(key)+1,...operand};
 });
}
function functionSources(code,page){
 const pages=[{edition:'7.4',locale:'uk',section:'B',page},
  {edition:'8.1',locale:'en',section:'B',page:code<=16?73:code<=27?74:code<=37?75:76},
  {edition:'8.1',locale:'pl',section:'B',page:code<=17?68:code<=27?69:code<=38?70:71}];
 if(code>=40&&code<=43){
  const section=code===40?'12.2':code===43?'12.4':'12.3';
  pages.push({edition:'7.4',locale:'uk',section,page:code===40?65:66},
   {edition:'8.1',locale:'en',section,page:code===43?63:62},
   {edition:'8.1',locale:'pl',section,page:code===40?57:58});
 }
 return pages;
}
function describeFunction([code,name,signature,formula,description]){
 const contract=blockContract[code],resource=sharedBlocks[code]??null;
 const page=code<=17?78:code<=27?79:code<=37?80:81;
 const full=fullySpecifiedBlocks.has(code);
 const integerGap=contract.integer==='division'
  ?'Проміжна ширина, переповнення та округлення нецілої частки.'
  :contract.integer?'Проміжна ширина, переповнення та насичення.':null;
 const gaps=[contract.gap,integerGap,contract.logic==='H/L'?'Числове значення H на виході не наведено.':null].filter(Boolean);
 const confidence=full?PLC_EVIDENCE.documented:conflictingBlocks.has(code)?PLC_EVIDENCE.conflicting:PLC_EVIDENCE.partial;
 const requiresBench=gaps.length>0||code>PLC_FUNCTION_TABLE_MAX_CODE;
 const outputPorts=resource?.ports??(contract.external?.startsWith('write')?[]:[port('out',contract.logic?'logic':code===31?'index':'numeric')]);
 return {code,id:'mfc710-f'+String(code).padStart(2,'0'),symbol:'F'+code,name,signature,formula,description,page,
  category:code<=17?'Арифметика':code<=25?'Логіка':code<=31||code===39?'Лічильники':code<=38?'Часові':code<=43?'Спеціальні':'Обмін',
  sources:functionSources(code,page),validation:contract.validation??{},operands:resource?.operands??blockOperands(signature,contract),outputPorts,resource,
  compatibility:{firmware:null,requiresConfirmation:code>PLC_FUNCTION_TABLE_MAX_CODE,
   maxInstances:resource?.maxInstances??null},
  behavior:{algorithm:contract.transition??formula,logic:contract.logic??null,scale:contract.scale??null,
   state:contract.state??[],initial:contract.initial??null,timing:contract.timing??null,
   outputRange:contract.range??null,external:contract.external??null,
   confidence,requiresBench,evidence:[confidence,...(requiresBench?[PLC_EVIDENCE.bench]:[])],
   evaluation:full?'complete':boundedComputations.has(code)?'bounded':'unavailable',gaps}
 };
}
const sharedResourceCodes=Object.keys(sharedBlocks).map(Number).filter(code=>sharedBlocks[code].activation==='slot');

const FUNCTIONS = [
 [0,'Копіювання','a','a','Фіксує значення входу на виході до наступного виконання.'],
 [1,'Сума','abc','a + b + c','Сума трьох сигналів.'],
 [2,'Множення / ділення','abc','a × b / c','Усі три входи – PCH. Для множників використовуйте сталі.'],
 [3,'Інверсія суми','ab','−(a + b)','Зміна знаку суми.'],
 [4,'Модуль суми','ab','|a + b|','Абсолютне значення суми.'],
 [5,'Сума / різниця','abc','a + b − c','Сума двох входів мінус третій.'],
 [6,'Обмеження сигналами','abc','b ≤ a ≤ c','b – нижня межа, c – верхня межа.'],
 [7,'Обмеження параметрами','aBC','B ≤ a ≤ C','B і C – числові межі.'],
 [8,'Зміщення','aB','a + B','Додавання числового зміщення B.'],
 [9,'Перемикач 2 → 1','abc','c ≠ 0 ? b : a','c – вибір: нуль → a; ненуль → b.'],
 [10,'Пороговий перемикач','aBc','a ≥ B ? a : c','При a ≥ B вихід a, при a < B вихід c. У текстовому описі межі є неточність; тут наведена формула таблиці.'],
 [11,'Порівняння з добутком','abC','a ≥ b × C','Вихід ненульовий, коли умова виконується.'],
 [12,'Порівняння зі зміщенням','abC','a ≥ b + C','Вихід ненульовий, коли умова виконується.'],
 [13,'Вікно порівняння','abC','b − C ≤ a ≤ b + C','Перевірка потрапляння у смугу навколо b.'],
 [14,'Гістерезис','abC','a > b + C / a < b − C','Вище b+C → H; нижче b−C → L; усередині смуги стан зберігається.'],
 [15,'Масштабування 0…1000','aBC','B + a × (C − B) / 1000','Перетворення 0…1000 у діапазон B…C.'],
 [16,'Нормування до 0…1000','aBC','(a − B) × 1000 / (C − B)','Перетворення діапазону B…C у 0…1000.'],
 [17,'Вибірка / зберігання','ab','a ≠ 0 → OUT = b','При a = 0 вихід зберігає попереднє значення.'],
 [18,'АБО · OR','abc','a OR b OR c','Логічна, а не побітова операція. Нуль – L, будь-яке ненульове значення – H.'],
 [19,'І · AND','abc','a AND b AND c','Логічний добуток трьох входів.'],
 [20,'Виключне АБО · XOR','ab','a XOR b','Виключне АБО двох логічних входів.'],
 [21,'АБО-НІ · NOR','abc','NOT (a OR b OR c)','Інверсія логічної суми.'],
 [22,'І-НІ · NAND','abc','NOT (a AND b AND c)','Інверсія логічного добутку.'],
 [23,'НІ · NOT','a','NOT a','Логічна інверсія.'],
 [24,'RS-тригер','ab','a = R · b = S','Пріоритет скидання R.'],
 [25,'D-тригер','abc','a = D · b = CLK · c = R','Latch. Повна таблиця істинності наведена графічно в оригіналі.'],
 [26,'Лічильник ±','abc','a = CLK · b = CLR · c = DIR','Діапазон −32768…32767. Мінімальний період CLK 20 мс.'],
 [27,'Лічильник вниз','abc','a = CLK · b = SET · c = початок','Одноразовий відлік вниз, вхід початкового значення – PCH. Мінімальний період CLK 20 мс.'],
 [28,'Лічильник modulo','abc','a = CLK · b = ENABLE · c = max','Відлік угору modulo з дозволом. Мінімальний період CLK 20 мс.'],
 [29,'Дільник частоти','abC','fout = fin / (2 × C)','a – частота, b – ENABLE, C – числовий дільник.'],
 [30,'Лічильник угору','abc','a = CLK · b = EN · c = NOT CLR','Після 65535 відлік починається з нуля. Мінімальний період CLK 20 мс.'],
 [31,'Бінарний декодер','abc','a, b, c → 0…7','Перетворює три логічні входи у число 0…7.'],
 [32,'Одновібратор · параметри','aBC','Timp = B × 5T + T','a – TRIG по позитивному фронту; C – полярність. Зсув виходу 1T, повторний запуск після завершення імпульсу.'],
 [33,'Одновібратор · PCH','abc','Тривалість і полярність через PCH','Як функція 32, але b та c – покажчики.'],
 [34,'Генератор','aBC','Ton = B × T · Toff = C × T','a – ENABLE. B і C – числові значення часу в тактах T.'],
 [35,'Затриманий імпульс','aBC','Top1 = B × T · Top2 = C × T','a – вхідний імпульс. Часова діаграма – в оригіналі інструкції.'],
 [36,'Увімкнення / затримка вимкнення','abC','a = ON↑ · b = OFF↑ · C = час','Увімкнути / вимкнути з витримкою на вимкнення. Часова діаграма – в оригіналі.'],
 [37,'Затримка увімкнення / вимкнення','abC','Top = C × T','a – ON↑; b – OFF↑. Імпульс b під час витримки скасовує ввімкнення.'],
 [38,'Аналоговий фільтр','abC','Tf = C × T · IN = a + b','Фільтрує суму входів. C – числова стала часу в тактах T.'],
 [39,'Швидкодіючий лічильник','aBc','a = поріг · B = множник · c = reset','Імпульси надходять із DI5, до 2 кГц. Дозволено один екземпляр. При c ≠ 0 вихід H – саме так наведено в таблиці.'],
 [40,'Секвенсор','', '8 станів','Один спільний ресурс. Активація займає слот універсального блоку. Керування – параметри 5.40…5.55.'],
 [41,'Мультиплексор MUX1','', '8 → 1','Один MUX1. Активація займає слот, налаштування 5.60, 5.62…5.71.'],
 [42,'Мультиплексор MUX2','', '8 → 1','Один MUX2. Активація займає слот, налаштування 5.80, 5.82…5.91.'],
 [43,'Формувач кривої X → Y','', '5 точок (X, Y)','Один ресурс. X1 ≤ X2 ≤ X3 ≤ X4 ≤ X5. Налаштування 5.101…5.111.'],
 [45,'Читання параметра','AB','A = група · B = параметр','Читання параметра з груп 0…6. Діапазон номера B залежить від групи.'],
 [46,'Читання Modbus','AB','A = пристрій · B = регістр','Лише master із номером 0. Адресація – таблиця 13.2. Потребує перевірки конфігурації зв’язку.'],
 [47,'Запис Modbus','ABc','A = пристрій · B = регістр · c = дані','Запис значення PCH. Потребує перевірки ролі master і конфігурації зв’язку.'],
 [48,'Читання CAN','AB','A = пристрій · B = регістр','Необхідний внутрішній адаптер CAN виробника.'],
 [49,'Запис CAN','ABc','A = пристрій · B = регістр · c = дані','Запис PCH через внутрішній адаптер CAN виробника.']
].map(describeFunction);
const fn=code=>FUNCTIONS.find(f=>f.code===Number(code));
const PCH = {0:'Sw.Off · логічний 0',7:'Sw.On · логічна 1',20:'Аварія AI0',21:'Аварія AI1',22:'Аварія AI2',30:'Дистанційний старт',31:'Місцевий старт',32:'Старт RS',33:'Дистанційний напрям',34:'Місцевий напрям',35:'Знак задатчика',36:'Нижче f stop',37:'Старт',38:'Напрям',39:'Управління A/B',40:'Дозвіл RS',41:'Дозвіл роботи',42:'Увімкнено постійну частоту',59:'Насос 6',60:'Неактивний',61:'Робота',62:'Готовий',63:'Аварія',64:'Немає аварії',65:'Попередження',66:'Аварія / попередження',67:'Сушіння',68:'Поріг частоти 1',69:'Поріг частоти 2',70:'Досягнуто задану частоту',71:'Поріг температури',72:'Немає живучого нуля',73:'Блокування',74:'Обмеження струму',75:'Механічне гальмо',90:'Таймер 50 мс',91:'Таймер 1 с',92:'Таймер 1 хв',93:'Таймер 1 год',125:'RS timeout',126:'Нуль',127:'Ненуль',133:'Задатчик клавіатури · 0,1 Гц',134:'AI0 · 0,1 %',135:'AI1 · 0,1 %',136:'AI2 · 0,1 %',137:'Вихід PID · 0,1 %',138:'Мотопотенціометр',139:'Задатчик RS · 0,1 Гц',140:'Додатковий мотопотенціометр',141:'Мотопотенціометр PID',142:'Задатчик PID RS',143:'Задатчик PID клавіатури',144:'Масштабований AI0',145:'Масштабований AI1',146:'Масштабований AI2',147:'100 % = 1000',148:'Калькулятор намотки',149:'Модуль обертів · %',150:'Оберти зі знаком · %',151:'Вихідна частота · %',152:'Струм · %',153:'Модуль моменту · %',154:'Момент · %',155:'Потужність · %',156:'Напруга двигуна · %',157:'Помилка PID',158:'Задатчик PID',159:'Температура двигуна · %',160:'Вхід PID',161:'Задатчик системи насосів',162:'Швидкість процесу',163:'Задатчик моменту',164:'Задатчик A',165:'Задатчик B',166:'Остаточний задатчик',167:'Модуль задатчика',175:'Середня частота',176:'f ramp · % ABS',177:'Лічильник обертів',182:'Задатчик A · %',183:'Задатчик B · %',184:'Остаточний задатчик · %',185:'f ramp · Гц',186:'Задатчик fZ%(1)',187:'Задатчик fZ%(2)',188:'Мінімум задатчика',189:'Максимум задатчика',190:'RTC хвилина доби',191:'RTC день року',192:'RTC день місяця',193:'Номер насоса',194:'Номер двигуна',195:'Час до кінця сушіння',198:'Задана швидкість · %',199:'Модуль заданої швидкості · %',206:'Код аварії',207:'Код попередження',218:'Діаметр намотки',228:'Вихід регулятора швидкості',229:'Задатчик моменту',238:'Позиція енкодера',239:'Розрахункова позиція',240:'Відхилення позиції',312:'Номер стану секвенсора',313:'Вихід MUX1',314:'Вихід MUX2',315:'Вихід формувача кривої'};
for(let i=1;i<=6;i++)PCH[i]='DI'+i;
for(let i=0;i<5;i++)PCH[76+i]='Насос '+(i+1);
for(let i=0;i<4;i++){PCH[81+i]='Стан реле '+(i+1);PCH[178+i]='Задатчик користувача '+(i+1);PCH[222+i]='Частота DI'+(i+3);}
for(let i=0;i<7;i++)PCH[168+i]='Постійна частота '+(i+1);
for(let i=0;i<plcSlots.count;i++)PCH[plcSlots.firstPch+i]='Вихід блоку '+(i+1);
for(let i=0;i<8;i++)PCH[304+i]='Секвенсор · стан '+(i+1);
for(let i=0;i<programmedConstants.count;i++)PCH[programmedConstants.firstPch+i]='Стала '+(i+1);
for(let i=0;i<64;i++){PCH[384+i]='RS '+(i+1);PCH[448+i]='EXT '+(i+1)+' · опція';}
const point=p=>'PCH.'+String(p).padStart(3,'0');
const functionFields=code=>fn(code)?.operands??[];
function operandField(operand,slot){
 const {offset,...field}=operand;
 const type=field.kind==='pch'?'pch':'number';
 if(type==='pch')return {addressMin:0,addressMax:511,...field,type,param:field.param??slotOperandParam(slot,offset)};
 // Keep the editor's historical offline limits separate from firmware limits.
 const editorMin=field.min??-32000,editorMax=field.max??32000;
 return {...field,type,editorMin,editorMax,param:field.param??slotOperandParam(slot,offset)};
}
function fields(n){
 if(n.kind==='referenceSend')return [{key:'input',label:'Джерело',type:'pch',kind:'pch'}];
 if(n.kind==='referenceReceive'||n.kind==='comment'||n.kind==='source')return [];
 if(n.kind==='constant'){
  const {firstParam,min,max}=programmedConstants;
  return [operandField({key:'value',label:'Значення',kind:'integer',param:'5.'+(firstParam+n.resource),min,max})];
 }
 if(n.kind==='sink')return [{key:'input',label:'Джерело',type:'pch',kind:'pch',param:n.param}];
 return functionFields(n.code).map(operand=>operandField(operand,n.slot));
}
function outputPorts(n){
 if(n.kind==='referenceReceive')return Number.isInteger(n.pch)&&n.pch>=0?[port('out','numeric',n.pch)]:[];
 if(n.kind==='source')return [port('out','numeric',n.pch)];
 if(n.kind==='constant')return [port('out','numeric',programmedConstants.firstPch+n.resource)];
 if(n.kind!=='block')return [];
 return (fn(n.code)?.outputPorts??[port('out')]).map(p=>({...p,pch:p.addressing==='slot'?slotPch(n.slot):p.pch}));
}
function outputs(n){return outputPorts(n).map(p=>p.pch);}
function sharedOutputOwner(pch){
 return FUNCTIONS.find(f=>f.resource?.activation==='slot'&&f.outputPorts.some(p=>p.addressing==='fixed'&&p.pch===pch));
}
if(typeof module!=='undefined')module.exports={
 FUNCTIONS,fn,PCH,fields,outputs,outputPorts,point,sharedOutputOwner,sharedResourceCodes,
 plcSlots,slotPch,slotOperandParam,programmedConstants,PLC_FUNCTION_TABLE_MAX_CODE,PLC_EVIDENCE
};
