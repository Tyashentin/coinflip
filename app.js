// Только память текущей страницы. Время от начала навигации.
const events = [];
let firstResultMs = null, lastResultMs = null;
let gaps = 0, gapMs = 0, ignored = 0, interrupted = 0;
const days = {}, coinDays = {};
function report(){
  const platform = ["android","ios","tdesktop","macos","weba","webk"].includes(tg?.platform)
    ? tg.platform : tg ? "other" : "browser";
  return {version:18, variant:"r234-qa", build:qaBuild, platform, source:tg ? "telegram" : "browser",
    openedUTC:new Date(performance.timeOrigin).toISOString().slice(0,10),
    elapsedMs:Math.round(performance.now()), firstResultMs,
    completed:counts[0]+counts[1], days:{...days}, coinDays:Object.fromEntries(Object.entries(coinDays).map(([d,c])=>[d,{...c}])), ignored, interrupted, gaps, gapMs, qaFeatures:{size:album?.size??15,unlocked:album?.unlocked?.length??1,adEvents:{...album?.adEvents},purchaseIntent:album?.intent??0}};
}
function logQA(event,completedAt){
  if(!qaMode) return;
  try { recordEvent(event,completedAt); } catch { /* Диагностика не блокирует бросок. */ }
}
function recordEvent(event,completedAt=Date.now()){
  const ms = Math.round(performance.now());
  if(event === "flip_result" && firstResultMs === null) firstResultMs = ms;
  if(event==="flip_result"){
    lastResultMs=ms;
    const day=new Date(completedAt).toISOString().slice(0,10);
    days[day]=(days[day]||0)+1;
    const skin=E.byId(coin.dataset.skin)?coin.dataset.skin:"gold";
    const row=coinDays[day]??(coinDays[day]={});
    row[skin]=(row[skin]||0)+1;
  }
  if(event==="flip_start" && lastResultMs!==null){
    gaps++;
    gapMs+=ms-lastResultMs;
    lastResultMs=null;
  }
  if(event==="tap_ignored") ignored++;
  if(event==="animation_interrupted") interrupted++;
  if(events.length >= 4096) events.shift();
  events.push(Object.freeze({event, ms, completed: counts[0]+counts[1]}));
}

const $ = selector => document.querySelector(selector);
const coin = $("#coin");
const words = {
  ru:["Орёл","Решка","Орёл или решка?","Монета в воздухе…","Шансы равны • 50 / 50","Подбросить","Поделиться","Звук","Сначала опубликуйте приложение или укажите ссылку в app.js"],
  en:["Heads","Tails","Heads or tails?","Flipping…","Equal odds • 50 / 50","Flip coin","Share","Sound","Publish the app or set its link in app.js first"]
};
let language = String(navigator.language||"ru").startsWith("ru") ? "ru" : "en";
let result = 2, busy = false, enabled = true, audio, tg, manual = false;
const counts = [0,0];

const pilot = true;
const E=window.CoinFlipQA234;
const skins=E.CATALOG;
const tr=(ru,en)=>language==="ru"?ru:en;
const name=id=>E.byId(id)?.[language==="ru"?1:2]??id;
// Exact original meme atlas cells. The other slots have no verified original yet.
const atlasTop=Object.freeze(["24 5 488 491","512 5 488 491"]);
const middle=Object.freeze(["24 493 488 495","512 493 488 495"]);
const bottom=Object.freeze(["20 986 492 504","512 986 492 504"]);
const artManifest=Object.freeze({
 goose:{file:"skins/1.webp",boxes:atlasTop}, "67":{file:"skins/1.webp",boxes:middle},cat:{file:"skins/1.webp",boxes:bottom},
 waited:{file:"skins/2.webp",boxes:atlasTop},gigachad:{file:"skins/2.webp",boxes:middle},capybara:{file:"skins/2.webp",boxes:bottom},
 raccoon:{file:"skins/4.webp",boxes:atlasTop},neuron:{file:"skins/4.webp",boxes:middle},stone:{file:"skins/4.webp",boxes:bottom}
});
const originalArt=id=>id==="gold"||Boolean(artManifest[id]);
const sheets=new Map(),failedSheets=new Set();
const unavailable=id=>Boolean(artManifest[id]&&failedSheets.has(artManifest[id].file));
let previewTransient=null,landingSide=0;
const effectiveSkin=()=>previewTransient??(album.preview?.equipped&&E.preview(album,Date.now())||E.visible(album));
function medallion(id,back=false){
  const meta=artManifest[id],side=back?1:0;
  if(meta&&!unavailable(id))return '<svg data-coin="'+id+'" data-side="'+side+'" viewBox="'+meta.boxes[side]+'" preserveAspectRatio="none" aria-hidden="true" style="width:100%;height:100%;margin:0;border-radius:50%;overflow:hidden;filter:none"><image href="'+meta.file+'" width="1024" height="1536"/></svg>';
  const row=E.byId(id);if(!row)throw Error("Unknown artwork");
  const hero=row[4]==="hero", metal=row[4]==="metal",yes=hero?back:!back;
  // Neutral named fallback, clearly marked — not a replacement for the original art.
  const mark=metal?(back?"1":row[5]):row[5];
  return '<svg data-coin="'+id+'" data-side="'+side+'" data-source="qa-missing" viewBox="0 0 200 200" aria-hidden="true" style="width:100%;height:100%;margin:0;border-radius:50%;overflow:hidden;filter:none"><circle cx="100" cy="100" r="96" fill="'+row[3]+'" stroke="#e8dbbe" stroke-width="3"/><circle cx="100" cy="100" r="85" fill="#131827" stroke="#fff1cc" stroke-width="2"/><text x="100" y="48" text-anchor="middle" fill="'+row[3]+'" stroke="none" font-size="15" font-weight="bold">COINFLIP</text><text x="100" y="113" text-anchor="middle" fill="'+row[3]+'" stroke="none" font-family="system-ui" font-size="49" font-weight="bold">'+mark+'</text><text x="100" y="145" text-anchor="middle" fill="#fff" stroke="none" font-size="22" font-weight="bold">'+(yes?"✓":"✕")+'</text><text x="100" y="168" text-anchor="middle" fill="#fff" stroke="none" font-size="14">QA</text></svg>';
}

