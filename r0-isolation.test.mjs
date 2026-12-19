// Runs the generated package, not a second implementation of the flip.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {runInNewContext} from 'node:vm';

const root=resolve(import.meta.dirname);
const tmp=mkdtempSync(join(tmpdir(),'coinflip-r0-'));
const dist=join(tmp,'dist');
const files=['app.js','coin.mp3','eagle.webp','index.html','tails.webp'];
let server,base,html,app,prodHtml,prodApp;
const prodDist=join(tmp,'prod');
before(async()=>{
  execFileSync(process.execPath,[join(root,'build-r0-qa.mjs'),root,dist],{stdio:'inherit'});
  execFileSync(process.execPath,[join(root,'build-r0-prod.mjs'),root,prodDist],{stdio:'inherit'});
  prodHtml=readFileSync(join(prodDist,'index.html'),'utf8');
  prodApp=readFileSync(join(prodDist,'app.js'),'utf8');
  server=createServer((req,res)=>{
    const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    if(!files.includes(name)){res.writeHead(404).end();return;}
    res.end(readFileSync(join(dist,name)));
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  base='http://127.0.0.1:'+server.address().port+'/';
  html=await (await fetch(base)).text();
  app=await (await fetch(base+'app.js')).text();
});
after(async()=>{
  if(server) await new Promise(ok=>server.close(ok));
  rmSync(tmp,{recursive:true,force:true});
});

function launch(query,{sdk=false,late=false,language='ru',animation='reduced',audioFails=false,production=false,startParam='',nativeShare=false,appFailure='',brokenInitData=false,platform='ios'}={}){
  const pageHtml=production?prodHtml:html, pageApp=production?prodApp:app;
  const shares=[];
  const nodes=new Map(),handlers=new Map(),inserted=[],requests=[],warnings=[],timers=[];
  let now=0,draws=0,adInit=0,adShows=0,storageWrites=0,ready=0,expand=0,reloads=0;
  const element=()=>({style:{}, children:[], attrs:{}, hidden:false,
    append(v){this.children.push(v)}, setAttribute(k,v){this.attrs[k]=String(v)},
    addEventListener(k,v){handlers.set(k,v)}, querySelectorAll(){return []},
    animate(){return {finished:Promise.resolve()}}});
  for(const [,tag,id] of pageHtml.matchAll(/(<[^>]*\bid="([^"]+)"[^>]*>)/g)){
    const node=element();
    node.disabled=/\bdisabled\b/.test(tag);
    node.hidden=/\bhidden\b/.test(tag);
    nodes.set('#'+id,node);
  }
  nodes.get('#export').hidden=true;
  if(production)nodes.set('#share span',element());
  for(const key of ['h1','p','header strong','script[src*="telegram.org/js/"]'])nodes.set(key,element());
  const counters=[element(),element()];
  const document={documentElement:{},head:{append(n){inserted.push(n.src)}},hidden:false,
    createElement:()=>element(),querySelector:key=>nodes.get(key)??null,
    querySelectorAll:key=>key==='b'?counters:key==='#stage,#flip,#sound,#lang,#share'?key.split(',').map(k=>nodes.get(k)).filter(Boolean):[],addEventListener(k,v){handlers.set(k,v);}};
  if(animation==='interrupted')nodes.get('#coin').animate=()=>({finished:Promise.reject(Error('test cancellation'))});
  const tg={WebApp:{platform,initData:'mock',initDataUnsafe:{start_param:startParam,user:{language_code:'en'}},
    openTelegramLink(url){shares.push(url)},
    ready(){ready++},expand(){expand++},isVersionAtLeast(){return true},
    HapticFeedback:{impactOccurred(){throw Error('haptic unavailable')}}}};
  if(brokenInitData)Object.defineProperty(tg.WebApp,'initDataUnsafe',{get(){throw Error('unavailable init data')}});
  const ctx={document,URLSearchParams,location:{protocol:'https:',search:query,reload(){reloads++}},
    navigator:{language,...(nativeShare?{share:async data=>shares.push(data)}:{})},
    open(url,target,features){shares.push({url,target,features})},performance:{timeOrigin:Date.UTC(2026,11,19),now:()=>now},
    Date:class extends Date{static now(){return Date.UTC(2026,11,19)+now}},
    crypto:{getRandomValues(a){a[0]=draws++%2;return a}},
    matchMedia:()=>({matches:animation==='reduced'}),
    fetch:async path=>{requests.push(path);if(audioFails)throw Error('MP3 offline');return {ok:false}},
    AudioContext:class{constructor(){throw Error('audio unavailable')}},
    localStorage:{getItem(){throw Error('storage unavailable')},setItem(){storageWrites++}},
    tads:{ads:{init(){adInit++;return {showAd(){adShows++}}}}},
    console:{warn(...args){warnings.push(args[0])}},
    setTimeout(fn,ms){timers.push([fn,ms]);return fn},clearTimeout(fn){const i=timers.findIndex(t=>t[0]===fn);if(i>=0)timers.splice(i,1);},
    addEventListener(k,fn){handlers.set(k,fn)}};
  if(sdk&&!late)ctx.Telegram=tg;
  ctx.window=ctx;
  for(const [,script] of pageHtml.matchAll(/<script>([\s\S]*?)<\/script>/g))runInNewContext(script,ctx);
  if(appFailure==='exception'){
    try{runInNewContext('throw new Error("broken bundle")',ctx)}catch{handlers.get('error')();}
  }else if(appFailure==='network'){ctx.CoinFlipBoot.failed();}
  else if(appFailure!=='hung'){runInNewContext(pageApp,ctx);}
  if(sdk&&late){
    ctx.Telegram=tg;
    if(production)ctx.CoinFlipBoot.ready(); // actual SDK script onload
    handlers.get('load')?.();
  }
  return {nodes,counters,document,handlers,inserted,requests,warnings,
    qa:ctx.__coinflipQA,shares,reloads:()=>reloads,
    runTimers(){for(const [fn,ms] of timers.splice(0)){now+=ms;fn()}},
    metrics:()=>({draws,adInit,adShows,storageWrites,ready,expand}),
    async flip(button='#flip'){
      const pending=nodes.get(button).onclick();
      await nodes.get('#stage').onclick(); // simultaneous second tap
      for(const [fn,ms] of timers.splice(0)){now+=ms;fn()}
      await pending;
    }};
}

test('HTTP: all five files served byte-for-byte, no R1 or ad code or UI',async()=>{
  assert.deepEqual(readdirSync(dist).sort(),files);
  for(const file of files){
    const r=await fetch(base+file);
    assert.equal(r.status,200);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()),readFileSync(join(dist,file)));
  }
  for(const file of ['skins/1.webp','widget.js','missing.js'])assert.equal((await fetch(base+file)).status,404);
  assert.doesNotMatch(html+app,/tads|prepareAds|showAd|afterResult|skins\/|\bpilot\b|\balbum\b|id="sheet"|id="share"|FlipMyCoinBot/i);
  assert.match(html,/Content-Security-Policy/);
  assert.deepEqual([...html.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1]),['https://telegram.org/js/telegram-web-app.js?59','app.js']);
});

