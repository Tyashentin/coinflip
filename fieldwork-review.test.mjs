import test from "node:test";
import assert from "node:assert/strict";
import {deviceTemplate,reviewDevices,designTemplate,reviewDesign,COINS} from "./fieldwork-review.mjs";
function fullDevice(){
  const t=deviceTemplate();t.build="Example-QA";t.rollback="Restore verified previous pair";
  for(const d of t.devices){
    Object.assign(d,{build:t.build,device:"test hardware",os:"test OS",telegram:"test client",utc:"2025-01-01"});
    for(const p of Object.values(d.paths))Object.assign(p,{status:"pass",firstResultMs:1800,launchMs:800});
    for(const k of Object.keys(d.scenarios))d.scenarios[k]="pass";
  }
  return t;
}
function fullDesign(){
  const t=designTemplate();t.waitedSafetyReviewed=true;
  for(const k of COINS)t.rights[k]={image:"synthetic image evidence",sound:"synthetic sound evidence",approved:true};
  for(let i=0;i<8;i++){
    const results=Object.fromEntries(COINS.map(k=>[k,{yesRead:true,noRead:k!=="raccoon",soundDisabled:false,flips:5,preview:false}]));
    t.participants.push({code:"p0"+i,language:i<4?"ru":"en",order:[...COINS],choice:i<5?"goose":"cat",results});
  }
  return t;
}
test("empty field templates correctly report no evidence",()=>{
  const d=reviewDevices(deviceTemplate());assert.equal(d.passedPaths,0);assert.equal(d.passedScenarios,0);assert.equal(d.complete,false);
  const s=reviewDesign(designTemplate());assert.equal(s.participants,0);assert.equal(s.recommended,null);assert.equal(s.missingRights.length,6);
});
test("synthetic device acceptance needs every path, matching build, times and rollback",()=>{
  const t=fullDevice();assert.equal(reviewDevices(t).complete,true);
  t.devices[0].paths.startapp.status="chat_only";assert.equal(reviewDevices(t).passedPaths,17);
  assert.equal(reviewDevices(t).complete,false);
  t.devices[1].build="different";assert.equal(reviewDevices(t).passedPaths,11);
  t.devices[2].paths.start.firstResultMs=null;assert.throws(()=>reviewDevices(t),/measured times/);
});
test("unsupported haptics permitted, but missing sound or share is not",()=>{
  const t=fullDevice();t.devices[2].scenarios.haptics="not_supported";assert.equal(reviewDevices(t).complete,true);
  t.devices[2].scenarios.shareCancel="blocked";assert.equal(reviewDevices(t).complete,false);
  t.devices[2].scenarios.missingMp3="not_supported";assert.throws(()=>reviewDevices(t),/scenario/);
});
test("synthetic 8 mixed-language comparisons rank by repeat choice, then readability",()=>{
  const t=fullDesign();const r=reviewDesign(t);assert.deepEqual(r.recommended,["goose","cat"]);assert.equal(r.complete,true);
  t.participants[7].choice="raccoon";t.participants[6].choice="raccoon";
  assert.deepEqual(reviewDesign(t).recommended,["goose","raccoon"]);
});
test("no automatic choice on unresolved tie, missing rights or single language",()=>{
  const t=fullDesign();t.rights.cat.approved=false;assert.equal(reviewDesign(t).recommended,null);
  t.rights.cat.approved=true;t.participants.forEach(p=>p.language="ru");assert.equal(reviewDesign(t).recommended,null);
  t.participants.forEach((p,i)=>{p.language=i<4?"ru":"en";p.choice=i<6?"goose":i===6?"cat":"capybara"});
  assert.ok(reviewDesign(t).blockers.includes("tie_for_second"));assert.equal(reviewDesign(t).recommended,null);
});
test("invalid sample cannot be silently used",()=>{
  const t=fullDesign();t.participants[1].code=t.participants[0].code;assert.throws(()=>reviewDesign(t),/duplicated/);
  t.participants[1].code="p99";t.participants[1].results.cat.flips=4;assert.throws(()=>reviewDesign(t),/five-flip/);
});
