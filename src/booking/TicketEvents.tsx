import { useState } from 'react';
import { useApp } from '../context';
import { countLabel, money, type Item } from '../lib';
import { Quantity } from './Meals';
import { SessionOptions } from './PartyOptions';
import type { Draft } from './model';

type Props = {
  draft: Draft;
  editId: number;
  onEditing: (editing: boolean) => void;
  setItems: (items: Item[]) => void;
  paid?: boolean;
};

export default function TicketEvents({ draft, editId, onEditing, setItems, paid = false }: Props) {
  const { settings, services } = useApp();
  const [main, ...events] = draft.items;
  events.sort((a, b) => a.start.localeCompare(b.start));
  const [index, setIndex] = useState<number | null>(null);
  const [selected, setSelected] = useState<Item>();
  const [valid, setValid] = useState(false);
  const [count, setCount] = useState(1);
  const park = main.kind === 'daily';
  const visit = park
    ? main
    : { ...main, service_id: 'tickets', start: settings.opens, end: settings.closes };
  const busy = draft.items.filter((i, n) => i.kind === 'session' && n !== index);
  function edit(next: number | null) {
    const item = next === null ? undefined : draft.items[next];
    setIndex(next);
    const quantity = Math.min(draft.guests, item?.quantity ?? main.quantity);
    setSelected(item ? { ...item, quantity, participants: quantity } : undefined);
    setCount(quantity);
    setValid(false);
    onEditing(next !== null);
  }
  if (!events.length && !services.some((s) => s.kind === 'session')) return null;
  return (
    <section className="wizard-section programme-section">
      <h2>Додаткові сеанси</h2>
      <p>
        {park
          ? 'Оберіть шоу або майстер-клас після прибуття до парку.'
          : 'Можна додати інші сеанси на цю ж дату.'}{' '}
        На кожен сеанс потрібен окремий квиток.
      </p>
      {events.length > 0 && (
        <ol className="party-agenda">
          {events.map((item) => (
            <li key={item.session_id}>
              <strong className="agenda-time">
                {item.start}–{item.end}
              </strong>
              <div className="agenda-details">
                <strong>{item.name}</strong>
                <small>{countLabel(item.quantity, 'tickets')}</small>
                {item.start < visit.start && (
                  <small role="alert">Сеанс починається до вашого прибуття.</small>
                )}
                {item.quantity > draft.guests && (
                  <small role="alert">Квитків більше, ніж гостей.</small>
                )}
              </div>
              <b>{money(item.quantity * (item.price ?? 0))}</b>
              <div className="ticket-actions">
                <button
                  className="link-button"
                  disabled={index !== null}
                  onClick={() => edit(draft.items.indexOf(item))}
                >
                  Змінити
                </button>
                <button
                  className="link-button"
                  disabled={paid || index !== null}
                  onClick={() => setItems(draft.items.filter((i) => i !== item))}
                >
                  Прибрати
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {index === null ? (
        paid ? null : (
          <button className="outline-button" onClick={() => edit(draft.items.length)}>
            Додати сеанс
          </button>
        )
      ) : (
        <div className="event-editor">
          <div className="guest-field">
            <h3>Квитків на сеанс</h3>
            <Quantity
              label="Квитків на сеанс"
              disabled={paid}
              min={1}
              max={draft.guests}
              value={count}
              onChange={(n) => {
                setCount(n);
                setValid(false);
                if (selected) setSelected({ ...selected, quantity: n, participants: n });
              }}
            />
          </div>
          <SessionOptions
            date={draft.date}
            editId={editId}
            children={count}
            room={visit}
            busy={busy}
            selected={selected}
            original={draft.items[index]}
            onSelect={setSelected}
            setValid={setValid}
            paid={paid}
          />
          <div className="event-controls">
            <button className="outline-button" onClick={() => edit(null)}>
              Скасувати
            </button>
            <button
              className="button"
              disabled={!valid || !selected}
              onClick={() => {
                if (!selected || !valid) return;
                const items = [...draft.items];
                items[index] = selected;
                setItems(items);
                edit(null);
              }}
            >
              Зберегти сеанс
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
