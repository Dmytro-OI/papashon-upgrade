import { useApp } from './context';
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  ClipboardList,
  Settings2,
  Boxes,
  Sparkles,
  MessageSquare,
  ArrowUpRight,
  Check,
  X,
  Search,
} from 'lucide-react';
import { countLabel, api, send, Order, money, today, dateLabel, paymentLabel } from './lib';
import { Empty, ErrorBox, Badge } from './Common';

import type { AdminData, CalendarItem, Edit } from './adminTypes';
import { ServiceManager, ResourceManager } from './Inventory';
import Calendar from './Calendar';
const tabs = [
  ['overview', 'Огляд', LayoutDashboard],
  ['orders', 'Замовлення', ClipboardList],
  ['calendar', 'Календар', CalendarDays],
  ['services', 'Послуги й тарифи', Sparkles],
  ['resources', 'Ресурси', Boxes],
  ['requests', 'Запити на зміни', MessageSquare],
  ['settings', 'Графік роботи', Settings2],
] as const;
const orderTable = (rows: Order[]) =>
  rows.length ? (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Замовлення</th>
            <th>Клієнт</th>
            <th>Візит</th>
            <th>Статус</th>
            <th>Сума</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id}>
              <td>
                <Link to={'/orders/' + o.id}>
                  <strong>№{String(o.id).padStart(4, '0')}</strong>
                </Link>
              </td>
              <td>
                {o.client_name}
                <small>{countLabel(o.guests, 'guests')}</small>
              </td>
              <td>{dateLabel(o.date)}</td>
              <td>
                <Badge status={o.status} />
              </td>
              <td>
                <strong>{money(o.total)}</strong>
                <small>{paymentLabel(o)}</small>
              </td>
              <td>
                <Link
                  className="round-arrow"
                  aria-label={'Відкрити замовлення ' + o.id}
                  to={'/orders/' + o.id}
                >
                  <ArrowUpRight size={19} />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty text="Замовлень поки немає" />
  );

