import { useEffect, useState } from 'react';
import { Plus, Minus, Check, UtensilsCrossed, Clock3 } from 'lucide-react';
import { Item, Service, money, deliveryLabel } from '../lib';
import { clockAdd, programmeIds, within } from './model';

export function Quantity({
  value,
  onChange,
  min = 0,
  max = 120,
  label,
  disabled = false,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const number = text.trim() === '' ? value : Number(text);
    const next = Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : value;
    setText(String(value));
    if (!disabled && value !== next) onChange(next);
  };
  return (
    <div className="quantity-control">
      <button
        aria-label={'Зменшити: ' + label}
        type="button"
        disabled={disabled || value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus size={15} />
      </button>
      <input
        type="number"
        disabled={disabled}
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max}
        value={text}
        onBlur={commit}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isInteger(n) && n >= min && n <= max) onChange(n);
        }}
      />
      <button
        aria-label={'Збільшити: ' + label}
        type="button"
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

export default function Meals({
  services,
  items,
  places,
  onChange,
  alwaysOpen = false,
  paid = false,
}: {
  services: Service[];
  items: Item[];
  places: Item[];
  onChange: (items: Item[]) => void;
  alwaysOpen?: boolean;
  paid?: boolean;
}) {
  const food = services.filter((s) => s.category === 'food');
  const selected = items.filter((i) => food.some((s) => s.id === i.service_id));
  const [open, setOpen] = useState(alwaysOpen || selected.length > 0);
  const stops = places.filter(
    (p, i) => places.findIndex((other) => other.service_id === p.service_id) === i,
  );
  const [destination, setDestination] = useState(selected[0]?.parent_group);
  const place =
    stops.find((p) => p.service_id === (selected[0]?.parent_group ?? destination)) ?? stops[0];
  const game = stops.some((p) => ['bowling', 'billiards'].includes(p.service_id));
  const changePlace = (p: Item) => {
    if (p === place && mealValid) return;
    setDestination(p.service_id);
    setPreferredTime(p.start);
    onChange(
      items.map((i) =>
        food.some((s) => s.id === i.service_id)
          ? { ...i, parent_group: p.service_id, start: p.start }
          : i,
      ),
    );
  };
  const [preferredTime, setPreferredTime] = useState(selected[0]?.start || place?.start || '');
  const times: string[] = [];
  if (place)
    for (
      let time = place.start;
      time < (place.end ?? '') && times.length < 48;
      time = clockAdd(time, 30)
    )
      times.push(time);
  const serveTime =
    selected[0]?.start || (times.includes(preferredTime) ? preferredTime : place?.start) || '';
  const activities = items.filter((i) => programmeIds.includes(i.service_id));
  const during = activities.find((i) => within(serveTime, i));
  const breakTime = times.find((time) => !activities.some((i) => within(time, i)));
  const mealValid =
    !!place &&
    selected.every(
      (i) =>
        i.start === serveTime &&
        i.parent_group === (place.group_key || place.service_id) &&
        within(i.start, place),
    );
  useEffect(() => {
    if (!mealValid && selected.length) setOpen(true);
  }, [mealValid, selected.length]);
  const setTime = (time: string) => {
    setPreferredTime(time);
    onChange(
      items.map((i) =>
        food.some((s) => s.id === i.service_id)
          ? { ...i, start: time, parent_group: place.group_key || place.service_id }
          : i,
      ),
    );
  };
  const setQuantity = (s: Service, quantity: number) => {
    const previous = selected.find((i) => i.service_id === s.id);
    onChange([
      ...items.filter((i) => i.service_id !== s.id),
      ...(quantity > 0
        ? [
            {
              ...previous,
              service_id: s.id,
              name: s.name,
              kind: 'extra',
              quantity,
              price: previous?.price ?? s.price,
              start: serveTime,
              parent_group: selected[0]?.parent_group || place.group_key || place.service_id,
              participants: 1,
              duration: 0,
            },
          ]
        : []),
    ]);
  };
  if (!food.length) return null;
  return (
    <section className="meals-section">
      <div className="addon-heading">
        <div>
          <span className="small-label">ЗА БАЖАННЯМ</span>
          <h2>
            <UtensilsCrossed size={23} />
            {game ? 'Їжа й напої' : 'Частування'}
          </h2>
          <p>
            {stops.length > 1
              ? 'Оберіть спільне місце й час подачі для всіх страв.'
              : game
                ? 'Подамо до вашої доріжки або в зону більярду. Столик у кафе бронювати не потрібно.'
                : place?.service_id === 'table'
                  ? 'Можна замовити зараз або обрати страви вже у кафе.'
                  : 'Столи вже є у вашій кімнаті. Додайте страви до спільного рахунку.'}
          </p>
        </div>
        {!alwaysOpen && (
          <button
            className={open ? 'outline-button' : 'button secondary'}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Згорнути меню' : 'Переглянути меню'}
            {open ? <Minus size={17} /> : <Plus size={17} />}
          </button>
        )}
      </div>
      {open &&
        (!place ? (
          <div className="field-message">
            Спочатку оберіть кімнату або столики, щоб ми знали, куди й коли подати страви.
          </div>
        ) : (
          <>
            {game && stops.length === 1 && (
              <p className="hours-note">
                {deliveryLabel(place.service_id)} · {place.start}–{place.end}
              </p>
            )}
            {game && stops.length > 1 && (
              <div className="delivery-options" role="group" aria-label="Куди подати">
                {stops.map((p) => (
                  <button
                    key={p.service_id}
                    aria-pressed={place === p && mealValid}
                    onClick={() => changePlace(p)}
                  >
                    {deliveryLabel(p.service_id)}
                    <small>
                      {p.start}–{p.end}
                    </small>
                  </button>
                ))}
              </div>
            )}
            <label className="serve-time">
              <span>
                <Clock3 size={16} />
                Коли подати частування?
              </span>
              <select
                value={mealValid && times.includes(serveTime) ? serveTime : ''}
                onChange={(e) => setTime(e.target.value)}
              >
                <option value="" disabled>
                  Оберіть час у межах бронювання
                </option>
                {times.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {during && mealValid && (
              <p className="hours-note" role="status">
                О {serveTime} діти будуть{' '}
                {during.kind === 'session' ? 'на загальному сеансі' : 'на програмі'} «{during.name}»
                до {during.end}.{' '}
                {breakTime && (
                  <button className="link-button" onClick={() => setTime(breakTime)}>
                    Подати у вільний час о {breakTime}
                  </button>
                )}
              </p>
            )}
            {selected.length > 0 && !mealValid && (
              <div className="field-message error-message">
                Попередня подача о {serveTime} більше не підходить. Оберіть час для всіх страв.{' '}
                <button className="link-button" onClick={() => setTime(breakTime ?? place.start)}>
                  Подати о {breakTime ?? place.start} · {deliveryLabel(place.service_id)}
                </button>
              </div>
            )}
            <div className="meal-list">
              {food.map((s) => {
                const quantity = selected.find((i) => i.service_id === s.id)?.quantity ?? 0;
                return (
                  <article className={'meal-item ' + (quantity ? 'in-order' : '')} key={s.id}>
                    <img src={s.image} alt={s.name} loading="lazy" />
                    <div>
                      <h3>{s.name}</h3>
                      <p>{s.description}</p>
                      <strong>
                        {money(selected.find((i) => i.service_id === s.id)?.price ?? s.price)}
                      </strong>
                    </div>
                    <Quantity
                      label={'Кількість: ' + s.name}
                      value={quantity}
                      disabled={paid}
                      onChange={(n) => setQuantity(s, n)}
                    />
                  </article>
                );
              })}
            </div>
            {!paid && selected.length > 0 && (
              <button
                className="text-link subtle"
                onClick={() =>
                  onChange(items.filter((i) => !food.some((s) => s.id === i.service_id)))
                }
              >
                Прибрати всі страви
              </button>
            )}
          </>
        ))}
    </section>
  );
}

export function CelebrationExtras({
  services,
  items,
  children,
  onChange,
  paid = false,
}: {
  services: Service[];
  items: Item[];
  children: number;
  paid?: boolean;
  onChange: (items: Item[]) => void;
}) {
  const extras = services.filter((s) => s.kind === 'extra' && s.category !== 'food');
  const changeQuantity = (service: Service, quantity: number) => {
    const previous = items.find((i) => i.service_id === service.id);
    onChange([
      ...items.filter((i) => i.service_id !== service.id),
      ...(quantity > 0
        ? [
            {
              ...previous,
              service_id: service.id,
              name: service.name,
              kind: 'extra',
              quantity,
              price: previous?.price ?? service.price,
              start: '',
              duration: 0,
              participants: service.id === 'facepaint' ? quantity : 1,
            },
          ]
        : []),
    ]);
  };
  return (
    <section className="celebration-details">
      <h3>Маленькі деталі свята</h3>
      <div className="decor-options">
        {extras.map((s) => {
          const old = items.find((i) => i.service_id === s.id);
          return (
            <button
              key={s.id}
              className={old ? 'selected' : ''}
              aria-pressed={!!old}
              disabled={paid || (s.id === 'facepaint' && children === 0 && !old)}
              onClick={() => changeQuantity(s, old ? 0 : s.id === 'facepaint' ? children : 1)}
            >
              <span className="decor-check">{old ? <Check size={15} /> : <Plus size={15} />}</span>
              <span>
                <strong>{s.name}</strong>
                <small>
                  {money(old?.price ?? s.price)}
                  {s.id === 'facepaint' && ' / дитина'}
                  {s.id === 'balloons' && ' / набір із 10 шт.'}
                </small>
                {s.id === 'facepaint' && !children && (
                  <small>Вкажіть дітей на першому кроці.</small>
                )}
              </span>
            </button>
          );
        })}
      </div>
      {extras.map((service) => {
        const item = items.find((i) => i.service_id === service.id);
        const isPaint = service.id === 'facepaint';
        if (!item || (isPaint && !children) || (!isPaint && service.id !== 'balloons')) return null;
        const price = item.price ?? service.price;
        return (
          <div key={service.id} className={isPaint ? 'facepaint-quantity' : 'balloon-quantity'}>
            <div>
              <strong>
                {isPaint
                  ? 'Для скількох дітей потрібен аквагрим?'
                  : 'Скільки наборів кульок додати?'}
              </strong>
              <small>
                {!isPaint && item.quantity * 10 + ' кульок · '}
                {item.quantity} × {money(price)} = <b>{money(price * item.quantity)}</b>
              </small>
            </div>
            <Quantity
              min={1}
              max={isPaint ? children : 120}
              label={isPaint ? 'Дітей на аквагрим' : 'Наборів кульок'}
              value={item.quantity}
              disabled={paid}
              onChange={(quantity) => changeQuantity(service, quantity)}
            />
          </div>
        );
      })}
    </section>
  );
}