for(const query of ['', '?qa=1','?qa=0&r1=1','?r1=1','?qa=0&qa=1&r1=1']){
  test('Generated app first flip, hostile query and RU/EN: '+(query||'(no query)'),async()=>{
    for(const sdk of [false,true]){
      const p=launch(query,{sdk});
      assert.equal(p.qa.state().qaMode,true);
      assert.equal(p.qa.state().ads,'qa-disabled');
      assert.equal(p.nodes.get('#export').hidden,false);
      assert.equal(p.nodes.has('#album'),false);
      assert.equal(p.nodes.has('#sheet'),false);
      assert.equal(p.qa.report().completed,0);
      const expected=sdk?'Heads':'Орёл';
      assert.equal(p.nodes.get('#flip').textContent,sdk?'Flip coin':'Подбросить');
      await p.flip();
      assert.equal(p.nodes.get('h1').textContent,expected);
      assert.equal(p.qa.report().firstResultMs,150);
      assert.equal(p.qa.report().ignored,1);
      assert.equal(p.qa.report().completed,1);
      p.nodes.get('#lang').onclick();
      await p.flip('#stage');
      assert.equal(p.nodes.get('h1').textContent,sdk?'Решка':'Tails');
      assert.equal(p.qa.report().completed,2);
      assert.equal(p.qa.state().busy,false);
      assert.deepEqual(p.inserted,[]);
      assert.deepEqual(p.requests,['coin.mp3']);
      assert.deepEqual(p.metrics(),{draws:2,adInit:0,adShows:0,storageWrites:0,ready:sdk?1:0,expand:sdk?1:0});
    }
  });
}

