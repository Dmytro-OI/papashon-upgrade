import TimeStep from './booking/TimeStep';
import PartyOptions from './booking/PartyOptions';
import TicketEvents from './booking/TicketEvents';
import CheckoutAccount from './booking/CheckoutAccount';
import VisitStep from './booking/VisitStep';
import { useApp } from './context';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CalendarDays,
  X,
  Plus,
  Minus,
  ShieldCheck,
  Coffee,
  AlertCircle,
} from 'lucide-react';
import {
  countLabel,
  api,
  send,
  Item,
  ApiError,
  User,
  futureDate,
  Order,
  money,
  today,
  dateLabel,
} from './lib';
import { ErrorBox } from './Common';
import {
  Draft,
  Flow,
  flows,
  inferFlow,
  bookingLink,
  newDraft,
  readDraft,
  primaryIds,
  privateIds,
  estimate,
  within,
  durationLabel,
  gameLengths,
  minutes,
} from './booking/model';
import ResourcePicker from './booking/ResourcePicker';
import Meals, { Quantity } from './booking/Meals';
import Summary, { BookingLines } from './booking/Summary';

function BookingHub() {
  const { services } = useApp();
  return (
    <main className="container booking-hub">
      <Link to="/" className="breadcrumb">
        <ArrowLeft size={15} />
        На головну
      </Link>
      <span className="small-label">PAPASHON KIDS · ЛЬВІВ</span>
      <h1>Бронювання</h1>
      <p className="lead">Оберіть послугу, щоб переглянути вільний час і ціни.</p>
      <div className="booking-entry-grid">
        {(Object.keys(flows) as Flow[])
          .filter((f) => services.some((s) => primaryIds(f).includes(s.id)))
          .map((f, n) => (
            <Link to={'/book/' + f} key={f} className={'booking-entry ' + flows[f].color}>
              <span className="entry-number">0{n + 1}</span>
              <div>
                <h2>{flows[f].title}</h2>
                <p>{flows[f].description}</p>
                <span className="entry-action">
                  Почати <ArrowRight size={18} />
                </span>
              </div>
              <img src={flows[f].image} alt="" />
            </Link>
          ))}
      </div>
    </main>
  );
}

