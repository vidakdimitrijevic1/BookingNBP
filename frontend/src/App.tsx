import type { ReactNode } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import type { Role } from "../../backend/src/common/contracts";
import { BookingProvider, useBooking } from "./booking-context";
import AdminPage from "./pages/AdminPage";
import {
  BookingPage,
  HoldPage,
  ReservationsPage,
  StayPage,
} from "./pages/GuestPages";
import { ApartmentPage, CalendarPage, HostPage } from "./pages/HostPages";
import LoginPage from "./pages/LoginPage";
import SearchPage from "./pages/SearchPage";

function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { session } = useBooking();
  const location = useLocation();
  if (!session)
    return (
      <Navigate
        to="/login"
        state={{ from: location.pathname + location.search }}
        replace
      />
    );
  if (session.user.role !== role)
    return (
      <p>
        Ova stranica nije dostupna za tvoju ulogu. <Link to="/">Početna</Link>
      </p>
    );
  return children;
}

function Menu() {
  const { session, setSession } = useBooking();
  const navigate = useNavigate();
  const location = useLocation();

  function logout() {
    setSession(null);
    navigate("/");
  }

  return (
    <header className="site-header">
      <div className="container">
        <nav aria-label="Glavna navigacija">
          <Link className="brand" to="/">
            <span className="brand-mark" aria-hidden="true">
              B
            </span>
            Booking NBP
          </Link>
          <Link to="/">Pretraga</Link>
          {session?.user.role === "GUEST" && (
            <Link to="/me">Moje rezervacije</Link>
          )}
          {session?.user.role === "HOST" && <Link to="/host">Moji oglasi</Link>}
          {session?.user.role === "ADMIN" && <Link to="/admin">Šifarnici</Link>}
          {session ? (
            <>
              <span>{session.user.displayName}</span>
              <button type="button" onClick={logout}>
                Odjavi se
              </button>
            </>
          ) : (
            <Link
              className="login-link"
              to="/login"
              state={
                location.pathname === "/login"
                  ? location.state
                  : { from: location.pathname + location.search }
              }
            >
              Prijava
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <BookingProvider>
        <Menu />
        <main className="container">
          <Routes>
            <Route path="/" element={<SearchPage />} />
            <Route path="/search" element={<SearchPage results />} />
            <Route path="/stay/:id" element={<StayPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/hold/:id"
              element={
                <RequireRole role="GUEST">
                  <HoldPage />
                </RequireRole>
              }
            />
            <Route
              path="/me"
              element={
                <RequireRole role="GUEST">
                  <ReservationsPage />
                </RequireRole>
              }
            />
            <Route
              path="/me/:id"
              element={
                <RequireRole role="GUEST">
                  <BookingPage />
                </RequireRole>
              }
            />
            <Route
              path="/host"
              element={
                <RequireRole role="HOST">
                  <HostPage />
                </RequireRole>
              }
            />
            <Route
              path="/host/new"
              element={
                <RequireRole role="HOST">
                  <ApartmentPage />
                </RequireRole>
              }
            />
            <Route
              path="/host/:id/edit"
              element={
                <RequireRole role="HOST">
                  <ApartmentPage />
                </RequireRole>
              }
            />
            <Route
              path="/host/:id/calendar"
              element={
                <RequireRole role="HOST">
                  <CalendarPage />
                </RequireRole>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireRole role="ADMIN">
                  <AdminPage />
                </RequireRole>
              }
            />
            <Route
              path="*"
              element={
                <p>
                  Stranica nije pronađena. <Link to="/">Početna</Link>
                </p>
              }
            />
          </Routes>
        </main>
        <footer className="site-footer">
          <div className="container">Booking NBP ·</div>
        </footer>
      </BookingProvider>
    </BrowserRouter>
  );
}
