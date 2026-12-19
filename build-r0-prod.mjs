// Owner-approved R0 baseline for the existing production URL. No TADS or R1.
// node build-r0-prod.mjs [pinned-source-directory] [new-output-directory]
import {readFileSync,writeFileSync,mkdtempSync,rmSync,renameSync,existsSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=resolve(import.meta.dirname), source=resolve(process.argv[2]||'.');
const out=resolve(process.argv[3]||'dist-r0-prod');
assert.ok(!existsSync(out),'Choose a fresh output directory');
const tmp=mkdtempSync(join(dirname(out),'.coinflip-prod-')), dist=join(tmp,'baseline');
function replace(s,pattern,value){
  assert.ok(pattern.test(s),'Missing expected marker: '+pattern);
  return s.replace(pattern,()=>value);
}
function extract(s,pattern){
  const match=s.match(pattern);
  assert.ok(match,'Missing source marker: '+pattern);
  return match[0];
}
try{
  execFileSync(process.execPath,[join(root,'build-r0-qa.mjs'),source,dist],{stdio:'inherit'});
  const originalHtml=readFileSync(join(source,'index.html'),'utf8');
  const originalJs=readFileSync(join(source,'app.js'),'utf8');
  let html=readFileSync(join(dist,'index.html'),'utf8'),js=readFileSync(join(dist,'app.js'),'utf8');
  html=replace(html,/<meta name="robots" content="noindex,nofollow">\n/,'');
  html=replace(html,/<title>CoinFlip R0 QA<\/title>/,'<title>CoinFlip</title>');
  html=replace(html,/ <small>R0 QA<\/small>/,'');
  html=replace(html,/const qaMode = true;/,'const query = new URLSearchParams(location.search); let qaMode = query.get("qa") === "1" || query.get("tgWebAppStartParam") === "qa";');
  html=replace(html,/p,small\{/,'p,small,#share{');
  html=replace(html,/<\/style>/,extract(originalHtml,/^#share\{[^\n]*\}\n/m)+'</style>');
  html=replace(html,/<button hidden id="export"><\/button>/,extract(originalHtml,/<button id="share"[\s\S]*?<\/button>\n/)+'<button hidden id="export"></button>');
  js=extract(originalJs,/^const appLink = [^\n]*\n/m)+js;
  js=replace(js,/  \$\("#sound"\)\.ariaLabel = w\[7\];/,'  $("#share span").textContent = w[6];\n  $("#sound").ariaLabel = w[7];');
  js=replace(js,/const adStatus = "qa-disabled";/,extract(originalJs,/\$\("#share"\)\.onclick[\s\S]*?\n\};\n/)+'const adStatus = "qa-disabled";');
  js=replace(js,/  tg=sdk;/,'  tg=sdk;\n  if(tg.initDataUnsafe?.start_param === "qa") enableQA();');
  js=replace(js,/\/\/ QA hooks are always on[^\n]*\nif\(qaMode\)\{/, '// Opt-in QA: reports stay local and do not collect identifiers.\nfunction enableQA(){\n  if(window.__coinflipQA) return;\n  qaMode=true;\n  render();');
  js+='\nif(qaMode) enableQA();\n';
  const hash=createHash('sha256').update(js).digest('hex').slice(0,12);
  html=replace(html,/<script src="app\.js"><\/script>/,'<script src="app.js?v=r0-'+hash+'"></script>');
  assert.doesNotMatch(html+js,/tads|prepareAds|afterResult|showAd|FULLSCREEN_REWARDED|\bpilot\b|\balbum\b|skins\/|callSound|#sheet/i);
  assert.match(js,/const appLink = "https:\/\/t\.me\/FlipMyCoinBot\?startapp";/);
  assert.match(html,/id="share"/);
  assert.match(html,/id="export"/);
  new Function(js);
  writeFileSync(join(dist,'index.html'),html);
  writeFileSync(join(dist,'app.js'),js);
  renameSync(dist,out);
  console.log('R0 production baseline r0-'+hash+' — 5 files, no TADS or R1, share retained, QA opt-in');
}finally{rmSync(tmp,{recursive:true,force:true});}
