const bot = "FlipMyCoinBot";
const app = "https://tyashentin.github.io/coinflip/";
const link = "https://t.me/" + bot + "?startapp";
const copy = {
  ru: {
    start: "🪙 Добро пожаловать в CoinFlip!\n\nВыбери два варианта. Назначь один орлу, другой решке и подбрось монету. Шансы равны, броски бесплатны и без ограничений.\n\nДля быстрого броска прямо в чате отправь /flip.",
    help: "Как пользоваться CoinFlip\n\n/start — открыть меню\n/flip — подбросить монету прямо в чате\n/help — показать подсказку\n\nДля броска с анимацией и звуком нажми кнопку ниже, а затем коснись монеты.",
    sides: ["Орёл", "Решка"],
    again: "Ещё раз — /flip",
    open: "🪙 Подбросить монетку",
    share: "📤 Поделиться с друзьями",
    invite: "Орёл или решка? Подбрось монету в CoinFlip!",
    commands: ["Открыть меню CoinFlip", "Подбросить монету в чате", "Как пользоваться CoinFlip"]
  },
  en: {
    start: "🪙 Welcome to CoinFlip!\n\nAssign one choice to heads and the other to tails. Flip for free as often as you like. Both sides have an equal chance.\n\nSend /flip to toss a coin right here in the chat.",
    help: "How to use CoinFlip\n\n/start — open the menu\n/flip — toss a coin in this chat\n/help — show these tips\n\nFor animation and sound, use the button below and tap the coin.",
    sides: ["Heads", "Tails"],
    again: "Flip again — /flip",
    open: "🪙 Flip a coin",
    share: "📤 Share with friends",
    invite: "Heads or tails? Flip a coin with CoinFlip!",
    commands: ["Open the CoinFlip menu", "Flip a coin in this chat", "How to use CoinFlip"]
  }
};

export function reply(message) {
  if (message?.chat?.type !== "private" || message.from?.is_bot ||
      !Number.isSafeInteger(message.chat.id) || typeof message.text !== "string") return null;
  const match = /^\/(\w+)(?:@(\w+))?(?:\s|$)/.exec(message.text);
  if (!match || (match[2] && match[2].toLowerCase() !== bot.toLowerCase())) return null;
  const lang = message.from?.language_code || "ru";
  const words = /^ru(-|$)/i.test(lang) ? copy.ru : copy.en;
  const command = match[1].toLowerCase();
  let text = command === "start" ? words.start : words.help;
  if (command === "flip") {
    const side = crypto.getRandomValues(new Uint8Array(1))[0] & 1;
    text = "🪙 " + words.sides[side] + "\n\n" + words.again;
  }
  const share = new URL("https://t.me/share/url");
  share.searchParams.set("url", link);
  share.searchParams.set("text", words.invite);
  const buttons = [[{ text: words.open, web_app: { url: app } }]];
  if (command !== "flip") buttons.push([{ text: words.share, url: share.href }]);
  return { method: "sendMessage", chat_id: message.chat.id, text,
    reply_markup: { inline_keyboard: buttons } };
}

// Отдельный секрет для заголовка Telegram. Ключ настройки не передаётся Telegram.
async function secret(key) {
  const bytes = new TextEncoder().encode("coinflip-webhook:" + key);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}

