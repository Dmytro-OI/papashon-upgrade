import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Menu,
  X,
  Instagram,
  Facebook,
  UserRound,
  LogOut,
  MapPin,
  Phone,
  Images,
  CakeSlice,
  Ticket,
  Utensils,
  FerrisWheel,
  Pause,
  Play,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useApp } from './context';
import { api, send, money, unit, Service } from './lib';
import { bookingLink, flows, Flow, primaryIds } from './booking/model';

const venue = 'Львів Papashon Kids · Victoria Gardens';
const phone = (
  <a className="venue-phone" href="tel:+380988391663">
    <Phone size={18} />
    (098) 839 16 63
  </a>
);
const logo = (
  <Link to="/" aria-label="Papashon Kids — головна">
    <img className="wordmark" src="/images/logo.png" alt="Papashon Kids" />
  </Link>
);
function BookingLinks() {
  const { services } = useApp();
  return (Object.keys(flows) as Flow[])
    .filter((f) => services.some((s) => primaryIds(f).includes(s.id)))
    .map((f) => (
      <Link key={f} to={'/book/' + f}>
        {flows[f].title}
      </Link>
    ));
}
const socials = (
  <div className="socials">
    <a href="https://www.facebook.com/profile.php?id=61585307385507" aria-label="Facebook">
      <Facebook size={20} />
    </a>
    <a href="https://www.instagram.com/papashonkids/" aria-label="Instagram">
      <Instagram size={22} />
    </a>
  </div>
);

