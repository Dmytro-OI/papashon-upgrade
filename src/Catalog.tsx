import { useApp } from './context';
import { useState } from 'react';
import { Link, useSearchParams, useParams } from 'react-router-dom';
import { ArrowUpRight, ArrowRight, ArrowLeft, MapPin, Clock3, Users, Coffee } from 'lucide-react';
import { categories, money, unit, type Service } from './lib';
import { bookingLink } from './booking/model';
import { Empty } from './Common';
const durationText = (s: Service) =>
  s.id === 'table'
    ? 'Від 30 хв · крок 30 хв'
    : s.category === 'rooms'
      ? 'Від 1 год · крок 30 хв'
      : ['bowling', 'billiards'].includes(s.id)
        ? '30 хв – 4 год'
        : s.duration + ' хвилин';
const actionName = (s: Service) =>
  s.category === 'food'
    ? 'До бронювання столика'
    : s.kind === 'daily' || s.kind === 'session'
      ? 'Обрати квитки'
      : s.category === 'rooms'
        ? 'Спланувати свято'
        : s.kind === 'extra' || ['private', 'animators'].includes(s.category)
          ? 'Додати до свята'
          : 'Обрати час';

function ServiceCard({ s }: { s: Service }) {
  return (
    <article className={'service-card category-' + s.category}>
      <Link to={'/services/' + s.id} className="card-image">
        <img src={s.image} alt={s.name} loading="lazy" />
        <span className="card-category">{categories[s.category]}</span>
      </Link>
      <div className="card-body">
        <div className="card-meta">
          <span>
            {s.kind === 'daily'
              ? 'Вхід на день'
              : s.kind === 'extra'
                ? 'До вашого візиту'
                : durationText(s)}
          </span>
          {s.capacity > 0 && (
            <span>
              {s.id === 'bowling' || s.id === 'billiards'
                ? `До ${s.capacity} / ${s.id === 'bowling' ? 'доріжка' : 'стіл'}`
                : s.category === 'rooms'
                  ? 'До ' + (s.max_group_capacity ?? s.capacity) + ' гостей'
                  : `До ${s.capacity} гостей`}
            </span>
          )}
        </div>
        <Link to={'/services/' + s.id}>
          <h3>{s.name}</h3>
        </Link>
        <p>{s.subtitle}</p>
        <div className="card-price">
          <strong>{s.price === 0 ? 'Бронювання безкоштовне' : money(s.price)}</strong>
          {s.price > 0 && <small>{unit(s)}</small>}
        </div>
        {
          <Link className="card-book" to={bookingLink(s)}>
            {actionName(s)}
            <ArrowUpRight size={19} />
          </Link>
        }
      </div>
    </article>
  );
}

