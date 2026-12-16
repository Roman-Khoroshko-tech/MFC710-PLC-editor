const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
vm.runInThisContext(['catalog','references','engine','editing','example-layout','examples'].map(name=>fs.readFileSync('src/'+name+'.js','utf8')).join('\n'));
const generator=JSON.parse(fs.readFileSync('tests/fixtures/generator-bl8.json','utf8'));
const openWords=(parameters,firmware=null)=>decodeSnapshot({schema:SNAPSHOT_SCHEMA,device:{model:'MFC710',firmware},parameters});
const reopen=p=>parseProject(JSON.stringify(projectDocument(p)));
const bySlot=(p,slot)=>p.nodes.find(n=>n.kind==='block'&&n.slot===slot);
function test(name,run){run();console.log('PASS '+name);}

test('1 · BL8 generator project roundtrip, physical address, scan and time',()=>{
 let p=openOfflineFile(JSON.stringify(generator));bySlot(p,8).x+=140;p=reopen(p);
 assert.deepEqual(compareParameters(p).changes,[]);
 assert.equal(compile(p).rows.length,0);
 p.enabled=0;
 const n=bySlot(p,8),rows=compile(p).rows;
 assert.deepEqual(outputs(n),[263]);assert.equal(n.code,34);
 assert.deepEqual(['6.29','6.30','6.31','6.32','5.145'].map(a=>rows.find(r=>r.param===a).value),[34,7,10,10,50]);
 assert.equal(cycleMilliseconds(p.cycle),10);assert.deepEqual(generatorIntervals(p.cycle,n.values),{on:100,off:100});
});
test('offline adapter output uses the native snapshot decoder and retains unknown words',()=>{
 const marker='synthetic adapter test input';
 const snapshot={...generator,parameters:{...generator.parameters,'9.77':'0009','9.78':null}};
 const adapter={matches:text=>text===marker,toSnapshot:text=>{
  assert.equal(text,marker);
  return snapshot;
 }};
 const imported=reopen(openOfflineFile(marker,[adapter]));
 assert.equal(bySlot(imported,8).code,34);
 assert.deepEqual(imported.baseline,snapshot);
 assert.deepEqual(compareParameters(imported).changes,[]);
 assert.deepEqual(openOfflineFile(JSON.stringify(generator),[adapter]).baseline,generator);
 snapshot.parameters.invalid=1;
 assert.throws(()=>openOfflineFile(marker,[adapter]),/Некоректний параметр/);
});
test('2 · deleting BL8 preserves sparse slots and reports its dangling consumer',()=>{
 const p=openWords({...generator.parameters,'6.1':0,'6.2':7,'6.77':0,'6.78':263,'6.189':0,'6.190':275});
 removeProjectNode(p,'bl8');
 assert.deepEqual(p.nodes.filter(n=>n.kind==='block').map(n=>[n.slot,...outputs(n)]),[[1,256],[20,275],[48,303]]);
 assert.equal(bySlot(p,20).values.A,263);assert(validateProject(p).some(i=>i.level==='error'&&i.text.includes('263')));
 assert.equal(p.cycle,50);
});
test('3 · presentation edits preserve every physical word',()=>{
 const p=decodeSnapshot(generator),n=bySlot(p,8);
 const before=configurationFields(p);
 n.x+=100;n.y+=40;n.label='G';n.note='test';n.wireRoutes={A:[{x:300,y:400}]};
 p.nodes.push({id:'note',kind:'comment',values:{},x:4,y:7,note:'G'});
 assert.deepEqual(configurationFields(reopen(p)),before);assert.deepEqual(p.baseline.parameters,generator.parameters);
 assert.throws(()=>targetSnapshot(p),/BL1/);
});
test('4 · raw roundtrip preserves unused operands, extra parameters and drive bindings',()=>{
 const words={'5.144':0,'5.145':1,'6.1':0,'6.2':320,'6.3':-123,'6.4':934,'5.120':-7,'2.2':256,'9.77':'0009'};
 const p=reopen(openWords(words));
 assert.deepEqual(targetSnapshot(p).parameters,words);assert.equal(bySlot(p,1).links.A.id,'constant0');
 assert.equal(p.nodes.find(n=>n.kind==='sink').links.input.id,'bl1');
});
test('5 · unchanged snapshot has no operations or service parameters',()=>{
 const p=openWords({'5.144':0,'5.145':1,'6.1':0,'6.2':7,'2.2':256});
 const diff=compareParameters(p);assert(diff.complete);assert.deepEqual(diff.changes,[]);assert.deepEqual(diff.unverified,[]);
 assert.deepEqual(compile(p).rows.slice(0,2).map(r=>r.param),['4.2','4.6']);
 assert.equal(compile(p).rows.at(-1).value,0);
 p.enabled=1;assert.deepEqual(compareParameters(p).changes.map(r=>r.param),['5.144']);
});
test('6 · one changed operand produces one physical delta',()=>{
 const p=decodeSnapshot(generator);bySlot(p,8).values.B=12;
 const diff=compareParameters(p);assert.equal(diff.changes.length,1);
 const [change]=diff.changes;assert.deepEqual([change.param,change.before,change.value,change.category],['6.31',10,12,'PLC']);
 assert.throws(()=>targetSnapshot(p),/BL1/);
 p.enabled=0;
 assert.equal(targetSnapshot(p).parameters['6.31'],12);
});
test('7 · both sequencer aliases and special resources roundtrip',()=>{
 const words={'5.144':1,'5.145':4,'6.1':40,'6.5':0,'6.6':312,'6.9':0,'6.10':256,'6.13':41};
 for(const code of [40,41])for(const field of fields({kind:'block',code,slot:1}))words[field.param]=field.key==='LEN'?2:0;
 const p=openWords(words);p.extended=true;
 assert.deepEqual([bySlot(p,2).links.A,bySlot(p,3).links.A],[{id:'bl1',pch:312},{id:'bl1',pch:256}]);
 assert.deepEqual(targetSnapshot(reopen(p)).parameters,words);
 for(const code of [42,43]){const parameters={'5.144':0,'5.145':1,'6.1':code};
  for(const f of fields({kind:'block',code,slot:1}))parameters[f.param]=0;
  const q=openWords(parameters);q.extended=true;assert.deepEqual(targetSnapshot(reopen(q)).parameters,parameters);
 }
});
test('8 · legacy JSON and built-in examples preserve their stored physical settings',()=>{
 const raw=JSON.parse(fs.readFileSync('MFC710_Motopot_DI3_DI4_9blocks.json','utf8'));
 for(const legacy of [raw,...Object.values(EDITED_EXAMPLE_PROJECTS)]){
  const p=parseProject(JSON.stringify(legacy));
  assert.deepEqual(p.nodes.filter(n=>n.kind==='block').map(n=>[n.slot,n.code]),legacy.nodes.filter(n=>n.kind==='block').map(n=>[n.slot,n.code]));
  assert.equal(p.cycle,legacy.cycle);assert(p.migrated);assert.deepEqual(configurationFields(reopen(p)),configurationFields(p));
 }
 for(const entry of PLC_EXAMPLES)assert.deepEqual(configurationFields(reopen(entry.build().project)),configurationFields(entry.build().project));
});
test('9 · deletion cannot reactivate baseline logic in a physical target',()=>{
 const p=decodeSnapshot(generator);removeProjectNode(p,'bl8');
 assert(!compareParameters(p).complete);assert.throws(()=>targetSnapshot(p),/BL8/);assert.equal(compile(p).rows.length,0);
 p.cycle=7;
 for(let slot=1;slot<=7;slot++)p.nodes.push({kind:'block',id:'safe'+slot,slot,code:23,values:{A:7},x:0,y:0});
 const words=targetSnapshot(reopen(p)).parameters;
 assert.equal(words['5.145'],7);assert.equal(words['6.29'],34);assert.equal(words['5.144'],1);
 p.cycle=50;p.enabled=0;assert.equal(targetSnapshot(p).parameters['5.144'],0);
});
test('10 · unknown firmware, unsupported function, unread operands and unknown raw values',()=>{
 const raw={'5.145':1,'6.1':71,'6.2':'001','6.5':34,'6.6':7,'99.1':null,'6.11':23};
 const p=reopen(openWords(raw,'unverified'));assert.equal(p.enabled,null);assert(!Object.hasOwn(bySlot(p,2).values,'B'));
 const diff=compareParameters(p);assert(!diff.complete);assert.deepEqual(diff.changes,[]);
 assert(diff.issues.some(i=>i.text.includes('71')));assert.deepEqual(targetSnapshot(p).parameters,raw);
 assert.equal(compile(p).rows.length,0);assert.notEqual(freePhysicalSlot(p),3);
});
test('explicit slot move updates internal consumers and preserves drive binding address',()=>{
 const p=openWords({'5.145':50,'5.144':0,'6.1':0,'6.2':7,'6.5':0,'6.6':256,'2.2':256});
 assert.throws(()=>movePhysicalSlot(p,bySlot(p,1),2));movePhysicalSlot(p,bySlot(p,1),8);
 assert.equal(bySlot(p,2).values.A,263);assert.equal(p.nodes.find(n=>n.kind==='sink').values.input,256);
 assert.equal(p.cycle,50);
});
test('duplicating a self-feedback block allocates a free slot without changing its source',()=>{
 const p=openWords({'5.144':0,'5.145':1,'6.1':0,'6.2':256});
 const copy=duplicatePhysicalBlock(p,bySlot(p,1),'copy',freePhysicalSlot(p));
 assert.equal(copy.slot,2);assert.equal(copy.values.A,257);assert.equal(copy.links.A.id,'copy');
 assert.equal(bySlot(p,1).values.A,256);assert.equal(p.cycle,1);
});
test('format v2 rejects a visual link contradicting the physical operand',()=>{
 const d=projectDocument(decodeSnapshot(generator));d.plc.elements.find(n=>n.kind==='block').values.A=134;
 assert.throws(()=>parseProject(JSON.stringify(d)),/FBD/);
});
test('missing operands remain unknown after JSON and diagnostics',()=>{
 const p=reopen(openWords({'5.145':1,'5.144':0,'6.1':8,'6.2':7}));
 assert.equal(bySlot(p,1).values.B,undefined);
 assert(!compareParameters(p).complete);assert(!Object.hasOwn(targetSnapshot(p).parameters,'6.3'));
});