test('Late Telegram SDK, failed MP3/haptics/audio and interrupted animation recover',async()=>{
  const p=launch('?qa=0&r1=1',{sdk:true,late:true,animation:'interrupted',audioFails:true});
  assert.equal(p.qa.report().source,'telegram');
  assert.equal(p.qa.state().language,'en');
  for(let i=0;i<2;i++)await p.flip();
  assert.equal(p.qa.report().completed,2);
  assert.equal(p.qa.report().interrupted,2);
  assert.equal(p.qa.state().busy,false);
  assert.ok(p.warnings.includes('Coin audio unavailable'));
  assert.ok(p.warnings.includes('Animation interrupted'));
  assert.equal(p.metrics().adInit+p.metrics().adShows+p.metrics().storageWrites,0);
});

test('Normal animation path and visibility diagnostic, no ad scheduling',async()=>{
  const p=launch('',{animation:'normal'});
  await p.flip();
  p.document.hidden=true;
  p.handlers.get('visibilitychange')();
  p.document.hidden=false;
  p.handlers.get('visibilitychange')();
  await p.flip();
  assert.equal(p.qa.report().completed,2);
  assert.equal(p.qa.report().interrupted,0);
  assert.ok(p.qa.events().some(e=>e.event==='hidden'));
  assert.ok(p.qa.events().some(e=>e.event==='visible'));
  assert.equal(p.metrics().adInit+p.metrics().adShows,0);
});

test('1000 completed results from generated artifact with rapid second taps',async()=>{
  const p=launch('?qa=0&r1=1',{sdk:true});
  p.nodes.get('#sound').onclick();
  for(let i=0;i<1000;i++)await p.flip();
  assert.equal(p.qa.report().completed,1000);
  assert.equal(p.qa.report().ignored,1000);
  assert.deepEqual(Array.from(p.qa.state().counts),[500,500]);
  assert.equal(p.metrics().draws,1000);
  assert.equal(p.metrics().adInit+p.metrics().adShows+p.metrics().storageWrites,0);
});


