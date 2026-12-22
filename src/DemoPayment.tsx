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
  const [amount, setAmount] = useState(order.total);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  if (!order.total || order.refund !== 'none') return null;
  if (order.paid && !success) return null;
  if (order.status === 'pending')
    return <p className="muted">Підтвердження оплати доступне після підтвердження заявки.</p>;
  if (order.status !== 'confirmed') return null;
  async function pay() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<Order>(
        '/orders/' + order.id + '/demo-payment',
        send('POST', { card: 'approved', total: amount }),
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
            setError('');
            dialog.current?.showModal();
          }}
        >
          <CreditCard size={18} />
          Оплата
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
            <CheckCircle2 size={52} aria-hidden="true" />
            <h2 id="pay-title">Оплату позначено</h2>
            <strong>{money(amount)}</strong>
            <p>Статус замовлення оновлено. Кошти не списано.</p>
            <button className="button full" onClick={() => dialog.current?.close()}>
              До замовлення
            </button>
          </div>
        ) : (
          <>
            <h2 id="pay-title">Оплата замовлення</h2>
            <div className="payment-card">
              <div>
                Сума до оплати <CreditCard />
              </div>
              <strong>{money(amount)}</strong>
            </div>
            <p>Підтвердьте статус оплати замовлення. Кошти не списуються.</p>
            {amount !== order.total ? (
              <p role="alert">Сума змінилася. Закрийте вікно й перевірте рахунок.</p>
            ) : (
              error && <p role="alert">{error}</p>
            )}
            <button className="button full" disabled={busy || amount !== order.total} onClick={pay}>
              {busy ? 'Обробляємо…' : 'Підтвердити оплату'}
            </button>
          </>
        )}
      </dialog>
    </>
  );
}