export function Header() {
  const { user, setUser } = useApp();
  const route = useLocation();
  const menu = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const admin = user?.role === 'admin';
  const compact =
    route.pathname.startsWith('/book/') ||
    route.pathname === '/admin' ||
    route.search.includes('edit=');
  const account = (
    <Link
      className="profile-link"
      to={admin ? '/admin' : user ? '/account' : '/login'}
      aria-label={admin ? 'Панель адміністратора' : user ? 'Мій кабінет' : 'Увійти до кабінету'}
    >
      <UserRound size={21} />
      <span>{admin ? 'Адмін' : user ? user.name.split(' ')[0] : 'Кабінет'}</span>
    </Link>
  );
  useEffect(() => menu.current?.close(), [route]);
  async function logout() {
    try {
      await api('/auth/logout', send('POST'));
      setUser(null);
      Object.keys(sessionStorage)
        .filter((key) => key.startsWith('papashon-') || key.startsWith('admin-'))
        .forEach((key) => sessionStorage.removeItem(key));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <header className={'masthead' + (compact ? ' short' : '')}>
      <div className="mast-row">
        {logo}
        {!compact && (
          <>
            {socials}
            {phone}
            <nav aria-label="Головна навігація">
              <Link to="/">Головна</Link>
              <Link to="/catalog">Розваги</Link>
              <Link to="/book/bowling">Боулінг</Link>
              <Link to="/#contacts">Контакти</Link>
            </nav>
          </>
        )}
        {compact && (
          <Link className="short-link" to="/book">
            Забронювати
          </Link>
        )}
        {account}
        {user && (
          <button className="sign-out" aria-label="Вийти" onClick={logout}>
            <LogOut size={19} />
          </button>
        )}
        {!compact && (
          <Link className="event-button" to="/book/party">
            Замовити святкування
          </Link>
        )}
        <button
          className="menu-toggle"
          aria-label="Відкрити меню"
          onClick={() => menu.current?.showModal()}
        >
          <Menu size={27} />
        </button>
      </div>
      {!compact && (
        <div className="location-row">
          <Link to="/#contacts">
            <MapPin size={19} />
            Львів · ТРЦ Victoria Gardens
          </Link>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <dialog
        className="venue-menu"
        ref={menu}
        onClick={(e) => {
          if (e.target === menu.current) menu.current.close();
        }}
      >
        <nav aria-label="Меню">
          <button aria-label="Закрити меню" onClick={() => menu.current?.close()}>
            <X />
          </button>
          <Link to="/">Головна</Link>
          <Link to="/catalog">Усі послуги</Link>
          <BookingLinks />
          <Link to="/#contacts">Контакти</Link>
          {account}
          {user && (
            <button
              className="menu-logout"
              onClick={async () => {
                await logout();
                menu.current?.close();
              }}
            >
              Вийти <LogOut size={18} />
            </button>
          )}
          {phone}
          {socials}
        </nav>
      </dialog>
    </header>
  );
}

export function Footer() {
  const { settings } = useApp();
  const { pathname, search } = useLocation();
  const compact =
    pathname.startsWith('/book/') || pathname === '/admin' || search.includes('edit=');
  return (
    <footer id="contacts" className="venue-footer">
      {!compact && (
        <div className="venue-contact container">
          <div>
            {logo}
            {socials}
          </div>
          <div>
            <h3>Бронювання</h3>
            <BookingLinks />
          </div>
          <div>
            <h3>Контакти</h3>
            {phone}
            <span>
              Щодня {settings.opens}–{settings.closes}
            </span>
            <a
              href="https://www.google.com/maps/search/?api=1&query=Papashon+Victoria+Gardens+Lviv"
              target="_blank"
              rel="noreferrer"
            >
              Львів, вул. Кульпарківська, 226а
              <br />
              ТРЦ Victoria Gardens ↗
            </a>
          </div>
        </div>
      )}
      <div className="container venue-disclaimer">
        <span>Papashon · Бронювання та послуги</span>
        <a href="https://papashon.ua/lviv-papashon-kids-victoria-gardens/">
          Papashon.ua ↗
        </a>
      </div>
    </footer>
  );
}

const sections = [
  ['entertainment', 'Атракціони', FerrisWheel],
  ['thematic-rooms', 'Тематичні кімнати', CakeSlice],
  ['gallery-images', 'Галерея', Images],
  ['price', 'Ціни', Ticket],
  ['menus', 'Меню й анімація', Utensils],
] as const;

function Banner() {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  return (
    <section className="park-film">
      <h1>{venue}</h1>
      <video
        ref={video}
        autoPlay={!paused}
        muted
        loop
        playsInline
        poster="/images/hero.jpg"
        src="/hero.mp4"
        onPause={() => setPaused(true)}
        onPlay={() => setPaused(false)}
        onError={() => setPaused(true)}
        aria-label="Розваги у Papashon Kids"
      />
      <button
        aria-label={paused ? 'Відтворити відео' : 'Призупинити відео'}
        onClick={() => {
          if (paused) video.current?.play().catch(() => setPaused(true));
          else video.current?.pause();
        }}
      >
        {paused ? <Play size={17} /> : <Pause size={17} />}
      </button>
    </section>
  );
}
function Gallery({ photos }: { photos: Service[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  function change(offset: number) {
    setIndex((i) => (i + offset + photos.length) % photos.length);
  }
  if (!photos.length) return null;
  const photo = photos[index % photos.length];
  return (
    <section className="park-section" id="gallery-images">
      <h2>Галерея</h2>
      <div className="photo-wall">
        {photos.map((s, i) => (
          <button
            key={s.id}
            onClick={() => {
              setIndex(i);
              dialog.current?.showModal();
            }}
          >
            <img src={s.image} alt={s.name} loading="lazy" />
          </button>
        ))}
      </div>
      <dialog
        className="photo-view"
        ref={dialog}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') change(1);
          if (e.key === 'ArrowLeft') change(-1);
        }}
      >
        <button aria-label="Закрити фото" onClick={() => dialog.current?.close()}>
          <X />
        </button>
        <img src={photo.image} alt={photo.name} />
        <div>
          <button aria-label="Попереднє фото" onClick={() => change(-1)}>
            <ChevronLeft />
          </button>
          {photo.name}
          <button aria-label="Наступне фото" onClick={() => change(1)}>
            <ChevronRight />
          </button>
        </div>
      </dialog>
    </section>
  );
}
function Highlights({ services }: { services: Service[] }) {
  return (
    <div className="venue-highlights">
      {services.map((s) => (
        <article key={s.id}>
          <Link to={'/services/' + s.id}>
            <img loading="lazy" src={s.image} alt={s.name} />
            <h3>{s.name}</h3>
          </Link>
          <p>{s.description}</p>
          <Link className="button" to={bookingLink(s)}>
            {s.price ? money(s.price) + unit(s) : 'Забронювати безкоштовно'}
          </Link>
        </article>
      ))}
    </div>
  );
}
export function Home() {
  const { services } = useApp();
  const pick = (...ids: string[]) => ids.flatMap((id) => services.filter((s) => s.id === id));
  const rooms = services.filter((s) => s.category === 'rooms');
  const [showNav, setShowNav] = useState(false);
  useEffect(() => {
    const scroll = () => setShowNav(window.scrollY > Math.min(window.innerWidth * 0.32, 460));
    scroll();
    window.addEventListener('scroll', scroll, { passive: true });
    return () => window.removeEventListener('scroll', scroll);
  }, []);
  return (
    <main className="venue">
      <Banner />
      <nav className={'section-nav' + (showNav ? ' visible' : '')} aria-label="Розділи сторінки">
        {sections
          .filter(([id]) => id !== 'thematic-rooms' || rooms.length)
          .map(([id, label, Icon]) => (
            <a key={id} href={'#' + id}>
              <Icon size={21} />
              {label}
            </a>
          ))}
      </nav>
      <div className="park-content">
        <div className="party-balloons" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <section className="park-section offers">
          <h2>Пропозиції Papashon Kids</h2>
          <div className="offer-list">
            {pick('kids', 'show', 'workshop', 'animator').map((s) => (
              <Link key={s.id} to={'/services/' + s.id}>
                <img src={s.image} alt="" />
                <span>
                  {s.name} · {money(s.price)}
                </span>
              </Link>
            ))}
          </div>
        </section>
        <section className="park-section" id="entertainment">
          <h2>Атракціони та розваги</h2>
          <Highlights services={pick('kids', 'bowling', 'billiards')} />
        </section>
        {rooms.length > 0 && (
          <section className="park-section" id="thematic-rooms">
            <h2>Тематичні кімнати</h2>
            <Highlights services={rooms} />
            <Link className="event-button" to="/book/party">
              Замовити святкування
            </Link>
          </section>
        )}
        <Gallery photos={pick('kids', 'animator', 'heroes', 'bowling', 'mavka', 'table', 'lego').slice(0, 6)} />
        <section className="park-section" id="price">
          <h2>Ціни</h2>
          <div className="venue-prices">
            {services
              .filter((s) => s.kind !== 'extra')
              .map((s) => (
                <Link key={s.id} to={bookingLink(s)}>
                  <strong>{s.name}</strong>
                  <span>
                    {s.price ? money(s.price) + unit(s) : 'Безкоштовно'}
                    <ChevronRight size={18} />
                  </span>
                </Link>
              ))}
          </div>
        </section>
        <section className="park-section" id="menus">
          <h2>Меню й анімація</h2>
          <div className="offer-list">
            <Link to="/catalog?category=cafe">
              <img src="/images/pizza.jpg" alt="" loading="lazy" />
              <span>Меню сімейного кафе</span>
            </Link>
            <Link to="/catalog?category=party-extras">
              <img src="/images/animator.jpg" alt="" loading="lazy" />
              <span>Аніматори та доповнення</span>
            </Link>
          </div>
        </section>
      </div>
      <Link className="reserve-now event-button" to="/book">
        Забронювати
      </Link>
    </main>
  );
}
