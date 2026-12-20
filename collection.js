// Reward logic is independent of the flip outcome. The pilot uses the same IDs.
function createCollection(pilot = false) {
  const catalog = [
    ["copper","Медь","Copper"], ["silver","Серебро","Silver"], ["gold","Золото","Gold"],
    ["goose","Гусь-арбитр","Referee Goose"], ["67","67 · Six Seven","67 · Six Seven"],
    ["cat","Кот подаёт протест","Objection Cat"], ["skull","Дождался","Still Waiting"],
    ["chad","Гигачад","Gigachad"], ["capy","Капибара выходного дня","Weekend Capybara"],
    ["pizza","Последний кусок","Last Slice"], ["shrimp","Креветка за ноутбуком","Laptop Shrimp"],
    ["frog","Жаба с чеком","Frog with the Bill"], ["raccoon","Енот-полоскун","Raccoon"],
    ["nerve","Последняя нервная клетка","Last Nerve"], ["stone","Каменное лицо","Stone Face"],
    ["cherry","Cherry","Cherry"], ["yuki","Yuki","Yuki"], ["sakura","Sakura","Sakura"]
  ].map(([id,ru,en],i)=>({id,ru,en,i,group:i<3?0:i<15?1:2}));
  const all = catalog.map(c=>c.id);
  const groups = [["gold","copper","silver"],all.slice(3,15),all.slice(15)];
  if(pilot) groups.splice(0,3,["gold"],["goose","cat"],[]);
  const missing = (s,g)=>groups[g].filter(id=>!s.ids.includes(id));
  const today = ()=>new Date().toISOString().slice(0,10);
  const integer = (n,max=1e9)=>Number.isSafeInteger(n)&&n>0?Math.min(n,max):0;
  function normalize(data,day=today()){
    const s=data?.v===1?data:{};
    const ids=all.filter(id=>id==="gold" || (Array.isArray(s.ids)&&s.ids.includes(id)));
    const total=integer(s.total);
    if(!pilot){
      if(total>=2&&!ids.includes("copper")) ids.push("copper");
      if(total>=15&&!ids.includes("silver")) ids.push("silver");
    }
    const pending=!!s.pending && all.slice(15).some(id=>!ids.includes(id));
    return {v:1,ids,total,day,daily:s.day===day?integer(s.daily,12):0,
      meme:integer(s.meme,44),hero:pending?0:integer(s.hero,179),pending,
      queued:pending?integer(s.queued):0,
      selected:ids.includes(s.selected)?s.selected:"gold",updated:integer(s.updated,Number.MAX_SAFE_INTEGER)};
  }
  function merge(local,remote,day=today()){
    const a=normalize(local,day), b=normalize(remote,day);
    const joined={...(a.updated>=b.updated?a:b),ids:[...new Set([...a.ids,...b.ids])],
      total:Math.max(a.total,b.total),daily:Math.max(a.daily,b.daily)};
    for(const [key,ids] of [["meme",all.slice(3,15)],["hero",all.slice(15)]]){
      const count=s=>ids.filter(id=>s.ids.includes(id)).length;
      const left=count(a),right=count(b),same=left===right;
      const best=left>right?a:b;
      joined[key]=same?Math.max(a[key],b[key]):best[key];
      if(key==="hero"){
        joined.pending=same?a.pending||b.pending:best.pending;
        joined.queued=same?Math.max(a.queued,b.queued):best.queued;
      }
    }
    return normalize(joined,day);
  }
  const random=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;
  function heroTrial(s,rng){
    const pool=missing(s,2);
    if(!pool.length) return;
    if(s.pending){s.queued++;return}
    if(++s.hero>=180 && pool.length>1){s.pending=true;s.hero=0;return}
    if(s.hero>=180 || rng()<.0045){
      s.ids.push(pool[Math.floor(rng()*pool.length)]);
      s.hero=0;
    }
  }
  function advance(state,day=today(),rng=random){
    const s=normalize(state,day);
    if(s.daily===12||groups.every((_,i)=>!missing(s,i).length)) return s;
    const trials=++s.daily===3?4:1;
    for(let i=0;i<trials;i++){
      s.total++;
      if(!pilot&&s.total===2)s.ids.push("copper");
      if(!pilot&&s.total===15)s.ids.push("silver");
      const pool=missing(s,1);
      if(pool.length){
        const first=pool.length===groups[1].length;
        const win=first?s.total>=4:++s.meme>=45||rng()<.03;
        if(win){s.ids.push(pool[Math.floor(rng()*pool.length)]);s.meme=0}
      }
      heroTrial(s,rng);
    }
    return s;
  }
  function choose(state,id,day=today(),rng=random){
    const s=normalize(state,day);
    if(!s.pending||!missing(s,2).includes(id)) return s;
    s.ids.push(id);s.pending=false;
    const count=s.queued;s.queued=0;
    for(let i=0;i<count&&missing(s,2).length;i++)heroTrial(s,rng);
    return s;
  }
  return {catalog,groups,missing,today,normalize,merge,advance,choose};
}
if(typeof module!=="undefined")module.exports=createCollection;
