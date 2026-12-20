import test from "node:test";
import assert from "node:assert/strict";
import {snapshotFromAlbum,normalizeR1} from "./r1-sync-model.mjs";
import {syncR1CloudPrototype} from "./r1-cloud-model.mjs";
const base=(coin="gold",writer="a",accountId=101)=>snapshotFromAlbum(accountId,{selected:coin,unlocked:coin==="gold"?["gold"]:["gold",coin],day:coin==="gold"?"":"2026-12-20",used:coin==="gold"?0:3,step:coin==="gold"?0:2},writer);
const fake=(map=new Map())=>{
  const writes=[];
  return {map,writes,api:{
    getKeys(cb){queueMicrotask(()=>cb(null,[...map.keys()]));},
    getItems(keys,cb){queueMicrotask(()=>cb(null,Object.fromEntries(keys.map(k=>[k,map.get(k)??""]))));},
    setItem(key,value,cb){writes.push([key,value]);map.set(key,value);queueMicrotask(()=>cb(null,true));}
  }};
};
const session=snapshot=>{let state=snapshot,epoch=1,applied=0;return {getContext:()=>({epoch,snapshot:state}),applySnapshot:x=>{state=x;applied++},switchTo:x=>{state=x;epoch++},state:()=>state,applied:()=>applied};};
const run=(cloud,s,writer="a",options={})=>syncR1CloudPrototype({cloud,getContext:s.getContext,applySnapshot:s.applySnapshot,writer,...options});
test("concurrent devices using separate keys retain both coin rights without CAS",async()=>{
  const f=fake(),a=session(base("goose")),b=session(base("cat","b"));
  let results=await Promise.all([run(f.api,a),run(f.api,b,"b")]);
  assert.deepEqual(results.map(x=>x.status),["synced","synced"]);
  assert.equal(f.map.get("cf_r1qa_open_goose"),"1");assert.equal(f.map.get("cf_r1qa_open_cat"),"1");
  assert.ok(f.map.has("cf_r1qa_writer_a")&&f.map.has("cf_r1qa_writer_b"));
  await run(f.api,a);await run(f.api,b,"b");
  assert.deepEqual(a.state(),b.state());assert.deepEqual(a.state().unlocked,["gold","goose","cat"]);
  assert.equal(a.state().used,3);assert.equal(a.state().step,0);
  const count=f.writes.length;await run(f.api,a);assert.equal(f.writes.length,count);
});
test("a partial write with only one immutable right is restored on another device",async()=>{
  const f=fake(),a=session(base("goose"));
  const fail={...f.api,setItem(k,v,cb){if(k.startsWith("cf_r1qa_writer_"))cb("offline");else f.api.setItem(k,v,cb);}};
  assert.equal((await run(fail,a)).status,"unavailable");assert.equal(a.applied(),0);
  const b=session(base("gold","b"));
  assert.equal((await run(f.api,b,"b")).status,"synced");
  assert.deepEqual(b.state().unlocked,["gold","goose"]);assert.equal(b.state().step,0);
});
test("invalid foreign snapshot/cloud marker or guest prevents writes",async()=>{
  for(const data of [new Map([["cf_r1qa_writer_b",JSON.stringify(base("cat","b",202))]]),new Map([["cf_r1qa_open_cat","0"]])]){
    const f=fake(data),a=session(base("goose"));
    assert.equal((await run(f.api,a)).status,"invalid-remote");assert.equal(f.writes.length,0);assert.equal(a.applied(),0);
  }
  const f=fake();assert.equal((await run(f.api,session({...base(),accountId:"local"}))).status,"inactive");assert.equal(f.writes.length,0);
});
test("account switch before delayed getItems response never applies or writes",async()=>{
  const f=fake(new Map([["cf_r1qa_open_cat","1"]])),a=session(base("goose"));
  let respond,started;const ready=new Promise(r=>started=r);
  const delayed={...f.api,getItems(keys,cb){respond=()=>cb(null,Object.fromEntries(keys.map(k=>[k,f.map.get(k)])));started();}};
  const pending=run(delayed,a);await ready;a.switchTo(base("gold","a",202));respond();
  assert.equal((await pending).status,"cancelled");assert.equal(f.writes.length,0);assert.equal(a.applied(),0);
});
test("callback timeout does not erase local progress; writer budget still allows immutable rights",async()=>{
  const a=session(base("goose"));
  assert.equal((await run({getKeys(){},getItems(){},setItem(){}},a,"a",{timeoutMs:5})).status,"unavailable");
  assert.equal(a.applied(),0);
  const existing=new Map(Array.from({length:32},(_,i)=>["cf_r1qa_writer_w"+i,JSON.stringify(base("gold","w"+i))]));
  const f=fake(existing);assert.equal((await run(f.api,a)).status,"writer-limit");
  assert.equal(f.map.has("cf_r1qa_writer_a"),false);assert.equal(f.map.get("cf_r1qa_open_goose"),"1");
  assert.ok(a.state().unlocked.includes("goose"));
});
test("different writers preserve UTC/pity conservatively; an unrelated key is never read or written",async()=>{
  const remote=normalizeR1({...base("goose","b"),day:"2026-12-21",used:1,step:44});
  const f=fake(new Map([["cf_r1qa_writer_b",JSON.stringify(remote)],["unrelated","untouched"]]));
  const a=session(normalizeR1({...base("goose"),used:12,step:30}));
  assert.equal((await run(f.api,a)).status,"synced");
  assert.equal(a.state().day,"2026-12-21");assert.equal(a.state().used,1);assert.equal(a.state().step,44);
  assert.equal(f.map.get("unrelated"),"untouched");
});
