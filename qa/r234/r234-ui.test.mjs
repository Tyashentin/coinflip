import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {join} from "node:path";
const root=import.meta.dirname, html=readFileSync(join(root,"index.html"),"utf8"), engine=readFileSync(join(root,"r234-engine.js"),"utf8"), app=readFileSync(join(root,"app.js"),"utf8");
const d=Date.UTC(2026,11,20);
function launch(storage=new Map(),id){
 const nodes=new Map(),timers=[],listeners=new Map();let draw=0;
 function el(){return {style:{setProperty(){}},dataset:{},children:[],hidden:false,disabled:false,open:false,value:"",textContent:"",innerHTML:"",
 append(v){this.children.push(v);if(!this.value&&v.value)this.value=v.value;},replaceChildren(){this.children=[];},setAttribute(){},querySelectorAll(){return [];},firstElementChild:{replaceWith(){}},showModal(){this.open=true;},close(){this.open=false;},addEventListener(){}};}
 const get=k=>{if(!nodes.has(k))nodes.set(k,el());return nodes.get(k);};
 get("#coin").querySelectorAll=selector=>selector===".face"?get("#coin").children.filter(x=>x.className==="face"):[];
 function element(){
   const node=el();
   function mockSvg(markup){return {markup,cloneNode(){return mockSvg(markup)},replaceWith(next){node.firstElementChild=mockSvg(next.markup)}};}
   Object.defineProperty(node,"innerHTML",{get(){return this.markup||""},set(markup){this.markup=markup;this.firstElementChild=mockSvg(markup)}});
   return node;
 }
 const doc={documentElement:{},hidden:false,querySelector:get,querySelectorAll:()=>[],createElement:element,addEventListener(k,f){listeners.set(k,f);}};
 const ctx={document:doc,navigator:{language:"ru"},performance:{now:()=>100,timeOrigin:d},Date:class extends Date{constructor(...a){super(...(a.length?a:[d]));}static now(){return d;}},location:{protocol:"https:"},crypto:{getRandomValues(a){a[0]=a.BYTES_PER_ELEMENT===1?draw++%2:0;return a;}},Image:class{set src(x){}},fetch:async()=>({ok:false}),setTimeout(f){timers.push(f);},matchMedia:()=>({matches:true}),addEventListener(k,f){listeners.set(k,f);},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},console:{warn(){}}};
 if(id!==undefined)ctx.Telegram={WebApp:{platform:"ios",initData:"fake",initDataUnsafe:{user:{id,language_code:"ru"}},ready(){},expand(){}}};
 ctx.window=ctx;
 runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
 runInNewContext(engine,ctx);runInNewContext(app,ctx);
 get("#sound").onclick();
 function all(node){return [node,...node.children.flatMap(all)];}
 return {get,storage,ctx,qa:ctx.__coinflipQA,album:()=>JSON.parse(runInNewContext("JSON.stringify(album)",ctx)),
  clickText(t){const b=all(get("#lab-content")).find(n=>n.textContent===t);assert.ok(b,"missing "+t);assert.equal(b.disabled,false);b.onclick();},
  async flip(){const pending=get("#flip").onclick();for(const f of timers.splice(0))f();await pending;},
  swap(id){ctx.Telegram={WebApp:{platform:"ios",initData:"fake",initDataUnsafe:{user:{id}},ready(){},expand(){}}};listeners.get("focus")?.();}
 };
}
test("runtime starts, migrates R1 read-only, flips and expands with account isolation",async()=>{
 const old={selected:"goose",unlocked:["gold","goose","cat"],day:"2026-12-20",used:3,step:0};const storage=new Map([["coinflip.r1.qa.v1.44",JSON.stringify(old)]]);
 const p=launch(storage,44);assert.equal(p.get("#coin").dataset.skin,"goose");assert.equal(p.album().size,18);
 for(let i=0;i<3;i++)await p.flip();assert.equal(p.qa.report().completed,3);assert.equal(p.qa.report().version,18);
 p.get("#album").onclick();assert.equal(p.album().size,18);assert.equal(p.get("#choices").children.length,18);
 assert.equal(storage.get("coinflip.r1.qa.v1.44"),JSON.stringify(old));const q=launch(storage,44);assert.equal(q.album().size,18);assert.equal(q.album().selected,"goose");
 p.swap(45);assert.deepEqual(p.album().unlocked,["gold"]);p.swap(44);assert.equal(p.album().size,18);
});
test("lab click purchase, duplicate, restore/refund, guest and ad mock",async()=>{
 const p=launch();for(let i=0;i<3;i++)await p.flip();
 p.get("#lab-open").onclick();p.clickText("Предпросмотр / хотел бы купить");p.clickText("Создать тестовый заказ");p.clickText("Симулировать успешную оплату");p.clickText("Повтор платежного события (без дубля)");p.clickText("Восстановить в симулированном устройстве");p.clickText("Симулировать возврат и отзыв");
 p.clickText("Создать приглашение");p.clickText("Друг принимает");p.clickText("Проверить пересланную ссылку (отказ)");p.clickText("Владелец подтверждает");for(let i=0;i<3;i++)p.clickText("Гостевой бросок (симуляция)");
 p.clickText("Симулировать успех");assert.equal(p.album().adEvents.confirmed,1);assert.equal(p.album().intent,1);
 assert.equal(p.qa.report().qaFeatures.purchaseIntent,1);assert.equal(p.qa.state().ads,"qa-disabled");
});

