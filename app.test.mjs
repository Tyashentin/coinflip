// Run with node --test app.test.mjs. No browser, network or live ad SDK.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const boot = read("index.html").match(/<script>([\s\S]*?)<\/script>/)[1];
const app = read("app.js");

function launch(qa){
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
    navigator:{language:"ru"}, performance:{now:()=>time-1000000},
    Date:{now:()=>time}, matchMedia:()=>({matches:true}),
    crypto:{getRandomValues(bytes){bytes[0]=draws++;return bytes;}},
    addEventListener(key,fn){handlers[key]=fn;},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(k,v)=>storage.set(k,v)},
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
  for(let i=0;i<1000;i++) await page.flip();
  assert.deepEqual(page.scripts,[]);
  assert.equal(page.draws(),1000);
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
