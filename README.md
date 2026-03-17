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
4. После деплоя выполнить один раз:
   - `railway run npm run db:init`
   чтобы прогнать миграцию и создать таблицы.
