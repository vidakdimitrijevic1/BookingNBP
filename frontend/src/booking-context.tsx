import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { loadDemo, saveDemo } from './api/demo';
import type { DemoData, Session } from './model';

interface BookingContextValue {
  data: DemoData;
  session: Session | null;
  setSession: (session: Session | null) => void;
  update: <T>(change: (data: DemoData) => T) => T;
}

const BookingContext = createContext<BookingContextValue | null>(null);

export function BookingProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState(loadDemo);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const refresh = () => setData(loadDemo());
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  useEffect(() => {
    if (!session?.expiresAt) return;
    const timeout = window.setTimeout(() => setSession(null), Math.max(0, Date.parse(session.expiresAt) - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [session]);

  function update<T>(change: (draft: DemoData) => T): T {
    const draft = loadDemo();
    draft.holds = draft.holds.filter((hold) => hold.expiresAt > Date.now());
    const result = change(draft);
    saveDemo(draft);
    setData(draft);
    return result;
  }

  return <BookingContext.Provider value={{ data, session, setSession, update }}>{children}</BookingContext.Provider>;
}

export function useBooking() {
  const context = useContext(BookingContext);
  if (!context) throw new Error('BookingProvider nedostaje.');
  return context;
}
