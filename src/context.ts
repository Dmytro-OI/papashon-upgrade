import { createContext, useContext } from 'react';
import type { Service, User } from './lib';

export type AppState = {
  user: User | null;
  services: Service[];
  setUser: (user: User | null) => void;
  refresh: () => Promise<void>;
  loading: boolean;
  error: string;
  settings: { opens: string; closes: string };
};
export const AppContext = createContext<AppState | null>(null);
export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('App context is unavailable.');
  return context;
}
