// Reproducible private, ad-free three-coin R1 candidate. Does not modify R0.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const source=resolve(process.argv[2]||'.'),out=resolve(process.argv[3]||'dist-r1-qa');
const control=process.argv[4]==='--control';
assert.ok(process.argv.length<=5 && (process.argv[4]===undefined||control),'Unknown build mode');
const blobs={'index.html':'fc29034120a46c7fb7b644ea0a14f6014d91c2d8','app.js':'b56e012dce80c7aa2546dc073b23192e654a4024','coin.mp3':'2a124cb5391845bd7bb891da5f04b68b52c51bae','eagle.webp':'e47eb000a50d435fe4f45f663f9da7e8daa91861','tails.webp':'105058748fdc88f57d3f3f9ed536aa4b3906c919','skins/1.webp':'93508b140ff7c636aa8e14a9d290ef4dc79294b7'};
for(const [file,sha] of Object.entries(blobs)){
  const b=readFileSync(join(source,file));
  assert.equal(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),sha,'Unexpected source '+file);
}
assert.ok(!existsSync(out),'Use a new output folder');
function replace(s,pattern,value){assert.ok(pattern.test(s),'Missing marker '+pattern);return s.replace(pattern,()=>value);}
let html=readFileSync(join(source,'index.html'),'utf8'),js=readFileSync(join(source,'app.js'),'utf8');
html=replace(html,/<script>\s*const qaMode[\s\S]*?<\/script>/,'<script>const qaMode=true;</script>');
html=replace(html,/<meta charset="utf-8">/,'<meta charset="utf-8">\n<meta name="robots" content="noindex,nofollow">\n<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\' \'unsafe-inline\' https://telegram.org; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; connect-src \'self\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">');
html=replace(html,/<title>CoinFlip<\/title>/,'<title>CoinFlip R1 QA</title>');
html=replace(html,/<\/strong>/,' <small>R1 QA</small></strong>');
html=replace(html,/<button id="share"[\s\S]*?<\/button>\n/,'');
html=replace(html,/,#share(?=\{)/,'');
html=replace(html,/^#share\{[^\n]*\}\n/m,'');
js=replace(js,/^\/\/ Настройки владельца[^\n]*\nconst appLink = [^\n]*\n/m,'');
js=replace(js,/const pilot = [^\n]*;/,'const pilot = true;');
js=replace(js,/coinflip\.r1\.preview\.v1\./,'coinflip.r1.qa.v1.');
js=replace(js,/  \$\("#share span"\)[^\n]*\n/,'');
js=replace(js,/  cancelAd\("next-flip"\);\n/,'');
js=replace(js,/    else afterResult\(\);\n/,'');
js=replace(js,/\$\("#share"\)\.onclick[\s\S]*?(?=function init\(\))/,'const adStatus = "qa-disabled";\ndocument.addEventListener("visibilitychange",()=>logQA(document.hidden ? "hidden" : "visible"));\n\n');
js=replace(js,/  if\(!pilot\) prepareAds\(\);\n/,'');
// Different telemetry schema/id, so R1 pilot cannot enter baseline R0 calculations.
js=js.replaceAll('version:14','version:17');
js=replace(js,/variant:"qa"/,'variant:"r1-qa"');
// Defer the shared art sheet until a gallery or a saved non-gold selection needs it.
// A failed sheet is a visual issue only; never revoke already owned skins.
js=replace(js,/let album,albumKey,volatile=false;/,'let album,albumKey,volatile=false, sheetImage, sheetFailed=false;\nfunction ensureSheet(){\n  if(sheetImage || sheetFailed) return;\n  sheetImage=new Image();\n  sheetImage.onerror=()=>{sheetFailed=true;paint();render();};\n  sheetImage.src="skins/1.webp";\n}');
js=replace(js,/  coin\.dataset\.skin=album\.selected;/,'  const visibleSkin=sheetFailed?"gold":album.selected;\n  if(visibleSkin!=="gold")ensureSheet();\n  coin.dataset.skin=visibleSkin;');
js=replace(js,/node\.firstElementChild\.outerHTML=album\.selected==="gold"\?node\.original\.outerHTML:medallion\(album\.selected,i\);/,'node.firstElementChild.outerHTML=visibleSkin==="gold"?node.original.outerHTML:medallion(visibleSkin,i);');
js=replace(js,/    button\.disabled=false;/,'    button.disabled=sheetFailed && id!=="gold";');
js=replace(js,/    if\(id!=="gold"\)\{/,'    if(id!=="gold" && !sheetFailed){');
js=replace(js,/      if\(busy\)return;/,'      if(busy || (sheetFailed && id!=="gold"))return;');
js=replace(js,/    \(volatile\?\(ru\?" Прогресс только в этой вкладке\."\:" Session only\."\)\:""\);/,'    (volatile?(ru?" Прогресс только в этой вкладке.":" Session only."):"")+\n    (sheetFailed?(ru?" Оформление недоступно; золото и открытия сохранены.":" Artwork unavailable; gold and unlocks preserved."):"");');
js=replace(js,/  const sheetImage=new Image\(\);[\s\S]*?  sheetImage\.src="skins\/1\.webp";\n/,'');
js=replace(js,/\$\("#album"\)\.onclick=\(\)=>\{if\(!busy\)\{paint\(\);/,'$("#album").onclick=()=>{if(!busy){ensureSheet();paint();');
// Prevent a stale visual selection if art failed while a toss is in flight.
js=replace(js,/    if\(pilot\) reward\(\);/,'    if(pilot) reward();\n    if(sheetFailed)paint();');
// Account identity is observed independently from Telegram ready()/expand().
// Guest stays in the existing local namespace; an ambiguous Telegram launch is
// session-only. Never copy guest/pending or another account's state to a new key.
js=replace(js,/function loadAlbum\(\)\{[\s\S]*?(?=function paint\(\))/, `const unsavedAlbums=new Map();
let readBlocked=false;
function currentAlbumKey(){
  const sdk=window.Telegram?.WebApp;
  const id=sdk?.initDataUnsafe?.user?.id;
  if(typeof sdk?.initData==="string" && sdk.initData.length &&
      Number.isSafeInteger(id) && id>0) return "coinflip.r1.qa.v1."+id;
  if(sdk && (sdk.initData || (sdk.platform && sdk.platform!=="unknown"))) return null;
  return "coinflip.r1.qa.v1.local";
}
function loadAlbum(key){
  albumKey=key;
  volatile=key===null;
  readBlocked=false;
  album={selected:"gold",unlocked:["gold"],day:"",used:0,step:0};
  const unsaved=unsavedAlbums.get(key);
  if(unsaved){
    album=unsaved.album;
    readBlocked=unsaved.readBlocked;
    volatile=true;
  }else if(key!==null)try{
    const a=JSON.parse(localStorage.getItem(key));
    if(a!==null){
      const owns=a && Array.isArray(a.unlocked) && a.unlocked[0]==="gold" &&
        a.unlocked.every(id=>skins.some(s=>s[0]===id)) && new Set(a.unlocked).size===a.unlocked.length;
      const validDate=typeof a?.day==="string" && (a.day==="" ||
        (/^\\d{4}-\\d{2}-\\d{2}$/.test(a.day) && Number.isFinite(Date.parse(a.day+"T00:00:00Z")) &&
        new Date(a.day+"T00:00:00Z").toISOString().slice(0,10)===a.day));
      const maxStep=owns?(a.unlocked.length===1?3:a.unlocked.length===2?44:0):0;
      const validUsed=Number.isInteger(a?.used)&&a.used>=0&&a.used<=12;
      const validStep=Number.isInteger(a?.step)&&a.step>=0&&a.step<=maxStep;
      if(owns && a.unlocked.includes(a.selected) && validDate && validUsed && validStep &&
        (a.day!=="" || (a.used===0&&a.step===0))) album=a;
      else{
        // Keep malformed storage untouched; salvage only valid known rights in memory.
        readBlocked=true;volatile=true;
        if(owns)album={selected:a.unlocked.includes(a.selected)?a.selected:"gold",unlocked:a.unlocked,
          day:new Date().toISOString().slice(0,10),used:12,step:validStep?a.step:0};
      }
    }
  }catch{volatile=true;readBlocked=true;}
  paint();
}
function saveAlbum(){
  if(albumKey===null) return;
  try{
    if(readBlocked) throw Error("Storage read unavailable");
    localStorage.setItem(albumKey,JSON.stringify(album));
    unsavedAlbums.delete(albumKey);
    volatile=false;
  }catch{
    volatile=true;
    unsavedAlbums.set(albumKey,{album,readBlocked});
  }
}
function syncAlbumIdentity(){
  if(busy) return false; // A completed toss belongs to its start context.
  const key=currentAlbumKey();
  if(album && key===albumKey) return false;
  if($("#sheet").open) $("#sheet").close();
  loadAlbum(key);
  return true;
}
`);
js=replace(js,/function init\(\)\{[\s\S]*?(?=if\(pilot\)\{\n  loadAlbum)/,`function init(){
  const sdk=window.Telegram?.WebApp;
  const changed=syncAlbumIdentity();
  if(sdk && (sdk.platform!=="unknown" || sdk.initData) && tg!==sdk){
    tg=sdk;
    if(!manual && typeof sdk.initDataUnsafe?.user?.language_code==="string")
      language=sdk.initDataUnsafe.user.language_code.startsWith("ru")?"ru":"en";
    try { tg.ready(); } catch {}
    try { tg.expand(); } catch {}
    render();
  }else if(changed) render();
}
`);
js=replace(js,/  loadAlbum\(\);/,'  syncAlbumIdentity();');
js=replace(js,/function flip\(\)\{\n  if\(busy\)\{ logQA\("tap_ignored"\); return; \}/,'function flip(){\n  if(busy){ logQA("tap_ignored"); return; }\n  init();');
js=replace(js,/    if\(pilot\) reward\(\);\n    if\(sheetFailed\)paint\(\);/,'    if(pilot) reward();\n    if(sheetFailed)paint();\n    init();');
js=replace(js,/if\(!busy\)\{ensureSheet\(\);paint\(\);/,'if(!busy){init();ensureSheet();paint();');
js=replace(js,/    button\.onclick=\(\)=>\{\n      if\(busy \|\| \(sheetFailed && id!=="gold"\)\)return;/,'    const owner=albumKey;\n    button.onclick=()=>{\n      if(busy || (sheetFailed && id!=="gold"))return;\n      init();\n      if(owner!==albumKey)return;');
js=replace(js,/\(volatile\?\(ru\?" Прогресс только в этой вкладке\.":" Session only\."\):""\)/,'(albumKey===null?(ru?" Аккаунт не определён; открытия этой сессии не переносятся.":" Account unknown; session unlocks will not transfer."):volatile?(ru?" Прогресс только в этой вкладке.":" Session only."):"")');
js=replace(js,/document\.querySelector\('script\[src\*="telegram\.org\/js\/"\]'\)\?\.addEventListener\("load",init\);/,`document.querySelector('script[src*="telegram.org/js/"]')?.addEventListener("load",init);
window.addEventListener("focus",init);
window.addEventListener("pageshow",init);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)init();});`);
// One UTC date per completion, including QA day buckets and reward bookkeeping.
// A backwards device clock must not reset the already-consumed daily allowance.
js=replace(js,/function logQA\(event\)\{/,'function logQA(event,completedAt){');
js=replace(js,/recordEvent\(event\);/,'recordEvent(event,completedAt);');
js=replace(js,/function recordEvent\(event\)\{/,'function recordEvent(event,completedAt=Date.now()){');
js=replace(js,/const day=new Date\(Date\.now\(\)\)\.toISOString\(\)\.slice\(0,10\);/,'const day=new Date(completedAt).toISOString().slice(0,10);');
js=replace(js,/  if\(state\.day!==day\)\{state\.day=day;state\.used=0;\}/,'  if(state.day && day<state.day) return;\n  if(state.day!==day){state.day=day;state.used=0;}');
js=replace(js,/  const today=album\.day===new Date\(\)\.toISOString\(\)\.slice\(0,10\)\?album\.used:0;/,'  const day=new Date().toISOString().slice(0,10);\n  const clockBehind=Boolean(album.day && day<album.day);\n  const today=album.day===day?album.used:0;');
js=replace(js,/    \(ru\?"Попытки сегодня · ":"Attempts today · "\)\+earned\+"\/15";/,'    clockBehind?(ru?"Попытки приостановлены до ":"Attempts paused until ")+album.day+" UTC":\n    (ru?"Попытки сегодня · ":"Attempts today · ")+earned+"/15";');
js=replace(js,/    \(today===12\?/,'    (clockBehind?(ru?"Дата устройства раньше сохранённой. Броски без ограничений.":"Device date is earlier than the saved date. Keep flipping for free."):today===12?');
js=replace(js,/function reward\(\)\{/,'function reward(completedAt){');
js=replace(js,/progress\(album,new Date\(\)\.toISOString\(\)\.slice\(0,10\),randomReward\);/,'progress(album,new Date(completedAt).toISOString().slice(0,10),randomReward);');
js=replace(js,/    result=next;\n    counts\[next\]\+\+;/,'    const completedAt=Date.now();\n    result=next;\n    counts[next]++;');
js=replace(js,/    logQA\("flip_result"\);\n    if\(pilot\) reward\(\);/,'    logQA("flip_result",completedAt);\n    if(pilot) reward(completedAt);');
// Asset coordinates measured on the actual source sheet, retaining the rim.
js=replace(js,/function medallion\(id,back=false\)\{[\s\S]*?(?=function progress\()/,`const artBoxes=Object.freeze({
  goose:Object.freeze(["24 5 488 491","512 5 488 491"]),
  cat:Object.freeze(["20 986 490 504","512 986 490 504"])
});
function medallion(id,back=false){
  const box=artBoxes[id]?.[back?1:0];
  if(!box) throw Error("Unknown artwork");
  return '<svg viewBox="'+box+'" preserveAspectRatio="none" aria-hidden="true" style="width:100%;height:100%;margin:0;border-radius:50%;overflow:hidden;filter:none"><image href="skins/1.webp" width="1024" height="1536"/></svg>';
}
`);
js=replace(js,/function mute\(\)\{\n  if\(!speaker\) return;\n  speaker\.gain\.setTargetAtTime\(0,audio\.currentTime,\.002\);\n  speaker=null;\n\}/,`function mute(){
  if(!speaker) return;
  const previous=speaker;
  speaker=null;
  try { previous.gain.setTargetAtTime(0,audio.currentTime,.002); }
  catch { try {previous.disconnect();}catch{} }
}`);
js=replace(js,/  if\(!enabled \|\| document\.hidden\) return;\n  try \{/,'  if(!enabled || document.hidden) return;\n  if(!launch && short && speaker) mute(); // rapid reduced-motion land: fade launch bus\n  try {');
js=replace(js,/document\.addEventListener\("visibilitychange",\(\)=>logQA\(document\.hidden \? "hidden" : "visible"\)\);/,'document.addEventListener("visibilitychange",()=>{if(document.hidden)mute();logQA(document.hidden ? "hidden" : "visible");});');
// Symbols at thumbnail size should not be the only cue to a result.
js=replace(js,/  \$\("h1"\)\.textContent = w\[busy \? 3 : result\];/,'  const sideLabel=pilot && !busy && result<2 && ["goose","cat"].includes(coin.dataset.skin) ? (language==="ru"?(result?"Нет":"Да"):(result?"No":"Yes")) : "";\n  $("h1").textContent = w[busy ? 3 : result]+(sideLabel?" · "+sideLabel:"");');
// Paired-pilot reports are distinct from v16 and baseline. Only daily
// counts by visible coin, no account/device/participant identifiers.
js=replace(js,/const days = \{\};/,'const days = {}, coinDays = {};');
js=replace(js,/return \{version:17, variant:"r1-qa", platform,/,'return {version:17, variant:"r1-qa", build:qaBuild, platform,');
js=replace(js,/completed:counts\[0\]\+counts\[1\], days:\{\.\.\.days\}, ignored,/,'completed:counts[0]+counts[1], days:{...days}, coinDays:Object.fromEntries(Object.entries(coinDays).map(([d,c])=>[d,{...c}])), ignored,');
js=replace(js,/    days\[day\]=\(days\[day\]\|\|0\)\+1;/,'    days[day]=(days[day]||0)+1;\n    const skin=pilot && ["goose","cat"].includes(coin.dataset.skin)?coin.dataset.skin:"gold";\n    const row=coinDays[day]??(coinDays[day]={gold:0,goose:0,cat:0});\n    row[skin]++;');
// Private paired experiment: pin the arm in the build, not a user query.
// This keeps local rights intact when opening the isolated control.
js=replace(js,/const changed=syncAlbumIdentity\(\);/,'const changed=pilot && syncAlbumIdentity();');
if(control){
  js=replace(js,/const pilot = true;/,'const pilot = false;');
  js=replace(js,/variant:"r1-qa"/,'variant:"r1-control-qa"');
  html=replace(html,/<title>CoinFlip R1 QA<\/title>/,'<title>CoinFlip R1 control QA</title>');
  html=replace(html,/<small>R1 QA<\/small>/,'<small>Control QA</small>');
  html=replace(html,/<button hidden id="album"><\/button>\n/,'');
  html=replace(html,/<dialog id="sheet"[\s\S]*?<\/dialog>\n/,'');
}
const tag=createHash('sha256').update(js).digest('hex').slice(0,12);
html=replace(html,/<script src="app\.js\?v=\d+"><\/script>/,'<script src="app.js?v=r1-'+tag+'"></script>');
html=replace(html,/<script>const qaMode=true;<\/script>/,'<script>const qaMode=true,qaBuild="r1-'+tag+'";</script>');
assert.doesNotMatch(html+js,/tads\.me|window\.tads|prepareAds|showAd|afterResult|FULLSCREEN_REWARDED|FlipMyCoinBot|skins\/[24]\.webp|#share\b/i);
assert.ok(js.includes("const pilot = "+(!control)+";"));assert.match(js,/const adStatus = "qa-disabled";/);
new Function(js);
mkdirSync(control?out:join(out,'skins'),{recursive:true});
for(const file of Object.keys(blobs).filter(x=>x!=='app.js'&&x!=='index.html'&&(!control||x!=='skins/1.webp')))copyFileSync(join(source,file),join(out,file));
writeFileSync(join(out,'index.html'),html);writeFileSync(join(out,'app.js'),js);
console.log('R1 QA r1-'+tag+' — '+(control?'control, five files, gold only':'pilot, six files, three prototype coins')+', no TADS, no external sharing');
