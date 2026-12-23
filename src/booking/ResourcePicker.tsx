import { useEffect, useLayoutEffect, useState } from 'react';
import { Check, Clock3, Info, ChevronDown, RefreshCw } from 'lucide-react';
import { countLabel, api, Item, Service, money, today, kyivTime } from '../lib';
import { Choice, privateIds, overlapsProgramme, minutes, durationLabel } from './model';
import { useApp } from '../context';

type Props = {
  service: Service;
  date: string;
  participants: number;
  quantity?: number;
  duration?: number;
  excludeId?: number;
  selected: Item[];
  onSelect: (items: Item[]) => void;
  onValidity?: (value: boolean) => void;
  window?: { start: string; end: string };
  compact?: boolean;
  busyTimes?: Item[];
  paid?: boolean;
};
export default function ResourcePicker({
  service: s,
  date,
  participants,
  quantity = 1,
  duration,
  excludeId = 0,
  selected,
  onSelect,
  onValidity,
  window: timeWindow,
  busyTimes = [],
  compact = false,
  paid = false,
}: Props) {
  const [history, setHistory] = useState<Item[]>(selected);
  const isHost = privateIds.includes(s.id);
  const itemId =
    isHost || s.kind === 'session' || s.kind === 'daily'
      ? (selected[0]?.id ?? history[0]?.id ?? 0)
      : undefined;
  const isMulti = ['bowling', 'billiards', 'table'].includes(s.id);
  const max = Math.max(
    1,
    Math.min(50, (s.id === 'table' ? s.max_resource_count : s.resource_count) || 1),
  );
  const minimum = s.capacity_by_count?.findIndex((limit) => limit >= participants);
  const recommended =
    minimum === undefined
      ? Math.ceil(participants / Math.max(1, s.capacity))
      : minimum < 0
        ? max
        : minimum + 1;
  const [count, setCount] = useState(Math.min(max, Math.max(recommended, selected.length)));
  const [schedule, setSchedule] = useState<
    { start: string; end: string; remaining: number; reason: string }[]
  >([]);
  const [remaining, setRemaining] = useState<number>();
  const [hours, setHours] = useState<{ opens: string; closes: string }>();
  const [choices, setChoices] = useState<Choice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    setCount(
      paid && selected.length
        ? selected.length
        : Math.min(max, Math.max(recommended, selected.length)),
    );
  }, [recommended, s.id, max, paid]);
  const { settings } = useApp();
  const [tableDuration, setTableDuration] = useState(selected[0]?.duration ?? s.duration);
  const opens = Math.max(
    minutes(hours?.opens ?? settings.opens),
    minutes(timeWindow?.start ?? settings.opens),
    date === today() ? (Math.floor(minutes(kyivTime()) / 30) + 1) * 30 : 0,
  );
  const closes = Math.min(
    minutes(hours?.closes ?? settings.closes),
    minutes(timeWindow?.end ?? settings.closes),
  );
  const tableWindow = Math.max(0, closes - opens);
  const actualDuration =
    s.id === 'table'
      ? paid
        ? tableDuration
        : Math.min(tableDuration, Math.max(30, tableWindow))
      : (duration ??
        (excludeId
          ? [...selected, ...history].find((i) => i.service_id === s.id)?.duration
          : undefined) ??
        s.duration);
  const requestKey = JSON.stringify([
    s.id,
    date,
    participants,
    quantity,
    actualDuration,
    count,
    isMulti,
    excludeId,
    itemId,
    retry,
  ]);
  const [loadedKey, setLoadedKey] = useState('');
  const loadingResult = loading || loadedKey !== requestKey;
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    api<{
      choices: Choice[];
      schedule?: typeof schedule;
      remaining?: number;
      hours: { opens: string; closes: string };
    }>(
      '/availability?' +
        new URLSearchParams({
          service_id: s.id,
          date,
          guests: String(participants),
          quantity: String(quantity),
          resource_count: String(isMulti ? count : 1),
          duration: String(actualDuration),
          exclude: String(excludeId),
          ...(itemId === undefined ? {} : { item_id: String(itemId) }),
        }),
    )
      .then((r) => {
        if (alive) {
          setHours(r.hours);
          setRemaining(r.remaining);
          setSchedule(r.schedule ?? []);
          setChoices(r.choices);
        }
      })
      .catch((e) => {
        if (alive) {
          setError(e.message);
          setChoices([]);
        }
      })
      .finally(() => {
        if (alive) {
          setLoading(false);
          setLoadedKey(requestKey);
        }
      });
    return () => {
      alive = false;
    };
  }, [
    s.id,
    date,
    participants,
    quantity,
    actualDuration,
    count,
    isMulti,
    excludeId,
    itemId,
    retry,
    requestKey,
  ]);
  const inWindow = choices.filter(
    (c) => !timeWindow || (c.start >= timeWindow.start && c.end <= timeWindow.end),
  );
  const options = inWindow.filter((c) => !overlapsProgramme(c, busyTimes));
  const allTimes = [...new Set(options.map((c) => c.start))];
  const selectedTime = selected[0]?.start ?? '';
  const signature = (items: Item[]) =>
    items
      .map((i) => i.resource_id ?? i.session_id ?? i.service_id)
      .sort()
      .join(',');
  const chosen = options.find(
    (c) =>
      c.start === selectedTime &&
      signature(c.resources ?? [c]) === signature(selected) &&
      selected.every(
        (i) =>
          (i.duration ?? actualDuration) === actualDuration &&
          i.end === c.end &&
          (i.participants ?? (s.kind === 'resource' ? participants : quantity)) ===
            (s.kind === 'resource' ? participants : quantity) &&
          (s.kind === 'resource' || i.quantity === quantity),
      ) &&
      (isMulti ? selected.length === count : true),
  );
  const valid = !!chosen && !loadingResult && !error;
  useLayoutEffect(() => {
    onValidity?.(valid);
  }, [valid, onValidity]);
  const select = (c: Choice) => {
    const source = [
      ...selected,
      ...history.filter((old) => old.id && !selected.some((row) => row.id === old.id)),
    ].filter((i) => i.service_id === s.id);
    const chosenRows = c.resources ?? [c];
    const sameResource = (a: Item, b: Item) =>
      (a.resource_id ?? null) === (b.resource_id ?? null) &&
      (a.session_id ?? null) === (b.session_id ?? null);
    const moved = source.filter((i) => !chosenRows.some((r) => sameResource(i, r)));
    const items = chosenRows.map((r) => {
      const previous = source.find((i) => sameResource(i, r)) ?? moved.shift();
      const rate = previous?.rate ?? previous?.price ?? s.price;
      const rateDuration = previous?.rate_duration ?? previous?.duration ?? s.duration;
      return {
        ...r,
        id: previous?.id,
        service_id: s.id,
        participants: s.kind === 'resource' ? participants : quantity,
        quantity: s.kind === 'resource' ? 1 : quantity,
        duration: actualDuration,
        group_key: s.id,
        name: previous?.name ?? s.name,
        kind: s.kind,
        price: isMulti
          ? Math.round(((rate * actualDuration) / rateDuration) * 100) / 100
          : (previous?.price ?? s.price),
        rate,
        rate_duration: rateDuration,
      };
    });
    setHistory([
      ...items,
      ...source.filter((old) => old.id && !items.some((row) => row.id === old.id)),
    ]);
    onSelect(items);
  };
  const price = valid
    ? selected.reduce((sum, i) => sum + (i.price ?? s.price) * i.quantity, 0)
    : (Math.round(s.price * (isMulti ? actualDuration / s.duration : 1) * 100) / 100) *
      (isMulti ? count : quantity);
  return (
    <section
      className={'resource-picker ' + (compact ? 'compact' : '')}
      aria-label={'Вибір часу: ' + s.name}
    >
      {isMulti && (
        <div className="resource-count-row">
          <div>
            <h3>
              {s.id === 'bowling'
                ? 'Скільки доріжок?'
                : s.id === 'billiards'
                  ? 'Скільки столів?'
                  : 'Скільки столиків?'}
            </h3>
            <p>
              {s.id === 'table'
                ? 'Для вашої компанії підберемо столики, які можна об’єднати.'
                : `Гравців — ${participants}. Мінімальна кількість ${s.id === 'bowling' ? 'доріжок' : 'столів'} — ${recommended}.`}
            </p>
          </div>
          <div className="segmented" role="group" aria-label="Кількість ресурсів">
            {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                disabled={
                  (paid && n !== count) ||
                  n < recommended ||
                  (s.capacity_by_count?.[n - 1] ?? Infinity) < participants
                }
                className={n === count ? 'selected' : ''}
                aria-pressed={n === count}
                onClick={() => {
                  if (n !== count) {
                    setCount(n);
                    setManual(false);
                    onSelect([]);
                  }
                }}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
      {s.id === 'table' && (tableWindow >= 30 || paid) && (
        <label>
          Тривалість бронювання столика
          <select
            value={actualDuration}
            disabled={paid}
            onChange={(event) => {
              setTableDuration(Number(event.target.value));
              setManual(false);
              onSelect([]);
            }}
          >
            {Array.from(
              { length: Math.floor(Math.max(tableWindow, paid ? actualDuration : 0) / 30) },
              (_, index) => {
                const value = (index + 1) * 30;
                return (
                  <option key={value} value={value}>
                    {durationLabel(value)}
                  </option>
                );
              },
            )}
          </select>
        </label>
      )}
      {s.id === 'table' &&
        s.max_group_capacity !== undefined &&
        participants > s.max_group_capacity && (
          <div className="field-message">
            <Info size={16} />У кафе є сумісні комплекти максимум на {s.max_group_capacity} гостей.
            Для більшої компанії оберіть тематичну кімнату або зверніться до адміністратора.
          </div>
        )}
      {isMulti && participants > (s.max_group_capacity ?? Infinity) && s.id !== 'table' && (
        <p className="field-message">
          Одночасно можуть грати до {s.max_group_capacity} осіб. Зменште кількість гравців.
        </p>
      )}
      <div className="picker-caption">
        <h3>
          <Clock3 size={18} />
          {s.kind === 'daily'
            ? 'О котрій плануєте прийти?'
            : s.kind === 'session'
              ? 'Оберіть сеанс'
              : isHost
                ? 'Коли запросити ведучого?'
                : 'Оберіть час початку'}
        </h3>
        <span>
          {s.kind === 'daily'
            ? 'До закриття · ' + money(price)
            : `${actualDuration} хв · ${price === 0 ? 'бронювання безкоштовне' : money(price)}`}
        </span>
      </div>
      {isHost && (
        <p className="hours-note">
          Оберіть початок із кроком 30 хв. Показуємо час, коли вільні і ваша група, і ведучий.
        </p>
      )}
      {hours && !loadingResult && !isHost && (
        <p className="hours-note">
          Графік {hours.opens}–{hours.closes}
          {timeWindow && ' · доступний проміжок ' + timeWindow.start + '–' + timeWindow.end}
        </p>
      )}
      {!loadingResult && !error && remaining !== undefined && (
        <p className="hours-note">На цю дату залишилося квитків до парку — {remaining}.</p>
      )}
      {loadingResult ? (
        <div className="picker-loading" role="status">
          <RefreshCw size={18} />
          Шукаємо вільний час…
        </div>
      ) : error ? (
        <div className="field-message error-message" role="alert">
          {error}
          <button className="link-button" onClick={() => setRetry((n) => n + 1)}>
            Спробувати ще
          </button>
        </div>
      ) : s.kind === 'session' && schedule.length ? (
        <div className="slot-grid event-times">
          {schedule.map((t) => {
            const c = options.find((x) => x.start === t.start);
            const active = valid && selectedTime === t.start;
            return (
              <button
                key={t.start}
                aria-label={t.start}
                aria-pressed={active}
                disabled={!c}
                onClick={() => {
                  if (c) select(c);
                }}
              >
                <strong>
                  {t.start}–{t.end}
                </strong>
                <small>
                  {overlapsProgramme(t, busyTimes)
                    ? 'Уже є сеанс'
                    : t.reason || 'Вільних місць — ' + t.remaining}
                </small>
              </button>
            );
          })}
        </div>
      ) : !allTimes.length ? (
        <div className="availability-empty">
          <h4>На ці умови немає вільних місць</h4>
          <p>
            {remaining !== undefined && remaining < quantity
              ? 'Виберіть іншу дату або зменште кількість квитків.'
              : s.id === 'table' && tableWindow < 30
                ? 'До закриття кафе немає вільних пів години. Змініть час візиту.'
                : isHost && inWindow.length
                  ? 'Усі доступні години збігаються з іншими розвагами. Перенесіть одну з них або подовжте оренду кімнати.'
                  : isHost
                    ? 'На цей час немає вільного ведучого для вашої групи. Оберіть іншу програму або змініть час кімнати.'
                    : timeWindow
                      ? s.id === 'table'
                        ? 'Після гри немає вільного столика на цей час. Скоротіть тривалість або змініть час гри.'
                        : ['bowling', 'billiards'].includes(s.id)
                          ? 'Після основної гри немає вільного проміжку. Змініть її час або продовжте без другої гри.'
                          : 'Програма має вміститися в час вашої кімнати. Спробуйте іншу програму або час кімнати.'
                      : 'Спробуйте іншу дату, кількість ресурсів або тривалість. Ваші інші побажання залишаться збережені.'}
          </p>
        </div>
      ) : (
        <div className="slot-grid" role="group" aria-label="Доступні години">
          {allTimes.map((time) => (
            <button
              key={time}
              className={valid && selectedTime === time ? 'selected' : ''}
              aria-pressed={valid && selectedTime === time}
              onClick={() => {
                if (loadingResult) return;
                select(
                  options.find(
                    (c) =>
                      c.start === time && signature(c.resources ?? [c]) === signature(selected),
                  ) ?? options.find((c) => c.start === time)!,
                );
                setManual(false);
              }}
            >
              {time}
              {valid && selectedTime === time && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
      {selected.length > 0 && !valid && !loadingResult && (
        <p className="field-message">
          <Info size={16} />
          Перевірте час після зміни дати, тривалості або кількості гостей. Попередній вибір{' '}
          {selectedTime} ще не підтверджений.
        </p>
      )}
      {valid && chosen && (
        <div className={'selection-confirmation' + (isHost ? ' host-confirmation' : '')}>
          <Check size={18} />
          <div>
            <strong>
              {chosen.start}–{chosen.end}
            </strong>
            <span>
              {(chosen.resources ?? [chosen])
                .map((i) => i.resource_name)
                .filter(Boolean)
                .join(', ') || s.name}
              {s.kind !== 'resource' ? ` · ${countLabel(quantity, 'tickets')}` : ''}
            </span>
          </div>
          {(isMulti || isHost) && options.filter((c) => c.start === selectedTime).length > 1 && (
            <button
              className="link-button"
              aria-expanded={manual}
              onClick={() => setManual(!manual)}
            >
              {isHost ? 'Змінити ведучого' : s.id === 'bowling' ? 'Інші доріжки' : 'Інші столи'}
              <ChevronDown size={14} />
            </button>
          )}
        </div>
      )}
      {manual && valid && (
        <div
          className="resource-alternatives"
          role="group"
          aria-label={isHost ? 'Вільні ведучі' : 'Конкретні ресурси'}
        >
          {options
            .filter((c) => c.start === selectedTime)
            .map((c, i) => (
              <button
                key={i}
                aria-pressed={signature(c.resources ?? [c]) === signature(selected)}
                className={signature(c.resources ?? [c]) === signature(selected) ? 'selected' : ''}
                onClick={() => select(c)}
              >
                {c.resource_name}
                <Check size={14} />
              </button>
            ))}
        </div>
      )}
    </section>
  );
}
