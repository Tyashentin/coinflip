// Offline R0 acceptance input checker. No network, accounts or personal identifiers.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
export const PLATFORMS=["ios","android","desktop"];
export const PATHS=["profile","menu","startapp","start","help","flip"];
export const SCENARIOS=["ru","en","coinTap","buttonTap","mute","haptics","reducedMotion","backgroundRecovery","slowNetwork","missingMp3","shareCancel"];
export const COINS=["gold","goose","cat","waited","raccoon","capybara"];
const fail=m=>{throw Error(m)};
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const note=v=>typeof v==="string"&&v.trim().length>0&&v.length<=250;
const ms=n=>Number.isSafeInteger(n)&&n>=0;
const utc=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
export function deviceTemplate(){
  return {build:null,rollback:null,devices:PLATFORMS.map(platform=>({platform,device:null,os:null,telegram:null,utc:null,build:null,
    paths:Object.fromEntries(PATHS.map(k=>[k,{status:null,firstResultMs:null,launchMs:null}])),
    scenarios:Object.fromEntries(SCENARIOS.map(k=>[k,null]))}))};
}
export function reviewDevices(data){
  if(!exact(data,["build","rollback","devices"])||!Array.isArray(data.devices)||data.devices.length!==3||
    !(data.build===null||note(data.build))||!(data.rollback===null||note(data.rollback)))fail("Invalid device file");
  const seen=new Set(),report=[];
  let passedPaths=0,passedScenarios=0;
  for(const d of data.devices){
    if(!exact(d,["platform","device","os","telegram","utc","build","paths","scenarios"])||
      !PLATFORMS.includes(d.platform)||seen.has(d.platform)||!exact(d.paths,PATHS)||!exact(d.scenarios,SCENARIOS)||
      !["device","os","telegram","build"].every(k=>d[k]===null||note(d[k]))||!(d.utc===null||utc(d.utc)))fail("Invalid or duplicated platform");
    seen.add(d.platform);
    const metadata=!!(d.device&&d.os&&d.telegram&&d.utc&&d.build&&d.build===data.build);
    let paths=0,scenarios=0;
    const blockedPaths=[],blockedScenarios=[];
    for(const k of PATHS){
      const p=d.paths[k];
      if(!exact(p,["status","firstResultMs","launchMs"])||![null,"pass","fail","chat_only","blocked"].includes(p.status)||
        ![p.firstResultMs,p.launchMs].every(n=>n===null||ms(n)))fail("Invalid path result");
      if(p.status==="pass"&&(!ms(p.firstResultMs)||!ms(p.launchMs)))fail("Passing path requires two measured times");
      if(p.status==="pass"&&metadata)paths++;else blockedPaths.push(k);
    }
    for(const k of SCENARIOS){
      const status=d.scenarios[k];
      if(![null,"pass","fail","blocked",...(k==="haptics"?["not_supported"]:[])].includes(status))fail("Invalid scenario status");
      if(metadata&&(status==="pass"||status==="not_supported"))scenarios++;else blockedScenarios.push(k);
    }
    passedPaths+=paths;passedScenarios+=scenarios;
    report.push({platform:d.platform,metadata,paths,scenarios,blockedPaths,blockedScenarios});
  }
  return {complete:!!(data.build&&data.rollback&&passedPaths===18&&passedScenarios===33),
    passedPaths,requiredPaths:18,passedScenarios,requiredScenarios:33,platforms:report,
    rollbackRecorded:!!data.rollback};
}
export function designTemplate(){
  return {rights:Object.fromEntries(COINS.map(k=>[k,{image:null,sound:null,approved:false}])),
    waitedSafetyReviewed:false,participants:[]};
}
export function reviewDesign(data){
  if(!exact(data,["rights","waitedSafetyReviewed","participants"])||!exact(data.rights,COINS)||
    typeof data.waitedSafetyReviewed!=="boolean"||!Array.isArray(data.participants)||data.participants.length>12)fail("Invalid design file");
  const missingRights=[];
  for(const k of COINS){
    const r=data.rights[k];
    if(!exact(r,["image","sound","approved"])||typeof r.approved!=="boolean"||
      ![r.image,r.sound].every(v=>v===null||note(v)))fail("Invalid asset evidence");
    if(!(r.image&&r.sound&&r.approved))missingRights.push(k);
  }
  const counts=Object.fromEntries(COINS.map(k=>[k,{coin:k,choices:0,bothRead:0,soundDisabled:0,previews:0}]));
  const codes=new Set(),languages={ru:0,en:0};
  for(const p of data.participants){
    if(!exact(p,["code","language","order","choice","results"])||typeof p.code!=="string"||!/^p\d{2,3}$/.test(p.code)||
      codes.has(p.code)||!Object.hasOwn(languages,p.language)||!Array.isArray(p.order)||p.order.length!==6||
      new Set(p.order).size!==6||p.order.some(k=>!COINS.includes(k))||
      ![...COINS,null].includes(p.choice)||!exact(p.results,COINS)) fail("Invalid or duplicated participant");
    codes.add(p.code);languages[p.language]++;
    for(const k of COINS){
      const r=p.results[k];
      if(!exact(r,["yesRead","noRead","soundDisabled","flips","preview"])||
        !["yesRead","noRead","soundDisabled","preview"].every(f=>typeof r[f]==="boolean")||r.flips!==5)
        fail("Each participant requires six complete five-flip comparisons");
      if(r.yesRead&&r.noRead)counts[k].bothRead++;
      if(r.soundDisabled)counts[k].soundDisabled++;
      if(r.preview)counts[k].previews++;
    }
    if(p.choice!==null)counts[p.choice].choices++;
  }
  const rank=Object.values(counts).filter(c=>c.coin!=="gold").sort((a,b)=>b.choices-a.choices||b.bothRead-a.bothRead||a.coin.localeCompare(b.coin));
  const blockers=[];
  if(data.participants.length<8||!languages.ru||!languages.en)blockers.push("require_8_to_12_both_languages");
  if(missingRights.length)blockers.push("unverified_asset_rights");
  if(!data.waitedSafetyReviewed)blockers.push("waited_visual_review");
  if(rank[1].choices===rank[2].choices&&rank[1].bothRead===rank[2].bothRead)blockers.push("tie_for_second");
  return {participants:data.participants.length,languages,missingRights,blockers,
    ranking:rank,gold:counts.gold,recommended:blockers.length?null:rank.slice(0,2).map(x=>x.coin),complete:blockers.length===0};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [command,file,...rest]=process.argv.slice(2);
    if(rest.length||!["devices","design","device-template","design-template"].includes(command))fail("Usage: node fieldwork-review.mjs devices|design <json> OR device-template|design-template");
    if(command.endsWith("-template"))console.log(JSON.stringify(command==="device-template"?deviceTemplate():designTemplate(),null,2));
    else{
      if(!file)fail("Missing input");
      let data;try{data=JSON.parse(readFileSync(file,"utf8"))}catch{fail("Unreadable JSON");}
      console.log(JSON.stringify(command==="devices"?reviewDevices(data):reviewDesign(data),null,2));
    }
  }catch(e){console.error("Fieldwork: "+e.message);process.exitCode=1;}
}
