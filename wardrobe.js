// Account-scoped local fallback. Read the cloud snapshot before writing anything.
function progressStore(model,user,cloud,notify){
  const key="coinflip.skins.v1."+user;
  const parse=value=>{try{return JSON.parse(value)}catch{return null}};
  let local;
  try{if(user!=="loading")local=parse(localStorage.getItem(key))}catch{}
  let state=model.normalize(local), ready=false,writing=false,dirty=false;
  function flush(){
    if(!cloud||!ready||writing||!dirty)return;
    dirty=false; writing=true;
    try{
      cloud.setItem("coinflip_skins_v1",JSON.stringify(state),error=>{
        writing=false;
        if(!error||dirty)flush();
      });
    }catch{writing=false}
  }
  function save(next){
    state=next;
    try{if(user!=="loading")localStorage.setItem(key,JSON.stringify(state))}catch{}
    dirty=true;flush();
  }
  function sync(){
    if(!cloud)return;
    try{
      cloud.getItem("coinflip_skins_v1",(error,value)=>{
        if(error)return;
        ready=true;
        const merged=model.merge(state,parse(value));
        if(value!==JSON.stringify(merged))save(merged);
        else state=merged;
        notify();
      });
    }catch{}
  }
  return {get:()=>state,save,sync};
}