function Wizard({
  initialFlow,
  editId = 0,
  initialService,
  addon,
}: {
  initialFlow: Flow;
  editId?: number;
  initialService?: string;
  addon?: string;
}) {
  const { user, setUser, services, settings } = useApp();
  const navigate = useNavigate();
  const [flow, setFlow] = useState<Flow>(initialFlow);
  const [draft, setDraft] = useState<Draft>(() => {
    if (editId) return newDraft(initialFlow);
    const saved = readDraft(initialFlow, initialService);
    const unavailable = saved.items.some((i) => !services.some((s) => s.id === i.service_id));
    if (unavailable)
      return {
        ...newDraft(initialFlow, initialService),
        date: saved.date,
        guests: saved.guests,
        children: Math.min(saved.guests, saved.children),
        tickets: Math.min(saved.guests, saved.tickets),
        participants: Math.min(saved.guests, saved.participants),
        comment: saved.comment,
      };
    return addon ? { ...saved, stage: Math.min(saved.stage, 2) } : saved;
  });
  const [customer, setCustomer] = useState<{ name: string; email: string } | null>(null);
  const [demoPaid, setDemoPaid] = useState(false);
  const [initializing, setInitializing] = useState(!!editId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticketIssue, setTicketIssue] = useState('Перевіряємо доступність квитків…');
  const [valid, setValid] = useState(false);
  const [cafeRequested, setCafeRequested] = useState(
    draft.items.some((i) => i.service_id === 'table') && initialFlow !== 'cafe',
  );
  const [cafeValid, setCafeValid] = useState(false);
  const [secondRequested, setSecondRequested] = useState(
    draft.items.some((i) => i.service_id === (initialFlow === 'bowling' ? 'billiards' : 'bowling')),
  );
  const [secondValid, setSecondValid] = useState(false);
  const [editingProgramme, setEditingProgramme] = useState(false);
  const [secondaryParticipants, setSecondaryParticipants] = useState(
    draft.items.find((i) => i.service_id === (initialFlow === 'bowling' ? 'billiards' : 'bowling'))
      ?.participants ?? draft.guests,
  );
  const [drawer, setDrawer] = useState(false);
  const [register, setRegister] = useState(false);
  type Quote = { total: number; items: Item[] };
  const [quote, setQuote] = useState<Quote | null>(null);
  const [revision, recheck] = useState(0);
  const [previousTotal, setPreviousTotal] = useState<number | null>(null);
  const lines = quote?.items.map((i, n) => ({ ...draft.items[n], ...i })) ?? draft.items;
  const oldTotal = previousTotal ?? estimate(draft.items, services);
  const changed =
    quote &&
    (previousTotal !== null ||
      oldTotal !== quote.total ||
      draft.items.some(
        (i, n) => i.price !== quote.items[n]?.price || (i.end && i.end !== quote.items[n]?.end),
      ));
  const [quoteError, setQuoteError] = useState('');
  const [checking, setChecking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const config = flows[flow];
  const stage = Math.min(draft.stage, config.steps.length - 1);
  const isCheckout = stage === config.steps.length - 1;
  const isSports = flow === 'bowling' || flow === 'billiards';
  const service =
    services.find(
      (s) =>
        s.id === draft.service_id &&
        primaryIds(flow).includes(s.id) &&
        (flow !== 'party' || (s.max_group_capacity ?? s.capacity) >= draft.guests || demoPaid),
    ) ??
    services.find((s) =>
      flow === 'party'
        ? !demoPaid &&
          s.category === 'rooms' &&
          (s.max_group_capacity ?? s.capacity) >= draft.guests
        : flow === 'tickets' && ['session', 'daily'].includes(s.kind),
    );
  const pendingAddon = services.find((s) => s.id === addon);
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!editId && service && service.id !== draft.service_id) {
      setDraft((d) => ({
        ...d,
        service_id: service.id,
        stage: Math.min(d.stage, 1),
        children: flow === 'tickets' ? (service.id === 'kids' ? d.tickets : 0) : d.children,
        items: d.items.filter((i) => !primaryIds(flow).includes(i.service_id)),
      }));
    }
  }, [service?.id, draft.service_id, editId, flow]);
  useLayoutEffect(() => {
    if (!added && pendingAddon && stage === 2 && !isCheckout) {
      setAdded(true);
      const place = primary[0];
      if (
        pendingAddon.kind === 'extra' &&
        (pendingAddon.id !== 'facepaint' || draft.children > 0) &&
        place &&
        !draft.items.some((i) => i.service_id === addon)
      ) {
        const dining = pendingAddon.category === 'food';
        const serving = draft.items.find((i) =>
          services.some((s) => s.id === i.service_id && s.category === 'food'),
        );
        setItems([
          ...draft.items,
          {
            service_id: pendingAddon.id,
            kind: 'extra',
            quantity: pendingAddon.id === 'facepaint' ? draft.children : 1,
            name: pendingAddon.name,
            price: pendingAddon.price,
            participants: pendingAddon.id === 'facepaint' ? draft.children : 1,
            start: dining ? (serving?.start ?? place.start) : '',
            parent_group: dining ? (serving?.parent_group ?? place.service_id) : undefined,
          },
        ]);
      }
    }
  }, [stage, pendingAddon, added]);
  const mainIds = primaryIds(flow);
  const primary =
    flow === 'tickets'
      ? draft.items.slice(0, 1)
      : draft.items.filter((i) => mainIds.includes(i.service_id));
  const tableItems = draft.items.filter((i) => i.service_id === 'table');

  const otherGame = flow === 'bowling' ? 'billiards' : 'bowling';
  const secondary = draft.items.filter((i) => i.service_id === otherGame);
  const otherLimit = services.find((s) => s.id === otherGame)?.max_group_capacity ?? 0;
  const cafeLimit = services.find((s) => s.id === 'table')?.max_group_capacity ?? 0;
  const [secondDuration, setSecondDuration] = useState(secondary[0]?.duration ?? 60);
  const places =
    flow === 'party' ? primary : isSports ? [...primary, ...secondary, ...tableItems] : tableItems;
  const mealItems = draft.items.filter((i) =>
    ['pizza', 'fries', 'lemonade', 'cake'].includes(i.service_id),
  );
  const parkValid =
    flow !== 'party' ||
    draft.items.filter((i) => i.service_id === 'kids').reduce((n, i) => n + i.quantity, 0) <=
      draft.children;
  const unavailableExtras = draft.items.filter(
    (i) => !mainIds.includes(i.service_id) && !services.some((s) => s.id === i.service_id),
  );
  const requiredChildren =
    flow === 'party'
      ? Math.max(
          0,
          ...draft.items
            .filter((i) =>
              ['kids', 'facepaint', 'show', 'workshop', ...privateIds].includes(i.service_id),
            )
            .map((i) => (i.kind === 'resource' ? (i.participants ?? 0) : i.quantity)),
        )
      : 0;
  const mealValid =
    !mealItems.length ||
    mealItems.every(
      (i) =>
        i.parent_group === mealItems[0].parent_group &&
        i.start === mealItems[0].start &&
        places.some((p) => i.parent_group === p.service_id && within(i.start, p)),
    );
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const setItems = (items: Item[]) => setDraft((d) => ({ ...d, items }));
  const replaceGroup = (ids: string[], items: Item[]) =>
    setDraft((d) => ({
      ...d,
      items: [...d.items.filter((i) => !ids.includes(i.service_id)), ...items],
    }));
  const selectPrimary = (items: Item[]) =>
    setDraft((d) => ({
      ...d,
      service_id: service?.id ?? d.service_id,
      items:
        flow === 'tickets'
          ? [...items, ...d.items.slice(1)]
          : [
              ...d.items
                .filter((i) => !mainIds.includes(i.service_id))
                .map((i) =>
                  flow === 'party' && i.service_id === 'kids' && items[0]
                    ? { ...i, start: items[0].start }
                    : i,
                ),
              ...items,
            ],
    }));
  useLayoutEffect(() => {
    if (!editId && !initializing) {
      sessionStorage.setItem('papashon-v2-' + flow, JSON.stringify(draft));
      sessionStorage.setItem('papashon-v2-' + flow + '-' + draft.service_id, JSON.stringify(draft));
    }
  }, [draft, flow, editId, initializing]);
  useEffect(() => {
    if (!editId || user?.role !== 'admin') return;
    let alive = true;
    api<Order>('/orders/' + editId)
      .then((o) => {
        if (!alive) return;
        setDemoPaid(!!o.demo_paid_at);
        setCustomer({ name: o.client_name, email: o.client_email });
        const f = (
          o.booking_type && o.booking_type in flows ? o.booking_type : inferFlow(o.items, services)
        ) as Flow;
        const ids = primaryIds(f);
        const main = o.items.find((i) => ids.includes(i.service_id));
        setFlow(f);
        setDraft({
          ...newDraft(f),
          booking_type: (o.booking_type ?? 'legacy') as Draft['booking_type'],
          expectedRevision: o.revision,
          date: o.date,
          guests: o.guests,
          children: o.children ?? 0,
          comment: o.comment,
          items: o.items.map((i) => ({
            ...i,
            participants: i.participants ?? o.guests,
            duration:
              i.duration ??
              (i.start && i.end
                ? Number(i.end.slice(0, 2)) * 60 +
                  Number(i.end.slice(3)) -
                  (Number(i.start.slice(0, 2)) * 60 + Number(i.start.slice(3)))
                : 0),
            group_key: i.group_key || i.service_id,
          })),
          service_id: main?.service_id ?? newDraft(f).service_id,
          participants: main?.participants ?? o.guests,
          duration:
            main?.duration ??
            (main?.start && main?.end
              ? Number(main.end.slice(0, 2)) * 60 +
                Number(main.end.slice(3)) -
                (Number(main.start.slice(0, 2)) * 60 + Number(main.start.slice(3)))
              : 60),
          tickets: main?.quantity ?? 1,
        });
        setCafeRequested(f !== 'cafe' && o.items.some((i) => i.service_id === 'table'));
        setSecondRequested(
          (f === 'bowling' || f === 'billiards') &&
            o.items.some((i) => i.service_id === (f === 'bowling' ? 'billiards' : 'bowling')),
        );
        setSecondDuration(
          o.items.find((i) => i.service_id === (f === 'bowling' ? 'billiards' : 'bowling'))
            ?.duration ?? 60,
        );
        setSecondaryParticipants(
          o.items.find((i) => i.service_id === (f === 'bowling' ? 'billiards' : 'bowling'))
            ?.participants ?? o.guests,
        );
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setInitializing(false);
      });
    return () => {
      alive = false;
    };
  }, [editId, user?.id]);
  useLayoutEffect(() => {
    if (!draft.items.length || !primary.length || !draft.date) {
      setQuote(null);
      setQuoteError('');
      setChecking(false);
      return;
    }
    let alive = true;
    setChecking(true);
    setQuoteError('');
    setQuote(null);
    const timer = setTimeout(
      () =>
        api<Quote>('/quote', send('POST', { ...draft, excludeId: editId }))
          .then((q) => {
            if (alive) {
              setQuote(q);
              setQuoteError('');
            }
          })
          .catch((e) => {
            if (alive) setQuoteError(e.message);
          })
          .finally(() => {
            if (alive) setChecking(false);
          }),
      200,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [
    draft.date,
    draft.guests,
    draft.children,
    draft.booking_type,
    draft.expectedRevision,
    draft.items,
    editId,
    revision,
  ]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    document.querySelector('.wizard-body')?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [stage]);
  useEffect(() => {
    if (!drawer) return;
    const previous = document.body.style.overflow;
    const focus = document.activeElement as HTMLElement;
    const dialog = document.querySelector<HTMLElement>('.mobile-receipt-overlay [role=dialog]');
    const controls = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],input,select,textarea',
        ) ?? [],
      );
    controls()[0]?.focus();
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(false);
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
    document.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', key);
      focus?.focus();
    };
  }, [drawer]);
  if (editId && !initializing && !customer)
    return (
      <main className="container page">
        <ErrorBox error={error || 'Замовлення не знайдено.'} />
        <Link to="/admin">До списку замовлень</Link>
      </main>
    );
  if (editId && user?.role !== 'admin') return <Navigate to="/login?next=/admin" replace />;
  const resetDraft = () => {
    if (!window.confirm('Прибрати вибрані послуги та почати бронювання спочатку?')) return;
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith('papashon-v2-' + flow))
      .forEach((key) => sessionStorage.removeItem(key));
    navigate('/book/' + flow, { replace: true });
    setDraft(newDraft(flow));
    setSecondValid(false);
    setCafeValid(false);
    setCafeRequested(false);
    setSecondRequested(false);
    setEditingProgramme(false);
    setDrawer(false);
    setPreviousTotal(null);
    setError('');
    setQuoteError('');
    setQuote(null);
    setValid(false);
  };
  const go = (n: number) => {
    if (busy) return;
    if (n !== stage) {
      setValid(false);
      setCafeValid(false);
      setSecondValid(false);
      setEditingProgramme(false);
    }
    set({ stage: n });
    setPreviousTotal(null);
    setError('');
  };
  const primaryEnd = primary[0]?.end ?? settings.opens;
  const diningStart =
    secondRequested && secondary.length ? (secondary[0].end ?? primaryEnd) : primaryEnd;
  const remainingAfterGame = minutes(settings.closes) - minutes(primaryEnd);
  const cafeService = services.find((s) => s.id === 'table');
  const timeForCafe = minutes(settings.closes) - minutes(diningStart) >= 30;
  const awaitingGame = secondRequested && !secondValid;
  const gameDuration = Math.min(secondDuration, Math.max(30, remainingAfterGame));
  const stepValid =
    stage === 0
      ? !!service &&
        !!draft.date &&
        draft.date >= today() &&
        draft.date <= futureDate(180) &&
        draft.guests >= 1 &&
        draft.guests <= 120 &&
        (flow !== 'cafe' || draft.guests <= cafeLimit) &&
        draft.children >= requiredChildren &&
        (!isSports ||
          (draft.participants >= 1 &&
            draft.participants <= Math.min(draft.guests, service.max_group_capacity ?? 0))) &&
        (flow !== 'tickets' ||
          (!ticketIssue && draft.tickets >= 1 && draft.tickets <= draft.guests))
      : stage === 1
        ? valid &&
          primary.length > 0 &&
          primary[0].service_id === service?.id &&
          (flow !== 'tickets' || (!editingProgramme && !!quote && !checking))
        : !isCheckout
          ? parkValid &&
            mealValid &&
            (!isSports ||
              ((!cafeRequested || (cafeValid && timeForCafe)) &&
                (!secondRequested || (remainingAfterGame >= 30 && secondValid)))) &&
            !editingProgramme &&
            !!quote &&
            !checking
          : !!quote && !checking;
  const stepHint =
    stage === 0 && isSports && draft.participants > (service?.max_group_capacity ?? 0)
      ? 'Уточніть кількість гравців.'
      : stage === 0 && flow === 'cafe' && draft.guests > cafeLimit
        ? 'Для цієї компанії бракує сумісних столиків.'
        : stage === 0 && (!draft.date || draft.date < today() || draft.date > futureDate(180))
          ? 'Оберіть дату в межах наступних 180 днів.'
          : stage === 0 && flow === 'tickets'
            ? ticketIssue
            : stage === 1 && flow === 'tickets' && valid && !stepValid
              ? editingProgramme
                ? 'Додайте сеанс або скасуйте вибір.'
                : checking
                  ? 'Перевіряємо квитки…'
                  : 'Перевірте вибрані сеанси.'
              : stage === 1 && !valid
                ? flow === 'party'
                  ? 'Оберіть початок і кінець свята.'
                  : 'Оберіть доступний час, щоб продовжити.'
                : stage === 2 && !isCheckout && !stepValid
                  ? !parkValid
                    ? 'Приберіть квитки до парку або уточніть кількість дітей.'
                    : !mealValid
                      ? 'Уточніть час частування.'
                      : flow === 'party'
                        ? editingProgramme
                          ? 'Завершіть вибір розваги або натисніть «Скасувати».'
                          : checking
                            ? 'Перевіряємо розклад…'
                            : 'Перевірте розклад свята.'
                        : secondRequested && !secondValid
                          ? 'Оберіть час другої гри або приберіть її.'
                          : cafeRequested && !cafeValid
                            ? 'Оберіть час кафе або натисніть «Без кафе».'
                            : checking
                              ? 'Перевіряємо замовлення…'
                              : 'Перевірте вибрані послуги.'
                  : '';
  const next = () => {
    if (!stepValid) {
      setError('Перевірте вибір на цьому кроці.');
      return;
    }
    go(stage + 1);
  };
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!quote || checking || busy) return;
    let submitting = !!user;
    setBusy(true);
    setError('');
    try {
      if (!user) {
        const f = new FormData(e.currentTarget);
        const auth = await api<{ user: User }>(
          '/auth/' + (register ? 'register' : 'login'),
          send('POST', Object.fromEntries(f)),
        );
        setUser(auth.user);
        submitting = true;
      }
      const order = await api<Order>(
        editId ? '/admin/orders/' + editId : '/orders',
        send(editId ? 'PUT' : 'POST', {
          ...draft,
          expectedTotal: quote.total,
          expectedItems: quote.items.map((i) => [i.price, i.end]),
        }),
      );
      if (!editId) {
        Object.keys(sessionStorage)
          .filter((key) => key.startsWith('papashon-v2-' + flow))
          .forEach((key) => sessionStorage.removeItem(key));
      }
      navigate('/orders/' + order.id + (editId ? '?updated=1' : '?created=1'));
    } catch (e) {
      if (submitting && e instanceof ApiError && e.status === 409) {
        setPreviousTotal(quote.total);
        setQuote(null);
        recheck((n) => n + 1);
      }
      setError((e as Error).message);
      heading.current?.scrollIntoView({ block: 'center' });
    } finally {
      setBusy(false);
    }
  };
  const removeStop = (id: string) => setItems(draft.items.filter((i) => i.service_id !== id));
  const toggleCafe = () => {
    setCafeValid(false);
    if (cafeRequested) {
      removeStop('table');
      setCafeRequested(false);
    } else setCafeRequested(true);
  };
  const toggleSecond = () => {
    setSecondValid(false);
    if (secondRequested) {
      removeStop(otherGame);
      setSecondRequested(false);
    } else {
      setSecondRequested(true);
      setSecondDuration(Math.min(60, remainingAfterGame));
      setSecondaryParticipants(Math.min(otherLimit, draft.participants));
    }
  };
  return (
    <main className="wizard-page">
      <div className="wizard-top container">
        <Link to={editId ? '/orders/' + editId : '/book'} className="breadcrumb">
          <ArrowLeft size={15} />
          {editId ? 'До замовлення' : 'Інший вид бронювання'}
        </Link>
        <span className={'flow-label ' + config.color}>
          {editId ? 'Редагування · ' : ''}
          {config.title}
        </span>
        <div className="wizard-progress" aria-label="Етапи бронювання">
          {config.steps.map((name, i) => (
            <button
              key={name}
              className={i === stage ? 'active' : i < stage ? 'completed' : ''}
              disabled={i > stage}
              onClick={() => go(i)}
              aria-current={i === stage ? 'step' : undefined}
            >
              <span>{i < stage ? <Check size={14} /> : i + 1}</span>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="container wizard-layout">
        <div className="wizard-body">
          <div className="wizard-step-heading">
            {!editId && !!draft.items.length && (
              <button
                type="button"
                className="link-button restart-booking"
                disabled={busy}
                onClick={resetDraft}
              >
                Почати заново
              </button>
            )}
            <span className="small-label">
              КРОК {stage + 1} ІЗ {config.steps.length}
            </span>
            <h1 ref={heading} tabIndex={-1}>
              {stage === 0
                ? flow === 'tickets'
                  ? 'Куди підемо?'
                  : flow === 'party'
                    ? 'Коли й кого запрошуємо?'
                    : flow === 'cafe'
                      ? 'Бронювання столика'
                      : `Плануємо ${flow === 'bowling' ? 'боулінг' : 'більярд'}`
                : stage === 1
                  ? flow === 'party'
                    ? 'Кімната для вашого свята'
                    : flow === 'cafe'
                      ? 'Ваші місця за столом'
                      : flow === 'tickets'
                        ? 'Час візиту'
                        : 'Вільний час'
                  : isCheckout
                    ? 'Перевірка замовлення'
                    : flow === 'party'
                      ? 'Розваги й частування'
                      : flow === 'cafe'
                        ? 'Що подати до столу?'
                        : 'Їжа та додаткові послуги'}
            </h1>
            <p>
              {stage === 0
                ? 'Оберіть дату та вкажіть, скільки вас буде.'
                : stage === 1
                  ? isSports
                    ? 'Оберіть кількість і час початку гри.'
                    : flow === 'party'
                      ? 'Оберіть кімнату, початок і кінець свята. Мінімум — одна година.'
                      : 'Оберіть час зі списку доступних варіантів.'
                  : isCheckout
                    ? editId
                      ? 'Перевірте склад, час і суму перед збереженням змін.'
                      : 'Перевірте час і суму перед надсиланням заявки.'
                    : flow === 'party'
                      ? 'Розваги та меню за бажанням. Можна одразу перейти до оформлення.'
                      : 'Усе на цьому кроці необов’язкове. Можна одразу продовжити.'}
            </p>
          </div>
          <ErrorBox error={error} />
          {demoPaid && (
            <p className="quiet-note">
              Перенесення після підтвердження оплати. Можна змінити дату й час, зберігаючи склад
              замовлення, гостей, тривалість і вартість.
            </p>
          )}
          {initializing ? (
            <div className="loading">Завантажуємо замовлення…</div>
          ) : (
            <>
              {!service && (
                <p className="field-message" role="alert">
                  {flow === 'party'
                    ? 'Для цієї кількості гостей немає доступної кімнати. Змініть кількість гостей.'
                    : 'Цей варіант зараз недоступний. Оберіть інший вид відпочинку.'}
                </p>
              )}
              {stage === 0 && requiredChildren > draft.children && (
                <p className="field-message error-message" role="alert">
                  У збереженому замовленні вже є дитячі послуги для{' '}
                  {countLabel(requiredChildren, 'children')}. Уточніть кількість дітей, щоб
                  перевірити замовлення.
                </p>
              )}
              {unavailableExtras.length > 0 && (
                <div className="field-message error-message">
                  <p>
                    Деякі послуги більше недоступні.{' '}
                    {demoPaid
                      ? 'Перенесення потребує уточнення з адміністратором.'
                      : 'Приберіть їх перед збереженням.'}
                  </p>
                  {unavailableExtras.map((item, n) => (
                    <div key={item.id ?? n} className="row-between">
                      <span>{item.name ?? item.service_id}</span>
                      {!demoPaid && (
                        <button
                          className="link-button"
                          onClick={() => setItems(draft.items.filter((i) => i !== item))}
                        >
                          Прибрати
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {pendingAddon && stage < 2 && (
                <p className="quiet-note">
                  {pendingAddon.name} · {money(pendingAddon.price)}
                  {pendingAddon.id === 'facepaint' && ' / дитина'}.{' '}
                  {pendingAddon.kind === 'resource'
                    ? 'Час програми оберете після кімнати.'
                    : 'Додамо після вибору часу.'}{' '}
                  Можна прибрати перед оформленням.
                </p>
              )}
              {stage === 0 && (
                <VisitStep
                  paid={demoPaid}
                  editId={editId}
                  onTicketIssue={setTicketIssue}
                  draft={draft}
                  setDraft={setDraft}
                  flow={flow}
                  service={service}
                />
              )}
              {stage === 1 && service && (
                <TimeStep
                  paid={demoPaid}
                  draft={draft}
                  service={service}
                  flow={flow}
                  primary={primary}
                  editId={editId}
                  onSelect={selectPrimary}
                  onValidity={setValid}
                  onEdit={() => go(0)}
                  onRoom={(id) =>
                    set({
                      service_id: id,
                      items: draft.items.filter((i) => !mainIds.includes(i.service_id)),
                    })
                  }
                />
              )}
              {stage === 1 && flow === 'tickets' && primary.length > 0 && (
                <TicketEvents
                  paid={demoPaid}
                  draft={draft}
                  editId={editId}
                  onEditing={setEditingProgramme}
                  setItems={setItems}
                />
              )}
              {stage === 2 && !isCheckout && (
                <div className="wizard-section addons-step">
                  {flow === 'party' && (
                    <PartyOptions
                      paid={demoPaid}
                      draft={draft}
                      editId={editId}
                      primary={primary}
                      initialProgramme={
                        !added && addon && privateIds.includes(addon) ? addon : undefined
                      }
                      onEditing={setEditingProgramme}
                      replaceGroup={replaceGroup}
                      setItems={setItems}
                    />
                  )}
                  {flow === 'cafe' && (
                    <Meals
                      paid={demoPaid}
                      services={services}
                      items={draft.items}
                      places={places}
                      onChange={setItems}
                      alwaysOpen
                    />
                  )}
                  {isSports && (
                    <>
                      <Meals
                        paid={demoPaid}
                        services={services}
                        items={draft.items}
                        places={places}
                        onChange={setItems}
                      />
                      {(otherLimit > 0 || secondRequested) && (
                        <section className="optional-activity">
                          <div className="addon-heading">
                            <div>
                              <span className="small-label">ЩЕ ОДНА ГРА — ЗА БАЖАННЯМ</span>
                              <h2>
                                {otherGame === 'bowling'
                                  ? 'Спробувати боулінг'
                                  : 'Зіграти в більярд'}
                              </h2>
                              <p>
                                {remainingAfterGame < 30
                                  ? 'Після гри до закриття бракує часу на ще одну гру.'
                                  : otherLimit
                                    ? 'Після основної гри · до ' + otherLimit + ' гравців.'
                                    : 'Гра недоступна. Приберіть її, щоб продовжити.'}
                              </p>
                            </div>
                            <button
                              className="outline-button"
                              disabled={demoPaid || (!secondRequested && remainingAfterGame < 30)}
                              onClick={toggleSecond}
                            >
                              {secondRequested ? 'Прибрати другу гру' : 'Додати гру'}
                              {secondRequested ? <Minus size={16} /> : <Plus size={16} />}
                            </button>
                          </div>
                          {secondRequested &&
                            remainingAfterGame >= 30 &&
                            otherLimit > 0 &&
                            services.find((s) => s.id === otherGame) && (
                              <>
                                <div className="guest-field">
                                  <div>
                                    <h3>Учасників другої гри</h3>
                                    <p>Одночасно до {otherLimit} осіб.</p>
                                  </div>
                                  <Quantity
                                    label="Учасників другої гри"
                                    disabled={demoPaid}
                                    min={1}
                                    max={Math.min(otherLimit, draft.guests)}
                                    value={Math.min(
                                      otherLimit,
                                      secondaryParticipants,
                                      draft.guests,
                                    )}
                                    onChange={setSecondaryParticipants}
                                  />
                                </div>
                                <label>
                                  Тривалість другої гри
                                  <select
                                    value={demoPaid ? secondDuration : gameDuration}
                                    disabled={demoPaid}
                                    onChange={(e) => setSecondDuration(Number(e.target.value))}
                                  >
                                    {gameLengths.map((n) => (
                                      <option value={n} key={n} disabled={n > remainingAfterGame}>
                                        {durationLabel(n)}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <ResourcePicker
                                  service={services.find((s) => s.id === otherGame)!}
                                  date={draft.date}
                                  participants={Math.min(
                                    otherLimit,
                                    secondaryParticipants,
                                    draft.guests,
                                  )}
                                  duration={demoPaid ? secondDuration : gameDuration}
                                  paid={demoPaid}
                                  excludeId={editId}
                                  selected={secondary}
                                  window={{ start: primaryEnd, end: settings.closes }}
                                  onSelect={(items) => replaceGroup([otherGame], items)}
                                  onValidity={setSecondValid}
                                  compact
                                />
                              </>
                            )}
                        </section>
                      )}
                      {(cafeRequested || cafeService) && (
                        <section className="optional-activity">
                          <div className="addon-heading">
                            <div>
                              <span className="small-label">ПІСЛЯ ГРИ</span>
                              <h2>
                                <Coffee size={23} />
                                Потрібен столик у кафе?
                              </h2>
                              <p>
                                {awaitingGame
                                  ? 'Спочатку оберіть час другої гри, щоб підібрати столик після неї.'
                                  : !timeForCafe
                                    ? 'До закриття залишилося менше 30 хв. Їжу можна замовити під час гри.'
                                    : draft.guests > cafeLimit
                                      ? 'У кафе можна об’єднати столики максимум на ' +
                                        cafeLimit +
                                        ' осіб. Їжу можна замовити до гри.'
                                      : 'Окремий столик після гри. Для подачі під час гри він не потрібен.'}
                              </p>
                            </div>
                            <button
                              className={cafeRequested ? 'outline-button' : 'button secondary'}
                              disabled={
                                demoPaid ||
                                (!cafeRequested &&
                                  (awaitingGame || draft.guests > cafeLimit || !timeForCafe))
                              }
                              onClick={toggleCafe}
                            >
                              {cafeRequested ? 'Без кафе' : 'Додати столик'}
                              {cafeRequested ? <Minus size={16} /> : <Plus size={16} />}
                            </button>
                          </div>
                          {cafeRequested && cafeService && timeForCafe && !awaitingGame && (
                            <>
                              <ResourcePicker
                                service={cafeService}
                                date={draft.date}
                                participants={draft.guests}
                                excludeId={editId}
                                selected={tableItems}
                                paid={demoPaid}
                                window={{ start: diningStart, end: settings.closes }}
                                onSelect={(items) => replaceGroup(['table'], items)}
                                onValidity={setCafeValid}
                                compact
                              />
                              {cafeValid && (
                                <p className="hours-note">
                                  Страви можна подати в кафе. Виберіть місце в меню вище.
                                </p>
                              )}
                            </>
                          )}
                        </section>
                      )}
                    </>
                  )}
                  {!mealValid && (
                    <div className="field-message error-message">
                      <AlertCircle size={17} />
                      Перевірте місце й час частування перед продовженням.
                    </div>
                  )}
                </div>
              )}
              {!isCheckout && stage > 0 && quoteError && primary.length > 0 && (
                <div>
                  <ErrorBox error={quoteError} />
                  {(stage === 2 || flow === 'tickets') && (
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => recheck((n) => n + 1)}
                    >
                      Перевірити ще раз
                    </button>
                  )}
                </div>
              )}
              {isCheckout && (
                <form
                  id="checkout-form"
                  className="wizard-section checkout-section"
                  onSubmit={submit}
                >
                  {changed && quote && (
                    <div role="alert" className="field-message">
                      Умови бронювання оновлено. Попередня сума {money(oldTotal)}, нова сума{' '}
                      {money(quote.total)}. Перевірте час і підтвердьте зміни.
                    </div>
                  )}
                  <div className="checkout-date">
                    <CalendarDays size={20} />
                    <div>
                      <strong>{dateLabel(draft.date)}</strong>
                      <span>
                        {countLabel(draft.guests, 'guests')}
                        {draft.children > 0 && ` · ${countLabel(draft.children, 'children')}`}
                      </span>
                    </div>
                    <button type="button" className="link-button" onClick={() => go(0)}>
                      Змінити
                    </button>
                  </div>
                  <BookingLines
                    items={lines}
                    services={services}
                    onEdit={(item) => go(mainIds.includes(item.service_id) ? 1 : 2)}
                  />
                  {quoteError && (
                    <div className="checkout-conflict" role="alert">
                      <AlertCircle size={20} />
                      <div>
                        <strong>Потрібно уточнити вибір</strong>
                        <p>{quoteError}</p>
                        <button type="button" className="outline-button" onClick={() => go(1)}>
                          Перевірити час
                        </button>
                        <button
                          type="button"
                          className="link-button"
                          onClick={() => recheck((n) => n + 1)}
                        >
                          Повторити перевірку
                        </button>
                      </div>
                    </div>
                  )}
                  <label>
                    Побажання до візиту <span className="optional-label">необов’язково</span>
                    <textarea
                      value={draft.comment}
                      maxLength={2000}
                      onChange={(e) => set({ comment: e.target.value })}
                      placeholder="Наприклад, святкуємо день народження, дитині 8 років…"
                    />
                  </label>
                  <CheckoutAccount
                    customer={customer}
                    register={register}
                    setRegister={setRegister}
                  />
                  <div className="checkout-explanation">
                    <ShieldCheck size={23} />
                    <div>
                      <strong>
                        {editId
                          ? 'Що зміниться після збереження?'
                          : 'Що станеться після надсилання?'}
                      </strong>
                      <p>
                        {editId
                          ? 'Доступність буде перевірена повторно. Клієнт отримає повідомлення про зміни, а рахунок оновиться.'
                          : 'Після надсилання ми зарезервуємо час. Рахунок і повідомлення про рішення адміністратора з’являться в кабінеті.'}
                      </p>
                    </div>
                  </div>
                </form>
              )}
              {stepHint && (
                <p className="wizard-validation-hint" role="status">
                  {stepHint}
                </p>
              )}
              <div className="wizard-navigation">
                <button
                  className="text-link"
                  onClick={() => (stage > 0 ? go(stage - 1) : navigate('/book'))}
                  disabled={busy}
                >
                  <ArrowLeft size={17} />
                  {stage === 0 ? 'До варіантів' : 'Назад'}
                </button>
                <div className="wizard-next">
                  {isCheckout ? (
                    <button
                      key="submit"
                      form="checkout-form"
                      type="submit"
                      className="button"
                      disabled={busy || checking || !quote}
                    >
                      {busy
                        ? 'Надсилаємо…'
                        : changed && quote
                          ? 'Підтвердити ' +
                            money(quote.total) +
                            (editId ? ' і зберегти' : ' й надіслати')
                          : editId
                            ? 'Зберегти зміни'
                            : user
                              ? 'Надіслати заявку'
                              : register
                                ? 'Створити кабінет і надіслати'
                                : 'Увійти й надіслати'}
                      <ArrowRight size={19} />
                    </button>
                  ) : (
                    <button
                      key="next"
                      type="button"
                      className="button"
                      disabled={!stepValid || initializing}
                      onClick={(e) => {
                        e.preventDefault();
                        next();
                      }}
                    >
                      {stage === 1
                        ? flow === 'tickets'
                          ? 'До оформлення'
                          : 'Далі'
                        : stage === 2
                          ? 'До оформлення'
                          : 'Обрати час'}
                      <ArrowRight size={19} />
                    </button>
                  )}
                  <small>
                    {isCheckout
                      ? checking
                        ? 'Перевіряємо доступність…'
                        : `Підсумок: ${money(quote?.total ?? estimate(draft.items, services))}`
                      : stepHint}
                  </small>
                </div>
              </div>
            </>
          )}
        </div>
        <Summary
          draft={{ ...draft, items: lines }}
          services={services}
          total={quote?.total}
          checking={checking}
          error={quoteError}
          onEdit={() => go(stage <= 1 ? 0 : 1)}
          onOpen={() => setDrawer(true)}
        />
      </div>
      <div className="wizard-help container">
        <span>Львів · ТРЦ Victoria Gardens</span>
        <span>
          Потрібна допомога? <a href="tel:+380988391663">+38 (098) 839 16 63</a>
        </span>
      </div>
      {drawer && (
        <div className="mobile-receipt-overlay" onClick={() => setDrawer(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Деталі бронювання"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row-between">
              <h2>Ваше бронювання</h2>
              <button
                className="icon-btn"
                aria-label="Закрити деталі"
                onClick={() => setDrawer(false)}
              >
                <X />
              </button>
            </div>
            <p>
              {draft.date ? dateLabel(draft.date) : 'Оберіть дату'} ·{' '}
              {countLabel(draft.guests, 'guests')}
            </p>
            <BookingLines items={lines} services={services} />
            <div className="receipt-total">
              <span>Разом</span>
              <strong>{money(quote?.total ?? estimate(draft.items, services))}</strong>
            </div>
            <button className="button full" onClick={() => setDrawer(false)}>
              Повернутися до вибору
            </button>
          </section>
        </div>
      )}
    </main>
  );
}

export default function Booking() {
  const { flow } = useParams();
  const [params] = useSearchParams();
  const { services } = useApp();
  const edit = Number(params.get('edit')) || 0;
  if (edit) return <Wizard key={'edit' + edit} initialFlow="bowling" editId={edit} />;
  if (flow && Object.hasOwn(flows, flow)) {
    const sid = services.find(
      (s) =>
        s.id === params.get(flow === 'party' ? 'room' : 'event') &&
        primaryIds(flow as Flow).includes(s.id),
    )?.id;
    const addon = services.find(
      (s) =>
        s.id === params.get('add') &&
        ((flow === 'party' && ['extras', 'private', 'animators'].includes(s.category)) ||
          (flow === 'cafe' && s.category === 'food')),
    )?.id;
    return (
      <Wizard
        key={flow + params.toString()}
        initialFlow={flow as Flow}
        initialService={sid}
        addon={addon}
      />
    );
  }
  const s = services.find((s) => s.id === params.get('service'));
  if (s) return <Navigate to={bookingLink(s)} replace />;
  return <BookingHub />;
}