test('untouched invalid settings and fractional vendor values preserve their raw representation',()=>{
 const words={'5.145':51,'5.144':19,'3.77':12.375};
 const p=reopen(openWords(words));
 assert.equal(p.cycle,null);assert.equal(p.enabled,null);assert(!compareParameters(p).complete);
 assert.deepEqual(targetSnapshot(p).parameters,words);
});
test('deleting a producer retains its physical signal through graphical references',()=>{
 const p=openWords({'5.145':2,'5.144':1,'6.1':0,'6.2':7,'6.5':0,'6.6':256});
 splitProjectConnection(p,'bl2','A','bl1',{sender:'s',receiver:'r'},{sender:{x:1,y:1},receiver:{x:2,y:2}});
 removeProjectNode(p,'bl1');
 assert.equal(bySlot(p,2).values.A,256);
 assert.equal(bySlot(reopen(p),2).values.A,256);
 assert(validateProject(p).some(i=>i.level==='error'&&i.text.includes('256')));
});

test('v1 implicit operands follow the old exporter only for legacy editor files',()=>{
 const legacy={schema:LEGACY_SCHEMA,title:'legacy',cycle:50,extended:false,nodes:[
  {kind:'block',id:'b8',slot:8,code:8,values:{A:7},x:0,y:0}]};
 const p=parseProject(JSON.stringify(legacy));
 assert.equal(bySlot(p,8).values.B,0);
 p.enabled=0;
 assert.equal(compile(p).rows.find(r=>r.param==='6.31').value,0);
 assert.equal(bySlot(openWords({'5.145':50,'5.144':1,'6.29':8,'6.30':7}),8).values.B,undefined);
 delete legacy.cycle;assert.throws(()=>parseProject(JSON.stringify(legacy)));
});