function wardrobe(model){
  const dialog=$("#album"), grid=$("#items"), button=$("#collection");
  const ru=()=>language==="ru", t=(a,b)=>ru()?a:b;
  const find=id=>model.catalog.find(c=>c.id===id);
  const label=id=>find(id)[language];
  const active=model.groups.flat();
  let store,account,earlyFlips=0,news=[],displayed="gold",loading="",failed="",clips=[],playing;
  const state=()=>store.get();
  const chosen=()=>active.includes(state().selected)?state().selected:"gold";
  const openIds=()=>active.filter(id=>state().ids.includes(id));
  const sprite=i=>"skins/"+(i<15?Math.floor(i/3):["cherry","yuki","regular"][i-15])+".webp";
  function paint(el,i,side){
    if(i===10)side=1-side;
    const x=i<15?(side?93:7):(side?94.5:3.4);
    const y=i<15?[1.25,47.65,93.9][i%3]:(side?32:23);
    el.style.background='url("'+sprite(i)+'") '+x+'% '+y+'% / '+(i<15?'215% auto':'210% 105%');
  }
  function stopSound(){
    if(playing)try{playing.stop()}catch{}
    playing=null;
  }
  function play(ctx,output,side){
    if(!clips[side])return false;
    stopSound();
    playing=ctx.createBufferSource();
    playing.buffer=clips[side];playing.connect(output);playing.start();
    return true;
  }
  async function sounds(i,id){
    if(!enabled||location.protocol==="file:")return;
    try{
      const decoder=new OfflineAudioContext(1,1,48000);
      const buffers=await Promise.all([0,1].map(async n=>{
        const response=await fetch("skins/"+(2*i+n)+".mp3");
        if(!response.ok)throw Error();
        return decoder.decodeAudioData(await response.arrayBuffer());
      }));
      if(displayed===id)clips=buffers;
    }catch{} // Original coin audio is always available as a fallback.
  }
  function draw(id){
    displayed=id;clips=[];stopSound();
    coin.classList.toggle("custom",id!=="gold");
    const i=find(id).i;
    coin.querySelectorAll(".face").forEach((face,n)=>{
      if(id==="gold")face.style.removeProperty("background");
      else paint(face,i,n);
    });
    if(id!=="gold")sounds(i,id);
  }
  function apply(){
    const id=chosen();
    if(failed===id&&!busy&&displayed!=="gold")draw("gold");
    if(busy||id===displayed||loading===id||failed===id)return;
    if(id==="gold"){draw(id);return}
    loading=id;
    const image=new Image();
    image.onload=()=>{
      if(loading!==id)return;
      loading="";
      if(chosen()===id&&!busy){draw(id);render()}
    };
    image.onerror=()=>{
      if(loading!==id)return;
      loading="";
      if(chosen()===id){failed=id;if(!busy)draw("gold");render()}
    };
    image.src=sprite(find(id).i);
  }
  function accountFor(sdk){
    const id=sdk?.initDataUnsafe?.user?.id;
    const user=id?String(id):(!sdk&&location.hash.includes("tgWebAppData=")?"loading":"browser");
    if(user===account)return;
    account=user;news=[];failed="";loading="";
    if(!busy)draw("gold");
    const cloud=id&&sdk?.isVersionAtLeast?.("6.9")?sdk.CloudStorage:null;
    store=progressStore(model,user,cloud,()=>{if(account===user){apply();render();if(dialog.open)list()}});
    if(earlyFlips){
      let next=store.get();
      for(let i=0;i<earlyFlips;i++)next=model.advance(next);
      earlyFlips=0;
      news=next.ids.filter(id=>!state().ids.includes(id));
      store.save(next);
    }
    store.sync();apply();
  }
  function update(){
    if(!store)return;
    const n=openIds().length;
    $("#collectionTitle").textContent=t("Коллекция","Collection");
    $("#owned").textContent=n+" / "+active.length;
    const pick=state().pending&&model.groups[2].length;
    const line=account==="loading"?t("Синхронизация…","Syncing…"):pick?t("Выбрать героиню","Choose a heroine"):
      news.length?t("Открыто · ","Unlocked · ")+label(news[0])+(news.length>1?" +"+(news.length-1):""):
      failed===chosen()?t("Ошибка загрузки · Повторить","Load failed · Retry"):
      label(displayed);
    $("#notice").textContent=line;
    button.classList.toggle("new",Boolean(news.length||pick));
    if(displayed!=="gold"&&!busy&&result<2){
      const yes=displayedGroup()===2?result===1:result===0;
      $("h1").textContent+=" · "+(yes?t("Да","Yes"):t("Нет","No"));
    }
    apply();
  }
  function displayedGroup(){return find(displayed).group}
  function onFlip(){
    if(account==="loading"){
      earlyFlips=Math.min(earlyFlips+1,12);
      return true;
    }
    const prev=state(),s=model.advance(prev);
    if(s.day!==prev.day||s.total!==prev.total)store.save(s);
    news=s.ids.filter(id=>!prev.ids.includes(id));
    return news.length>0||(!prev.pending&&s.pending);
  }
  function list(){
    const s=model.normalize(state()),used=s.daily+(s.daily>=3?3:0);
    $("#albumName").textContent=t("Коллекция","Collection");
    $("#albumCount").textContent=openIds().length+" / "+active.length;
    $("#exit").ariaLabel=t("Закрыть","Close");
    $("#attempts").textContent=t("Попытки сегодня","Today's chances");
    $("#used").textContent=used+" / 15";
    $("#bar").style.width=used/15*100+"%";
    $("#rules").textContent=t("Первые 12 бросков в сутки дают по попытке, третий — ещё три. Обновление в 00:00 UTC. Броски без ограничений, шансы 50/50.","The first 12 flips each day give one chance each, plus three extra on flip 3. Resets at 00:00 UTC. Unlimited 50/50 flips.");
    grid.replaceChildren();
    model.groups.forEach((ids,g)=>{
      if(!ids.length)return;
      const missing=model.missing(s,g);
      const first=missing.length===ids.length;
      const title=document.createElement("h3");
      title.textContent=[t("Металлы","Metals"),t("Мемы","Memes"),t("Героини","Heroines")][g];
      const info=document.createElement("div");
      info.className="hint";
      const left=g===1?45-s.meme:180-s.hero;
      info.textContent=!missing.length?t("Серия собрана","Series complete"):
        g===0?t("Медь на 2-й попытке, серебро на 15-й","Copper at 2 chances, silver at 15"):
        g===1&&first?t("Первый мем на 4-й попытке · ","First meme at chance 4 · ")+s.total+"/4":
        g===2&&s.pending?t("Выбери одну из закрытых героинь","Choose a locked heroine"):
        (g===1?"3%":t("0,45%","0.45%"))+t(" за попытку · До гарантии "," per chance · Guaranteed within ")+left;
      const tiles=document.createElement("div");
      tiles.className="tiles";
      grid.append(title,info,tiles);
      for(const id of ids){
        const owned=s.ids.includes(id),claim=!owned&&g===2&&s.pending;
        const card=document.createElement("button");
        card.disabled=!owned&&!claim;
        card.className="tile"+(id===chosen()?" selected":"")+(claim?" claim":"");
        const pic=document.createElement("span");pic.className="portrait";
        paint(pic,find(id).i,0);
        const name=document.createElement("span");name.textContent=label(id);
        const status=document.createElement("small");
        if(news.includes(id))status.dataset.new="1";
        status.textContent=claim?t("Получить","Claim"):!owned?t("Закрыто","Locked"):id===chosen()?t("✓ Выбрано","✓ Selected"):news.includes(id)?t("Новинка","New"):t("Выбрать","Use");
        card.append(pic,name,status);
        card.onclick=()=>{
          if(busy)return;
          if(claim){
            const next=model.choose(state(),id);
            news=next.ids.filter(x=>!state().ids.includes(x));
            store.save(next);list();render();return;
          }
          if(!state().ids.includes(id))return;
          failed="";
          store.save({...state(),selected:id,updated:Date.now()});
          dialog.close();apply();render();
        };
        tiles.append(card);
      }
    });
  }
  button.onclick=()=>{
    if(busy)return;
    clearTimeout(pendingAd);
    if(failed){failed="";apply()}
    list();dialog.showModal();dialog.scrollTop=0;
    const focus=grid.querySelector(".claim")||grid.querySelector(".tile:not(:disabled):not(.selected) small[data-new]");
    if(focus)focus.scrollIntoView({block:"center"});
  };
  $("#exit").onclick=()=>dialog.close();
  dialog.onclose=()=>{news=[];render()};
  return {accountFor,update,onFlip,play,stopSound,
    soundOn(){if(displayed!=="gold"&&!clips.length)sounds(find(displayed).i,displayed)}};
}
