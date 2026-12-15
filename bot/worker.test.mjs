import test from "node:test";
import assert from "node:assert/strict";
import worker, {reply} from "./worker.mjs";

const env = {BOT_TOKEN:"not-a-token", SETUP_KEY:"test-only-not-a-real-key"};
const origin = "https://example.account.workers.dev";
const message = (text,language_code="ru") => ({
  chat: {type:"private",id:123}, from:{language_code}, text
});
function post(path,headers,body) {
  return worker.fetch(new Request(origin+path,{method:"POST",headers,body}),env);
}
const setup = (key=env.SETUP_KEY) => post("/setup",{Origin:origin},new URLSearchParams({key}));
const incoming = (key,text) => post("/telegram",{"X-Telegram-Bot-Api-Secret-Token":key},
  JSON.stringify({message:message(text)}));

test("Welcome: direct web_app and Telegram share URL, deep link payload ignored",()=>{
  const result=reply(message("/start some_payload","ru-RU"));
  assert.equal(result.chat_id,123);
  assert.match(result.text,/Добро пожаловать/);
  const [[app],[share]]=result.reply_markup.inline_keyboard;
  assert.equal(app.web_app.url,"https://tyashentin.github.io/coinflip/");
  assert.equal(new URL(share.url).searchParams.get("url"),"https://t.me/FlipMyCoinBot?startapp");
  assert.match(reply(message("/start","en")).text,/Welcome/);
  assert.match(reply(message("/help@FlipMyCoinBot","en")).text,/How to use/);
  assert.match(reply(message("/help")).text,/Как пользоваться/);
});
test("Private commands only",()=>{
  for(const msg of [null,{},message("hello"),message("/flip@anotherbot"),
    {...message("/start"),chat:{type:"group",id:-1}},
    {...message("/flip"),from:{is_bot:true}}]) assert.equal(reply(msg),null);
});
test("One random byte gives an exact 128/128 split",t=>{
  let value=0;
  t.mock.method(crypto,"getRandomValues",array=>{array[0]=value;return array});
  const count=[0,0];
  for(value=0;value<256;value++){
    const text=reply(message("/flip")).text;
    assert.match(text,/Орёл|Решка/);
    count[Number(text.includes("Решка"))]++;
  }
  assert.deepEqual(count,[128,128]);
  assert.match(reply(message("/flip","en")).text,/Heads/);
  value=1;
  assert.match(reply(message("/flip","en")).text,/Tails/);
});
test("Setup authorizes Telegram and registers both command menus",async t=>{
  let webhook;
  const menus=[];
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    const params=JSON.parse(options.body);
    const method=url.split("/").pop();
    if(method==="setWebhook") webhook=params;
    if(method==="setMyCommands") menus.push(params);
    const result=method==="getMe"?{username:"FlipMyCoinBot"}:
      method==="getWebhookInfo"?{url:webhook?.url || ""}:true;
    return Response.json({ok:true,result});
  });
  assert.equal((await setup("wrong")).status,403);
  const res=await setup();
  assert.equal(res.status,200);
  assert.equal((await res.text()).includes(env.BOT_TOKEN),false);
  assert.deepEqual(menus.map(m=>m.language_code),["","ru"]);
  assert.deepEqual(menus[0].commands.map(c=>c.command),["start","flip","help"]);
  assert.equal(webhook.url,origin+"/telegram");
  assert.equal((await incoming("invalid","/flip")).status,403);
  for(const cmd of ["/start","/help","/flip"]){
    const result=await (await incoming(webhook.secret_token,cmd)).json();
    assert.equal(result.method,"sendMessage");
    assert.equal(result.chat_id,123);
  }
  assert.equal(await (await incoming(webhook.secret_token,"hello")).text(),"");
  assert.equal((await setup()).status,200);
});
test("Another bot or another webhook: stop before any change",async t=>{
  let username="OtherBot";
  const calls=[];
  t.mock.method(globalThis,"fetch",async url=>{
    const method=url.split("/").pop();
    calls.push(method);
    return Response.json({ok:true,result:method==="getMe"?{username}:{url:"https://other.example/"}});
  });
  assert.equal((await setup()).status,409);
  username="FlipMyCoinBot";
  assert.equal((await setup()).status,409);
  assert.deepEqual(calls,["getMe","getMe","getWebhookInfo"]);
});
test("No secrets in errors or setup form",async t=>{
  assert.equal((await worker.fetch(new Request(origin),{})).status,503);
  const html=await (await worker.fetch(new Request(origin),env)).text();
  assert.ok(!html.includes(env.BOT_TOKEN) && !html.includes(env.SETUP_KEY));
  t.mock.method(globalThis,"fetch",async()=>{throw Error(env.BOT_TOKEN)});
  const response=await setup();
  assert.equal(response.status,502);
  assert.ok(!(await response.text()).includes(env.BOT_TOKEN));
});

test("Report the configuration issue without printing any values", async () => {
  for (const [settings,expected] of [
    [{}, "BOT_TOKEN и SETUP_KEY"],
    [{BOT_TOKEN: env.BOT_TOKEN}, "не получил SETUP_KEY."],
    [{SETUP_KEY: env.SETUP_KEY}, "не получил BOT_TOKEN."],
    [{...env, SETUP_KEY: "short-test"}, "слишком короткий"],
    [{...env, SETUP_KEY: env.BOT_TOKEN}, "отдельный пароль"]
  ]) {
    const result = await worker.fetch(new Request(origin), settings);
    assert.equal(result.status,503);
    const html = await result.text();
    assert.ok(html.includes(expected));
    for (const value of Object.values(settings)) assert.ok(!html.includes(value));
    const hook = await worker.fetch(new Request(origin+"/telegram",{method:"POST"}),settings);
    assert.equal(await hook.text(),"");
  }
});

test("Setup form preserves same-origin POST and rejects unverified origins", async () => {
  const form = await worker.fetch(new Request(origin), env);
  assert.equal(form.headers.get("Referrer-Policy"), "same-origin");
  for (const headers of [{}, {Origin:"null"}, {Origin:"https://other.example"}]) {
    const result = await post("/setup", headers, new URLSearchParams({key:env.SETUP_KEY}));
    assert.equal(result.status,403);
  }
});
