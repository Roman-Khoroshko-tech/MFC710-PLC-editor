const {readFileSync}=require('node:fs');
const {BENCH_RUN_SCHEMA,FIRMWARE_PROFILE_SCHEMA,validateBenchRun,validateFirmwareProfile,compareBenchRun}=
 require('../src/bench-verification');

function readJson(file){
 return JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
}

try{
 const [operation,file,profileFile,...extra]=process.argv.slice(2);
 if(extra.length||!file||!['validate','compare'].includes(operation)||operation==='validate'&&profileFile)
  throw Error('Usage: node scripts/bench.cjs validate <file> | compare <run> [profile]');
 const document=readJson(file);
 if(operation==='validate'){
  if(document?.schema===BENCH_RUN_SCHEMA)validateBenchRun(document);
  else if(document?.schema===FIRMWARE_PROFILE_SCHEMA)validateFirmwareProfile(document);
  else throw Error('Unknown bench document schema.');
  console.log(JSON.stringify({id:document.id,schema:document.schema,valid:true}));
 }else{
  const result=compareBenchRun(document,profileFile?readJson(profileFile):undefined);
  console.log(JSON.stringify(result,null,2));
  if(result.summary.mismatch)process.exitCode=2;
 }
}catch(error){
 console.error(error.message);
 process.exitCode=1;
}
