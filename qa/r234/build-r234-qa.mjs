// node qa/r234/build-r234-qa.mjs [new-output-directory]
import {readFileSync,writeFileSync,mkdirSync,existsSync,copyFileSync} from "node:fs";
import {resolve,join} from "node:path";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const here=import.meta.dirname,repo=resolve(here,"../.."),out=resolve(process.argv[2]||"dist-r234-qa");
assert.ok(!existsSync(out),"Choose a fresh output directory");
const js=readFileSync(join(here,"app.js")),engine=readFileSync(join(here,"r234-engine.js")),html=readFileSync(join(here,"index.html"),"utf8");
const tag="r234-"+createHash("sha256").update(engine).update(js).digest("hex").slice(0,12);
assert.ok(html.includes('qaBuild="'+tag+'"')&&html.includes("app.js?v="+tag)&&html.includes("r234-engine.js?v="+tag),"Build tag mismatch");
assert.doesNotMatch(html+js+engine,/w\.tads\.me|openInvoice\(|CloudStorage\.|https?:\/\/api\.telegram\.org/i);
const blobs={"coin.mp3":"2a124cb5391845bd7bb891da5f04b68b52c51bae","eagle.webp":"e47eb000a50d435fe4f45f663f9da7e8daa91861","tails.webp":"105058748fdc88f57d3f3f9ed536aa4b3906c919","skins/1.webp":"93508b140ff7c636aa8e14a9d290ef4dc79294b7","skins/2.webp":"cd65fe638c9303c3ae733f5d0e14d63f97977447","skins/4.webp":"6add4a1a32e927ab71e256f4ac31f317131da55a"};
for(const [path,hash] of Object.entries(blobs)){const b=readFileSync(join(repo,path));assert.equal(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),hash);}
mkdirSync(join(out,"skins"),{recursive:true});for(const path of Object.keys(blobs))copyFileSync(join(repo,path),join(out,path));
writeFileSync(join(out,"index.html"),html);writeFileSync(join(out,"app.js"),js);writeFileSync(join(out,"r234-engine.js"),engine);
console.log(tag+" — 9 files, QA only");
