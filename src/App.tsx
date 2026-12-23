import { AppContext } from './context';
import { useEffect, useState } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { api, Service, User } from './lib';
import Booking from './Booking';

import { Account, OrderDetail } from './Account';
import Admin from './Admin';
import Login from './Auth';

import { Header, Footer, Home } from './Venue';
import { Empty, ErrorBox } from './Common';
import { Invoice } from './Invoice';
import { Catalog, ServicePage } from './Catalog';
export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState({ opens: '10:00', closes: '22:00' });
  const loc = useLocation();
  const refresh = async () => {
    const [auth, catalog] = await Promise.all([
      api<{ user: User | null }>('/auth/me'),
      api<{ services: Service[]; settings: { opens: string; closes: string } }>('/catalog'),
    ]);
    setUser(auth.user);
    setServices(catalog.services);
    setSettings(catalog.settings);
  };
  useEffect(() => {
    refresh()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (loc.hash) {
      const timer = setTimeout(
        () => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }),
        80,
      );
      return () => clearTimeout(timer);
    }
    window.scrollTo(0, 0);
  }, [loc.pathname, loc.hash, loading]);
  return (
    <AppContext.Provider value={{ user, setUser, services, refresh, loading, error, settings }}>
      <Header />
      {loading ? (
        <main className="container page">
          <div className="loading">Готуємо Papashon…</div>
        </main>
      ) : error ? (
        <main className="container page">
          <ErrorBox error={error} />
          <button className="button" onClick={() => window.location.reload()}>
            Повторити
          </button>
        </main>
      ) : (
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/services/:id" element={<ServicePage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/book" element={<Booking />} />
          <Route path="/book/:flow" element={<Booking />} />
          <Route path="/account" element={<Account />} />
          <Route path="/orders/:id" element={<OrderDetail />} />
          <Route path="/orders/:id/invoice" element={<Invoice key={user?.id ?? 'guest'} />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route
            path="*"
            element={
              <main className="container page">
                <Empty text="Такої сторінки немає">
                  <Link className="button" to="/">
                    На головну
                  </Link>
                </Empty>
              </main>
            }
          />
        </Routes>
      )}
      <Footer />
    </AppContext.Provider>
  );
}
