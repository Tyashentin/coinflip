// Local, anonymous paired QA review. Never collects or sends data.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const fail=m=>{throw new Error(m);};
const day=x=>{
  if(typeof x!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(x))fail("Invalid UTC date");
  const d=new Date(x+"T00:00:00Z");
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==x)fail("Invalid UTC date");
  return d.getTime()/86400000;
};
const count=x=>Number.isSafeInteger(x)&&x>=0;
const arms=["pilot","control"],variants={pilot:"r1-qa",control:"r1-control-qa"};
const coins=["gold","goose","cat"];
const fields=["version","variant","build","platform","source","openedUTC","elapsedMs","firstResultMs","completed","days","coinDays","ignored","interrupted","gaps","gapMs"];
const record=x=>x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,fields)=>record(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
function validate(r,arm,build,start,end){
  if(!exact(r,fields)||r.version!==17||r.variant!==variants[arm]||r.build!==build||
    ![r.elapsedMs,r.completed,r.ignored,r.interrupted,r.gaps,r.gapMs].every(count)||
    (r.completed===0?r.firstResultMs!==null:!count(r.firstResultMs)||r.firstResultMs>r.elapsedMs)||
    r.interrupted>r.completed||r.gaps>r.completed||r.gapMs>r.elapsedMs||
    !((r.source==="browser"&&r.platform==="browser")||(r.source==="telegram"&&["android","ios","tdesktop","macos","weba","webk","other"].includes(r.platform)))||
    !record(r.days)||!record(r.coinDays))fail("Invalid or mixed QA report");
  const opened=day(r.openedUTC);
  if(opened<start||opened>end)fail("Report outside observation window");
  let total=0;
  if(Object.keys(r.days).length!==Object.keys(r.coinDays).length)fail("Missing coin days");
  const daily=[];
  for(const [d,n] of Object.entries(r.days)){
    const utc=day(d),row=r.coinDays[d];
    if(utc<opened||utc>end||!count(n)||n===0||!exact(row,coins)||!coins.every(k=>count(row[k]))||
       coins.reduce((sum,k)=>sum+row[k],0)!==n||(arm==="control"&&(row.goose!==0||row.cat!==0)))
      fail("Invalid daily/coin counts");
    total+=n;daily.push([utc,n,row]);
  }
  if(total!==r.completed||!count(total))fail("Mismatched completed count");
  // Duplicate exports are indistinguishable: review rather than inflate visits.
  const key=JSON.stringify(fields.map(f=>["days","coinDays"].includes(f)?daily.sort((a,b)=>a[0]-b[0]).map(([utc,n,row])=>f==="days"?[utc,n]:[utc,...coins.map(k=>row[k])]):r[f]));
  // v17 contains day, not exact opened instant. Include whole-session timing
  // only if even the latest possible opening is before the cutoff.
  const timingComplete=r.elapsedMs<(end-opened)*86400000;
  return {opened,daily,key,timingComplete};
}
export function wilson95(n,d){
  if(!count(n)||!count(d)||n>d)fail("Invalid proportion");
  if(!d)return null;
  const z=1.959963984540054,p=n/d,h=1+z*z/d,c=(p+z*z/(2*d))/h,w=z*Math.sqrt(p*(1-p)/d+z*z/(4*d*d))/h;
  return {n,d,rate:p,lower:Math.max(0,c-w),upper:Math.min(1,c+w)};
}
function difference(p,c){
  if(!p||!c)return null;
  const delta=p.rate-c.rate;
  return {delta,lower:Math.max(-1,delta-Math.hypot(p.rate-p.lower,c.upper-c.rate)),
    upper:Math.min(1,delta+Math.hypot(p.upper-p.rate,c.rate-c.lower))};
}
function empty(){return {enrolled:0,sessions:0,emptySessions:0,fast:0,completed:0,fullyTimedSessions:0,interrupted:0,mature:0,coverageMissing:0,returned:0,nonGoldUsers:0,repeatNonGold:0};}
export function reviewR1(input){
  if(!exact(input,["from","through","asOfUTC","builds","participants"])||
     !exact(input.builds,arms)||!arms.every(a=>/^r1-[0-9a-f]{12}$/.test(input.builds[a]))||
     input.builds.pilot===input.builds.control||!Array.isArray(input.participants))fail("Invalid review input");
  const from=day(input.from),through=day(input.through),asOf=day(input.asOfUTC);
  if(from>through||through>=asOf)fail("Only completed UTC days");
  const groups={pilot:empty(),control:empty()};
  for(const [i,p] of input.participants.entries()){
    try{
      if(!exact(p,["arm","enrolledUTC","coverageThrough","reports"])||!arms.includes(p.arm)||!Array.isArray(p.reports))fail("Invalid participant");
      const enrolled=day(p.enrolledUTC);
      const coverage=p.coverageThrough===null?null:day(p.coverageThrough);
      if(enrolled<from||enrolled>through||coverage!==null&&(coverage<enrolled||coverage>through))fail("Invalid coverage");
      const m=groups[p.arm];m.enrolled++;
      const seen=new Set(),activity=new Set(),used={goose:new Set(),cat:new Set()};
      let baselineObserved=false;
      for(const r of p.reports){
        const v=validate(r,p.arm,input.builds[p.arm],enrolled,through);
        if(seen.has(v.key))fail("Duplicate or indistinguishable export");seen.add(v.key);
        m.sessions++;
        if(v.opened===enrolled)baselineObserved=true;
        if(!r.completed)m.emptySessions++;
        else if(r.firstResultMs<=10000)m.fast++;
        m.completed+=r.completed;
        if(v.timingComplete){m.fullyTimedSessions++;m.interrupted+=r.interrupted;}
        for(const [d,n,row] of v.daily){if(n)activity.add(d);for(const k of ["goose","cat"])if(row[k])used[k].add(d);}
      }
      if(enrolled+7<=through){
        if(!baselineObserved||coverage===null||coverage<enrolled+7)m.coverageMissing++;
        else {m.mature++;if(activity.has(enrolled+7))m.returned++;}
      }
      if(used.goose.size||used.cat.size)m.nonGoldUsers++;
      if(used.goose.size>=2||used.cat.size>=2)m.repeatNonGold++;
    }catch(e){fail("Participant "+(i+1)+": "+e.message);}
  }
  const output={};
  for(const a of arms){const m=groups[a];output[a]={...m,fastFirstResult:wilson95(m.fast,m.sessions),observedD7:wilson95(m.returned,m.mature),
    repeatNonGold:a==="pilot"?wilson95(m.repeatNonGold,m.nonGoldUsers):null,
    revenue:null,adSkips:null};}
  return {from:input.from,through:input.through,builds:input.builds,groups:output,
    fastDifference:difference(output.pilot.fastFirstResult,output.control.fastFirstResult),
    d7Difference:difference(output.pilot.observedD7,output.control.observedD7),
    decision:"not-evaluated",limitations:["QA without advertising; revenue and ad-skip metrics unavailable","Coverage attestation and voluntary reports are not independent tracking","Sample size, thresholds and any expansion require owner approval"]};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{if(process.argv.length!==3)fail("Usage: node qa/r1-pilot-review.mjs input.json");console.log(JSON.stringify(reviewR1(JSON.parse(readFileSync(process.argv[2],"utf8"))),null,2));}
  catch(e){console.error(e.message);process.exitCode=1;}
}