export default function Admin() {
  const { user, refresh } = useApp();
  const [tab, setTab] = useState(() => sessionStorage.getItem('admin-tab') ?? 'overview');
  const [orders, setOrders] = useState<Order[]>([]);
  const [data, setData] = useState<AdminData | null>(null);
  const [calendar, setCalendar] = useState<CalendarItem[]>([]);
  const [date, setDate] = useState(() => {
    const d = sessionStorage.getItem('admin-date');
    return d && d >= today() ? d : today();
  });
  const [q, setQ] = useState(() => sessionStorage.getItem('admin-search') ?? '');
  const [status, setStatus] = useState(() => sessionStorage.getItem('admin-status') ?? 'all');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  useEffect(() => {
    if (user?.role === 'admin') {
      sessionStorage.setItem('admin-tab', tab);
      sessionStorage.setItem('admin-date', date);
      sessionStorage.setItem('admin-status', status);
      sessionStorage.setItem('admin-search', q);
    }
  }, [tab, date, q, status, user]);
  const load = async () => {
    const [o, d] = await Promise.all([api<Order[]>('/orders'), api<AdminData>('/admin/data')]);
    setOrders(o);
    setData(d);
  };
  useEffect(() => {
    if (user?.role === 'admin') load().catch((e) => setError(e.message));
  }, [user]);
  useEffect(() => {
    setEdit(null);
    setSuccess('');
    setError('');
  }, [tab]);
  useEffect(() => {
    if (!edit) return;
    const previous = document.activeElement as HTMLElement;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const controls = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input,select,textarea,a[href]',
        ) ?? [],
      );
    controls()[0]?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) setEdit(null);
      if (e.key === 'Tab') {
        const list = controls();
        if (e.shiftKey && document.activeElement === list[0]) {
          e.preventDefault();
          list.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === list.at(-1)) {
          e.preventDefault();
          list[0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [!!edit, busy]);
  useEffect(() => {
    if (tab !== 'calendar' || user?.role !== 'admin') return;
    let current = true;
    setCalendar([]);
    setError('');
    if (date)
      api<CalendarItem[]>('/admin/calendar?date=' + date)
        .then((items) => {
          if (current) setCalendar(items);
        })
        .catch((e) => {
          if (current) setError(e.message);
        });
    return () => {
      current = false;
    };
  }, [tab, date, data, user]);
  if (!user) return <Navigate to="/login?next=/admin" replace />;
  if (user.role !== 'admin')
    return (
      <main className="container page">
        <Empty text="Цей простір доступний адміністратору">
          <Link to="/account">До мого кабінету</Link>
        </Empty>
      </main>
    );
  const mutate = async (path: string, method: string, body?: unknown) => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api(path, send(method, body));
      await load();
      await refresh();
      setEdit(null);
      setSuccess('Зміни збережено.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const pending = orders.filter((o) => o.status === 'pending');
  const openRequests = data?.requests.filter((r) => r.status === 'open') ?? [];
  const filtered = orders.filter(
    (o) =>
      (status === 'all' ||
        o.status === status ||
        (status === 'refund' && o.refund === 'pending')) &&
      `${o.id} ${o.client_name} ${o.date}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <div className="eyebrow">ПАНЕЛЬ КОМПЛЕКСУ</div>
        <h3>Адміністрування</h3>
        <nav>
          {tabs.map(([id, name, Icon]) => (
            <button className={tab === id ? 'active' : ''} key={id} onClick={() => setTab(id)}>
              <Icon size={19} />
              {name}
              {id === 'requests' && openRequests.length > 0 && <b>{openRequests.length}</b>}
            </button>
          ))}
        </nav>
      </aside>
      <div className="admin-content">
        <div className="section-heading">
          <div>
            <div className="eyebrow">PAPASHON · VICTORIA GARDENS</div>
            <h1>{tabs.find((t) => t[0] === tab)?.[1]}</h1>
          </div>
          <button
            className="outline-button"
            disabled={busy}
            onClick={() => {
              setError('');
              load().catch((e) => setError(e.message));
            }}
          >
            Оновити дані
          </button>
        </div>
        <ErrorBox error={error} />
        {success && (
          <div className="success-box" role="status">
            <Check size={18} />
            {success}
          </div>
        )}
        {!data ? (
          <div className="loading">Готуємо робочий простір…</div>
        ) : (
          <>
            {tab === 'overview' && (
              <>
                <div className="stats-grid">
                  <div className="stat">
                    <span>Сьогодні в комплексі</span>
                    <strong>
                      {
                        orders.filter(
                          (o) => o.date === today() && ['pending', 'confirmed'].includes(o.status),
                        ).length
                      }
                    </strong>
                    <small>активних замовлень</small>
                  </div>
                  <div className="stat lavender">
                    <span>Чекають на відповідь</span>
                    <strong>{pending.length}</strong>
                    <small>заявок на підтвердження</small>
                  </div>
                  <div className="stat peach">
                    <span>Нові побажання</span>
                    <strong>{openRequests.length}</strong>
                    <small>запитів на зміни</small>
                  </div>
                  <div className="stat mint">
                    <span>Оплачено</span>
                    <strong>
                      {money(
                        orders
                          .filter((o) => o.paid && o.refund === 'none')
                          .reduce((n, o) => n + o.total, 0),
                      )}
                    </strong>
                    <small>облікова сума за весь час</small>
                  </div>
                </div>
                <section className="panel">
                  <div className="row-between">
                    <h2>Потребують вашої уваги</h2>
                    <span className="badge pending">{pending.length} заявок</span>
                  </div>
                  {orderTable(pending)}
                </section>
                {orders.some((o) => o.refund === 'pending') && (
                  <section className="panel">
                    <h2>Потрібне повернення</h2>
                    {orderTable(orders.filter((o) => o.refund === 'pending'))}
                  </section>
                )}
                <section className="panel">
                  <h2>Візити на сьогодні</h2>
                  {orderTable(
                    orders.filter(
                      (o) => o.date === today() && ['confirmed', 'pending'].includes(o.status),
                    ),
                  )}
                </section>
              </>
            )}
            {tab === 'orders' && (
              <section className="panel">
                <div className="filter-row">
                  <label className="search-label">
                    <Search size={18} />
                    <input
                      value={q}
                      placeholder="Номер, ім’я або дата"
                      aria-label="Пошук замовлень"
                      onChange={(e) => setQ(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Статус замовлення"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="all">Усі статуси</option>
                    <option value="refund">Потрібне повернення</option>
                    <option value="pending">Очікують підтвердження</option>
                    <option value="confirmed">Підтверджено</option>
                    <option value="completed">Завершено</option>
                    <option value="cancelled">Скасовано</option>
                    <option value="rejected">Відхилено</option>
                  </select>
                </div>
                {orderTable(filtered)}
              </section>
            )}
            {tab === 'calendar' && (
              <Calendar data={data} date={date} setDate={setDate} calendar={calendar} />
            )}
            {tab === 'services' && (
              <ServiceManager data={data} busy={busy} mutate={mutate} setEdit={setEdit} />
            )}
            {tab === 'resources' && (
              <ResourceManager data={data} busy={busy} mutate={mutate} setEdit={setEdit} />
            )}
            {tab === 'requests' && (
              <section className="panel">
                <h2>Побажання ваших гостей</h2>
                {!data.requests.length ? (
                  <Empty text="Запитів на зміни поки немає" />
                ) : (
                  data.requests.map((r) => (
                    <div className="request" key={r.id}>
                      <div className="row-between">
                        <Link to={'/orders/' + r.order_id}>
                          <strong>
                            Замовлення №{r.order_id} · {r.client_name}
                          </strong>
                        </Link>
                        <span className="badge">
                          {r.status === 'open'
                            ? 'Новий'
                            : r.status === 'closed'
                              ? 'Закрито'
                              : r.status === 'resolved'
                                ? 'Опрацьовано'
                                : 'Відхилено'}
                        </span>
                      </div>
                      <p className="pre-wrap">{r.message}</p>
                      {r.status === 'open' && (
                        <div className="button-row">
                          <Link className="button small" to={'/book?edit=' + r.order_id}>
                            Редагувати замовлення
                          </Link>
                          <button
                            className="outline-button"
                            disabled={busy}
                            onClick={() =>
                              mutate('/admin/requests/' + r.id, 'PATCH', { status: 'resolved' })
                            }
                          >
                            <Check size={17} />
                            Опрацьовано
                          </button>
                          <button
                            className="text-link"
                            disabled={busy}
                            onClick={() =>
                              mutate('/admin/requests/' + r.id, 'PATCH', { status: 'declined' })
                            }
                          >
                            Відхилити
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </section>
            )}
            {tab === 'settings' && (
              <section className="panel">
                <h2>Графік комплексу</h2>
                <p className="muted">
                  Однаковий для всіх днів тижня. Додаткові обмеження задаються для кожного ресурсу.
                  Зміна графіка не скасовує наявні бронювання.
                </p>
                <form
                  className="form-grid"
                  key={data.settings.opens + data.settings.closes}
                  onSubmit={(e) => {
                    e.preventDefault();
                    mutate(
                      '/admin/settings',
                      'PATCH',
                      Object.fromEntries(new FormData(e.currentTarget)),
                    );
                  }}
                >
                  <label>
                    Відкриття
                    <input
                      type="time"
                      step={1800}
                      name="opens"
                      defaultValue={data.settings.opens}
                      required
                    />
                  </label>
                  <label>
                    Закриття
                    <input
                      type="time"
                      step={1800}
                      name="closes"
                      defaultValue={data.settings.closes}
                      required
                    />
                  </label>
                  <button className="button" disabled={busy}>
                    Зберегти графік
                  </button>
                </form>
                <div className="info-box">
                  <CalendarDays />
                  <p>
                    Часовий пояс: Europe/Kyiv. Перехід на літній і зимовий час враховується
                    автоматично.
                  </p>
                </div>
              </section>
            )}
          </>
        )}
        {edit && (
          <div className="modal-backdrop" onClick={() => !busy && setEdit(null)}>
            <section
              className="modal panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-title"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="row-between">
                <h2 id="edit-title">
                  {edit.type === 'service' ? 'Редагувати послугу' : 'Редагувати ресурс'}
                </h2>
                <button className="icon-btn" aria-label="Закрити" onClick={() => setEdit(null)}>
                  <X />
                </button>
              </div>
              <ErrorBox error={error} />
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const b: Record<string, unknown> = Object.fromEntries(f);
                  for (const k of ['price', 'capacity', 'duration'])
                    if (f.has(k)) b[k] = Number(f.get(k));
                  b.active = f.has('active');
                  mutate(
                    '/admin/' +
                      (edit.type === 'service' ? 'services' : 'resources') +
                      '/' +
                      edit.id,
                    'PATCH',
                    b,
                  );
                }}
              >
                <label>
                  Назва
                  <input name="name" defaultValue={edit.name} required />
                </label>
                {edit.type === 'service' ? (
                  <>
                    <label>
                      Опис
                      <textarea name="description" defaultValue={edit.description} required />
                    </label>
                    <div className="form-grid">
                      <label>
                        Ціна, грн
                        <input
                          type="number"
                          name="price"
                          min={0}
                          defaultValue={edit.price}
                          required
                        />
                      </label>
                      <label>
                        {['bowling', 'billiards', 'table', 'lego', 'heroes', 'mavka'].includes(
                          edit.id,
                        )
                          ? 'Тривалість за вказану ціну, хв'
                          : 'Тривалість, хв'}
                        <input
                          type="number"
                          name="duration"
                          min={edit.kind === 'extra' ? 0 : 30}
                          max={
                            edit.kind === 'extra'
                              ? 0
                              : ['bowling', 'billiards'].includes(edit.id)
                                ? 240
                                : 600
                          }
                          step={30}
                          defaultValue={edit.duration}
                          required
                        />
                      </label>
                    </div>
                  </>
                ) : (
                  <div className="form-grid">
                    <label>
                      Відкриття
                      <input
                        type="time"
                        name="opens"
                        step={1800}
                        defaultValue={edit.opens}
                        required
                      />
                    </label>
                    <label>
                      Закриття
                      <input
                        type="time"
                        name="closes"
                        step={1800}
                        defaultValue={edit.closes}
                        required
                      />
                    </label>
                  </div>
                )}
                {edit.type === 'resource' && edit.service_id === 'table' && (
                  <label>
                    Група об’єднання столиків
                    <input
                      name="seating_group"
                      maxLength={50}
                      defaultValue={edit.seating_group}
                      placeholder="Наприклад, terrace-a"
                    />
                    <small>Столики з однаковою непорожньою групою можна бронювати разом.</small>
                  </label>
                )}
                <label>
                  Місткість{' '}
                  {edit.type === 'service' && edit.kind === 'extra' ? '(не використовується)' : ''}
                  <input
                    type="number"
                    name="capacity"
                    min={edit.type === 'service' && edit.kind === 'extra' ? 0 : 1}
                    max={edit.type === 'resource' ? 120 : 1000}
                    defaultValue={edit.capacity}
                    required
                  />
                </label>
                <label className="checkbox">
                  <input type="checkbox" name="active" defaultChecked={!!edit.active} />
                  Активний запис
                </label>
                <button className="button full" disabled={busy}>
                  Зберегти зміни
                </button>
              </form>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
