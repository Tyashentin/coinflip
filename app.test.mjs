// Run with node --test app.test.mjs. No browser, network or live ad SDK.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const boot = read("index.html").match(/<script>([\s\S]*?)<\/script>/)[1];
const app = read("app.js");

function launch(qa, failWrite=false){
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
  const storage=new Map([["coinflip.visited","1"]]);
  const context={
    document, URLSearchParams, location:{protocol:"https:",search:qa?"?qa=1":""},
    navigator:{language:"ru"}, performance:{timeOrigin:1000000,now:()=>time-1000000},
    Date:class extends Date {static now(){return time;}}, matchMedia:()=>({matches:true}),
    crypto:{getRandomValues(bytes){bytes[0]=draws++;return bytes;}},
    addEventListener(key,fn){handlers[key]=fn;},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(k,v)=>{if(failWrite && k==="coinflip.lastAd") throw Error();storage.set(k,v);}},
    setTimeout(fn,ms){timers.set(fn,ms);return fn;},
    clearTimeout(fn){timers.delete(fn);}
  };
  context.window=context;
  if(!qa){
    context.Telegram={WebApp:{platform:"ios",initData:"mock",initDataUnsafe:{},ready(){},expand(){}}};
    context.tads={ads:{async init(options){
      callbacks=options;
      return {showAd(){shows++;callbacks.onShowReward();}};
    }}};
  }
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
  return {flip,advance,scripts,qa:context.__coinflipQA,draws:()=>draws,
    shows:()=>shows, pending:()=>timers.size,
    hide(){document.hidden=true;handlers.visibilitychange();document.hidden=false;}};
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
  const session=(date,n)=>({version:14,variant:"qa",openedUTC:date,completed:n,
    firstResultMs:n?10000:null,days:n?{[date]:n}:{}});
  const a="2025-01-01",b="2025-01-08";
  const groups=[[session(a,0),session(b,999),session(b,1)],[session(a,12)],[session(b,100)]];
  const r=summarize(groups,b);
  assert.equal(r.d7,.5);
  assert.equal(r.fastRate,.8);
  assert.equal(r.participantDays["1000+"],1);
  assert.equal(summarize(groups,"2025-01-07").d7,null);
});