function randomReward(){return crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;}
let album,albumKey,volatile=false;
function ensureSheet(id){
 const file=artManifest[id]?.file;
 if(!file||sheets.has(file)||failedSheets.has(file))return;
 const img=new Image();sheets.set(file,img);
 img.onerror=()=>{failedSheets.add(file);if(!busy){paint();render();}};
 img.src=file;
}

const unsavedAlbums=new Map();
let readBlocked=false;
function currentAlbumKey(){
  const sdk=window.Telegram?.WebApp;
  const id=sdk?.initDataUnsafe?.user?.id;
  if(typeof sdk?.initData==="string" && sdk.initData.length &&
      Number.isSafeInteger(id) && id>0) return "coinflip.r234.qa.v1."+id;
  if(sdk && (sdk.initData || (sdk.platform && sdk.platform!=="unknown"))) return null;
  return "coinflip.r234.qa.v1.local";
}
function loadAlbum(key){
  albumKey=key;volatile=key===null;readBlocked=false;album=E.fresh();
  if(unsavedAlbums.has(key)){const u=unsavedAlbums.get(key);album=u.album;readBlocked=u.readBlocked;volatile=true;}
  else if(key!==null)try{
    const raw=localStorage.getItem(key);
    if(raw===null){
      const old=localStorage.getItem(key.replace("r234.qa","r1.qa"));
      if(old!==null)album=E.migrate(JSON.parse(old));
    }else{
      const a=JSON.parse(raw);
      if(E.valid(a))album=a;
      else {readBlocked=true;volatile=true;album=E.migrate(a);}
    }
  }catch{readBlocked=true;volatile=true;}
  E.resize(album,18); // Full ordinary catalog, including upgrades from the prior 15-coin QA save.
  demoLedger=E.ledger();demoOrder=null;labMessage="";labTimeOffset=0;previewTransient=null;
  paint();
}
function saveAlbum(){
  if(albumKey===null) return;
  try{
    if(readBlocked) throw Error("Storage read unavailable");
    localStorage.setItem(albumKey,JSON.stringify(album));
    unsavedAlbums.delete(albumKey);
    volatile=false;
  }catch{
    volatile=true;
    unsavedAlbums.set(albumKey,{album,readBlocked});
  }
}
function syncAlbumIdentity(){
  if(busy) return false; // A completed toss belongs to its start context.
  const key=currentAlbumKey();
  if(album && key===albumKey) return false;
  if($("#sheet").open) $("#sheet").close();
  if($("#qa-lab").open) $("#qa-lab").close();
  loadAlbum(key);
  return true;
}
function paint(){
  coin.style.transform=pose(result===1?193:13,-12,0);
  const id=effectiveSkin();ensureSheet(id);coin.dataset.skin=id;
  coin.querySelectorAll(".face").forEach((node,i)=>{
    if(!node.original)node.original=node.firstElementChild.cloneNode(true);
    const svg=id==="gold"?node.original.cloneNode(true):(()=>{
      const holder=document.createElement("span");holder.innerHTML=medallion(id,i);return holder.firstElementChild;
    })();
    // Replace both SVG faces by real DOM nodes; preserve the shine and 3D geometry.
    if(svg)node.firstElementChild.replaceWith(svg);
  });
}

