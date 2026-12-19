# R0: запасной хостинг для сетевого сбоя

19.12.2026 владелец уточнил: Telegram Web, а не native Desktop.
Прямая ссылка https://tyashentin.github.io/coinflip/ в обычной вкладке
также выдаёт «сайт недоступен / соединение прервано». Это наблюдение
сетевой недоступности со стороны владельца, а не доказательство конкретной
причины (DNS, прокси, провайдер и т. п.). С нашей стороны все 5 ресурсов
текущего production hotfix совпадают с эталоном и HTTP 200.
В HTTP-заголовках нет X-Frame-Options или CSP, запрещающих встраивание;
CSP внутри HTML сохраняется. Реальный Telegram Web ещё не проверен.

## Вариант: резервный статический хостинг

GitHub остаётся исходным репозиторием. Для проверки перенести только пять
файлов изолированного R0 на альтернативный HTTPS-адрес. Например,
Cloudflare Pages (free plan), прямой upload, либо Workers Static Assets
(рекомендовано Cloudflare для новых статических сайтов). Официальные ссылки:
https://developers.cloudflare.com/pages/get-started/direct-upload/
https://developers.cloudflare.com/pages/platform/limits/
Не включать платный план, не добавлять рекламу/R1, не менять текущий
production URL, пока владелец не согласует другой адрес и не проверит
его открытие в своём браузере. Доступность Cloudflare с устройства
владельца не гарантирована.

```sh
node build-r0-prod.mjs . dist-r0-fallback
node check-r0-host.mjs https://tyashentin.github.io/coinflip/ dist-r0-fallback
# После отдельно одобренной публикации на альтернативный HTTPS-адрес:
# node check-r0-host.mjs https://<разрешённый-адрес>/ dist-r0-fallback
```

Загрузить только содержимое dist-r0-fallback (index.html, app.js, два WEBP,
coin.mp3). Не весь репозиторий. После публикации пройти обычную вкладку,
режим QA, первый бросок; затем изменить URL Main Mini App и menu button
через BotFather, а если используется встроенная кнопка web_app из
bot/worker.mjs, отдельно согласовать обновление URL и развёртывание
воркера. Не запрашивать токены и не редактировать настройки без разрешения.
Проверить обычное открытие в Telegram Web A/K и экспорт QA.
При необходимости вернуть исходный URL.
