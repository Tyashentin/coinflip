// CloudStorage-shaped prototype. ONLY injected fake SDK is used by tests.
// No real API is called or enabled in CoinFlip. No compare-and-set is assumed.
import {normalizeR1,mergeR1} from "./r1-sync-model.mjs";
const prefix="cf_r1qa_writer_", rights={goose:"cf_r1qa_open_goose",cat:"cf_r1qa_open_cat"};
const writerOK=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(id);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const validId=id=>Number.isSafeInteger(id)&&id>0;
const ownWriter=k=>k.startsWith(prefix)&&writerOK(k.slice(prefix.length));
const ownRight=k=>Object.values(rights).includes(k);
const maxWriters=32; // local safety threshold, not a platform guarantee under races
function call(api,method,args,timeoutMs){
  return new Promise((resolve,reject)=>{
    let done=false;
    const finish=(error,value)=>{
      if(done)return;done=true;clearTimeout(timer);
      if(error)reject(Error("Storage unavailable"));else resolve(value);
    };
    const timer=setTimeout(()=>finish(true),timeoutMs);
    try{api[method](...args,finish);}catch{finish(true);}
  });
}
function applyRights(snapshot,opened){
  const unlocked=["gold","goose","cat"].filter(id=>snapshot.unlocked.includes(id)||opened.includes(id));
  return normalizeR1({...snapshot,unlocked,step:unlocked.length>snapshot.unlocked.length?0:snapshot.step});
}
// A distinct writer key per installation/session, serialized by the future
// integration. Rights keys only ever transition absent -> "1"; they cannot
// erase each other under last-write-wins. No deletion/automatic compaction.
export async function syncR1CloudPrototype({cloud,getContext,applySnapshot,writer,timeoutMs=3000}){
  if(!writerOK(writer)||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)
    throw TypeError("Invalid sync options");
  const start=getContext();
  if(!validId(start?.snapshot?.accountId)||start.epoch==null)return {status:"inactive"};
  const id=start.snapshot.accountId,epoch=start.epoch,key=prefix+writer;
  const current=()=>{
    const c=getContext();
    return c?.epoch===epoch&&c.snapshot?.accountId===id?normalizeR1(c.snapshot):null;
  };
  try{normalizeR1(start.snapshot);}catch{return {status:"invalid-local"};}
  if(!cloud||["getKeys","getItems","setItem"].some(k=>typeof cloud[k]!=="function"))
    return {status:"unavailable"};
  let keys,values,local;
  try{
    keys=await call(cloud,"getKeys",[],timeoutMs);
    local=current();if(!local)return {status:"cancelled"};
    if(!Array.isArray(keys)||keys.some(k=>typeof k!=="string")||new Set(keys).size!==keys.length)
      return {status:"invalid-remote"};
    const relevant=keys.filter(k=>ownWriter(k)||ownRight(k));
    // Fail closed on malformed own namespace instead of treating data as absent.
    if(keys.some(k=>k.startsWith(prefix)&&!ownWriter(k)))return {status:"invalid-remote"};
    values=relevant.length?await call(cloud,"getItems",[relevant],timeoutMs):{};
    local=current();if(!local)return {status:"cancelled"};
    if(!values||typeof values!=="object"||Array.isArray(values))return {status:"invalid-remote"};
    let merged=local;const opened=[];
    for(const k of relevant){
      const value=values[k];
      if(typeof value!=="string"||value.length>4096||!value)return {status:"invalid-remote"};
      if(ownRight(k)){
        if(value!=="1")return {status:"invalid-remote"};
        opened.push(Object.keys(rights).find(id=>rights[id]===k));
      }else{
        let state;
        try{state=normalizeR1(JSON.parse(value));if(state.accountId!==id)return {status:"invalid-remote"};}
        catch{return {status:"invalid-remote"};}
        merged=mergeR1(merged,state);
      }
    }
    merged=applyRights(merged,opened);
    const writable=keys.includes(key)||keys.filter(ownWriter).length<maxWriters;
    // Only positive markers, never overwrite a marker with false or remove one.
    for(const coin of merged.unlocked.filter(c=>c!=="gold"&&!opened.includes(c))){
      if(!current())return {status:"cancelled"};
      if(await call(cloud,"setItem",[rights[coin],"1"],timeoutMs)!==true)return {status:"unavailable"};
    }
    if(!current())return {status:"cancelled"};
    if(writable){
      const payload=JSON.stringify(merged);
      if(payload.length>4096)return {status:"invalid-local"};
      if(values[key]!==payload&&await call(cloud,"setItem",[key,payload],timeoutMs)!==true)
        return {status:"unavailable"};
    }
    local=current();if(!local)return {status:"cancelled"};
    const final=mergeR1(local,merged);
    applySnapshot(final);
    return {status:!writable?"writer-limit":same(final,merged)?"synced":"pending"};
  }catch{return {status:"unavailable"};}
}