function drawAlbum(){
  const ru=language==="ru", n=album.unlocked.length;
  $("#album").textContent=(ru?"Коллекция":"Collection")+"  "+nForSize()+"/"+album.size;
  $("#album").disabled=busy;
  $("#albumTitle").textContent=ru?"Мои монеты":"My coins";
  $("#close").ariaLabel=ru?"Закрыть":"Close";
  updateTracker(ru,n);
  if(!$("#sheet").open) return;
  const list=$("#choices");
  list.replaceChildren();
  for(const [id,r,e,color,series] of E.active(album)){
    const button=document.createElement("button");
    const owned=album.unlocked.includes(id),active=id===effectiveSkin();
    button.disabled=busy;
    button.className=active?"chosen":"";
    button.dataset.coin=id;
    button.style.setProperty("--accent",color);
    const icon=eagle;
    button.innerHTML='<svg viewBox="30 30 140 140" aria-hidden="true"><circle cx="100" cy="100" r="66" fill="'+color+'" stroke="#fff0bc" stroke-width="4"/>'+icon+'</svg><span>'+(ru?r:e)+'</span><small>'+(active?(ru?"Выбрано":"Selected"):owned?(ru?"Выбрать":"Use"):album.heroPending&&series==="hero"?(ru?"Получить":"Claim"):(ru?"Примерить":"Try on"))+'</small>';
    if(id!=="gold"){
      ensureSheet(id);
      const preview=document.createElement("span");
      preview.style.cssText="width:52px;height:52px;flex:none";
      preview.innerHTML=medallion(id);
      button.firstElementChild.replaceWith(preview);
    }
    const owner=albumKey;
    button.onclick=()=>{
      if(busy)return;
      init();
      if(owner!==albumKey)return;
      if(!owned && album.heroPending && series==="hero" && album.size===18){
        E.chooseHero(album,id,randomReward);previewTransient=null;album.selected=id;if(album.preview)album.preview.equipped=false;saveAlbum();paint();$("#sheet").close();render();return;
      }
      if(!owned){
        // QA preview persists in this session and actually flips that coin.
        // Do not grant ownership or write the selected ID into storage.
        previewTransient=id;paint();$("#sheet").close();render();return;
      }
      previewTransient=null;
      album.selected=id;if(album.preview)album.preview.equipped=false;saveAlbum();paint();$("#sheet").close();render();
    };
    if(!originalArt(id)||unavailable(id)){
      const state=document.createElement("span");state.className="asset-note";state.textContent=tr("Нет исходника","Original missing");button.append(state);
    }
    list.append(button);
  }
}
function nForSize(){return E.active(album).filter(x=>album.unlocked.includes(x[0])).length;}
function updateTracker(ru,n){
  const day=E.date(Date.now()), today=album.day===day?album.used:0;
  const earned=Math.min(today,12)+(today>=3?3:0)+(album.bonus?[25,50,100].filter(x=>today>=x).length:0);
  const remaining=E.remain(album,"meme").length, goal=album.unlocked.some(x=>E.ids("meme").includes(x))?45:4;
  const label=remaining?tr("Мем: до гарантии ","Meme guaranteed in ")+(goal-album.step):tr("Мемы собраны","Memes complete");
  $("#goal").textContent=label;
  $("#meter").max=goal;$("#meter").value=remaining?album.step:goal;$("#meter").setAttribute("aria-label",label);
  $("#daily").textContent=tr("Попытки сегодня · ","Attempts today · ")+earned+"/"+(album.bonus?18:15);
  $("#rules").textContent=(album.day&&day<album.day?tr("Часы отстают. Выдача приостановлена. ","Clock behind. Unlocks paused. "):"")+
    (album.size===18?(album.heroPending?tr("Выберите гарантированную героиню. ","Choose your guaranteed heroine. "):tr("Героини: 0,45%, до гарантии ","Heroines: 0.45%, guaranteed in ")+(180-album.heroStep)+". "):"")+
    tr("Медь: 2, серебро: 15 попыток. Мемы: 3% после первого, гарантия 45. Сброс 00:00 UTC. Недостающие оригиналы помечены в каталоге. ","Copper: 2, silver: 15 attempts. Memes: 3% after first, guaranteed 45. Resets at 00:00 UTC. Missing originals are marked in the catalog. ")+
    (volatile?tr("Сохранение только в этой сессии. ","Session-only storage. "):"")+(failedSheets.size?tr("Атлас недоступен. Открытия сохранены.","Artwork unavailable. Unlocks preserved."):"");
}
function reward(completedAt){
  const found=E.advance(album,completedAt,randomReward,result,coin.dataset.skin);
  saveAlbum();drawAlbum();
  if(found.length)$("section p").textContent=tr("Открыто · ","Unlocked · ")+found.map(name).join(", ");
}

