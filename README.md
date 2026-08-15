# Проверка URL

Сервис асинхронной проверки списка URL. Пользователь отправляет адреса, backend создаёт задание и проверяет каждый URL HTTP HEAD-запросом. Frontend показывает прогресс, статусы и ошибки.

## Возможности

- Создание задания из списка URL
- Асинхронная проверка без ожидания в HTTP-ответе
- Не более 5 одновременных HEAD-запросов внутри одного задания
- Timeout и обработка сетевых ошибок
- Случайная задержка 0–10 секунд перед сохранением результата
- Отмена задания
- Polling статуса на frontend

## Технологии

- Backend: Node.js, TypeScript, NestJS, class-validator, class-transformer
- Frontend: Vue 3, TypeScript, Vite, Pinia, Axios
- Хранение: in-memory `Map` (без базы данных)
- Docker и Docker Compose

Данные хранятся только в памяти процесса backend. После перезапуска задания исчезают.

## Структура проекта

```text
url-checker/
  backend/     NestJS API
  frontend/    Vue 3 приложение
  docker-compose.yml
```

## Запуск backend

```bash
cd backend
npm install
npm run build
npm start
```

API будет доступен на `http://localhost:3100`.

Порт задаётся через `process.env.PORT ?? 3100`.

Режим watch:

```bash
cd backend
npm run start:dev
```

## Запуск frontend

```bash
cd frontend
npm install
npm run dev
```

Интерфейс будет доступен на `http://localhost:5173`.

Vite проксирует `/api` и `/health` на backend.

## Запуск через Docker

```bash
docker compose build
docker compose up
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3100`

## API

### POST /api/jobs

Создаёт задание и сразу возвращает `jobId`. Проверка URL запускается асинхронно.

```bash
curl -X POST http://localhost:3100/api/jobs \
  -H "Content-Type: application/json" \
  -d "{\"urls\":[\"https://example.com\",\"https://google.com\"]}"
```

Ответ:

```json
{ "jobId": "..." }
```

### GET /api/jobs

Список последних заданий: id, дата, статус, количество URL, успешно, ошибки.

```bash
curl http://localhost:3100/api/jobs
```

### GET /api/jobs/:id

Детали задания: общий статус, прогресс и результаты каждого URL.

```bash
curl http://localhost:3100/api/jobs/<jobId>
```

### DELETE /api/jobs/:id

Отменяет задание. Ещё не начатые URL получают статус `cancelled`. Уже завершённые проверки не меняются.

```bash
curl -X DELETE http://localhost:3100/api/jobs/<jobId>
```

### GET /health

Проверка готовности backend.

```bash
curl http://localhost:3100/health
```

Ответ:

```json
{ "status": "ok" }
```

## Особенности проверки

- Для каждого URL выполняется HTTP HEAD
- У каждого запроса есть timeout через `AbortController`
- Перед сохранением результата добавляется случайная задержка от 0 до 10 секунд
- Внутри одного задания одновременно выполняется не больше 5 запросов
- Несколько заданий могут обрабатываться параллельно
- HTTP 2xx сохраняется как `success`, HTTP 3xx/4xx/5xx — как `error` с кодом ответа
- Frontend периодически запрашивает `GET /api/jobs/:id`, пока статус `pending` или `in_progress`
- После `completed`, `cancelled` или `failed` polling останавливается

## Тесты

```bash
cd backend
npm test
```

Команда запускает API-тесты и проверки процессора: создание и отмена заданий, HTTP HEAD, статусы 200/404/500, сетевые ошибки и ограничение в 5 одновременных запросов. Задержка 0–10 секунд в тестах отключена и не увеличивает время прогона.

У frontend отдельного тестового набора нет; перед сдачей достаточно `npm run build`.
