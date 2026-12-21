import { Plus, Trash2 } from 'lucide-react';
import { money, categories, today } from './lib';
import type { AdminData, Edit } from './adminTypes';
type Props = {
  data: AdminData;
  busy: boolean;
  setEdit: (value: Edit) => void;
  mutate: (path: string, method: string, body?: unknown) => Promise<void>;
};
export function ServiceManager({ data, busy, mutate, setEdit }: Props) {
  return (
    <>
      <section className="panel">
        <h2>Каталог і демонстраційні тарифи</h2>
        <p className="muted">
          Нові тарифи застосовуються до нових позицій. Ціни в наявних замовленнях зберігаються.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Послуга</th>
                <th>Напрям</th>
                <th>Ціна</th>
                <th>Тривалість</th>
                <th>Доступність</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.services.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong>{s.name}</strong>
                  </td>
                  <td>{categories[s.category]}</td>
                  <td>{money(s.price)}</td>
                  <td>
                    {s.kind === 'extra'
                      ? '—'
                      : s.kind === 'daily'
                        ? 'До закриття'
                        : s.duration +
                          (s.category === 'rooms' || ['bowling', 'billiards'].includes(s.id)
                            ? ' хв за тарифом'
                            : ' хв')}
                  </td>
                  <td>{s.active ? 'Активна' : 'Прихована'}</td>
                  <td>
                    <button
                      className="link-button"
                      onClick={() => setEdit({ type: 'service', ...s })}
                    >
                      Змінити
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <h2>Щоденні сеанси</h2>
        <p className="muted">
          Загальний сеанс резервує час ведучого ще до продажу квитків. Інші години доступні для свят
          у кімнатах.
        </p>
        {data.sessions.map((s) => (
          <form
            key={s.id}
            className="inline-form session-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              mutate('/admin/sessions/' + s.id, 'PATCH', {
                capacity: Number(f.get('capacity')),
                host_id: Number(f.get('host_id')),
                active: f.has('active'),
              });
            }}
          >
            <strong>
              {data.services.find((x) => x.id === s.service_id)?.name} · {s.time}
              {!!s.active && s.reason && <small className="format-error">{s.reason}</small>}
            </strong>
            <label className="session-host">
              Ведучий
              <select name="host_id" defaultValue={s.host_id} required>
                {data.resources
                  .filter((r) => r.service_id === 'animator')
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                      {r.active ? '' : ' · вимкнено'}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Місць
              <input type="number" name="capacity" min={1} max={120} defaultValue={s.capacity} />
            </label>
            <label className="checkbox">
              <input type="checkbox" name="active" defaultChecked={!!s.active} />
              Активний
            </label>
            <button className="outline-button" disabled={busy}>
              Зберегти
            </button>
          </form>
        ))}
      </section>
    </>
  );
}
export function ResourceManager({ data, busy, mutate, setEdit }: Props) {
  return (
    <>
      <section className="panel">
        <h2>Простори та працівники</h2>
        <p className="muted">
          Усі аніматори можуть проводити шоу та майстер-класи. Графік і перерви працівника діють для
          всіх його програм.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Ресурс</th>
                <th>Місткість</th>
                <th>Графік</th>
                <th>Стан</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.resources.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.name}</strong>
                    <small>
                      {r.service_id === 'animator'
                        ? 'Ведучий програм'
                        : data.services.find((s) => s.id === r.service_id)?.name}
                    </small>
                  </td>
                  <td>{r.capacity}</td>
                  <td>
                    {r.opens}–{r.closes}
                  </td>
                  <td>{r.active ? 'Активний' : 'Вимкнений'}</td>
                  <td>
                    <button
                      className="link-button"
                      onClick={() => setEdit({ type: 'resource', ...r })}
                    >
                      Змінити
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>Додати ресурс</h3>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = Object.fromEntries(new FormData(form));
            mutate('/admin/resources', 'POST', f);
            form.reset();
          }}
        >
          <label>
            Послуга
            <select name="service_id">
              {data.services
                .filter((s) => s.kind === 'resource' && s.category !== 'private')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id === 'animator' ? 'Ведучий програм' : s.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Назва
            <input name="name" required maxLength={100} placeholder="Наприклад, Доріжка 5" />
          </label>
          <button className="button" disabled={busy}>
            <Plus size={17} />
            Додати
          </button>
        </form>
      </section>
      <section className="panel">
        <h2>Недоступні проміжки</h2>
        <p className="muted">
          Перерва, технічне обслуговування або відсутність працівника. Блокування з конфліктними
          бронюваннями не створюється.
        </p>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            mutate('/admin/blocks', 'POST', Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <label>
            Ресурс
            <select name="resource_id">
              {data.resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Дата
            <input type="date" name="date" min={today()} defaultValue={today()} required />
          </label>
          <label>
            Початок
            <input type="time" step={1800} name="start" defaultValue="10:00" required />
          </label>
          <label>
            Кінець
            <input type="time" step={1800} name="end" defaultValue="11:00" required />
          </label>
          <label>
            Причина
            <input name="reason" maxLength={200} placeholder="Технічне обслуговування" />
          </label>
          <div className="form-bottom">
            <button className="button" disabled={busy}>
              Заблокувати час
            </button>
          </div>
        </form>
        {data.blocks.length > 0 && (
          <div className="block-list">
            {data.blocks.map((b) => (
              <div key={b.id}>
                <span>
                  <strong>{b.resource_name}</strong> · {b.date} · {b.start}–{b.end}
                  <small>{b.reason}</small>
                </span>
                <button
                  className="icon-btn"
                  aria-label="Зняти блокування"
                  disabled={busy}
                  onClick={() => mutate('/admin/blocks/' + b.id, 'DELETE')}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
