// One folder per consenting new participant. Never print folder names.
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

function day(value){
  const n=Date.parse(value+"T00:00:00Z");
  if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==value)
    throw Error("Expected UTC date YYYY-MM-DD");
  return n/86400000;
}
const ratio=(n,d)=>d?n/d:null;
export function summarize(groups,through){
  const end=day(through);
  if(end>=Math.floor(Date.now()/86400000)) throw Error("Use a completed UTC day");
  let sessions=0,fast=0,empty=0,mature=0,returned=0;
  const buckets={"1–2":0,"3–11":0,"12–99":0,"100–999":0,"1000+":0};
  for(const group of groups){
    const totals=new Map();
    let first=Infinity;
    for(const r of group){
      if(r.variant!=="qa"||r.version!==14||!Number.isSafeInteger(r.completed)||r.completed<0||
         (r.completed===0?r.firstResultMs!==null:!Number.isFinite(r.firstResultMs)||r.firstResultMs<0))
        throw Error("Invalid v14 QA report");
      const opened=day(r.openedUTC);
      if(opened>end) continue;
      first=Math.min(first,opened);
      sessions++;
      let sum=0, inWindow=0;
      for(const [date,count] of Object.entries(r.days)){
        const d=day(date);
        if(d<opened||!Number.isSafeInteger(count)||count<1) throw Error("Invalid daily count");
        sum+=count;
        if(d<=end){
          inWindow+=count;
          totals.set(d,(totals.get(d)||0)+count);
        }
      }
      if(sum!==r.completed) throw Error("Incomplete report");
      if(!inWindow) empty++;
      else if(r.firstResultMs<=10000) fast++;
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
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [root,through]=process.argv.slice(2);
  const groups=readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>{
    const dir=join(root,e.name);
    return readdirSync(dir).filter(f=>f.endsWith(".json")).map(f=>JSON.parse(readFileSync(join(dir,f),"utf8")));
  });
  console.log(JSON.stringify(summarize(groups,through),null,2));
}
