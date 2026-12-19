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
  // ES5 bootstrap survives failure to parse or fetch the main bundle.
  const boot=`var qaMode = (function(){
  var a=/(?:^|[?&])qa=([^&]*)/.exec(location.search);
  var b=/(?:^|[?&])tgWebAppStartParam=([^&]*)/.exec(location.search);
  function value(match){try{return match ? decodeURIComponent(match[1]) : ""; }catch(e){return "";}}
  return value(a)==="1" || value(b)==="qa";
})();
(function(){
  var mounted=false, complete=false, notified=null, timer=null;
  function ready(){
    if(!mounted)return;
    try {
      var sdk=window.Telegram && window.Telegram.WebApp;
      if(sdk && sdk!==notified && (sdk.platform!=="unknown" || sdk.initData) && typeof sdk.ready==="function"){
        sdk.ready(); notified=sdk;
      }
    } catch(e) { /* Bridge failure must not prevent displaying the page. */ }
  }
  function failed(){
    if(!mounted||complete)return;
    var status=document.querySelector("#startup-status"), reload=document.querySelector("#startup-reload");
    if(status){status.hidden=false;status.textContent="Не удалось загрузить приложение. / Unable to load CoinFlip.";}
    if(reload)reload.hidden=false;
    ready();
  }
  function mount(){
    if(mounted)return;
    mounted=true;
    var reload=document.querySelector("#startup-reload");
    if(reload)reload.onclick=function(){location.reload();};
    ready();
    timer=setTimeout(failed,8000);
  }
  function done(){
    if(complete)return;
    complete=true;
    if(timer!==null)clearTimeout(timer);
    var status=document.querySelector("#startup-status"), reload=document.querySelector("#startup-reload");
    if(status)status.hidden=true;
    if(reload)reload.hidden=true;
    var controls=document.querySelectorAll("#stage,#flip,#sound,#lang,#share");
    for(var i=0;i<controls.length;i++)controls[i].disabled=false;
    ready();
  }
  window.CoinFlipBoot={mount:mount,ready:ready,done:done,failed:failed};
  window.addEventListener("error",failed);
})();
`;
  html=replace(html,/const qaMode = true;/,boot);
  html=replace(html,/<script src="https:\/\/telegram\.org\/js\/telegram-web-app\.js\?59" async><\/script>/,
    '<script src="https://telegram.org/js/telegram-web-app.js?59" async onload="window.CoinFlipBoot.ready()"></script>');
  html=replace(html,/p,small\{/,'p,small,#share{');
  html=replace(html,/<\/style>/,extract(originalHtml,/^#share\{[^\n]*\}\n/m)+'</style>');
  html=replace(html,/<button hidden id="export"><\/button>/,extract(originalHtml,/<button id="share"[\s\S]*?<\/button>\n/)+'<button hidden id="export"></button>');
  html=replace(html,/<h1 aria-live="polite"><\/h1><p><\/p>/,'<h1 aria-live="polite">Орёл или решка?</h1><p>Шансы равны • 50 / 50</p>');
  html=replace(html,/<button id="lang"><\/button>/,'<button disabled id="lang">EN</button>');
  html=replace(html,/<button id="sound"/,'<button disabled id="sound"');
  html=replace(html,/<button id="stage">/,'<button disabled id="stage">');
  html=replace(html,/<button id="flip"><\/button>/,'<button disabled id="flip">Подбросить</button>');
  html=replace(html,/<span id="heads"><\/span>/,'<span id="heads">Орёл</span>');
  html=replace(html,/<span id="tails"><\/span>/,'<span id="tails">Решка</span>');
  html=replace(html,/<button id="share">/,'<button disabled id="share">');
  html=replace(html,/<\/main>/,'<p id="startup-status" role="status">Загрузка… / Loading…</p>\n<button hidden id="startup-reload">Повторить загрузку / Reload</button>\n<noscript>Для запуска включите JavaScript. / JavaScript required.</noscript>\n</main>\n<script>window.CoinFlipBoot.mount();</script>');
  html=replace(html,/<\/style>/,'#coin:empty{border-radius:50%;background:radial-gradient(circle,#ffe8ae,#dba744 74%,#9c5714 76%,#ffca64 82%)}\n#startup-status{min-height:1.5em}\n#startup-reload{margin:8px auto}\nbutton:disabled{opacity:.68;cursor:default}\n</style>');
  js=extract(originalJs,/^const appLink = [^\n]*\n/m)+js;
  js=replace(js,/  \$\("#sound"\)\.ariaLabel = w\[7\];/,'  $("#share span").textContent = w[6];\n  $("#sound").ariaLabel = w[7];');
  js=replace(js,/const adStatus = "qa-disabled";/,extract(originalJs,/\$\("#share"\)\.onclick[\s\S]*?\n\};\n/)+'const adStatus = "qa-disabled";');
  js=replace(js,/let language = navigator\.language\.startsWith\("ru"\) \? "ru" : "en";/,'let language = String(navigator.language || "ru").startsWith("ru") ? "ru" : "en";');
  js=replace(js,/function init\(\)\{[\s\S]*?\n\}\nrender\(\);/,`function init(){
  window.CoinFlipBoot.ready();
  try {
    const sdk=window.Telegram?.WebApp;
    if(tg || !sdk || sdk.platform==="unknown" && !sdk.initData) return;
    tg=sdk;
    if(!manual && typeof tg.initDataUnsafe?.user?.language_code==="string")
      language=tg.initDataUnsafe.user.language_code.startsWith("ru")?"ru":"en";
    if(tg.initDataUnsafe?.start_param === "qa") enableQA();
    render();
    try { tg.expand(); } catch {}
  } catch(error){console.warn("Telegram initialization unavailable",error);}
}
render();`);
  js=replace(js,/\/\/ QA hooks are always on[^\n]*\nif\(qaMode\)\{/, '// Opt-in QA: reports stay local and do not collect identifiers.\nfunction enableQA(){\n  if(window.__coinflipQA) return;\n  qaMode=true;\n  render();');
  js+='\nif(qaMode) enableQA();\nwindow.CoinFlipBoot.done();\n';
  const hash=createHash('sha256').update(js).digest('hex').slice(0,12);
  html=replace(html,/<script src="app\.js"><\/script>/,'<script src="app.js?v=r0-'+hash+'" onerror="window.CoinFlipBoot.failed()"></script>');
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
