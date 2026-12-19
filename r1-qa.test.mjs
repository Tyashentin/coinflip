// Test the generated private R1 package in a Node VM. No network/browser/real SDK.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';

const root=resolve(import.meta.dirname),tmp=mkdtempSync(join(tmpdir(),'coinflip-r1-')),out=join(tmp,'dist');
let html,js;
before(()=>{
  execFileSync(process.execPath,[join(root,'build-r1-qa.mjs'),root,out],{stdio:'inherit'});
  html=readFileSync(join(out,'index.html'),'utf8');js=readFileSync(join(out,'app.js'),'utf8');
});
after(()=>rmSync(tmp,{force:true,recursive:true}));
function launch({query='',storage=new Map(),userId,failWrites=false}={}){
  const nodes=new Map(),timers=new Map(),images=[],requests=[],inserted=[];
  let draws=0,adCalls=0,now=0;
  const el=()=>({style:{setProperty(){}},dataset:{},children:[],hidden:false,disabled:false,
    append(v){this.children.push(v)},setAttribute(){},querySelectorAll(){return []},
    replaceChildren(){this.children=[]},addEventListener(){},firstElementChild:{replaceWith(){}}});
  const document={documentElement:{},hidden:false,head:{append(s){inserted.push(s.src);}},
    querySelector(k){if(!nodes.has(k))nodes.set(k,el());return nodes.get(k);},
    querySelectorAll(){return []},createElement:el,addEventListener(){}};
  const get=k=>document.querySelector(k);
  get('#sheet').showModal=()=>{get('#sheet').open=true;};get('#sheet').close=()=>{get('#sheet').open=false;};
  const ctx={document,URLSearchParams,location:{search:query,protocol:'https:'},
    navigator:{language:'ru'},performance:{timeOrigin:Date.UTC(2026,11,19),now:()=>now},
    Date:class extends Date{constructor(...args){super(...(args.length?args:[Date.UTC(2026,11,19)+now]));}static now(){return Date.UTC(2026,11,19)+now;}},
    crypto:{getRandomValues(b){b[0]=b.BYTES_PER_ELEMENT===4?0x90000000:draws++%2;return b;}},
    matchMedia:()=>({matches:true}),Image:class{set src(url){images.push({url,image:this});}},
    fetch:async url=>{requests.push(url);return {ok:false};},
    localStorage:{getItem(k){return storage.get(k)??null;},setItem(k,v){if(failWrites)throw Error('offline');storage.set(k,v);}},
    setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout(fn){timers.delete(fn);},
    addEventListener(){},tads:{ads:{init(){adCalls++;throw Error('must not run');}}},console:{warn(){}}};
  if(userId!==undefined)ctx.Telegram={WebApp:{platform:'ios',initData:'mock',initDataUnsafe:{user:{id:userId,language_code:'ru'}},ready(){},expand(){},isVersionAtLeast(){return false;}}};
  ctx.window=ctx;
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],ctx);runInNewContext(js,ctx);
  get('#sound').onclick();
  const advance=async ms=>{now+=ms;for(const [fn,delay] of [...timers])if(delay<=ms){timers.delete(fn);await fn();}};
  return {get,images,requests,inserted,storage,qa:ctx.__coinflipQA,adCalls:()=>adCalls,draws:()=>draws,advance,
    album:()=>JSON.parse(runInNewContext('JSON.stringify(album)',ctx)),
    async flip(){const pending=get('#flip').onclick();await get('#stage').onclick();await advance(150);await pending;},
    selectOwned(){get('#album').onclick();const choice=get('#choices').children.find(x=>x.innerHTML.includes('Выбрать'));assert.ok(choice);choice.onclick();}};
}

test('Private R1 QA ships exactly six files, three candidates, no production share or ad loader',()=>{
  assert.deepEqual(readdirSync(out).sort(),['app.js','coin.mp3','eagle.webp','index.html','skins','tails.webp']);
  assert.deepEqual(readdirSync(join(out,'skins')),['1.webp']);
  assert.doesNotMatch(html+js,/tads\.me|window\.tads|showAd|prepareAds|afterResult|FULLSCREEN_REWARDED|FlipMyCoinBot|id="share"|skins\/[24]\.webp/i);
  assert.match(html,/Content-Security-Policy/);assert.match(html,/app\.js\?v=r1-[0-9a-f]{12}/);
});
test('Gold startup and three tosses do not request skin sheet; open gallery lazily, choose and persist first unlock',async()=>{
  const p=launch({query:'?qa=0&r1=0'});assert.equal(p.get('#coin').dataset.skin,'gold');
  assert.equal(p.images.length,0);assert.deepEqual(p.requests,['coin.mp3']);
  for(let i=0;i<3;i++)await p.flip();
  assert.equal(p.album().unlocked.length,2);assert.equal(p.images.length,0);
  assert.deepEqual(Array.from(p.qa.state().counts),[2,1]);
  assert.equal(p.qa.report().variant,'r1-qa');assert.equal(p.qa.report().version,16);
  p.selectOwned();assert.equal(p.images.length,1);assert.equal(p.images[0].url,'skins/1.webp');
  assert.equal(p.get('#coin').dataset.skin,p.album().selected);
  assert.notEqual(p.album().selected,'gold');
  const reloaded=launch({storage:p.storage});assert.equal(reloaded.album().selected,p.album().selected);
  assert.equal(reloaded.album().unlocked.length,2);assert.equal(reloaded.images.length,1);
  assert.equal(p.adCalls(),0);assert.deepEqual(p.inserted,[]);
});
test('Failed sheet falls back to gold, maintains selected ID and unlocks, next toss succeeds',async()=>{
  const p=launch();for(let i=0;i<3;i++)await p.flip();p.selectOwned();
  const before=p.album();p.images[0].image.onerror();
  assert.equal(p.get('#coin').dataset.skin,'gold');assert.equal(p.album().selected,before.selected);
  assert.deepEqual(p.album().unlocked,before.unlocked);assert.match(p.get('#rules').textContent,/Оформление недоступно/);
  await p.flip();assert.equal(p.qa.report().completed,4);assert.equal(p.get('#coin').dataset.skin,'gold');
  const restored=launch({storage:p.storage});assert.equal(restored.album().selected,before.selected);
});
test('Separate known Telegram accounts retain their own local QA progress on reload',async()=>{
  const storage=new Map();const a=launch({storage,userId:123});for(let i=0;i<3;i++)await a.flip();a.selectOwned();
  const b=launch({storage,userId:456});assert.deepEqual(b.album().unlocked,['gold']);assert.equal(b.album().selected,'gold');
  assert.equal(launch({storage,userId:123}).album().selected,a.album().selected);
  assert.ok([...storage.keys()].every(k=>k.startsWith('coinflip.r1.qa.v1.')));
});
test('Write failure still completes tosses and retains in-session unlocks',async()=>{
  const p=launch({failWrites:true});for(let i=0;i<15;i++)await p.flip();
  assert.equal(p.qa.report().completed,15);assert.equal(p.album().used,12);assert.equal(p.album().unlocked.length,2);
  assert.match(p.get('#rules').textContent,/Прогресс только в этой вкладке/);
  assert.equal(p.adCalls(),0);
});
