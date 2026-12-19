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

const telegram=(platform)=>({source:'telegram',platform});
const c='2025-01-03', end='2025-01-10';
const segment=(s,dimension,key)=>s.breakdowns[dimension].find(row=>row.key===key);

test('cross-device return: overall D7 counts each folder once; cohort follows first opening, not return device',()=>{
  const groups=[
    [report(a,0,telegram('ios')),report(b,3,telegram('android')),report(b,2)],
    [report(a,1,telegram('android')),report(b,0,telegram('android'))],
    [report(b,2,telegram('tdesktop'))]
  ];
  const s=summarize(groups,b,{from:a});
  assert.deepEqual([s.from,s.through,s.windowDays,s.sessions,s.participants,s.cohortSize,s.mature,s.returned,s.d7],
    [a,b,8,6,3,3,2,1,.5]);
  assert.deepEqual([s.empty,s.fast,s.completed],[2,4,8]);
  const ios=segment(s,'platform','ios'),android=segment(s,'platform','android');
  assert.deepEqual([ios.sessions,ios.empty,ios.mature,ios.returned,ios.d7],[1,1,1,1,1]);
  assert.deepEqual([android.sessions,android.participants,android.mature,android.returned,android.d7],[3,2,1,0,0]);
  assert.deepEqual([segment(s,'platform','browser').mature,segment(s,'platform','tdesktop').cohortSize],[0,1]);
  assert.equal(segment(s,'source','telegram').returned,1);
  assert.equal(segment(s,'version','14').mature,2);
  for(const dimension of Object.keys(s.breakdowns)){
    for(const metric of ['sessions','empty','fast','completed','cohortSize','mature','returned'])
      assert.equal(s.breakdowns[dimension].reduce((sum,row)=>sum+row[metric],0),s[metric],dimension+' '+metric);
  }
});

test('same first UTC day on multiple platforms is ambiguous, while a shared source remains unambiguous',()=>{
  const g=[[report(a,0,telegram('ios')),report(a,1,telegram('android')),report(b)]];
  const s=summarize(g,b,{from:a});
  const mixed=segment(s,'platform','ambiguous');
  assert.deepEqual([mixed.sessions,mixed.cohortSize,mixed.mature,mixed.returned,mixed.d7],[0,1,1,1,1]);
  assert.equal(segment(s,'source','telegram').mature,1);
  assert.equal(segment(s,'platform','ios').mature,0);
  assert.equal(segment(s,'platform','android').mature,0);
  assert.equal(s.participants,1);
  assert.deepEqual(s,summarize([g[0].slice().reverse()],b,{from:a}));
});

test('fixed UTC window excludes earlier cohort/session but retains results falling within it',()=>{
  const g=[
    [report(a,3,{elapsedMs:3*86400000,days:{[a]:1,[c]:2}}),report(b,2,telegram('ios'))],
    [report(c,0,telegram('android')),report(end,100,telegram('tdesktop'))],
    [report('2025-01-11',1)]
  ];
  const s=summarize(g,end,{from:c});
  assert.deepEqual([s.windowDays,s.sessions,s.participants,s.cohortSize,s.mature,s.returned,s.completed,s.empty],
    [8,3,2,1,1,1,104,1]);
  assert.equal(segment(s,'platform','browser').sessions,0);
  assert.equal(segment(s,'platform','browser').completed,2);
  assert.equal(segment(s,'platform','android').returned,1);
  assert.equal(segment(s,'platform','ios').mature,0);
  assert.equal(s.participantDays['1–2'],2);
  assert.equal(s.participantDays['100–999'],1);
  assert.equal(segment(s,'platform','browser').participantDays['1–2'],1);
});

test('day buckets combine different platforms for a participant, not their segment buckets',()=>{
  const s=summarize([[report(a,2,telegram('ios')),report(a,2,telegram('android'))]],a,{from:a});
  assert.equal(s.participantDays['3–11'],1);
  assert.equal(s.participantDays['1–2'],0);
  assert.equal(segment(s,'platform','ios').participantDays['1–2'],1);
  assert.equal(segment(s,'platform','android').participantDays['1–2'],1);
  assert.equal(s.participants,1);
  assert.equal(s.cohortSize,1);
  assert.equal(s.d7,null);
});