test('drive routing retains physical slot, external bindings and unrelated settings',()=>{
 const words={'5.144':0,'5.145':8,'6.29':0,'6.30':7,'2.80':263,'2.96':263,'2.82':3};
 const p=openWords(words);
 assert.deepEqual(p.nodes.filter(n=>n.kind==='sink').map(n=>[n.param,n.links.input.pch]),[['2.80',263],['2.96',263]]);
 connectProjectInput(p,'sink2_80','input',7,'pch7');
 const changes=compareParameters(p).changes;
 assert.deepEqual(changes.map(r=>[r.param,r.category,r.before,r.value]),[['2.80','Binding',263,7]]);
 assert.deepEqual(targetSnapshot(reopen(p)).parameters,{...words,'2.80':7});
});

test('shared resource validation distinguishes special PCH from an unconfirmed physical OUT',()=>{
 const words={'5.145':1,'5.144':0,'6.1':0,'6.2':313,'6.5':41,'5.60':0,'5.62':-12,'5.63':0};
 const p=openWords(words);
 assert(validateProject(p).some(i=>i.level==='warning'&&i.text.includes('PCH.313')&&i.text.includes('5.145')));
 assert.deepEqual(targetSnapshot(reopen(p)).parameters,words);
 bySlot(p,1).values.A=257;
 assert(validateProject(p).some(i=>i.level==='warning'&&i.text.includes('PCH.257')&&i.text.includes('фізичного виходу')));
 bySlot(p,1).values.A=313;
 removeProjectNode(p,'bl2');
 assert(validateProject(p).some(i=>i.level==='error'&&i.text.includes('PCH.313')&&i.text.includes('блок активації')));
});

