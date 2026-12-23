export type User = { id: number; name: string; email: string; role: 'client' | 'admin' };
export type Service = {
  id: string;
  name: string;
  category: string;
  kind: 'resource' | 'daily' | 'session' | 'extra';
  price: number;
  duration: number;
  capacity: number;
  resource_count: number;
  capacity_by_count?: number[];
  max_resource_count?: number;
  max_group_capacity?: number;
  image: string;
  subtitle: string;
  description: string;
  active: number;
};
export type Item = {
  id?: number;
  service_id: string;
  resource_id?: number;
  session_id?: number;
  name?: string;
  resource_name?: string;
  kind?: string;
  start: string;
  end?: string;
  quantity: number;
  price?: number;
  participants?: number;
  duration?: number;
  rate?: number;
  rate_duration?: number;
  group_key?: string;
  parent_group?: string;
};
export type Order = {
  id: number;
  user_id: number;
  date: string;
  guests: number;
  comment: string;
  status: string;
  paid: number;
  demo_paid_at?: string | null;
  refund: 'none' | 'pending' | 'done';
  created: string;
  total: number;
  booking_type?: string;
  revision?: number;
  children?: number;
  client_name: string;
  client_email: string;
  items: Item[];
  requests: { id: number; message: string; status: string }[];
};
export const categories: Record<string, string> = {
  all: 'Усі розваги',
  kids: 'Дитячий парк',
  bowling: 'Боулінг',
  billiards: 'Більярд',
  rooms: 'Тематичні кімнати',
  cafe: 'Сімейне кафе',
  animators: 'Аніматори',
  private: 'Приватні програми',
  shows: 'Шоу-програми',
  workshops: 'Майстер-класи',
  food: 'Меню кафе',
  extras: 'Додаткові послуги',
};
export const statuses: Record<string, string> = {
  pending: 'Очікує підтвердження',
  confirmed: 'Підтверджено',
  rejected: 'Відхилено',
  cancelled: 'Скасовано',
  completed: 'Завершено',
};
export const money = (n: number) =>
  new Intl.NumberFormat('uk-UA', {
    style: 'currency',
    currency: 'UAH',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n);
export const kyivTime = () =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Kyiv',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export function futureDate(days: number) {
  const d = new Date(today() + 'T12:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export const tomorrow = () => futureDate(1);
export const dateLabel = (d: string) =>
  new Date(d + 'T12:00:00').toLocaleDateString('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
export function paymentLabel(o: Order) {
  if (o.refund === 'pending')
    return o.demo_paid_at ? 'Потрібне закриття оплати' : 'Потрібне повернення';
  if (o.refund === 'done') return o.demo_paid_at ? 'Оплату скасовано' : 'Кошти повернено';
  if (!o.total || ['rejected', 'cancelled'].includes(o.status)) return 'Без оплати';
  if (o.paid && o.demo_paid_at) return 'Оплату позначено';
  return o.paid ? 'Оплачено' : 'Не оплачено';
}
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const canRetry = !options.method || options.method === 'GET';
  for (let attempt = 0; attempt < (canRetry ? 3 : 1); attempt++) {
    try {
      const res = await fetch('/api' + path, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...options.headers },
      });
      if (canRetry && res.status >= 500 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        continue;
      }
      let data;
      try {
        data = await res.json();
      } catch {
        throw new Error('Сервер недоступний. Перевірте підключення й повторіть спробу.');
      }
      if (!res.ok) throw new ApiError(data.error ?? 'Не вдалося виконати дію.', res.status);
      return data;
    } catch (error) {
      if (canRetry && attempt < 2 && error instanceof TypeError) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        continue;
      }
      if (error instanceof TypeError)
        throw new Error('Не вдалося підключитися до сервера. Перевірте з’єднання.');
      throw error;
    }
  }
  throw new Error('Сервер недоступний. Спробуйте ще раз.');
}
export const send = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});
export const unit = (s: Service) =>
  s.id === 'balloons'
    ? ' / набір із 10 шт.'
    : s.id === 'facepaint'
      ? ' / дитина'
      : ['animators', 'private'].includes(s.category)
        ? ' за програму'
        : s.kind === 'daily'
          ? ' / квиток'
          : s.kind === 'session'
            ? ' / особа'
            : s.kind === 'extra'
              ? ' / шт.'
              : ` / ${s.duration / 60} год`;

const plurals = new Intl.PluralRules('uk-UA');
const forms = {
  sets: ['набір', 'набори', 'наборів'],
  guests: ['гість', 'гості', 'гостей'],
  children: ['дитина', 'дитини', 'дітей'],
  adults: ['дорослий', 'дорослих', 'дорослих'],
  players: ['гравець', 'гравці', 'гравців'],
  tickets: ['квиток', 'квитки', 'квитків'],
  lanes: ['доріжка', 'доріжки', 'доріжок'],
  tables: ['стіл', 'столи', 'столів'],
  cafe: ['столик', 'столики', 'столиків'],
};
export function countLabel(value: number, kind: keyof typeof forms) {
  const rule = plurals.select(value);
  return value + ' ' + forms[kind][rule === 'one' ? 0 : rule === 'few' ? 1 : 2];
}

export const deliveryLabel = (group?: string) =>
  (
    ({
      bowling: 'До доріжки',
      billiards: 'У зону більярду',
      table: 'У кафе',
      lego: 'У кімнату LEGO',
      mavka: 'У кімнату «Мавка»',
      heroes: 'У кімнату супергероїв',
    }) as Record<string, string>
  )[group ?? ''] ?? '';
