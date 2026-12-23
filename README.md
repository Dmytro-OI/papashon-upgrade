# Papashon — онлайн-бронювання та кабінет адміністратора

Вебсистема автоматизації обслуговування клієнтів розважального комплексу **Papashon Kids (Львів, ТРЦ Victoria Gardens)**.  
Командний проєкт **№16**, група **ОІ-42**. Учасники проєкту: **Біляк Христина, Гринчишин Дмитро, Головач Максим, Атаман Яна, Роїк Василь.**

## Основні можливості

- **Конструктор бронювання для гостей:** вибір дати, кількості гостей/дітей, тривалості та поєднання послуг (кімнати LEGO / «Мавка» / супергероїв, боулінг, більярд, дитячий парк, загальні сеанси, приватні програми, кафе та їжа) із живим розрахунком суми.
- **Захист від подвійного бронювання:** серверні транзакції SQLite (`BEGIN IMMEDIATE`), перевірка перетинів ресурсів, ведучих, загальних сеансів і блокувань.
- **Особистий кабінет клієнта:** перегляд статусів замовлень, сповіщень, запитів на зміни, скасування майбутніх візитів, рахунок для друку та демо-оплата (без списання реальних коштів).
- **Панель адміністратора:** єдиний календар зайнятості (загальні сеанси + приватні замовлення), підтвердження/редагування заявок, обробка запитів на зміни й повернень, керування послугами, тарифами, ресурсами, графіком і блокуваннями.

## Стек технологій

- **Frontend:** React 19, TypeScript, Vite 6, React Router 7, Lucide Icons
- **Backend:** Node.js, Express 5
- **База даних:** вбудований модуль `node:sqlite` (WAL, транзакції `BEGIN IMMEDIATE`, автоматичні міграції та seed-дані)
- **Тести:** вбудований `node:test` + `node:assert/strict`

## Вимоги

- **Node.js ≥ 24.12.0** (перевірено на версії 24.12.0 з вбудованим `node:sqlite`)
- npm

## Швидкий старт

```bash
npm install
npm run dev
```

Після запуску:
- Фронтенд: `http://127.0.0.1:5173`
- API-сервер: `http://127.0.0.1:3001`

### Інші команди

```bash
npm run build   # перевірка типів TypeScript і production-збірка у dist/
npm start       # запуск сервера (віддає dist/, якщо зібрано)
npm test        # запуск інтеграційних API-тестів (tests/api.test.js)
```

## Демо-акаунти

База даних створюється й заповнюється автоматично при першому запуску (`data/papashon.sqlite`):

| Роль | Email | Пароль |
|---|---|---|
| Адміністратор | `admin@papashon.demo` | `Admin2026!` |
| Клієнт | `client@papashon.demo` | `Client2026!` |

## Структура проєкту

```text
server/
  index.js           # точка входу Express і роздача зібраного фронтенду
  app.js             # REST API, автентифікація, CSRF/throttling, адмін-роути
  store.js           # схема SQLite, міграції, seed-користувачі, транзакції
  booking-engine.js  # логіка доступності, ціноутворення та перевірки конфліктів
  seed.js            # початковий каталог послуг і ресурсів
  shared.js          # спільні утиліти (AppError, київська дата/час)
src/
  App.tsx            # маршрутизація та глобальний контекст
  Venue.tsx          # головна сторінка, шапка та футер
  Catalog.tsx        # каталог і сторінка послуги
  Booking.tsx        # покроковий конструктор бронювання (src/booking/*)
  Auth.tsx           # вхід і реєстрація
  Account.tsx        # кабінет клієнта та деталі замовлення
  DemoPayment.tsx    # модальне вікно демо-оплати
  Invoice.tsx        # рахунок для друку
  Admin.tsx          # панель адміністратора
  Calendar.tsx       # календар зайнятості ресурсів і ведучих
  Inventory.tsx      # керування послугами, ресурсами, сеансами й блокуваннями
tests/
  api.test.js        # API-тести (автентифікація, конкурентність, сценарій 6 080 грн, lifecycle)
```

## Основні API-ендпоінти

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/catalog`, `GET /api/availability`, `POST /api/quote`
- `GET /api/orders`, `POST /api/orders`, `GET /api/orders/:id`, `GET /api/orders/:id/invoice`
- `POST /api/orders/:id/demo-payment`, `POST /api/orders/:id/cancel`, `POST /api/orders/:id/requests`
- `GET /api/notifications`, `POST /api/notifications/read`
- `GET /api/admin/data`, `GET /api/admin/calendar`, `PATCH /api/admin/orders/:id`, `PUT /api/admin/orders/:id`
- `PATCH /api/admin/requests/:id`, `PATCH /api/admin/services/:id`, `PATCH /api/admin/resources/:id`, `POST /api/admin/resources`, `PATCH /api/admin/sessions/:id`, `POST /api/admin/blocks`, `DELETE /api/admin/blocks/:id`
