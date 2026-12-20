const test = require("node:test");
const assert = require("node:assert/strict");
const create = require("../collection.js");
const m=create(), day="2026-12-01", miss=()=>.9999;
function many(n,s=m.normalize(null,day),model=m,rng=miss){
  for(let i=0;i<n;i++) s=model.advance(s,day,rng);
  return s;
}
test("day cap, fixed rewards, no resets of lifetime counters",()=>{
  const first=many(2);
  assert.deepEqual(first.ids,["gold","copper"]);
  const third=many(1,first);
  assert.equal(third.total,6);
  assert.equal(third.ids.length,3);
  const capped=many(1000);
  assert.deepEqual(capped,m.normalize(many(12),day));
  assert.equal(capped.total,15);
  assert.ok(capped.ids.includes("silver"));
  const next=m.advance(capped,"2026-12-03",miss);
  assert.equal(next.daily,1);
  assert.equal(next.total,16);
  assert.equal(next.hero,16);
});
test("first meme on attempt 4, guaranteed next at 45 misses",()=>{
  let s=many(3);
  assert.equal(s.meme,2);
  s=many(1,{...s,meme:43});
  assert.equal(s.meme,44);
  assert.equal(many(1,s).ids.length,s.ids.length+1);
});
test("chance boundaries use separate draws",()=>{
  const s=many(3);
  for(const [val,newCount] of [[0,2],[.0045,1],[.02999,1],[.03,0]]){
    const next=many(1,s,m,()=>val);
    assert.equal(next.ids.length-s.ids.length,newCount);
  }
});
test("guaranteed selection survives reload and remaining chances are retained",()=>{
  const s=many(1,{...many(2),hero:179});
  assert.equal(s.pending,true);
  assert.equal(s.queued,3);
  const restored=m.normalize(JSON.parse(JSON.stringify(s)),day);
  assert.deepEqual(m.choose(restored,"goose",day,miss),restored);
  const chosen=m.choose(restored,"sakura",day,miss);
  assert.equal(chosen.hero,3);
  assert.equal(chosen.pending,false);
  assert.ok(chosen.ids.includes("sakura"));
  assert.deepEqual(m.choose(chosen,"cherry",day,miss),chosen);
});
test("no duplicates, no further draws after completion",()=>{
  const first=many(12,undefined,m,()=>0);
  assert.equal(first.ids.length,18);
  assert.equal(new Set(first.ids).size,18);
  assert.equal(m.advance(first,"2026-12-05",()=>assert.fail()).total,15);
});
test("pilot limits the catalog and migrates metals",()=>{
  const p=create(true), s=many(12,p.normalize(null,day),p,()=>0);
  assert.deepEqual(s.ids.sort(),["cat","gold","goose"]);
  assert.equal(m.normalize(s,day).ids.includes("copper"),true);
});
test("cloud merge keeps ownership, avoids reusing stale pity, and validates selection",()=>{
  const a={...many(3),hero:179,selected:"unknown"};
  const b={...a,ids:[...a.ids,"cherry"],hero:2};
  const c=m.merge(a,b,day);
  assert.equal(c.hero,2);
  assert.equal(c.selected,"gold");
  assert.ok(c.ids.includes("cherry"));
  assert.deepEqual(m.normalize({},day).ids,["gold"]);
});
