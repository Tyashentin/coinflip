import test from "node:test";
import assert from "node:assert/strict";
import {reviewR1,wilson95} from "./r1-pilot-review.mjs";
const builds={pilot:"r1-aaaaaaaaaaaa",control:"r1-bbbbbbbbbbbb"};
const date="2026-12-01",seventh="2026-12-08";
const input=participants=>({from:date,through:"2026-12-09",asOfUTC:"2026-12-10",builds,participants});
const rpt=(arm,d=date,coin="gold",n=1,ms=500)=>({version:17,variant:arm==="pilot"?"r1-qa":"r1-control-qa",build:builds[arm],platform:"browser",source:"browser",openedUTC:d,elapsedMs:15000,firstResultMs:n?ms:null,completed:n,days:n?{[d]:n}:{},coinDays:n?{[d]:{gold:coin==="gold"?n:0,goose:coin==="goose"?n:0,cat:coin==="cat"?n:0}}:{},ignored:0,interrupted:0,gaps:0,gapMs:0});
const p=(arm,reports,coverageThrough="2026-12-09")=>({arm,enrolledUTC:date,coverageThrough,reports});
test("empty intake has no fabricated rates, revenue, or decision",()=>{
  const r=reviewR1(input([]));assert.equal(r.groups.pilot.fastFirstResult,null);assert.equal(r.groups.control.observedD7,null);assert.equal(r.d7Difference,null);assert.equal(r.groups.pilot.revenue,null);assert.equal(r.decision,"not-evaluated");
});
test("paired review counts zeros, mature attested D7, repeat coin use and differences",()=>{
  const r=reviewR1(input([p("pilot",[rpt("pilot",date,"goose",1),rpt("pilot",seventh,"goose",2)]),
    p("control",[rpt("control",date,"gold",0),rpt("control","2026-12-02","gold",1,12000)]),
    p("pilot",[rpt("pilot",date,"cat")],null)]));
  assert.equal(r.groups.pilot.fastFirstResult.rate,1);assert.equal(r.groups.control.emptySessions,1);
  assert.equal(r.groups.control.fastFirstResult.rate,0);assert.equal(r.groups.pilot.observedD7.rate,1);
  assert.equal(r.groups.pilot.coverageMissing,1);assert.equal(r.groups.control.observedD7.rate,0);
  assert.equal(r.groups.pilot.repeatNonGold.rate,.5);assert.equal(r.d7Difference.delta,1);assert.equal(r.decision,"not-evaluated");
});
test("mixed arm, old version, duplicate export, invalid coin count and control meme are rejected",()=>{
  for(const reports of [[rpt("control")],[{...rpt("pilot"),version:16}],[rpt("pilot"),rpt("pilot")],
    [{...rpt("pilot"),coinDays:{[date]:{gold:2,goose:0,cat:0}}}],[{...rpt("pilot"),build:builds.control}]])
    assert.throws(()=>reviewR1(input([p("pilot",reports)])),/Participant 1/);
  assert.throws(()=>reviewR1(input([p("control",[rpt("control",date,"cat")])])),/Invalid daily/);
});
test("incomplete cohort coverage is excluded, and current UTC day cannot be evaluated",()=>{
  const late={arm:"pilot",enrolledUTC:"2026-12-06",coverageThrough:"2026-12-09",reports:[]};
  const r=reviewR1(input([p("pilot",[],"2026-12-07"),late]));
  assert.equal(r.groups.pilot.mature,0);assert.equal(r.groups.pilot.coverageMissing,1);
  assert.throws(()=>reviewR1({...input([]),through:"2026-12-10"}),/completed UTC/);
});
test("Wilson intervals handle zero samples and extrema",()=>{
  assert.equal(wilson95(0,0),null);assert.equal(wilson95(0,1).lower,0);assert.equal(wilson95(1,1).upper,1);
  assert.throws(()=>wilson95(2,1));
});
