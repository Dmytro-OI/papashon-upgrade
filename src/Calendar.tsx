import { Link } from 'react-router-dom';
import { countLabel, today, dateLabel, futureDate } from './lib';
import type { AdminData, CalendarItem } from './adminTypes';
export default function Calendar({
  data,
  date,
  setDate,
  calendar,
}: {
  data: AdminData;
  date: string;
  setDate: (v: string) => void;
  calendar: CalendarItem[];
}) {
  return (
    <>
      <section className="panel">
        <div className="row-between">
          <h2>Зайнятість ресурсів</h2>
          <label>
            Дата
            <input
              type="date"
              value={date}
              min={today()}
              max={futureDate(180)}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>
        <p className="muted">
          Фіолетовий — бронювання, зелений — загальний сеанс, рожевий — блокування. Час за Києвом,
          шкала в межах роботи комплексу.
        </p>
        <div className="calendar-list">
          {data.resources.map((r) => {
            const assigned = calendar.filter((i) => i.resource_id === r.id);
            const items = assigned.filter((i) => i.kind !== 'event');
            const events = assigned.filter((i) => i.kind === 'event');
            const blocks = data.blocks.filter((b) => b.resource_id === r.id && b.date === date);
            const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
            const percent = (s: string) =>
              Math.min(
                100,
                Math.max(
                  0,
                  ((mins(s) - mins(data.settings.opens)) /
                    (mins(data.settings.closes) - mins(data.settings.opens))) *
                    100,
                ),
              );
            return (
              <div className="calendar-resource" key={r.id}>
                <strong>
                  {r.name}
                  <small>{r.active ? r.opens + '–' + r.closes : 'Вимкнений'}</small>
                </strong>
                <div>
                  <div className="timeline">
                    <span className="timeline-hours">
                      {data.settings.opens}
                      <span>Графік комплексу</span>
                      {data.settings.closes}
                    </span>
                    {events.map((i) => (
                      <span
                        key={i.id}
                        className="timeline-bar hosted"
                        style={{
                          left: percent(i.start) + '%',
                          width: percent(i.end) - percent(i.start) + '%',
                        }}
                        title={i.start + '–' + i.end + ' · ' + i.name}
                      />
                    ))}
                    {items.map((i) => (
                      <Link
                        key={i.id}
                        to={'/orders/' + i.order_id}
                        className="timeline-bar"
                        style={{
                          left: percent(i.start) + '%',
                          width: percent(i.end) - percent(i.start) + '%',
                        }}
                        title={`${i.start}–${i.end} · ${i.client_name} · №${i.order_id}`}
                      >
                        №{i.order_id}
                      </Link>
                    ))}
                    {blocks.map((b) => (
                      <span
                        key={b.id}
                        className="timeline-bar blocked"
                        style={{
                          left: percent(b.start) + '%',
                          width: percent(b.end) - percent(b.start) + '%',
                        }}
                        title={b.reason}
                      />
                    ))}
                  </div>
                  <div className="calendar-labels">
                    {events.map((i) => (
                      <span className="event-label" key={i.id}>
                        {i.start}–{i.end} · {i.name}
                      </span>
                    ))}
                    {items.map((i) => (
                      <Link key={i.id} to={'/orders/' + i.order_id}>
                        {i.start}–{i.end} · {r.service_id === 'animator' && i.name + ' · '}
                        {i.client_name} · №{i.order_id}
                      </Link>
                    ))}
                    {blocks.map((b) => (
                      <span key={b.id}>
                        {b.start}–{b.end} · {b.reason}
                      </span>
                    ))}
                    {!assigned.length && !blocks.length && <small>Бронювань немає</small>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      <section className="panel">
        <h2>Квитки й сеанси на {date ? dateLabel(date) : 'обрану дату'}</h2>
        {calendar.filter((i) => ['daily', 'session'].includes(i.kind)).length ? (
          calendar
            .filter((i) => ['daily', 'session'].includes(i.kind))
            .map((i) => (
              <Link className="session-row" key={i.id} to={'/orders/' + i.order_id}>
                {i.start} · {i.name} · {countLabel(i.quantity, 'tickets')} · №{i.order_id}
              </Link>
            ))
        ) : (
          <p className="muted">На цю дату квитки ще не бронювали.</p>
        )}
      </section>
    </>
  );
}
