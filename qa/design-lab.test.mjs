import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {reviewDesign,designTemplate,COINS} from "../fieldwork-review.mjs";

const html=readFileSync(new URL("./design-lab.html",import.meta.url),"utf8");
const js=readFileSync(new URL("./design-lab.js",import.meta.url),"utf8");
function launch(){
  const nodes=new Map(),uploaded=[],exports=[];
  const element=(tag="")=>({tag,children:[],style:{},value:"",hidden:false,disabled:false,textContent:"",
    append(...children){this.children.push(...children);if(tag==="select"&&children.length)this.value=children[0].value;},
    replaceChildren(...children){this.children=[];this.append(...children)},
    click(){if(tag==="a"&&this.download)exports.push(this.href);else if(!this.disabled)this.onclick?.();}});
  for(const [,id] of html.matchAll(/id="([^"]+)"/g))nodes.set(id,element(["answerA","answerB","choice","language"].includes(id)?"select":""));
  nodes.get("language").value="ru";
  let n=0,draws=0;
  const blobs=new Map();
  class Audio{play(){return Promise.resolve()}pause(){}}
  const ctx={document:{getElementById:id=>nodes.get(id),createElement(tag){const el=element(tag);if(tag==="input")uploaded.push(el);return el}},
    window:{addEventListener(){}},crypto:{getRandomValues(a){a[0]=draws++%2;return a;}},
    URL:{createObjectURL(value){const url="blob:test"+n++;blobs.set(url,value);return url;},revokeObjectURL(){}},
    Blob,Audio,Math:Object.create(Math),setTimeout(fn){fn();},console};
  ctx.Math.random=()=>.5;
  runInNewContext(js,ctx);
  return {nodes,uploaded,exports,blobs,ctx,click:id=>nodes.get(id).click()};
}
function complete(p,n){
  for(let i=0;i<n;i++){
    p.nodes.get("answerA").value="yes";p.nodes.get("answerB").value="no";p.nodes.get("answerA").onchange();
    p.click("reveal");
    for(let j=0;j<5;j++)p.click("flip");
    assert.equal(p.nodes.get("next").disabled,false);
    p.click("localPreview");p.click("next");
  }
}
test("local comparison contains no external SDK/network and partial demo cannot export",()=>{
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html+js,/https?:\/\/|tads|telegram/i);
  const p=launch();
  assert.equal(p.nodes.get("start").disabled,true);
  p.click("previewOnly");complete(p,6);
  p.nodes.get("choice").value="goose";p.nodes.get("choice").onchange();p.click("export");
  assert.equal(p.exports.length,0);
});
test("with three imported sounds, complete six five-flip cards and export schema accepted by scorer",async()=>{
  const p=launch();p.nodes.get("code").value="p01";p.nodes.get("code").oninput();
  assert.equal(p.uploaded.length,3);
  assert.equal(p.nodes.get("start").disabled,true);
  for(const input of p.uploaded){input.files=[{type:input.accept.replace("*",input.accept.startsWith("image")?"png":"mpeg")}];input.onchange();}
  assert.equal(p.nodes.get("start").disabled,false);
  p.click("start");complete(p,6);p.nodes.get("choice").value="cat";p.nodes.get("choice").onchange();p.click("export");
  assert.equal(p.exports.length,1);
  const json=JSON.parse(await p.blobs.get(p.exports[0]).text());
  assert.equal(json.code,"p01");assert.equal(json.choice,"cat");
  assert.deepEqual([...json.order].sort(),[...COINS].sort());
  assert.ok(Object.values(json.results).every(r=>r.flips===5&&r.preview));
  const t=designTemplate();t.participants=[json];
  assert.equal(reviewDesign(t).participants,1);assert.equal(reviewDesign(t).recommended,null);
});

test("six image pairs are present in local supplied sheets; the three new candidates need audio",()=>{
  const p=launch();
  for(const file of ['1.webp','2.webp','4.webp'])
    assert.ok(readFileSync(new URL('../skins/'+file,import.meta.url)).length>100000);
  for(const [coin,sheet,y] of [['waited',2,252],['capybara',2,1241],['raccoon',4,252]]){
    const pair=runInNewContext('(()=>{const a={style:{}},b={style:{}};face(a,"'+coin+'",0,48);face(b,"'+coin+'",1,48);return [a.style,b.style]})()',p.ctx);
    assert.equal(pair[0].backgroundImage,'url("../skins/'+sheet+'.webp")');
    assert.equal(pair[1].backgroundImage,pair[0].backgroundImage);
    assert.equal(pair[0].backgroundPosition,(-(269-235)*(48/470))+'px '+(-(y-235)*(48/470))+'px');
    const scale=48/470;
    assert.equal(pair[1].backgroundPosition,(-(751-235)*scale)+'px '+(-(y-235)*scale)+'px');
  }
  assert.equal(p.uploaded.length,3);
  assert.ok(p.uploaded.every(i=>i.accept==='audio/*'));
});
