import { useApp } from './context';
import DemoPayment from './DemoPayment';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  FileText,
  Users,
  Pencil,
  X,
  Send,
} from 'lucide-react';
import {
  countLabel,
  api,
  send,
  Order,
  money,
  dateLabel,
  today,
  kyivTime,
  paymentLabel,
} from './lib';
import { Empty, ErrorBox, Badge } from './Common';
import { BookingLines } from './booking/Summary';
type Note = { id: number; order_id: number; is_read: number; created: string; message: string };
export function Account() {
  const { user } = useApp();
  const [orders, setOrders] = useState<Order[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [tab, setTab] = useState('orders');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user) return;
    Promise.all([api<Order[]>('/orders'), api<Note[]>('/notifications')])
      .then(([o, n]) => {
        setOrders(o);
        setNotes(n);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [user]);
  if (!user) return <Navigate to="/login?next=/account" replace />;
  return (
    <main className="container page">
      <div className="eyebrow">МІЙ КАБІНЕТ</div>
      <h1>Привіт, {user.name.split(' ')[0]}</h1>
      <p className="lead">Ваші майбутні візити, підтвердження та повідомлення.</p>
      <div className="tabs">
        <button className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}>
          <CalendarDays size={18} />
          Мої замовлення <span>{orders.length}</span>
        </button>
        <button
          className={tab === 'notes' ? 'active' : ''}
          onClick={async () => {
            setTab('notes');
            try {
              await api('/notifications/read', send('POST'));
              setNotes((n) => n.map((x) => ({ ...x, is_read: 1 })));
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <Bell size={18} />
          Повідомлення {notes.some((n) => !n.is_read) && <i className="notification-dot" />}
        </button>
      </div>
      <ErrorBox error={error} />
      {loading ? (
        <div className="loading">Завантажуємо ваші плани…</div>
      ) : tab === 'orders' ? (
        orders.length ? (
          <div className="orders-grid">
            {orders.map((o) => (
              <Link to={'/orders/' + o.id} className="panel order-card" key={o.id}>
                <div className="row-between">
                  <span className="muted">Замовлення №{String(o.id).padStart(4, '0')}</span>
                  <Badge status={o.status} />
                </div>
                <h3>{dateLabel(o.date)}</h3>
                <p>
                  <Users size={16} />
                  {countLabel(o.guests, 'guests')} · {paymentLabel(o)}
                </p>
                <div className="row-between">
                  <strong>{money(o.total)}</strong>
                  <span className="round-arrow">
                    <ArrowUpRightIcon />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <Empty text="Ваші пригоди ще попереду">
            <Link to="/book" className="button">
              Спланувати візит
              <ArrowRight size={18} />
            </Link>
          </Empty>
        )
      ) : notes.length ? (
        <div className="notification-list">
          {notes.map((n) => (
            <Link to={'/orders/' + n.order_id} key={n.id} className="panel notification">
              <span className="note-icon">
                <Bell size={20} />
              </span>
              <div>
                <small>
                  Замовлення №{n.order_id} ·{' '}
                  {new Date(n.created + 'Z').toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv' })}
                </small>
                <p>{n.message}</p>
              </div>
              <ArrowRight size={18} />
            </Link>
          ))}
        </div>
      ) : (
        <Empty text="Поки що немає повідомлень" />
      )}
    </main>
  );
}
function ArrowUpRightIcon() {
  return <ArrowRight size={19} style={{ transform: 'rotate(-35deg)' }} />;
}
export function OrderDetail() {
  const { user, services } = useApp();
  const { id } = useParams();
  const [params] = useSearchParams();
  const [o, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState('');
  const version = useRef(0);
  const updateOrder = (order: Order) => {
    version.current++;
    setOrder(order);
  };
  const load = async () => {
    const v = ++version.current;
    const order = await api<Order>('/orders/' + id);
    if (v === version.current) setOrder(order);
  };
  useEffect(() => {
    setOrder(null);
    setError('');
    setCancel(false);
    setMessage('');
    setSuccess('');
    let live = true;
    if (user)
      load().catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
      version.current++;
    };
  }, [id, user]);
  useEffect(() => {
    if (!user || !o || !['pending', 'confirmed'].includes(o.status) || busy) return;
    const update = () => {
      if (!document.hidden) load().catch(() => {});
    };
    const timer = setInterval(update, 30000);
    window.addEventListener('focus', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', update);
    };
  }, [id, user, o?.status, busy]);
  if (!user) return <Navigate to={'/login?next=' + encodeURIComponent('/orders/' + id)} replace />;
  const action = async (path: string, method: string, body?: unknown) => {
    setBusy(true);
    setError('');
    try {
      await api(path, send(method, body));
      await load();
      setCancel(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const admin = user.role === 'admin';
  const upcoming =
    o &&
    (o.date > today() ||
      (o.date === today() && o.items.every((i) => i.kind === 'extra' || i.start > kyivTime())));
  return (
    <main className="container page">
      <Link className="breadcrumb" to={admin ? '/admin' : '/account'}>
        <ArrowLeft size={15} />
        До замовлень
      </Link>
      <ErrorBox error={error} />
      {!o ? (
        !error && <div className="loading">Завантаження…</div>
      ) : (
        <>
          <div className="section-heading">
            <div>
              <div className="eyebrow">ВАШ ВІЗИТ У PAPASHON</div>
              <h1>Замовлення №{String(o.id).padStart(4, '0')}</h1>
            </div>
            <Badge status={o.status} />
          </div>
          {((params.get('created') && o.status === 'pending') ||
            (params.get('updated') && ['pending', 'confirmed'].includes(o.status))) && (
            <div className="success-box">
              <Check size={22} />
              {params.get('updated')
                ? 'Зміни збережені. Клієнт отримає повідомлення у кабінеті.'
                : 'Заявку отримано. Час зарезервований, очікуйте підтвердження адміністратора.'}
            </div>
          )}
          <div className="booking-layout">
            <div>
              <section className="panel">
                <h2>Плани на {dateLabel(o.date)}</h2>
                <p>
                  <Users size={17} /> {countLabel(o.guests, 'guests')} · {o.client_name} ·{' '}
                  {o.client_email}
                </p>
                <BookingLines items={o.items} services={services} />
                {o.comment && (
                  <div className="info-box">
                    <div>
                      <strong>Коментар</strong>
                      <p className="pre-wrap">{o.comment}</p>
                    </div>
                  </div>
                )}
              </section>
              {!admin && upcoming && ['pending', 'confirmed'].includes(o.status) && (
                <section className="panel">
                  <h3>Плани змінилися?</h3>
                  <p className="muted">
                    {o.demo_paid_at
                      ? 'Після демооплати можна перенести візит зі збереженням послуг, тривалості й суми.'
                      : 'Опишіть побажання. Адміністратор перевірить можливість змін.'}
                  </p>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setBusy(true);
                      setError('');
                      try {
                        await api('/orders/' + id + '/requests', send('POST', { message }));
                        setMessage('');
                        setSuccess('Запит надіслано адміністратору.');
                        await load();
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <label>
                      Запит на зміну
                      <textarea
                        required
                        minLength={5}
                        maxLength={2000}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Наприклад, хотіли б перенести боулінг на 16:00…"
                      />
                    </label>
                    <button className="outline-button" disabled={busy}>
                      <Send size={16} />
                      Надіслати запит
                    </button>
                  </form>
                  {success && <p className="success-inline">{success}</p>}
                </section>
              )}
              {o.requests.length > 0 && (
                <section className="panel">
                  <h3>Історія запитів</h3>
                  {o.requests.map((r) => (
                    <div className="request" key={r.id}>
                      <p className="pre-wrap">{r.message}</p>
                      <small>
                        {r.status === 'open'
                          ? 'Очікує опрацювання'
                          : r.status === 'closed'
                            ? 'Закрито'
                            : r.status === 'resolved'
                              ? 'Опрацьовано'
                              : 'Відхилено'}
                      </small>
                      {admin && r.status === 'open' && (
                        <div className="button-row">
                          <button
                            onClick={() =>
                              action('/admin/requests/' + r.id, 'PATCH', { status: 'resolved' })
                            }
                            className="outline-button"
                            disabled={busy}
                          >
                            Позначити опрацьованим
                          </button>
                          <button
                            className="text-link"
                            disabled={busy}
                            onClick={() =>
                              action('/admin/requests/' + r.id, 'PATCH', { status: 'declined' })
                            }
                          >
                            Відхилити запит
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              )}
            </div>
            <aside>
              <section className="panel order-summary">
                <h3>Підсумок бронювання</h3>
                <div className="summary-total">
                  <span>Разом</span>
                  <strong>{money(o.total)}</strong>
                </div>
                <p
                  className={
                    'badge ' +
                    (o.refund === 'pending'
                      ? 'pending'
                      : o.paid || o.refund === 'done'
                        ? 'confirmed'
                        : 'pending')
                  }
                >
                  {paymentLabel(o)}
                </p>
                {!admin && <DemoPayment key={o.id} order={o} onPaid={updateOrder} reload={load} />}
                <Link
                  className={
                    o.status === 'confirmed' && !admin && !o.paid && o.total
                      ? 'outline-button full'
                      : 'button full'
                  }
                  to={'/orders/' + o.id + '/invoice'}
                >
                  <FileText size={18} />
                  Переглянути рахунок
                </Link>
                <p className="muted">Демонстраційний рахунок. Не є фіскальним чеком.</p>
                {admin && (
                  <div className="admin-order-actions">
                    <h4>Керування замовленням</h4>
                    {o.refund === 'pending' && (
                      <>
                        <p>
                          {o.demo_paid_at
                            ? 'Позначте тестове повернення. Реальні кошти не списувалися.'
                            : 'Поверніть ' +
                              money(o.total) +
                              ' клієнту вручну й відзначте повернення.'}
                        </p>
                        <button
                          className="outline-button full"
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                o.demo_paid_at
                                  ? 'Підтвердити тестове повернення?'
                                  : 'Підтверджуєте, що кошти вже повернуто клієнту?',
                              )
                            )
                              action('/admin/orders/' + id, 'PATCH', { refunded: true });
                          }}
                        >
                          Позначити повернення
                        </button>
                      </>
                    )}
                    {o.status === 'pending' && (
                      <>
                        <button
                          className="button full"
                          disabled={busy}
                          onClick={() =>
                            action('/admin/orders/' + id, 'PATCH', { status: 'confirmed' })
                          }
                        >
                          <Check size={18} />
                          Підтвердити
                        </button>
                        <button
                          className="outline-button full"
                          disabled={busy}
                          onClick={() =>
                            action('/admin/orders/' + id, 'PATCH', { status: 'rejected' })
                          }
                        >
                          <X size={18} />
                          Відхилити
                        </button>
                      </>
                    )}
                    {o.status === 'confirmed' &&
                      (o.date < today() ||
                        (o.date === today() &&
                          o.items.every((i) => !i.end || i.end <= kyivTime()))) && (
                        <button
                          className="outline-button full"
                          disabled={busy}
                          onClick={() =>
                            action('/admin/orders/' + id, 'PATCH', { status: 'completed' })
                          }
                        >
                          Завершити
                        </button>
                      )}
                    {!o.demo_paid_at &&
                      o.total > 0 &&
                      ['pending', 'confirmed', 'completed'].includes(o.status) && (
                        <button
                          className="outline-button full"
                          disabled={busy}
                          onClick={() => action('/admin/orders/' + id, 'PATCH', { paid: !o.paid })}
                        >
                          {o.paid ? 'Зняти позначку оплати' : 'Позначити оплаченим'}
                        </button>
                      )}
                    {(!o.paid || o.demo_paid_at) &&
                      upcoming &&
                      ['pending', 'confirmed'].includes(o.status) && (
                        <Link className="outline-button full" to={'/book?edit=' + o.id}>
                          <Pencil size={16} />
                          {o.demo_paid_at ? 'Перенести візит' : 'Змінити склад і час'}
                        </Link>
                      )}
                  </div>
                )}
                {['pending', 'confirmed'].includes(o.status) && (admin || upcoming) && (
                  <div className="cancel-box">
                    {cancel ? (
                      <>
                        <p>
                          Скасувати замовлення й звільнити всі зарезервовані місця?{' '}
                          {o.demo_paid_at
                            ? 'Адміністратор відзначить тестове повернення.'
                            : o.paid
                              ? 'Повернення коштів оформить адміністратор.'
                              : ''}
                        </p>
                        <div className="button-row">
                          <button
                            disabled={busy}
                            className="danger-button"
                            onClick={() => action('/orders/' + id + '/cancel', 'POST')}
                          >
                            Так, скасувати
                          </button>
                          <button className="text-link" onClick={() => setCancel(false)}>
                            Залишити
                          </button>
                        </div>
                      </>
                    ) : (
                      <button className="danger-link" onClick={() => setCancel(true)}>
                        Скасувати замовлення
                      </button>
                    )}
                  </div>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
