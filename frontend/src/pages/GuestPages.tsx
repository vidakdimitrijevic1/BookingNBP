import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";

import {
  getAccommodation,
  checkAvailability,
  getSimilar,
  createHold,
  getHold,
  confirmHold,
  releaseHold,
  listBookings,
  getBooking,
  cancelBooking,
  type AccommodationDetail,
  type Availability,
  type SimilarAccommodation,
} from "../api/guest";

import type {
  Hold,
  Booking,
  BookingPhase,
} from "../../../backend/src/inventory/bookings/booking.types";

import type { Page } from "../../../backend/src/common/contracts";

import { queryString, readQuery } from "../api/search";
import { useBooking } from "../booking-context";

import {
  ApartmentPhoto,
  ErrorMessage,
  errorText,
  RangeFields,
  readStay,
  StaySummary,
} from "../components";

import { formatDate, price, validRange } from "../dates";

const statusNames: Record<BookingPhase, string> = {
  upcoming: "Predstojeća",
  current: "U toku",
  past: "Prošla",
  cancelled: "Otkazana",
};

export function StayPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();

  const location = useLocation();
  const navigate = useNavigate();
  const { session } = useBooking();

  const [offer, setOffer] = useState<AccommodationDetail | null>(null);

  const [checked, setChecked] = useState<{
    key: string;
    result: Availability;
  } | null>(null);

  const [similar, setSimilar] = useState<SimilarAccommodation[]>([]);

  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [similarError, setSimilarError] = useState("");

  const [editedForm, setEditedForm] = useState("");
  const [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const holdRequest = useRef<{
    payload: string;
    key: string;
  } | null>(null);

  const cityId = offer?.city.id || "";

  const query = useMemo(() => readQuery(params, cityId), [params, cityId]);

  const formKey = id + location.search;

  const availability = checked?.key === formKey ? checked.result : null;

  const needsCheck = editedForm === formKey;

  useEffect(() => {
    let active = true;

    setOffer(null);
    setDetailError("");

    getAccommodation(id)
      .then((result) => {
        if (active) setOffer(result);
      })
      .catch((failure) => {
        if (active) setDetailError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!offer || offer.id !== id) return;

    let active = true;

    setChecked(null);
    setSimilar([]);
    setError("");
    setSimilarError("");

    checkAvailability(id, query)
      .then((result) => {
        if (active) {
          setChecked({ key: formKey, result });
        }
      })
      .catch((failure) => {
        if (active) setError(errorText(failure));
      });

    getSimilar(id, query)
      .then((result) => {
        if (active) setSimilar(result);
      })
      .catch((failure) => {
        if (active) setSimilarError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, [offer, id, query, formKey, refresh]);

  if (detailError) {
    return <ErrorMessage message={detailError} />;
  }

  if (!offer || offer.id !== id) {
    return <p>Učitavanje apartmana...</p>;
  }

  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const fields = readStay(new FormData(event.currentTarget));

    if (!offer || !validRange(fields, offer.city.zone)) {
      setError("Izaberi termin od 1 do 30 noći.");
      return;
    }

    setError("");
    setEditedForm("");
    setChecked(null);

    setParams(queryString({ ...query, ...fields }), { replace: true });

    setRefresh((value) => value + 1);
  }

  async function hold() {
    if (!session?.accessToken) {
      navigate("/login", {
        state: {
          from: location.pathname + location.search,
        },
      });

      return;
    }

    if (!offer || !availability?.available || needsCheck) {
      return;
    }

    setPending(true);
    setError("");

    const input = {
      a: offer.id,
      offerVersion: availability.version,
      from: query.from,
      to: query.to,
      guests: query.guests,
    };

    const payload = JSON.stringify(input);

    const key =
      holdRequest.current?.payload === payload
        ? holdRequest.current.key
        : crypto.randomUUID();

    holdRequest.current = { payload, key };

    try {
      const result = await createHold(input, session.accessToken, key);

      if ("bookingId" in result) {
        navigate("/me/" + result.bookingId);
      } else {
        navigate("/hold/" + result.id);
      }
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Link to={"/search?" + queryString(query)}>Nazad na rezultate</Link>

      <h1>{offer.name}</h1>

      <div className="stay-overview">
        <ApartmentPhoto offer={offer} />

        <div className="panel">
          <p>{offer.description}</p>

          <p>
            Adresa: {offer.address} · {offer.city.name}
            {" · "}Kapacitet: {offer.capacity}
          </p>

          <p>
            Sadržaji:{" "}
            {offer.amenities.map((item) => item.name).join(", ") ||
              "Nema unetih sadržaja"}
          </p>

          {offer.attractions.length > 0 && (
            <>
              <h2>Atrakcije u blizini</h2>

              <ul>
                {offer.attractions.map((item) => (
                  <li key={item.id}>
                    {item.name} · {item.distanceMeters} m
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <h2>Dostupnost</h2>

      <form
        className="panel"
        key={formKey}
        onSubmit={check}
        onChange={() => setEditedForm(formKey)}
      >
        <div className="fields">
          <RangeFields range={query} zone={offer.city.zone} />

          <label>
            Broj gostiju
            <input
              name="guests"
              type="number"
              min="1"
              max="20"
              defaultValue={query.guests}
              required
            />
          </label>
        </div>

        <button>Proveri termin</button>
      </form>

      <p>
        {needsCheck
          ? "Proveri dostupnost za novi termin."
          : !availability
            ? error
              ? "Provera dostupnosti nije uspela."
              : "Proveravanje dostupnosti..."
            : availability.available
              ? "Izabrani termin je slobodan."
              : "Izabrani termin nije dostupan."}
      </p>

      <p>
        {price(availability?.unitCents ?? offer.priceCents)} po noći
        {availability && (
          <strong> · Ukupno {price(availability.totalCents)}</strong>
        )}
      </p>

      {availability && (
        <details>
          <summary>Dostupnost po noćima</summary>

          <ul>
            {availability.days.map((day) => (
              <li key={day.date}>
                {formatDate(day.date)}: {day.free ? "Slobodno" : "Zauzeto"}
              </li>
            ))}
          </ul>
        </details>
      )}

      {availability?.available &&
        (!session || session.user.role === "GUEST") && (
          <p>
            <button
              className="primary-button"
              onClick={hold}
              disabled={needsCheck || pending}
            >
              {pending
                ? "Obrada..."
                : session
                  ? "Zadrži termin"
                  : "Prijavi se za rezervaciju"}
            </button>
          </p>
        )}

      <ErrorMessage message={error} />

      <h2>Slični apartmani</h2>

      <ErrorMessage message={similarError} />

      {similar.length === 0 && !similarError ? (
        <p>Nema prikazanih sličnih dostupnih apartmana.</p>
      ) : (
        <ul>
          {similar.map((item) => (
            <li key={item.id}>
              <Link to={"/stay/" + item.id + "?" + queryString(query)}>
                {item.name}
              </Link>

              {" · "}
              {item.sharedAmenities.join(", ")}

              {item.sharedAttractions.length > 0 && (
                <> · Blizu: {item.sharedAttractions.join(", ")}</>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function HoldPage() {
  const { id = "" } = useParams();

  const navigate = useNavigate();
  const { session } = useBooking();

  const token = session?.accessToken;

  const [hold, setHold] = useState<Hold | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!token) return;

    let active = true;

    setHold(null);
    setError("");

    getHold(id, token)
      .then((result) => {
        if (!active) return;

        if ("bookingId" in result) {
          navigate("/me/" + result.bookingId, {
            replace: true,
          });

          return;
        }

        setHold(result);

        const remaining =
          Date.parse(result.expiresAt) - Date.parse(result.serverNow);

        setDeadline(Date.now() + remaining);
        setNow(Date.now());
      })
      .catch((failure) => {
        if (active) setError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, [id, token, navigate]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);

    return () => window.clearInterval(timer);
  }, []);

  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));

  async function confirm() {
    if (!token || seconds === 0) return;

    setPending(true);
    setError("");

    try {
      const result = await confirmHold(id, token);

      navigate("/me/" + result.id, {
        replace: true,
      });
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  async function release() {
    if (!token || !hold) return;

    setPending(true);
    setError("");

    try {
      if (seconds > 0) {
        await releaseHold(id, token);
      }

      const params = new URLSearchParams({
        from: hold.from,
        to: hold.to,
        guests: String(hold.guests),
      });

      navigate("/stay/" + hold.a + "?" + params.toString(), { replace: true });
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  if (!token) {
    return <Link to="/login">Prijavi se</Link>;
  }

  if (!hold) {
    return (
      <>
        {error ? (
          <ErrorMessage message={error} />
        ) : (
          <p>Učitavanje termina...</p>
        )}

        <Link to="/">Nazad na pretragu</Link>
      </>
    );
  }

  return (
    <>
      <h1>Potvrda boravka</h1>

      <h2>{hold.name}</h2>

      <StaySummary {...hold} />

      <p>{price(hold.unitCents)} po noći</p>

      {seconds > 0 ? (
        <p>
          Preostalo vreme: {Math.floor(seconds / 60)}:
          {String(seconds % 60).padStart(2, "0")}
        </p>
      ) : (
        <p>Vreme za potvrdu je isteklo.</p>
      )}

      <ErrorMessage message={error} />

      <div className="actions">
        <button
          className="primary-button"
          onClick={confirm}
          disabled={seconds === 0 || pending}
        >
          Potvrdi rezervaciju
        </button>

        <button onClick={release} disabled={pending}>
          {seconds ? "Odustani" : "Nazad na oglas"}
        </button>
      </div>
    </>
  );
}

export function ReservationsPage() {
  const { session } = useBooking();

  const token = session?.accessToken;

  const [filter, setFilter] = useState<BookingPhase | "">("");

  const [page, setPage] = useState(1);

  const [bookings, setBookings] = useState<Page<Booking> | null>(null);

  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;

    let active = true;

    setBookings(null);
    setError("");

    listBookings(token, filter || undefined, page)
      .then((result) => {
        if (active) setBookings(result);
      })
      .catch((failure) => {
        if (active) setError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, [token, filter, page]);

  const pages = bookings
    ? Math.max(1, Math.ceil(bookings.total / bookings.size))
    : 1;

  if (!token) {
    return <Link to="/login">Prijavi se</Link>;
  }

  return (
    <>
      <h1>Moje rezervacije</h1>

      <label>
        Status
        <select
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value as BookingPhase | "");
            setPage(1);
          }}
        >
          <option value="">Sve</option>
          <option value="upcoming">Predstojeća</option>
          <option value="current">U toku</option>
          <option value="past">Prošla</option>
          <option value="cancelled">Otkazana</option>
        </select>
      </label>

      <ErrorMessage message={error} />

      {!bookings && !error && <p>Učitavanje rezervacija...</p>}

      {bookings?.items.length === 0 && <p>Nema rezervacija.</p>}

      {bookings?.items.map((item) => (
        <article className="panel" key={item.id}>
          <h2>
            <Link to={"/me/" + item.id}>{item.name}</Link>
          </h2>

          <StaySummary {...item} />

          <p>{statusNames[item.phase]}</p>
        </article>
      ))}

      {pages > 1 && (
        <nav aria-label="Stranice">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Prethodna
          </button>

          <span>
            Strana {page} od {pages}
          </span>

          <button disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Sledeća
          </button>
        </nav>
      )}
    </>
  );
}

export function BookingPage() {
  const { id = "" } = useParams();
  const { session } = useBooking();

  const token = session?.accessToken;

  const [booking, setBooking] = useState<Booking | null>(null);

  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!token) return;

    let active = true;

    setBooking(null);
    setError("");

    getBooking(id, token)
      .then((result) => {
        if (active) setBooking(result);
      })
      .catch((failure) => {
        if (active) setError(errorText(failure));
      });

    return () => {
      active = false;
    };
  }, [id, token]);

  async function cancel() {
    if (!booking || !token) return;

    if (!window.confirm("Otkazati ovu rezervaciju?")) {
      return;
    }

    setPending(true);
    setError("");

    try {
      await cancelBooking(booking.id, booking.version, token);

      setBooking(await getBooking(id, token));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  if (!token) {
    return <Link to="/login">Prijavi se</Link>;
  }

  if (!booking) {
    return (
      <>
        {error ? (
          <ErrorMessage message={error} />
        ) : (
          <p>Učitavanje rezervacije...</p>
        )}

        <Link to="/me">Moje rezervacije</Link>
      </>
    );
  }

  return (
    <>
      <Link to="/me">Moje rezervacije</Link>

      <h1>{booking.name}</h1>

      <StaySummary {...booking} />

      <p>Status: {statusNames[booking.phase]}</p>

      {booking.phase === "upcoming" && (
        <button onClick={cancel} disabled={pending}>
          Otkaži rezervaciju
        </button>
      )}

      <ErrorMessage message={error} />
    </>
  );
}
