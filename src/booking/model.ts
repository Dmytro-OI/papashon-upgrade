import { Item, Service, today, tomorrow, futureDate } from '../lib';

export const privateIds = ['private-show', 'private-workshop', 'animator'];
export const programmeIds = ['show', 'workshop', ...privateIds];
export type Flow = 'bowling' | 'billiards' | 'party' | 'cafe' | 'tickets';
export type Choice = Item & { end: string; latestEnd?: string; resources?: Choice[] };
export type Draft = {
  version: 2;
  booking_type: Flow | 'legacy';
  expectedRevision?: number;
  date: string;
  guests: number;
  children: number;
  comment: string;
  items: Item[];
  stage: number;
  service_id: string;
  participants: number;
  duration: number;
  tickets: number;
};
export const flows: Record<
  Flow,
  { title: string; description: string; image: string; color: string; steps: string[] }
> = {
  bowling: {
    title: 'Боулінг',
    description: 'Одна чи кілька доріжок на спільний час.',
    image: '/images/bowling.jpg',
    color: 'peach',
    steps: ['Дата й гравці', 'Доріжки й час', 'Їжа й розваги', 'Оформлення'],
  },
  billiards: {
    title: 'Більярд',
    description: 'Оберіть столи для своєї компанії.',
    image: '/images/billiards.jpg',
    color: 'mint',
    steps: ['Дата й гравці', 'Столи й час', 'Їжа й розваги', 'Оформлення'],
  },
  party: {
    title: 'День народження',
    description: 'Оберіть кімнату, складіть розклад розваг і додайте частування.',
    image: '/images/room.jpg',
    color: 'yellow',
    steps: ['Дата й гості', 'Ваша кімната', 'Розваги й меню', 'Оформлення'],
  },
  cafe: {
    title: 'Сімейне кафе',
    description: 'Забронюйте місця. Страви можна обрати пізніше.',
    image: '/images/cafe.jpg',
    color: 'pink',
    steps: ['Дата й гості', 'Столики й час', 'Меню за бажанням', 'Оформлення'],
  },
  tickets: {
    title: 'Парк і події',
    description: 'Квитки до парку, на шоу та майстер-класи.',
    image: '/images/kids.jpg',
    color: 'lavender',
    steps: ['Дата й квитки', 'Час візиту', 'Оформлення'],
  },
};
export function flowFor(service?: Service): Flow {
  if (!service) return 'bowling';
  if (['bowling', 'billiards'].includes(service.id)) return service.id as Flow;
  if (['rooms', 'celebrations', 'private', 'animators', 'extras'].includes(service.category))
    return 'party';
  if (['cafe', 'food'].includes(service.category)) return 'cafe';
  return 'tickets';
}
export function bookingLink(s: Service) {
  const f = flowFor(s);
  if (s.kind === 'extra' || privateIds.includes(s.id)) return '/book/' + f + '?add=' + s.id;
  return (
    '/book/' +
    f +
    (f === 'party' && s.kind === 'resource' && s.category !== 'animators'
      ? `?room=${s.id}`
      : f === 'tickets'
        ? `?event=${s.id}`
        : '')
  );
}
export function inferFlow(items: Item[], services: Service[]): Flow {
  if (items.some((i) => ['lego', 'mavka', 'heroes'].includes(i.service_id))) return 'party';
  if (items.some((i) => i.service_id === 'bowling')) return 'bowling';
  if (items.some((i) => i.service_id === 'billiards')) return 'billiards';
  return flowFor(services.find((s) => s.id === items.find((i) => i.kind !== 'extra')?.service_id));
}
export const primaryIds = (f: Flow) =>
  f === 'party'
    ? ['lego', 'mavka', 'heroes']
    : f === 'cafe'
      ? ['table']
      : f === 'tickets'
        ? ['kids', 'show', 'workshop']
        : [f];
export function newDraft(flow: Flow, sid?: string): Draft {
  return {
    version: 2,
    booking_type: flow,
    date: tomorrow(),
    guests: flow === 'party' ? 8 : 2,
    children: flow === 'party' ? 6 : flow === 'tickets' && (!sid || sid === 'kids') ? 2 : 0,
    comment: '',
    items: [],
    stage: 0,
    service_id:
      sid ??
      (flow === 'party' ? 'lego' : flow === 'cafe' ? 'table' : flow === 'tickets' ? 'kids' : flow),
    participants: flow === 'party' ? 8 : 2,
    duration: 60,
    tickets: 2,
  };
}
export function readDraft(flow: Flow, sid?: string): Draft {
  try {
    const prefix = 'papashon-v2-' + flow;
    const common = JSON.parse(sessionStorage.getItem(prefix) ?? 'null');
    if (common?.version === 2)
      sessionStorage.setItem(prefix + '-' + common.service_id, JSON.stringify(common));
    const d = sid ? JSON.parse(sessionStorage.getItem(prefix + '-' + sid) ?? 'null') : common;
    if (
      d?.version === 2 &&
      d.booking_type === flow &&
      /^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') &&
      d.date >= today() &&
      d.date <= futureDate(180) &&
      primaryIds(flow).includes(d.service_id) &&
      Number.isInteger(d.guests) &&
      d.guests >= 1 &&
      d.guests <= 120 &&
      Number.isInteger(d.children) &&
      d.children >= 0 &&
      d.children <= d.guests &&
      Number.isInteger(d.tickets) &&
      d.tickets >= 1 &&
      Number.isInteger(d.participants) &&
      d.participants >= 1 &&
      Number.isInteger(d.duration) &&
      d.duration >= 30 &&
      d.duration <= 1440 &&
      typeof d.comment === 'string' &&
      Array.isArray(d.items) &&
      Number.isInteger(d.stage) &&
      d.stage >= 0 &&
      d.stage < flows[flow].steps.length &&
      d.items.every(
        (i: Item) =>
          i &&
          typeof i.service_id === 'string' &&
          typeof i.start === 'string' &&
          Number.isInteger(i.quantity) &&
          i.quantity >= 1 &&
          i.quantity <= 120,
      ) &&
      (d.stage < 2 || d.items.some((i: Item) => i.service_id === d.service_id && i.start && i.end))
    )
      return d;
  } catch {}
  return newDraft(flow, sid);
}
export function estimate(items: Item[], services: Service[]) {
  return (
    Math.round(
      items.reduce(
        (n, i) =>
          n + (i.price ?? services.find((s) => s.id === i.service_id)?.price ?? 0) * i.quantity,
        0,
      ) * 100,
    ) / 100
  );
}
export function minutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}
export const gameLengths = [30, 60, 90, 120, 150, 180, 210, 240];
export function durationLabel(n: number) {
  return [n >= 60 ? Math.floor(n / 60) + ' год' : '', n % 60 ? (n % 60) + ' хв' : '']
    .filter(Boolean)
    .join(' ');
}
export function clockAdd(time: string, minutes: number) {
  const n = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + minutes;
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}
export function countFreeTime(room: Item, events: Item[]) {
  const end = minutes(room.end ?? room.start);
  let cursor = minutes(room.start);
  let longest = 0;
  for (const event of events) {
    longest = Math.max(longest, Math.min(end, minutes(event.start)) - cursor);
    cursor = Math.max(cursor, minutes(event.end ?? event.start));
  }
  return Math.max(longest, end - cursor);
}
export function overlapsProgramme(slot: { start: string; end: string }, events: Item[]) {
  return events.some((event) => event.start < slot.end && (event.end ?? '') > slot.start);
}
export function within(time: string, place: Item) {
  return time >= place.start && time < (place.end ?? '');
}
