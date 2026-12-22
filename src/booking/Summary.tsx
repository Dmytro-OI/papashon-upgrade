import { CalendarDays, Users, Pencil, ChevronDown, Check, Clock3 } from 'lucide-react';
import { deliveryLabel, countLabel, Item, Service, money, dateLabel } from '../lib';
import { Draft, estimate } from './model';

function groupedItems(items: Item[]) {
  const groups = new Map<string, Item[]>();
  for (const i of items) {
    const key = [i.service_id, i.start, i.end, i.group_key].join('|');
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups.values()].sort(
    ([a], [b]) =>
      (a.start || '99:99').localeCompare(b.start || '99:99') ||
      (a.kind === 'resource' ? 0 : 1) - (b.kind === 'resource' ? 0 : 1),
  );
}
export function BookingLines({
  items,
  services,
  onEdit,
}: {
  items: Item[];
  services: Service[];
  onEdit?: (item: Item) => void;
}) {
  return (
    <div className="booking-lines">
      {groupedItems(items).map((group, n) => {
        const i = group[0];
        const s = services.find((s) => s.id === i.service_id);
        const count = i.kind === 'resource' ? group.length : i.quantity;
        const label =
          i.service_id === 'balloons'
            ? 'sets'
            : i.service_id === 'facepaint'
              ? 'children'
              : i.service_id === 'bowling'
                ? 'lanes'
                : i.service_id === 'billiards'
                  ? 'tables'
                  : i.service_id === 'table'
                    ? 'cafe'
                    : i.kind === 'session' || i.kind === 'daily'
                      ? 'tickets'
                      : null;
        const quantity = label ? countLabel(count, label) : count + ' шт.';
        return (
          <div className="booking-line" key={n}>
            <div>
              <strong>{i.name ?? s?.name}</strong>
              <span>
                {i.start && `${i.start}${i.end ? '–' + i.end : ''}`}
                {count > 1 ||
                i.kind === 'session' ||
                i.kind === 'daily' ||
                i.service_id === 'balloons' ||
                i.service_id === 'facepaint'
                  ? (i.start ? ' · ' : '') + quantity
                  : ''}
              </span>
              {i.kind === 'session' && <small>Загальний сеанс</small>}
              {i.parent_group && <small>{deliveryLabel(i.parent_group)}</small>}
              {i.participants && i.kind === 'resource' && (
                <small>
                  {[
                    ...group
                      .map((row) => row.resource_name)
                      .filter((name) => name && name !== i.name),
                    'Учасників — ' + i.participants,
                  ].join(' · ')}
                </small>
              )}
            </div>
            <b>
              {money(
                group.reduce((v, item) => v + (item.price ?? s?.price ?? 0) * item.quantity, 0),
              )}
            </b>
            {onEdit && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => onEdit(i)}
                aria-label={'Змінити: ' + (i.name ?? s?.name)}
              >
                <Pencil size={14} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
export default function Summary({
  draft,
  services,
  total,
  checking,
  error,
  onEdit,
  onOpen,
}: {
  draft: Draft;
  services: Service[];
  total?: number;
  checking: boolean;
  error: string;
  onEdit: () => void;
  onOpen: () => void;
}) {
  const sum = total ?? estimate(draft.items, services);
  return (
    <>
      <aside className="booking-receipt" id="booking-summary">
        <div className="receipt-heading">
          <span>ВАШЕ БРОНЮВАННЯ</span>
          <button className="icon-btn" onClick={onEdit} aria-label="Редагувати бронювання">
            <Pencil size={17} />
          </button>
        </div>
        <div className="receipt-date">
          <CalendarDays size={18} />
          <strong>{draft.date ? dateLabel(draft.date) : 'Оберіть дату'}</strong>
        </div>
        <div className="receipt-guests">
          <Users size={16} />
          {countLabel(draft.guests, 'guests')}
          {draft.children > 0 && ` · ${countLabel(draft.children, 'children')}`}
        </div>
        {draft.items.length ? (
          <BookingLines items={draft.items} services={services} />
        ) : (
          <div className="receipt-placeholder">
            <Clock3 size={21} />
            <p>Оберіть час — і тут з’являться деталі та підсумок.</p>
          </div>
        )}
        <div className="receipt-total">
          <span>Разом</span>
          <strong>{money(sum)}</strong>
        </div>
        <p className={'receipt-status ' + (error ? 'needs-check' : '')}>
          {checking ? (
            'Перевіряємо суму й доступність…'
          ) : error ? (
            'Час або склад потребує перевірки'
          ) : draft.items.length && total !== undefined ? (
            <>
              <Check size={14} />
              Суму перевірено
            </>
          ) : draft.items.length ? (
            'Орієнтовна сума'
          ) : (
            'Без передоплати'
          )}
        </p>
        <div className="receipt-footnote">
          Після надсилання ми зарезервуємо час. Підтвердження з’явиться в кабінеті.
        </div>
      </aside>
      <button className="mobile-summary-trigger" onClick={onOpen}>
        <span>
          <small>Ваше бронювання</small>
          <strong>{money(sum)}</strong>
        </span>
        <span>
          Деталі <ChevronDown size={16} />
        </span>
      </button>
    </>
  );
}
