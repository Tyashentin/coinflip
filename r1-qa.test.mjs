// Test the generated private R1 package in a Node VM. No network/browser/real SDK.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdtempSync,rmSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';

const root=resolve(import.meta.dirname),tmp=mkdtempSync(join(tmpdir(),'coinflip-r1-')),out=join(tmp,'dist');
let html,js,controlHtml,controlJs;
const controlOut=join(tmp,'control');
before(()=>{
  // Optional exact prior bundle for a red/green regression check. Default tests build current sources.
  if(process.env.COINFLIP_R1_TEST_BUNDLE) cpSync(resolve(process.env.COINFLIP_R1_TEST_BUNDLE),out,{recursive:true});
  else execFileSync(process.execPath,[join(root,'build-r1-qa.mjs'),root,out],{stdio:'inherit'});
  html=readFileSync(join(out,'index.html'),'utf8');js=readFileSync(join(out,'app.js'),'utf8');
  execFileSync(process.execPath,[join(root,'build-r1-qa.mjs'),root,controlOut,'--control'],{stdio:'inherit'});
  controlHtml=readFileSync(join(controlOut,'index.html'),'utf8');controlJs=readFileSync(join(controlOut,'app.js'),'utf8');
});
after(()=>rmSync(tmp,{force:true,recursive:true}));
function launch({query='',storage=new Map(),userId,platform='ios',initData='mock',failWrites=false,failReads=false,rewardValues=[],wall=Date.UTC(2026,11,19),control=false,audioMock=false,recordingMock=false}={}){
  const nodes=new Map(),timers=new Map(),images=[],requests=[],inserted=[], listeners=new Map();
  const listen=(k,fn)=>listeners.set(k,[...(listeners.get(k)||[]),fn]);
  const emit=k=>(listeners.get(k)||[]).forEach(fn=>fn());
  let draws=0,rewardDraws=0,adCalls=0,now=0,wallTime=wall;
  const rewardObservations=[];
  let onResultRender=null;
  const el=()=>({style:{setProperty(){}},dataset:{},children:[],hidden:false,disabled:false,
    append(v){this.children.push(v)},setAttribute(){},querySelectorAll(){return []},
    replaceChildren(){this.children=[]},addEventListener(){},firstElementChild:{replaceWith(){}}});
  const document={documentElement:{},hidden:false,head:{append(s){inserted.push(s.src);}},
    querySelector(k){if(!nodes.has(k))nodes.set(k,el());return nodes.get(k);},
    querySelectorAll(selector){
      if(selector==='b' && onResultRender && ctx.__coinflipQA && !ctx.__coinflipQA.state().busy && ctx.__coinflipQA.report().completed>onResultRender.before){
        wallTime=onResultRender.wall;onResultRender=null;
      }
      return [];
    },createElement:el,addEventListener(k,fn){listen("doc:"+k,fn);}};
  const get=k=>document.querySelector(k);
  get('#sheet').showModal=()=>{get('#sheet').open=true;};get('#sheet').close=()=>{get('#sheet').open=false;};
  const ctx={document,URLSearchParams,location:{search:query,protocol:'https:'},
    navigator:{language:'ru'},performance:{timeOrigin:wall,now:()=>now},
    Date:class extends Date{constructor(...args){super(...(args.length?args:[wallTime]));}static now(){return wallTime;}},
    crypto:{getRandomValues(b){
      if(b.BYTES_PER_ELEMENT===4){
        rewardObservations.push({heading:get('h1').textContent,completed:ctx.__coinflipQA?.report().completed});
        b[0]=rewardValues[rewardDraws++]??0x90000000;
      }else b[0]=draws++%2;
      return b;
    }},
    matchMedia:()=>({matches:true}),Image:class{set src(url){images.push({url,image:this});}},
    fetch:async url=>{requests.push(url);return recordingMock?{ok:true,arrayBuffer:async()=>readFileSync(join(root,'coin.mp3')).buffer}:{ok:false};},
    localStorage:{getItem(k){if(failReads)throw Error('unavailable');return storage.get(k)??null;},setItem(k,v){if(failWrites)throw Error('offline');storage.set(k,v);}},
    setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout(fn){timers.delete(fn);},
    addEventListener:listen,tads:{ads:{init(){adCalls++;throw Error('must not run');}}},console:{warn(){}}};
  const sdk=(id,platform='ios',initData='mock')=>({platform,initData,initDataUnsafe:id===null?{}:{user:{id,language_code:'ru'}},ready(){},expand(){},isVersionAtLeast(){return false;}});
  const audioLog={oscillators:[],sources:[],buses:[],muted:[]};
  if(recordingMock)ctx.OfflineAudioContext=class{async decodeAudioData(){return {duration:1.128};}};
  if(audioMock){
    const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(value){if(value===0)audioLog.muted.push(this);}});
    const node=()=>({connect(to){this.connected=to;return to;},disconnect(){this.disconnected=true;}});
    ctx.AudioContext=class{
      constructor(){this.sampleRate=48000;this.destination={};}
      get currentTime(){return now/1000;}
      resume(){return Promise.resolve();}
      createBuffer(_channels,length){return {getChannelData(){return new Float32Array(length);}};}
      createBufferSource(){const x={...node(),start(...a){this.starts=a;}};audioLog.sources.push(x);return x;}
      createGain(){const x={...node(),gain:param()};audioLog.buses.push(x);return x;}
      createOscillator(){const x={...node(),frequency:param(),start(at){this.startAt=at;},stop(at){this.stopAt=at;}};audioLog.oscillators.push(x);return x;}
    };
  }
  if(userId!==undefined)ctx.Telegram={WebApp:sdk(userId,platform,initData)};
  ctx.window=ctx;
  const documentHTML=control?controlHtml:html,script=control?controlJs:js;
  runInNewContext(documentHTML.match(/<script>([\s\S]*?)<\/script>/)[1],ctx);runInNewContext(script,ctx);
  get('#sound').onclick();
  const advance=async ms=>{now+=ms;wallTime+=ms;for(const [fn,delay] of [...timers])if(delay<=ms){timers.delete(fn);await fn();}};
  return {get,images,requests,inserted,storage,audioLog,art:(id,side)=>runInNewContext('medallion('+JSON.stringify(id)+','+side+')',ctx),
    setAccount(id,{platform='ios',initData='mock',notify=true,same=false}={}){
      const next=sdk(id,platform,initData);
      if(same)Object.assign(ctx.Telegram.WebApp,next);else ctx.Telegram={WebApp:next};
      if(notify)emit('focus');
    },qa:ctx.__coinflipQA,adCalls:()=>adCalls,draws:()=>draws,rewardDraws:()=>rewardDraws,rewardObservations,advance,
    setHidden(value){document.hidden=value;emit("doc:visibilitychange");},
    setClock(value){wallTime=Date.parse(value);assert.ok(Number.isFinite(wallTime));},
    clockDuringResultRender(value){onResultRender={before:ctx.__coinflipQA.report().completed,wall:Date.parse(value)};},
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
  assert.equal(p.qa.report().variant,'r1-qa');assert.equal(p.qa.report().version,17);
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

test('Late SDK does not transfer a browser guest unlock or overwrite an existing account',async()=>{
  const storage=new Map();
  const a=launch({storage,userId:123});for(let i=0;i<3;i++)await a.flip();a.selectOwned();
  const stored=storage.get('coinflip.r1.qa.v1.123');
  const guest=launch({storage});for(let i=0;i<3;i++)await guest.flip();
  assert.equal(guest.album().unlocked.length,2);
  const guestSaved=storage.get('coinflip.r1.qa.v1.local');
  guest.setAccount(456);
  assert.deepEqual(guest.album().unlocked,['gold']);
  await guest.flip();
  assert.equal(storage.get('coinflip.r1.qa.v1.local'),guestSaved);
  assert.equal(storage.get('coinflip.r1.qa.v1.123'),stored);
  guest.setAccount(123,{same:true});
  assert.deepEqual(guest.album(),a.album());
});
test('Telegram with unknown or invalid identity is session-only and does not merge on identification',async()=>{
  const p=launch({userId:null});for(let i=0;i<3;i++)await p.flip();
  assert.equal(p.album().unlocked.length,2);assert.equal(p.storage.size,0);
  assert.match(p.get('#rules').textContent,/Аккаунт не определён/);
  p.setAccount(9,{initData:''});assert.equal(p.storage.size,0);
  await p.flip();assert.equal(p.storage.size,0);
  p.setAccount(-1);await p.flip();assert.equal(p.storage.size,0);
  p.setAccount(9);
  assert.deepEqual(p.album().unlocked,['gold']);
  await p.flip();assert.equal(p.storage.size,1);
  assert.ok(p.storage.has('coinflip.r1.qa.v1.9'));
});
test('Account changes deferred during an active toss; completed result credited to original account',async()=>{
  const p=launch({userId:123});await p.flip();await p.flip();
  const pending=p.get('#flip').onclick();
  p.setAccount(456,{same:true});
  assert.equal(p.album().used,2);assert.equal(p.qa.state().busy,true);
  await p.advance(150);await pending;
  assert.equal(p.qa.report().completed,3);
  assert.deepEqual(p.album().unlocked,['gold']);assert.equal(p.album().used,0);
  assert.equal(JSON.parse(p.storage.get('coinflip.r1.qa.v1.123')).unlocked.length,2);
  assert.ok(!p.storage.has('coinflip.r1.qa.v1.456'));
});
test('Missed SDK event is detected before gallery selection; stale account button cannot change another account',async()=>{
  const p=launch({userId:123});for(let i=0;i<3;i++)await p.flip();
  p.get('#album').onclick();
  const choice=p.get('#choices').children.find(x=>x.innerHTML.includes('Выбрать'));
  assert.ok(choice);p.setAccount(456,{notify:false,same:true});choice.onclick();
  assert.equal(p.get('#sheet').open,false);
  assert.deepEqual(p.album().unlocked,['gold']);assert.equal(p.album().selected,'gold');
  assert.ok(!p.storage.has('coinflip.r1.qa.v1.456'));
});
test('Local write failure retains per-account in-tab state without transferring opens',async()=>{
  const p=launch({userId:123,failWrites:true});for(let i=0;i<3;i++)await p.flip();p.selectOwned();
  const before=p.album();p.setAccount(456);assert.deepEqual(p.album().unlocked,['gold']);
  await p.flip();p.setAccount(123);assert.deepEqual(p.album(),before);
  assert.match(p.get('#rules').textContent,/Прогресс только в этой вкладке/);assert.equal(p.storage.size,0);
});
test('A storage read failure must not overwrite existing saved progress',async()=>{
  const a=launch({userId:123});for(let i=0;i<3;i++)await a.flip();a.selectOwned();
  const stored=a.storage.get('coinflip.r1.qa.v1.123');
  const p=launch({storage:a.storage,userId:123,failReads:true});await p.flip();
  assert.equal(p.storage.get('coinflip.r1.qa.v1.123'),stored);
  assert.match(p.get('#rules').textContent,/Прогресс только в этой вкладке/);
});

// Reward tests run the generated QA bundle, not a separately reimplemented formula.
const day=(n)=>'2026-12-'+String(n).padStart(2,'0')+'T00:00:00Z';
async function flips(p,n){for(let i=0;i<n;i++)await p.flip();}
test('First unlock is attempt four inside flip three; remaining bonus attempts count; localized tracker',async()=>{
  const p=launch();await flips(p,2);
  assert.equal(p.album().step,2);assert.equal(p.album().used,2);
  assert.deepEqual(p.album().unlocked,['gold']);assert.equal(p.rewardDraws(),0);
  await p.flip();
  assert.deepEqual(p.album().unlocked,['gold','cat']);assert.equal(p.album().step,2);
  assert.equal(p.album().selected,'gold');assert.equal(p.get('#coin').dataset.skin,'gold');
  assert.match(p.get('p').textContent,/Открыто/);
  assert.equal(p.get('#meter').max,45);assert.equal(p.get('#meter').value,2);
  assert.match(p.get('#daily').textContent,/6\/15/);assert.match(p.get('#rules').textContent,/3%/);
  assert.equal(p.draws(),3);assert.equal(p.rewardDraws(),3); // choose then two chance draws
  assert.ok(p.rewardObservations.every(x=>x.completed===3 && ['Орёл','Решка'].includes(x.heading)));
  p.get('#lang').onclick();assert.match(p.get('#goal').textContent,/Attempts until guaranteed unlock.*43/);
  assert.match(p.get('#rules').textContent,/3% chance/);
});
test('Second unlock is exactly 45th miss-boundary, including gap days and reload',async()=>{
  const p=launch();await flips(p,12);
  assert.equal(p.album().step,11);assert.equal(p.album().used,12);
  const capped=p.album();
  await p.flip();assert.deepEqual(p.album(),capped);assert.equal(p.qa.report().completed,13);
  p.setClock(day(20));await flips(p,12);assert.equal(p.album().step,26);
  p.setClock(day(21));await flips(p,12);assert.equal(p.album().step,41);
  p.setClock(day(23));await flips(p,2);assert.equal(p.album().step,43);
  p.setClock(day(24));await p.flip();assert.equal(p.album().step,44);
  assert.deepEqual(p.album().unlocked,['gold','cat']);assert.equal(p.get('#meter').value,44);
  assert.match(p.get('#goal').textContent,/— 1$/);
  const restored=launch({storage:p.storage,wall:Date.parse(day(24))});
  assert.equal(restored.album().step,44);assert.equal(restored.album().used,1);
  await restored.flip();
  assert.deepEqual(restored.album().unlocked,['gold','cat','goose']);assert.equal(restored.album().step,0);
  assert.equal(restored.rewardDraws(),0); // guarantee requires no chance draw
  assert.equal(restored.get('#coin').dataset.skin,'gold');
  assert.match(restored.get('p').textContent,/Открыто/);
  assert.equal(restored.get('#goal').textContent,'Коллекция собрана');
  const full=restored.album();
  await flips(restored,1000);
  assert.deepEqual(restored.album(),full);assert.equal(restored.draws(),1001);assert.equal(restored.rewardDraws(),0);
  assert.deepEqual(Array.from(restored.qa.state().counts),[501,500]);
  assert.equal(restored.adCalls(),0);assert.deepEqual(restored.inserted,[]);
});
test('3% threshold uses independent 32-bit reward draw; both sides of threshold and both first skins',async()=>{
  const threshold=.03*2**32;
  const miss=launch({rewardValues:[0,Math.ceil(threshold),Math.ceil(threshold)]});
  await flips(miss,3);assert.deepEqual(miss.album().unlocked,['gold','goose']);
  assert.equal(miss.album().step,2);
  const hit=launch({rewardValues:[0xffffffff,Math.floor(threshold)]});
  await flips(hit,3);
  assert.deepEqual(hit.album().unlocked,['gold','cat','goose']);
  assert.equal(hit.rewardDraws(),2);assert.equal(hit.draws(),3);
  assert.deepEqual(Array.from(hit.qa.state().counts),Array.from(miss.qa.state().counts));
  assert.match(hit.get('p').textContent,/Гусь-арбитр/);assert.match(hit.get('p').textContent,/Кот-протест/);
  assert.equal(hit.album().selected,'gold');
  assert.equal(new Set(hit.album().unlocked).size,3);
  const reloaded=launch({storage:hit.storage});assert.deepEqual(reloaded.album(),hit.album());
});
test('UTC completion, not launch time, controls the daily cap and QA day bucket',async()=>{
  const p=launch();await flips(p,12);
  p.setClock('2026-12-19T23:59:59.950Z');
  await p.flip();
  assert.equal(p.album().day,'2026-12-20');assert.equal(p.album().used,1);
  assert.equal(p.album().step,12);
  assert.deepEqual(JSON.parse(JSON.stringify(p.qa.report().days)),{'2026-12-19':12,'2026-12-20':1});
  assert.match(p.get('#daily').textContent,/1\/15/);
});
test('Clock rollback cannot renew attempts; restores on the saved date and normal next UTC day',async()=>{
  const p=launch();await flips(p,12);p.setClock(day(20));await flips(p,12);
  const now=p.album();const draws=p.rewardDraws();
  p.setClock(day(19));await flips(p,4);
  assert.deepEqual(p.album(),now);assert.equal(p.rewardDraws(),draws);
  assert.match(p.get('#daily').textContent,/приостановлены до 2026-12-20 UTC/);
  assert.match(p.get('#rules').textContent,/Дата устройства раньше сохранённой/);
  p.get('#lang').onclick();assert.match(p.get('#daily').textContent,/Attempts paused until/);
  p.setClock(day(20));await p.flip();assert.deepEqual(p.album(),now);
  p.setClock(day(21));await p.flip();
  assert.equal(p.album().used,1);assert.equal(p.album().step,now.step+1);
  assert.equal(p.qa.report().completed,30);
});
test('Preview and duplicate taps never earn reward attempts; notification follows one result',async()=>{
  const p=launch();
  p.get('#album').onclick();
  const tryOn=p.get('#choices').children.find(x=>x.innerHTML.includes('Примерить'));
  assert.ok(tryOn);tryOn.onclick();
  assert.deepEqual(p.album().unlocked,['gold']);assert.equal(p.album().used,0);
  assert.equal(p.rewardDraws(),0);assert.equal(p.draws(),0);
  await flips(p,3);
  assert.equal(p.album().used,3);assert.equal(p.qa.report().completed,3);
  assert.equal(p.qa.report().ignored,3);
  assert.equal(p.qa.events().filter(e=>e.event==='flip_result').length,3);
  assert.ok(p.rewardObservations.every(e=>e.completed===3));
  assert.equal(p.get('#coin').dataset.skin,'gold');
});

test('A render crossing midnight cannot move the completed toss to tomorrow',async()=>{
  const p=launch();
  await flips(p,11);
  p.setClock('2026-12-19T23:59:59.800Z');
  p.clockDuringResultRender('2026-12-20T00:00:00.020Z');
  await p.flip();
  assert.equal(p.album().day,'2026-12-19');assert.equal(p.album().used,12);
  assert.deepEqual(JSON.parse(JSON.stringify(p.qa.report().days)),{'2026-12-19':12});
  await p.flip();
  assert.equal(p.album().day,'2026-12-20');assert.equal(p.album().used,1);
  assert.deepEqual(JSON.parse(JSON.stringify(p.qa.report().days)),{'2026-12-19':12,'2026-12-20':1});
});

// Exercise the standalone model with two actual QA bundle local saves;
// hydration here is test-only and does NOT install synchronization in the UI.
test('Standalone sync prototype merges two generated QA saves; restored album renders both coins',async()=>{
  const {snapshotFromAlbum,albumFromSnapshot,createMemoryR1Store,synchronizeR1}=await import('./qa/r1-sync-model.mjs');
  const a=launch({userId:101,rewardValues:[0]}),b=launch({userId:101,rewardValues:[0xffffffff]});
  await flips(a,3);await flips(b,3);
  a.selectOwned();b.selectOwned();
  const key='coinflip.r1.qa.v1.101';
  assert.deepEqual(a.album().unlocked,['gold','goose']);
  assert.deepEqual(b.album().unlocked,['gold','cat']);
  // Read exactly what app wrote, not fixtures.
  let left=snapshotFromAlbum(101,JSON.parse(a.storage.get(key)),'a');
  let right=snapshotFromAlbum(101,JSON.parse(b.storage.get(key)),'b');
  const store=createMemoryR1Store();
  assert.equal((await synchronizeR1({store,getContext:()=>({epoch:1,snapshot:left}),applySnapshot:value=>{left=value;}})).status,'synced');
  assert.equal((await synchronizeR1({store,getContext:()=>({epoch:1,snapshot:right}),applySnapshot:value=>{right=value;}})).status,'synced');
  assert.deepEqual(right.unlocked,['gold','goose','cat']);assert.equal(right.used,3);assert.equal(right.step,0);
  // Simulate a later restore to an empty browser profile using a seeded local save.
  const saved=albumFromSnapshot(right);
  const restored=launch({userId:101,storage:new Map([[key,JSON.stringify(saved)]])});
  assert.deepEqual(restored.album(),saved);
  assert.equal(restored.get('#coin').dataset.skin,'cat');
  assert.match(restored.get('#album').textContent,/3\/3$/);
  await restored.flip();
  assert.deepEqual(restored.album(),saved);
  assert.equal(restored.qa.report().completed,1);assert.equal(restored.adCalls(),0);
});

test('atlas crop keeps complete measured rim extents and correct left/right rows',()=>{
  const p=launch();
  for(const [id,side,box] of [['goose',0,'24 5 488 491'],['goose',1,'512 5 488 491'],['cat',0,'20 986 490 504'],['cat',1,'512 986 490 504']]){
    const svg=p.art(id,side);assert.ok(svg.includes('viewBox="'+box+'"'));
    assert.match(svg,/preserveAspectRatio="none"/);
    assert.match(svg,/href="skins\/1.webp"/);
  }
  assert.throws(()=>p.art("unknown",0),/Unknown artwork/);
});
test('reduced-motion land fades launch bus, goose/cat distinct short sounds, muted rapid tosses silent',async()=>{
  for(const [value,id,type] of [[0,'goose','triangle'],[0xffffffff,'cat','sine']]){
    const p=launch({audioMock:true,rewardValues:[value]});await flips(p,3);p.selectOwned();
    assert.equal(p.album().selected,id);
    p.get('#sound').onclick(); // harness defaults muted
    await p.flip();
    const calls=p.audioLog.oscillators.filter(x=>x.type===type);
    assert.equal(calls.length,1);assert.ok(Math.abs(calls[0].stopAt-calls[0].startAt-.11)<.00001);
    assert.ok(p.audioLog.muted.length>=1); // launch -> reduced landing
    const previous=p.audioLog.muted.length;await p.flip();assert.ok(p.audioLog.muted.length>=previous+2);
    p.get('#sound').onclick();const n=p.audioLog.oscillators.length;
    await p.flip();assert.equal(p.audioLog.oscillators.length,n);
    assert.equal(p.qa.report().completed,6);
  }
});
test('private paired control gold-only; no art or collection writes, cannot toggle with URL, preserved pilot save',async()=>{
  const p=launch({userId:101});await flips(p,3);p.selectOwned();
  const old=[...p.storage.entries()];
  const c=launch({control:true,storage:p.storage,userId:101,query:'?r1=1&qa=0'});
  await flips(c,5);
  assert.deepEqual([...c.storage.entries()],old);
  assert.equal(c.images.length,0);assert.deepEqual(c.requests,['coin.mp3']);
  assert.equal(c.rewardDraws(),0);assert.equal(c.adCalls(),0);
  assert.doesNotMatch(controlHtml,/id="(?:album|sheet|share)"/);
  assert.ok(!readdirSync(controlOut).includes('skins'));
  assert.equal(c.qa.report().variant,'r1-control-qa');assert.equal(c.qa.report().version,17);
  assert.match(c.qa.report().build,/^r1-[0-9a-f]{12}$/);
  assert.deepEqual(JSON.parse(JSON.stringify(c.qa.report().coinDays)),{'2026-12-19':{gold:5,goose:0,cat:0}});
  assert.equal(launch({storage:p.storage,userId:101}).album().selected,p.album().selected);
});
test('v17 reports actual visible coin per UTC date, not a preview or locked identity',async()=>{
  const p=launch({rewardValues:[0]});await flips(p,3);p.selectOwned();await p.flip();
  p.setClock(day(20));await p.flip();
  assert.deepEqual(JSON.parse(JSON.stringify(p.qa.report().coinDays)),{'2026-12-19':{gold:3,goose:1,cat:0},'2026-12-20':{gold:0,goose:1,cat:0}});
  p.images[0].image.onerror();await p.flip();
  assert.equal(p.qa.report().coinDays['2026-12-20'].gold,1);
  assert.equal(p.qa.report().version,17);assert.match(p.qa.report().build,/^r1-[0-9a-f]{12}$/);
  assert.equal(p.album().selected,'goose');
});

test('meme outcome text explicitly matches yes/no side in RU and EN; gold wording unchanged',async()=>{
  const p=launch({rewardValues:[0]});await flips(p,3);p.selectOwned();
  await p.flip();assert.equal(p.get('h1').textContent,'Решка · Нет');
  p.get('#lang').onclick();assert.equal(p.get('h1').textContent,'Tails · No');
  await p.flip();assert.equal(p.get('h1').textContent,'Heads · Yes');
  p.images[0].image.onerror();await p.flip();
  assert.ok(['Heads','Tails'].includes(p.get('h1').textContent));
});
test('actual paired v17 reports are accepted by offline #8 review with no fabricated revenue',async()=>{
  const {reviewR1}=await import('./qa/r1-pilot-review.mjs');
  const p=launch({rewardValues:[0]}),c=launch({control:true});
  await flips(p,3);p.selectOwned();await p.flip();await c.flip();
  const report=x=>JSON.parse(JSON.stringify(x.qa.report()));
  const pr=report(p),cr=report(c);
  const r=reviewR1({from:'2026-12-19',through:'2026-12-19',asOfUTC:'2026-12-20',
    builds:{pilot:pr.build,control:cr.build},participants:[
      {arm:'pilot',enrolledUTC:'2026-12-19',coverageThrough:'2026-12-19',reports:[pr]},
      {arm:'control',enrolledUTC:'2026-12-19',coverageThrough:'2026-12-19',reports:[cr]}
    ]});
  assert.equal(r.groups.pilot.completed,4);assert.equal(r.groups.control.completed,1);
  assert.equal(r.groups.pilot.revenue,null);assert.equal(r.d7Difference,null);
  assert.equal(r.decision,'not-evaluated');
});

test('gold uses original recording segments with reduced-motion fade; hide and audio failure cannot block outcome',async()=>{
  const p=launch({audioMock:true,recordingMock:true});
  await new Promise(resolve=>setImmediate(resolve)); // mock decode completes
  p.get('#sound').onclick();await p.flip();
  assert.deepEqual(p.audioLog.sources.slice(0,2).map(s=>s.starts.slice(1)),[[0,.48],[.5,.13]]);
  assert.ok(p.audioLog.muted.length>=1);
  const muted=p.audioLog.muted.length;p.setHidden(true);assert.ok(p.audioLog.muted.length>muted);
  const sounds=p.audioLog.sources.length;await p.flip();assert.equal(p.audioLog.sources.length,sounds);
  assert.equal(p.qa.report().completed,2);
  const noDevice=launch({rewardValues:[0]});noDevice.get('#sound').onclick();
  await flips(noDevice,3);assert.equal(noDevice.qa.report().completed,3);assert.equal(noDevice.album().unlocked.length,2);
});

test('corrupt stored counters keep recognized openings visible and preserve original save without overwrite',async()=>{
  const storage=new Map([['coinflip.r1.qa.v1.101',JSON.stringify({selected:'goose',unlocked:['gold','goose'],day:'not-a-date',used:999,step:44})]]);
  const original=storage.get('coinflip.r1.qa.v1.101');
  const p=launch({storage,userId:101});
  assert.deepEqual(p.album().unlocked,['gold','goose']);assert.equal(p.get('#coin').dataset.skin,'goose');
  assert.equal(p.album().used,12);assert.match(p.get('#rules').textContent,/Прогресс только в этой вкладке/);
  await p.flip();assert.equal(p.qa.report().completed,1);
  assert.equal(storage.get('coinflip.r1.qa.v1.101'),original);
});