test('explicit window is inclusive, refuses backwards and invalid windows, and validates outside-window data',()=>{
  const s=summarize([[report(a,1),report(b,0)]],b,{from:b});
  assert.deepEqual([s.windowDays,s.sessions,s.empty,s.cohortSize,s.d7],[1,1,1,0,null]);
  assert.throws(()=>summarize([],a,{from:b}),/window|date/i);
  assert.throws(()=>summarize([],a,{from:'2025-02-30'}),/date/i);
  assert.throws(()=>summarize([[report(a,1,{days:null})]],b,{from:b}),/invalid/i);
  assert.throws(()=>summarize([[report(a),report(a)]],b,{from:b}),/duplicate/i);
});

test('no explicit start retains legacy all-history results; no samples produce null rates and empty rows',()=>{
  const s=summarize([[report(a,1),report(b,0)]],b);
  assert.deepEqual([s.from,s.windowDays,s.sessions,s.fast,s.mature,s.returned],[null,null,2,1,1,0]);
  assert.equal(segment(s,'source','browser').sessions,2);
  const e=summarize([],b,{from:a});
  assert.deepEqual([e.sessions,e.participants,e.cohortSize,e.completed,e.d7,e.fastRate],[0,0,0,0,null,null]);
  assert.deepEqual(e.breakdowns,{platform:[],source:[],version:[]});
});

test('CLI accepts --from date without exposing raw paths; window flag requires one valid date',()=>{
  const root=mkdtempSync(join(tmpdir(),'cf-panel-'));
  try{
    const dir=join(root,'PRIVATE_FOLDER');mkdirSync(dir);
    writeFileSync(join(dir,'old.json'),JSON.stringify(report(a,1)));
    writeFileSync(join(dir,'new.json'),JSON.stringify(report(b,0)));
    const cli=(extra)=>spawnSync(process.execPath,[new URL('./panel.mjs',import.meta.url).pathname,root,b,...extra],{encoding:'utf8'});
    const ok=cli(['--from',b]);
    assert.equal(ok.status,0);
    assert.doesNotMatch(ok.stdout,/PRIVATE_FOLDER|cf-panel-/);
    const s=JSON.parse(ok.stdout);
    assert.deepEqual([s.from,s.windowDays,s.sessions,s.empty,s.cohortSize],[b,1,1,1,0]);
    for(const args of [['--from'],['--from','2025-02-30'],['--unknown',a],['--from',a,'extra']]){
      const invalid=cli(args);assert.equal(invalid.status,1);assert.equal(invalid.stdout,'');
    }
  }finally{rmSync(root,{recursive:true,force:true})}
});

test('timings use explicit denominators, retain zeros and exclude possibly right-censored session totals',()=>{
  const group=[[report(a,3,{firstResultMs:600,elapsedMs:2000,ignored:2,interrupted:1,gaps:2,gapMs:500}),
    report(a,0,{elapsedMs:5000,ignored:1}),report(b,1,{firstResultMs:1200,elapsedMs:3000,ignored:99}),
    report(a,1,{elapsedMs:8*86400000,days:{[after]:1},firstResultMs:8*86400000})]];
  const s=summarize(group,b,{from:a});
  assert.deepEqual(s.timing,{firstResultSamples:2,firstResultMsTotal:1800,completeSessionSamples:2,
    uncertainEndSamples:2,elapsedMsTotal:7000,ignoredTaps:3,interrupted:1,gaps:2,gapMs:500,
    avgFirstResultMs:900,avgElapsedMs:3500,avgGapMs:250});
  assert.deepEqual(s.timing,segment(s,'platform','browser').timing);
});
test('full-session metrics exclude prior openings and exact end-day boundary; empty samples stay null',()=>{
  const s=summarize([[report(a,1,{elapsedMs:86400000}),report('2025-01-02',0,{elapsedMs:0})]],'2025-01-02',{from:'2025-01-02'});
  assert.deepEqual([s.timing.completeSessionSamples,s.timing.uncertainEndSamples,s.timing.avgElapsedMs,s.timing.avgGapMs],[0,1,null,null]);
  const boundary=summarize([[report(a,1,{elapsedMs:86400000})]],'2025-01-02');
  assert.equal(boundary.timing.uncertainEndSamples,1);
  const z=summarize([[report(a,0,{elapsedMs:0})]],b);
  assert.deepEqual([z.timing.completeSessionSamples,z.timing.avgElapsedMs,z.timing.avgFirstResultMs,z.timing.avgGapMs],[1,0,null,null]);
});
test('timing sums cannot overflow even for impossible-sized synthetic first-result times',()=>{
  const max=Number.MAX_SAFE_INTEGER;
  assert.throws(()=>summarize([[report(a,1,{firstResultMs:max,elapsedMs:max})],
    [report(a,1,{firstResultMs:1,elapsedMs:1})]],b),/safe integer/i);
});
