import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import type { Session } from "./model";

interface BookingContextValue {
  session: Session | null;
  setSession: (session: Session | null) => void;
}

const BookingContext = createContext<BookingContextValue | null>(null);

export function BookingProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!session?.expiresAt) return;

    const timeout = window.setTimeout(
      () => setSession(null),
      Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    );

    return () => window.clearTimeout(timeout);
  }, [session]);

  return (
    <BookingContext.Provider value={{ session, setSession }}>
      {children}
    </BookingContext.Provider>
  );
}

export function useBooking() {
  const context = useContext(BookingContext);

  if (!context) {
    throw new Error("BookingProvider nedostaje.");
  }

  return context;
}
