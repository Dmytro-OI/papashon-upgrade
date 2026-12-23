import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Clock3 } from 'lucide-react';
import { api, Item, Service, money } from '../lib';
import { Choice, clockAdd, minutes, durationLabel } from './model';

type Props = {
  room: Service;
  date: string;
  guests: number;
  editId: number;
  selected?: Item;
  paid?: boolean;
  onSelect: (items: Item[]) => void;
  onValidity: (valid: boolean) => void;
};
type Openings = { choices: Choice[]; hours: { opens: string; closes: string } };
export default function RoomPicker({
  room,
  date,
  guests,
  editId,
  selected,
  paid = false,
  onSelect,
  onValidity,
}: Props) {
  const [openings, setOpenings] = useState<Openings>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState('');
  const [original] = useState(selected?.service_id === room.id ? selected : undefined);
  const key = JSON.stringify([room.id, date, guests, editId, retry]);
  const [loadedKey, setLoadedKey] = useState('');
  const loading = key !== loadedKey;
  useEffect(() => {
    let active = true;
    setError('');
    setOpenings(undefined);
    setPending('');
    const query = new URLSearchParams({
      service_id: room.id,
      date,
      guests: String(guests),
      duration: '60',
      exclude: String(editId),
    });
    api<Openings>('/availability?' + query)
      .then((result) => {
        if (active) {
          setOpenings(result);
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
  }, [room.id, date, guests, editId, retry, key]);
  const slots = loading ? [] : (openings?.choices ?? []);
  const start = pending || selected?.start || '';
  const candidates = slots.filter((i) => i.start === start);
  const last = candidates
    .map((i) => i.latestEnd ?? i.end)
    .sort()
    .at(-1);
  const ends: string[] = [];
  if (start && last)
    for (let end = clockAdd(start, 60); end <= last; end = clockAdd(end, 30)) {
      if (!paid || minutes(end) - minutes(start) === original?.duration) ends.push(end);
    }
  const endChoice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pending && endChoice.current)
      endChoice.current.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [pending]);
  const valid =
    !loading &&
    !!selected &&
    selected.service_id === room.id &&
    selected.participants === guests &&
    ends.includes(selected.end ?? '') &&
    candidates.some((i) => i.resource_id === selected.resource_id && i.latestEnd! >= selected.end!);
  useLayoutEffect(() => onValidity(valid), [valid, onValidity]);
  const rate = original?.rate ?? original?.price ?? room.price;
  const base = original?.rate_duration || original?.duration || room.duration;
  const cost = (duration: number) => Math.round(((rate * duration) / base) * 100) / 100;
  function reserve(end: string) {
    const pick =
      candidates.find((i) => i.resource_id === selected?.resource_id && i.latestEnd! >= end) ??
      candidates.find((i) => i.latestEnd! >= end);
    if (!pick) return;
    const duration = minutes(end) - minutes(start);
    setPending('');
    onSelect([
      {
        ...pick,
        id: original?.id,
        service_id: room.id,
        kind: room.kind,
        name: original?.name ?? room.name,
        group_key: room.id,
        start,
        end,
        duration,
        participants: guests,
        quantity: 1,
        rate,
        rate_duration: base,
        price: cost(duration),
      },
    ]);
  }
  return (
    <section className="room-time resource-picker">
      <div className="picker-caption">
        <h3>
          <Clock3 size={18} />
          Початок свята
        </h3>
        <span>Від 1 год · {money(cost(60))} за годину</span>
      </div>
      {error ? (
        <div role="alert" className="field-message">
          {error}
          <button className="link-button" onClick={() => setRetry((n) => n + 1)}>
            Повторити
          </button>
        </div>
      ) : loading || !openings ? (
        <p role="status">Перевіряємо кімнату…</p>
      ) : (
        <>
          <p className="hours-note">
            Графік кімнати {openings.hours.opens}–{openings.hours.closes} · крок 30 хв
          </p>
          {!slots.length ? (
            <p className="field-message">Вільної години немає. Спробуйте іншу кімнату або дату.</p>
          ) : (
            <div className="slot-grid" role="group" aria-label="Початок свята">
              {[
                ...new Set(
                  slots
                    .filter(
                      (i) =>
                        !paid ||
                        (original &&
                          minutes(i.latestEnd ?? i.end) - minutes(i.start) >=
                            (original.duration ?? 0)),
                    )
                    .map((i) => i.start),
                ),
              ].map((t) => (
                <button
                  key={t}
                  className={t === start ? 'selected' : ''}
                  aria-pressed={t === start}
                  onClick={() => {
                    if (start !== t || !valid) {
                      setPending(t);
                      onSelect([]);
                    }
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          {start && !ends.length && paid && (
            <p className="field-message">
              На цей час кімната недоступна на всю тривалість вашого замовлення.
            </p>
          )}
          {ends.length > 0 && (
            <div className="end-choice" ref={endChoice}>
              <label>
                Кінець свята
                <select
                  aria-label="Кінець свята"
                  value={valid ? selected?.end : ''}
                  onChange={(e) => reserve(e.target.value)}
                >
                  <option disabled value="">
                    Оберіть час завершення
                  </option>
                  {ends.map((t) => {
                    const n = minutes(t) - minutes(start);
                    return (
                      <option key={t} value={t}>
                        {t} · {durationLabel(n)} · {money(cost(n))}
                      </option>
                    );
                  })}
                </select>
              </label>
              <p>
                Початок о {start}. Кімната вільна до {last}.
              </p>
            </div>
          )}
          {selected && !valid && (
            <p role="alert" className="field-message">
              Умови змінилися. Виберіть доступний час завершення.
            </p>
          )}
          {valid && (
            <div className="selection-confirmation">
              <Check size={18} />
              <strong>
                {start}–{selected?.end} · {durationLabel(selected?.duration ?? 0)} ·{' '}
                {money(selected?.price ?? 0)}
              </strong>
            </div>
          )}
        </>
      )}
    </section>
  );
}