function page(body, status = 200) {
  return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>CoinFlip · Настройка</title>
    <style>
    body{max-width:27rem;margin:12vh auto;padding:1.4rem;background:#090b15;color:#f2f3ff;font:17px/1.5 system-ui}
    h1,a{color:#ffda86}input,button{display:block;width:100%;padding:.9rem;border:0;border-radius:12px;box-sizing:border-box;margin:.75rem 0;font:inherit}
    button{background:#ffda86;color:#251302;font-weight:bold;cursor:pointer}
    </style><h1>🪙 CoinFlip</h1>${body}</html>`, {status, headers:{
      "Content-Type":"text/html; charset=utf-8", "Cache-Control":"no-store",
      "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      "Referrer-Policy":"same-origin", "X-Robots-Tag":"noindex"
    }});
}

async function setup(env, origin) {
  async function api(method, params = {}) {
    const res = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(params), redirect:"manual"
    });
    if (!res.ok) throw new Error("Telegram API");
    const data = await res.json();
    if (!data.ok) throw new Error("Telegram API");
    return data.result;
  }
  const url = origin + "/telegram";
  const me = await api("getMe");
  if (me.username.toLowerCase() !== bot.toLowerCase())
    return page("Токен принадлежит другому боту. Проверь BOT_TOKEN в Cloudflare.", 409);
  const current = await api("getWebhookInfo");
  if (current.url && current.url !== url)
    return page("У бота уже есть другой обработчик. Настройки сохранены без изменений.", 409);
  for (const lang of ["en", "ru"]) {
    const commands = ["start", "flip", "help"].map((command,i) =>
      ({command, description:copy[lang].commands[i]}));
    await api("setMyCommands", {language_code:lang === "ru" ? "ru" : "", commands});
  }
  await api("setWebhook", {url, secret_token:await secret(env.SETUP_KEY), allowed_updates:["message"]});
  if ((await api("getWebhookInfo")).url !== url) throw new Error("Webhook");
  return page('Команды подключены. <a href="https://t.me/FlipMyCoinBot">Открой чат</a> и отправь /start, затем /flip.');
}

export default {
  async fetch(request, env) {
    const {origin, pathname, hostname, protocol} = new URL(request.url);
    // Только названия настроек и инструкции. Значения остаются в Cloudflare.
    const missing = ["BOT_TOKEN", "SETUP_KEY"].filter(name =>
      typeof env[name] !== "string" || !env[name].trim());
    let problem;
    if (missing.length)
      problem = "Worker не получил " + missing.join(" и ") + ". Проверь имена и значения в Production.";
    else if (env.SETUP_KEY === env.BOT_TOKEN)
      problem = "Для SETUP_KEY нужен отдельный пароль. Замени его новым случайным паролем.";
    else if (env.SETUP_KEY.length < 20)
      problem = "SETUP_KEY слишком короткий. Задай новый пароль длиной от 20 символов.";
    if (problem) {
      if (pathname !== "/" || request.method !== "GET") return new Response(null, {status:503});
      return page(`<p>${problem}</p>
        <p>Cloudflare → Workers &amp; Pages → coinflip → Settings → Variables and Secrets.</p>
        <p>Выбери тип Secret, сохрани через Deploy и обнови страницу.</p>
        <a href="/">Проверить снова</a>`, 503);
    }
    if (pathname === "/telegram" && request.method === "POST") {
      const header = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
      if (!header || header !== await secret(env.SETUP_KEY)) return new Response(null,{status:403});
      const update = await request.json().catch(()=>null);
      // Telegram принимает команду отправки в самом ответе на webhook.
      const result = reply(update?.message);
      return result ? Response.json(result) : new Response(null,{status:200});
    }
    if (pathname === "/" && request.method === "GET")
      return page(`<p>Подключение @FlipMyCoinBot</p>
        <form method="post" action="/setup">
        <label>Ключ SETUP_KEY из Cloudflare<input type="password" name="key" minlength="20" autocomplete="off" required></label>
        <small>Токен бота здесь вводить не нужно.</small>
        <button>Подключить команды</button></form>`);
    if (pathname !== "/setup" || request.method !== "POST") return new Response(null,{status:404});
    if (protocol !== "https:" || !hostname.endsWith(".workers.dev") || request.headers.get("Origin") !== origin)
      return page('Браузер не подтвердил адрес формы. <a href="/">Открой новую форму</a> и повтори попытку.', 403);
    const form = await request.formData().catch(()=>null);
    if (form?.get("key") !== env.SETUP_KEY) return page("Неверный SETUP_KEY. Вернись назад и попробуй ещё раз.", 403);
    try { return await setup(env,origin); }
    catch { return page("Не удалось подтвердить настройку. Проверь BOT_TOKEN в Cloudflare и повтори попытку.", 502); }
  }
};
