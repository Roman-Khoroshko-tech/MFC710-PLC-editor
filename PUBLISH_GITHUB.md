# Публікація MFC710 PLC Studio

Сайт: https://roman-khoroshko-tech.github.io/MFC710-PLC-editor/
Портал: https://roman-khoroshko-tech.github.io/

## Оновлення

1. Зміни вихідні файли в `src/` згідно з `AGENTS.md`.
2. Виконай npm test, npm run build, npm run check:pages.
3. Для критичних змін відкрий PR, дочекайся успішних перевірок і перевір редактор у браузері.
4. Після merge або push у `main` workflow **Test and deploy editor** звірить обидва закомічені HTML із поточними джерелами, потім запустить тести й опублікує `docs/` за умови успіху.
5. Дочекайся успішного deploy і перевір реальну адресу.

## Налаштування

Settings → Pages → Source → GitHub Actions. Workflow `.github/workflows/pages.yml` забезпечує перевірки на push у будь-яку гілку, для pull request і під час ручного запуску. Ручна публікація доступна з гілки `main`.

## Локальне тестування

Основний набір запускається на Node.js 24 командою `npm test`. Для браузерного набору виконай `npm ci`, `npx playwright-core install chromium` і `npm run test:browser`. GitHub Actions запускає повний набір до публікації Pages. `npm start` відкриває локальний сервер за адресою з виводу.

## Відкат

Перевір git status, знайди потрібний commit через git log, виконай git revert COMMIT_SHA. Повтори збірку та перевірку Pages, зроби commit згенерованих файлів за потреби і push. Не застосовуй force push.

Робочі схеми експортуються у JSON локально; не зберігай конфіденційні приклади у публічному репозиторії.