const catalogGroups = [
  { id: 'games', name: 'Боулінг і більярд', categories: ['bowling', 'billiards'] },
  { id: 'kids', name: 'Дитячий парк', categories: ['kids'] },
  { id: 'rooms', name: 'Тематичні кімнати', categories: ['rooms'] },
  { id: 'cafe', name: 'Кафе та меню', categories: ['cafe', 'food'] },
  { id: 'events', name: 'Шоу та майстер-класи', categories: ['shows', 'workshops', 'private'] },
  { id: 'party-extras', name: 'До вашого свята', categories: ['animators', 'extras'] },
];
export function Catalog() {
  const { services } = useApp();
  const [params, setParams] = useSearchParams();
  let requested = params.get('category') ?? 'all';
  if (requested === 'celebrations') requested = 'rooms';
  const active =
    requested === 'all'
      ? 'all'
      : (catalogGroups.find((g) => g.id === requested || g.categories.includes(requested))?.id ??
        'all');
  const [q, setQ] = useState('');
  const visible = catalogGroups
    .filter((g) => active === 'all' || g.id === active)
    .map((g) => ({
      ...g,
      services: services.filter(
        (s) =>
          g.categories.includes(s.category) &&
          (s.name + ' ' + s.description).toLowerCase().includes(q.toLowerCase()),
      ),
    }))
    .filter((g) => g.services.length);
  return (
    <main className="container page catalog-page">
      <div className="catalog-heading">
        <span className="small-label">PAPASHON · ЛЬВІВ</span>
        <h1>Розваги та послуги</h1>
        <p className="lead">Оберіть розвагу, перегляньте ціни та забронюйте час.</p>
      </div>
      <div className="catalog-controls">
        <div className="catalog-tabs" aria-label="Напрями відпочинку">
          <button className={active === 'all' ? 'active' : ''} onClick={() => setParams({})}>
            Усе
          </button>
          {catalogGroups.map((g) => (
            <button
              key={g.id}
              className={active === g.id ? 'active' : ''}
              onClick={() => setParams({ category: g.id })}
            >
              {g.name}
            </button>
          ))}
        </div>
        <input
          className="search"
          aria-label="Пошук послуг"
          placeholder="Що шукаєте?"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {!visible.length && <Empty text="Нічого не знайшли. Спробуйте інше слово." />}
      {visible.map((g) => (
        <section className="catalog-group" key={g.id}>
          <div className="section-heading">
            <div>
              <h2>{g.name}</h2>
              <p>
                {g.id === 'rooms'
                  ? 'Оренда кімнати вже включає столи й місця для гостей.'
                  : g.id === 'cafe'
                    ? 'Спершу бронюємо столик і час. Страви можна додати за бажанням.'
                    : g.id === 'events'
                      ? 'На загальний сеанс купуйте квитки, а для приватної програми обирайте кімнату й вільний час.'
                      : g.id === 'party-extras'
                        ? 'Програми та декор додаються під час організації свята.'
                        : g.id === 'kids'
                          ? 'Один вхідний квиток — день пригод у парку.'
                          : ''}
              </p>
            </div>
            {g.id === 'rooms' ? (
              <Link className="outline-button" to="/book/party">
                Спланувати свято
                <ArrowRight size={17} />
              </Link>
            ) : g.id === 'cafe' ? (
              <Link className="button" to="/book/cafe">
                Забронювати столик
                <ArrowUpRight size={17} />
              </Link>
            ) : null}
          </div>
          <div className="cards-grid">
            {g.services.map((s) => (
              <ServiceCard s={s} key={s.id} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}

export function ServicePage() {
  const { id } = useParams();
  const { services } = useApp();
  const s = services.find((s) => s.id === id);
  if (!s)
    return (
      <main className="container page">
        <Empty text="Послугу не знайдено">
          <Link to="/catalog">До каталогу</Link>
        </Empty>
      </main>
    );
  const alternative = services.find(
    (x) =>
      x.id ===
      (s.kind === 'session' ? 'private-' + s.id : s.category === 'private' ? s.id.slice(8) : ''),
  );
  const isRoom = s.category === 'rooms';
  return (
    <main className="container page service-page">
      <Link className="breadcrumb" to={'/catalog?category=' + s.category}>
        <ArrowLeft size={15} />
        {categories[s.category]}
      </Link>
      <div className="service-detail-grid">
        <div className="service-detail-photo">
          <img src={s.image} alt={s.name} />
        </div>
        <div className="service-detail-copy">
          <span className="small-label">{categories[s.category]}</span>
          <h1>{s.name}</h1>
          <p className="service-subtitle">{s.subtitle}</p>
          <p className="service-description">{s.description}</p>
          <div className="service-facts">
            <span>
              <Clock3 size={18} />
              {s.kind === 'daily'
                ? 'До закриття парку'
                : s.kind === 'extra'
                  ? 'Доповнення до візиту'
                  : durationText(s)}
            </span>
            {s.capacity > 0 && (
              <span>
                <Users size={18} />
                {['bowling', 'billiards'].includes(s.id)
                  ? `До ${s.capacity} гравців на один ресурс`
                  : s.category === 'rooms'
                    ? 'До ' + (s.max_group_capacity ?? s.capacity) + ' гостей'
                    : `До ${s.capacity} гостей`}
              </span>
            )}
            <span>
              <MapPin size={18} />
              Victoria Gardens, Львів
            </span>
          </div>
          {isRoom && (
            <div className="quiet-note">
              <Coffee size={19} />
              <span>Столи вже є в кімнаті. Їжу й програму обираєте окремо під час бронювання.</span>
            </div>
          )}
          {['bowling', 'billiards'].includes(s.id) && (
            <p className="service-group-hint">
              Велика компанія? Під час бронювання оберіть кілька{' '}
              {s.id === 'bowling' ? 'доріжок' : 'столів'} на спільний час. Їжу й напої можна
              замовити до гри.
            </p>
          )}
          <div className="service-detail-price">
            <strong>{s.price === 0 ? 'Безкоштовно' : money(s.price)}</strong>
            {s.price > 0 && <span>{unit(s)}</span>}
          </div>
          <Link className="button dark" to={bookingLink(s)}>
            {s.category === 'food' ? 'Обрати столик і час' : actionName(s)}
            <ArrowUpRight size={20} />
          </Link>
          {alternative && (
            <p className="hours-note">
              <Link className="link-button" to={bookingLink(alternative)}>
                {alternative.kind === 'session' ? 'На загальний сеанс' : 'Приватно в кімнаті'} ·{' '}
                {money(alternative.price)}
                {unit(alternative)}
              </Link>
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
