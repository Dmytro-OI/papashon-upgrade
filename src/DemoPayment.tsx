import { useState, useRef } from 'react';
import { CheckCircle2, CreditCard, X } from 'lucide-react';
import { api, send, money, Order, ApiError } from './lib';

export default function DemoPayment({
  order,
  onPaid,
  reload,
}: {
  order: Order;
  onPaid: (order: Order) => void;
  reload: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [card, setCard] = useState('approved');
  const [amount, setAmount] = useState(order.total);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  if (!order.total || order.refund !== 'none') return null;
  if (order.paid && !success) return null;
  if (order.status === 'pending')
    return <p className="muted">Демооплата стане доступною після підтвердження заявки.</p>;
  if (order.status !== 'confirmed') return null;
  async function pay() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<Order>(
        '/orders/' + order.id + '/demo-payment',
        send('POST', { card, total: amount }),
      );
      setSuccess(true);
      onPaid(result);
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.status === 409)
        await reload().catch(() => setError('Оновіть сторінку й перевірте суму.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {!order.paid && (
        <button
          className="button full pay-open"
          onClick={() => {
            setAmount(order.total);
            setCard('approved');
            setError('');
            dialog.current?.showModal();
          }}
        >
          <CreditCard size={18} />
          Оплатити · демо
        </button>
      )}
      <dialog
        className="pay-dialog"
        aria-labelledby="pay-title"
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => setSuccess(false)}
      >
        <button
          aria-label="Закрити"
          className="pay-close"
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          <X size={20} />
        </button>
        <div className="eyebrow">PAPASHON · №{order.id}</div>
        {success ? (
          <div role="status" className="pay-done">
            <CheckCircle2 size={54} />
            <h2 id="pay-title">Оплату проведено</h2>
            <strong>{money(amount)}</strong>
            <p>Це демонстрація. Кошти не списувалися.</p>
            <button className="button full" onClick={() => dialog.current?.close()}>
              До замовлення
            </button>
          </div>
        ) : (
          <>
            <h2 id="pay-title">Демооплата</h2>
            <div className="demo-card">
              <div>
                Тестова картка <CreditCard />
              </div>
              <strong>{money(amount)}</strong>
              <span>
                •••• &nbsp; •••• &nbsp; •••• &nbsp; {card === 'approved' ? '4242' : '0002'}
              </span>
            </div>
            <p>Реальні кошти не списуються. Оберіть сценарій для тестової картки.</p>
            <div className="delivery-options">
              {['approved', 'declined'].map((option) => (
                <button
                  key={option}
                  disabled={busy}
                  onClick={() => {
                    setCard(option);
                    setError('');
                  }}
                  aria-pressed={option === card}
                >
                  {option === 'approved' ? 'Успішна оплата' : 'Відмова банку'}
                </button>
              ))}
            </div>
            {amount !== order.total ? (
              <p role="alert">Сума змінилася. Закрийте вікно й перевірте рахунок.</p>
            ) : (
              error && <p role="alert">{error}</p>
            )}
            <button className="button full" disabled={busy || amount !== order.total} onClick={pay}>
              {busy ? 'Обробляємо…' : 'Оплатити ' + money(amount)}
            </button>
          </>
        )}
      </dialog>
    </>
  );
}
