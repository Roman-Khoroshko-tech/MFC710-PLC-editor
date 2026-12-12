const assert=require('node:assert/strict'),fs=require('node:fs');
const {execFileSync}=require('node:child_process');

execFileSync(process.execPath,['scripts/update-function-reference.cjs','--check']);
const docs=fs.readFileSync('MFC710-PLC-Function-Library.md','utf8');
const row=code=>docs.split(/\r?\n/).find(line=>line.startsWith('| '+code+' '));
for(let code=26;code<=30;code++)assert.match(row(code),/Мінімальний період CLK = 20 мс/);
assert.match(row(32),/Цикл PLC = T = 5\.145 × 0,2 мс.*Тривалість імпульсу = \(5B\+1\)T мс/);
assert.match(row(34),/Тривалість ON = BT мс.*Тривалість OFF = CT мс/);
assert.match(row(40),/Крок тривалості стану = 100 мс/);
assert.match(docs,/Для F47.*PL 8\.1, с\. 71.*UA 7\.4, с\. 81 та EN 8\.1, с\. 76 говорять про читання.*F48\/F49.*CAN/);
console.log('PASS A7 · generated timing preserves labels, units, and source attribution');

const workflow=fs.readFileSync('.github/workflows/pages.yml','utf8');
const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));
const lock=JSON.parse(fs.readFileSync('package-lock.json','utf8'));
assert.equal(pkg.devDependencies['playwright-core'],lock.packages['node_modules/playwright-core'].version);
assert.match(lock.packages['node_modules/playwright-core'].integrity,/^sha512-/);
assert.match(workflow,/npm ci[\s\S]*playwright-core install --with-deps chromium[\s\S]*npm run test:browser[\s\S]*actions\/upload-pages-artifact/);
console.log('PASS A8 · mandatory browser suite and pinned dependency gate Pages');
