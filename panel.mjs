// One folder per consenting new participant. Never print folder names or raw data.
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

class PanelError extends Error {}
const fail=message=>{throw new PanelError(message);};
const DAY=86400000;
function day(value){
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))
    fail("Invalid UTC date: expected YYYY-MM-DD");
  const n=Date.parse(value+"T00:00:00Z");
  if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==value)
    fail("Invalid UTC date: expected YYYY-MM-DD");
  return n/DAY;
}
const ratio=(n,d)=>d?n/d:null;
const isCount=n=>Number.isSafeInteger(n)&&n>=0;
const isRecord=v=>Object.prototype.toString.call(v)==="[object Object]";
const fields=["version","variant","platform","source","openedUTC","elapsedMs","firstResultMs",
  "completed","days","ignored","interrupted","gaps","gapMs"];
const telegramPlatforms=new Set(["android","ios","tdesktop","macos","weba","webk","other"]);
function add(a,b){
  const sum=a+b;
  if(!isCount(sum)) fail("Invalid count: safe integer overflow");
  return sum;
}
function validate(r,today){
  if(!isRecord(r)||Object.keys(r).length!==fields.length||
     fields.some(f=>!Object.hasOwn(r,f))||r.variant!=="qa"||r.version!==14||
     !(r.source==="browser"&&r.platform==="browser"||r.source==="telegram"&&telegramPlatforms.has(r.platform))||
     !["elapsedMs","completed","ignored","interrupted","gaps","gapMs"].every(f=>isCount(r[f]))||
     (r.completed===0?r.firstResultMs!==null:!isCount(r.firstResultMs)||r.firstResultMs>r.elapsedMs)||
     r.interrupted>r.completed||r.gaps>r.completed||r.gapMs>r.elapsedMs||
     (r.gaps===0&&r.gapMs!==0)||!isRecord(r.days))
    fail("Invalid v14 QA report");
  const opened=day(r.openedUTC);
  if(opened>today) fail("Invalid future opening date");
  let sum=0;
  const daily=[];
  for(const [date,count] of Object.entries(r.days)){
    const d=day(date);
    if(d<opened||d>today||!isCount(count)||count===0) fail("Invalid daily count");
    sum=add(sum,count);
    daily.push([d,count]);
  }
  if(sum!==r.completed) fail("Incomplete report: daily counts do not match completed results");
  daily.sort((a,b)=>a[0]-b[0]);
  // Canonical representation, scoped to one participant; no names, persistent ID or hash.
  // Identical fields may be a duplicated file OR two indistinguishable visits:
  // stop for human review rather than silently inflating or deleting visits.
  const key=JSON.stringify(fields.map(f=>f==="days"?daily:r[f]));
  return {opened,daily,key};
}
function atReport(group,index,fn){
  try{return fn();}
  catch(err){
    const message=err instanceof PanelError?err.message:"Invalid report or unreadable input";
    fail("Participant "+(group+1)+", report "+(index+1)+": "+message);
  }
}
// Session metrics use the report's platform/source/version. Cohorts are
// assigned once, by the first observed UTC day across all of a participant's
// exports, even if they return on another device. Ties are not guessed.
const dimensions={
  platform:r=>r.platform,
  source:r=>r.source,
  version:r=>String(r.version)
};
function metrics(){
  return {sessions:0,participants:0,empty:0,fast:0,completed:0,
    cohortSize:0,mature:0,returned:0,
    timing:{firstResultSamples:0,firstResultMsTotal:0,completeSessionSamples:0,
      uncertainEndSamples:0,elapsedMsTotal:0,ignoredTaps:0,interrupted:0,gaps:0,gapMs:0},
    participantDays:{"1–2":0,"3–11":0,"12–99":0,"100–999":0,"1000+":0}};
}
function finish(m){
  const t=m.timing;
  return {...m,timing:{...t,
    avgFirstResultMs:ratio(t.firstResultMsTotal,t.firstResultSamples),
    avgElapsedMs:ratio(t.elapsedMsTotal,t.completeSessionSamples),
    avgGapMs:ratio(t.gapMs,t.gaps)},
    fastRate:ratio(m.fast,m.sessions),d7:ratio(m.returned,m.mature)};
}
function cohort(m,mature,returned){
  m.cohortSize++;
  if(mature){
    m.mature++;
    if(returned) m.returned++;
  }
}
export function summarize(groups,through,options={}){
  const end=day(through),today=Math.floor(Date.now()/DAY);
  if(end>=today) fail("Use a completed UTC day");
  if(!isRecord(options)||Object.keys(options).some(k=>k!=="from")) fail("Invalid window options");
  const from=options.from===undefined?null:options.from;
  const start=from===null?-Infinity:day(from);
  if(start>end) fail("Invalid UTC window: from must be on or before through");
  if(!Array.isArray(groups)||groups.some(g=>!Array.isArray(g))) fail("Invalid participant groups");
  const total=metrics();
  const segments=Object.fromEntries(Object.keys(dimensions).map(d=>[d,new Map()]));
  function getSegment(d,key){
    const map=segments[d];
    if(!map.has(key)) map.set(key,metrics());
    return map.get(key);
  }
  for(const [gi,group] of groups.entries()){
    const activity=new Map(),seen=new Set();
    let first=Infinity,firstKeys={};
    function participantActivity(m){
      if(!activity.has(m)) activity.set(m,{daily:new Map(),hadSession:false});
      return activity.get(m);
    }
    function record(m,r,openedInWindow,daily,inWindow,fullyWithin){
      if(!openedInWindow&&!inWindow) return;
      const local=participantActivity(m);
      if(openedInWindow){
        local.hadSession=true;
        m.sessions++;
        const t=m.timing;
        if(!inWindow) m.empty++;
        else{
          if(r.firstResultMs<=10000) m.fast++;
          t.firstResultSamples++;
          t.firstResultMsTotal=add(t.firstResultMsTotal,r.firstResultMs);
        }
        // Exact time of opening is absent in v14. Only include whole-session
        // counters when even the latest possible opening of that UTC day
        // plus elapsed time (rounded ms) stays before the cutoff.
        if(fullyWithin){
          t.completeSessionSamples++;
          for(const [field,value] of [["elapsedMsTotal",r.elapsedMs],["ignoredTaps",r.ignored],
            ["interrupted",r.interrupted],["gaps",r.gaps],["gapMs",r.gapMs]])
            t[field]=add(t[field],value);
        }else t.uncertainEndSamples++;
      }
      m.completed=add(m.completed,inWindow);
      for(const [d,count] of daily) local.daily.set(d,add(local.daily.get(d)||0,count));
    }
    for(const [ri,r] of group.entries()){
      atReport(gi,ri,()=>{
        const {opened,daily,key}=validate(r,today);
        if(seen.has(key)) fail("Duplicate or indistinguishable report: review exports for this participant");
        seen.add(key);
        const keys=Object.fromEntries(Object.entries(dimensions).map(([d,get])=>[d,get(r)]));
        if(opened<first){
          first=opened;
          firstKeys=Object.fromEntries(Object.keys(dimensions).map(d=>[d,new Set()]));
        }
        if(opened===first) for(const [d,k] of Object.entries(keys)) firstKeys[d].add(k);
        if(opened>end) return;
        const openedInWindow=opened>=start;
        const days=daily.filter(([d])=>d>=start&&d<=end);
        let inWindow=0;
        for(const [,count] of days) inWindow=add(inWindow,count);
        const fullyWithin=r.elapsedMs<(end-opened)*DAY&&daily.every(([d])=>d<=end);
        record(total,r,openedInWindow,days,inWindow,fullyWithin);
        if(openedInWindow||inWindow){
          for(const [d,k] of Object.entries(keys))
            record(getSegment(d,k),r,openedInWindow,days,inWindow,fullyWithin);
        }
      });
    }
    // Deduplicate folder counts and participant-day buckets within each
    // segment, but compute overall metrics separately (segments can overlap).
    for(const [m,local] of activity){
      if(local.hadSession) m.participants++;
      for(const n of local.daily.values())
        m.participantDays[n<3?"1–2":n<12?"3–11":n<100?"12–99":n<1000?"100–999":"1000+"]++;
    }
    if(first>=start&&first<=end){
      const mature=first+7<=end;
      const returned=mature&&!!activity.get(total)?.daily.has(first+7);
      cohort(total,mature,returned);
      for(const [d,set] of Object.entries(firstKeys)){
        const key=set.size===1?[...set][0]:"ambiguous";
        cohort(getSegment(d,key),mature,returned);
      }
    }
  }
  const breakdowns=Object.fromEntries(Object.entries(segments).map(([d,map])=>[d,
    [...map].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,m])=>({key,...finish(m)}))]));
  return {from,through,windowDays:from===null?null:end-start+1,...finish(total),breakdowns};
}
const byName=(a,b)=>a.name<b.name?-1:a.name>b.name?1:0;
function loadGroups(root){
  try{
    return readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()).sort(byName).map((e,gi)=>{
      const dir=join(root,e.name);
      return readdirSync(dir,{withFileTypes:true}).filter(f=>f.name.endsWith(".json")).sort(byName).map((f,ri)=>
        atReport(gi,ri,()=>{
          if(!f.isFile()) fail("Invalid report: expected a regular JSON file");
          try{return JSON.parse(readFileSync(join(dir,f.name),"utf8"));}
          catch{fail("Invalid or unreadable JSON report");}
        })
      );
    });
  }catch(err){
    if(err instanceof PanelError) throw err;
    fail("Cannot read participant directories");
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [root,through,...extra]=process.argv.slice(2);
    if(!root||!through||(extra.length!==0&&(extra.length!==2||extra[0]!=="--from")))
      fail("Usage: node panel.mjs <participant-directory> <YYYY-MM-DD> [--from YYYY-MM-DD]");
    const options=extra.length?{from:extra[1]}:{};
    console.log(JSON.stringify(summarize(loadGroups(root),through,options),null,2));
  }catch(err){
    console.error("Panel: "+(err instanceof PanelError?err.message:"Unexpected import failure"));
    process.exitCode=1;
  }
}
