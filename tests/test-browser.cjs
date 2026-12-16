// Real-browser acceptance checks. Run npm ci and npx playwright-core install chromium.
// MFC_BROWSER=chrome or msedge can select an installed Chromium browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {pathToFileURL}=require('node:url');
async function main(){
 let automation;
 try{automation=require('playwright-core');}catch{throw Error('Browser checks NOT RUN: Playwright is unavailable. Run npm ci and npx playwright-core install chromium.');}
 const html=fs.readFileSync('docs/index.html');
 const fileUrl=pathToFileURL(path.resolve('MFC710_PLC_Studio.html')).href;
 const pagesPath='/MFC710-PLC-editor/';
 const server=process.env.MFC_BROWSER_TRANSPORT==='file'?null:
  http.createServer((req,res)=>{
   if(req.url!==pagesPath){res.writeHead(404).end();return;}
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html);
  });
 if(server)await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  const family=process.env.MFC_BROWSER;
  browser=await(family==='firefox'?automation.firefox.launch():automation.chromium.launch(family?{channel:family}:{}));
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(server?'http://127.0.0.1:'+server.address().port+pagesPath:fileUrl);
  let passed=0,failed=0;
  async function test(name,run){try{await run();passed++;console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+' '+e.stack);}}
  async function fixture(){await page.evaluate(()=>{
   clearConnectionGesture();clearSelectionGroup();project=blank();history=[];future=[];selected=null;selectedWire=null;pending=null;
   project.nodes=[{id:'b1',kind:'block',slot:1,code:0,x:180,y:200,values:{A:134}},{id:'b2',kind:'block',slot:2,code:0,x:650,y:200,values:{A:0}}];commit();centerDiagram();
  });}
  async function port(selector){const r=await page.locator(selector).boundingBox();assert(r,selector);return{x:r.x+r.width/2,y:r.y+r.height/2};}
  async function drag(a,b){await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:12});await page.mouse.up();}
  async function linePoint(){return page.locator('#wires .wire').first().evaluate(async ()=>{
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   // Rendering can replace the path while the test waits for layout.
   const wire=document.querySelector('#wires .wire');
   const length=wire.getTotalLength(),matrix=wire.getScreenCTM();
   for(const fraction of [0.5,0.4,0.6,0.3,0.7,0.2,0.8,0.1,0.9]){
    const point=wire.getPointAtLength(length*fraction).matrixTransform(matrix);
    const x=Math.round(point.x),y=Math.round(point.y);
    if(document.elementFromPoint(x,y)===wire)return {x,y};
   }
   throw Error('No clickable point on the rendered FBD wire.');
  });}
  await test('offline page and ten examples render and compile',async()=>{
   assert.equal(await page.title(),'MFC710 · PLC Studio');const ids=await page.evaluate(()=>PLC_EXAMPLES.map(e=>e.id));assert.equal(ids.length,10);
   assert.equal(await page.locator('#portal-home').getAttribute('href'),'https://roman-khoroshko-tech.github.io/');
   for(const id of ids){await page.evaluate(id=>loadPlcExample(id),id);assert.equal(await page.evaluate(()=>compile(project).issues.filter(i=>i.level==='error').length),0);assert(await page.locator('#nodes .node').count()>0);}
   await page.locator('#demo').click();assert.equal(await page.locator('.examples-menu button').count(),10);await page.keyboard.press('Escape');
  });
  await test('ports connect in both drag directions',async()=>{
   await fixture();const out=await port('[data-out="b1"]'),input=await port('[data-in="b2"]');
   await drag(out,input);assert.equal(await page.evaluate(()=>project.nodes[1].values.A),256);
   await page.locator('#undo').click();assert.equal(await page.evaluate(()=>project.nodes[1].values.A),0);
   await drag(input,out);assert.equal(await page.evaluate(()=>project.nodes[1].links.A.id),'b1');
  });
  await test('right-click splits and rejoins references',async()=>{
   await fixture();await page.evaluate(()=>connect('b2','A',256,'b1'));const p=await linePoint();await page.mouse.click(p.x,p.y,{button:'right'});
   await page.locator('.wire-menu:not([hidden]) button').filter({hasText:'Розбити на посилання'}).click();assert.equal(await page.locator('.reference').count(),2);
   await page.locator('.reference').first().click({button:'right'});await page.locator('.reference-context:not([hidden]) button').filter({hasText:'З’єднати назад'}).click();
   assert.equal(await page.locator('.reference').count(),0);assert.equal(await page.locator('#wires .wire').count(),1);
  });
  await test('waypoints move, persist through import and preserve physical configuration',async()=>{
   await fixture();await page.evaluate(()=>connect('b2','A',256,'b1'));const p=await linePoint();await page.mouse.dblclick(p.x,p.y);assert.equal(await page.locator('#wires .wire').count(),1);
   const physical=await page.evaluate(()=>({program:physicalProgram(project),delta:compareParameters(project)}));
   const next=await linePoint();await page.mouse.click(next.x,next.y,{button:'right'});await page.locator('.wire-menu:not([hidden]) button').filter({hasText:'Додати точку переміщення'}).click();assert.equal(await page.locator('.wire-waypoint').count(),1);
   await page.mouse.move(next.x,next.y);const handle=await port('.wire-waypoint');const before=await page.evaluate(()=>project.nodes[1].wireRoutes.A[0].y);await drag(handle,{x:handle.x,y:handle.y+90});assert(await page.evaluate(()=>project.nodes[1].wireRoutes.A[0].y)>before);
   const retainedRoute=await page.evaluate(()=>project.nodes[1].wireRoutes.A);
   const head=await port('#nodes [data-id="b2"] .nodehead');
   await drag(head,{x:head.x,y:head.y+55});
   assert.deepEqual(await page.evaluate(()=>project.nodes[1].wireRoutes.A),retainedRoute);
   const saved=await page.evaluate(()=>JSON.stringify(projectDocument(project)));
   await page.locator('#file').setInputFiles({name:'manual-route.json',mimeType:'application/json',buffer:Buffer.from(saved)});
   await page.waitForFunction(()=>document.querySelector('#file').value==='');
   assert.deepEqual(await page.evaluate(()=>project.nodes[1].wireRoutes.A),retainedRoute);
   assert.equal(await page.locator('.wire-waypoint').count(),1);
   assert.deepEqual(await page.evaluate(()=>({program:physicalProgram(project),delta:compareParameters(project)})),physical);
  });
  await test('marquee Delete and Ctrl+Z restore the graph',async()=>{
   await fixture();await page.evaluate(()=>connect('b2','A',256,'b1'));const before=await page.evaluate(()=>JSON.stringify(project));
   const r=await page.locator('#nodes .node').evaluateAll(nodes=>{const a=nodes.map(n=>n.getBoundingClientRect());return{left:Math.min(...a.map(n=>n.left)),right:Math.max(...a.map(n=>n.right)),top:Math.min(...a.map(n=>n.top)),bottom:Math.max(...a.map(n=>n.bottom))};});
   await drag({x:r.left-15,y:r.top-15},{x:r.right+15,y:r.bottom+15});await page.keyboard.press('Delete');assert.equal(await page.locator('#nodes .node').count(),0);await page.keyboard.press('Control+z');assert.equal(await page.evaluate(()=>JSON.stringify(project)),before);
  });
  await test('hidden Blocks preserves workspace and toolbar icons are equal',async()=>{
   await fixture();const button=page.locator('.panel-controls button').filter({hasText:/^Блоки$/});await button.click();assert.equal(await page.locator('.library').isVisible(),false);assert(await page.locator('.workspace').isVisible());assert((await page.locator('#viewport').boundingBox()).width>500);
   const focus=page.locator('#canvas-focus');
   const width=(await page.locator('#viewport').boundingBox()).width;
   await focus.click();
   assert.equal(await focus.getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('.validation').isVisible(),false);
   assert((await page.locator('#viewport').boundingBox()).width>=width);
   await focus.click();
   assert.equal(await page.locator('.library').isVisible(),false);
   assert(await page.locator('.validation').isVisible());
   await button.click();
   for(const width of [1920,1366,1280]){await page.setViewportSize({width,height:768});const sizes=await page.locator('.project-tools .icon-button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return[r.width,r.height];}));assert(sizes.length>=6);for(const [w,h]of sizes){assert.equal(w,36);assert.equal(h,36);}}
   await page.setViewportSize({width:1500,height:1000});
  });
  await test('JSON download, reimport, autosave and rejected import preserve data',async()=>{
   await fixture();await page.evaluate(()=>connect('b2','A',256,'b1'));const before=await page.evaluate(()=>JSON.stringify(projectDocument(project)));
   const downloaded=page.waitForEvent('download');await page.locator('#save').click();const stream=await(await downloaded).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()),JSON.parse(before));
   await page.locator('#new').click();
   await page.locator('#file').setInputFiles({name:'project.json',mimeType:'application/json',buffer:Buffer.from(before)});
   await page.waitForFunction(()=>document.querySelector('#file').value==='');
   assert.equal(await page.evaluate(()=>JSON.stringify(projectDocument(project))),before);
   await page.reload();
   assert.equal(await page.evaluate(()=>JSON.stringify(projectDocument(project))),before);
   await page.locator('#file').setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{"schema":"broken"}')});
   await page.waitForFunction(()=>document.querySelector('#file').value==='');
   assert.equal(await page.evaluate(()=>JSON.stringify(projectDocument(project))),before);
  });
  await test('BL8 snapshot survives editing, saving, reload and physical comparison',async()=>{
   await page.locator('#file').setInputFiles('tests/fixtures/generator-bl8.json');
   const card=page.locator('.node[data-id="bl8"]');
   await card.waitFor();await card.locator('.nodehead').click();
   assert.equal(await page.locator('[data-edit="slot"]').inputValue(),'8');
   await page.locator('[data-value="B"]').fill('11');await page.locator('[data-value="B"]').press('Tab');
   await page.locator('#comparison').click();await page.locator('#dialogbody table tbody tr').waitFor();
   assert.equal(await page.locator('#dialogbody table tbody tr').count(),1);
   assert((await page.locator('#dialogbody table').innerText()).includes('6.31'));
   await page.locator('#close').click();await page.locator('#undo').click();
   await page.reload();assert.equal(await page.locator('#cycle').inputValue(),'50');
   assert.deepEqual(await page.evaluate(()=>compareParameters(project).changes),[]);
   assert(await card.locator('[data-pch="263"]').count());
  });
  await test('A9 · large JSON downloads reopen at the UTF-8 byte limit',async()=>{
   const original=JSON.parse(fs.readFileSync('tests/fixtures/generator-bl8.json','utf8'));
   const opaque='99.1',limit=4_000_000;
   const upload=async buffer=>{
    await page.locator('#file').setInputFiles({name:'near-limit.json',mimeType:'application/json',buffer});
    await page.waitForFunction(()=>document.querySelector('#file').value==='');
   };
   const download=async selector=>{
    const waiting=page.waitForEvent('download');
    await page.locator(selector).click();
    const stream=await(await waiting).createReadStream(),chunks=[];
    for await(const chunk of stream)chunks.push(chunk);
    return Buffer.concat(chunks);
   };
   const unicode='Їź🌐'.repeat(200_000);
   original.parameters[opaque]=unicode;
   const padding=1_999_809-Buffer.byteLength(JSON.stringify(original));
   original.parameters[opaque]+='a'.repeat(padding);
   const nearOldLimit=Buffer.from(JSON.stringify(original));
   assert.equal(nearOldLimit.length,1_999_809);
   await upload(nearOldLimit);
   const paddedProject=await download('#save');
   assert(paddedProject.length>2_000_000);
   await page.locator('#new').click();
   await upload(paddedProject);
   assert(await page.evaluate(opaque=>project.baseline.parameters[opaque].startsWith('Їź🌐'),opaque));
   assert.deepEqual(await page.evaluate(()=>compareParameters(project).changes),[]);

   const exact=JSON.parse(paddedProject.toString());
   exact.baseline.parameters[opaque]+='b'.repeat(limit-Buffer.byteLength(JSON.stringify(exact)));
   await upload(Buffer.from(JSON.stringify(exact)));
   const compactProject=await download('#save');
   assert.equal(compactProject.length,limit);
   assert.equal(compactProject.toString(),JSON.stringify(exact));
   await page.locator('#new').click();
   await upload(compactProject);
   assert.deepEqual(await page.evaluate(()=>compareParameters(project).changes),[]);
   assert.equal(await page.evaluate(opaque=>project.baseline.parameters[opaque].at(-1),opaque),'b');
   const stored=await page.evaluate(()=>localStorage.getItem('mfc710-project-v2'));
   const readLast=()=>page.evaluate(opaque=>project.baseline.parameters[opaque].at(-1),opaque);
   exact.baseline.parameters[opaque]=exact.baseline.parameters[opaque].slice(0,-1)+'c';
   await upload(Buffer.from(JSON.stringify(exact)+' '));
   await page.waitForFunction(()=>document.querySelector('#toast').textContent==='Файл завеликий.');
   assert.equal(await readLast(),'b');
   assert.equal(await page.evaluate(()=>localStorage.getItem('mfc710-project-v2')),stored);

   await page.locator('#comparison').click();
   const originalDownload=await download('#original-words');
   await page.locator('#close').click();
   await page.locator('#new').click();
   await upload(originalDownload);
   assert.equal(await readLast(),'b');
  });
  await test('parameter table opens and runtime has no uncaught errors',async()=>{
   await fixture();await page.locator('#export').click();assert(await page.locator('#dialog').isVisible());assert((await page.locator('#dialogbody table').innerText()).includes('5.145'));await page.locator('#close').click();assert.deepEqual(errors,[]);
  });
  await test('A4 · reimport clears selected wires before Delete',async()=>{
   await fixture();await page.evaluate(()=>connect('b2','A',256,'b1'));
   const before=await page.evaluate(()=>JSON.stringify(projectDocument(project)));
   await page.locator('#wires .wire').first().dispatchEvent('click');
   assert.equal(await page.evaluate(()=>selectedWire?.id),'b2');
   await page.locator('#file').setInputFiles({name:'same.json',mimeType:'application/json',buffer:Buffer.from(before)});
   await page.waitForFunction(()=>document.querySelector('#file').value==='');
   await page.locator('#wires .selected-wire').waitFor({state:'detached'});
   await page.keyboard.press('Delete');
   assert.equal(await page.evaluate(()=>JSON.stringify(projectDocument(project))),before);
  });
  await test('A2 · deleting an imported binding requires an explicit target decision',async()=>{
   const raw={schema:'mfc710-parameter-snapshot/1',device:{model:'MFC710',firmware:null},
    parameters:{'5.144':1,'5.145':1,'6.1':23,'6.2':7,'2.4':256}};
   await page.locator('#file').setInputFiles({name:'binding.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});
   const start=page.locator('#nodes [data-id="sink2_4"]');
   await start.waitFor();
   await page.evaluate(()=>{selected='sink2_4';setUILanguage('en');render();});
   await page.locator('#delete').click();
   assert(await page.locator('#remove-keep').isVisible());
   await page.waitForFunction(()=>document.querySelector('#remove-keep')?.textContent==='Remove nodes and keep values');
   await page.locator('#remove-zero').click();
   await start.waitFor({state:'detached'});
   await page.locator('#comparison').click();
   const row=page.locator('#dialogbody tbody tr').filter({hasText:'2.4'});
   assert.deepEqual((await row.locator('td').allTextContents()).slice(0,4),['2.4','256','0','Δ']);
   await page.locator('[data-restore-param="2.4"]').click();
   assert.equal(await page.evaluate(()=>project.nodes.find(n=>n.param==='2.4').values.input),0);
   await page.evaluate(()=>setUILanguage('uk'));
  });
  await test('A4 · undo closes contextual menus for the replaced project',async()=>{
   await fixture();await page.evaluate(()=>{connect('b2','A',256,'b1');snapshot();project.title='Undo fixture';commit();});
   const point=await linePoint();await page.mouse.click(point.x,point.y,{button:'right'});
   await page.locator('.wire-menu:not([hidden])').waitFor();
   await page.keyboard.press('Control+z');
   await page.locator('.wire-menu:not([hidden])').waitFor({state:'detached'});
   assert.equal(await page.evaluate(()=>wireMenuTarget),null);
   assert.equal(await page.evaluate(()=>project.nodes[1].values.A),256);
  });
  await test('A8 · file URL opens offline, downloads CSV and renders print layout',async()=>{
   const offline=await browser.newPage({offline:true,viewport:{width:1500,height:1000}}),offlineErrors=[];
   try{
    offline.on('pageerror',error=>offlineErrors.push(error.message));
    await offline.goto(fileUrl);
    await offline.evaluate(()=>loadPlcExample('setpoints'));
    const output=await offline.evaluate(()=>createSimulator(physicalProgram(project)).step({2:1}).currentPch[256]);
    assert.deepEqual(output,{number:400,logic:true});
    for(const locale of ['en','pl','uk']){
     await offline.evaluate(language=>setUILanguage(language),locale);
     assert.equal(await offline.evaluate(()=>uiLanguage),locale);
     assert(await offline.locator('#nodes .node').count()>0);
    }
    await offline.locator('#export').click();
    const downloadEvent=offline.waitForEvent('download');
    await offline.locator('#csv').click();
    const csv=await downloadEvent,chunks=[];
    assert.equal(csv.suggestedFilename(),'mfc710-parameters.csv');
    for await(const chunk of await csv.createReadStream())chunks.push(chunk);
    assert.match(Buffer.concat(chunks).toString('utf8'),/"5\.145";"2"/);
    await offline.evaluate(()=>{window.print=()=>{window.testPrintRequested=true;};});
    await offline.locator('#print').click();
    assert(await offline.evaluate(()=>window.testPrintRequested));
    await offline.emulateMedia({media:'print'});
    assert(await offline.locator('#dialogbody table').isVisible());
    if(family!=='firefox')assert.equal((await offline.pdf()).subarray(0,5).toString(),'%PDF-');
    assert.deepEqual(offlineErrors,[]);
   }finally{await offline.close();}
  });
  async function importSimulationFixture(target,parameters){
   const snapshot={schema:'mfc710-parameter-snapshot/1',device:{model:'MFC710',firmware:null},parameters};
   await target.locator('#file').setInputFiles({name:'simulation.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(snapshot))});
   await target.waitForFunction(()=>document.querySelector('#file').value==='');
  }
  async function captureConfiguration(target){
   return target.evaluate(()=>({
    document:projectDocument(project),physical:physicalProgram(project),delta:compareParameters(project),
    saved:localStorage.getItem('mfc710-project-v2'),history:[...history],future:[...future]
   }));
  }
  async function downloadTrace(target){
   const waiting=target.waitForEvent('download');
   await target.locator('#sim-csv').click();
   const download=await waiting;
   assert.equal(download.suggestedFilename(),'mfc710-simulation.csv');
   const chunks=[];
   for await(const chunk of await download.createReadStream())chunks.push(chunk);
   return Buffer.concat(chunks).toString('utf8').trim().split(/\r?\n/);
  }
  async function addWatch(target,pch){
   await target.locator('#sim-watch-select').selectOption(String(pch));
   await target.locator('#sim-watch-add').click();
  }
  await test('4B · EDIT creates a logic block and SIMULATION protects the editor history',async()=>{
   await page.locator('#new').click();
   await page.locator('[data-add="f:23"]').click();
   await page.locator('[data-value="A"]').selectOption('1');
   await page.locator('[data-add="p:1"]').click();
   await page.locator('#enabled').selectOption('1');
   const before=await captureConfiguration(page);
   await page.locator('#simulation-mode').click();
   try{
    for(const selector of ['#new','#import','#demo','#export','#title','#enabled','#cycle','#undo']){
     assert(await page.locator(selector).isDisabled(),selector);
    }
    assert.equal(await page.locator('#enabled').inputValue(),'1');
    assert.equal(await page.locator('#cycle').inputValue(),'1');
    const fbdSwitch=page.locator('#nodes [data-sim-focus="1"]');
    assert.equal(await fbdSwitch.getAttribute('aria-pressed'),'mixed');
    await fbdSwitch.click();
    assert.equal(await page.locator('[data-sim-input="1"]').isChecked(),true);
    await page.locator('[data-sim-input="1"]').uncheck();
    await page.locator('#sim-step').click();
    assert.equal(Number(await page.locator('#sim-cycles').innerText()),1);
    assert.match(await page.locator('#nodes [data-sim-output="256"]').innerText(),/\b1\b/);
    assert.equal(await page.locator('#nodes [data-sim-read="A"]').getAttribute('data-quality'),'low');
    await page.locator('[data-sim-input="1"]').check();
    await page.locator('#sim-step').click();
    assert.match(await page.locator('#nodes [data-sim-output="256"]').innerText(),/\b0\b/);
    assert.equal(await page.locator('#nodes [data-sim-read="A"]').getAttribute('data-quality'),'high');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Control+z');
    assert.deepEqual(await captureConfiguration(page),before);
   }finally{await page.locator('#simulation-mode').click();}
   assert.equal(await page.locator('#undo').isEnabled(),true);
   assert.deepEqual(await captureConfiguration(page),before);
  });
  await test('4B · imported analog and drive signals, DI pulse, Watch, chart and CSV',async()=>{
   await importSimulationFixture(page,{
    '5.144':1,'5.145':3,'6.1':9,'6.2':134,'6.3':147,'6.4':1,'6.5':23,'6.6':256,
    '6.9':19,'6.10':61,'6.11':7,'6.12':7,'2.80':256
   });
   await page.locator('#nodes [data-id="bl3"]').waitFor();
   const lanes=await page.evaluate(()=>['pch134','bl1','sink2_80'].map(id=>project.nodes.find(n=>n.id===id).x));
   assert(lanes[0]<lanes[1]&&lanes[1]<lanes[2]);
   const before=await captureConfiguration(page);
   await page.locator('#simulation-mode').click();
   try{
    await page.locator('[data-sim-input="1"]').check();
    await page.locator('[data-sim-input="1"]').uncheck();
    const analog=page.locator('[data-sim-input="134"]');
    await analog.fill('425');
    await analog.press('Tab');
    assert.equal(await page.locator('[data-sim-slider="134"]').inputValue(),'425');
    const internal=page.locator('[data-sim-input="61"]');
    if(await internal.getAttribute('type')==='checkbox')await internal.check();
    else{await internal.fill('1');await internal.press('Tab');}
    assert.equal(await page.locator('[data-sim-input="256"]').count(),0);
    await addWatch(page,134);
    await page.locator('#nodes [data-sim-watch="256"]').check();
    await page.locator('#sim-step').click();
    const out1=page.locator('#nodes [data-sim-output="256"]');
    const out2=page.locator('#nodes [data-sim-output="257"]');
    const out3=page.locator('#nodes [data-sim-output="258"]');
    assert.match(await out1.innerText(),/\b425\b/);
    assert.match(await out2.innerText(),/\b0\b/);
    assert.match(await out3.innerText(),/\b1\b/);
    assert.match(await page.locator('#sim-watch-table [data-sim-pch="134"]').innerText(),/42[.,]5\s*%/);
    assert.match(await page.locator('#sim-time').innerText(),/0[.,]6/);
    await page.locator('[data-sim-pulse="1"]').click();
    await page.locator('#sim-step').click();
    assert.match(await out1.innerText(),/\b1000\b/);
    await page.locator('#sim-step').click();
    assert.match(await out1.innerText(),/\b425\b/);
    await page.locator('[data-sim-slider="134"]').press('ArrowRight');
    assert.notEqual(await analog.inputValue(),'425');
    assert(await page.locator('#sim-chart').isVisible());
    assert.match(await page.locator('#sim-chart [data-sim-series="256"] .sim-chart-trace').getAttribute('d'),/H .* V /);
    const csv=await downloadTrace(page);
    assert.match(csv[0],/^scan,virtual_time_ms,PCH\.134_raw,/);
    assert.deepEqual(csv.slice(1),[
     '1,0.6,425,1,exact,425,1,exact',
     '2,1.2,425,1,exact,1000,1,exact',
     '3,1.8,425,1,exact,425,1,exact'
    ]);
    await page.locator('[data-sim-remove="256"]').click();
    assert.equal(await page.locator('#sim-watch-table [data-sim-pch="256"]').count(),0);
    assert.deepEqual(await downloadTrace(page),csv);
    await page.locator('#sim-stop').click();
    await page.locator('[data-sim-pulse="1"]').click();
    await page.locator('#sim-step').click();
    assert.equal(await page.locator('#sim-cycles').innerText(),'1');
    assert.match(await out1.innerText(),/\b1000\b/);
    await page.locator('#comparison').click();
    assert(await page.locator('#dialog').isVisible());
    assert.equal(await page.locator('[data-restore-param]').count(),0);
    await page.locator('#close').click();
    assert.deepEqual(await captureConfiguration(page),before);
   }finally{await page.locator('#simulation-mode').click();}
   assert.deepEqual(await captureConfiguration(page),before);
  });
  await test('4B · direct and feedback paths keep the same trace at different playback speeds',async()=>{
   // A low DI masks the initially unknown backward link. After that, F23
   // reads the freshly written BL1, while BL1 uses BL2 from the prior scan.
   await importSimulationFixture(page,{
    '5.144':1,'5.145':2,'6.1':19,'6.2':257,'6.3':1,'6.4':7,'6.5':23,'6.6':256
   });
   await page.locator('#nodes [data-id="bl2"]').waitFor();
   await page.clock.install();
   await page.locator('#simulation-mode').click();
   try{
    for(const pch of [256,257])await addWatch(page,pch);
    const di=page.locator('[data-sim-input="1"]');
    const count=async()=>Number(await page.locator('#sim-cycles').innerText());
    const baseline=async speed=>{
     await page.locator('#sim-reset').click();
     assert.equal(await count(),0);
     await page.locator('#sim-speed').selectOption(speed);
     await di.check();
     await di.uncheck();
     await page.locator('#sim-step').click();
     assert.match(await page.locator('#nodes [data-sim-output="256"]').innerText(),/\b0\b/);
     assert.match(await page.locator('#nodes [data-sim-output="257"]').innerText(),/\b1\b/);
     assert.equal(await page.locator('#nodes [data-id="bl1"] [data-sim-read="A"]').getAttribute('data-quality'),'unknown');
     assert.equal(await page.locator('#nodes [data-id="bl2"] [data-sim-read="A"]').innerText(),'0');
     await di.check();
     await page.locator('#sim-pause').click();
     await page.clock.runFor(250);
     await page.locator('#sim-pause').click();
     const paused=await count();
     assert(paused>=5);
     await page.clock.runFor(150);
     assert.equal(await count(),paused);
     await page.locator('#sim-pause').click();
     await page.clock.runFor(150);
     await page.locator('#sim-stop').click();
     const stopped=await count();
     assert(stopped>paused);
     await page.clock.runFor(150);
     assert.equal(await count(),stopped);
     return (await downloadTrace(page)).slice(0,8);
    };
    const slow=await baseline('1'),fast=await baseline('20');
    assert.deepEqual(slow,fast);
    assert.deepEqual(slow.slice(1,5),[
     '1,0.4,0,0,exact,1,1,exact',
     '2,0.8,1,1,exact,0,0,exact',
     '3,1.2,0,0,exact,1,1,exact',
     '4,1.6,1,1,exact,0,0,exact'
    ]);
    await page.locator('#sim-reset').click();
    await page.locator('#sim-run').click();
    assert(await count()>0);
   }finally{
    await page.locator('#simulation-mode').click();
    await page.reload();
   }
  });
  await test('4B · offline imported F34 remains unknown and diagnostic in all languages',async()=>{
   const offline=await browser.newPage({offline:true,viewport:{width:1500,height:1000}}),offlineErrors=[];
   try{
    offline.on('pageerror',error=>offlineErrors.push(error.message));
    await offline.goto(fileUrl);
    await offline.locator('#file').setInputFiles('tests/fixtures/generator-bl8.json');
    await offline.locator('#nodes [data-id="bl8"]').waitFor();
    const before=await captureConfiguration(offline);
    await offline.locator('#simulation-mode').click();
    await offline.locator('#sim-step').click();
    for(const locale of ['uk','en','pl']){
     await offline.evaluate(language=>setUILanguage(language),locale);
     assert.equal(await offline.evaluate(()=>document.documentElement.lang),locale);
     assert(await offline.locator('#sim-step').isVisible());
     assert.equal(await offline.locator('#nodes [data-sim-output="263"]').getAttribute('data-quality'),'unknown');
     assert.match(await offline.locator('#sim-diagnostics').innerText(),/BL8 F34/);
    }
    await offline.locator('#simulation-mode').click();
    assert.deepEqual(await captureConfiguration(offline),before);
    assert.deepEqual(offlineErrors,[]);
   }finally{await offline.close();}
  });
  await test('4B · FBD and Watch preserve a known high with unknown numeric magnitude',async()=>{
   await importSimulationFixture(page,{'5.144':1,'5.145':1,'6.1':31,'6.2':7,'6.3':1,'6.4':0});
   await page.locator('#nodes [data-id="bl1"]').waitFor();
   await page.locator('#simulation-mode').click();
   try{
    await page.locator('[data-sim-clear="1"]').click();
    await addWatch(page,256);
    await page.locator('#sim-step').click();
    const display=page.locator('#nodes [data-sim-output="256"]');
    assert.equal(await display.getAttribute('data-quality'),'partial');
    assert.match(await display.innerText(),/H.*\?/);
    assert.match(await page.locator('#sim-watch-table [data-sim-pch="256"] [data-sim-raw]').innerText(),/H.*\?/);
    assert.equal((await downloadTrace(page))[1],'1,0.2,,1,partial');
   }finally{await page.locator('#simulation-mode').click();}
  });
  await test('FBD workflow creates, simulates, parameterizes and reopens Start A and AO1 assignments',async()=>{
   await page.locator('#new').click();
   await page.locator('#home').click();
   async function addAndPlace(key,dx,dy,query=''){
    const search=page.locator('#search');
    await search.fill(query);
    await page.locator(`[data-add="${key}"]`).click();
    const card=page.locator('#nodes .node.selected');
    const id=await card.getAttribute('data-id');
    const heading=await port(`#nodes [data-id="${id}"] .nodehead`);
    await drag(heading,{x:heading.x+dx,y:heading.y+dy});
    return id;
   }
   const block=await addAndPlace('f:23',320,115,'F23');
   const source=await addAndPlace('p:1',35,25,'PCH.001');
   const start=await addAndPlace('sink:2.4',565,50,'2.4');
   const analog=await addAndPlace('sink:2.80',565,265,'2.80');
   await page.locator('#search').fill('');
   await page.locator('#home').click();
   async function connectPorts(sourceId,targetId,field){
    await page.locator(`#nodes [data-out="${sourceId}"]`).click();
    await page.locator(`#nodes [data-in="${targetId}"][data-field="${field}"]`).click();
   }
   await connectPorts(source,block,'A');
   await connectPorts(block,start,'input');
   await connectPorts(block,analog,'input');
   await page.locator('#enabled').selectOption('1');
   const before=await captureConfiguration(page);
   assert.equal(before.physical.cycle,1);
   assert.equal(before.physical.enabled,1);
   await page.locator('#simulation-mode').click();
   try{
    await page.locator('[data-sim-section="sim-details"]').click();
    assert.equal(await page.locator('#sim-details').evaluate(details=>details.open),true);
    await page.locator('[data-sim-section="sim-input-section"]').click();
    await page.locator('#nodes [data-sim-focus="1"]').click();
    await page.locator('#sim-step').click();
    assert.equal(await page.locator('#nodes [data-sim-output="256"]').innerText(),'0');
    await page.locator('#nodes [data-sim-focus="1"]').click();
    await page.locator('#sim-step').click();
    assert.equal(await page.locator('#nodes [data-sim-output="256"]').innerText(),'1');
   }finally{await page.locator('#simulation-mode').click();}
   assert.deepEqual(await captureConfiguration(page),before);
   await page.locator('#export').click();
   const table=page.locator('#dialogbody table');
   for(const [parameter,value] of [['5.145','1'],['6.1','23'],['6.2','1'],['2.4','256'],['2.80','256']]){
    const row=table.locator('tbody tr').filter({has:page.locator('td:nth-child(2)',{hasText:new RegExp('^'+parameter.replace('.','\\.')+'$')})});
    assert.equal(await row.locator('td:nth-child(3)').innerText(),value,parameter);
   }
   const search=page.locator('#parameter-search');
   await search.fill('2.80');
   assert.equal(await table.locator('tbody tr:visible').count(),1);
   await search.fill('');
   const cycleGroup=await table.locator('tbody tr').filter({has:page.locator('td:nth-child(2)',{hasText:/^5\.145$/})}).getAttribute('data-parameter-group');
   await page.locator('#parameter-group').selectOption(cycleGroup);
   assert.equal(await table.locator('tbody tr:visible').count(),1);
   const csvReady=page.waitForEvent('download');
   await page.locator('#csv').click();
   const csv=[];
   for await(const chunk of await(await csvReady).createReadStream())csv.push(chunk);
   assert.match(Buffer.concat(csv).toString('utf8'),/"2\.80";"256"/);
   await page.locator('#close').click();
   await page.locator('#comparison').click();
   await page.locator('#parameter-group').selectOption('?');
   await page.locator('#parameter-search').fill('2.4');
   assert.equal(await page.locator('#dialogbody tbody tr:visible td:first-child').innerText(),'2.4');
   await page.locator('#close').click();
   const fileReady=page.waitForEvent('download');
   await page.locator('#save').click();
   const contents=[];
   for await(const chunk of await(await fileReady).createReadStream())contents.push(chunk);
   const buffer=Buffer.concat(contents);
   const persisted=JSON.stringify(before.document);
   assert.deepEqual(JSON.parse(buffer.toString()),JSON.parse(persisted));
   await page.locator('#new').click();
   await page.locator('#file').setInputFiles({name:'drive-assignments.json',mimeType:'application/json',buffer});
   await page.waitForFunction(()=>document.querySelector('#file').value==='');
   await page.reload();
   assert.equal(await page.evaluate(()=>JSON.stringify(projectDocument(project))),persisted);
   assert.deepEqual(await page.evaluate(()=>physicalProgram(project)),before.physical);
   assert.deepEqual(await page.evaluate(()=>compareParameters(project)),before.delta);
  });
  await test('group alignment is graphical and group clipboard allocates separate physical slots',async()=>{
   await fixture();
   await page.evaluate(()=>{
    project.nodes[1].y=390;
    project.cycle=2;
    connect('b2','A',256,'b1');
    commit();
    centerDiagram();
   });
   const head=id=>page.locator(`#nodes [data-id="${id}"] .nodehead`);
   async function selectGroup(){
    await head('b1').click();
    await head('b2').click({modifiers:['Shift']});
    assert.equal(await page.locator('#nodes .group-selected').count(),2);
   }
   await selectGroup();
   const before=await captureConfiguration(page);
   const rowsBefore=await page.evaluate(()=>compile(project).rows);
   await page.locator('#align-left').click();
   const aligned=await page.evaluate(()=>project.nodes.map(({x,y})=>({x,y})));
   assert.equal(aligned[0].x,aligned[1].x);
   assert.notEqual(aligned[0].y,aligned[1].y);
   assert.deepEqual(await page.evaluate(()=>physicalProgram(project)),before.physical);
   assert.deepEqual(await page.evaluate(()=>compareParameters(project)),before.delta);
   assert.deepEqual(await page.evaluate(()=>compile(project).rows),rowsBefore);
   await page.keyboard.press('Control+z');
   assert.equal(await page.evaluate(()=>JSON.stringify(projectDocument(project))),JSON.stringify(before.document));
   await page.keyboard.press('Control+Shift+z');
   assert.deepEqual(await page.evaluate(()=>project.nodes.map(({x,y})=>({x,y}))),aligned);
   await selectGroup();
   await page.keyboard.press('Control+c');
   await page.keyboard.press('Control+v');
   const pasted=await page.evaluate(()=>project.nodes.map(({id,slot,values,links})=>({id,slot,values,links})));
   assert.equal(pasted.length,4);
   assert.deepEqual(pasted.map(node=>node.slot),[1,2,3,4]);
   assert.deepEqual(pasted.slice(0,2).map(node=>node.values),before.physical.slots.map(node=>node.values));
   assert.equal(pasted[3].values.A,258);
   assert.deepEqual(pasted[3].links.A,{id:pasted[2].id,pch:258});
   assert.equal(await page.locator('#cycle').inputValue(),'2');
   assert.equal(await page.locator('#enabled').inputValue(),String(before.physical.enabled));
   await page.keyboard.press('Control+z');
   assert.deepEqual(await page.evaluate(()=>physicalProgram(project)),before.physical);
  });
  await test('4B · runtime has no uncaught errors',async()=>assert.deepEqual(errors,[]));
  console.log(passed+' browser checks passed; '+failed+' failed.');if(failed)process.exitCode=1;
 }finally{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
