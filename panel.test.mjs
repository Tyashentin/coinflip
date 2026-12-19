import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {summarize} from './panel.mjs';

const a='2025-01-01', b='2025-01-08', after='2025-01-09';
function report(openedUTC=a,completed=1,overrides={}){
  return {version:14,variant:'qa',platform:'browser',source:'browser',openedUTC,
    elapsedMs:20000,firstResultMs:completed?1000:null,completed,
    days:completed?{[openedUTC]:completed}:{},ignored:0,interrupted:0,gaps:0,gapMs:0,...overrides};
}

test('reject identical report copies within one participant, regardless of property order',()=>{
  const r=report(a,2,{days:{[a]:1,'2025-01-02':1},elapsedMs:86400000});
  const copy=Object.fromEntries(Object.entries({...r,days:{'2025-01-02':1,[a]:1}}).reverse());
  assert.throws(()=>summarize([[r,copy]],b),/duplicate/i);
});

test('do not treat reports from different participants as a duplicate',()=>{
  const r=report();
  const s=summarize([[r],[r]],b);
  assert.equal(s.sessions,2);
  assert.equal(s.mature,2);
  assert.equal(s.participantDays['1–2'],2);
});

test('nonidentical exports are not silently merged — no session ID in QA v14',()=>{
  const r=report(a,2);
  assert.equal(summarize([[r,{...r,elapsedMs:21000}]],b).sessions,2);
});

for(const [name,change] of [
  ['missing elapsedMs',{elapsedMs:undefined}],
  ['first result after export',{firstResultMs:20001}],
  ['fractional first result',{firstResultMs:1.5}],
  ['negative elapsed',{elapsedMs:-1}],
  ['unexpected version',{version:15}],
  ['unexpected variant',{variant:'dev'}],
  ['unknown platform',{platform:'somewhere'}],
  ['inconsistent SDK source',{source:'telegram'}],
  ['null daily counts',{days:null}],
  ['array daily counts',{days:[1]}],
  ['numeric day count string',{days:{[a]:'1'}}],
  ['invalid calendar date',{days:{'2025-02-30':1}}],
  ['count before open',{days:{'2024-12-31':1}}],
  ['count sum mismatch',{days:{[a]:2}}],
  ['count zero',{days:{[a]:0}}],
  ['negative ignored taps',{ignored:-1}],
  ['more interruptions than results',{interrupted:2}],
  ['more gaps than results',{gaps:2}],
  ['gap duration without gap',{gapMs:1}],
  ['gap longer than session',{gaps:1,gapMs:20001}],
  ['unexpected identifying field',{userId:'do-not-print'}]
]){
  test('bad input: '+name,()=>assert.throws(()=>summarize([[report(a,1,change)]],b),/invalid|incomplete/i));
}

test('validate out-of-window reports instead of hiding corrupt data',()=>{
  assert.throws(()=>summarize([[report(after,1,{days:null})]],b),/invalid/i);
  assert.equal(summarize([[report(after)]],b).sessions,0);
});

test('reject unsafe participant-day arithmetic',()=>{
  const max=Number.MAX_SAFE_INTEGER;
  assert.throws(()=>summarize([[report(a,max),report(a,1)]],b),/overflow|safe integer/i);
});

test('midnight cutoff, null denominators, mature cohort, and exact bucket boundaries',()=>{
  const midnight=report(a,1,{days:{'2025-01-02':1},elapsedMs:86400000});
  const before=summarize([[midnight]],a);
  assert.deepEqual([before.sessions,before.empty,before.fast,before.d7],[1,1,0,null]);
  assert.equal(summarize([[midnight]],'2025-01-02').fast,1);
  assert.equal(summarize([[report(a,0),report(b)]],b).d7,1);
  const n=[1,2,3,11,12,99,100,999,1000];
  const result=summarize(n.map(x=>[report(a,x)]),b);
  assert.deepEqual(Object.values(result.participantDays),[2,2,2,2,1]);
  assert.equal(summarize([],b).fastRate,null);
});

test('CLI fails without printing participant names, paths, malformed JSON or raw fields',()=>{
  const root=mkdtempSync(join(tmpdir(),'cf-panel-'));
  try{
    const folder=join(root,'PRIVATE_PARTICIPANT');
    mkdirSync(folder);
    writeFileSync(join(folder,'PRIVATE_REPORT.json'),'{ "SECRET_RAW": invalid }');
    let r=spawnSync(process.execPath,[new URL('./panel.mjs',import.meta.url).pathname,root,b],{encoding:'utf8'});
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
    assert.doesNotMatch(r.stderr,/PRIVATE_|SECRET_RAW|cf-panel-/);
    writeFileSync(join(folder,'PRIVATE_REPORT.json'),JSON.stringify(report()));
    writeFileSync(join(folder,'copy.json'),JSON.stringify(report()));
    r=spawnSync(process.execPath,[new URL('./panel.mjs',import.meta.url).pathname,root,b],{encoding:'utf8'});
    assert.equal(r.status,1);
    assert.match(r.stderr,/duplicate/i);
    assert.doesNotMatch(r.stderr,/PRIVATE_|cf-panel-/);
    assert.equal(r.stdout,'');
  }finally{rmSync(root,{recursive:true,force:true})}
});

test('CLI emits only aggregate metrics for valid folders, including zero visits and D7',()=>{
  const root=mkdtempSync(join(tmpdir(),'cf-panel-'));
  try{
    const p=join(root,'PRIVATE_A'),q=join(root,'PRIVATE_B');
    mkdirSync(p);mkdirSync(q);
    writeFileSync(join(p,'001.json'),JSON.stringify(report(a,0)));
    writeFileSync(join(p,'002.json'),JSON.stringify(report(b,1000)));
    writeFileSync(join(q,'001.json'),JSON.stringify(report(a,12)));
    const r=spawnSync(process.execPath,[new URL('./panel.mjs',import.meta.url).pathname,root,b],{encoding:'utf8'});
    assert.equal(r.status,0);
    assert.equal(r.stderr,'');
    assert.doesNotMatch(r.stdout,/PRIVATE_|cf-panel-/);
    const s=JSON.parse(r.stdout);
    assert.deepEqual([s.sessions,s.empty,s.fast,s.mature,s.returned,s.d7],[3,1,2,2,1,.5]);
    assert.equal(s.participantDays['12–99'],1);
    assert.equal(s.participantDays['1000+'],1);
  }finally{rmSync(root,{recursive:true,force:true})}
});

test('reject current-day cutoff and future-dated reports',()=>{
  const today=new Date().toISOString().slice(0,10);
  const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
  assert.throws(()=>summarize([],today),/completed UTC day/);
  assert.throws(()=>summarize([[report(tomorrow)]],b),/future/i);
  assert.throws(()=>summarize([[report(a,1,{days:{[tomorrow]:1}})]],b),/invalid/i);
});
