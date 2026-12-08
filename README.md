# Users App (`React + PostgreSQL`)

Одностраничное приложение с двумя зонами:
- слева список пользователей из БД;
- справа форма добавления пользователя (валидация через `zod` + `react-hook-form`).

## Стек
- Frontend: `React`, `Vite`, `Tailwind CSS`
- Backend: `Express`, `pg`, `zod`
- БД: `PostgreSQL`

## Быстрый старт (локально)

1. Установить зависимости:
```bash
npm install
```

2. Поднять PostgreSQL через Docker:
```bash
docker compose up -d
```

3. Создать файл `.env` (можно скопировать из `.env.example`).

4. Инициализировать таблицу:
```bash
npm run db:init
```

5. Запустить клиент и сервер:
```bash
npm run dev
```

Клиент: `http://localhost:5173`  
API: `http://localhost:3001`

## Деплой на Railway

1. Инициализировать git‑репозиторий и запушить в GitHub/GitLab.
2. В Railway:
   - создать новый проект и подключить репозиторий;
   - добавить сервис PostgreSQL и скопировать его креды;
   - в переменные окружения сервиса Node установить:
     - `DB_HOST`
     - `DB_PORT`
     - `DB_NAME`
     - `DB_USER`
     - `DB_PASSWORD`
     - (опционально) `PORT` — по умолчанию `3001`.
3. Railway сам соберёт Docker‑образ из `Dockerfile`:
   - на этапе build будет выполнено `npm run build` (Vite),
   - на этапе run — `npm run start:server` (Express раздаёт `dist` и API).
4. Если требуется создать или обновить таблицы, применить схему нужно из сети Railway. Для этого можно временно указать в настройках сервиса команду предварительного деплоя `npm run db:init`, выполнить деплой и затем убрать команду. Не запускай `railway run npm run db:init` с локальной машины, если `DB_HOST` указывает на `*.railway.internal`: этот адрес доступен только внутри Railway.

### Ручной деплой, если push в GitHub не обновил сайт

В Railway CLI должны быть выполнены вход и привязка проекта к этой папке. Сначала проверь проект, сервис и окружение:

```bash
npx --yes @railway/cli status
```

Для этого проекта ожидаются `tradecontoller` / `tradecontoller` / `production`. Локальная сборка Vite 8 требует Node.js `20.19+` или `22.12+`. Затем проверь локальные изменения (`git status --short`) и запусти проверки:

```bash
npm run lint
npm run build
```

Если в рабочей папке только те изменения, которые нужно опубликовать, загрузи её напрямую в Railway (одного `git push` может быть недостаточно):

```bash
npx --yes @railway/cli up --detach \\
  --service tradecontoller \\
  --environment production \\
  --message "Manual deploy"
```

Дождись успешного завершения деплоя:

```bash
npx --yes @railway/cli deployment list \\
  --service tradecontoller \\
  --environment production \\
  --limit 1
```

Если статус не `SUCCESS`, возьми ID деплоя из списка и проверь сборочные логи:

```bash
npx --yes @railway/cli logs --build --lines 100 <DEPLOYMENT_ID>
```

После `SUCCESS` проверь сайт: <https://tradecontoller-production.up.railway.app/>. Чтобы убедиться, что сервер отдает свежий HTML и хешированные ассеты, выполни:

```bash
curl -fsS https://tradecontoller-production.up.railway.app/ | grep -E 'assets/index-'
```

Если CLI просит войти, войди через Railway в браузере; не отправляй пароль, токен или коды в чат.

**Сообщение для повторного запроса:**

> Вручную разверни текущие изменения проекта tradecontoller в Railway. Не ограничивайся push в GitHub: проверь `git status`, Railway-проект/сервис `tradecontoller` и окружение `production`, запусти lint и build, затем выполни `npx --yes @railway/cli up --detach --service tradecontoller --environment production --message "Manual deploy"`. Дождись статуса `SUCCESS`, проверь production URL и убедись в браузере, что открылась нужная версия, затем сообщи ссылку и ID деплоя. Если нужен вход, попроси меня авторизоваться в Railway; не проси присылать секреты. Если деплой падает — сначала покажи причину из логов, не меняй конфигурацию проекта без объяснения.
