import test from "node:test";
import assert from "node:assert/strict";
import {normalizeR1, snapshotFromAlbum, albumFromSnapshot, chooseR1, mergeR1,
  createMemoryR1Store, synchronizeR1} from "./r1-sync-model.mjs";

const day1 = "2026-12-19", day2 = "2026-12-20";
const initial = (accountId = 101, writer = "a") => snapshotFromAlbum(accountId,
  {selected:"gold",unlocked:["gold"],day:"",used:0,step:0},writer);
const got = (coin, {accountId=101, writer="a", day=day1, used=3, step=2, selected=coin}={}) =>
  snapshotFromAlbum(accountId,{selected,unlocked:["gold",coin],day,used,step},writer);
const progress = (a, fields) => normalizeR1({...a,...fields});
const session = snapshot => {
  let epoch=1, applied=0, active=snapshot;
  return {
    getContext:()=>({epoch,snapshot:active}),
    applySnapshot(next){active=next;applied++;},
    change(next){epoch++;active=next;},
    update(next){active=next;},
    state:()=>active,
    applied:()=>applied
  };
};
const sync = (store,s,options={}) => synchronizeR1({store,getContext:s.getContext,applySnapshot:s.applySnapshot,...options});
const deferred = () => {let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};

test("merge preserves both independently opened coins, never adds daily use or pity",()=>{
  const a=got("goose",{used:8,step:7});
  const b=got("cat",{writer:"b",used:12,step:11});
  const merged=mergeR1(a,b);
  assert.deepEqual(merged.unlocked,["gold","goose","cat"]);
  assert.equal(merged.used,12);assert.equal(merged.step,0);
  assert.equal(merged.selection.id,"cat");
  assert.deepEqual(mergeR1(b,a),merged);
  assert.deepEqual(albumFromSnapshot(merged),{selected:"cat",unlocked:["gold","goose","cat"],day:day1,used:12,step:0});
});
test("same stage takes maximum pity rather than sum, fresh day retains earlier unlocked progress",()=>{
  const a=got("goose",{used:12,step:44});
  const b=got("goose",{writer:"b",day:day2,used:1,step:10});
  const merged=mergeR1(a,b);
  assert.equal(merged.day,day2);assert.equal(merged.used,1);assert.equal(merged.step,44);
  const rolled=mergeR1(merged,a);
  assert.deepEqual(rolled,merged);
  const sameDay=mergeR1(a,got("goose",{writer:"b",used:4,step:3}));
  assert.equal(sameDay.used,12);assert.equal(sameDay.step,44);
});
test("older stage cannot advance newer guarantee or remove an opened coin",()=>{
  const older=progress(initial(),{day:day2,used:2,step:3});
  const newer=got("cat",{used:3,step:1});
  const merged=mergeR1(older,newer);
  assert.equal(merged.step,1);assert.equal(merged.used,2);assert.equal(merged.day,day2);
  assert.deepEqual(merged.unlocked,["gold","cat"]);
});
test("explicit choice wins by logical revision and stable writer; stale gold default cannot replace legacy choice",()=>{
  const a=got("goose",{writer:"a"});
  const b=initial(101,"z");
  assert.equal(mergeR1(a,b).selection.id,"goose");
  const gold=chooseR1(a,"gold","a");
  assert.equal(mergeR1(gold,got("goose",{writer:"z"})).selection.id,"gold");
  const a2=chooseR1(a,"gold","a"), b2=chooseR1(a,"goose","b");
  assert.deepEqual(mergeR1(a2,b2).selection,b2.selection);
  assert.deepEqual(mergeR1(b2,a2).selection,b2.selection);
  assert.throws(()=>chooseR1(a,"cat","a"),/Cannot select/);
});
test("merge is associative, commutative and idempotent on a matrix of distinct valid snapshots without mutation",()=>{
  const a=got("goose"),b=got("cat",{writer:"b"});
  const samples=[initial(),progress(initial(),{day:day1,step:2,used:2}),
    a,b,got("goose",{day:day2,used:12,step:44,writer:"b"}),
    chooseR1(a,"gold","a"),mergeR1(a,b),chooseR1(mergeR1(a,b),"goose","c")];
  const before=structuredClone(samples);
  for(const x of samples){
    assert.deepEqual(mergeR1(x,x),x);
    for(const y of samples){
      assert.deepEqual(mergeR1(x,y),mergeR1(y,x));
      for(const z of samples)assert.deepEqual(mergeR1(mergeR1(x,y),z),mergeR1(x,mergeR1(y,z)));
    }
  }
  assert.deepEqual(samples,before);
});
test("rejects guest, foreign account, unsupported IDs, impossible progress, bad dates and unknown formats",()=>{
  const a=got("goose");
  for(const bad of [
    {...a,accountId:"local"}, {...a,accountId:0}, {...a,format:2},
    {...a,unlocked:["gold","goose","goose"]}, {...a,unlocked:["gold",,]},
    {...a,unlocked:["gold","new-unknown"]}, {...a,day:"2026-02-30"},
    {...a,used:13},{...a,step:45},{...a,selection:{id:"cat",serial:1,writer:"a"}},
    {...a,selection:{id:"goose",serial:-1,writer:"a"}},
    {...initial(),day:"",step:1}, {...initial(),day:day1,used:3,step:4}
  ])assert.throws(()=>normalizeR1(bad),TypeError);
  assert.throws(()=>mergeR1(a,got("cat",{accountId:202})),/Different accounts/);
  assert.throws(()=>snapshotFromAlbum("local",albumFromSnapshot(a),"a"),/Invalid format\/account/);
});
test("fake store is isolated by account, rejects cross writes, and does not expose mutable records",async()=>{
  const store=createMemoryR1Store(),a=got("goose");
  assert.equal(await store.compareAndSet(101,0,a),true);
  assert.deepEqual(await store.read(202),{version:0,value:null});
  await assert.rejects(store.compareAndSet(202,0,a),/Different accounts/);
  const record=await store.read(101);
  record.value.unlocked.push("cat");
  assert.deepEqual((await store.read(101)).value,a);
  assert.equal(await store.compareAndSet(101,0,a),false);
});
test("two sessions sync sequentially, restore missing rights and avoid duplicate writes on repeat",async()=>{
  const store=createMemoryR1Store(),a=session(got("goose")),b=session(got("cat",{writer:"b"}));
  assert.equal((await sync(store,a)).status,"synced");
  assert.equal((await sync(store,b)).status,"synced");
  assert.deepEqual(b.state().unlocked,["gold","goose","cat"]);
  assert.equal((await sync(store,a)).status,"synced");
  assert.deepEqual(a.state(),b.state());
  assert.equal((await store.read(101)).version,2);
  assert.equal((await sync(store,b)).status,"synced");
  assert.equal((await store.read(101)).version,2);
});
test("conflicting simultaneous reads use CAS retry and eventually preserve both openings",async()=>{
  const memory=createMemoryR1Store(),gate=deferred();
  let reads=0;
  const store={...memory,async read(id){
    const record=await memory.read(id);
    if(++reads<=2){if(reads===2)gate.resolve();await gate.promise;}
    return record;
  }};
  const a=session(got("goose")),b=session(got("cat",{writer:"b"}));
  const results=await Promise.all([sync(store,a),sync(store,b)]);
  assert.ok(results.every(r=>r.status==="synced"));
  assert.ok(results.some(r=>r.attempts===2));
  assert.deepEqual((await memory.read(101)).value.unlocked,["gold","goose","cat"]);
  await sync(store,a);await sync(store,b);
  assert.deepEqual(a.state(),b.state());
});
test("retry cap preserves local rights when no CAS attempt succeeds",async()=>{
  const store={read:async()=>({version:0,value:null}),compareAndSet:async()=>false};
  const a=session(got("goose"));
  assert.deepEqual(await sync(store,a,{maxRetries:2}),{status:"conflict",attempts:2});
  assert.equal(a.applied(),0);assert.deepEqual(a.state().unlocked,["gold","goose"]);
});
test("failed reads, invalid remote data and unknown identity never issue a write",async()=>{
  let writes=0;
  const a=session(got("goose"));
  const badStore=read=>({read,compareAndSet:async()=>{writes++;return true;}});
  for(const [read,status] of [
    [async()=>{throw Error("offline");},"unavailable"],
    [async()=>({version:1,value:got("cat",{accountId:202})}),"invalid-remote"],
    [async()=>({version:1,value:null}),"invalid-remote"],
    [async()=>({version:1,value:{...got("cat"),format:2}}),"invalid-remote"]
  ])assert.equal((await sync(badStore(read),a)).status,status);
  const guest=session({...initial(),accountId:"local"});
  assert.equal((await sync(badStore(async()=>{throw Error("must not read");}),guest)).status,"inactive");
  assert.equal(writes,0);assert.equal(a.applied(),0);assert.equal(guest.applied(),0);
});
test("failed write or lost ack leaves local intact; retry reads committed remote and is idempotent",async()=>{
  const memory=createMemoryR1Store(),a=session(got("goose"));
  const offline={...memory,compareAndSet:async()=>{throw Error("offline");}};
  assert.equal((await sync(offline,a)).status,"unavailable");
  assert.equal(a.applied(),0);assert.equal((await memory.read(101)).version,0);
  const lostAck={...memory,async compareAndSet(...args){
    await memory.compareAndSet(...args);throw Error("lost ack");
  }};
  assert.equal((await sync(lostAck,a)).status,"unavailable");
  assert.equal(a.applied(),0);assert.equal((await memory.read(101)).version,1);
  assert.equal((await sync(memory,a)).status,"synced");
  assert.equal((await memory.read(101)).version,1);
  assert.deepEqual(a.state().unlocked,["gold","goose"]);
});
test("delayed read after account transition (including A -> B -> A) cannot write or apply",async()=>{
  const gate=deferred(),started=deferred();
  let writes=0;
  const a=session(got("goose"));
  const store={async read(){started.resolve();await gate.promise;return {version:1,value:got("cat")};},
    async compareAndSet(){writes++;return true;}};
  const pending=sync(store,a);
  await started.promise;
  a.change(initial(202));a.change(initial(101));
  gate.resolve();
  assert.equal((await pending).status,"cancelled");assert.equal(writes,0);
  assert.equal(a.applied(),0);assert.deepEqual(a.state().unlocked,["gold"]);
});
test("already-submitted delayed write only reaches captured account, never applies to a switched session",async()=>{
  const memory=createMemoryR1Store(),gate=deferred(),started=deferred();
  const a=session(got("goose"));
  const store={...memory,async compareAndSet(...args){started.resolve();await gate.promise;return memory.compareAndSet(...args);}};
  const pending=sync(store,a);
  await started.promise;a.change(initial(202));gate.resolve();
  assert.equal((await pending).status,"cancelled");assert.equal(a.applied(),0);
  assert.deepEqual((await memory.read(101)).value.unlocked,["gold","goose"]);
  assert.deepEqual(await memory.read(202),{version:0,value:null});
  assert.equal(a.state().accountId,202);
});
test("toss during delayed read is included, toss/choice during write stays local and schedules next sync",async()=>{
  const memory=createMemoryR1Store(),readGate=deferred(),readStarted=deferred(),a=session(initial());
  const readStore={...memory,async read(id){readStarted.resolve();await readGate.promise;return memory.read(id);}};
  const reading=sync(readStore,a);await readStarted.promise;a.update(got("goose"));readGate.resolve();
  assert.equal((await reading).status,"synced");
  assert.deepEqual((await memory.read(101)).value,a.state());
  a.update(progress(a.state(),{used:4,step:3}));
  const writeGate=deferred(),writeStarted=deferred();
  const writeStore={...memory,async compareAndSet(...args){writeStarted.resolve();await writeGate.promise;return memory.compareAndSet(...args);}};
  const writing=sync(writeStore,a);await writeStarted.promise;
  a.update(chooseR1(progress(a.state(),{used:5,step:4}),"gold","a"));writeGate.resolve();
  assert.equal((await writing).status,"pending");
  assert.equal(a.state().used,5);assert.equal(a.state().selection.id,"gold");
  assert.equal((await memory.read(101)).value.used,4);
  assert.equal((await sync(memory,a)).status,"synced");
  assert.deepEqual((await memory.read(101)).value,a.state());
});
test("documented counterexample: unconditional last-write-wins can lose a coin despite correct merge",()=>{
  const base=initial();
  const a=mergeR1(base,got("goose")),b=mergeR1(base,got("cat",{writer:"b"}));
  let unsafeRemote=base;
  // Both read base before either unconditional write: the second overwrites the first.
  unsafeRemote=a;unsafeRemote=b;
  assert.deepEqual(unsafeRemote.unlocked,["gold","cat"]);
  assert.deepEqual(mergeR1(a,b).unlocked,["gold","goose","cat"]);
  assert.notDeepEqual(unsafeRemote,mergeR1(a,b));
});