test('Production package retains the normal UI and cached script, excludes R1/TADS',()=>{
  assert.deepEqual(readdirSync(prodDist).sort(),files);
  assert.doesNotMatch(prodHtml+prodApp,/tads|prepareAds|showAd|afterResult|skins\/|\bpilot\b|\balbum\b|id="sheet"/i);
  assert.match(prodHtml,/<title>CoinFlip<\/title>/);
  assert.match(prodHtml,/id="share"/);
  assert.match(prodHtml,/app\.js\?v=r0-[0-9a-f]{12}/);
  assert.match(prodHtml,/Content-Security-Policy/);
  for(const asset of ['coin.mp3','eagle.webp','tails.webp'])assert.deepEqual(readFileSync(join(prodDist,asset)),readFileSync(join(root,asset)));
});
for(const query of ['', '?r1=1','?qa=0&r1=1','?tgWebAppStartParam=other','?qa=0&qa=1']){
  test('Production normal launch; R1 impossible: '+(query||'(no query)'),async()=>{
    for(const sdk of [false,true]){
      const p=launch(query,{production:true,sdk});
      assert.equal(p.qa,undefined);
      assert.equal(p.nodes.get('#export').hidden,true);
      assert.equal(p.nodes.has('#album'),false);
      assert.equal(p.nodes.get('#share span').textContent,sdk?'Share':'Поделиться');
      await p.flip();
      assert.equal(p.nodes.get('h1').textContent,sdk?'Heads':'Орёл');
      assert.deepEqual(p.requests,['coin.mp3']);
      assert.deepEqual(p.inserted,[]);
      await p.nodes.get('#share').onclick();
      const url='https://t.me/share/url?url='+encodeURIComponent('https://t.me/FlipMyCoinBot?startapp')+'&text=CoinFlip';
      assert.deepEqual(p.shares,sdk?[url]:[{url,target:'_blank',features:'noopener'}]);
      assert.equal(p.metrics().adInit+p.metrics().adShows+p.metrics().storageWrites,0);
    }
  });
}
for(const [query,options] of [
  ['?qa=1&r1=1',{}],
  ['?tgWebAppStartParam=qa',{sdk:true}],
  ['',{sdk:true,startParam:'qa'}],
  ['',{sdk:true,startParam:'qa',late:true}]
]){
  test('Production opt-in QA: '+(query||JSON.stringify(options)),async()=>{
    const p=launch(query,{production:true,...options});
    assert.equal(p.nodes.get('#export').hidden,false);
    assert.equal(p.qa.state().ads,'qa-disabled');
    assert.equal(p.qa.report().completed,0);
    await p.flip();
    assert.equal(p.qa.report().completed,1);
    assert.equal(p.qa.report().firstResultMs,150);
    assert.equal(p.qa.report().version,14);
    assert.deepEqual(p.requests,['coin.mp3']);
    assert.deepEqual(p.inserted,[]);
    assert.equal(p.metrics().adInit+p.metrics().adShows+p.metrics().storageWrites,0);
  });
}
test('Production native share preserves the original app link and not the QA query',async()=>{
  const p=launch('?qa=1',{production:true,nativeShare:true});
  await p.nodes.get('#share').onclick();
  assert.equal(p.shares[0].url,'https://t.me/FlipMyCoinBot?startapp');
});

test('Production bootstrap: Telegram Desktop bridge ready even if app bundle fails to load or parse',()=>{
  for(const platform of ['tdesktop','macos'])for(const late of [false,true])for(const appFailure of ['exception','network','hung']){
    const p=launch('',{production:true,sdk:true,late,appFailure,platform});
    assert.equal(p.metrics().ready,1,'native loading overlay can be dismissed without app.js');
    p.runTimers();
    assert.equal(p.nodes.get('#startup-status').hidden,false);
    assert.match(p.nodes.get('#startup-status').textContent,/Unable to load CoinFlip/);
    assert.equal(p.nodes.get('#startup-reload').hidden,false);
    assert.equal(p.nodes.get('#flip').disabled,true);
    p.nodes.get('#startup-reload').onclick();
    assert.equal(p.reloads(),1);
    assert.deepEqual(p.requests,[]);
  }
});
test('Production bootstrap: broken Telegram initData cannot block normal base flip',async()=>{
  const p=launch('',{production:true,sdk:true,brokenInitData:true});
  assert.equal(p.metrics().ready,1);
  assert.ok(p.warnings.includes('Telegram initialization unavailable'));
  assert.equal(p.nodes.get('#startup-status').hidden,true);
  assert.equal(p.nodes.get('#startup-reload').hidden,true);
  assert.equal(p.nodes.get('#flip').disabled,false);
  await p.flip();
  assert.equal(p.nodes.get('h1').textContent,'Орёл');
  assert.equal(p.metrics().draws,1);
});
test('Production bootstrap: normally loaded controls enabled with no startup banner',async()=>{
  for(const sdk of [false,true]){
    const p=launch('?qa=1',{production:true,sdk});
    p.runTimers(); // watchdog must be cancelled by successful start
    assert.equal(p.nodes.get('#startup-status').hidden,true);
    assert.equal(p.nodes.get('#startup-reload').hidden,true);
    for(const selector of ['#stage','#flip','#lang','#sound','#share'])assert.equal(p.nodes.get(selector).disabled,false);
    await p.flip();
    assert.equal(p.qa.report().firstResultMs,150);
  }
});
