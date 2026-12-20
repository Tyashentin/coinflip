// CoinFlip R2–R4 QA only. Pure local state; no real entitlements or network.
(function(root){
"use strict";
const DAY=86400000,WEEK=7*DAY;
const CATALOG=Object.freeze([
 ["gold","Золото","Gold","#ffd47c","metal","Au"],
 ["goose","Гусь-арбитр","Referee Goose","#7de9cb","meme","🪿"],
 ["cat","Кот подаёт протест","Protest Cat","#ffac87","meme","🐱"],
 ["copper","Медь","Copper","#dc9a72","metal","Cu"],
 ["silver","Серебро","Silver","#c5d5e3","metal","Ag"],
 ["67","67","67","#9eb6fc","meme","67"],
 ["waited","Дождался","Finally","#b59ddd","meme","🎧"],
 ["gigachad","Гигачад","Gigachad","#a6afbb","meme","G"],
 ["capybara","Капибара выходного дня","Weekend Capybara","#d29b62","meme","🌿"],
 ["pizza","Последний кусок","Last Slice","#ffc26e","meme","🍕"],
 ["shrimp","Креветка за ноутбуком","Laptop Shrimp","#f7a199","meme","🦐"],
 ["frog","Жаба с чеком","Receipt Frog","#b1d779","meme","🧾"],
 ["raccoon","Енот-полоскун","Raccoon","#aec8cd","meme","🫧"],
 ["neuron","Последняя нервная клетка","Last Brain Cell","#dca2c7","meme","⚡"],
 ["stone","Каменное лицо","Stone Face","#b2b9cb","meme","●"],
 ["cherry","Cherry","Cherry","#f69caa","hero","C"],
 ["yuki","Yuki","Yuki","#b2d9fa","hero","Y"],
 ["sakura","Sakura","Sakura","#edb0e6","hero","S"]
].map(Object.freeze));
const byId=id=>CATALOG.find(x=>x[0]===id);
const ids=series=>CATALOG.filter(x=>x[4]===series).map(x=>x[0]);
const active=s=>CATALOG.slice(0,s.size);
const date=ms=>new Date(ms).toISOString().slice(0,10);
const isDay=d=>typeof d==="string"&&(/^\d{4}-\d{2}-\d{2}$/).test(d)&&Number.isFinite(Date.parse(d+"T00:00:00Z"))&&date(Date.parse(d+"T00:00:00Z"))===d;
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const clone=x=>JSON.parse(JSON.stringify(x));
function fresh(size=15){return {v:2,size,selected:"gold",unlocked:["gold"],day:"",used:0,total:0,step:0,heroStep:0,heroPending:false,heroQueue:0,bonus:false,flips:0,streak:0,last:null,badges:[],heroDays:{},first:{},sent:{},lastSent:null,adDay:"",preview:null,adEvents:{request:0,confirmed:0,cancelled:0,unavailable:0},intent:0};}
function valid(s){
 return s&&s.v===2&&[15,18].includes(s.size)&&Array.isArray(s.unlocked)&&s.unlocked[0]==="gold"&&s.unlocked.every(x=>byId(x))&&new Set(s.unlocked).size===s.unlocked.length&&s.unlocked.includes(s.selected)&&
 (s.day===""||isDay(s.day))&&(s.day!==""||s.used===0)&&int(s.used,0,Number.MAX_SAFE_INTEGER)&&int(s.total,0,Number.MAX_SAFE_INTEGER)&&int(s.flips,0,Number.MAX_SAFE_INTEGER)&&
 int(s.step,0,s.unlocked.some(x=>ids("meme").includes(x))?44:3)&&int(s.heroStep,0,180)&&typeof s.heroPending==="boolean"&&(!s.heroPending||s.heroStep===180)&&int(s.heroQueue,0,3)&&typeof s.bonus==="boolean"&&int(s.streak,0,5)&&[null,0,1].includes(s.last)&&Array.isArray(s.badges)&&s.badges.every(x=>typeof x==="string")&&s.heroDays&&typeof s.heroDays==="object"&&Object.entries(s.heroDays).every(([k,v])=>ids("hero").includes(k)&&isDay(v))&&s.first&&typeof s.first==="object"&&Object.entries(s.first).every(([k,v])=>byId(k)&&[0,1].includes(v))&&s.sent&&typeof s.sent==="object"&&Object.entries(s.sent).every(([k,v])=>byId(k)&&int(v,0,Number.MAX_SAFE_INTEGER))&&(s.lastSent===null||int(s.lastSent,0,Number.MAX_SAFE_INTEGER))&&(s.adDay===""||isDay(s.adDay))&&
 (s.preview===null||(byId(s.preview?.id)&&isDay(s.preview.day)&&(s.preview.equipped===undefined||typeof s.preview.equipped==="boolean")))&&s.adEvents&&["request","confirmed","cancelled","unavailable"].every(k=>int(s.adEvents[k],0,Number.MAX_SAFE_INTEGER))&&int(s.intent,0,Number.MAX_SAFE_INTEGER);
}
function migrate(old){
 const s=fresh();
 if(!old||!Array.isArray(old.unlocked)||old.unlocked[0]!=="gold"||!old.unlocked.every(x=>["gold","goose","cat"].includes(x))||new Set(old.unlocked).size!==old.unlocked.length)return s;
 s.unlocked=[...old.unlocked];s.selected=s.unlocked.includes(old.selected)?old.selected:"gold";
 s.day=isDay(old.day)?old.day:"";s.used=s.day&&int(old.used,0,12)?old.used:0;
 const known=s.used+(s.used>=3?3:0);
 s.total=Math.max(known,s.unlocked.length>1?4:0);
 s.step=int(old.step,0,s.unlocked.length===1?3:44)&&s.unlocked.length<3?old.step:0;
 metals(s);return s;
}
function resize(s,size){if(![15,18].includes(size))throw Error("size");s.size=size;return s;}
function visible(s){return active(s).some(x=>x[0]===s.selected)?s.selected:"gold";}
function give(s,id){if(!s.unlocked.includes(id))s.unlocked.push(id);}
function metals(s){if(s.total>=2)give(s,"copper");if(s.total>=15)give(s,"silver");}
function pick(list,rng){const x=rng();if(!(x>=0&&x<1))throw Error("rng");return list[Math.floor(x*list.length)];}
function remain(s,series){return ids(series).filter(id=>!s.unlocked.includes(id)&&active(s).some(x=>x[0]===id));}
function heroTry(s,rng){
 if(!remain(s,"hero").length)return;
 if(s.heroPending){s.heroQueue++;return;}
 ++s.heroStep;
 if(s.heroStep===180){s.heroPending=true;return;}
 if(rng()<.0045){give(s,pick(remain(s,"hero"),rng));s.heroStep=0;}
}
function chooseHero(s,id,rng){
 if(s.size!==18||!s.heroPending||!remain(s,"hero").includes(id))return false;
 give(s,id);s.heroPending=false;s.heroStep=0;
 const q=s.heroQueue;s.heroQueue=0;
 for(let i=0;i<q;i++)heroTry(s,rng);return true;
}
function triesFor(n,bonus){return n<=12?(n===3?4:1):bonus&&[25,50,100].includes(n)?1:0;}
function advance(s,ms,rng,side,played=visible(s)){
 const before=new Set(s.unlocked),d=date(ms);
 s.flips++;
 for(const n of [100,500,1000])if(s.flips===n&&!s.badges.includes("flips-"+n))s.badges.push("flips-"+n);
 if(s.unlocked.includes(played)&&played!=="gold"&&s.first[played]===undefined)s.first[played]=side;
 if(s.unlocked.includes(played)&&ids("hero").includes(played)&&s.heroDays[played]===undefined){
  s.heroDays[played]=d;if(new Set(Object.values(s.heroDays)).size===3&&!s.badges.includes("three-elements"))s.badges.push("three-elements");
 }
 if(s.day&&d<s.day)return [];
 if(s.day!==d){s.day=d;s.used=0;s.streak=0;s.last=null;}
 ++s.used;
 if(s.used<=12){s.streak=s.last===side?Math.min(5,s.streak+1):1;s.last=side;if(s.streak===5&&!s.badges.includes("mirror"))s.badges.push("mirror");}
 const tries=triesFor(s.used,s.bonus),wasPending=s.heroPending;
 for(let i=0;i<tries;i++){
  ++s.total;metals(s);
  const m=remain(s,"meme");
  if(m.length){
   ++s.step;
   const first=!s.unlocked.some(x=>ids("meme").includes(x));
   if(first?s.step>=4:s.step>=45||rng()<.03){give(s,pick(m,rng));s.step=0;}
  }
  if(s.size===18&&!wasPending)heroTry(s,rng);
 }
 if(s.total>=67&&s.unlocked.includes("67")&&!s.badges.includes("67"))s.badges.push("67");
 return s.unlocked.filter(id=>!before.has(id));
}
function sendCard(s,id,ms,confirmed){
 if(!confirmed||!s.unlocked.includes(id)||s.first[id]===undefined||s.sent[id]!==undefined||s.lastSent!==null&&ms-s.lastSent<DAY)return false;
 s.sent[id]=ms;s.lastSent=ms;return true;
}
function requestAd(s,id,ms,status){
 const d=date(ms);
 if(!["confirmed","cancelled","unavailable"].includes(status)||!active(s).some(x=>x[0]===id)||s.unlocked.includes(id)||s.adDay&&d<=s.adDay)return false;
 s.adDay=d;s.adEvents.request++;s.adEvents[status]++;
 if(status==="confirmed")s.preview={id,day:d,equipped:false};
 return true;
}
function preview(s,ms){return s.preview&&s.preview.day===date(ms)&&active(s).some(x=>x[0]===s.preview.id)?s.preview.id:null;}
// Below is a fake, serialized, local QA ledger. Never trusted by Telegram or a server.
function ledger(){return {orders:{},slots:[],pairs:[],limits:{},invite:null,grants:[],seq:0};}
function pay(l,id,actor,status){
 if(!/^demo-\d+$/.test(id)||!["owner","guest1","guest2","guest3","guest4"].includes(actor)||!["create","cancel","success","refund"].includes(status))return false;
 let o=l.orders[id];
 if(status==="create"){if(o)return false;l.orders[id]={actor,status:"pending",price:99};return true;}
 if(!o||o.actor!==actor)return false;
 if(status==="cancel"&&o.status==="pending"){o.status="cancelled";return true;}
 if(status==="success"&&o.status==="pending"){o.status="paid";return true;}
 if(status==="refund"&&o.status==="paid"){o.status="refunded";return true;}
 return false;
}
function ownsPack(l,actor){return Object.values(l.orders).some(o=>o.actor===actor&&o.status==="paid");}
function expire(l,ms){if(l.invite&&ms>=l.invite.expires)l.invite=null;for(const g of l.grants)if(g.status==="active"&&(g.left===0||ms>=g.expires))g.status="expired";}
const guests=["guest1","guest2","guest3","guest4"];
function invite(l,owner,guest,id,ms,owned){
 expire(l,ms);
 if(owner!=="owner"||!guests.includes(guest)||!owned.includes(id)||!["meme","hero"].includes(byId(id)?.[4])||l.invite||l.pairs.some(p=>p.guest===guest&&p.id===id)||[owner,guest].some(a=>l.limits[a]!==undefined&&ms-l.limits[a]<WEEK))return false;
 const existing=l.slots.find(x=>x.guest===guest&&x.removed===null);
 if(!existing&&l.slots.filter(x=>x.removed===null||ms-x.removed<30*DAY).length>=3)return false;
 l.invite={n:++l.seq,owner,guest,id,expires:ms+DAY,accepted:false};return true;
}
function accept(l,n,actor,ms){expire(l,ms);if(l.invite?.n!==n||l.invite.guest!==actor)return false;l.invite.accepted=true;return true;}
function approve(l,n,actor,ms){
 expire(l,ms);const i=l.invite;if(!i||i.n!==n||i.owner!==actor||!i.accepted||[i.owner,i.guest].some(a=>l.limits[a]!==undefined&&ms-l.limits[a]<WEEK))return false;
 if(!l.slots.some(x=>x.guest===i.guest&&x.removed===null))l.slots.push({guest:i.guest,removed:null});
 l.pairs.push({guest:i.guest,id:i.id});l.limits[i.owner]=l.limits[i.guest]=ms;
 l.grants.push({n,id:i.id,guest:i.guest,left:3,expires:ms+DAY,status:"active"});l.invite=null;return true;
}
function decline(l,n,actor,ms){expire(l,ms);if(l.invite?.n!==n||![l.invite.owner,l.invite.guest].includes(actor))return false;l.invite=null;return true;}
function trial(l,n,actor,ms,side){expire(l,ms);const g=l.grants.find(x=>x.n===n&&x.guest===actor&&x.status==="active");if(!g||side!==undefined&&![0,1].includes(side))return false;g.left--;if(side!==undefined)g.lastSide=side;expire(l,ms);return true;}
function remove(l,guest,ms){const slot=l.slots.find(x=>x.guest===guest&&x.removed===null);if(!slot)return false;slot.removed=ms;for(const g of l.grants)if(g.guest===guest&&g.status==="active")g.status="revoked";if(l.invite?.guest===guest)l.invite=null;return true;}
// Simulated policies only; never calls an advertising provider. One mode per scenario.
function policy(mode,{results=0,shown=0,lastShown=null,now=0,newUnlock=false,visible=true,returning=false,alreadyRequested=false}={}){
 if(newUnlock||!visible)return false;
 if(mode==="control")return false;
 if(mode==="voluntary")return returning&&results>=2&&!alreadyRequested;
 if(mode==="native")return shown===0;
 if(mode==="auto10"||mode==="auto15")return results>=20&&shown<2&&(lastShown===null||now-lastShown>=(mode==="auto10"?10:15)*60000);
 return false;
}
// Model of a same-account positive-only free collection merge; not a transport/CAS implementation.
function mergeFree(a,b){
 if(!valid(a)||!valid(b))throw Error("invalid snapshot");
 const s=clone(a),later=b.day>a.day?b:a;
 s.size=Math.max(a.size,b.size);
 for(const id of b.unlocked)give(s,id);
 s.day=later.day;s.used=a.day===b.day?Math.max(a.used,b.used):later.used;
 s.total=Math.max(a.total,b.total);s.flips=Math.max(a.flips,b.flips);
 const ma=a.unlocked.filter(x=>ids("meme").includes(x)).length,mb=b.unlocked.filter(x=>ids("meme").includes(x)).length;
 s.step=ma>mb?a.step:mb>ma?b.step:Math.max(a.step,b.step);
 if(s.unlocked.filter(x=>ids("meme").includes(x)).length>Math.max(ma,mb))s.step=0;
 const ca=a.unlocked.filter(x=>ids("hero").includes(x)).length,cb=b.unlocked.filter(x=>ids("hero").includes(x)).length;
 const source=ca>cb?a:cb>ca?b:a.heroStep>=b.heroStep?a:b;
 s.heroStep=source.heroStep;s.heroPending=source.heroPending;s.heroQueue=source.heroQueue;
 if(s.unlocked.filter(x=>ids("hero").includes(x)).length>Math.max(ca,cb)||!remain(s,"hero").length){s.heroStep=0;s.heroPending=false;s.heroQueue=0;}
 s.badges=[...new Set([...a.badges,...b.badges])];metals(s);
 return s;
}
function compare(rows){return rows.map(x=>({mode:x.mode,active:x.active,fast:x.active>0&&Number.isFinite(x.fastCount)?x.fastCount/x.active:null,d7:x.mature>0&&Number.isFinite(x.returned)?x.returned/x.mature:null,revenue:x.active>0&&Number.isFinite(x.actualRevenue)?x.actualRevenue/x.active:null}));}
const api=Object.freeze({CATALOG,byId,ids,active,date,valid,clone,fresh,migrate,resize,visible,remain,advance,chooseHero,triesFor,sendCard,requestAd,preview,ledger,pay,ownsPack,expire,invite,accept,approve,decline,trial,remove,policy,mergeFree,compare,DAY,WEEK});
if(typeof module==="object"&&module.exports)module.exports=api;else root.CoinFlipQA234=api;
})(globalThis);
