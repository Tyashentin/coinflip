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
 const doc={documentElement:{},hidden:false,querySelector:get,querySelectorAll:()=>[],createElement:el,addEventListener(k,f){listeners.set(k,f);}};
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
 const p=launch(storage,44);assert.equal(p.get("#coin").dataset.skin,"goose");assert.equal(p.album().size,15);
 for(let i=0;i<3;i++)await p.flip();assert.equal(p.qa.report().completed,3);assert.equal(p.qa.report().version,18);
 p.get("#album").onclick();p.get("#size-toggle").onclick();assert.equal(p.album().size,18);assert.equal(p.get("#choices").children.length,18);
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
