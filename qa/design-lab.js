"use strict";
const $=id=>document.getElementById(id);
const names={gold:["Золото","Gold"],goose:["Гусь","Goose"],cat:["Кот","Cat"],
  waited:["Дождался","Waited"],raccoon:["Енот","Raccoon"],capybara:["Капибара","Capybara"]};
const ids=Object.keys(names);
// User-supplied source sheets at e71721ea6dccc2a6a937814c25b17b07b374f222.
const crops={goose:[1,252],cat:[1,1241],waited:[2,252],capybara:[2,1241],raccoon:[4,252]};
const imported=Object.create(null);
const urls=[];
const $text=(id,t)=>{$(id).textContent=t};
let lang="ru",order=[],index=0,currentSides=[],readability={},flips=0,soundOn=true,muted=false,preview=false,lastSide=0,results={},demo=false,code="",audio=null,ctx=null;
const tr=(ru,en)=>lang==="ru"?ru:en;
const label=k=>names[k][lang==="ru"?0:1];
const shuffle=a=>{
  const b=[...a];
  for(let i=b.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}
  return b;
};
function ready(k){return ["gold","goose","cat"].includes(k)||Boolean(imported[k]?.sound);}
function refresh(){
  const count=ids.filter(ready).length;
  $("start").disabled=count!==6||!/^p\d{2,3}$/.test($("code").value);
  $text("status",count+"/6 материалов / candidates ready. "+(count!==6?"Полный тест пока заблокирован.":""));
}
for(const k of ids.slice(3)){
  const box=document.createElement("fieldset"),legend=document.createElement("legend");
  legend.textContent=names[k].join(" / ");box.append(legend);imported[k]={};
  for(const [field,title,type] of [["sound","Звук / Sound","audio"]]){
    const label=document.createElement("label"),input=document.createElement("input");label.textContent=title;
    input.type="file";input.accept=type+"/*";label.append(input);box.append(label);
    input.onchange=()=>{
      if(imported[k][field])URL.revokeObjectURL(imported[k][field]);
      delete imported[k][field];
      const file=input.files[0];
      if(file&&file.type.startsWith(type+"/")){const url=URL.createObjectURL(file);imported[k][field]=url;urls.push(url)}
      refresh();
    };
  }
  $("uploads").append(box);
}
$("code").oninput=refresh;
function show(section){for(const id of ["setup","read","motion","finish"])$(id).hidden=id!==section;}
function face(node,k,side,size){
  node.className="face"+(size===160?" large":"")+(k==="gold"?" gold":"");
  node.style.backgroundSize="";node.style.backgroundPosition="";
  if(k==="gold")node.style.backgroundImage='url("../'+(side?"tails":"eagle")+'.webp")';
  else if(crops[k]){
    // Same crop coordinates as the supplied application's medallion().
    const [sheet,centerY]=crops[k],scale=size/470,x=(side?751:269)-235,y=centerY-235;
    node.style.backgroundImage='url("../skins/'+sheet+'.webp")';
    node.style.backgroundSize=(1024*scale)+"px "+(1536*scale)+"px";
    node.style.backgroundPosition=(-x*scale)+"px "+(-y*scale)+"px";
  }
}
function options(select,items){select.replaceChildren(...items.map(([v,t])=>{let o=document.createElement("option");o.value=v;o.textContent=t;return o;}));}
function begin(previewMode){
  demo=previewMode;lang=$("language").value;code=$("code").value;
  if(!demo&&$("start").disabled)return;
  order=shuffle(demo?ids:ids.filter(ready));index=0;results={};
  nextRead();
}
function nextRead(){
  if(index>=order.length){finish();return;}
  const k=order[index];
  currentSides=shuffle([0,1]);
  show("read");
  $text("readTitle",tr("Монета ","Coin ")+(index+1)+"/"+order.length);
  $text("readInstructions",tr("Не увеличивайте изображения. Что означает каждая сторона? Для золотой монеты орёл = да, решка = нет.","Do not zoom. What does each side mean? For gold, heads = yes, tails = no."));
  face($("sideA"),k,currentSides[0],48);face($("sideB"),k,currentSides[1],48);
  $text("labelA","A");$text("labelB","B");
  for(const id of ["answerA","answerB"])options($(id),[["",tr("Выбрать","Select")],["yes",tr("Да","Yes")],["no",tr("Нет","No")],["unclear",tr("Непонятно","Unclear")]]);
  $text("reveal",tr("Проверить в движении","Test in motion"));$("reveal").disabled=true;
}
for(const id of ["answerA","answerB"])$(id).onchange=()=>{$("reveal").disabled=!$("answerA").value||!$("answerB").value;};
$("start").onclick=()=>begin(false);$("previewOnly").onclick=()=>begin(true);
$("reveal").onclick=()=>{
  if($("reveal").disabled)return;
  const answers=[$("answerA").value,$("answerB").value];
  readability={yesRead:answers[currentSides.indexOf(0)]==="yes",noRead:answers[currentSides.indexOf(1)]==="no"};
  flips=0;soundOn=true;muted=false;preview=false;lastSide=0;
  const k=order[index];show("motion");$text("motionTitle",label(k));face($("largeCoin"),k,0,160);
  $text("flip",tr("Бросить","Flip"));$("flip").disabled=false;
  $text("sound",tr("Звук включён","Sound on"));$text("localPreview",tr("Предпросмотр отправки","Share preview"));
  $("localPreview").disabled=true;$text("result","0 / 5");$text("next",tr("Далее","Next"));$("next").disabled=true;
};
function stopSound(){if(audio){audio.pause();audio=null;}if(ctx){ctx.close().catch(()=>{});ctx=null;}}
function play(k){
  if(!soundOn)return;
  stopSound();
  try{
    if(k==="gold"||imported[k]?.sound){audio=new Audio(k==="gold"?"../coin.mp3":imported[k].sound);audio.volume=.65;audio.play().catch(()=>{});return;}
    if(k!=="goose"&&k!=="cat")return; // Missing sound: silent preview only.
    // Existing short cat/goose prototype calls, not an external recording.
    ctx=new (window.AudioContext||window.webkitAudioContext)();
    const goose=k==="goose",duration=goose ? .13 : .32,at=ctx.currentTime+.01;
    for(let i=0;i<(goose?2:1);i++){
      const start=at+.17*i,tone=ctx.createOscillator(),gain=ctx.createGain();
      tone.type=goose?"triangle":"sine";tone.frequency.setValueAtTime(goose?390:530,start);
      tone.frequency.exponentialRampToValueAtTime(goose?530-i*70:890,start+duration*.3);
      tone.frequency.exponentialRampToValueAtTime(goose?275:410,start+duration);
      gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.09,start+.012);
      gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
      tone.connect(gain).connect(ctx.destination);tone.start(start);tone.stop(start+duration);
    }
  }catch{}
}
$("sound").onclick=()=>{soundOn=!soundOn;if(!soundOn){muted=true;stopSound();}$text("sound",soundOn?tr("Звук включён","Sound on"):tr("Звук выключен","Sound off"));};
$("flip").onclick=()=>{
  if(flips>=5||$("flip").disabled)return;
  const k=order[index],coin=$("largeCoin");
  $("flip").disabled=true;lastSide=crypto.getRandomValues(new Uint8Array(1))[0]&1;
  coin.style.transform="rotateY(90deg)";
  setTimeout(()=>{face(coin,k,lastSide,160);coin.style.transform="rotateY(0deg)";flips++;play(k);
    $text("result",(lastSide?tr("Нет","No"):tr("Да","Yes"))+" · "+flips+" / 5");$("flip").disabled=flips>=5;
    $("next").disabled=flips!==5;$("localPreview").disabled=false;
  },160);
};
$("localPreview").onclick=()=>{preview=true;$text("result",tr("Локальное превью, сообщение не отправлено: ","Local preview, nothing sent: ")+label(order[index])+" — "+(lastSide?tr("Нет","No"):tr("Да","Yes")));};
$("next").onclick=()=>{
  if(flips!==5)return;
  stopSound();results[order[index]]={...readability,soundDisabled:muted,flips,preview};index++;nextRead();
};
function finish(){
  show("finish");$text("finishTitle",tr("Выбор на завтра","Tomorrow's choice"));$text("choiceLabel",tr("Какую монету выберете?","Which coin would you choose?"));
  options($("choice"),[["",tr("Выбрать","Select")],...order.map(k=>[k,label(k)]),["none",tr("Никакую","None")]]);
  $text("export",tr("Скачать результат","Download result"));$text("restart",tr("Новый участник","New participant"));
  $text("finishMessage",demo?tr("Это предпросмотр, недостающие звуки не воспроизводятся. Выгрузка заблокирована.","Preview only; missing sounds are silent. Export disabled."):tr("Результат сохраняется только локально.","Result stays local."));
  $("export").disabled=true;
}
$("choice").onchange=()=>{$("export").disabled=demo||!$("choice").value;};
$("export").onclick=()=>{
  if(demo||!$("choice").value||Object.keys(results).length!==6)return;
  const data={code,language:lang,order,choice:$("choice").value==="none"?null:$("choice").value,results};
  const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=u;a.download=code+".json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
};
$("restart").onclick=()=>{stopSound();$("code").value="";show("setup");refresh();};
window.addEventListener("pagehide",()=>{stopSound();for(const u of urls)URL.revokeObjectURL(u);});
refresh();
