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
export function summarize(groups,through){
  const end=day(through),today=Math.floor(Date.now()/DAY);
  if(end>=today) fail("Use a completed UTC day");
  if(!Array.isArray(groups)||groups.some(g=>!Array.isArray(g))) fail("Invalid participant groups");
  let sessions=0,fast=0,empty=0,mature=0,returned=0;
  const buckets={"1–2":0,"3–11":0,"12–99":0,"100–999":0,"1000+":0};
  for(const [gi,group] of groups.entries()){
    const totals=new Map(),seen=new Set();
    let first=Infinity;
    for(const [ri,r] of group.entries()){
      atReport(gi,ri,()=>{
        const {opened,daily,key}=validate(r,today);
        if(seen.has(key)) fail("Duplicate or indistinguishable report: review exports for this participant");
        seen.add(key);
        if(opened>end) return;
        first=Math.min(first,opened);
        sessions++;
        let inWindow=0;
        for(const [d,count] of daily){
          if(d<=end){
            inWindow=add(inWindow,count);
            totals.set(d,add(totals.get(d)||0,count));
          }
        }
        if(!inWindow) empty++;
        else if(r.firstResultMs<=10000) fast++;
      });
    }
    if(first+7<=end){
      mature++;
      if(totals.has(first+7)) returned++;
    }
    for(const n of totals.values()) buckets[n<3?"1–2":n<12?"3–11":n<100?"12–99":n<1000?"100–999":"1000+"]++;
  }
  return {through,sessions,empty,fast,fastRate:ratio(fast,sessions),mature,returned,
    d7:ratio(returned,mature),participantDays:buckets};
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
    if(!root||!through||extra.length) fail("Usage: node panel.mjs <participant-directory> <YYYY-MM-DD>");
    console.log(JSON.stringify(summarize(loadGroups(root),through),null,2));
  }catch(err){
    console.error("Panel: "+(err instanceof PanelError?err.message:"Unexpected import failure"));
    process.exitCode=1;
  }
}
