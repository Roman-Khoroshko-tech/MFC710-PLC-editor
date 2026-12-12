const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
vm.runInThisContext(['catalog.js','references.js','engine.js','editing.js','example-layout.js','examples.js'].map(file=>fs.readFileSync('src/'+file,'utf8')).join('\n'));
const routing=fs.readFileSync('src/wire-routing.js','utf8');vm.runInThisContext(routing);
let count=0;function test(name,fn){fn();count++;console.log('PASS '+name);}
test('orthogonal routes keep both endpoints fixed and pass through the dragged point',()=>{
 const points=connectionPoints(200,100,500,200,{x:350,y:400});
 assert.deepEqual(points[0],{x:200,y:100});assert.deepEqual(points.at(-1),{x:500,y:200});
 assert(points.some(p=>p.x===350&&p.y===400));
 assert(points.slice(1).every((p,i)=>p.x===points[i].x||p.y===points[i].y));
 assert.match(connectionPath(200,100,500,200,{x:350,y:400}),/^M 200 100(?: [HV] \d+)+$/);
});
test('crossing detector distinguishes a true intersection from separated paths',()=>{
 assert(wireLinesCross([{x:50,y:0},{x:50,y:100}],[{x:0,y:50},{x:100,y:50}]));assert(!wireLinesCross([{x:0,y:0},{x:100,y:0}],[{x:0,y:100},{x:100,y:100}]));
});
test('automatic wires choose clear lanes through intervening blocks and feedback paths',()=>{
 const boxes=[{left:40,top:40,right:195,bottom:195},{left:245,top:55,right:390,bottom:210},{left:455,top:35,right:610,bottom:185}];
 const forward=connectionPoints(195,100,455,110,null,{boxes});
 const feedback=connectionPoints(610,145,40,125,null,{boxes});
 // Ignore the plug stubs, which intentionally enter the source/target padding.
 for(const points of [forward,feedback]){
  assert.equal(wireBoxIntersections(points.slice(1,-1),boxes).length,0);
  assert(points.slice(1).every((p,i)=>p.x===points[i].x||p.y===points[i].y));
 }
});
test('separate nets receive crossing gaps, and a shared Y branch receives a junction',()=>{
 const wires=[
  {net:'a',points:[{x:0,y:40},{x:30,y:40},{x:30,y:100},{x:80,y:100}]},
  {net:'a',points:[{x:0,y:40},{x:80,y:40}]},
  {net:'b',points:[{x:0,y:65},{x:90,y:65}]}
 ];
 wireCrossingGaps(wires);
 assert.deepEqual([...wires[0].gaps],[[1,[65]]]);
 assert.equal(wirePath(wires[0].points,wires[0].gaps),'M 0 40 H 30 V 60 M 30 70 V 100 H 80');
 assert.deepEqual(wireJunctions(wires),[{x:30,y:40}]);
});
test('example planner keeps unambiguous direct wires and reroutes crossings first',()=>{
 const direct={id:'b',sourceId:'a',key:'A',x1:200,y1:100,x2:500,y2:100};planExampleWires([direct],[]);assert(!direct.route&&!direct.removed);
 const edges=[{...direct},{id:'d',sourceId:'c',key:'A',x1:200,y1:200,x2:500,y2:0}];planExampleWires(edges,[]);assert(edges.some(e=>e.route));for(const e of edges.filter(e=>!e.removed))assert.equal(exampleWireScore(e,e.points,edges,[]),0);
});
test('all templates start with direct links and retain their exact PLC configuration',()=>{
 for(const entry of PLC_EXAMPLES){const data=entry.build(),p=data.project;if(!data.layoutLocked)assert(!p.nodes.some(isReference));assert(p.nodes.some(n=>n.links));assert(!compile(p).issues.some(i=>i.level==='error'));for(const n of p.nodes)for(const f of fields(n))if(f.type==='pch'&&(n.values[f.key]===0||n.values[f.key]===7))assert(!n.links?.[f.key]);}
});
test('manual wire routes roundtrip in JSON without adding PLC parameters',()=>{
 const p=buildPlcExample('motopot').project,b=p.nodes.find(n=>n.id==='b2'),before=compile(p).rows;b.wireRoutes={A:{x:650,y:480}};const parsed=parseProject(JSON.stringify(p));assert.deepEqual(parsed.nodes.find(n=>n.id==='b2').wireRoutes,b.wireRoutes);assert.deepEqual(compile(parsed).rows,before);disconnectProjectInput(parsed,'b2','A');assert(!parsed.nodes.find(n=>n.id==='b2').wireRoutes.A);
});
test('double click does not delete wires and right-click menu includes delete',()=>{
 assert(!fs.readFileSync('src/app.js','utf8').includes("$('#wires').ondblclick"));assert(fs.readFileSync('src/wire-menu.js','utf8').includes("deleteWireButton.textContent='Видалити'"));
 const html=fs.readFileSync('src/index.html','utf8'),header=html.slice(html.indexOf('<header>'),html.indexOf('</header>'));assert(!header.includes('інструкція 7.4'));
});
console.log(count+' wire layout tests passed.');
