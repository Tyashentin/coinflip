// Offline #2 reconciliation. No SDK/network; input contains aggregate daily totals only.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const DAY=86400000;
const fields=["utc","sdkRequests","sdkConfirmations","tadsRequests","tadsViews","tadsFillRate","revenueMicros"];
const totalsFields=fields.filter(f=>f!=="utc"&&f!=="tadsFillRate");
const fail=m=>{throw Error(m)};
const safe=n=>Number.isSafeInteger(n)&&n>=0;
function date(s){
  const n=typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)?Date.parse(s+"T00:00:00Z"):NaN;
  if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==s)fail("Invalid UTC date");
  return n/DAY;
}
const exact=(x,ks)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const ratio=(n,d)=>n!==null&&d!==null&&d>0?n/d:null;
const iso=n=>new Date(n*DAY).toISOString().slice(0,10);
function derived(row){
  const viewsPerRequest=ratio(row.tadsViews,row.tadsRequests),sdkConfirmationRate=ratio(row.sdkConfirmations,row.sdkRequests);
  const sdkVsTadsViewsDelta=row.sdkConfirmations!==null&&row.tadsViews!==null?row.sdkConfirmations-row.tadsViews:null;
  return {sdkConfirmationRate,viewsPerRequest,sdkVsTadsViewsDelta,eCPM:row.revenueMicros!==null&&row.tadsViews>0?row.revenueMicros/1000/row.tadsViews:null};
}
export function reconcile(input){
  if(!exact(input,["from","through","version","mode","placement","currency","days"])||
    !["control","tads"].includes(input.mode)||typeof input.version!=="string"||!/^v\d+(?:[.-][a-z0-9]+)*$/i.test(input.version)||
    typeof input.placement!=="string"||!(/^[a-z0-9_-]{1,64}$/i.test(input.placement))||
    !["USD","USDT"].includes(input.currency)||!Array.isArray(input.days))fail("Invalid aggregate reconciliation format");
  if(input.mode==="control"&&input.placement!=="none"||input.mode==="tads"&&input.placement==="none")fail("Invalid mode/placement");
  const start=date(input.from),end=date(input.through);
  if(start>end||end>=Math.floor(Date.now()/DAY)||end-start>=366)fail("Use a window of 1–366 completed UTC days");
  const byDay=new Map();
  for(const [index,row] of input.days.entries()){
    if(!exact(row,fields)||totalsFields.some(f=>row[f]!==null&&!safe(row[f]))||
      (row.tadsFillRate!==null&&(!Number.isFinite(row.tadsFillRate)||row.tadsFillRate<0||row.tadsFillRate>1)))
      fail("Invalid day row "+(index+1));
    const d=date(row.utc);
    if(d<start||d>end||byDay.has(d))fail("Duplicate or out-of-window day");
    byDay.set(d,row);
  }
  const rows=[];
  for(let d=start;d<=end;d++){
    const row=byDay.get(d)??{utc:iso(d),...Object.fromEntries(fields.slice(1).map(f=>[f,null]))};
    const flags=[];
    const metrics=derived(row);
    if(input.mode==="control"&&totalsFields.some(f=>row[f]!==null&&row[f]>0))flags.push("control_nonzero");
    if(metrics.sdkConfirmationRate>1)flags.push("sdk_confirmations_exceed_requests");
    if(metrics.viewsPerRequest>1)flags.push("views_exceed_requests");
    if(metrics.sdkVsTadsViewsDelta!==null&&metrics.sdkVsTadsViewsDelta!==0)flags.push("sdk_vs_tads_mismatch");
    if(row.revenueMicros>0&&row.tadsViews===0)flags.push("revenue_without_views");
    if(row.tadsFillRate!==null&&row.tadsRequests===0)flags.push("fill_without_requests");
    rows.push({...row,...metrics,flags});
  }
  const coverage={},total={};
  for(const f of totalsFields){
    const known=rows.filter(r=>r[f]!==null);
    coverage[f]={known:known.length,expected:rows.length};
    let sum=0;
    for(const r of known){sum+=r[f];if(!safe(sum))fail("Safe integer overflow");}
    total[f]=known.length===rows.length?sum:null;
  }
  // Never average daily provider fill percentages without the provider's
  // denominator/definition; views per request is separately labeled.
  return {from:input.from,through:input.through,version:input.version,mode:input.mode,placement:input.placement,
    currency:input.currency,rows,coverage,totals:{...total,...derived(total),tadsFillRate:null},
    flaggedDays:rows.filter(r=>r.flags.length).length};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length!==3)fail("Usage: node ads-audit.mjs <aggregate.json>");
    let input;try{input=JSON.parse(readFileSync(process.argv[2],"utf8"))}catch{fail("Unreadable aggregate JSON");}
    console.log(JSON.stringify(reconcile(input),null,2));
  }catch(e){console.error("Ads audit: "+e.message);process.exitCode=1;}
}
