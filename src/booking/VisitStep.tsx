import { useEffect, useLayoutEffect, useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context';
import {
  api,
  countLabel,
  type Service,
  today,
  tomorrow,
  dateLabel,
  futureDate,
  money,
} from '../lib';
import { type Draft, type Flow, programmeIds, durationLabel, gameLengths } from './model';
import { Quantity } from './Meals';
function DateField({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  return (
    <div className="visit-date">
      <label>
        Дата візиту
        <input
          type="date"
          min={today()}
          max={futureDate(180)}
          value={value}
          required
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <div className="quick-dates">
        <button className={value === today() ? 'selected' : ''} onClick={() => onChange(today())}>
          Сьогодні
        </button>
        <button
          className={value === tomorrow() ? 'selected' : ''}
          onClick={() => onChange(tomorrow())}
        >
          Завтра
        </button>
        <span>{value && dateLabel(value)}</span>
      </div>
    </div>
  );
}

type Props = {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft>>;
  flow: Flow;
  service?: Service;
  editId: number;
  onTicketIssue: (message: string) => void;
  paid?: boolean;
};

type Availability = {
  choices: { start: string; end: string }[];
  schedule?: { start: string; end: string; remaining: number; reason: string }[];
  remaining?: number;
};

function TicketCapacity({
  draft,
  editId,
  onTicketIssue,
  onReduce,
}: Pick<Props, 'draft' | 'editId' | 'onTicketIssue'> & { onReduce?: (n: number) => void }) {
  const { date, service_id, tickets } = draft;
  const [result, setResult] = useState<Availability>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const validDate = date >= today() && date <= futureDate(180);
  useEffect(() => {
    if (!validDate) return;
    let active = true;
    setResult(undefined);
    const params = new URLSearchParams({
      date,
      service_id,
      exclude: String(editId),
      item_id: String(draft.items[0]?.id ?? 0),
    });

    api<Availability>('/availability?' + params)
      .then((data) => {
        if (active) setResult(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [date, service_id, editId, validDate, retry]);
  const sessions =
    result?.schedule?.filter(
      (slot) =>
        !slot.reason && result.choices.some((c) => c.start === slot.start && c.end === slot.end),
    ) ?? [];
  const remaining = result?.remaining ?? Math.max(0, ...sessions.map((slot) => slot.remaining));
  let issue = '';
  if (error) issue = 'Не вдалося перевірити наявність квитків.';
  else if (!result) issue = 'Перевіряємо наявність квитків…';
  else if (!result.choices.length || !remaining)
    issue = 'Вільних місць на цю дату немає. Оберіть іншу дату або подію.';
  else if (tickets > remaining) issue = 'Зменште кількість квитків або змініть дату.';
  useLayoutEffect(() => onTicketIssue(issue), [onTicketIssue, issue]);
  if (!validDate) return null;
  if (error)
    return (
      <div role="alert" className="field-message error-message">
        {error}{' '}
        <button
          className="link-button"
          onClick={() => {
            setError('');
            setRetry((n) => n + 1);
          }}
        >
          Повторити
        </button>
      </div>
    );
  if (!result || !result.choices.length || !remaining)
    return (
      <p role="status" className="hours-note">
        {issue}
      </p>
    );
  return (
    <div className="hours-note" role="status">
      {result.remaining !== undefined
        ? 'Доступно на день — ' + countLabel(remaining, 'tickets')
        : 'Вільні місця за сеансами — ' +
          sessions.map((t) => t.start + ' (' + t.remaining + ')').join(' · ')}
      {tickets > remaining && onReduce && (
        <div className="field-message error-message">
          <button className="link-button" onClick={() => onReduce(remaining)}>
            Обрати {countLabel(remaining, 'tickets')}
          </button>
        </div>
      )}
    </div>
  );
}

export default function VisitStep({
  draft,
  setDraft,
  flow,
  service,
  editId,
  onTicketIssue,
  paid = false,
}: Props) {
  const { services, settings } = useApp();
  const limit = service?.max_group_capacity ?? 0;
  const isSports = flow === 'bowling' || flow === 'billiards';
  const people = isSports ? draft.participants : draft.guests;
  const minimum = (service?.capacity_by_count?.findIndex((seats) => seats >= people) ?? -1) + 1;
  function ticketFields(d: Draft, tickets: number) {
    return {
      tickets,
      children: d.service_id === 'kids' ? tickets : 0,
      items: d.items.map((item, index) =>
        index === 0 ? { ...item, quantity: tickets, participants: tickets } : item,
      ),
    };
  }
  const setTickets = (tickets: number) => setDraft((d) => ({ ...d, ...ticketFields(d, tickets) }));
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const canChangeChildren = (children: number) => {
    if (flow !== 'party' || children >= draft.children) return true;
    const affected = draft.items.some(
      (i) =>
        ['kids', 'facepaint', ...programmeIds].includes(i.service_id) &&
        (i.participants ?? i.quantity) > children,
    );
    return (
      !affected ||
      window.confirm(
        children === 0
          ? 'Вибрані дитячі послуги буде прибрано. Продовжити?'
          : 'Кількість дітей у вибраних послугах буде зменшено. Продовжити?',
      )
    );
  };
  function partyItems(d: Draft, children: number) {
    if (flow !== 'party' || children === d.children) return d.items;
    if (children === 0)
      return d.items.filter((i) => !['kids', 'facepaint', ...programmeIds].includes(i.service_id));
    return d.items.map((i) => {
      if (i.service_id === 'facepaint') {
        const count = Math.min(children, i.quantity);
        return { ...i, quantity: count, participants: count };
      }
      if (i.service_id === 'kids') {
        const count = i.quantity === d.children ? children : Math.min(children, i.quantity);
        return { ...i, quantity: count, participants: count };
      }
      if (programmeIds.includes(i.service_id)) {
        const count = Math.min(children, i.participants ?? i.quantity);
        return { ...i, participants: count, quantity: i.kind === 'session' ? count : i.quantity };
      }
      return i;
    });
  }
  const updateGuests = (n: number) => {
    if (!canChangeChildren(Math.min(draft.children, n))) return;
    setDraft((d) => ({
      ...d,
      guests: n,
      participants: d.participants === d.guests ? n : Math.min(d.participants, n),
      children: Math.min(d.children, n),
      items: partyItems(d, Math.min(d.children, n)),
      ...(flow === 'tickets' &&
        ticketFields(
          d,
          d.service_id !== 'kids' && d.tickets === d.guests ? n : Math.min(d.tickets, n),
        )),
    }));
  };

  return (
    <div className="wizard-section">
      <DateField value={draft.date} onChange={(date) => set({ date })} />
      <p className="hours-note">
        Графік комплексу {settings.opens}–{settings.closes} · час за Києвом
      </p>
      {flow === 'cafe' && (
        <p className={draft.guests > limit ? 'field-message error-message' : 'hours-note'}>
          За сумісними столиками разом помістяться до {limit} гостей.
          {minimum > 0 && ' Потрібно щонайменше ' + countLabel(minimum, 'cafe') + '.'}
        </p>
      )}
      {flow === 'tickets' && (
        <div className="ticket-options">
          {services
            .filter((s) => ['daily', 'session'].includes(s.kind))
            .map((s) => (
              <button
                className={service?.id === s.id ? 'selected' : ''}
                key={s.id}
                disabled={paid && s.id !== service?.id}
                onClick={() => {
                  if (s.id === service?.id) return;
                  if (
                    draft.items.length > 1 &&
                    !window.confirm(
                      'Зміна основного квитка прибере додаткові сеанси з розкладу. Продовжити?',
                    )
                  )
                    return;
                  set({
                    service_id: s.id,
                    children: s.id === 'kids' ? draft.tickets : 0,
                    items: [],
                  });
                }}
                aria-pressed={service?.id === s.id}
              >
                <img src={s.image} alt="" />
                <div>
                  <strong>{s.name}</strong>
                  <span>{money(s.price)} / квиток</span>
                  <small>
                    {s.kind === 'daily'
                      ? 'Вхід до парку на день'
                      : `${s.duration} хв · сеанси за розкладом`}
                  </small>
                </div>
                <span className="option-check">{service?.id === s.id && <Check size={16} />}</span>
              </button>
            ))}
        </div>
      )}
      <div className="guest-field">
        <div>
          <h3>{flow === 'tickets' ? 'Скільки вас загалом?' : 'Скільки буде гостей?'}</h3>
          <p>
            {flow === 'party'
              ? 'Діти й дорослі разом. Кімната має вмістити всіх.'
              : flow === 'tickets'
                ? 'Відвідувачі разом із супроводом. Квитки обираються окремо.'
                : flow === 'cafe'
                  ? 'Підберемо місця для всіх. За потреби об’єднаємо сумісні столики.'
                  : limit
                    ? 'Гравців і глядачів разом. Одночасно грають до ' + limit + ' осіб.'
                    : 'Зараз немає доступних ресурсів для гри.'}
          </p>
        </div>
        <Quantity
          min={1}
          max={120}
          label="Гостей загалом"
          disabled={paid}
          value={draft.guests}
          onChange={updateGuests}
        />
      </div>
      {flow === 'party' && (
        <p className="hours-note">
          Найбільша кімната вміщує до{' '}
          {Math.max(
            0,
            ...services
              .filter((s) => s.category === 'rooms')
              .map((s) => s.max_group_capacity ?? s.capacity),
          )}{' '}
          гостей.
        </p>
      )}
      {flow === 'party' && (
        <div className="guest-field">
          <div>
            <h3>Скільки серед них дітей?</h3>
            <p>
              {countLabel(draft.guests - draft.children, 'adults')} ·{' '}
              {countLabel(draft.children, 'children')}
            </p>
          </div>
          <Quantity
            label="Кількість дітей"
            disabled={paid}
            max={draft.guests}
            value={draft.children}
            onChange={(children) => {
              if (!canChangeChildren(children)) return;
              setDraft((d) => ({
                ...d,
                children,
                items: partyItems(d, children),
              }));
            }}
          />
        </div>
      )}
      {isSports && (
        <>
          <div className="guest-field">
            <div>
              <h3>Скільки людей гратимуть?</h3>
              <p>
                {minimum > 0
                  ? 'Потрібно щонайменше ' +
                    countLabel(minimum, flow === 'bowling' ? 'lanes' : 'tables') +
                    '.'
                  : 'Одночасно можуть грати до ' + limit + ' осіб.'}
              </p>
            </div>
            <Quantity
              label="Учасників гри"
              disabled={paid}
              min={1}
              max={draft.guests}
              value={draft.participants}
              onChange={(participants) => set({ participants })}
            />
          </div>
          {draft.participants > limit && (
            <div role="alert" className="field-message error-message">
              Забагато гравців для одночасної гри.{' '}
              {!paid && limit > 0 && (
                <button className="link-button" onClick={() => set({ participants: limit })}>
                  Гратимуть {limit}, решта — глядачі
                </button>
              )}
            </div>
          )}
          <fieldset className="duration-field">
            <legend>На скільки часу?</legend>
            <div className="duration-options">
              {gameLengths.map((n) => (
                <button
                  key={n}
                  className={draft.duration === n ? 'selected' : ''}
                  aria-pressed={draft.duration === n}
                  disabled={paid && draft.duration !== n}
                  onClick={() => set({ duration: n })}
                >
                  {durationLabel(n)}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}
      {flow === 'tickets' && (
        <div className="guest-field">
          <div>
            <h3>
              {draft.service_id === 'kids'
                ? 'Скільки дитячих квитків?'
                : 'Скільки квитків на подію?'}
            </h3>
            <p>
              {draft.service_id === 'kids'
                ? 'Квитки потрібні дітям. Дорослий супровід рахується окремо в загальній компанії.'
                : 'Один квиток — одне місце на сеансі.'}
            </p>
          </div>
          <Quantity
            min={1}
            max={draft.guests}
            label="Кількість квитків"
            disabled={paid}
            value={draft.tickets}
            onChange={setTickets}
          />
        </div>
      )}
      {flow === 'tickets' && service && (
        <TicketCapacity
          key={draft.service_id + '|' + draft.date}
          draft={draft}
          editId={editId}
          onTicketIssue={onTicketIssue}
          onReduce={paid ? undefined : setTickets}
        />
      )}
      {flow === 'tickets' &&
        service?.kind === 'session' &&
        !paid &&
        services.some((s) => s.id === 'private-' + service.id) && (
          <p className="hours-note">
            Потрібен власний час і ведучий?{' '}
            <Link className="link-button" to={'/book/party?add=private-' + service.id}>
              Замовити програму в кімнаті
            </Link>
          </p>
        )}
      <div className="quiet-note">
        <ShieldCheck size={18} />
        <span>Бронювання без передоплати. Спочатку заявку підтверджує адміністратор.</span>
      </div>
    </div>
  );
}
