import { useApp } from './context';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Sparkles, ArrowRight } from 'lucide-react';
import { ErrorBox } from './Common';
import { api, send, User } from './lib';
export default function Login() {
  const { user, setUser } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next =
    params.get('next')?.startsWith('/') &&
    !params.get('next')?.startsWith('//') &&
    !params.get('next')?.includes('\\')
      ? params.get('next')!
      : '/account';
  useEffect(() => {
    if (user)
      navigate(user.role === 'admin' && next === '/account' ? '/admin' : next, { replace: true });
  }, [user, next, navigate]);
  return (
    <main className="login-page">
      <div className="login-art">
        <img src="/images/kids.jpg" alt="Розваги Papashon" />
        <div>
          <Sparkles size={40} />
          <h2>
            Усі ваші
            <br />
            бронювання —<br />
            під рукою.
          </h2>
          <p>Час візиту, підтвердження та рахунки.</p>
        </div>
      </div>
      <div className="login-form">
        <div className="eyebrow">РАДІ ВАС БАЧИТИ</div>
        <h1>{register ? 'Створити кабінет' : 'Вхід до кабінету'}</h1>
        <p>Тут зберігаються ваші замовлення, рахунки та повідомлення.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            const data = Object.fromEntries(new FormData(e.currentTarget));
            try {
              const r = await api<{ user: User }>(
                '/auth/' + (register ? 'register' : 'login'),
                send('POST', data),
              );
              setUser(r.user);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {register && (
            <label>
              Ваше ім’я
              <input
                name="name"
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
                placeholder="Як до вас звертатися?"
              />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
            />
          </label>
          <label>
            Пароль
            <input
              name="password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder="Щонайменше 8 символів"
            />
          </label>
          <ErrorBox error={error} />
          <button className="button full" disabled={busy}>
            {busy ? 'Зачекайте…' : register ? 'Створити кабінет' : 'Увійти'}
            <ArrowRight size={18} />
          </button>
        </form>
        <p>
          {register ? 'Уже маєте кабінет?' : 'Ще не знайомі?'}{' '}
          <button
            className="link-button"
            onClick={() => {
              setRegister(!register);
              setError('');
            }}
          >
            {register ? 'Увійти' : 'Зареєструватися'}
          </button>
        </p>
        <details className="demo-logins">
          <summary>Демо-доступ для перевірки</summary>
          <p>
            Клієнт: client@papashon.demo
            <br />
            Пароль: Client2026!
          </p>
          <p>
            Адміністратор: admin@papashon.demo
            <br />
            Пароль: Admin2026!
          </p>
        </details>
      </div>
    </main>
  );
}
