import { useApp } from './context';
import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Printer, ArrowLeft } from 'lucide-react';
import { ErrorBox, Badge } from './Common';
import { deliveryLabel, countLabel, api, dateLabel, money, paymentLabel, type Order } from './lib';
export function Invoice() {
  const { user } = useApp();
  const { id } = useParams();
  const [o, setO] = useState<Order | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setO(null);
    setError('');
    if (user)
      api<Order>('/orders/' + id + '/invoice')
        .then((order) => {
          if (active) setO(order);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [user, id]);
  if (!user)
    return (
      <Navigate to={'/login?next=' + encodeURIComponent('/orders/' + id + '/invoice')} replace />
    );
  return (
    <main className="container page invoice-page">
      <div className="row-between no-print">
        <Link className="breadcrumb" to={'/orders/' + id}>
          <ArrowLeft size={16} />
          До замовлення
        </Link>
        <button className="button" disabled={String(o?.id) !== id} onClick={() => window.print()}>
          <Printer size={18} />
          Друк / Зберегти PDF
        </button>
      </div>
      <ErrorBox error={error} />
      {o && String(o.id) === id ? (
        <article className="invoice">
          <div className="row-between">
            <strong className="invoice-brand">
              PAPASHON<span>щасливі моменти разом</span>
            </strong>
            <span>РАХУНОК ЗА ПОСЛУГИ</span>
          </div>
          <hr />
          <div className="row-between">
            <div>
              <h1>Рахунок №{String(o.id).padStart(6, '0')}</h1>
              <p>
                Дата формування:{' '}
                {new Date(o.created + 'Z').toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv' })}
              </p>
            </div>
            <Badge status={o.status} />
          </div>
          <div className="form-grid">
            <div>
              <h4>Клієнт</h4>
              <p>
                {o.client_name}
                <br />
                {o.client_email}
              </p>
            </div>
            <div>
              <h4>Деталі візиту</h4>
              <p>
                {dateLabel(o.date)} · {countLabel(o.guests, 'guests')}
                {!!o.children && ' · ' + countLabel(o.children, 'children')}
                <br />
                Львів · Victoria Gardens
              </p>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Послуга / товар</th>
                  <th>Кількість</th>
                  <th>Ціна</th>
                  <th>Сума</th>
                </tr>
              </thead>
              <tbody>
                {o.items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <strong>{i.name}</strong>
                      <small>
                        {i.start && `${i.start}${i.end ? '–' + i.end : ''}`} {i.resource_name}{' '}
                        {deliveryLabel(i.parent_group)}
                      </small>
                    </td>
                    <td>
                      {i.service_id === 'balloons'
                        ? countLabel(i.quantity, 'sets')
                        : i.service_id === 'facepaint'
                          ? countLabel(i.quantity, 'children')
                          : i.quantity}
                    </td>
                    <td>{money(i.price!)}</td>
                    <td>{money(i.price! * i.quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="invoice-total">
            Вартість замовлення <strong>{money(o.total)}</strong>
            <span>{paymentLabel(o)}</span>
          </div>
          <div className="invoice-disclaimer">
            Рахунок сформовано в особистому кабінеті. Не є фіскальним чеком.
          </div>
        </article>
      ) : (
        !error && <div className="loading">Готуємо рахунок…</div>
      )}
    </main>
  );
}
