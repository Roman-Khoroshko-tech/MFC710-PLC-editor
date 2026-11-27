const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),source=path.join(root,'src');
function readPages(folder){const result={};for(const name of fs.readdirSync(folder).filter(name=>/^page-\d+\.txt$/.test(name)))result[Number(name.match(/\d+/)[0])]=fs.readFileSync(path.join(folder,name),'utf8');return result;}

function renderOfflineHtml() {
 const references=path.join(source,'references');
 const pages=readPages(references),localizedPages={};
 for(const locale of ['en','pl'])localizedPages[locale]=readPages(path.join(references,locale));
 const html=fs.readFileSync(path.join(source,'index.html'),'utf8').replace('<link rel="stylesheet" href="style.css">','<style>'+fs.readFileSync(path.join(source,'style.css'),'utf8')+'</style>');
 const scripts=[...html.matchAll(/<script src="([\w.-]+\.js)"><\/script>/g)];
 const js=scripts.map(([,name])=>fs.readFileSync(path.join(source,name),'utf8')).join('\n');
 return html.replace(scripts.map(([tag])=>tag).join(''),()=>'<script>globalThis.MANUAL_PAGES='+JSON.stringify(pages).replace(/</g,'\\u003c')+';\nglobalThis.MANUAL_PAGES_I18N='+JSON.stringify(localizedPages).replace(/</g,'\\u003c')+';\n'+js.replace(/<\/script/gi,'<\\/script')+'</script>');
}

if (require.main===module) {
 const html=renderOfflineHtml();
 fs.writeFileSync(path.join(root,'MFC710_PLC_Studio.html'),html);
 console.log('Offline file built: '+Buffer.byteLength(html)+' bytes');
}

module.exports={renderOfflineHtml};
