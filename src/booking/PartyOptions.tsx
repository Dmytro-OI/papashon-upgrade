import { useApp } from '../context';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, money, type Item, type Service } from '../lib';
import {
  type Draft,
  type Choice,
  privateIds,
  programmeIds,
  overlapsProgramme,
  countFreeTime,
} from './model';
import { Ticket, PartyPopper, Check, Pencil, Trash2, Plus } from 'lucide-react';
import Meals, { CelebrationExtras, Quantity } from './Meals';
import ResourcePicker from './ResourcePicker';

type Props = {
  draft: Draft;
  editId: number;
  primary: Item[];
  initialProgramme?: string;
  onEditing: (active: boolean) => void;
  replaceGroup: (ids: string[], items: Item[]) => void;
  setItems: (items: Item[]) => void;
  paid?: boolean;
};

type Editor = {
  mode: 'private' | 'public';
  original?: Item;
  selection?: Item;
  serviceId?: string;
  count: number;
};

type Schedule = {
  choices: Choice[];
  schedule: { start: string; end: string; remaining: number; reason: string }[];
};

export function SessionOptions({
  date,
  editId,
  children,
  room,
  busy,
  selected,
  original,
  onSelect,
  setValid,
  paid = false,
}: {
  date: string;
  editId: number;
  children: number;
  room: Item;
  busy: Item[];
  selected?: Item;
  original?: Item;
  onSelect: (i: Item) => void;
  setValid: (valid: boolean) => void;
  paid?: boolean;
}) {
  const { services } = useApp();
  const [schedule, setSchedule] = useState<Record<string, Schedule>>({});
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([date, children, editId, original?.id, retry]);
  const [loadedKey, setLoadedKey] = useState('');
  useEffect(() => {
    let active = true;
    setSchedule({});
    setError('');
    Promise.all(
      services
        .filter((s) => s.kind === 'session')
        .map(async (s) => {
          const params = new URLSearchParams({
            service_id: s.id,
            date,
            guests: String(children),
            quantity: String(children),
            exclude: String(editId),
            item_id: String(original?.service_id === s.id ? (original.id ?? 0) : 0),
          });
          return [s.id, await api<Schedule>('/availability?' + params)] as const;
        }),
    )
      .then((entries) => {
        if (active) {
          setSchedule(Object.fromEntries(entries));
          setLoadedKey(key);
        }
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setLoadedKey(key);
        }
      });
    return () => {
      active = false;
    };
  }, [date, children, services, editId, original, retry, key]);
  const matching = (c: Choice) =>
    selected?.session_id === c.session_id &&
    selected?.start === c.start &&
    selected.end === c.end &&
    selected.quantity === children;
  const valid =
    loadedKey === key &&
    !!selected &&
    !!schedule[selected.service_id]?.choices.some(
      (c) =>
        matching(c) &&
        c.start >= room.start &&
        c.end <= (room.end ?? '') &&
        !overlapsProgramme(c, busy),
    );
  useLayoutEffect(() => setValid(valid), [valid, setValid]);
  if (error)
    return (
      <p role="alert">
        {error}{' '}
        <button className="link-button" onClick={() => setRetry((n) => n + 1)}>
          Повторити
        </button>
      </p>
    );
  return (
    <>
      {services
        .filter((s) => s.kind === 'session' && (!paid || s.id === original?.service_id))
        .map((s) => {
          const result = loadedKey === key ? schedule[s.id] : undefined;
          const previous = original?.service_id === s.id ? original : undefined;
          const rate = previous?.price ?? s.price;
          return (
            <div className="event-row" key={s.id}>
              <div className="event-header">
                <strong>{s.name}</strong>
                <b>{money(rate * children)}</b>
              </div>
              <p>
                {previous?.duration ?? s.duration} хв · {money(rate)} × {children} · за розкладом
                комплексу
              </p>
              {!result ? (
                <p role="status">Перевіряємо сеанси…</p>
              ) : !result.schedule.length ? (
                <p className="hours-note">На цю дату сеансів немає.</p>
              ) : (
                <div className="event-times">
                  {result.schedule.map((t) => {
                    const c = result.choices.find((i) => i.start === t.start && i.end === t.end);
                    const reason =
                      t.start < room.start || t.end > (room.end ?? '')
                        ? ['kids', 'tickets'].includes(room.service_id)
                          ? 'Поза часом візиту'
                          : 'Поза часом свята'
                        : overlapsProgramme(t, busy)
                          ? 'Уже є розвага'
                          : t.reason || (!c ? 'Недоступно' : '');
                    const active = !!c && valid && matching(c);
                    return (
                      <button
                        key={t.start}
                        disabled={!!reason}
                        aria-pressed={active}
                        aria-label={s.name + ' ' + t.start}
                        onClick={() => {
                          if (c)
                            onSelect({
                              ...c,
                              id: previous?.id,
                              kind: s.kind,
                              name: s.name,
                              quantity: children,
                              participants: children,
                              price: rate,
                              group_key: s.id,
                            });
                        }}
                      >
                        <strong>
                          {t.start}–{t.end}
                        </strong>
                        <small>
                          {active
                            ? 'Обрано'
                            : reason === 'Недостатньо місць'
                              ? 'Залишилося місць — ' + t.remaining
                              : reason || 'Вільних місць — ' + t.remaining}
                        </small>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
    </>
  );
}

export default function PartyOptions({
  draft,
  editId,
  primary,
  initialProgramme,
  onEditing,
  replaceGroup,
  setItems,
  paid = false,
}: Props) {
  const { services, settings } = useApp();
  const room = primary[0];
  const park = services.find((s) => s.id === 'kids');
  const parkTicket = draft.items.find((i) => i.service_id === 'kids');
  const [parkRemaining, setParkRemaining] = useState<number>();
  const [parkError, setParkError] = useState(false);
  const [parkRetry, setParkRetry] = useState(0);
  useEffect(() => {
    if (!park || !draft.children) return;
    let live = true;
    setParkRemaining(undefined);
    setParkError(false);
    api<{ remaining: number }>(
      '/availability?' +
        new URLSearchParams({ service_id: 'kids', date: draft.date, exclude: String(editId) }),
    )
      .then((result) => {
        if (live) setParkRemaining(result.remaining);
      })
      .catch(() => {
        if (live) setParkError(true);
      });
    return () => {
      live = false;
    };
  }, [park, draft.date, draft.children, editId, parkRetry]);

  const parkLimit = Math.min(draft.children, parkRemaining ?? 0);
  const setParkCount = (quantity: number) => {
    if (parkTicket) replaceGroup(['kids'], [{ ...parkTicket, quantity, participants: quantity }]);
  };
  const events = draft.items
    .filter((i) => programmeIds.includes(i.service_id))
    .sort((a, b) => a.start.localeCompare(b.start));
  const privateOptions = privateIds.flatMap((id) => services.filter((s) => s.id === id));
  const canInvite = privateOptions.length > 0;
  const canVisit = services.some((s) => s.kind === 'session');
  const [editor, setEditor] = useState<Editor | null>(() =>
    draft.children &&
    initialProgramme &&
    privateOptions.some((s) => s.id === initialProgramme) &&
    !events.some((i) => i.service_id === initialProgramme)
      ? { mode: 'private', serviceId: initialProgramme, count: draft.children }
      : null,
  );
  const [valid, setValid] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const editorPanel = useRef<HTMLDivElement>(null);
  const editing = !!editor;
  useLayoutEffect(() => onEditing(editing), [editing, onEditing]);
  const original = editor?.original;
  const busy = events.filter((i) => i !== original);
  const current = privateOptions.find((s) => s.id === editor?.serviceId);
  const selected = editor?.selection;
  const children = editor?.count ?? draft.children;
  const availableMinutes = countFreeTime(room, busy);
  const focusAfterChange = (target: 'editor' | 'plan') =>
    requestAnimationFrame(() => {
      const element = target === 'editor' ? editorPanel.current : heading.current;
      element?.focus({ preventScroll: true });
      element?.scrollIntoView({ block: 'nearest' });
    });
  function startEdit(mode: Editor['mode'], item?: Item) {
    setValid(false);
    setEditor({
      mode,
      original: item,
      selection: item,
      serviceId: item?.service_id,
      count: item?.participants ?? item?.quantity ?? draft.children,
    });
    focusAfterChange('editor');
  }
  function close() {
    setEditor(null);
    setValid(false);
    focusAfterChange('plan');
  }
  function save() {
    if (!valid || !selected) return;
    setItems(
      original
        ? draft.items.map((i) => (i === original ? selected : i))
        : [...draft.items, selected],
    );
    close();
  }
  function selectService(s: Service) {
    if (!editor || editor.serviceId === s.id) return;
    setValid(false);
    const previous = original?.service_id === s.id ? original : undefined;
    setEditor({
      ...editor,
      serviceId: s.id,
      selection: previous ? { ...previous, participants: children } : undefined,
    });
  }
  return (
    <>
      <section className="programme-section">
        <h2 ref={heading} tabIndex={-1}>
          Розклад свята
        </h2>
        <p>
          Кімната ваша з {room?.start} до {room?.end}. Додайте кілька розваг на різний час або
          святкуйте самостійно.
        </p>
        {!!events.length && (
          <ol className="party-agenda" aria-label="Обрані розваги">
            {events.map((item) => {
              const outside = item.start < room.start || (item.end ?? '') > (room.end ?? '');
              const isSession = item.kind === 'session';
              const name = item.name + ' о ' + item.start;
              return (
                <li
                  key={item.start + item.service_id}
                  className={original === item ? 'is-editing' : ''}
                >
                  <strong className="agenda-time">
                    {item.start}–{item.end}
                  </strong>
                  <div className="agenda-details">
                    <strong>{item.name}</strong>
                    <small>
                      {isSession ? 'З іншими гостями' : 'У вашій кімнаті'}
                      {item.resource_name ? ' · ' + item.resource_name : ''} · Дітей —{' '}
                      {item.participants ?? item.quantity}
                    </small>
                    {outside && (
                      <small role="alert">
                        Поза часом оренди. Змініть час або приберіть розвагу.
                      </small>
                    )}
                  </div>
                  <b>{money((item.price ?? 0) * item.quantity)}</b>
                  <div className="agenda-actions">
                    <button
                      className="icon-btn"
                      disabled={editing}
                      aria-label={'Змінити ' + name}
                      title="Змінити"
                      onClick={() => startEdit(isSession ? 'public' : 'private', item)}
                    >
                      <Pencil size={17} />
                    </button>
                    <button
                      className="icon-btn"
                      disabled={paid || editing}
                      aria-label={'Прибрати ' + name}
                      title="Прибрати"
                      onClick={() => setItems(draft.items.filter((i) => i !== item))}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {!draft.children ? (
          <p className="hours-note">Щоб додати розваги, вкажіть дітей на першому кроці.</p>
        ) : editor ? (
          <div className="event-editor" ref={editorPanel} tabIndex={-1}>
            <div className="editor-heading">
              <h3>{editor.mode === 'private' ? 'У вашій кімнаті' : 'З іншими гостями'}</h3>
              <button className="link-button" onClick={close}>
                Скасувати
              </button>
            </div>
            <div className="guest-field">
              <div>
                <h3>Скільки дітей візьмуть участь?</h3>
                <p>
                  {editor.mode === 'private'
                    ? 'Ведучий прийде до вас у вибраний час. Ціна за всю групу.'
                    : 'Діти підуть на сеанс разом з іншими відвідувачами. На кожну дитину потрібен квиток.'}
                </p>
              </div>
              <Quantity
                min={1}
                max={draft.children}
                label="Дітей у програмі"
                disabled={paid}
                value={children}
                onChange={(n) => {
                  if (n === children) return;
                  setValid(false);
                  setEditor({
                    ...editor,
                    count: n,
                    selection: selected
                      ? { ...selected, participants: n, quantity: editor.mode === 'public' ? n : 1 }
                      : undefined,
                  });
                }}
              />
            </div>
            {editor.mode === 'private' ? (
              <>
                <div className="private-list" role="group" aria-label="Програма в кімнаті">
                  {privateOptions.map((s) => {
                    const duration =
                      original?.service_id === s.id
                        ? (original.duration ?? s.duration)
                        : s.duration;
                    const limit = s.max_group_capacity ?? s.capacity;
                    const issue = !limit
                      ? 'Немає ведучих'
                      : availableMinutes < duration
                        ? 'Замало часу в кімнаті'
                        : limit < children
                          ? 'Зменште кількість учасників'
                          : '';
                    return (
                      <button
                        key={s.id}
                        aria-label={s.name}
                        aria-pressed={s.id === editor.serviceId}
                        disabled={!!issue || (paid && s.id !== editor.original?.service_id)}
                        onClick={() => {
                          selectService(s);
                        }}
                      >
                        <img src={s.image} alt="" />
                        <span>
                          <strong>{s.name}</strong>
                          <small>
                            {duration} хв · до {limit} дітей
                          </small>
                          {issue && <small className="format-error">{issue}</small>}
                        </span>
                        <b>
                          {money(
                            original?.service_id === s.id ? (original.price ?? s.price) : s.price,
                          )}
                        </b>
                        <span className="format-check">
                          {s.id === editor.serviceId && <Check size={14} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {current && (
                  <ResourcePicker
                    key={current.id}
                    service={current}
                    date={draft.date}
                    participants={children}
                    excludeId={editId}
                    selected={selected?.service_id === current.id ? [selected] : []}
                    window={room?.end ? { start: room.start, end: room.end } : undefined}
                    busyTimes={busy}
                    onSelect={(items) => setEditor({ ...editor, selection: items[0] })}
                    onValidity={setValid}
                    compact
                    paid={paid}
                  />
                )}
              </>
            ) : (
              <SessionOptions
                date={draft.date}
                editId={editId}
                children={children}
                room={room}
                busy={busy}
                selected={selected}
                original={original}
                onSelect={(item) => setEditor({ ...editor, selection: item })}
                setValid={setValid}
                paid={paid}
              />
            )}
            <div className="event-controls">
              <button className="outline-button" onClick={close}>
                Скасувати
              </button>
              <button className="button" disabled={!selected || !valid} onClick={save}>
                {original ? <Check size={18} /> : <Plus size={18} />}
                {original ? 'Зберегти зміни' : 'Додати до розкладу'}
              </button>
            </div>
          </div>
        ) : paid ? null : services.some(
            (s) => programmeIds.includes(s.id) && s.duration <= availableMinutes,
          ) ? (
          <div className="format-switch" role="group" aria-label="Додати розвагу">
            {canInvite && (
              <button onClick={() => startEdit('private')}>
                <PartyPopper size={23} />
                <strong>Запросити ведучого в кімнату</strong>
                <small>
                  Аніматор, шоу або майстер-клас тільки для вашої компанії. Ви обираєте час і
                  платите за всю групу.
                </small>
              </button>
            )}
            {canVisit && (
              <button onClick={() => startEdit('public')}>
                <Ticket size={23} />
                <strong>Піти на спільний сеанс</strong>
                <small>
                  Діти йдуть на шоу чи майстер-клас з іншими гостями за розкладом комплексу. Квиток
                  на кожну дитину.
                </small>
              </button>
            )}
          </div>
        ) : (
          <p className="hours-note">
            {canInvite || canVisit
              ? 'Ще одна розвага не вміститься. Змініть розклад або подовжте оренду кімнати.'
              : 'Зараз немає доступних розваг.'}
          </p>
        )}
      </section>
      {park && !!draft.children && (!paid || parkTicket) && (
        <div className="park-addon">
          <div>
            <h3>Додати вхід до дитячого парку?</h3>
            <p>
              {money(parkTicket?.price ?? park.price)} за дитину · з {room?.start} до{' '}
              {settings.closes}
              {parkRemaining !== undefined && ' · вільних місць — ' + parkRemaining}
            </p>
            {parkError ? (
              <p role="alert">
                Не вдалося перевірити квитки.{' '}
                <button className="link-button" onClick={() => setParkRetry((n) => n + 1)}>
                  Повторити
                </button>
              </p>
            ) : parkRemaining === undefined ? (
              <p role="status">Перевіряємо кількість місць…</p>
            ) : parkTicket && parkTicket.quantity > parkLimit ? (
              <p className="field-message" role="alert">
                На цю дату бракує місць.{' '}
                {parkLimit > 0 && !paid ? (
                  <button className="link-button" onClick={() => setParkCount(parkLimit)}>
                    Зменшити кількість до {parkLimit}
                  </button>
                ) : (
                  'Змініть дату або приберіть квитки.'
                )}
              </p>
            ) : parkTicket ? (
              <Quantity
                min={1}
                max={parkLimit}
                label="Квитків до парку"
                disabled={paid}
                value={parkTicket.quantity}
                onChange={setParkCount}
              />
            ) : null}
          </div>
          <button
            className={parkTicket ? 'outline-button' : 'button secondary'}
            disabled={paid || (!parkLimit && !parkTicket)}
            onClick={() =>
              replaceGroup(
                ['kids'],
                parkTicket
                  ? []
                  : [
                      {
                        service_id: 'kids',
                        kind: 'daily',
                        name: park.name,
                        quantity: parkLimit,
                        participants: parkLimit,
                        start: room.start,
                        end: settings.closes,
                        price: park.price,
                        group_key: park.id,
                      },
                    ],
              )
            }
          >
            {parkTicket
              ? 'Прибрати квитки'
              : parkRemaining === 0
                ? 'Немає квитків'
                : 'Додати квитки'}
          </button>
        </div>
      )}
      <Meals
        services={services}
        items={draft.items}
        places={primary}
        onChange={setItems}
        paid={paid}
      />
      <CelebrationExtras
        services={services}
        items={draft.items}
        children={draft.children}
        paid={paid}
        onChange={setItems}
      />
    </>
  );
}
