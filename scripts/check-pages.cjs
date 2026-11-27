const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {renderOfflineHtml}=require('./build-offline.cjs');
const root=path.join(__dirname,'..');
const expected=Buffer.from(renderOfflineHtml());
for(const file of ['MFC710_PLC_Studio.html','docs/index.html']){
 assert(fs.readFileSync(path.join(root,file)).equals(expected),file+' is outdated. Run npm run build and commit both generated HTML files.');
}
assert(fs.existsSync(path.join(root,'docs/.nojekyll')),'.nojekyll is missing');
const html=fs.readFileSync(path.join(root,'docs/index.html'),'utf8');
assert(!/<script[^>]+src=/.test(html),'Published file must not require separate scripts');
assert(!/C:\\Users|ASUS Vivobook|libfile_|appgprj_/.test(html),'Local metadata leaked into published HTML');
console.log('Both generated HTML files match the current sources.');
