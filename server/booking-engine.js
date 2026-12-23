import { fail, kyivDate, kyivTime } from './shared.js';

const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clock = (n) =>
  `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const validTime = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[03]0$/.test(t);
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const multi = (sid) => ['bowling', 'billiards', 'table'].includes(sid);

const sports = ['bowling', 'billiards'];
const rooms = ['lego', 'mavka', 'heroes'];
const flexible = (id) => multi(id) || rooms.includes(id);
function checkDuration(id, duration) {
  const game = sports.includes(id);
  const min = rooms.includes(id) ? 60 : 30;
  if (
    !Number.isInteger(duration) ||
    duration < min ||
    duration > (game ? 240 : 1440) ||
    duration % 30
  )
    fail(
      game
        ? 'Тривалість гри від 30 хв до 4 год із кроком 30 хв.'
        : id === 'table'
          ? 'Мінімальний час бронювання столика — 30 хв, крок 30 хв.'
          : 'Мінімальна оренда кімнати — 1 година, крок 30 хв.',
    );
}
const food = ['pizza', 'fries', 'lemonade', 'cake'];
const privateIds = ['animator', 'private-show', 'private-workshop'];
const poolId = (id) => (privateIds.includes(id) ? 'animator' : id);
const ticketIds = ['kids', 'show', 'workshop'];
const allowed = {
  bowling: [...sports, 'table', ...food],
  billiards: [...sports, 'table', ...food],
  party: [...rooms, ...ticketIds, ...privateIds, 'facepaint', 'balloons', ...food],
  tickets: ticketIds,
  cafe: ['table', ...food],
};
const overlaps = (i, id, start, end) => i.resource_id === id && i.start < end && i.end > start;
function validateSelection(type, items, guests, children) {
  const byId = (id) => items.filter((i) => i.service_id === id);
  if (items.some((i) => !allowed[type].includes(i.service_id)))
    fail('Ця послуга не входить до вибраного виду бронювання.');
  const tickets = items.filter((i) => ticketIds.includes(i.service_id));
  if (new Set(tickets.map((i) => i.session_id ?? i.service_id)).size !== tickets.length)
    fail('Квитки на один сеанс або вхід до парку додайте однією позицією.');
  if (type === 'tickets') {
    const park = byId('kids')[0];
    const sessions = tickets
      .filter((i) => i.kind === 'session')
      .sort((a, b) => a.start.localeCompare(b.start));
    if (park && sessions.some((i) => i.start < park.start))
      fail('Оберіть сеанс після прибуття до парку.');
    if (sessions.some((item, n) => n > 0 && item.start < sessions[n - 1].end))
      fail('Оберіть сеанси, які не перетинаються в часі.');
  }
  if (byId('balloons').length > 1) fail('Вкажіть кількість наборів кульок однією позицією.');
  if (tickets.some((i) => i.quantity > guests))
    fail('Квитків не може бути більше, ніж гостей у вашому візиті.');
  if (byId('kids').some((i) => i.quantity > children))
    fail('Квитків до дитячого парку не може бути більше, ніж дітей.');
  if (type === 'party') {
    const selected = items.filter((i) => rooms.includes(i.service_id));
    if (selected.length !== 1) fail('Для одного свята оберіть одну тематичну кімнату.');
    const [room] = selected;
    if (byId('kids').some((i) => i.start !== room.start))
      fail('Вхід до дитячого парку під час свята починається разом з орендою кімнати.');
    const programme = items
      .filter((i) => privateIds.includes(i.service_id) || i.kind === 'session')
      .sort((a, b) => a.start.localeCompare(b.start));
    if (programme.some((p) => p.start < room.start || p.end > room.end))
      fail('Усі розваги мають відбуватися в межах часу бронювання кімнати.');
    for (let n = 1; n < programme.length; n++) {
      const previous = programme[n - 1];
      const current = programme[n];
      if (current.start < previous.end)
        fail(
          'Розваги перетинаються в часі. «' +
            previous.name +
            '» закінчується о ' +
            previous.end +
            ', а «' +
            current.name +
            '» починається о ' +
            current.start +
            '.',
        );
    }
    if (programme.some((i) => (i.kind === 'session' ? i.quantity : i.participants) > children))
      fail('Уточніть кількість дітей для програми.');
  }
  if (sports.includes(type) || type === 'cafe') {
    const sequence =
      type === 'cafe' ? ['table'] : [type, sports.find((id) => id !== type), 'table'];
    if (!byId(sequence[0]).length) fail('Оберіть основну послугу для цього бронювання.');
    let end = '';
    for (const id of sequence) {
      const group = byId(id);
      if (!group.length) continue;
      if (group.some((i) => i.start !== group[0].start || i.end !== group[0].end || i.start < end))
        fail('Оберіть спільний час для групи та наступну послугу після попередньої.');
      end = group[0].end;
    }
  }
  const meals = items.filter((i) => food.includes(i.service_id));
  if (
    new Set(meals.map((i) => i.service_id)).size !== meals.length ||
    meals.some((i) => i.parent_group !== meals[0].parent_group || i.start !== meals[0].start)
  )
    fail('Оберіть спільне місце й час частування.');
  for (const item of meals) {
    const place = items.find(
      (i) =>
        (rooms.includes(i.service_id) ||
          sports.includes(i.service_id) ||
          i.service_id === 'table') &&
        i.service_id === item.parent_group,
    );
    if (!place || !item.start || item.start < place.start || item.start >= place.end)
      fail('Оберіть місце й час частування в межах гри, оренди кімнати або бронювання столика.');
  }
}
function inferBookingType(items) {
  if (items.some((i) => rooms.includes(i.service_id))) return 'party';
  if (items.some((i) => i.service_id === 'bowling')) return 'bowling';
  if (items.some((i) => i.service_id === 'billiards')) return 'billiards';
  if (items.some((i) => i.service_id === 'table')) return 'cafe';
  return 'tickets';
}
export function bookingEngine({ all, one, validateDate }) {
  function dailyEvents(date, excludeId = 0) {
    return all(
      `SELECT e.*,
 CASE WHEN reason!='' THEN reason
 WHEN EXISTS(SELECT 1 FROM blocks b WHERE b.date=? AND b.resource_id=e.resource_id AND b.start<e.end AND b.end>e.start)
 OR EXISTS(SELECT 1 FROM order_items i JOIN orders o ON i.order_id=o.id WHERE o.date=? AND o.status IN ('pending','confirmed') AND o.id!=? AND i.resource_id=e.resource_id AND i.start<e.end AND i.end>e.start)
 THEN 'Ведучий недоступний' ELSE '' END AS unavailable
 FROM hosted_events e ORDER BY start`,
      date,
      date,
      excludeId,
    );
  }
  function buildItems(input, excludeId = 0) {
    validateDate(input.date);
    const guests = Number(input.guests);
    if (!Number.isInteger(guests) || guests < 1 || guests > 120)
      fail('Кількість гостей: від 1 до 120.');
    const children = Number(input.children ?? 0);
    if (!Number.isInteger(children) || children < 0 || children > guests)
      fail('Кількість дітей має бути від 0 до загальної кількості гостей.');
    if (!Array.isArray(input.items) || !input.items.length || input.items.length > 50)
      fail('Додайте від 1 до 50 позицій.');
    if (input.items.some((i) => !i || typeof i.service_id !== 'string'))
      fail('Некоректна позиція.');
    const saved = excludeId ? one('SELECT booking_type FROM orders WHERE id=?', excludeId) : null;
    if (excludeId && !saved) fail('Замовлення не знайдено.', 404);
    const previous = excludeId ? all('SELECT * FROM order_items WHERE order_id=?', excludeId) : [];
    const bookingType =
      saved?.booking_type === 'legacy'
        ? inferBookingType(previous)
        : (saved?.booking_type ?? input.booking_type);
    if (typeof bookingType !== 'string' || !Object.hasOwn(allowed, bookingType))
      fail('Оберіть вид бронювання.');
    const hours = one('SELECT * FROM settings WHERE id=1');
    const occupied = all(
      "SELECT i.* FROM order_items i JOIN orders o ON i.order_id=o.id WHERE o.date=? AND (o.status IN ('pending','confirmed') OR (o.status='completed' AND i.kind='daily')) AND o.id!=?",
      input.date,
      excludeId,
    );
    const events = input.items.some(
      (i) => privateIds.includes(i.service_id) || ['show', 'workshop'].includes(i.service_id),
    )
      ? dailyEvents(input.date, excludeId)
      : [];
    const seen = new Set();
    const built = [];
    const groups = new Map();
    for (const raw of input.items) {
      const s = one('SELECT * FROM services WHERE id=?', String(raw.service_id));
      if (!s || !s.active) fail('Послуга більше недоступна. Оберіть іншу.');
      const old = previous.find((i) => i.id === raw.id && i.service_id === s.id);
      if (raw.id != null && (!old || seen.has(old.id)))
        fail('Позиція замовлення змінилася. Відкрийте замовлення ще раз.', 409);
      if (old) seen.add(old.id);
      const quantity = Number(raw.quantity ?? 1);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 120)
        fail('Некоректна кількість позицій.');
      if (s.id === 'facepaint') {
        if (built.some((i) => i.service_id === s.id)) fail('Додайте аквагрим однією позицією.');
        if (quantity > children)
          fail('Кількість дітей на аквагрим не може перевищувати кількість дітей на святі.');
      }
      const participants =
        s.id === 'facepaint' || ['daily', 'session'].includes(s.kind)
          ? quantity
          : Number(raw.participants ?? old?.participants ?? guests);
      if (!Number.isInteger(participants) || participants < 1 || participants > guests)
        fail(
          ['daily', 'session'].includes(s.kind)
            ? 'Квитків не може бути більше, ніж гостей у вашому візиті.'
            : 'Учасників активності має бути від 1 до кількості гостей.',
        );
      if ((s.category === 'rooms' || s.id === 'table') && participants !== guests)
        fail('Кімната або столики мають вміщувати всіх гостей вашого бронювання.');
      let duration = Number(raw.duration ?? old?.duration ?? s.duration);
      if (s.kind === 'extra') duration = 0;
      else if (flexible(s.id)) checkDuration(s.id, duration);
      else if (s.kind === 'daily') duration = old?.duration ?? s.duration;
      else duration = old?.duration ?? (old?.end ? mins(old.end) - mins(old.start) : s.duration);
      let start = raw.start ?? '',
        end = '',
        resource_id = null,
        session_id = null;
      if (s.kind !== 'extra') {
        if (!validTime(start)) fail('Оберіть час із кроком 30 хвилин.');
        if (input.date === kyivDate() && start <= kyivTime())
          fail('Цей час уже минув. Оберіть пізніший.');
        end = s.kind === 'daily' ? hours.closes : clock(mins(start) + duration);
        if (start < hours.opens || end > hours.closes || end <= start)
          fail('Обраний час виходить за графік роботи комплексу.');
      } else if (typeof start !== 'string' || (start && !validTime(start)))
        fail('Оберіть коректний час частування.');
      if (s.kind === 'resource') {
        const r = one('SELECT * FROM resources WHERE id=?', Number(raw.resource_id) || 0);
        if (!r || r.service_id !== poolId(s.id) || !r.active) fail('Оберіть доступний ресурс.');
        if (quantity !== 1) fail('Для одного ресурсу кількість має дорівнювати 1.');
        if (privateIds.includes(s.id)) {
          if (participants > s.capacity)
            fail('Для цієї програми максимум ' + s.capacity + ' учасників.');
          if (events.some((event) => !event.unavailable && overlaps(event, r.id, start, end)))
            fail(r.name + ' проводить загальний сеанс. Оберіть інший час або ведучого.', 409);
          if (raw.session_id != null) fail('Для приватної програми оберіть ведучого та час.');
        }
        if (!multi(s.id) && participants > r.capacity)
          fail(`${r.name}: максимум ${r.capacity} гостей.`);
        if (start < r.opens || end > r.closes) fail(`${r.name}: час поза графіком ресурсу.`);
        if (
          occupied.some((i) => overlaps(i, r.id, start, end)) ||
          one(
            'SELECT id FROM blocks WHERE resource_id=? AND date=? AND start<? AND end>?',
            r.id,
            input.date,
            end,
            start,
          )
        )
          fail(`${r.name} уже зайнятий на цей час. Оберіть інший час.`, 409);
        resource_id = r.id;
        if (multi(s.id)) {
          const key = `${s.id}|${start}|${end}`;
          const group = groups.get(key) ?? {
            name: s.name,
            capacity: 0,
            participants,
            resources: [],
            service_id: s.id,
          };
          if (group.participants !== participants)
            fail('Для спільної гри вкажіть однакову кількість учасників на всіх ресурсах.');
          group.capacity += r.capacity;
          group.resources.push(r);
          groups.set(key, group);
        }
      }
      if (s.kind === 'daily') {
        if (
          occupied.filter((i) => i.service_id === s.id).reduce((n, i) => n + i.quantity, 0) +
            quantity >
          s.capacity
        )
          fail('На цю дату недостатньо вхідних квитків.', 409);
      }
      if (s.kind === 'session') {
        const session = events.find(
          (e) => e.session_id === Number(raw.session_id) && e.service_id === s.id,
        );
        if (!session || session.start !== start || raw.resource_id != null)
          fail('Оберіть доступний сеанс.');
        if (session.unavailable || session.end !== end)
          fail(session.unavailable || 'Час сеансу змінився.', 409);
        session_id = session.session_id;
        if (
          occupied
            .filter((i) => i.session_id === session.session_id)
            .reduce((n, i) => n + i.quantity, 0) +
            quantity >
          session.capacity
        )
          fail('На цей сеанс недостатньо місць.', 409);
      }
      const rate = old?.rate ?? old?.price ?? s.price;
      let rate_duration =
        old?.rate_duration ??
        (s.kind !== 'daily' && old && old.start && old.end
          ? mins(old.end) - mins(old.start)
          : s.duration);
      if (!rate_duration) rate_duration = s.duration;
      const price = flexible(s.id)
        ? round((rate * duration) / rate_duration)
        : (old?.price ?? s.price);
      const item = {
        service_id: s.id,
        resource_id,
        session_id,
        name: old?.name ?? s.name,
        kind: s.kind,
        start,
        end,
        quantity,
        price,
        participants,
        duration,
        rate,
        rate_duration,
        group_key: s.kind === 'extra' ? '' : s.id,
        parent_group: String(raw.parent_group ?? old?.parent_group ?? ''),
      };
      built.push(item);
      occupied.push(item);
    }
    for (const group of groups.values()) {
      if (group.participants > group.capacity)
        fail(
          `${group.name}: обрані ресурси вміщують максимум ${group.capacity} гостей. Оберіть більше столів або доріжок на той самий час.`,
        );
      if (group.service_id === 'table' && group.resources.length > 1) {
        const seating = group.resources[0].seating_group;
        if (!seating || group.resources.some((r) => r.seating_group !== seating))
          fail('Ці столики не можна об’єднати. Оберіть доступний комплект столиків.');
      }
    }
    if (!built.some((i) => i.kind !== 'extra'))
      fail('Додайте відвідування або бронювання до замовлення.');
    validateSelection(bookingType, built, guests, children);
    return {
      items: built,
      total: round(built.reduce((n, i) => n + i.quantity * i.price, 0)),
      guests,
      children,
      booking_type: bookingType,
    };
  }

  function availability(
    sid,
    date,
    qty = 1,
    guests = 1,
    excludeId = 0,
    resourceCount = 1,
    requestedDuration,
    itemId,
  ) {
    const s = one('SELECT * FROM services WHERE id=? AND active=1', sid);
    if (!s) fail('Послугу не знайдено.', 404);
    validateDate(date);
    if (!Number.isInteger(resourceCount) || resourceCount < 1 || resourceCount > 50)
      fail('Оберіть коректну кількість ресурсів.');
    if (!Number.isInteger(Number(guests)) || guests < 1 || guests > 120)
      fail('Учасників має бути від 1 до 120.');
    if (
      !Number.isInteger(qty) ||
      qty < 1 ||
      qty > 120 ||
      qty > guests ||
      (s.kind === 'resource' && qty !== 1)
    )
      fail('Перевірте кількість учасників та квитків.');
    const saved =
      !excludeId || itemId === 0
        ? null
        : itemId === undefined
          ? one(
              'SELECT duration FROM order_items WHERE order_id=? AND service_id=?',
              excludeId,
              sid,
            )
          : one(
              'SELECT duration FROM order_items WHERE order_id=? AND service_id=? AND id=?',
              excludeId,
              sid,
              itemId,
            );
    const duration = flexible(sid)
      ? Number(requestedDuration ?? saved?.duration ?? s.duration)
      : (saved?.duration ?? s.duration);
    if (
      !flexible(sid) &&
      s.kind !== 'extra' &&
      (!Number.isInteger(duration) || duration < 30 || duration > 600 || duration % 30)
    )
      fail('Оберіть коректну тривалість.');
    const hours = one('SELECT * FROM settings WHERE id=1');
    if (flexible(sid)) checkDuration(sid, duration);
    const choices = [];
    if (s.kind === 'extra') return { choices };
    const hosted = privateIds.includes(sid);
    const events = hosted || s.kind === 'session' ? dailyEvents(date, excludeId) : [];
    const resources =
      s.kind === 'resource'
        ? all('SELECT * FROM resources WHERE service_id=? AND active=1', poolId(sid))
        : [null];
    const sessions = s.kind === 'session' ? events.filter((e) => e.service_id === sid) : null;
    const occupied = all(
      "SELECT i.* FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.date=? AND (o.status IN ('pending','confirmed') OR (o.status='completed' AND i.kind='daily')) AND o.id!=? AND (i.service_id=? OR (?=1 AND i.resource_id IS NOT NULL))",
      date,
      excludeId,
      sid,
      hosted ? 1 : 0,
    );
    const blocks =
      s.kind === 'resource'
        ? all('SELECT resource_id,start,end FROM blocks WHERE date=?', date)
        : [];
    const occupiedUntil = [
      ...occupied,
      ...blocks,
      ...(hosted ? events.filter((e) => !e.unavailable) : []),
    ];
    const now = date === kyivDate() ? kyivTime() : '';
    const remaining = (session) =>
      (session?.capacity ?? s.capacity) -
      occupied.reduce(
        (n, i) => n + (!session || i.session_id === session.session_id ? i.quantity : 0),
        0,
      );
    for (
      let m = mins(hours.opens);
      m + (s.kind === 'daily' ? 30 : duration) <= mins(hours.closes);
      m += 30
    ) {
      const start = clock(m),
        end = s.kind === 'daily' ? hours.closes : clock(m + duration);
      if (start <= now) continue;
      const free = resources.filter(
        (r) =>
          !r ||
          (r.opens <= start &&
            r.closes >= end &&
            !occupiedUntil.some((i) => overlaps(i, r.id, start, end))),
      );
      if (multi(sid) && resourceCount > 1) {
        const pools = new Map();
        for (const r of free) {
          const key = sid === 'table' ? r.seating_group : 'sports';
          if (!key) continue;
          if (!pools.has(key)) pools.set(key, []);
          pools.get(key).push(r);
        }
        let variants = 0;
        for (const pool of pools.values()) {
          pool.sort((a, b) => b.capacity - a.capacity || a.id - b.id);
          function combine(offset, selected, capacity) {
            if (variants >= 100) return;
            const remaining = resourceCount - selected.length;
            if (!remaining) {
              if (capacity < guests) return;
              variants++;
              const items = selected.map((r) => ({
                service_id: sid,
                resource_id: r.id,
                start,
                end,
                duration,
                participants: Number(guests),
                quantity: 1,
                resource_name: r.name,
              }));
              choices.push({
                service_id: sid,
                start,
                end,
                duration,
                quantity: 1,
                resource_name: selected.map((r) => r.name).join(' + '),
                resources: items,
              });
              return;
            }
            for (let i = offset; i <= pool.length - remaining && variants < 100; i++) {
              if (
                capacity + pool.slice(i, i + remaining).reduce((sum, r) => sum + r.capacity, 0) <
                guests
              )
                break;
              combine(i + 1, [...selected, pool[i]], capacity + pool[i].capacity);
            }
          }
          combine(0, [], 0);
        }
        continue;
      }
      if (resourceCount !== 1 && !multi(sid)) fail('Для цієї послуги оберіть один ресурс.');
      for (const r of free) {
        const session = sessions?.find((x) => x.start === start);
        if (sessions && (!session || session.unavailable)) continue;
        const item = {
          service_id: sid,
          start,
          quantity: Number(qty),
          resource_id: r?.id,
          session_id: session?.session_id,
          duration,
          participants: s.kind === 'resource' ? guests : qty,
        };
        if ((hosted && s.capacity < guests) || (r && r.capacity < guests)) continue;
        if (!r && remaining(session) < qty) continue;
        const price = flexible(sid) ? round((s.price * duration) / s.duration) : s.price;
        let latestEnd;
        if (rooms.includes(sid)) {
          latestEnd = [
            hours.closes,
            r.closes,
            ...occupiedUntil
              .filter((i) => i.resource_id === r.id && i.start >= end)
              .map((i) => i.start),
          ].sort()[0];
        }
        choices.push({ ...item, end, latestEnd, resource_name: r?.name ?? null, price });
      }
    }
    const schedule = sessions?.map((session) => ({
      start: session.start,
      end: session.end,
      remaining: Math.max(0, remaining(session)),
      reason:
        session.start <= now
          ? 'Час минув'
          : session.unavailable || (remaining(session) < qty ? 'Недостатньо місць' : ''),
    }));
    const windows = resources
      .filter(Boolean)
      .map((r) => ({
        start: r.opens > hours.opens ? r.opens : hours.opens,
        end: r.closes < hours.closes ? r.closes : hours.closes,
      }))
      .filter((w) => w.end > w.start);
    return {
      choices,
      schedule,
      hours: windows.length
        ? {
            opens: windows.map((w) => w.start).sort()[0],
            closes: windows
              .map((w) => w.end)
              .sort()
              .at(-1),
          }
        : hours,
      remaining: s.kind === 'daily' ? Math.max(0, remaining()) : undefined,
      total_resources: resources.length,
    };
  }
  return { buildItems, availability, dailyEvents };
}
