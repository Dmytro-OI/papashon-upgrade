import express from 'express';
import { randomBytes } from 'node:crypto';
import {
  AppError,
  fail,
  hashPassword,
  verifyPassword,
  tokenHash,
  kyivDate,
  kyivTime,
} from './store.js';

export function createApp(store) {
  const app = express();
  const { all, one, run, transaction, notify } = store;
  const localHost = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i;
  const sessionCookie = { httpOnly: true, sameSite: 'strict', path: '/' };
  const idNumber = (value) => {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) fail('Некоректний номер запису.', 400);
    return id;
  };
  const validateActive = (value) => {
    if (![true, false, 0, 1].includes(value)) fail('Некоректний стан доступності.');
  };
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'no-store');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'same-origin');
    res.set('Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
    if (!localHost.test(req.headers.host ?? '')) {
      return res.status(403).json({ error: 'Сервер доступний лише локально.' });
    }
    const readOnly = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (!readOnly && req.headers['sec-fetch-site'] === 'cross-site')
      return res.status(403).json({ error: 'Запит з іншого сайту заборонено.' });
    if (!readOnly && req.headers.origin) {
      const allowed = [
        `http://${req.headers.host}`,
        'http://127.0.0.1:5173',
        'http://localhost:5173',
      ];
      if (!allowed.includes(req.headers.origin))
        return res.status(403).json({ error: 'Запит з іншого сайту заборонено.' });
    }
    if (!readOnly && (Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding']) && !req.is('application/json'))
      return res.status(415).json({ error: 'Використовуйте формат JSON.' });
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', (req, res, next) => {
    if (['PATCH', 'PUT', 'POST'].includes(req.method)) {
      if (req.body == null) req.body = {};
      if (typeof req.body !== 'object' || Array.isArray(req.body))
        fail('Некоректний формат запиту.');
    }
    store.expire();
    const token = req.headers.cookie
      ?.split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('papashon_session='))
      ?.slice(17);
    req.sessionToken = /^[0-9a-f]{64}$/.test(token ?? '') ? token : null;
    req.user = req.sessionToken
      ? one(
          'SELECT u.id,u.name,u.email,u.role FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token=? AND s.expires>?',
          tokenHash(req.sessionToken),
          Date.now(),
        )
      : null;
    next();
  });
  const auth = (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Увійдіть до свого кабінету.' });
    next();
  };
  const admin = (req, res, next) => {
    if (req.user?.role !== 'admin')
      return res.status(403).json({ error: 'Доступ лише для адміністратора.' });
    next();
  };
  const own = (req, id) => {
    const o = store.getOrder(idNumber(id));
    if (req.user.role !== 'admin' && o.user_id !== req.user.id)
      fail('Замовлення не знайдено.', 404);
    return o;
  };
  const login = (req, res, user) => {
    run('DELETE FROM sessions WHERE expires<=?', Date.now());
    if (req.sessionToken) run('DELETE FROM sessions WHERE token=?', tokenHash(req.sessionToken));
    const token = randomBytes(32).toString('hex');
    run('INSERT INTO sessions VALUES(?,?,?)', tokenHash(token), user.id, Date.now() + 7 * 86400000);
    res.cookie('papashon_session', token, {
      ...sessionCookie,
      maxAge: 7 * 86400000,
    });
    return { id: user.id, name: user.name, email: user.email, role: user.role };
  };
  const attempts = new Map();
  const dummyPassword = hashPassword(randomBytes(32).toString('hex'));
  function throttle(req) {
    const key = req.ip;
    const now = Date.now();
    for (const [ip, attempt] of attempts) {
      if (now - attempt.since >= 60000) attempts.delete(ip);
    }
    let a = attempts.get(key);
    if (!a || now - a.since > 60000) a = { since: now, count: 0 };
    a.count++;
    attempts.set(key, a);
    if (a.count > 20) fail('Забагато спроб. Спробуйте за хвилину.', 429);
  }
  app.get('/api/auth/me', (req, res) => res.json({ user: req.user ?? null }));
  app.post('/api/auth/register', (req, res) => {
    throttle(req);
    const { name, password } = req.body;
    const email = (typeof req.body.email === 'string' ? req.body.email : '')
      .trim()
      .toLowerCase();
    if (typeof name !== 'string' || name.trim().length < 2 || name.length > 80)
      fail('Введіть ім’я від 2 до 80 символів.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 150)
      fail('Введіть коректний email.');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128)
      fail('Пароль має містити від 8 до 128 символів.');
    if (one('SELECT id FROM users WHERE email=?', email)) fail('Цей email уже зареєстровано.', 409);
    const id = Number(
      run(
        'INSERT INTO users(name,email,password) VALUES(?,?,?)',
        name.trim(),
        email,
        hashPassword(password),
      ).lastInsertRowid,
    );
    res.status(201).json({ user: login(req, res, one('SELECT * FROM users WHERE id=?', id)) });
  });
  app.post('/api/auth/login', (req, res) => {
    throttle(req);
    const email = (typeof req.body.email === 'string' ? req.body.email : '')
      .trim()
      .toLowerCase();
    const password = req.body.password;
    if (typeof password !== 'string' || password.length > 128)
      fail('Невірний email або пароль.', 401);
    const u = email.length <= 150 ? one('SELECT * FROM users WHERE email=?', email) : null;
    const valid = verifyPassword(password, u?.password ?? dummyPassword);
    if (!valid || !u) fail('Невірний email або пароль.', 401);
    res.json({ user: login(req, res, u) });
  });
  app.post('/api/auth/logout', auth, (req, res) => {
    run('DELETE FROM sessions WHERE token=?', tokenHash(req.sessionToken));
    res.clearCookie('papashon_session', sessionCookie);
    res.json({ ok: true });
  });
  app.get('/api/catalog', (req, res) => {
    const activeResources = all('SELECT * FROM resources WHERE active=1 ORDER BY capacity DESC');
    const services = all('SELECT * FROM services WHERE active=1').map((s) => {
      const resources = activeResources.filter(
        (r) => r.service_id === (s.category === 'private' ? 'animator' : s.id),
      );
      const groups = new Map();
      for (const r of resources) {
        const key =
          s.id === 'table'
            ? r.seating_group || r.id
            : ['bowling', 'billiards'].includes(s.id)
              ? 'all'
              : r.id;
        const group = groups.get(key) ?? { count: 0, capacity: 0, limits: [] };
        group.count++;
        group.capacity += r.capacity;
        group.limits.push(group.capacity);
        groups.set(key, group);
      }
      return {
        ...s,
        capacity_by_count: Array.from(
          { length: Math.max(0, ...Array.from(groups.values(), (g) => g.count)) },
          (_, n) => Math.max(...Array.from(groups.values(), (g) => g.limits[n] ?? 0)),
        ),
        resource_count: resources.length,
        max_resource_count: Math.max(0, ...[...groups.values()].map((g) => g.count)),
        max_group_capacity: Math.min(
          ['animators', 'private'].includes(s.category) ? s.capacity : Infinity,
          Math.max(0, ...[...groups.values()].map((g) => g.capacity)),
        ),
      };
    });
    res.json({ services, settings: one('SELECT * FROM settings WHERE id=1') });
  });
  app.get('/api/availability', (req, res) => {
    const exclude = excludedOrder(req, req.query.exclude ?? 0);
    const itemId = req.query.item_id === undefined ? undefined : Number(req.query.item_id);
    if (itemId !== undefined && (!Number.isSafeInteger(itemId) || itemId < 0))
      fail('Некоректний номер позиції.');
    if (itemId && (!exclude || !one('SELECT id FROM order_items WHERE order_id=? AND id=? AND service_id=?', exclude, itemId, String(req.query.service_id))))
      fail('Позиція замовлення не знайдена.', 404);
    res.json(
      store.availability(
        String(req.query.service_id),
        String(req.query.date),
        Number(req.query.quantity ?? 1),
        Number(req.query.guests ?? 1),
        exclude,
        req.query.resource_count === undefined ? 1 : Number(req.query.resource_count),
        req.query.duration === undefined ? undefined : Number(req.query.duration),
        itemId,
      ),
    );
  });
  function excludedOrder(req, value) {
    if (typeof value !== 'string' && typeof value !== 'number')
      fail('Некоректний номер замовлення.');
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 0) fail('Некоректний номер замовлення.');
    if (id) {
      if (req.user?.role !== 'admin') fail('Доступ заборонено.', 403);
      const order = store.getOrder(id);
      if (!['pending', 'confirmed'].includes(order.status)) fail('Це замовлення вже не можна редагувати.', 409);
    }
    return id;
  }
  app.post('/api/quote', (req, res) => {
    const exclude = excludedOrder(req, req.body.excludeId ?? 0);
    res.json(store.buildItems(req.body, exclude));
  });
  const requireQuote = (req, res, next) => {
    if (!Number.isFinite(req.body.expectedTotal) || req.body.expectedTotal < 0 ||
      !Array.isArray(req.body.expectedItems) || req.body.expectedItems.length > 50)
      fail('Оновіть розрахунок перед надсиланням.', 409);
    next();
  };
  app.post('/api/orders', auth, requireQuote, (req, res) =>
    res.status(201).json(store.saveOrder(req.user.id, req.body)),
  );
  app.get('/api/orders', auth, (req, res) =>
    res.json(
      all(
        `SELECT o.*,u.name AS client_name FROM orders o JOIN users u ON o.user_id=u.id ${req.user.role === 'admin' ? '' : 'WHERE o.user_id=?'} ORDER BY o.id DESC`,
        ...(req.user.role === 'admin' ? [] : [req.user.id]),
      ),
    ),
  );
  app.get('/api/orders/:id', auth, (req, res) => res.json(own(req, Number(req.params.id))));
  app.get('/api/orders/:id/invoice', auth, (req, res) => res.json(own(req, Number(req.params.id))));
  app.post('/api/orders/:id/demo-payment', auth, (req, res) => {
    const id = idNumber(req.params.id);
    const order = transaction(() => {
      const o = own(req, id);
      if (o.user_id !== req.user.id) fail('Оплатити можна лише власне замовлення.', 403);
      if (o.status !== 'confirmed' || o.refund !== 'none' || o.total <= 0)
        fail('Оплата доступна лише для підтверджених платних замовлень.', 409);
      if (o.paid) fail('Це замовлення вже оплачене.', 409);
      checkSchedule(o.id);
      if (req.body.total !== o.total) fail('Сума змінилася. Перегляньте оновлений рахунок.', 409);
      if (req.body.card === 'declined')
        fail('Операцію відхилено. Спробуйте ще раз.', 402);
      if (req.body.card !== 'approved') fail('Оберіть дію для оплати.');
      run('UPDATE orders SET paid=1,demo_paid_at=CURRENT_TIMESTAMP WHERE id=?', id);
      notify(o.user_id, id, 'Оплату позначено. Кошти не списано.');
      return store.getOrder(id);
    });
    res.json(order);
  });
  app.post('/api/orders/:id/cancel', auth, (req, res) => {
    const o = own(req, Number(req.params.id));
    if (!['pending', 'confirmed'].includes(o.status)) fail('Замовлення вже закрите.');
    if (
      req.user.role !== 'admin' &&
      (o.date < kyivDate() ||
        (o.date === kyivDate() &&
          o.items.filter((i) => i.kind !== 'extra').some((i) => i.start <= kyivTime())))
    )
      fail('Можна скасувати лише майбутнє замовлення.');
    transaction(() => {
      run("UPDATE orders SET status='cancelled' WHERE id=?", o.id);
      notify(o.user_id, o.id, 'Замовлення скасовано. Ресурси звільнено.');
    });
    res.json(store.getOrder(o.id));
  });
  app.post('/api/orders/:id/requests', auth, (req, res) => {
    const o = own(req, Number(req.params.id));
    if (!['pending', 'confirmed'].includes(o.status)) fail('Замовлення вже закрите.');
    if (
      o.date < kyivDate() ||
      (o.date === kyivDate() && o.items.some((i) => i.kind !== 'extra' && i.start <= kyivTime()))
    )
      fail('Запит можна надіслати до початку візиту.');
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    if (message.length < 5 || message.length > 2000) fail('Опишіть зміни: від 5 до 2000 символів.');
    if (one("SELECT id FROM change_requests WHERE order_id=? AND status='open' AND message=?", o.id, message))
      fail('Такий запит уже очікує опрацювання.', 409);
    run('INSERT INTO change_requests(order_id,message) VALUES(?,?)', o.id, message);
    res.status(201).json({ ok: true });
  });
  app.get('/api/notifications', auth, (req, res) =>
    res.json(all('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC', req.user.id)),
  );
  app.post('/api/notifications/read', auth, (req, res) => {
    run('UPDATE notifications SET is_read=1 WHERE user_id=?', req.user.id);
    res.json({ ok: true });
  });
  app.use('/api/admin', auth, admin);
  app.get('/api/admin/data', (req, res) =>
    res.json({
      services: all('SELECT * FROM services'),
      resources: all('SELECT * FROM resources'),
      sessions: all(
        'SELECT ss.*,e.reason FROM service_sessions ss LEFT JOIN hosted_events e ON e.session_id=ss.id ORDER BY ss.time',
      ),
      blocks: all(
        'SELECT b.*,r.name AS resource_name FROM blocks b JOIN resources r ON b.resource_id=r.id ORDER BY date,start',
      ),
      settings: one('SELECT * FROM settings WHERE id=1'),
      requests: all(
        'SELECT c.*,u.name AS client_name FROM change_requests c JOIN orders o ON c.order_id=o.id JOIN users u ON o.user_id=u.id ORDER BY c.id DESC',
      ),
    }),
  );
  app.get('/api/admin/calendar', (req, res) => {
    const date = req.query.date;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      isNaN(Date.parse(date)) || new Date(date + 'T12:00:00Z').toISOString().slice(0,10) !== date)
      fail('Оберіть коректну дату.');
    res.json([
      ...all(
        "SELECT i.*,o.id AS order_id,o.status,o.guests,u.name AS client_name FROM order_items i JOIN orders o ON i.order_id=o.id JOIN users u ON o.user_id=u.id WHERE o.date=? AND o.status IN ('pending','confirmed','completed')",
        date,
      ),
      ...store
        .dailyEvents(date)
        .filter((e) => date >= kyivDate() && !e.unavailable)
        .map((e) => ({ ...e, kind: 'event', id: -e.session_id })),
    ]);
  });
  app.put('/api/admin/orders/:id', requireQuote, (req, res) => {
    if (!Number.isSafeInteger(req.body.expectedRevision) || req.body.expectedRevision < 0)
      fail('Замовлення змінилося. Відкрийте його повторно.', 409);
    res.json(store.saveOrder(req.user.id, req.body, idNumber(req.params.id)));
  });
  app.patch('/api/admin/orders/:id', (req, res) => {
    const o = store.getOrder(idNumber(req.params.id));
    const { status, paid } = req.body;
    transaction(() => {
      if (status === undefined && paid === undefined && req.body.refunded !== true)
        fail('Вкажіть дію для замовлення.');
      if (status !== undefined) {
        const allowed = {
          pending: ['confirmed', 'rejected', 'cancelled'],
          confirmed: ['completed', 'cancelled'],
        };
        if (typeof status !== 'string' || !Object.hasOwn(allowed, o.status) || !allowed[o.status].includes(status))
          fail('Недопустима зміна статусу.');
        if (status === 'confirmed') {
          checkSchedule(o.id);
          store.buildItems(o, o.id);
        }
        if (
          status === 'completed' &&
          (o.date > kyivDate() ||
            (o.date === kyivDate() &&
              o.items.filter((i) => i.kind !== 'extra').some((i) => i.end > kyivTime())))
        )
          fail('Завершити замовлення можна після закінчення послуг.');
        run('UPDATE orders SET status=? WHERE id=?', status, o.id);
        const labels = {
          confirmed: 'підтверджено',
          rejected: 'відхилено',
          cancelled: 'скасовано',
          completed: 'завершено',
        };
        notify(o.user_id, o.id, `Ваше замовлення ${labels[status]}.`);
      }
      if (req.body.refunded === true) {
        if (status || paid !== undefined || o.refund !== 'pending')
          fail('Це замовлення не потребує повернення.');
        run("UPDATE orders SET refund='done',paid=0 WHERE id=?", o.id);
        notify(
          o.user_id,
          o.id,
          o.demo_paid_at
            ? 'Адміністратор підтвердив повернення в обліку.'
            : 'Адміністратор відзначив повернення коштів.',
        );
      }
      if (paid !== undefined) {
        if (paid && o.total <= 0) fail('Замовлення безкоштовне.');
        if (typeof paid !== 'boolean') fail('Некоректний статус оплати.');
        if (!['confirmed','completed'].includes(status ?? o.status) &&
          !(o.status === 'pending' && status === undefined && !paid && o.paid))
          fail('Оплату можна позначити після підтвердження заявки.', 409);
        if (o.demo_paid_at)
          fail('Оплату вже позначено. Для повернення скасуйте замовлення.', 409);
        if (paid === !!o.paid) return;
        run('UPDATE orders SET paid=? WHERE id=?', paid ? 1 : 0, o.id);
        notify(o.user_id, o.id, paid ? 'Оплату замовлення відзначено.' : 'Позначку оплати знято.');
      }
    });
    res.json(store.getOrder(o.id));
  });
  app.patch('/api/admin/requests/:id', (req, res) => {
    const r = one(
      'SELECT c.*,o.user_id FROM change_requests c JOIN orders o ON c.order_id=o.id WHERE c.id=?',
      idNumber(req.params.id),
    );
    if (!r) fail('Запит не знайдено.', 404);
    if (r.status !== 'open') fail('Цей запит уже закрито.', 409);
    if (!['resolved', 'declined'].includes(req.body.status)) fail('Некоректний статус.');
    transaction(() => {
      run('UPDATE change_requests SET status=? WHERE id=?', req.body.status, r.id);
      notify(
        r.user_id,
        r.order_id,
        req.body.status === 'resolved'
          ? 'Ваш запит на зміну опрацьовано. Перегляньте замовлення.'
          : 'Ваш запит на зміну відхилено. Зверніться до адміністратора.',
      );
    });
    res.json({ ok: true });
  });
  function checkSchedule(orderId = null) {
    if (
      orderId === null &&
      one(
        `SELECT 1 FROM hosted_events a JOIN hosted_events b ON a.resource_id=b.resource_id AND a.session_id<b.session_id WHERE a.reason='' AND b.reason='' AND a.start<b.end AND b.start<a.end`,
      )
    )
      fail('У ведучого вже є інший сеанс у цей час.', 409);
    const conflict = one(
      `
 WITH booked AS (
 SELECT o.id AS booking,o.date,i.service_id,i.start,i.end,i.kind,i.quantity,i.session_id,i.resource_id,
 COALESCE(i.participants,o.guests) AS people,r.capacity,r.seating_group,r.opens,r.closes,r.active,
 s.active AS enabled,s.category,s.capacity AS places,ss.capacity AS seats, ss.active AS scheduled,ss.time
 FROM orders o JOIN order_items i ON i.order_id=o.id JOIN services s ON s.id=i.service_id
 LEFT JOIN resources r ON r.id=i.resource_id LEFT JOIN service_sessions ss ON ss.id=i.session_id
 WHERE o.status IN ('pending','confirmed') AND (o.date>? OR (o.date=? AND (i.end>? OR i.kind='extra')))
 ),
 conflicts AS (
 SELECT booking FROM booked b JOIN settings h ON h.id=1
 WHERE NOT enabled OR (kind!='extra' AND (start<h.opens OR end>h.closes))
 OR (kind='resource' AND (NOT active OR start< b.opens OR end>b.closes))
 OR (category IN ('private','animators') AND people>places)
 OR (kind='session' AND (NOT scheduled OR time!=start OR NOT EXISTS(
 SELECT 1 FROM hosted_events e WHERE e.session_id=b.session_id AND e.reason='' AND e.end=b.end
 AND NOT EXISTS(SELECT 1 FROM blocks x WHERE x.resource_id=e.resource_id AND x.date=b.date AND x.start<e.end AND x.end>e.start)
 )))
 OR (kind='resource' AND EXISTS(SELECT 1 FROM hosted_events e WHERE e.resource_id=b.resource_id AND e.reason='' AND e.start<b.end AND e.end>b.start
 AND NOT EXISTS(SELECT 1 FROM blocks x WHERE x.resource_id=e.resource_id AND x.date=b.date AND x.start<e.end AND x.end>e.start)))
 UNION ALL
 SELECT booking FROM booked WHERE kind='resource'
 GROUP BY booking,service_id,start,end
 HAVING MAX(people)>SUM(capacity) OR (service_id='table' AND COUNT(*)>1 AND
 (COUNT(DISTINCT seating_group)!=1 OR MIN(seating_group)=''))
 UNION ALL
 SELECT b.booking FROM booked b JOIN (
 SELECT date,service_id,session_id FROM booked WHERE kind IN ('daily','session')
 GROUP BY date,service_id,session_id HAVING SUM(quantity)>COALESCE(seats,places)
 ) full_session ON b.date=full_session.date AND b.service_id=full_session.service_id AND b.session_id IS full_session.session_id
 )
 SELECT booking FROM conflicts WHERE ? IS NULL OR booking=? LIMIT 1`,
      kyivDate(),
      kyivDate(),
      kyivTime(),
      orderId,
      orderId,
    );
    if (conflict)
      fail(
        'Конфлікт із бронюванням №' +
          conflict.booking +
          '. Перевірте графік і місткість або перенесіть бронювання.',
        409,
      );
  }
  function changeSchedule(sql, ...values) {
    transaction(() => {
      run(sql, ...values);
      checkSchedule();
    });
  }
  app.patch('/api/admin/services/:id', (req, res) => {
    const s = one('SELECT * FROM services WHERE id=?', req.params.id);
    if (!s) fail('Послугу не знайдено.', 404);
    const b = { ...s, ...req.body };
    if (
      typeof b.name !== 'string' ||
      !b.name.trim() ||
      b.name.length > 150 ||
      typeof b.description !== 'string' ||
      b.description.length > 5000 ||
      !Number.isInteger(b.price) ||
      b.price < 0 ||
      b.price > 1000000 ||
      !Number.isInteger(b.capacity) ||
      b.capacity < (s.kind === 'extra' ? 0 : 1) ||
      b.capacity > 1000 ||
      !Number.isInteger(b.duration) ||
      (s.kind === 'extra'
        ? b.duration !== 0
        : b.duration < 30 ||
          b.duration > (['bowling', 'billiards'].includes(s.id) ? 240 : 600) ||
          b.duration % 30)
    )
      fail('Перевірте назву, ціну, місткість і тривалість (крок 30 хв).');
    changeSchedule(
      'UPDATE services SET name=?,description=?,price=?,duration=?,capacity=?,active=? WHERE id=?',
      b.name.trim(),
      b.description,
      b.price,
      b.duration,
      b.capacity,
      b.active ? 1 : 0,
      s.id,
    );
    res.json({ ok: true });
  });
  const checkHours = (b) => {
    if (
      !/^([01]\d|2[0-3]):[03]0$/.test(b.opens) ||
      !/^([01]\d|2[0-3]):[03]0$/.test(b.closes) ||
      b.opens >= b.closes
    )
      fail('Графік: час із кроком 30 хв, відкриття раніше закриття.');
  };
  app.patch('/api/admin/settings', (req, res) => {
    checkHours(req.body);
    changeSchedule(
      'UPDATE settings SET opens=?,closes=? WHERE id=1',
      req.body.opens,
      req.body.closes,
    );
    res.json({ ok: true });
  });
  app.patch('/api/admin/resources/:id', (req, res) => {
    const r = one('SELECT * FROM resources WHERE id=?', Number(req.params.id));
    if (!r) fail('Ресурс не знайдено.', 404);
    const b = { ...r, ...req.body };
    checkHours(b);
    if (
      typeof b.name !== 'string' ||
      !b.name.trim() ||
      b.name.length > 100 ||
      !Number.isInteger(b.capacity) ||
      b.capacity < 1 ||
      b.capacity > 120
    )
      fail('Перевірте назву та місткість ресурсу.');
    changeSchedule(
      'UPDATE resources SET name=?,capacity=?,opens=?,closes=?,active=?,seating_group=? WHERE id=?',
      b.name.trim(),
      b.capacity,
      b.opens,
      b.closes,
      b.active ? 1 : 0,
      String(b.seating_group ?? '').slice(0, 50),
      r.id,
    );
    res.json({ ok: true });
  });
  app.post('/api/admin/resources', (req, res) => {
    const s = one(
      "SELECT * FROM services WHERE id=? AND kind='resource'",
      String(req.body.service_id),
    );
    if (!s || s.category === 'private') fail('Додавайте ведучих до спільного списку аніматорів.');
    const name = String(req.body.name ?? '').trim();
    if (!name || name.length > 100) fail('Вкажіть назву ресурсу.');
    run('INSERT INTO resources(service_id,name,capacity) VALUES(?,?,?)', s.id, name, s.capacity);
    res.status(201).json({ ok: true });
  });
  app.patch('/api/admin/sessions/:id', (req, res) => {
    const s = one('SELECT * FROM service_sessions WHERE id=?', Number(req.params.id));
    if (!s) fail('Сеанс не знайдено.', 404);
    const host = Number(req.body.host_id ?? s.host_id);
    if (!one("SELECT id FROM resources WHERE id=? AND service_id='animator'", host))
      fail('Оберіть ведучого.');
    const capacity = Number(req.body.capacity ?? s.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 120)
      fail('Місткість від 1 до 120.');
    changeSchedule(
      'UPDATE service_sessions SET host_id=?,capacity=?,active=? WHERE id=?',
      host,
      capacity,
      (req.body.active ?? s.active) ? 1 : 0,
      s.id,
    );
    res.json({ ok: true });
  });
  app.post('/api/admin/blocks', (req, res) => {
    const b = req.body;
    store.validateDate(b.date);
    checkHours({ opens: b.start, closes: b.end });
    if (!one('SELECT id FROM resources WHERE id=?', Number(b.resource_id)))
      fail('Ресурс не знайдено.');
    if (
      one(
        "SELECT i.id FROM order_items i JOIN orders o ON i.order_id=o.id WHERE o.date=? AND o.status IN ('pending','confirmed') AND i.resource_id=? AND i.start<? AND i.end>?",
        b.date,
        Number(b.resource_id),
        b.end,
        b.start,
      )
    )
      fail('Спочатку перенесіть або скасуйте бронювання на цей час.', 409);
    changeSchedule(
      'INSERT INTO blocks(resource_id,date,start,end,reason) VALUES(?,?,?,?,?)',
      Number(b.resource_id),
      b.date,
      b.start,
      b.end,
      String(b.reason ?? 'Недоступно').slice(0, 200),
    );
    res.status(201).json({ ok: true });
  });
  app.delete('/api/admin/blocks/:id', (req, res) => {
    changeSchedule('DELETE FROM blocks WHERE id=?', Number(req.params.id));
    res.json({ ok: true });
  });
  app.use('/api', (req, res) => res.status(404).json({ error: 'Сторінку API не знайдено.' }));
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed')
      return res.status(400).json({ error: 'Неправильний формат JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Завеликий запит.' });
    if (!(err instanceof AppError)) console.error(err);
    res.status(err.status ?? 500).json({
      error: err instanceof AppError ? err.message : 'Помилка сервера. Спробуйте ще раз.',
    });
  });
  return app;
}
