import {readFileSync,writeFileSync,copyFileSync,mkdirSync,rmSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
if(process.env.CF_PAGES_BRANCH && process.env.CF_PAGES_BRANCH!=="dev") throw Error("Expected dev branch");
execFileSync(process.execPath,["--test","app.test.mjs","bot/worker.test.mjs"],{stdio:"inherit"});
const read=name=>readFileSync(name,"utf8");
let html=read("index.html").replace(/<script>[\s\S]*?<\/script>/,'<script>const qaMode=true;</script>')
.replace('<button id="share"','<button hidden id="share"')
.replace("<title>CoinFlip</title>",'<meta name="robots" content="noindex,nofollow"><title>CoinFlip DEV</title>');
let js=read("app.js").replace(/const pilot = [^;]+;/,"const pilot=true;")
.replace(/const appLink = [^;]+;/,'const appLink = "";')
.replace("coinflip.r1.preview.v1.","coinflip.dev.r1.v1.")
.replace(/function prepareAds\(\)[\s\S]*?function init\(\)/,"function init()")
.replace("if(!pilot) prepareAds();","").replace("else afterResult();","")
.replaceAll("version:14","version:16").replace('variant:"qa"','variant:"dev"');
const tag=createHash("sha256").update(js).update(html).digest("hex").slice(0,8);
html=html.replace(/app\.js\?v=\d+/,"app."+tag+".js")
.replace("</strong>",' <small style="font:11px monospace">DEV '+tag+'</small></strong>');
if(/tads\.me|FlipMyCoinBot|FULLSCREEN_REWARDED|BOT_TOKEN|prepareAds|afterResult/i.test(html+js)||
 !html.includes("app."+tag+".js")||!html.includes("const qaMode=true")||!js.includes("const pilot=true")||!js.includes("coinflip.dev.r1.v1.")) throw Error("Unexpected DEV build");
new Function(js);
rmSync("dist-dev",{recursive:true,force:true});
mkdirSync("dist-dev/skins",{recursive:true});
for(const file of ["coin.mp3","tails.webp","eagle.webp","skins/1.webp"]) copyFileSync(file,"dist-dev/"+file);
writeFileSync("dist-dev/index.html",html);
writeFileSync("dist-dev/app."+tag+".js",js);
writeFileSync("dist-dev/_headers","/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n");
console.log("CoinFlip DEV "+tag);
