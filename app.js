// Только память текущей страницы. Время от начала навигации.
const events = [];
let firstResultMs = null, lastResultMs = null;
let gaps = 0, gapMs = 0, ignored = 0, interrupted = 0;
const days = {}, coinDays = {};
function report(){
  const platform = ["android","ios","tdesktop","macos","weba","webk"].includes(tg?.platform)
    ? tg.platform : tg ? "other" : "browser";
  return {version:17, variant:"r1-qa", build:qaBuild, platform, source:tg ? "telegram" : "browser",
    openedUTC:new Date(performance.timeOrigin).toISOString().slice(0,10),
    elapsedMs:Math.round(performance.now()), firstResultMs,
    completed:counts[0]+counts[1], days:{...days}, coinDays:Object.fromEntries(Object.entries(coinDays).map(([d,c])=>[d,{...c}])), ignored, interrupted, gaps, gapMs};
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
    const skin=pilot && ["goose","cat"].includes(coin.dataset.skin)?coin.dataset.skin:"gold";
    const row=coinDays[day]??(coinDays[day]={gold:0,goose:0,cat:0});
    row[skin]++;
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
let language = navigator.language.startsWith("ru") ? "ru" : "en";
let result = 2, busy = false, enabled = true, audio, tg, manual = false;
const counts = [0,0];

const pilot = true;
const skins=[
  ["gold","Золото","Gold","#ffd47c"],
  ["goose","Гусь-арбитр","Referee Goose","#7de9cb"],
  ["cat","Кот-протест","Protest Cat","#ffac87"]
];
// The supplied 1024 × 1536 sheet has Yes on the left and No on the right.
const artBoxes=Object.freeze({
  goose:Object.freeze(["24 5 488 491","512 5 488 491"]),
  cat:Object.freeze(["20 986 490 504","512 986 490 504"])
});
function medallion(id,back=false){
  const box=artBoxes[id]?.[back?1:0];
  if(!box) throw Error("Unknown artwork");
  return '<svg viewBox="'+box+'" preserveAspectRatio="none" aria-hidden="true" style="width:100%;height:100%;margin:0;border-radius:50%;overflow:hidden;filter:none"><image href="skins/1.webp" width="1024" height="1536"/></svg>';
}
function progress(state,day,random){
  if(state.unlocked.length===3) return;
  if(state.day && day<state.day) return;
  if(state.day!==day){state.day=day;state.used=0;}
  if(state.used>=12) return;
  const tries=++state.used===3?4:1;
  for(let i=0;i<tries && state.unlocked.length<3;i++){
    state.step++;
    if(state.unlocked.length===1 ? state.step>=4 : state.step>=45 || random()<.03){
      const id=state.unlocked.length===1?(random()<.5?"goose":"cat"):state.unlocked.includes("cat")?"goose":"cat";
      state.unlocked.push(id);
      state.step=0;
    }
  }
}
function randomReward(){return crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;}
let album,albumKey,volatile=false, sheetImage, sheetFailed=false;
function ensureSheet(){
  if(sheetImage || sheetFailed) return;
  sheetImage=new Image();
  sheetImage.onerror=()=>{sheetFailed=true;paint();render();};
  sheetImage.src="skins/1.webp";
}
const unsavedAlbums=new Map();
let readBlocked=false;
function currentAlbumKey(){
  const sdk=window.Telegram?.WebApp;
  const id=sdk?.initDataUnsafe?.user?.id;
  if(typeof sdk?.initData==="string" && sdk.initData.length &&
      Number.isSafeInteger(id) && id>0) return "coinflip.r1.qa.v1."+id;
  if(sdk && (sdk.initData || (sdk.platform && sdk.platform!=="unknown"))) return null;
  return "coinflip.r1.qa.v1.local";
}
function loadAlbum(key){
  albumKey=key;
  volatile=key===null;
  readBlocked=false;
  album={selected:"gold",unlocked:["gold"],day:"",used:0,step:0};
  const unsaved=unsavedAlbums.get(key);
  if(unsaved){
    album=unsaved.album;
    readBlocked=unsaved.readBlocked;
    volatile=true;
  }else if(key!==null)try{
    const a=JSON.parse(localStorage.getItem(key));
    if(a!==null){
      const owns=a && Array.isArray(a.unlocked) && a.unlocked[0]==="gold" &&
        a.unlocked.every(id=>skins.some(s=>s[0]===id)) && new Set(a.unlocked).size===a.unlocked.length;
      const validDate=typeof a?.day==="string" && (a.day==="" ||
        (/^\d{4}-\d{2}-\d{2}$/.test(a.day) && Number.isFinite(Date.parse(a.day+"T00:00:00Z")) &&
        new Date(a.day+"T00:00:00Z").toISOString().slice(0,10)===a.day));
      const maxStep=owns?(a.unlocked.length===1?3:a.unlocked.length===2?44:0):0;
      const validUsed=Number.isInteger(a?.used)&&a.used>=0&&a.used<=12;
      const validStep=Number.isInteger(a?.step)&&a.step>=0&&a.step<=maxStep;
      if(owns && a.unlocked.includes(a.selected) && validDate && validUsed && validStep &&
        (a.day!=="" || (a.used===0&&a.step===0))) album=a;
      else{
        // Keep malformed storage untouched; salvage only valid known rights in memory.
        readBlocked=true;volatile=true;
        if(owns)album={selected:a.unlocked.includes(a.selected)?a.selected:"gold",unlocked:a.unlocked,
          day:new Date().toISOString().slice(0,10),used:12,step:validStep?a.step:0};
      }
    }
  }catch{volatile=true;readBlocked=true;}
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
  loadAlbum(key);
  return true;
}
function paint(){
  coin.style.transform=pose(result===1?193:13,-12,0);
  const visibleSkin=sheetFailed?"gold":album.selected;
  if(visibleSkin!=="gold")ensureSheet();
  coin.dataset.skin=visibleSkin;
  coin.querySelectorAll(".face").forEach((node,i)=>{
    if(!node.original) node.original=node.firstElementChild.cloneNode(true);
    node.firstElementChild.outerHTML=visibleSkin==="gold"?node.original.outerHTML:medallion(visibleSkin,i);

  });
}
function drawAlbum(){
  const ru=language==="ru", n=album.unlocked.length;
  $("#album").textContent=(ru?"Коллекция":"Collection")+"  "+n+"/3";
  $("#album").disabled=busy;
  $("#albumTitle").textContent=ru?"Мои монеты":"My coins";
  $("#close").ariaLabel=ru?"Закрыть":"Close";
  updateTracker(ru,n);
  if(!$("#sheet").open) return;
  const list=$("#choices");
  list.replaceChildren();
  for(const [id,r,e,color] of skins){
    const button=document.createElement("button");
    const owned=album.unlocked.includes(id),active=id===album.selected;
    button.disabled=sheetFailed && id!=="gold";
    button.className=active?"chosen":"";
    button.style.setProperty("--accent",color);
    const icon=eagle;
    button.innerHTML='<svg viewBox="30 30 140 140" aria-hidden="true"><circle cx="100" cy="100" r="66" fill="'+color+'" stroke="#fff0bc" stroke-width="4"/>'+icon+'</svg><span>'+(ru?r:e)+'</span><small>'+(active?(ru?"Выбрано":"Selected"):owned?(ru?"Выбрать":"Use"):(ru?"Примерить":"Try on"))+'</small>';
    if(id!=="gold" && !sheetFailed){
      const preview=document.createElement("span");
      preview.style.cssText="width:52px;height:52px;flex:none";
      preview.innerHTML=medallion(id);
      button.firstElementChild.replaceWith(preview);
    }
    const owner=albumKey;
    button.onclick=()=>{
      if(busy || (sheetFailed && id!=="gold"))return;
      init();
      if(owner!==albumKey)return;
      if(!owned){
        const previous=album.selected;
        album.selected=id;paint();album.selected=previous;
        $("h1").textContent=ru?"Примерка":"Preview";
        coin.style.transform=pose(13,-12,0);
        setTimeout(()=>{
          if(!busy && coin.dataset.skin!==album.selected && coin.dataset.skin===id){
            coin.style.transform=pose(193,-12,0);
          }
        },1200);
        setTimeout(()=>{
          if(!busy && coin.dataset.skin!==album.selected && coin.dataset.skin===id){
            paint();coin.style.transform=pose(result===1?193:13,-12,0);render();
          }
        },2500);
        $("#sheet").close();
        $("p").textContent=ru?"Обе стороны · без броска":"Both sides · no flip";
        return;
      }
      album.selected=id;saveAlbum();paint();$("#sheet").close();render();
    };
    list.append(button);
  }
}
function updateTracker(ru,n){
  const goal=n===1?4:45;
  const day=new Date().toISOString().slice(0,10);
  const clockBehind=Boolean(album.day && day<album.day);
  const today=album.day===day?album.used:0;
  const earned=today+(today>=3?3:0);
  const label=n===3?(ru?"Коллекция собрана":"Collection complete"):
    (ru?"До гарантии осталось — ":"Attempts until guaranteed unlock · ")+(goal-album.step);
  $("#goal").textContent=label;
  $("#meter").max=n===3?3:goal;
  $("#meter").value=n===3?3:album.step;
  $("#meter").setAttribute("aria-label",label);
  $("#daily").textContent=n===3?(ru?"Открыты все 3 монеты":"All 3 coins unlocked"):
    clockBehind?(ru?"Попытки приостановлены до ":"Attempts paused until ")+album.day+" UTC":
    (ru?"Попытки сегодня · ":"Attempts today · ")+earned+"/15";
  $("#rules").textContent=(n===3?"":
    (n===2?(ru?"Шанс за попытку — 3%. ":"3% chance per attempt. "):"")+
    (clockBehind?(ru?"Дата устройства раньше сохранённой. Броски без ограничений.":"Device date is earlier than the saved date. Keep flipping for free."):today===12?(ru?"Новые попытки в 00:00 UTC. Броски без ограничений.":"Attempts reset at 00:00 UTC. Keep flipping for free."):
    (ru?"Первые 12 бросков дня дают по попытке. За третий ещё +3. Сброс в 00:00 UTC.":"One attempt per flip for the first 12 flips. Flip three adds 3 extra. Resets at 00:00 UTC.")))+
    (albumKey===null?(ru?" Аккаунт не определён; открытия этой сессии не переносятся.":" Account unknown; session unlocks will not transfer."):volatile?(ru?" Прогресс только в этой вкладке.":" Session only."):"")+
    (sheetFailed?(ru?" Оформление недоступно; золото и открытия сохранены.":" Artwork unavailable; gold and unlocks preserved."):"");
}
function reward(completedAt){
  const before=album.unlocked.length;
  progress(album,new Date(completedAt).toISOString().slice(0,10),randomReward);
  saveAlbum();drawAlbum();
  if(album.unlocked.length>before){
    const names=skins.filter(s=>album.unlocked.slice(before).includes(s[0])).map(s=>s[language==="ru"?1:2]);
    $("p").textContent=(language==="ru"?"Открыто · ":"Unlocked · ")+names.join(", ");
  }
}

function render(){
  if(pilot && album) $("#album").disabled=busy;
  if(pilot && album && !busy) drawAlbum();
  const w = words[language];
  document.documentElement.lang = language;
  if(qaMode) $("#export").textContent = language==="ru" ? "Скачать отчёт QA" : "Download QA report";
  const sideLabel=pilot && !busy && result<2 && ["goose","cat"].includes(coin.dataset.skin) ? (language==="ru"?(result?"Нет":"Да"):(result?"No":"Yes")) : "";
  $("h1").textContent = w[busy ? 3 : result]+(sideLabel?" · "+sideLabel:"");
  $("p").textContent = w[4];
  $("#heads").textContent = w[0];
  $("#tails").textContent = w[1];
  $("#lang").textContent = language === "ru" ? "EN" : "RU";
  $("#flip").textContent = w[5];
  $("#stage").ariaLabel = w[5];
  $("#sound").ariaLabel = w[7];
  $("#sound").setAttribute("aria-pressed", enabled);
  document.querySelectorAll("b").forEach((el,n)=>el.textContent=counts[n]);
}
$("#lang").onclick = () => {
  manual = true;
  language = language === "ru" ? "en" : "ru";
  render();
};
$("#sound").onclick = () => {enabled = !enabled; if(!enabled) mute(); render()};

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
  const duration=short ? .11 : goose ? .13 : .32;
  for(let i=0;i<(goose&&!short?2:1);i++){
    const start=at+.17*i;
    const tone=ctx.createOscillator(),gain=ctx.createGain();
    tone.type=goose?"triangle":"sine";
    tone.frequency.setValueAtTime(goose?390:530,start);
    tone.frequency.exponentialRampToValueAtTime(goose?530-i*70:890,start+duration*.3);
    tone.frequency.exponentialRampToValueAtTime(goose?275:410,start+duration);
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(short ? .045 : .09,start+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    tone.connect(gain).connect(output);
    tone.start(start);tone.stop(start+duration);
  }
}
function playCoin(ctx,output,at,launch,short){
  if(pilot && !launch && coin.dataset.skin!=="gold"){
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
  if(pilot && !$("#album").hidden && coin.dataset.skin!==album.selected) paint();
  if(pilot && speaker) mute();
  logQA("flip_start");
  const next = crypto.getRandomValues(new Uint8Array(1))[0] & 1;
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
    if(sheetFailed)paint();
    init();
  }
}
$("#stage").onclick = $("#flip").onclick = flip;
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
if(pilot){
  syncAlbumIdentity();
  $("#album").hidden=false;
  $("#album").onclick=()=>{if(!busy){init();ensureSheet();paint();$("#sheet").showModal();render();}};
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
    $("p").textContent = language === "ru" ? "QA · Первый результат за "+time.replace("ms","мс") : "QA · First result in "+time;
  };
  Object.defineProperty(window,"__coinflipQA",{
    configurable:false,
    value:Object.freeze({
      state:()=>Object.freeze({
        result, busy, counts:[...counts], language, soundEnabled:enabled,
        ads:adStatus, qaMode, firstResultMs, version:17
      }),
      report,
      events:()=>events.slice(),
      flip
    })
  });
}