test("full catalog upgrade from existing 15-slot QA save and preview toss uses chosen skin without persisting it",async()=>{
 const p0=launch();const s=p0.album();s.size=15;s.selected="goose";s.unlocked=["gold","goose"];const storage=new Map([["coinflip.r234.qa.v1.local",JSON.stringify(s)]]);
 const p=launch(storage);assert.equal(p.album().size,18);assert.equal(p.get("#coin").dataset.skin,"goose");
 for(const id of ["copper","silver","cat","67","waited","gigachad","capybara","pizza","shrimp","frog","raccoon","neuron","stone","cherry","yuki","sakura"]){
  const copy=new Map(storage),q=launch(copy);q.get("#album").onclick();
  const button=q.get("#choices").children.find(x=>x.dataset.coin===id);
  assert.ok(button,id);button.onclick();assert.equal(q.get("#coin").dataset.skin,id);
  assert.equal(q.album().selected,"goose");
  const pending=q.get("#flip").onclick();assert.equal(q.get("#coin").dataset.skin,id);
  await q.flip();await pending;assert.equal(q.get("#coin").dataset.skin,id);
  q.get("#preview-exit").onclick();assert.equal(q.get("#coin").dataset.skin,"goose");
 }

 p.get("#preview-exit").onclick();assert.equal(p.get("#coin").dataset.skin,"goose");
 assert.equal(launch(storage).get("#coin").dataset.skin,"goose");
});
test("original atlas manifest maps all nine meme pairs and clearly marks missing originals",()=>{
 const p=launch();
 const m=JSON.parse(runInNewContext("JSON.stringify(artManifest)",p.ctx));
 assert.deepEqual(Object.keys(m).sort(),["67","capybara","cat","gigachad","goose","neuron","raccoon","stone","waited"].sort());
 for(const [id,x] of Object.entries(m)){for(const side of [0,1]){
  const svg=runInNewContext("medallion("+JSON.stringify(id)+","+side+")",p.ctx);assert.ok(svg.includes(x.file));assert.ok(svg.includes(x.boxes[side]));assert.ok(!svg.includes("qa-missing"));
 }}
 for(const id of ["copper","silver","pizza","shrimp","frog","cherry","yuki","sakura"]){const svg=runInNewContext("medallion("+JSON.stringify(id)+",0)",p.ctx);assert.ok(svg.includes("qa-missing"));}
});

test("Both face nodes follow preview through a flip, then restore the owned selection",async()=>{
 const p=launch(), coin=p.get("#coin");
 const faces=()=>coin.querySelectorAll(".face").map(x=>x.firstElementChild.markup);
 p.ctx.crypto.getRandomValues=a=>{a[0]=a.BYTES_PER_ELEMENT===1?1:0xfffffffe;return a;}; // keep test coins locked during flips
 const gold=faces();assert.equal(gold.length,2);assert.match(gold[0],/eagle.webp/);assert.match(gold[1],/tails.webp/);
 for(const id of ["yuki","stone","waited","67"]){
   p.get("#album").onclick();p.get("#choices").children.find(b=>b.dataset.coin===id).onclick();
   const pair=faces();pair.forEach((markup,i)=>assert.ok(markup.includes('data-coin="'+id+'" data-side="'+i+'"')));
   await p.flip();assert.deepEqual(faces(),pair);
 }
 p.get("#preview-exit").onclick();assert.deepEqual(faces(),gold);
});

test("Share opens the bot link composer only on user action, without sending",async()=>{
 const p=launch(new Map(),44),links=[];
 p.ctx.Telegram.WebApp.openTelegramLink=url=>links.push(url);
 assert.equal(links.length,0);
 assert.equal(p.get("#share").textContent,"Поделиться");
 await p.get("#share").onclick();
 assert.equal(links.length,1);
 assert.equal(new URL(links[0]).searchParams.get("url"),"https://t.me/FlipMyCoinBot?startapp");
 p.get("#lang").onclick();assert.equal(p.get("#share").textContent,"Share");
});
test("no browser top redeclaration",()=>assert.doesNotMatch(app,/\b(?:const|let|class)\s+top\b/));