test('v1 migration preserves a saved PCH when a stale graphic ID points elsewhere',()=>{
 const p=parseProject(JSON.stringify({schema:LEGACY_SCHEMA,title:'v1',cycle:50,extended:false,nodes:[
  {kind:'block',id:'b8',slot:8,code:0,values:{A:7},x:20,y:20},
  {kind:'block',id:'b9',slot:9,code:0,values:{A:134},links:{A:{id:'b8',pch:263}},x:450,y:20}]}));
 assert.equal(bySlot(p,9).values.A,134);assert.equal(bySlot(p,9).links.A,undefined);
 assert(reopen(p).migrationLinkConflicts);p.enabled=0;assert.equal(compile(p).rows.find(r=>r.param==='6.34').value,134);
});

test('A1 · activation requires every active target slot and its operands',()=>{
 const p=openWords({'5.144':1,'5.145':3,'6.9':0,'6.10':134});
 assert.deepEqual(missingActiveTargetSlots(p),[1,2]);
 assert.deepEqual(compile(p).rows,[]);
 assert.throws(()=>targetSnapshot(p),/BL1, BL2/);
 assert.equal(p.baseline.parameters['5.144'],1);
 p.enabled=0;
 assert.equal(compile(p).rows.at(-1).value,0);
 assert.equal(targetSnapshot(p).parameters['5.144'],0);
 p.enabled=1;
 p.nodes.push({id:'replacement1',kind:'block',slot:1,code:23,values:{A:0},x:0,y:0},
  {id:'replacement2',kind:'block',slot:2,code:23,values:{},x:0,y:0});
 assert.throws(()=>targetSnapshot(p),/BL2/);
 bySlot(p,2).values.A=7;
 assert.equal(compile(p).rows.at(-1).value,1);
 assert.equal(compareParameters(p).complete,false);
 assert.equal(compile(decodeSnapshot(targetSnapshot(p))).rows.at(-1).value,1);
 const fresh=blank();fresh.enabled=1;fresh.cycle=2;fresh.nodes.push(bySlot(p,2));
 assert.deepEqual(compile(fresh).rows,[]);
 const unknown=openWords({'5.144':1,'5.145':1,'6.1':23,'6.2':2048});
 assert.throws(()=>targetSnapshot(unknown),/2048/);
 const reserved=openWords({'5.144':1,'5.145':1,'6.2':134,'6.5':23,'6.6':7});
 assert.equal(compile(reserved).rows.length,0);
 assert.throws(()=>movePhysicalSlot(reserved,bySlot(reserved,2),1));
 movePhysicalSlot(reserved,bySlot(reserved,2),1,{replaceUnread:true});
 assert.equal(compile(reserved).rows.at(-1).value,1);
 assert.equal(targetSnapshot(reserved).parameters['6.2'],7);
 assert.equal(reserved.baseline.parameters['6.2'],134);
});

