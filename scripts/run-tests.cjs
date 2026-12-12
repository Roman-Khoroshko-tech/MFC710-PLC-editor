const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),crypto=require('node:crypto');
const root=path.join(__dirname,'..'),testDir=path.join(root,'tests'),includeBrowser=process.argv.includes('--browser'),results=[];
process.chdir(root);
const build=spawnSync(process.execPath,[path.join(__dirname,'build-offline.cjs')],{cwd:root,encoding:'utf8'});
if(build.status!==0){process.stderr.write(build.stderr||build.stdout||'Build failed');process.exit(1);}
console.log(build.stdout.trim());
const files=fs.readdirSync(testDir).filter(name=>/^test(?:-[\w-]+)?\.cjs$/.test(name)&&(includeBrowser||name!=='test-browser.cjs')).sort();
for(const file of files){
 const run=spawnSync(process.execPath,[path.join(testDir,file)],{cwd:root,encoding:'utf8',timeout:includeBrowser&&file==='test-browser.cjs'?180000:60000,maxBuffer:4*1024*1024});
 const output=(run.stdout||'')+(run.stderr||'');
 const result={file,pass:run.status===0,checks:(run.stdout?.match(/^PASS /gm)||[]).length};results.push(result);
 console.log(`${result.pass?'PASS':'FAIL'} ${file}: ${result.checks} checks`);
 if(!result.pass)process.stderr.write(output+(run.error?.message||''));
}
const checks=results.reduce((sum,result)=>sum+result.checks,0),failed=results.filter(result=>!result.pass);
console.log(`${checks} checks; ${results.length-failed.length}/${results.length} suites passed. Browser: ${includeBrowser?'included':'NOT RUN'}.`);
if(process.argv.includes('--report')){
 const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'MFC710_PLC_Studio.html'))).digest('hex');
 const report=[
  '# Автоматичні перевірки MFC710 PLC Studio',
  new Date().toISOString(),
  `Перевірок: ${checks}. Успішних наборів: ${results.length-failed.length}/${results.length}.`,
  '| Набір | Перевірок пройдено | Результат |\n|---|---:|---|\n'+results.map(r=>
   `| ${r.file} | ${r.checks} | ${r.pass?'Пройдено':'Помилка'} |`).join('\n'),
  'Playwright: '+(includeBrowser?(results.find(r=>r.file==='test-browser.cjs')?.pass?'пройдено':'набір не пройдено'):'не запускався'),
  'SHA-256 автономного HTML: '+hash
 ].join('\n\n')+'\n';
 fs.writeFileSync(path.join(root,'QA_REPORT.md'),report);
}
process.exitCode=failed.length?1:0;
