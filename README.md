# ChainSleuth

Backend на FastAPI для разбора крипто-кошельков и виртуальной торговли. Читает данные из Bitcoin, Ethereum и BNB Chain, строит граф контрагентов адреса, ведёт расследования и следит за балансами. Отдельный модуль торгует BTC и ETH на виртуальный баланс по живым ценам Coinbase.

Прод: https://chainsleuth-np7k.onrender.com (документация API: `/docs`). Бесплатный план Render усыпляет сервис, первый запрос после простоя идёт около минуты.

## Стек

| Область | Технологии |
|---|---|
| API | FastAPI, Pydantic 2, Uvicorn |
| БД | PostgreSQL 16, SQLAlchemy 2, Alembic |
| Фоновые задачи | Celery (worker и beat), Redis 7 |
| Безопасность | PyJWT, bcrypt, slowapi |
| Внешние данные | mempool.space, Blockscout, публичные JSON-RPC, Coinbase |
| Фронтенд | React, TypeScript, Vite, Tailwind, Lightweight Charts |
| Инфраструктура | Docker, Docker Compose, GitHub Actions, Render |

## Структура

```
app/
  core/              конфиг, БД, безопасность, лимитер, Celery, кэш, зависимости
  providers/         клиенты внешних API (Bitcoin, Ethereum, BNB, Coinbase)
  modules/
    auth/            регистрация, вход, JWT
    users/           пользователи и роли
    entities/        справочник известных сущностей
    wallets/         кошельки, балансы, снимки, переводы
    investigations/  расследования
    trace/           граф контрагентов
    alerts/          слежение и уведомления
    trading/         виртуальная торговля
  tasks/             Celery-задачи
alembic/             миграции
frontend/            веб-интерфейс
tests/               pytest
```

## Модель данных

| Таблица | Назначение | Ключевые поля | Связи |
|---|---|---|---|
| `users` | пользователи | `email` (уникален), `username` (уникален), `password_hash`, `role` (`user`/`admin`), `is_active` | родитель для `investigations`, `watches`, `notifications`, `trading_accounts`, `positions`, `orders`, `trades` |
| `entities` | известные сущности | `name` (уникален), `category` (`founder`/`exchange`/`whale`/`contract`/`other`), `description` | 1:N `wallets` |
| `wallets` | отслеживаемые адреса | `chain` (`btc`/`eth`/`bnb`), `address`, `label`, `balance`, `tx_count`, `last_synced_at`; уникальна пара `chain`+`address` | N:1 `entities`; 1:N `wallet_balances`, `balance_snapshots` |
| `wallet_balances` | текущий баланс токена | `wallet_id`, `asset`, `balance`; уникальна пара `wallet_id`+`asset` | N:1 `wallets` |
| `balance_snapshots` | история баланса | `wallet_id`, `asset`, `balance`, `taken_at` | N:1 `wallets` |
| `investigations` | расследования | `owner_id`, `title`, `description`, `status` (`open`/`closed`) | N:1 `users`; M:N `wallets` через `investigation_wallets` |
| `investigation_wallets` | связующая таблица | `investigation_id`, `wallet_id` (составной ключ) | `investigations`, `wallets` |
| `watches` | слежение за балансом | `user_id`, `wallet_id`, `asset`, `threshold`; уникальна тройка `user_id`+`wallet_id`+`asset` | N:1 `users`, `wallets` |
| `notifications` | уведомления | `user_id`, `kind`, `message`, `wallet_id`, `is_read` | N:1 `users`; `wallets` (SET NULL) |
| `trading_accounts` | виртуальный счёт | `user_id` (уникален), `usd_balance` | 1:1 `users` |
| `positions` | позиции | `user_id`, `asset` (`BTC`/`ETH`), `amount`; уникальна пара `user_id`+`asset` | N:1 `users` |
| `orders` | ордера | `user_id`, `asset`, `side`, `order_type`, `quantity`, `limit_price`, `status`, `fill_price`, `filled_at` | N:1 `users`; 1:N `trades` |
| `trades` | исполненные сделки | `order_id`, `user_id`, `asset`, `side`, `quantity`, `price` | N:1 `orders`, `users` |

## Сети и монеты

| Сеть | Нативная монета | Токены | Источник |
|---|---|---|---|
| Bitcoin (`btc`) | BTC | нет | mempool.space, запасной blockstream.info |
| Ethereum (`eth`) | ETH | USDT, USDC, WBTC, LINK | Blockscout для ETH, JSON-RPC для токенов |
| BNB Chain (`bnb`) | BNB | USDT, USDC, BTCB, CAKE | JSON-RPC |

Ограничения по глубине истории:

- Bitcoin и нативный ETH листаются по страницам, период доступен до года.
- Переводы токенов ограничены 24 часами. Публичная нода Ethereum не отдаёт логи старше примерно 26 часов, а суточный скан BNB Chain занимает около 20 секунд.
- История нативного BNB недоступна: нужен платный API обозревателя.
- Без периода берутся последние транзакции, до 50 на адрес. С периодом: до 200 на странице кошелька и до 100 на узел графа.

## API

Все эндпоинты, кроме отмеченных «публично», требуют заголовок `Authorization: Bearer <token>`. Вход принимает форму OAuth2 (`username` — это email).

### Служебные и авторизация

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| GET | `/health` | публично | процесс жив |
| GET | `/health/ready` | публично | проверка БД и Redis |
| POST | `/auth/register` | публично | регистрация по email и паролю, 201 |
| POST | `/auth/login` | публично | вход, возвращает JWT; лимит `LOGIN_RATE_LIMIT` на IP |
| GET | `/auth/me` | токен | текущий пользователь |

### Пользователи и справочник

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| PATCH | `/users/me` | токен | смена отображаемого имени |
| GET | `/users` | admin | список пользователей (`limit`, `offset`) |
| PATCH | `/users/{user_id}` | admin | роль и активность |
| GET | `/entities` | токен | список сущностей (`limit`, `offset`) |
| GET | `/entities/{entity_id}` | токен | одна сущность |
| POST | `/entities` | admin | создать, 201 |
| PATCH | `/entities/{entity_id}` | admin | изменить |
| DELETE | `/entities/{entity_id}` | admin | удалить, 204 |

### Кошельки и трассировка

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| POST | `/wallets` | токен | добавить кошелёк и запустить синхронизацию; 201, если создан, 200, если уже был |
| GET | `/wallets` | токен | список (`chain`, `entity_id`, `limit`, `offset`) |
| GET | `/wallets/top` | токен | топ по балансу (`chain`, `limit`) |
| GET | `/wallets/{wallet_id}` | токен | кошелёк с балансами |
| PATCH | `/wallets/{wallet_id}` | admin | метка и привязка к сущности |
| POST | `/wallets/{wallet_id}/sync` | токен | поставить синхронизацию в очередь, 202 |
| GET | `/wallets/{wallet_id}/transactions` | токен | переводы (`asset`, `days`, `limit`) |
| GET | `/wallets/{wallet_id}/snapshots` | токен | история баланса (`asset`, `limit`) |
| GET | `/trace` | токен | граф контрагентов: `chain`, `address`, `depth` 1–3, `breadth` 1–10, `max_nodes` 2–100, `asset`, `days` |

### Расследования и слежение

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| POST | `/investigations` | токен | создать, 201 |
| GET | `/investigations` | токен | свои расследования |
| GET | `/investigations/{id}` | владелец или admin | одно расследование |
| PATCH | `/investigations/{id}` | владелец или admin | название, описание, статус |
| DELETE | `/investigations/{id}` | владелец или admin | удалить, 204 |
| PUT | `/investigations/{id}/wallets/{wallet_id}` | владелец или admin | добавить кошелёк |
| DELETE | `/investigations/{id}/wallets/{wallet_id}` | владелец или admin | убрать кошелёк |
| GET | `/investigations/{id}/links` | владелец или admin | связи между кошельками кейса: `depth`, `breadth`, `asset`, `days`, `max_nodes` |
| POST | `/watches` | токен | следить за балансом монеты, 201 |
| GET | `/watches` | токен | свои слежения |
| DELETE | `/watches/{watch_id}` | токен | снять слежение, 204 |
| GET | `/notifications` | токен | уведомления (`unread_only`, `limit`, `offset`) |
| POST | `/notifications/{id}/read` | токен | отметить прочитанным |
| POST | `/notifications/read-all` | токен | отметить все |

### Торговля

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| GET | `/trading/prices` | токен | текущие цены |
| GET | `/trading/spot` | токен | цены в виде словаря |
| GET | `/trading/tickers` | токен | тикеры BTC и ETH |
| GET | `/trading/market/{asset}/ticker` | токен | цена, максимум, минимум, объём и изменение за 24 часа |
| GET | `/trading/market/{asset}/candles` | токен | свечи: `granularity` (60, 300, 900, 3600, 21600, 86400), `limit` 10–300 |
| GET | `/trading/market/{asset}/book` | токен | стакан (`depth` 1–50) |
| GET | `/trading/portfolio` | токен | баланс, позиции, средняя цена входа, PnL |
| POST | `/trading/orders` | токен | market или limit ордер, 201 |
| GET | `/trading/orders` | токен | ордера (`status`, `limit`, `offset`) |
| DELETE | `/trading/orders/{order_id}` | токен | отменить открытый ордер |
| GET | `/trading/trades` | токен | сделки (`limit`, `offset`) |
| GET | `/trading/leaderboard` | токен | рейтинг по капиталу (`limit`) |

## Celery

