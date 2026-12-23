import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, kyivDate } from '../server/store.js';
import { createApp } from '../server/app.js';

function futureDate(daysAhead = 7) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return kyivDate(d);
}

async function createTestEnv() {
  const store = createStore(':memory:');
  const app = createApp(store);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  function client() {
    let cookie = '';
    async function request(method, path, body) {
      const headers = {};
      if (cookie) headers.Cookie = cookie;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const setCookies =
        typeof res.headers.getSetCookie === 'function'
          ? res.headers.getSetCookie()
          : res.headers.get('set-cookie')
            ? [res.headers.get('set-cookie')]
            : [];
      for (const line of setCookies) {
        const pair = line.split(';')[0];
        if (pair.startsWith('papashon_session=')) {
          const val = pair.slice('papashon_session='.length);
          cookie = val ? pair : '';
        }
      }
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      return { status: res.status, data };
    }
    return {
      get: (p) => request('GET', p),
      post: (p, b) => request('POST', p, b),
      put: (p, b) => request('PUT', p, b),
      patch: (p, b) => request('PATCH', p, b),
      del: (p) => request('DELETE', p),
    };
  }

  async function loginAs(email, password) {
    const c = client();
    const res = await c.post('/api/auth/login', { email, password });
    assert.equal(res.status, 200);
    return c;
  }

  async function quoteAndOrder(c, payload) {
    const q = await c.post('/api/quote', payload);
    assert.equal(q.status, 200, `Expected quote 200, got ${q.status}: ${JSON.stringify(q.data)}`);
    const order = await c.post('/api/orders', {
      ...payload,
      expectedTotal: q.data.total,
      expectedItems: q.data.items.map((i) => [i.price, i.end]),
    });
    return { quote: q.data, order };
  }

  const close = () =>
    new Promise((resolve, reject) => {
      server.close((err) => {
        store.db.close();
        if (err) reject(err);
        else resolve();
      });
    });

  return { store, client, loginAs, quoteAndOrder, close };
}

