// Reproducible isolated R0 #11 package, derived from the v14 QA recipe.
// node build-r0-qa.mjs [source-directory] [new-output-directory]
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const sourceCommit='bdede47ce91a3509a8a9e68bb4b8afb2b737de44';
const blobs={
  'index.html':'fc29034120a46c7fb7b644ea0a14f6014d91c2d8',
  'app.js':'b56e012dce80c7aa2546dc073b23192e654a4024',
  'coin.mp3':'2a124cb5391845bd7bb891da5f04b68b52c51bae',
  'eagle.webp':'e47eb000a50d435fe4f45f663f9da7e8daa91861',
  'tails.webp':'105058748fdc88f57d3f3f9ed536aa4b3906c919'
};
const source=resolve(process.argv[2]||'.'), out=resolve(process.argv[3]||'dist-r0-qa');
for(const [file,sha] of Object.entries(blobs)){
  const bytes=readFileSync(join(source,file));
  const actual=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  assert.equal(actual,sha,'Unexpected source blob: '+file+'; review the recipe for changed source');
}
assert.ok(!existsSync(out),'Output directory already exists; choose a fresh path');
function replace(s,pattern,value){
  assert.ok(pattern.test(s),'Missing expected source marker: '+pattern);
  return s.replace(pattern,value);
}
let html=readFileSync(join(source,'index.html'),'utf8');
let js=readFileSync(join(source,'app.js'),'utf8');
html=replace(html,/<script>\s*const qaMode[\s\S]*?<\/script>/,'<script>const qaMode = true;</script>');
html=replace(html,/<meta charset="utf-8">/,'<meta charset="utf-8">\n<meta name="robots" content="noindex,nofollow">\n<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\' \'unsafe-inline\' https://telegram.org; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; connect-src \'self\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">');
html=replace(html,/<title>CoinFlip<\/title>/,'<title>CoinFlip R0 QA</title>');
html=replace(html,/\n#album\{[\s\S]*?(?=<\/style>)/,'\n');
html=replace(html,/<button hidden id="album"><\/button>\n/,'');
html=replace(html,/<dialog id="sheet"[\s\S]*?<\/dialog>\n/,'');
html=replace(html,/,#share(?=\{)/,'');
html=replace(html,/^#share\{[^\n]*\}\n/m,'');
html=replace(html,/<button id="share"[\s\S]*?<\/button>\n/,'');
html=replace(html,/<script src="app\.js\?v=\d+"><\/script>/,'<script src="app.js"></script>');
html=replace(html,/<\/strong>/,' <small>R0 QA</small></strong>');

js=replace(js,/^\/\/ Настройки владельца[^\n]*\nconst appLink = [^\n]*\n/m,'');
// Remove collection persistence, reward logic, preview, assets and UI.
js=replace(js,/const pilot = [\s\S]*?(?=function render\(\))/,'');
js=replace(js,/  if\(pilot && album\)[^\n]*\n  if\(pilot && album && !busy\)[^\n]*\n/,'');
js=replace(js,/  \$\("#share span"\)[^\n]*\n/,'');
js=replace(js,/\/\/ Short synthesized calls[\s\S]*?(?=function playCoin\()/,'');
js=replace(js,/  if\(pilot && !launch[\s\S]*?\n  \}\n/,'');
js=replace(js,/  if\(pilot && !\$\("#album"\)[^\n]*\n  if\(pilot && speaker\)[^\n]*\n/,'');
js=replace(js,/  cancelAd\("next-flip"\);\n/,'');
js=replace(js,/    if\(pilot\) reward\(\);\n    else afterResult\(\);\n/,'');
// Sharing disabled in this local-only build so it cannot lead into production.
js=replace(js,/\$\("#share"\)\.onclick[\s\S]*?(?=function init\(\))/,
  'const adStatus = "qa-disabled";\ndocument.addEventListener("visibilitychange",()=>logQA(document.hidden ? "hidden" : "visible"));\n\n');
js=replace(js,/  if\(pilot && tg\.initDataUnsafe[^\n]*\n/,'');
js=replace(js,/  if\(!pilot\) prepareAds\(\);\n/,'');
js=replace(js,/if\(pilot\)\{\n  const sheetImage[\s\S]*?\n\}\n(?=render\(\);)/,'');
js=replace(js,/\/\/ QA hooks are available[^\n]*/,'// QA hooks are always on in this isolated build and never send data.');
// Fail closed if source evolves and a prohibited route remains.
assert.doesNotMatch(html+js,/tads|prepareAds|afterResult|showAd|FULLSCREEN_REWARDED|appLink|FlipMyCoinBot|\bpilot\b|\balbum\b|skins\/|callSound|#sheet|#share\b/i);
assert.match(html,/const qaMode = true;/);
assert.match(js,/const adStatus = "qa-disabled";/);
new Function(js);
mkdirSync(out,{recursive:true});
for(const file of ['coin.mp3','eagle.webp','tails.webp']) copyFileSync(join(source,file),join(out,file));
writeFileSync(join(out,'index.html'),html);
writeFileSync(join(out,'app.js'),js);
console.log('R0 QA v14 source='+sourceCommit+' — 5 files, no TADS or R1, share disabled');
