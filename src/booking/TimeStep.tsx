import { CalendarDays, Check, Users, Coffee, Ticket } from 'lucide-react';
import { useApp } from '../context';
import { countLabel, dateLabel, money, type Service, type Item } from '../lib';
import type { Draft, Flow } from './model';
import RoomPicker from './RoomPicker';
import ResourcePicker from './ResourcePicker';
type Props = {
  draft: Draft;
  service: Service;
  primary: Item[];
  flow: Flow;
  editId: number;
  onSelect: (items: Item[]) => void;
  onValidity: (v: boolean) => void;
  onEdit: () => void;
  onRoom: (id: string) => void;
  paid?: boolean;
};
export default function TimeStep({
  draft,
  service,
  primary,
  flow,
  editId,
  onSelect,
  onValidity,
  onEdit,
  onRoom,
  paid = false,
}: Props) {
  const { services, settings } = useApp();
  const isSports = flow === 'bowling' || flow === 'billiards';
  return (
    <div className="wizard-section">
      <div className="visit-strip">
        <CalendarDays size={16} />
        {dateLabel(draft.date)}
        <span />
        <Users size={16} />
        {isSports ? countLabel(draft.participants, 'players') : countLabel(draft.guests, 'guests')}
        <button className="link-button" onClick={onEdit}>
          Змінити
        </button>
      </div>
      {flow === 'party' && (
        <div className="room-options">
          {services
            .filter((s) => s.category === 'rooms')
            .map((s) => (
              <button
                key={s.id}
                disabled={
                  (paid && s.id !== service.id) ||
                  (s.max_group_capacity ?? s.capacity) < draft.guests
                }
                className={service?.id === s.id ? 'selected' : ''}
                aria-pressed={service?.id === s.id}
                onClick={() => {
                  if (s.id !== service?.id) onRoom(s.id);
                }}
              >
                <img src={s.image} alt={s.name} />
                <div>
                  <strong>{s.name}</strong>
                  <span>До {s.max_group_capacity ?? s.capacity} гостей · від 1 год</span>
                  <b>{money((s.price * 60) / s.duration)} / год</b>
                  {(s.max_group_capacity ?? s.capacity) < draft.guests && (
                    <small>Замала для вашої компанії</small>
                  )}
                </div>
                <span className="option-check">{service?.id === s.id && <Check size={15} />}</span>
              </button>
            ))}
        </div>
      )}
      {flow === 'party' ? (
        <RoomPicker
          key={service.id}
          room={service}
          date={draft.date}
          guests={draft.guests}
          editId={editId}
          selected={primary[0]}
          paid={paid}
          onSelect={onSelect}
          onValidity={onValidity}
        />
      ) : (
        <ResourcePicker
          key={service.id}
          service={service}
          date={draft.date}
          participants={isSports ? draft.participants : draft.guests}
          duration={isSports ? draft.duration : undefined}
          busyTimes={service.kind === 'session' ? draft.items.slice(1) : []}
          quantity={flow === 'tickets' ? draft.tickets : 1}
          excludeId={editId}
          selected={primary}
          paid={paid}
          onSelect={onSelect}
          onValidity={onValidity}
        />
      )}
      {flow === 'party' && (
        <div className="quiet-note">
          <Coffee size={18} />
          <span>
            Столи та місця для гостей входять у кімнату. Окремий столик у кафе бронювати не
            потрібно.
          </span>
        </div>
      )}
      {flow === 'tickets' && service.kind === 'daily' && (
        <div className="quiet-note">
          <Ticket size={18} />
          <span>
            Час — ваше орієнтовне прибуття. Квиток діє до {settings.closes}. Окремі батути й
            лабіринт бронювати не потрібно.
          </span>
        </div>
      )}
    </div>
  );
}
