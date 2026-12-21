import type { Service } from './lib';
export type Resource = {
  id: number;
  service_id: string;
  name: string;
  capacity: number;
  opens: string;
  closes: string;
  active: number;
  seating_group: string;
};
export type CalendarItem = {
  id: number;
  resource_id: number;
  start: string;
  end: string;
  order_id: number;
  name: string;
  kind: string;
  client_name: string;
  quantity: number;
};
export type AdminData = {
  services: Service[];
  resources: Resource[];
  settings: { opens: string; closes: string };
  sessions: {
    id: number;
    host_id: number;
    reason?: string;
    service_id: string;
    time: string;
    capacity: number;
    active: number;
  }[];
  blocks: {
    id: number;
    resource_id: number;
    date: string;
    start: string;
    end: string;
    reason: string;
    resource_name: string;
  }[];
  requests: {
    id: number;
    order_id: number;
    client_name: string;
    status: string;
    message: string;
  }[];
};
export type Edit = ({ type: 'service' } & Service) | ({ type: 'resource' } & Resource);
