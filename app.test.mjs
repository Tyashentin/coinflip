// Run with node --test app.test.mjs. No browser, network or live ad SDK.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const boot = read("index.html").match(/<script>([\s\S]*?)<\/script>/)[1];
const app = read("app.js");

function launch(qa, failWrite=false, mode="normal",saved){
  const nodes = new Map(), timers = new Map(), scripts = [], handlers = {};
  const element = () => ({style:{}, append(){}, setAttribute(){},
    addEventListener(){}, querySelectorAll(){ return []; }});
  const document = {
    head:{append(script){ scripts.push(script.src); }},
    documentElement:{}, createElement:()=>({...element(),dataset:{}}),
    querySelector(key){
      if(!nodes.has(key)) nodes.set(key,element());
      return nodes.get(key);
    },
    querySelectorAll:()=>[], addEventListener(key,fn){handlers[key]=fn;}
  };
  let time=1000000, draws=0, shows=0, callbacks;
  const storage=saved??new Map([["coinflip.visited","1"]]);
  const context={
    document, URLSearchParams, location:{protocol:"https:",search:qa?"?qa=1":""},
    navigator:{language:"ru"}, performance:{timeOrigin:1000000,now:()=>time-1000000},
    Date:class extends Date {static now(){return time;}}, matchMedia:()=>({matches:mode!=="interrupt"}),
    crypto:{getRandomValues(bytes){bytes[0]=bytes.BYTES_PER_ELEMENT===4?0x90000000:draws++;return bytes;}},
    addEventListener(key,fn){handlers[key]=fn;},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(k,v)=>{if(failWrite && k==="coinflip.lastAd") throw Error();storage.set(k,v);}},
    setTimeout(fn,ms){timers.set(fn,ms);return fn;},
    clearTimeout(fn){timers.delete(fn);}
  };
  context.window=context;
  if(mode==="pilot"){
    context.location.search="?r1=1";
    context.Image=class {};
    document.querySelector("#coin").dataset={};
    const sheet=document.querySelector("#sheet");
    sheet.showModal=()=>sheet.open=true;
    sheet.close=()=>sheet.open=false;
    const choices=document.querySelector("#choices");
    choices.replaceChildren=()=>choices.items=[];
    choices.append=b=>choices.items.push(b);
    document.createElement=()=>({...element(),style:{setProperty(){}},firstElementChild:{replaceWith(){}}});
  }
  if(!qa){
    context.Telegram={WebApp:{platform:"ios",initData:"mock",initDataUnsafe:{},ready(){},expand(){}}};
    context.tads={ads:{async init(options){
      callbacks=options;
      return {showAd(){shows++;callbacks.onShowReward();}};
    }}};
  }
  if(mode==="interrupt"){
    document.querySelector("#shadow").animate=()=>({});
    document.querySelector("#coin").animate=()=>({finished:Promise.reject(Error("cancelled"))});
  }
  if(mode==="offline") delete context.tads;
  if(mode==="initError") context.tads.ads.init=async()=>{throw Error("offline");};
  if(mode==="first") storage.clear();
  if(mode==="noFill") context.tads.ads.init=async options=>({
    showAd(){shows++;options.onAdsNotFound();}
  });
  runInNewContext(boot,context);
  runInNewContext(app,context);
  const click=key=>document.querySelector(key).onclick();
  click("#sound");
  async function advance(ms){
    time+=ms;
    for(const [fn,delay] of [...timers]){
      assert.equal(delay,ms);
      timers.delete(fn);
      await fn();
    }
  }
  async function flip(){
    const pending=click("#flip");
    await click("#stage");
    await advance(150);
    await pending;
  }
  return {click,storage,node:document.querySelector,completed:()=>runInNewContext("counts[0]+counts[1]",context),flip,advance,scripts,qa:context.__coinflipQA,draws:()=>draws,
    shows:()=>shows, pending:()=>timers.size,
    hide(){document.hidden=true;handlers.visibilitychange();document.hidden=false;},
    leave(){handlers.pagehide();}};
}

test("QA without Telegram: 1000 results despite double taps, no TADS",async()=>{
  const page=launch(true);
  assert.equal(page.qa.state().firstResultMs,null);
  assert.equal(page.qa.report().completed,0);
  for(let i=0;i<1000;i++) await page.flip();
  assert.deepEqual(page.scripts,[]);
  assert.equal(page.draws(),1000);
  assert.equal(page.qa.report().days["1970-01-01"],1000);
  assert.equal(page.qa.report().gaps,999);
  assert.deepEqual([...page.qa.state().counts],[500,500]);
  assert.equal(page.qa.state().firstResultMs,150);
  for(const type of ["tap_ignored","flip_result"])
    assert.equal(page.qa.events().filter(e=>e.event===type).length,1000);
});

test("Mock TADS: next flip and background cancel, confirmation starts cooldown",async()=>{
  const page=launch(false);
  assert.equal(page.qa,undefined);
  assert.equal(page.scripts.length,1);
  await page.flip();
  await page.flip();
  assert.equal(page.pending(),1);
  await page.flip();
  assert.equal(page.pending(),0);
  await page.flip();
  page.hide();
  assert.equal(page.pending(),0);
  await page.flip();
  await page.flip();
  await page.advance(1500);
  assert.equal(page.shows(),1);
  await page.advance(179699);
  await page.flip();
  await page.flip();
  assert.equal(page.pending(),0);
  await page.flip();
  await page.flip();
  await page.advance(1500);
  assert.equal(page.shows(),2);
});