test('A2 · imported Start A, AO, relay and constant deletion requires an explicit parameter action',()=>{
 const raw={'5.144':1,'5.145':1,'6.1':23,'6.2':320,'2.4':256,'2.80':256,'2.96':256,'5.120':73};
 const p=openWords(raw);
 for(const id of ['sink2_4','sink2_80','sink2_96','constant0'])assert.equal(removeProjectNode(p,id),false);
 assert(removeProjectNode(p,'sink2_4','keep'));
 assert(removeProjectNode(p,'sink2_80','zero'));
 assert(removeProjectNode(p,'sink2_96','zero'));
 assert(removeProjectNode(p,'constant0','zero'));
 const q=reopen(p),diff=compareParameters(q);
 assert(diff.complete);
 assert.deepEqual(diff.retained.map(r=>[r.param,r.value]),[['2.4',256]]);
 assert.deepEqual(diff.changes.map(r=>[r.param,r.before,r.value]),[['2.80',256,0],['2.96',256,0],['5.120',73,0]]);
 assert(diff.issues.some(i=>i.text.includes('5.120')&&i.text.includes('FBD')));
 assert.equal(bySlot(q,1).values.A,320);
 assert.deepEqual(targetSnapshot(q).parameters,{...raw,'2.80':0,'2.96':0,'5.120':0});
 for(const [param,value] of [['2.4',256],['2.80',0],['2.96',0],['5.120',0]])
  assert.equal(compile(q).rows.find(r=>r.param===param).value,value);
 const restored=restoreParameterNode(q,'2.4','start',0,0);
 connectProjectInput(q,restored.id,'input',7);
 assert.equal(targetSnapshot(reopen(q)).parameters['2.4'],7);
 assert.deepEqual(q.baseline.parameters,raw);
});

test('A2 · deleting a graphic source preserves imported binding words and raw values',()=>{
 const p=openWords({'5.144':0,'5.145':1,'6.1':23,'6.2':7,'2.4':7,'5.120':'73','5.121':null});
 assert(removeProjectNode(p,'pch7'));
 assert.equal(p.nodes.find(n=>n.param==='2.4').values.input,7);
 assert(removeProjectNode(p,'sink2_4','keep'));
 assert(removeProjectNode(p,'constant0','keep'));
 assert(removeProjectNode(p,'constant1','keep'));
 assert.equal(targetSnapshot(reopen(p)).parameters['2.4'],7);
 assert.equal(targetSnapshot(reopen(p)).parameters['5.120'],'73');
 assert(compareParameters(reopen(p)).unverified.some(r=>r.param==='5.121'));
 assert(!compile(p).rows.some(r=>r.param==='5.120'));
 const legacyDelete=openWords({'5.144':0,'5.145':1,'6.1':23,'6.2':7,'2.4':7});
 legacyDelete.nodes=legacyDelete.nodes.filter(n=>n.param!=='2.4');
 assert.deepEqual(compareParameters(reopen(legacyDelete)).hiddenParameters,['2.4']);
 assert.throws(()=>targetSnapshot(legacyDelete),/2\.4/);
});

test('A5 · disconnected markers and valid links cannot contradict saved physical operands',()=>{
 const raw={'5.144':0,'5.145':2,'6.1':23,'6.2':7,'6.5':23,'6.6':256};
 const p=openWords(raw);
 bySlot(p,1).disconnected=['A'];
 delete bySlot(p,1).links;
 assert.throws(()=>reopen(p),/FBD/);
 assert.throws(()=>parseProject(JSON.stringify(p)),/FBD/);
 const old=parseProject(JSON.stringify({...p,schema:LEGACY_SCHEMA}));
 assert(old.migrationLinkConflicts);
 assert.equal(bySlot(old,1).values.A,7);
 const q=openWords(raw);
 bySlot(q,2).values.A=7;
 assert.throws(()=>parseProject(JSON.stringify(q)),/FBD/);
 bySlot(q,2).values.A=256;
 bySlot(q,2).links.A.pch=7;
 const loaded=reopen(q);
 assert.equal(bySlot(loaded,2).links.A.pch,256);
 removeProjectNode(loaded,'bl1');
 assert.equal(bySlot(loaded,2).values.A,256);
});
