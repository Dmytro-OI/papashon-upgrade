import { Check } from 'lucide-react';
import { useApp } from '../context';
type Props = {
  customer: { name: string; email: string } | null;
  register: boolean;
  setRegister: (register: boolean) => void;
};
export default function CheckoutAccount({ customer, register, setRegister }: Props) {
  const { user } = useApp();
  return (
    <>
      {user ? (
        <div className="checkout-person">
          <span className="avatar-initial">{(customer?.name ?? user.name)[0]}</span>
          <div>
            <strong>{customer?.name ?? user.name}</strong>
            <span>{customer?.email ?? user.email}</span>
          </div>
          <Check size={18} />
        </div>
      ) : (
        <div className="checkout-auth">
          <h2>Ваш кабінет</h2>
          <p>Підтвердження, рахунок і зміни будуть тут. Вибір послуг уже збережений.</p>
          <div className="auth-tabs" role="group" aria-label="Спосіб входу">
            <button
              type="button"
              className={!register ? 'selected' : ''}
              onClick={() => setRegister(false)}
            >
              Уже маю кабінет
            </button>
            <button
              type="button"
              className={register ? 'selected' : ''}
              onClick={() => setRegister(true)}
            >
              Перший візит
            </button>
          </div>
          {register && (
            <label>
              Ваше ім’я
              <input
                name="name"
                minLength={2}
                maxLength={80}
                required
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
              minLength={8}
              maxLength={128}
              required
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder={register ? 'Придумайте пароль від 8 символів' : 'Ваш пароль'}
            />
          </label>
          <details className="demo-logins">
            <summary>Демо-доступ</summary>
            <p>client@papashon.demo · Client2026!</p>
            <p>admin@papashon.demo · Admin2026!</p>
          </details>
        </div>
      )}
    </>
  );
}