| Задача | Запуск | Что делает |
|---|---|---|
| `wallets.sync_wallet` | `POST /wallets`, `POST /wallets/{id}/sync` | обновляет балансы кошелька, пишет снимок, создаёт уведомления при превышении порога |
| `wallets.snapshot_wallets` | beat, каждые `SNAPSHOT_INTERVAL_SECONDS` | обновляет пачку кошельков |
| `trading.notify_order_filled` | `POST /trading/orders` (market) | создаёт уведомление об исполнении |
| `trading.match_limit_orders` | beat, каждые `ORDER_MATCH_INTERVAL_SECONDS` | исполняет лимитные ордера, достигшие цены |

## Безопасность

| Мера | Реализация |
|---|---|
| Пароли | bcrypt-хеш |
| Токены | JWT (HS256), подпись ключом `SECRET_KEY`, срок `ACCESS_TOKEN_EXPIRE_MINUTES` |
| Роли | `user` и `admin`, зависимость `require_roles`; админ создаётся при старте из `ADMIN_*` |
| Изоляция данных | расследования, слежения, ордера и уведомления доступны только владельцу (расследования ещё и админу) |
| CORS | только origin из `CORS_ORIGINS` |
| Rate limiting | `/auth/login`, лимит `LOGIN_RATE_LIMIT`, счётчики в Redis |
| Секреты | только из переменных окружения, в коде и репозитории их нет |
| Контейнер | работает от пользователя без привилегий |

## Запуск

### Docker Compose

```
docker compose up --build
```

| Сервис | Назначение | Порт |
|---|---|---|
| `app` | API и веб-интерфейс, миграции при старте | 8000 |
| `worker` | Celery worker | нет |
| `beat` | Celery beat | нет |
| `db` | PostgreSQL | внутренний |
| `redis` | брокер, кэш, лимитер | внутренний |

После старта: интерфейс `http://localhost:8000/app/`, документация `http://localhost:8000/docs`. Значения по умолчанию в `docker-compose.yml` годятся только для локальной разработки. Чтобы создать админа, задайте `ADMIN_EMAIL` и `ADMIN_PASSWORD`.

### Без Docker

Нужны запущенные PostgreSQL и Redis.

```
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
export SECRET_KEY=...
alembic upgrade head
uvicorn app.main:app --reload
celery -A app.core.celery_app:celery_app worker --beat --loglevel=info
```

### Фронтенд

```
cd frontend
npm install
npm run dev
```

Dev-сервер проксирует API на `http://localhost:8000`, адрес меняется переменной `VITE_BACKEND`. Сборка: `npm run build`, тесты: `npm test`. В Docker-образе фронтенд собирается отдельным этапом и отдаётся самим FastAPI по `/app/`.

## Переменные окружения

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `SECRET_KEY` | ключ подписи JWT, обязательна | нет |
| `DATABASE_URL` | подключение к PostgreSQL | локальная БД |
| `REDIS_URL` | брокер Celery, кэш, лимитер | `redis://localhost:6379/0` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | срок жизни токена | `60` |
| `CORS_ORIGINS` | разрешённые origin через запятую | `http://localhost:3000` |
| `LOGIN_RATE_LIMIT` | лимит на `/auth/login` | `5/minute` |
| `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` | создают администратора при старте | не заданы, username `admin` |
| `ETHEREUM_RPC_URL`, `BNB_RPC_URL` | JSON-RPC узлы | публичные узлы publicnode |
| `STARTING_BALANCE_USD` | стартовый виртуальный баланс | `10000` |
| `SNAPSHOT_INTERVAL_SECONDS` | период обновления кошельков | `600` |
| `ORDER_MATCH_INTERVAL_SECONDS` | период проверки лимитных ордеров | `30` |
| `EMBED_WORKER` | запускать Celery внутри контейнера API | `false` |

## Тесты

```
pip install -r requirements-dev.txt
pytest
```

По умолчанию тесты идут на SQLite, для PostgreSQL задайте `TEST_DATABASE_URL`. Внешние API заменены заглушками, Celery работает в eager-режиме.

## CI/CD и деплой

Workflow `.github/workflows/ci.yml` на каждый push в `main` и каждый pull request:

| Job | Что делает |
|---|---|
| `test` | поднимает PostgreSQL, запускает `pytest` |
| `frontend` | `npm ci`, `npm test`, `npm run build` |
| `compose-smoke` | `docker compose up --build --wait`, проверка `/health` и `/health/ready` |

Деплой описан в `render.yaml` (Render Blueprint) и идёт автоматически при пуше в `main`: веб-сервис из Dockerfile, бесплатные PostgreSQL и Redis. На бесплатном плане нет отдельных воркеров, поэтому при `EMBED_WORKER=true` Celery worker и beat запускаются в том же контейнере (`scripts/start.sh`). `SECRET_KEY` и `ADMIN_PASSWORD` Render генерирует сам, `CORS_ORIGINS` должен совпадать с адресом сервиса.
