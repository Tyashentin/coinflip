# Команды @FlipMyCoinBot

Папка bot работает отдельно от сайта GitHub Pages. Worker отвечает только в личном чате. Он не записывает переписку и не требует базы данных. При обычном броске в чате бот возвращает ответ Telegram непосредственно в ответе на webhook.

## Подключение без терминала

1. Если Worker **coinflip** уже подключён к Tyashentin/coinflip, используй его. Настройки Workers Builds для ветки main — Root directory `/`, Build command пустая, Deploy command `npx wrangler deploy`. Корневой wrangler.jsonc указывает на bot/worker.mjs. Открой Deployments и убедись, что последняя версия main опубликована. Если автоматическая сборка отключена, запусти её для последней версии main.
   - Для отдельной установки с копией только папки bot есть [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/Tyashentin/coinflip/tree/main/bot). Этот вариант использует bot/wrangler.jsonc. При уже подключённом Worker создавать второй не нужно.
2. Задай два значения **Secret**. Это секреты работающего Worker. Открой Workers & Pages → свой Worker → Settings → Variables and Secrets → Add. Выбери тип Secret для каждого значения, сохрани и опубликуй изменения.
   - `BOT_TOKEN` — токен именно @FlipMyCoinBot из [@BotFather](https://t.me/BotFather) → /mybots → @FlipMyCoinBot → API Token.
   - `SETUP_KEY` — новый случайный пароль, например 32 латинские буквы и цифры из генератора паролей. Сохрани его в менеджере паролей. Не используй пароль от аккаунта или токен бота.
3. Нажми Deploy. После публикации открой через Visit основной адрес Worker вида https://coinflip.имя.workers.dev/ в отдельной вкладке браузера. Если адрес отключён, включи workers.dev в Settings → Domains & Routes.
4. Проверь, что это именно твой адрес Worker. Введи только SETUP_KEY и нажми «Подключить команды». Токен в эту форму не вводи.
5. После подтверждения открой [чат с ботом](https://t.me/FlipMyCoinBot) и отправь /start заново. Нажми «Подбросить монетку» для запуска Mini App. Проверь /flip и /help. Команды в меню Telegram могут обновиться с задержкой.

## Обслуживание

- Ключи хранятся в Cloudflare. Не вписывай значения в код, GitHub, переписку или URL. Файл .dev.vars.example содержит только имена.
- Привязка проверяет имя бота и не заменяет другой действующий webhook. Если уже подключён другой сервис, сначала выясни, нужен ли он.
- При смене ключа или токена повтори шаг 4. Чтобы отключить приём сообщений, сначала отключи webhook через Telegram Bot API (deleteWebhook), затем отключи Worker.
- Если сайт, установленный через BotFather, работает, а чат молчит, проверь шаг 4 и отправь новую команду. Изменения в исходной папке bot не переносятся автоматически в отдельную копию Cloudflare.
- Проверка кода в Node.js 22+ из папки bot — `node --test worker.test.mjs`. Для тестов настоящие ключи не нужны.