function render(){
  if(pilot && album) $("#album").disabled=busy;
  if(pilot && album && !busy) drawAlbum();
  const w = words[language];
  document.documentElement.lang = language;
  if(qaMode) $("#export").textContent = language==="ru" ? "Скачать отчёт QA" : "Download QA report";
  const row=E.byId(coin.dataset.skin);
  const yes=row?.[4]==="hero"?result===1:result===0;
  const sideLabel=!busy&&result<2&&row?.[4]!=="metal"?tr(yes?"Да":"Нет",yes?"Yes":"No"):"";
  $("h1").textContent = w[busy ? 3 : result]+(sideLabel?" · "+sideLabel:"");
  $("section p").textContent = w[4];
  const preview=previewTransient!==null||Boolean(album.preview?.equipped&&E.preview(album,Date.now()));
  $("#preview-exit").hidden=!preview;
  $("#preview-exit").disabled=busy;
  $("#preview-exit").textContent=tr("Вернуться к открытой монете","Return to owned coin");
  $("#skin-status").textContent=(preview?tr("Примерка · ","Preview · "):"")+name(coin.dataset.skin||"gold")+
    (!originalArt(coin.dataset.skin)||unavailable(coin.dataset.skin)?tr(" · исходник отсутствует"," · original missing"):"")+
    (coin.dataset.skin!=="gold"&&!["goose","cat"].includes(coin.dataset.skin)?tr(" · нейтральный звон (звук не найден)"," · neutral ring (original sound missing)"):"");
  $("#heads").textContent = w[0];
  $("#tails").textContent = w[1];
  $("#lang").textContent = language === "ru" ? "EN" : "RU";
  $("#share").textContent = w[6];
  $("#flip").textContent = w[5];
  $("#stage").ariaLabel = w[5];
  $("#sound").ariaLabel = w[7];
  $("#sound").setAttribute("aria-pressed", enabled);
  $("#lab-open").textContent=tr("QA · R3 / R4","QA · R3 / R4");
  document.querySelectorAll(".row b").forEach((el,n)=>el.textContent=counts[n]);
}
$("#lang").onclick = () => {
  manual = true;
  language = language === "ru" ? "en" : "ru";
  render();
};
$("#sound").onclick = () => {enabled = !enabled; if(!enabled) mute(); render()};
$("#preview-exit").onclick=()=>{if(!busy){previewTransient=null;if(album.preview)album.preview.equipped=false;saveAlbum();paint();render();}};

