import test from "node:test";
import assert from "node:assert/strict";
import {reconcile} from "./ads-audit.mjs";
const a="2025-01-01",b="2025-01-02";
const row=(utc=a,changes={})=>({utc,sdkRequests:10,sdkConfirmations:8,tadsRequests:10,tadsViews:8,tadsFillRate:.9,revenueMicros:16000,...changes});
const input=(days=[row()],changes={})=>({from:a,through:b,version:"v14",mode:"tads",placement:"example",currency:"USDT",days,...changes});
test("same full UTC window: missing day is null and prevents period totals",()=>{
  const r=reconcile(input());assert.equal(r.rows[0].eCPM,2);assert.equal(r.rows[0].viewsPerRequest,.8);
  assert.equal(r.rows[0].tadsFillRate,.9);assert.equal(r.rows[1].tadsViews,null);
  assert.equal(r.totals.tadsViews,null);assert.equal(r.totals.eCPM,null);
  assert.deepEqual(r.coverage.tadsViews,{known:1,expected:2});
});
test("known zeros stay zero; undefined ratios null",()=>{
  const zero=row(a,{sdkRequests:0,sdkConfirmations:0,tadsRequests:0,tadsViews:0,tadsFillRate:null,revenueMicros:0});
  const r=reconcile(input([zero],{through:a,mode:"control",placement:"none"}));
  assert.equal(r.totals.revenueMicros,0);assert.equal(r.totals.eCPM,null);assert.equal(r.totals.sdkConfirmationRate,null);
  assert.equal(r.flaggedDays,0);
});
test("weighted aggregate uses full same-day counts, not average eCPM",()=>{
  const r=reconcile(input([row(),row(b,{sdkRequests:2,sdkConfirmations:1,tadsRequests:2,tadsViews:1,revenueMicros:2000})]));
  assert.equal(r.totals.eCPM,2);assert.equal(r.totals.tadsViews,9);assert.equal(r.totals.viewsPerRequest,.75);
  assert.equal(r.totals.tadsFillRate,null);
});
test("mismatches remain visible, do not turn SDK counts into revenue",()=>{
  const r=reconcile(input([row(a,{sdkConfirmations:12,tadsViews:0,revenueMicros:1000})],{through:a}));
  assert.deepEqual(r.rows[0].flags,["sdk_confirmations_exceed_requests","sdk_vs_tads_mismatch","revenue_without_views"]);
  assert.equal(r.rows[0].eCPM,null);assert.equal(r.flaggedDays,1);
});
test("control rejects activation semantics and flags nonzero observations",()=>{
  assert.throws(()=>reconcile(input([row()],{mode:"control"})),/placement/);
  assert.ok(reconcile(input([row()],{mode:"control",placement:"none"})).rows[0].flags.includes("control_nonzero"));
});
test("duplicates, invalid rows, days outside window, today and overflow fail",()=>{
  assert.throws(()=>reconcile(input([row(),row()])),/Duplicate/);
  assert.throws(()=>reconcile(input([row("2025-01-03")])),/out-of-window/);
  assert.throws(()=>reconcile(input([row(a,{tadsViews:-1})])),/Invalid/);
  assert.throws(()=>reconcile(input([row(a,{tadsFillRate:1.1})])),/Invalid/);
  assert.throws(()=>reconcile(input([],{through:new Date().toISOString().slice(0,10)})),/completed/);
  assert.throws(()=>reconcile(input([row(a,{revenueMicros:Number.MAX_SAFE_INTEGER}),row(b,{revenueMicros:1})])),/overflow/);
});
