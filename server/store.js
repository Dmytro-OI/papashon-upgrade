import { bookingEngine } from './booking-engine.js';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { services, resourceNames } from './seed.js';

import { fail, kyivDate, kyivTime } from './shared.js';
export { AppError, fail, kyivDate, kyivTime } from './shared.js';
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
export function verifyPassword(password, hash) {
  if (typeof hash !== 'string' || !/^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(hash)) return false;
  const [salt, value] = hash.split(':');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(value, 'hex'));
}
export const tokenHash = (t) => createHash('sha256').update(t).digest('hex');

export function createStore(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  db.exec(`
 CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'client');
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),expires INTEGER);
 CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1),opens TEXT,closes TEXT);
 CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY,name TEXT,category TEXT,kind TEXT,price INTEGER,duration INTEGER,capacity INTEGER,image TEXT,subtitle TEXT,description TEXT,active INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS resources(id INTEGER PRIMARY KEY,service_id TEXT REFERENCES services(id),name TEXT,capacity INTEGER,opens TEXT DEFAULT '10:00',closes TEXT DEFAULT '22:00',active INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS service_sessions(id INTEGER PRIMARY KEY,service_id TEXT REFERENCES services(id),time TEXT,capacity INTEGER,active INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS blocks(id INTEGER PRIMARY KEY,resource_id INTEGER REFERENCES resources(id),date TEXT,start TEXT,end TEXT,reason TEXT);
 CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),date TEXT,guests INTEGER,comment TEXT,status TEXT DEFAULT 'pending',paid INTEGER DEFAULT 0,created TEXT DEFAULT CURRENT_TIMESTAMP,total INTEGER);
 CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY,order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,service_id TEXT REFERENCES services(id),resource_id INTEGER REFERENCES resources(id),session_id INTEGER REFERENCES service_sessions(id),name TEXT,kind TEXT,start TEXT,end TEXT,quantity INTEGER,price INTEGER);
 CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),order_id INTEGER REFERENCES orders(id),message TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP,is_read INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS change_requests(id INTEGER PRIMARY KEY,order_id INTEGER REFERENCES orders(id),message TEXT,status TEXT DEFAULT 'open',created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS items_by_order ON order_items(order_id);
 CREATE INDEX IF NOT EXISTS blocks_by_day ON blocks(date,resource_id);
 CREATE INDEX IF NOT EXISTS item_resource ON order_items(resource_id,start,end);
 CREATE INDEX IF NOT EXISTS order_day ON orders(date,status);
 `);
  const addColumn = (table, name, definition) => {
    if (
      !db
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .some((c) => c.name === name)
    )
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
  };
  addColumn('service_sessions', 'host_id', 'INTEGER REFERENCES resources(id)');
  addColumn('orders', 'booking_type', "TEXT DEFAULT 'legacy'");
  addColumn('orders', 'demo_paid_at', 'TEXT');
  addColumn('orders', 'refund', "TEXT NOT NULL DEFAULT 'none'");
  db.exec(`
 CREATE TRIGGER IF NOT EXISTS close_order AFTER UPDATE OF status ON orders
 WHEN NEW.status IN ('cancelled','rejected','completed')
 BEGIN
 UPDATE change_requests SET status='closed' WHERE order_id=NEW.id AND status='open';
 UPDATE orders SET refund='pending' WHERE id=NEW.id AND NEW.status!='completed' AND NEW.paid=1 AND NEW.total>0 AND NEW.refund='none';
 END;
 UPDATE orders SET refund='pending' WHERE status IN ('cancelled','rejected') AND paid=1 AND total>0 AND refund='none';
 UPDATE change_requests SET status='closed' WHERE status='open' AND order_id IN (SELECT id FROM orders WHERE status IN ('completed','cancelled','rejected'));
 `);
  addColumn('orders', 'children', 'INTEGER DEFAULT 0');
  addColumn('orders', 'revision', 'INTEGER NOT NULL DEFAULT 0');
  db.exec(
    'CREATE TRIGGER IF NOT EXISTS bump_order_revision AFTER UPDATE ON orders WHEN NEW.revision=OLD.revision BEGIN UPDATE orders SET revision=revision+1 WHERE id=NEW.id; END;',
  );
  for (const [name, definition] of Object.entries({
    participants: 'INTEGER',
    duration: 'INTEGER',
    rate: 'REAL',
    rate_duration: 'INTEGER',
    group_key: "TEXT DEFAULT ''",
    parent_group: "TEXT DEFAULT ''",
  }))
    addColumn('order_items', name, definition);
  addColumn('resources', 'seating_group', "TEXT DEFAULT ''");
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  if (!one('SELECT id FROM settings')) run("INSERT INTO settings VALUES(1,'10:00','22:00')");
  if (!one('SELECT id FROM services LIMIT 1'))
    transaction(() => {
      const stmt = db.prepare(
        'INSERT INTO services(id,name,category,kind,price,duration,capacity,image,subtitle,description) VALUES(?,?,?,?,?,?,?,?,?,?)',
      );
      for (const s of services) stmt.run(...s);
      for (const [sid, names] of Object.entries(resourceNames))
        for (const name of names)
          run(
            'INSERT INTO resources(service_id,name,capacity) VALUES(?,?,?)',
            sid,
            name,
            one('SELECT capacity FROM services WHERE id=?', sid).capacity,
          );
      for (const [sid, times] of [
        ['show', ['12:00', '15:00', '18:00']],
        ['workshop', ['11:00', '14:00', '17:00']],
      ])
        for (const time of times)
          run(
            'INSERT INTO service_sessions(service_id,time,capacity) VALUES(?,?,?)',
            sid,
            time,
            one('SELECT capacity FROM services WHERE id=?', sid).capacity,
          );
    });
  run("UPDATE services SET category='rooms' WHERE id='heroes' AND category='celebrations'");
  if (!one('SELECT id FROM users LIMIT 1')) {
    run(
      'INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)',
      'Адміністратор',
      'admin@papashon.demo',
      hashPassword('Admin2026!'),
      'admin',
    );
    run(
      'INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)',
      'Кирило Незборецький',
      'client@papashon.demo',
      hashPassword('Client2026!'),
      'client',
    );
  }
  if (!one("SELECT name FROM schema_migrations WHERE name='cafe-groups-v1'"))
    transaction(() => {
      const tables = all("SELECT id FROM resources WHERE service_id='table' ORDER BY id");
      for (let index = 0; index < tables.length; index++)
        run(
          "UPDATE resources SET seating_group=? WHERE id=? AND seating_group=''",
          `pair-${Math.floor(index / 2) + 1}`,
          tables[index].id,
        );
      run("INSERT INTO schema_migrations VALUES('cafe-groups-v1')");
    });
  if (!one("SELECT name FROM schema_migrations WHERE name='flexible-visit-v1'"))
    transaction(() => {
      const previousDescriptions = [
        [
          'lego',
          'Власний простір для дня народження в яскравому стилі LEGO. До 16 гостей, оренда на 2 години. Їжу та розважальну програму можна додати окремо.',
        ],
        [
          'mavka',
          'Казкова кімната для найтепліших сімейних свят. До 14 гостей. Базовий тариф за 2 години оренди.',
        ],
        [
          'heroes',
          'Тематичний простір для святкування дня народження. До 18 гостей, 2 години оренди. Додайте аніматора, частування та квитки до парку у спільне замовлення.',
        ],
        [
          'show',
          'Чарівне інтерактивне шоу для дітей і дорослих. Квиток на одного гостя. Щоденні сеанси о 12:00, 15:00 та 18:00.',
        ],
        [
          'workshop',
          'Створюємо яскравий сувенір власноруч. Матеріали включено. Для дітей від 5 років. Сеанси о 11:00, 14:00 та 17:00.',
        ],
        [
          'pizza',
          'Томатний соус, моцарела та базилік. 450 г. Додається до замовлення з відвідуванням комплексу.',
        ],
      ];
      for (const [id, description] of previousDescriptions)
        run(
          'UPDATE services SET description=? WHERE id=? AND description=?',
          services.find((s) => s[0] === id)[9],
          id,
          description,
        );
      run("INSERT INTO schema_migrations VALUES('flexible-visit-v1')");
    });
  if (!one("SELECT name FROM schema_migrations WHERE name='hosted-events-v1'"))
    transaction(() => {
      for (const s of services.filter((s) => s[2] === 'private'))
        run(
          'INSERT OR IGNORE INTO services(id,name,category,kind,price,duration,capacity,image,subtitle,description) VALUES(?,?,?,?,?,?,?,?,?,?)',
          ...s,
        );
      const hosts = all("SELECT id FROM resources WHERE service_id='animator' ORDER BY id");
      for (const session of all('SELECT id,time FROM service_sessions WHERE host_id IS NULL')) {
        const host = hosts[['14:00', '15:00', '17:00'].includes(session.time) ? 1 : 0] ?? hosts[0];
        if (host) run('UPDATE service_sessions SET host_id=? WHERE id=?', host.id, session.id);
      }
      run("INSERT INTO schema_migrations VALUES('hosted-events-v1')");
    });
  db.exec(`
 CREATE VIEW IF NOT EXISTS hosted_events AS
 SELECT ss.id AS session_id,ss.service_id,ss.host_id AS resource_id,s.name,r.name AS host_name,
 ss.time AS start,substr(time(ss.time,'+'||s.duration||' minutes'),1,5) AS end,ss.capacity,
 CASE WHEN s.active=0 THEN 'Послугу вимкнено'
 WHEN ss.time<h.opens OR time(ss.time,'+'||s.duration||' minutes')>h.closes||':00' OR time(ss.time,'+'||s.duration||' minutes')<=ss.time||':00' THEN 'Поза графіком'
 WHEN r.id IS NULL OR r.active=0 OR r.opens>ss.time OR time(ss.time,'+'||s.duration||' minutes')>r.closes||':00' THEN 'Ведучий недоступний'
 ELSE '' END AS reason
 FROM service_sessions ss JOIN services s ON ss.service_id=s.id
 LEFT JOIN resources r ON r.id=ss.host_id AND r.service_id='animator'
 JOIN settings h ON h.id=1 WHERE ss.active=1
 `);
  if (!one("SELECT name FROM schema_migrations WHERE name='interface-copy-v1'"))
    transaction(() => {
      run(
        'UPDATE services SET description=? WHERE id=? AND description=?',
        services.find((s) => s[0] === 'cake')[9],
        'cake',
        'Демонстраційний святковий торт, 1 кг. Побажання до оформлення залиште в коментарі.',
      );
      for (const [before, after] of [
        ['Демооплату проведено. Реальні кошти не списано.', 'Оплату позначено. Кошти не списано.'],
        [
          'Адміністратор підтвердив тестове повернення.',
          'Адміністратор підтвердив повернення в обліку.',
        ],
      ])
        run('UPDATE notifications SET message=? WHERE message=?', after, before);
      run("INSERT INTO schema_migrations VALUES('interface-copy-v1')");
    });
  run(
    "UPDATE services SET description=? WHERE id='table' AND description=?",
    services.find((s) => s[0] === 'table')[9],
    'Зарезервуйте столик до 6 гостей на 90 хвилин. Бронювання безкоштовне. Оберіть страви в наступному кроці.',
  );
  const notify = (uid, oid, message) =>
    run('INSERT INTO notifications(user_id,order_id,message) VALUES(?,?,?)', uid, oid, message);
  function expire() {
    transaction(() => {
      const stale = all(
        "SELECT o.* FROM orders o WHERE status='pending' AND (date < ? OR (date=? AND (SELECT MIN(start) FROM order_items WHERE order_id=o.id AND kind!='extra') <= ?))",
        kyivDate(),
        kyivDate(),
        kyivTime(),
      );
      for (const o of stale) {
        run("UPDATE orders SET status='cancelled' WHERE id=?", o.id);
        notify(
          o.user_id,
          o.id,
          'Заявку автоматично скасовано: час початку минув без підтвердження.',
        );
      }
    });
  }
  function validateDate(date) {
    if (
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      isNaN(Date.parse(date)) ||
      new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date
    )
      fail('Оберіть коректну дату.');
    if (date < kyivDate()) fail('Не можна бронювати минулу дату.');
    const max = new Date();
    max.setUTCDate(max.getUTCDate() + 180);
    if (date > kyivDate(max)) fail('Бронювання доступне на 180 днів уперед.');
  }
  const { buildItems, availability, dailyEvents } = bookingEngine({ all, one, validateDate });
  function checkPaidChanges(old, calculated) {
    if (!old?.demo_paid_at) return;
    const lines = (items) =>
      items
        .map((i) =>
          [
            i.service_id,
            i.quantity,
            i.price,
            i.kind === 'daily' ? '' : i.duration,
            i.participants ?? old.guests,
          ].join('|'),
        )
        .sort()
        .join(';');
    if (
      old.total !== calculated.total ||
      old.guests !== calculated.guests ||
      (old.children ?? 0) !== calculated.children ||
      lines(old.items) !== lines(calculated.items)
    )
      fail(
        'Після підтвердження оплати можна перенести візит без зміни послуг, тривалості та вартості.',
        409,
      );
  }
  function checkRevision(old, expectedRevision) {
    if (old && expectedRevision !== undefined && expectedRevision !== old.revision)
      fail('Замовлення змінилося. Відкрийте його повторно.', 409);
  }
  function checkEditable(old) {
    if (!old) return;
    if (!['pending', 'confirmed'].includes(old.status))
      fail('Це замовлення вже не можна редагувати.');
    if (
      old.date < kyivDate() ||
      (old.date === kyivDate() &&
        old.items.some((i) => i.kind !== 'extra' && i.start <= kyivTime()))
    )
      fail('Замовлення можна змінити лише до початку візиту.', 409);
    if (old.paid && !old.demo_paid_at)
      fail('Перед зміною оплаченого замовлення зніміть позначку оплати.');
  }
  function saveOrder(uid, input, editId = 0) {
    return transaction(() => {
      const old = editId ? getOrder(editId) : null;
      checkRevision(old, input.expectedRevision);
      checkEditable(old);
      const calculated = buildItems(input, editId);
      checkPaidChanges(old, calculated);
      if (
        input.expectedTotal !== undefined &&
        (input.expectedTotal !== calculated.total ||
          (input.expectedItems !== undefined &&
            JSON.stringify(calculated.items.map((i) => [i.price, i.end])) !==
              JSON.stringify(input.expectedItems)))
      )
        fail('Умови змінилися. Перевірте оновлену суму й час перед підтвердженням.', 409);
      const comment = String(input.comment ?? '').trim();
      if (comment.length > 2000) fail('Коментар має містити до 2000 символів.');
      let id = editId;
      if (editId) {
        run(
          'UPDATE orders SET date=?,guests=?,comment=?,total=?,booking_type=?,children=? WHERE id=?',
          input.date,
          calculated.guests,
          comment,
          calculated.total,
          calculated.booking_type,
          calculated.children,
          id,
        );
        run('DELETE FROM order_items WHERE order_id=?', id);
      } else
        id = Number(
          run(
            'INSERT INTO orders(user_id,date,guests,comment,total,booking_type,children) VALUES(?,?,?,?,?,?,?)',
            uid,
            input.date,
            calculated.guests,
            comment,
            calculated.total,
            calculated.booking_type,
            calculated.children,
          ).lastInsertRowid,
        );
      for (const i of calculated.items)
        run(
          'INSERT INTO order_items(order_id,service_id,resource_id,session_id,name,kind,start,end,quantity,price,participants,duration,rate,rate_duration,group_key,parent_group) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          id,
          i.service_id,
          i.resource_id,
          i.session_id,
          i.name,
          i.kind,
          i.start,
          i.end,
          i.quantity,
          i.price,
          i.participants,
          i.duration,
          i.rate,
          i.rate_duration,
          i.group_key,
          i.parent_group,
        );
      notify(
        old?.user_id ?? uid,
        id,
        editId
          ? 'Адміністратор оновив ваше замовлення. Перегляньте склад і рахунок.'
          : 'Заявку отримано. Ресурси зарезервовано, очікуйте підтвердження адміністратора.',
      );
      return getOrder(id);
    });
  }
  function getOrder(id) {
    const order = one(
      'SELECT o.*,u.name AS client_name,u.email AS client_email FROM orders o JOIN users u ON o.user_id=u.id WHERE o.id=?',
      id,
    );
    if (!order) fail('Замовлення не знайдено.', 404);
    return {
      ...order,
      items: all(
        'SELECT i.*,r.name AS resource_name FROM order_items i LEFT JOIN resources r ON i.resource_id=r.id WHERE order_id=? ORDER BY i.id',
        id,
      ),
      requests: all('SELECT * FROM change_requests WHERE order_id=? ORDER BY id DESC', id),
    };
  }
  return {
    db,
    all,
    one,
    run,
    transaction,
    notify,
    expire,
    validateDate,
    buildItems(input, editId) {
      const old = editId ? getOrder(editId) : null;
      checkRevision(old, input.expectedRevision);
      const result = buildItems(input, editId);
      if (old) checkPaidChanges(old, result);
      return result;
    },
    saveOrder,
    getOrder,
    availability,
    dailyEvents,
  };
}