describe('Auth & access control', () => {
  let env;
  beforeEach(async () => {
    env = await createTestEnv();
  });
  afterEach(async () => {
    await env.close();
  });

  it('registers, prevents duplicate email, enforces auth/admin guards, and logs out', async () => {
    const guest = env.client();

    const unauthOrders = await guest.get('/api/orders');
    assert.equal(unauthOrders.status, 401);

    const reg = await guest.post('/api/auth/register', {
      name: 'Олена Тест',
      email: 'olena@papashon.test',
      password: 'Password123!',
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'client');

    const dup = await env.client().post('/api/auth/register', {
      name: 'Олена Дубль',
      email: 'olena@papashon.test',
      password: 'Password123!',
    });
    assert.equal(dup.status, 409);

    const clientAdminAttempt = await guest.get('/api/admin/data');
    assert.equal(clientAdminAttempt.status, 403);

    const logout = await guest.post('/api/auth/logout');
    assert.equal(logout.status, 200);

    const meAfterLogout = await guest.get('/api/auth/me');
    assert.equal(meAfterLogout.status, 200);
    assert.equal(meAfterLogout.data.user, null);

    const seededClient = await env.loginAs('client@papashon.demo', 'Client2026!');
    assert.equal((await seededClient.get('/api/admin/data')).status, 403);

    const admin = await env.loginAs('admin@papashon.demo', 'Admin2026!');
    const adminData = await admin.get('/api/admin/data');
    assert.equal(adminData.status, 200);
    assert.ok(Array.isArray(adminData.data.services));
  });
});

describe('Catalog & availability', () => {
  let env;
  beforeEach(async () => {
    env = await createTestEnv();
  });
  afterEach(async () => {
    await env.close();
  });

  it('returns seeded services, settings, and available slots for bowling and room LEGO', async () => {
    const anon = env.client();
    const catalog = await anon.get('/api/catalog');
    assert.equal(catalog.status, 200);
    assert.ok(catalog.data.services.length >= 10);
    assert.equal(catalog.data.settings.opens, '10:00');
    assert.equal(catalog.data.settings.closes, '22:00');

    const date = futureDate(7);
    const bowling = await anon.get(`/api/availability?service_id=bowling&date=${date}&guests=4`);
    assert.equal(bowling.status, 200);
    assert.ok(bowling.data.choices.some((c) => c.start === '12:00' && c.end === '13:00'));

    const lego = await anon.get(
      `/api/availability?service_id=lego&date=${date}&guests=8&duration=300`,
    );
    assert.equal(lego.status, 200);
    assert.ok(lego.data.choices.some((c) => c.start === '12:00' && c.end === '17:00'));
  });
});

describe('Booking concurrency & host conflicts', () => {
  let env;
  beforeEach(async () => {
    env = await createTestEnv();
  });
  afterEach(async () => {
    await env.close();
  });

  it('allows only one of two simultaneous requests for the same bowling lane', async () => {
    const date = futureDate(7);
    const lane = env.store.one(
      "SELECT id FROM resources WHERE service_id='bowling' ORDER BY id LIMIT 1",
    );
    const c1 = await env.loginAs('client@papashon.demo', 'Client2026!');
    const reg2 = await env.client().post('/api/auth/register', {
      name: 'Другий Гість',
      email: 'second@papashon.test',
      password: 'Password123!',
    });
    assert.equal(reg2.status, 201);
    const c2 = await env.loginAs('second@papashon.test', 'Password123!');

    const payload = {
      booking_type: 'bowling',
      date,
      guests: 4,
      children: 0,
      items: [
        {
          service_id: 'bowling',
          resource_id: lane.id,
          start: '12:00',
          duration: 60,
          quantity: 1,
          participants: 4,
        },
      ],
    };

    const q = await c1.post('/api/quote', payload);
    assert.equal(q.status, 200);
    const body = {
      ...payload,
      expectedTotal: q.data.total,
      expectedItems: q.data.items.map((i) => [i.price, i.end]),
    };

    const [r1, r2] = await Promise.all([c1.post('/api/orders', body), c2.post('/api/orders', body)]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    const orders = env.store.all('SELECT id FROM orders');
    assert.equal(orders.length, 1);
  });

  it('calculates the 6 080 UAH birthday party package accurately (LEGO + 3 programs)', async () => {
    const date = futureDate(8);
    const c = await env.loginAs('client@papashon.demo', 'Client2026!');
    const legoRoom = env.store.one("SELECT id FROM resources WHERE service_id='lego' LIMIT 1");
    const hosts = env.store.all("SELECT id, name FROM resources WHERE service_id='animator' ORDER BY id");
    const marta = hosts.find((h) => h.name.includes('Марта'));
    assert.ok(marta, 'Expected animator Марта in seeded resources');

    const show12 = env.store.one(
      "SELECT id FROM service_sessions WHERE service_id='show' AND time='12:00'",
    );
    assert.ok(show12, 'Expected 12:00 show session');

    const payload = {
      booking_type: 'party',
      date,
      guests: 8,
      children: 6,
      items: [
        {
          service_id: 'lego',
          resource_id: legoRoom.id,
          start: '12:00',
          duration: 300,
          quantity: 1,
          participants: 8,
        },
        {
          service_id: 'show',
          session_id: show12.id,
          start: '12:00',
          quantity: 4,
        },
        {
          service_id: 'private-show',
          resource_id: marta.id,
          start: '13:00',
          quantity: 1,
          participants: 6,
        },
        {
          service_id: 'animator',
          resource_id: marta.id,
          start: '15:00',
          quantity: 1,
          participants: 6,
        },
      ],
    };

    const { quote, order } = await env.quoteAndOrder(c, payload);
    assert.equal(quote.total, 6080);
    assert.equal(order.status, 201);
    assert.equal(order.data.total, 6080);
    assert.equal(order.data.status, 'pending');
    assert.equal(order.data.items.length, 4);
  });

  it('prevents booking a private program with a host leading a public session at the same time', async () => {
    const date = futureDate(9);
    const c = await env.loginAs('client@papashon.demo', 'Client2026!');
    const legoRoom = env.store.one("SELECT id FROM resources WHERE service_id='lego' LIMIT 1");
    const hosts = env.store.all("SELECT id, name FROM resources WHERE service_id='animator' ORDER BY id");
    const marta = hosts.find((h) => h.name.includes('Марта'));
    assert.ok(marta);

    const quote = await c.post('/api/quote', {
      booking_type: 'party',
      date,
      guests: 8,
      children: 6,
      items: [
        {
          service_id: 'lego',
          resource_id: legoRoom.id,
          start: '12:00',
          duration: 180,
          quantity: 1,
          participants: 8,
        },
        {
          service_id: 'private-show',
          resource_id: marta.id,
          start: '12:00',
          quantity: 1,
          participants: 6,
        },
      ],
    });
    assert.equal(quote.status, 409);
  });
});

describe('Order lifecycle & admin schedule blocks', () => {
  let env;
  beforeEach(async () => {
    env = await createTestEnv();
  });
  afterEach(async () => {
    await env.close();
  });

  it('runs the full lifecycle: create -> confirm -> notify -> demo pay -> invoice -> change request -> cancel -> refund', async () => {
    const date = futureDate(10);
    const c = await env.loginAs('client@papashon.demo', 'Client2026!');
    const admin = await env.loginAs('admin@papashon.demo', 'Admin2026!');
    const lane = env.store.one(
      "SELECT id FROM resources WHERE service_id='bowling' ORDER BY id LIMIT 1",
    );

    const { order } = await env.quoteAndOrder(c, {
      booking_type: 'bowling',
      date,
      guests: 4,
      children: 0,
      items: [
        {
          service_id: 'bowling',
          resource_id: lane.id,
          start: '14:00',
          duration: 60,
          quantity: 1,
          participants: 4,
        },
      ],
    });
    assert.equal(order.status, 201);
    const orderId = order.data.id;
    const total = order.data.total;

    const confirm = await admin.patch(`/api/admin/orders/${orderId}`, { status: 'confirmed' });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.data.status, 'confirmed');

    const notifications = await c.get('/api/notifications');
    assert.equal(notifications.status, 200);
    assert.ok(notifications.data.some((n) => n.order_id === orderId && n.message.includes('підтверджено')));

    const pay = await c.post(`/api/orders/${orderId}/demo-payment`, { card: 'approved', total });
    assert.equal(pay.status, 200);
    assert.equal(pay.data.paid, 1);

    const invoice = await c.get(`/api/orders/${orderId}/invoice`);
    assert.equal(invoice.status, 200);
    assert.equal(invoice.data.paid, 1);
    assert.equal(invoice.data.total, total);

    const reqChange = await c.post(`/api/orders/${orderId}/requests`, {
      message: 'Прошу перенести початок на 15:00.',
    });
    assert.equal(reqChange.status, 201);

    const adminData = await admin.get('/api/admin/data');
    const changeReq = adminData.data.requests.find((r) => r.order_id === orderId);
    assert.ok(changeReq);

    const resolveReq = await admin.patch(`/api/admin/requests/${changeReq.id}`, {
      status: 'resolved',
    });
    assert.equal(resolveReq.status, 200);

    const cancel = await c.post(`/api/orders/${orderId}/cancel`);
    assert.equal(cancel.status, 200);
    assert.equal(cancel.data.status, 'cancelled');
    assert.equal(cancel.data.refund, 'pending');

    const refund = await admin.patch(`/api/admin/orders/${orderId}`, { refunded: true });
    assert.equal(refund.status, 200);
    assert.equal(refund.data.refund, 'done');
    assert.equal(refund.data.paid, 0);
  });

  it('rejects overlapping schedule blocks and hides freely blocked slots from availability', async () => {
    const date = futureDate(11);
    const c = await env.loginAs('client@papashon.demo', 'Client2026!');
    const admin = await env.loginAs('admin@papashon.demo', 'Admin2026!');
    const lane = env.store.one(
      "SELECT id FROM resources WHERE service_id='bowling' ORDER BY id LIMIT 1",
    );

    const { order } = await env.quoteAndOrder(c, {
      booking_type: 'bowling',
      date,
      guests: 4,
      children: 0,
      items: [
        {
          service_id: 'bowling',
          resource_id: lane.id,
          start: '12:00',
          duration: 60,
          quantity: 1,
          participants: 4,
        },
      ],
    });
    assert.equal(order.status, 201);

    const overlapBlock = await admin.post('/api/admin/blocks', {
      resource_id: lane.id,
      date,
      start: '12:00',
      end: '13:00',
      reason: 'Техобслуговування',
    });
    assert.equal(overlapBlock.status, 409);

    const freeBlock = await admin.post('/api/admin/blocks', {
      resource_id: lane.id,
      date,
      start: '16:00',
      end: '17:00',
      reason: 'Планова перевірка',
    });
    assert.equal(freeBlock.status, 201);

    const avail = await c.get(`/api/availability?service_id=bowling&date=${date}&guests=4`);
    assert.equal(avail.status, 200);
    assert.equal(
      avail.data.choices.some((ch) => ch.resource_id === lane.id && ch.start === '16:00'),
      false,
    );
  });
});