test("Failed storage write preserves in-session cooldown",async()=>{
  const page=launch(false,true);
  await page.flip();
  await page.flip();
  await page.advance(1500);
  assert.equal(page.shows(),1);
  await page.flip();
  await page.flip();
  assert.equal(page.pending(),0);
});

import {summarize} from "./panel.mjs";
test("D7 uses mature participants and counts zero sessions in the funnel",()=>{
  const session=(date,n)=>({version:14,variant:"qa",platform:"browser",source:"browser",
    openedUTC:date,elapsedMs:15000,completed:n,firstResultMs:n?10000:null,
    days:n?{[date]:n}:{},ignored:0,interrupted:0,gaps:0,gapMs:0});
  const a="2025-01-01",b="2025-01-08";
  const groups=[[session(a,0),session(b,999),session(b,1)],[session(a,12)],[session(b,100)]];
  const r=summarize(groups,b);
  assert.equal(r.d7,.5);
  assert.equal(r.fastRate,.8);
  assert.equal(r.participantDays["1000+"],1);
  assert.equal(summarize(groups,"2025-01-07").d7,null);
});

test("Interrupted flight settles once and releases the next flip",async()=>{
  const page=launch(true,false,"interrupt");
  await page.flip();
  await page.flip();
  assert.equal(page.qa.report().interrupted,2);
  assert.equal(page.completed(),2);
  assert.equal(page.qa.state().busy,false);
  assert.equal(page.draws(),2);
});

for(const mode of ["offline","initError","first","noFill"]){
  test("100 results with TADS scenario "+mode,async()=>{
    const page=launch(false,false,mode);
    for(let i=0;i<100;i++){
      await page.flip();
      if(page.pending()) await page.advance(1500);
    }
    assert.equal(page.completed(),100);
    assert.equal(page.shows(),mode==="noFill"?50:0);
  });
}

test("UTC cutoff excludes a fast result just after midnight",async()=>{
  const page=launch(true);
  await page.advance(86400000-1000000-50);
  await page.flip();
  const r=page.qa.report();
  assert.equal(r.days["1970-01-02"],1);
  // A separate navigation ending the same day, opened 50 ms before midnight.
  const groups=[[{...r,firstResultMs:150,elapsedMs:150}]];
  const before=summarize(groups,"1970-01-01");
  assert.equal(before.fast,0);
  assert.equal(before.empty,1);
  const after=summarize(groups,"1970-01-02");
  assert.equal(after.fast,1);
  assert.equal(after.empty,0);
});

test("R1: third flip, daily cap, guarantee, no duplicates",()=>{
  const give=runInNewContext("("+app.slice(app.indexOf("function progress("),app.indexOf("function randomReward"))+")");
  const a={unlocked:["gold"],step:0};
  const flips=(day,n)=>{for(let i=0;i<n;i++)give(a,day,()=>.9);};
  flips("a",2);
  assert.equal(a.unlocked.length,1);
  flips("a",1);
  assert.equal(a.step,2);
  assert.deepEqual(a.unlocked,["gold","cat"]);
  flips("a",1000);
  assert.equal(a.step,11);
  flips("b",12);flips("c",12);flips("d",2);
  assert.equal(a.step,43);
  flips("d",1000);
  assert.deepEqual(a.unlocked,["gold","cat","goose"]);
  assert.equal(a.step,0);
  const b={unlocked:["gold"],step:0};
  for(let i=0;i<3;i++)give(b,"a",()=>0);
  assert.deepEqual(b.unlocked,["gold","goose","cat"]);
});

test("R1 gallery: third flip unlocks a coin, reload preserves selection, no TADS",async()=>{
  const page=launch(true,false,"pilot");
  assert.deepEqual(page.scripts,[]);
  assert.equal(page.node("#meter").max,4);
  for(let i=0;i<3;i++) await page.flip();
  page.click("#album");
  assert.equal(page.node("#meter").value,2);
  assert.equal(page.node("#meter").max,45);
  assert.match(page.node("#daily").textContent,/6\/15/);
  const buttons=page.node("#choices").items;
  assert.equal(buttons.length,3);
  buttons.find(b=>b.innerHTML.includes("Выбрать")).onclick();
  const selected=page.node("#coin").dataset.skin;
  assert.match(selected,/^(cat|goose)$/);
  const next=launch(true,false,"pilot",page.storage);
  assert.equal(next.node("#coin").dataset.skin,selected);
  assert.equal(next.node("#meter").value,2);
});

for(const mode of ["offline","initError","first","noFill"]){
  test("1000 results under mock TADS scenario "+mode,async()=>{
    const page=launch(false,false,mode);
    for(let i=0;i<1000;i++){
      await page.flip();
      if(page.pending()) await page.advance(1500);
    }
    assert.equal(page.completed(),1000);
    assert.equal(page.shows(),mode==="noFill"?500:0);
    assert.equal(page.pending(),0);
  });
}
test("pagehide cancels pending mock ad, result remains counted",async()=>{
  const page=launch(false);
  await page.flip();await page.flip();
  assert.equal(page.pending(),1);
  page.leave();assert.equal(page.pending(),0);assert.equal(page.shows(),0);
  assert.equal(page.completed(),2);
});