// Объёмный край и две чеканные стороны.
for(let z=-6;z<=6;z++){
  const layer = document.createElement("i");
  layer.style.transform = 'translateZ('+z+'px)';
  coin.append(layer);
}
// Рельефные стороны монеты.
const eagle = '<image href="eagle.webp" x="38" y="63" width="124" height="92"/>';
const tails = '<image href="tails.webp" x="31" y="48" width="138" height="111"/>';
[eagle,tails].forEach((mark,n)=>{
  const face = document.createElement("i");
  face.className = "face";
  face.style.transform = 'rotateX('+180*n+'deg) translateZ(7px)';
  face.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true">
    <defs>
      <path id="arc${n}" d="M37 100 A63 63 0 0 1 163 100"/>
    </defs>
    <circle cx="100" cy="100" r="92" stroke-dasharray="0.6 4.2" stroke-width="3"/>
    <circle cx="100" cy="100" r="85"/>
    <text fill="currentColor" stroke="none" font-family="Georgia,serif" font-weight="900" font-size="16" letter-spacing="4"><textPath href="#arc${n}" startOffset="50%" text-anchor="middle">COINFLIP</textPath></text>
    <g class="stamp" style="filter:drop-shadow(0 -1px 0 #fff6bd) drop-shadow(.7px 1.6px .55px #79410b)">
      ${mark}
    </g>
    <path fill="currentColor" stroke="none" d="M100 163 L102 168 L108 169 L103 173 L104 179 L100 176 L96 179 L97 173 L92 169 L98 168Z"/>
  </svg>`;
  const shine=document.createElement("span");
  shine.className="shine";
  face.append(shine);
  coin.append(face);
});
// Касания кромки после броска: время в мс, сила удара, угол относительно покоя.
// Звук и покачивание используют одни и те же моменты касания.
const contacts = [
  [0, 1, -9], [138, .72, 8], [230, .54, -5],
  [298, .43, 3.3], [346, .34, -2.1], [380, .25, 1.3],
  [402, .18, -.7], [416, .12, 0]
];
const settleTime = contacts[contacts.length-1][0];
let speaker;
function mute(){
  if(!speaker) return;
  const previous=speaker;
  speaker=null;
  try { previous.gain.setTargetAtTime(0,audio.currentTime,.002); }
  catch { try {previous.disconnect();}catch{} }
}

// Короткая атака передаёт фактуру поверхности, резонансы — материал монеты.
function strike(ctx, output, at, strength, decay, launch){
  const rate=ctx.sampleRate;
  const click=ctx.createBuffer(1,Math.ceil(rate*.016),rate);
  const data=click.getChannelData(0);
  let prev=0;
  for(let i=0;i<data.length;i++){
    const t=i/rate, noise=Math.random()*2-1;
    const snap=(noise-.58*prev)*.126*Math.exp(-t/.0017);
    const tap=launch ? 0 : .09*Math.sin(2*Math.PI*1120*t)*Math.exp(-t/.0026);
    data[i]=(snap+tap)*strength;
    prev=noise;
  }
  const edge=ctx.createBufferSource();
  edge.buffer=click;
  edge.connect(output);
  edge.start(at);

  // Смена точки удара меняет баланс обертонов, но не высоту звона самой монеты.
  const brightness=.78+Math.random()*.42;
  const modes=[
    [3180,.148,.62], [3203,.065,.41], [5400,.112,.29],
    [7310,.085,.164], [9660,.054,.09], [12250,.027,.05]
  ];
  for(const [hz,volume,duration] of modes){
    if(hz>=rate*.46) continue;
    const tone=ctx.createOscillator(), gain=ctx.createGain();
    const peak=volume*strength*(hz>4000 ? brightness : 1);
    const end=at+duration*decay;
    tone.frequency.value=hz;
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(peak,at+.00055);
    gain.gain.exponentialRampToValueAtTime(peak*.001,end);
    tone.connect(gain).connect(output);
    tone.start(at);
    tone.stop(end);
  }
}

// В одном файле два звука. На отметке 0,5 с начинается приземление.
let recording;
async function loadCoin(){
  if(location.protocol==="file:") return;
  try {
    const response=await fetch("coin.mp3");
    if(!response.ok) return;
    const decoder=new OfflineAudioContext(1,1,48000);
    const buffer=await decoder.decodeAudioData(await response.arrayBuffer());
    if(buffer.duration>=1.05) recording=buffer;
  } catch {
    // Бросок работает и без файла благодаря синтезу ниже.
  }
}
loadCoin();

function playRecording(ctx,output,at,launch,short){
  const source=ctx.createBufferSource();
  source.buffer=recording;
  if(short && !launch){
    const fade=ctx.createGain();
    fade.gain.setValueAtTime(1,at+.07);
    fade.gain.linearRampToValueAtTime(0,at+.13);
    source.connect(fade).connect(output);
  } else {
    source.connect(output);
  }
  source.start(at,launch ? 0 : .5,launch ? .48 : short ? .13 : .60);
}

// Short synthesized calls, routed through the same mute bus as gold.
function callSound(ctx,output,at,id,short){
  const goose=id==="goose";
  const pitch=530;
  const duration=short ? .11 : goose ? .13 : .32;
  for(let i=0;i<(goose&&!short?2:1);i++){
    const start=at+.17*i;
    const tone=ctx.createOscillator(),gain=ctx.createGain();
    tone.type=goose?"triangle":"sine";
    tone.frequency.setValueAtTime(goose?390:pitch,start);
    tone.frequency.exponentialRampToValueAtTime(goose?530-i*70:pitch*1.35,start+duration*.3);
    tone.frequency.exponentialRampToValueAtTime(goose?275:pitch*.76,start+duration);
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(short ? .045 : .09,start+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    tone.connect(gain).connect(output);
    tone.start(start);tone.stop(start+duration);
  }
}
function playCoin(ctx,output,at,launch,short){
  if(pilot && !launch && ["goose","cat"].includes(coin.dataset.skin)){
    strike(ctx,output,at,.45,.12,false);
    callSound(ctx,output,at+.035,coin.dataset.skin,short);
    return;
  }
  if(recording) return playRecording(ctx,output,at,launch,short);
  if(launch){
    strike(ctx,output,at,.34,.09,true);
    strike(ctx,output,at+.016,.8,1.15,true);
    return;
  }
  const hits=short ? contacts.slice(0,1) : contacts;
  for(const [ms,force] of hits){
    strike(ctx,output,at+ms/1000,force,.055+.72*force*force,false);
  }
}

function feedback(event,short=false){
  const launch=event==="launch";
  try {
    if(tg?.isVersionAtLeast("6.1")) tg.HapticFeedback.impactOccurred(launch?"light":"medium");
    else navigator.vibrate?.(launch?10:25);
  } catch {}
  if(!enabled || document.hidden) return;
  if(!launch && short && speaker) mute(); // rapid reduced-motion land: fade launch bus
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume().catch(()=>{});
    if(!speaker){
      speaker=audio.createGain();
      speaker.connect(audio.destination);
    }
    playCoin(audio,speaker,audio.currentTime+.006,launch,short);
  } catch(error){
    console.warn("Coin audio unavailable",error);
  }
}

function settle(t,end){
  const ms=t*settleTime;
  const i=contacts.findIndex(hit=>hit[0]>ms);
  if(i<1) return [end+13,-12,0];
  const [from,,a]=contacts[i-1], [to,,b]=contacts[i];
  const u=(ms-from)/(to-from);
  const tilt=(a+b)/2+(a-b)/2*Math.cos(Math.PI*u);
  const height=16*u*(1-u)*((to-from)/138)**2;
  return [end+13+tilt,-12-tilt*2/3,height];
}

function pose(angle,tilt,height){
  return `translateY(${-height}%) rotateX(${angle}deg) rotateY(${tilt}deg)`;
}

// Монета, отражения и тень движутся по одной временной шкале.
async function motion(duration, sample){
  const frames=[], shadows=[], glints=[];
  const steps=Math.ceil(duration/12);
  for(let i=0;i<=steps;i++){
    const [angle,tilt,height]=sample(i/steps);
    const light=Math.sin((angle-13)*Math.PI/90);
    frames.push({transform:pose(angle,tilt,height)});
    shadows.push({opacity:1-.022*height,transform:'scaleX('+(1+height*.012)+')'});
    glints.push({opacity:Math.max(0,light)*.45});
  }
  $("#shadow").animate(shadows,duration);
  for(const face of coin.querySelectorAll(".shine")) face.animate(glints,duration);
  coin.style.transform=frames[steps].transform;
  await coin.animate(frames,duration).finished;
}

async function flip(){
  if(busy){ logQA("tap_ignored"); return; }
  init();
  if(pilot && !$("#album").hidden && coin.dataset.skin!==effectiveSkin()) paint();
  if(pilot && speaker) mute();
  logQA("flip_start");
  const next = crypto.getRandomValues(new Uint8Array(1))[0] & 1;
  landingSide=next;
  const start = result===1 ? 180 : 0;
  const end = 1440 + next*180;
  busy = true;
  render();
  feedback("launch");
  try {
    if(matchMedia("(prefers-reduced-motion: reduce)").matches){
      await new Promise(resolve=>setTimeout(resolve,150));
      feedback("land",true);
    } else {
      // Разгон, свободный полёт по параболе, касание под углом.
      await motion(80,t=>[start+13-15*t*t,-12-4*t*t,-3*t*t]);
      await motion(900,t=>[
        start-2+(end-start+6)*t,
        -16+10*t+20*Math.sin(Math.PI*t),
        120*t*(1-t)-3*(1-t)
      ]);
      feedback("land");
      await motion(settleTime,t=>settle(t,end));
    }
  } catch(error){
    logQA("animation_interrupted");
    console.warn("Animation interrupted",error);
  } finally {
    coin.style.transform=pose(next*180+13,-12,0);
    const completedAt=Date.now();
    result=next;
    counts[next]++;
    busy=false;
    render();
    logQA("flip_result",completedAt);
    if(pilot) reward(completedAt);
    if(unavailable(effectiveSkin()))paint();
    init();
  }
}
$("#stage").onclick = $("#flip").onclick = flip;
$("#share").onclick = async ()=>{
  const url="https://t.me/FlipMyCoinBot?startapp";
  const link="https://t.me/share/url?url="+encodeURIComponent(url)+"&text=CoinFlip";
  if(tg?.openTelegramLink){
    try {await tg.openTelegramLink(link);return;}catch{}
  }
  if(navigator.share){
    try {await navigator.share({title:"CoinFlip",url});return;}
    catch(e){if(e.name==="AbortError")return;}
  }
  window.open(link,"_blank","noopener");
};
const adStatus = "qa-disabled";
document.addEventListener("visibilitychange",()=>{if(document.hidden)mute();logQA(document.hidden ? "hidden" : "visible");});

function init(){
  const sdk=window.Telegram?.WebApp;
  const changed=pilot && syncAlbumIdentity();
  if(sdk && (sdk.platform!=="unknown" || sdk.initData) && tg!==sdk){
    tg=sdk;
    if(!manual && typeof sdk.initDataUnsafe?.user?.language_code==="string")
      language=sdk.initDataUnsafe.user.language_code.startsWith("ru")?"ru":"en";
    try { tg.ready(); } catch {}
    try { tg.expand(); } catch {}
    render();
  }else if(changed) render();
}
let demoLedger=E.ledger(),demoOrder=null,labMessage="",labTimeOffset=0;
if(pilot){
  syncAlbumIdentity();
  $("#album").hidden=false;
  $("#album").onclick=()=>{if(!busy){init();paint();$("#sheet").showModal();render();}};
  $("#close").onclick=()=>$("#sheet").close();
}
render();
init();
document.querySelector('script[src*="telegram.org/js/"]')?.addEventListener("load",init);
window.addEventListener("focus",init);
window.addEventListener("pageshow",init);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)init();});

// QA hooks are available only in the explicit ?qa=1 mode and never send data.
if(qaMode){
  logQA("app_open");
  $("#export").hidden=false;
  $("#export").onclick=()=>{
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([JSON.stringify(report(),null,2)],{type:"application/json"}));
    link.download="coinflip-qa-"+Date.now()+".json";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  $("header strong").onclick = ()=>{
    const time = firstResultMs === null ? "—" : firstResultMs+" ms";
    $("section p").textContent = language === "ru" ? "QA · Первый результат за "+time.replace("ms","мс") : "QA · First result in "+time;
  };
  Object.defineProperty(window,"__coinflipQA",{
    configurable:false,
    value:Object.freeze({
      state:()=>Object.freeze({
        result, busy, counts:[...counts], language, soundEnabled:enabled,
        ads:adStatus, qaMode, firstResultMs, version:18
      }),
      report,
      events:()=>events.slice(),
      flip
    })
  });
}

// Separate QA sandbox: always a simulation, never a real ad, Stars invoice or guest link.
$("#lab-open").onclick=()=>{if(busy)return;init();drawLab();$("#qa-lab").showModal();};
$("#lab-close").onclick=()=>$("#qa-lab").close();
const nowLab=()=>Date.now()+labTimeOffset;
function drawLab(){
 const owner=albumKey, now=nowLab(), l=demoLedger;
 E.expire(l,now);
 const base=$("#lab-content");base.replaceChildren();
 $("#lab-title").textContent=tr("Тестовая мастерская","QA workshop");
 $("#lab-close").ariaLabel=tr("Закрыть","Close");
 $("#lab-status").textContent=labMessage||tr("Только симуляция. 0 списаний, 0 рекламных показов. Друзья — тестовые аккаунты.","Simulation only. No charges or ad impressions. Friends are test accounts.");
 function section(title,desc){const x=document.createElement("section");const h=document.createElement("h3");h.textContent=title;x.append(h);const p=document.createElement("p");p.textContent=desc;x.append(p);base.append(x);return x;}
 function button(x,title,action,disabled=false){const b=document.createElement("button");b.textContent=title;b.disabled=disabled;b.onclick=()=>{
   if(busy)return;init();if(owner!==albumKey)return;
   try{labMessage=action()===false?tr("Недоступно: условие или лимит.","Unavailable: condition or limit."):tr("QA: действие выполнено.","QA action completed.");}catch{labMessage=tr("QA: ошибка, бросок доступен.","QA error. Flips remain available.");}
   saveAlbum();if($("#qa-lab").open){paint();render();drawLab();}
 };x.append(b);}
 function choose(x,items){const select=document.createElement("select");for(const [v,t] of items){const o=document.createElement("option");o.value=v;o.textContent=t;select.append(o);}x.append(select);return select;}
 const r2=section(tr("R2 · Коллекция и открытка","R2 · Collection & postcard"),
  tr("Прогресс R1 импортируется только на чтение. Недостающие оригиналы отмечены в каталоге. Открытка не отправляется в Telegram.","R1 progress is imported read-only. Missing original artwork is marked in the catalog. No Telegram message is sent."));
 button(r2,album.bonus?tr("Отключить бонус 25/50/100","Disable 25/50/100 bonus"):tr("Эксперимент: 18 попыток","Experiment: 18 attempts"),()=>{
  if(album.day===E.date(Date.now())&&album.used>0)return false;album.bonus=!album.bonus;return true;
 });
 const postcard=E.active(album).filter(x=>album.first[x[0]]!==undefined&&album.sent[x[0]]===undefined);
 if(postcard.length){
  const sel=choose(r2,postcard.map(x=>[x[0],name(x[0])+" · "+words[language][album.first[x[0]]]]));
  button(r2,tr("Отменить предпросмотр","Cancel preview"),()=>true);
  button(r2,tr("Подтвердить открытку (симуляция)","Confirm postcard (simulation)"),()=>E.sendCard(album,sel.value,Date.now(),true));
 }else{const p=document.createElement("p");p.textContent=tr("Открытка появится после броска открытой незолотой монетой.","A postcard appears after a flip with an owned non-gold coin.");r2.append(p);}
 const badges=document.createElement("p");badges.textContent=tr("Награды QA: ","QA badges: ")+(album.badges.join(", ")||"—");r2.append(badges);
 const locked=E.active(album).filter(x=>!album.unlocked.includes(x[0]));
 const r3=section(tr("R3 · Добровольная примерка","R3 · Voluntary preview"),
  tr("Один симулированный запрос за день UTC. В случае успеха — примерка до конца дня, без постоянного открытия. Автопоказ и реальные SDK отключены.","One simulated request per UTC day. Success permits preview until day end, not permanent ownership. Auto ads and real SDKs are disabled."));
 if(locked.length){
  const id=choose(r3,locked.map(x=>[x[0],name(x[0])]));
  for(const [status,title] of [["confirmed",tr("Симулировать успех","Simulate success")],["cancelled",tr("Симулировать отмену","Simulate cancellation")],["unavailable",tr("Симулировать отсутствие рекламы","Simulate no ad")]])button(r3,title,()=>E.requestAd(album,id.value,Date.now(),status),album.adDay>=E.date(Date.now()));
 }
 const allowedPreview=E.preview(album,Date.now());
 if(allowedPreview)button(r3,tr("Примерить ","Preview ")+name(allowedPreview),()=>{
  previewTransient=null;album.preview.equipped=true;paint();render();$("#qa-lab").close();return true;
 });
 if(album.preview?.equipped)button(r3,tr("Вернуться к постоянной монете","Return to owned coin"),()=>{album.preview.equipped=false;return true;});
 const counters=document.createElement("p");counters.textContent=tr("Симуляции: ","Simulations: ")+JSON.stringify(album.adEvents);r3.append(counters);
 const r4=section(tr("R4 · Мастерская за 99 Stars","R4 · Workshop for 99 Stars"),
  tr("3 канта, фон витрины, подпись. Только демонстрация; Stars не списываются, право не существует вне этой вкладки.","3 rims, display backdrop, caption. Demo only; no Stars charged, no entitlement outside this tab."));
 const pack=document.createElement("p");pack.textContent=E.ownsPack(l,"owner")?tr("Тестовый комплект активен ✓","Demo pack active ✓"):tr("Комплект не активирован","Pack inactive");r4.append(pack);
 const swatches=document.createElement("div");swatches.className="qa-swatches";for(const col of ["#f4d07d","#8cd1f0","#df8fb1"]){const chip=document.createElement("span");chip.style.borderColor=col;swatches.append(chip);}r4.append(swatches);
 button(r4,tr("Предпросмотр / хотел бы купить","Preview / interested"),()=>{album.intent++;return true;});
 button(r4,tr("Создать тестовый заказ","Create demo order"),()=>{if(E.ownsPack(l,"owner")||l.orders[demoOrder]?.status==="pending")return false;demoOrder="demo-"+(++l.seq);return E.pay(l,demoOrder,"owner","create");});
 const status=l.orders[demoOrder]?.status;
 button(r4,tr("Симулировать успешную оплату","Simulate successful payment"),()=>E.pay(l,demoOrder,"owner","success"),status!=="pending");
 button(r4,tr("Отмена заказа","Cancel order"),()=>E.pay(l,demoOrder,"owner","cancel"),status!=="pending");
 button(r4,tr("Повтор платежного события (без дубля)","Replay payment event (no duplicate)"),()=>!E.pay(l,demoOrder,"owner","success"),status!=="paid");
 button(r4,tr("Восстановить в симулированном устройстве","Restore on simulated device"),()=>E.ownsPack(E.clone(l),"owner"),!E.ownsPack(l,"owner"));
 button(r4,tr("Симулировать возврат и отзыв","Simulate refund & revoke"),()=>E.pay(l,demoOrder,"owner","refund"),status!=="paid");
 const friends=section(tr("R4 · Круг друзей","R4 · Friends circle"),
  tr("До 3 друзей. Ссылка 24 ч, подтверждение обеими сторонами, 3 гостевых броска или 24 ч. Все действия локальные, без отправки ссылок или передачи монет.","Up to 3 friends. Invite 24h, both sides confirm, 3 guest trials or 24h. All local, no sharing or transfer."));
 const owned=E.active(album).filter(x=>album.unlocked.includes(x[0])&&["hero","meme"].includes(x[4]));
 const guest=choose(friends,["guest1","guest2","guest3","guest4"].map((a,i)=>[a,tr("Тестовый друг ","Demo friend ")+(i+1)]));
 const coinChoice=choose(friends,owned.map(x=>[x[0],name(x[0])]));
 button(friends,tr("Создать приглашение","Create invitation"),()=>E.invite(l,"owner",guest.value,coinChoice.value,nowLab(),album.unlocked),!owned.length||!!l.invite);
 if(l.invite){
 const i=l.invite;
 const info=document.createElement("p");info.textContent=i.guest+" · "+name(i.id)+" · "+(i.accepted?tr("Принято","Accepted"):tr("Ожидает","Pending"));friends.append(info);
 button(friends,tr("Друг принимает","Friend accepts"),()=>E.accept(l,i.n,i.guest,nowLab()),i.accepted);
 button(friends,tr("Проверить пересланную ссылку (отказ)","Test forwarded link (reject)"),()=>!E.accept(l,i.n,"guest4"===i.guest?"guest3":"guest4",nowLab()));
 button(friends,tr("Владелец подтверждает","Owner approves"),()=>E.approve(l,i.n,"owner",nowLab()),!i.accepted);
 button(friends,tr("Отменить / отказ","Cancel / decline"),()=>E.decline(l,i.n,i.guest,nowLab()));
 }
 for(const g of l.grants){const p=document.createElement("p");p.textContent=g.guest+" · "+name(g.id)+" · "+g.status+" · "+g.left+"/3"+(g.lastSide===undefined?"":" · "+words[language][g.lastSide]);friends.append(p);
  if(g.status==="active")button(friends,tr("Гостевой бросок (симуляция)","Guest flip (simulation)"),()=>E.trial(l,g.n,g.guest,nowLab(),crypto.getRandomValues(new Uint8Array(1))[0]&1));
 }
 button(friends,tr("Удалить друга / отозвать доступ","Remove friend / revoke access"),()=>E.remove(l,guest.value,nowLab()),!l.slots.some(x=>x.removed===null));
 button(friends,tr("Симулировать +24 часа","Simulate +24 hours"),()=>{labTimeOffset+=E.DAY;return true;});
 button(friends,tr("Симулировать +7 суток","Simulate +7 days"),()=>{labTimeOffset+=E.WEEK;return true;});
 const data=section(tr("Данные QA","QA data"),
  tr("Сохранения коллекции локальные. Платежи и друзья в памяти; после закрытия стираются. Сравнение рекламной экономики и реальный D7 без данных не вычисляются.","Collection is local. Payments and friends are in memory and disappear after closing. Real revenue and D7 cannot be computed without data."));
 button(data,tr("Очистить только симуляции покупок/друзей","Reset payment/friend simulations only"),()=>{demoLedger=E.ledger();demoOrder=null;labTimeOffset=0;return true;});
}
